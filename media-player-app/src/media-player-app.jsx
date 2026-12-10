import { useState, useEffect, useRef, useCallback, useMemo, useReducer } from "react";

// ──────────────────────────────────────────────────────────────
// API — com suporte a JWT
// ──────────────────────────────────────────────────────────────
const DEFAULT_API = "http://localhost:8000/api/v1";

// Token store global — atualizado após login, lido por todas as chamadas
const tokenStore = { token: null };

function authHeaders(extra = {}) {
  const h = { ...extra };
  if (tokenStore.token) h["Authorization"] = `Bearer ${tokenStore.token}`;
  return h;
}

// Dispara evento global ao receber 401
function handle401() { window.dispatchEvent(new CustomEvent("player:auth_expired")); }

// Helper: busca todas as páginas respeitando limite de 100/página
async function fetchAllPages(base, path) {
  let page = 1, all = [];
  while (true) {
    const sep = path.includes("?") ? "&" : "?";
    const url  = `${base}${path}${sep}page=${page}&per_page=100`;
    const r    = await fetch(url, { headers: authHeaders() });
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    if (!r.ok) { const e = await r.json().catch(()=>({})); throw new Error(e.detail||`Erro ${r.status}`); }
    const data  = await r.json();
    const items = data.items || [];
    all = [...all, ...items];
    if (all.length >= (data.total || 0) || items.length === 0) break;
    page++;
  }
  return all;
}

const api = {
  get: async (base, path) => {
    const r    = await fetch(`${base}${path}`, { headers: authHeaders() });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  },
  post: async (base, path, body) => {
    const r = await fetch(`${base}${path}`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { handle401(); throw new Error("Sessão expirada"); }
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  },
  // Login usa form-encoded (OAuth2PasswordRequestForm)
  login: async (base, email, password) => {
    const r = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: email, password }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || "Credenciais inválidas");
    return data;
  },
};

// ──────────────────────────────────────────────────────────────
// OUTBOX PATTERN — IndexedDB para logs de playlist (persistência + retry)
// ──────────────────────────────────────────────────────────────
const OUTBOX_DB_NAME = "mediacast_outbox";
const OUTBOX_STORE = "playlist_logs";
const OUTBOX_VERSION = 1;

// ──────────────────────────────────────────────────────────────
// PLAYLIST QUEUE — IndexedDB para fila persistente + agendamento
// ──────────────────────────────────────────────────────────────
const QUEUE_DB_NAME = "mediacast_queue";
const QUEUE_STORE = "playlist_queue";
const QUEUE_VERSION = 1;

let queueDB = null;

async function initQueueDB() {
  if (queueDB) return queueDB;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB_NAME, QUEUE_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { queueDB = req.result; resolve(queueDB); };
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("playlist_slug", "playlist_slug", { unique: false });
        store.createIndex("device_id", "device_id", { unique: false });
        store.createIndex("position", "position", { unique: false });
        store.createIndex("scheduled_at", "scheduled_at", { unique: false });
        store.createIndex("status", "status", { unique: false }); // pending | playing | done | skipped
      }
    };
  });
}

async function queueAdd(item) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.add({
      ...item,
      created_at: Date.now(),
      status: "pending",
      play_count: 0,
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueGetAll(playlistSlug, deviceId) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readonly");
    const store = tx.objectStore(QUEUE_STORE);
    const index = store.index("playlist_slug");
    const req = index.getAll(playlistSlug);
    req.onsuccess = () => {
      const items = req.result
        .filter(i => i.device_id === deviceId)
        .sort((a, b) => (a.position || 0) - (b.position || 0));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

async function queueGetById(id) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readonly");
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueUpdate(id, updates) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    const store = tx.objectStore(QUEUE_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result;
      if (item) {
        Object.assign(item, updates);
        store.put(item);
      }
      resolve();
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

// ──────────────────────────────────────────────────────────────
// MEDIA CACHE — IndexedDB para cache offline de mídias
// ──────────────────────────────────────────────────────────────
const MEDIA_CACHE_DB_NAME = "mediacast_media_cache";
const MEDIA_CACHE_STORE = "media_files";
const MEDIA_CACHE_VERSION = 1;
const MEDIA_CACHE_MAX_SIZE_MB = 500; // 500MB max cache
const MEDIA_CACHE_TTL_DAYS = 30; // 30 days TTL

let mediaCacheDB = null;

async function initMediaCacheDB() {
  if (mediaCacheDB) return mediaCacheDB;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEDIA_CACHE_DB_NAME, MEDIA_CACHE_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { mediaCacheDB = req.result; resolve(mediaCacheDB); };
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(MEDIA_CACHE_STORE)) {
        const store = db.createObjectStore(MEDIA_CACHE_STORE, { keyPath: "media_id" });
        store.createIndex("playlist_slug", "playlist_slug", { unique: false });
        store.createIndex("cached_at", "cached_at", { unique: false });
        store.createIndex("last_accessed", "last_accessed", { unique: false });
        store.createIndex("media_type", "media_type", { unique: false });
        store.createIndex("size", "size", { unique: false });
      }
    };
  });
}

async function mediaCacheGet(mediaId) {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readonly");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const req = store.get(mediaId);
    req.onsuccess = () => {
      const item = req.result;
      if (item) {
        // Atualiza last_accessed para LRU
        const updateTx = db.transaction(MEDIA_CACHE_STORE, "readwrite");
        const updateStore = updateTx.objectStore(MEDIA_CACHE_STORE);
        updateStore.put({ ...item, last_accessed: Date.now() });
      }
      resolve(item);
    };
    req.onerror = () => reject(req.error);
  });
}

async function mediaCacheSet(mediaId, data) {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readwrite");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const req = store.put({
      media_id: mediaId,
      ...data,
      cached_at: data.cached_at || Date.now(),
      last_accessed: Date.now(),
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function mediaCacheDelete(mediaId) {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readwrite");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const req = store.delete(mediaId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function mediaCacheGetAll() {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readonly");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function mediaCacheGetByPlaylist(playlistSlug) {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readonly");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const index = store.index("playlist_slug");
    const req = index.getAll(playlistSlug);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function mediaCacheGetStats() {
  const db = await initMediaCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readonly");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const countReq = store.count();
    const getAllReq = store.getAll();
    countReq.onsuccess = () => {
      getAllReq.onsuccess = () => {
        const items = getAllReq.result;
        let totalSize = 0;
        let totalCount = items.length;
        let oldestAccess = Date.now();
        let newestAccess = 0;
        for (const item of items) {
          totalSize += item.size || 0;
          if (item.last_accessed < oldestAccess) oldestAccess = item.last_accessed;
          if (item.last_accessed > newestAccess) newestAccess = item.last_accessed;
        }
        resolve({
          count: totalCount,
          totalSizeBytes: totalSize,
          totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2),
          oldestAccess: oldestAccess === Date.now() ? null : oldestAccess,
          newestAccess,
        });
      };
      getAllReq.onerror = () => reject(getAllReq.error);
    };
    countReq.onerror = () => reject(countReq.error);
  });
}

// Cleanup: remove expired entries and enforce max size (LRU)
async function mediaCacheCleanup() {
  const db = await initMediaCacheDB();
  const now = Date.now();
  const ttlMs = MEDIA_CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;
  const maxSizeBytes = MEDIA_CACHE_MAX_SIZE_MB * 1024 * 1024;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_CACHE_STORE, "readwrite");
    const store = tx.objectStore(MEDIA_CACHE_STORE);
    const getAllReq = store.getAll();

    getAllReq.onsuccess = () => {
      const items = getAllReq.result;
      let totalSize = 0;

      // 1. Remove expired entries
      for (const item of items) {
        if (now - (item.cached_at || 0) > ttlMs) {
          store.delete(item.media_id);
        } else {
          totalSize += item.size || 0;
        }
      }

      // 2. If still over max size, remove LRU entries
      if (totalSize > maxSizeBytes) {
        const validItems = items
          .filter(i => now - (i.cached_at || 0) <= ttlMs)
          .sort((a, b) => (a.last_accessed || 0) - (b.last_accessed || 0)); // LRU first

        for (const item of validItems) {
          if (totalSize <= maxSizeBytes) break;
          store.delete(item.media_id);
          totalSize -= item.size || 0;
        }
      }
      resolve();
    };
    getAllReq.onerror = () => reject(getAllReq.error);
  });
}

// Download and cache a single media file
async function mediaCacheDownload(media, playlistSlug, apiBase) {
  try {
    // Check if already cached
    const existing = await mediaCacheGet(media.id);
    if (existing) {
      // Update playlist_slug if different
      if (existing.playlist_slug !== playlistSlug) {
        await mediaCacheSet(media.id, { ...existing, playlist_slug: playlistSlug });
      }
      return existing;
    }

    const sub = media.media_type === "video" ? "videos" : "images";
    const baseNoApi = apiBase.replace(/\/api\/v1\/?$/, "");
    const url = `${baseNoApi}/uploads/${sub}/${media.stored_name}`;

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const blob = await response.blob();
    const arrayBuffer = await blob.arrayBuffer();

    // Store in IndexedDB
    await mediaCacheSet(media.id, {
      media_id: media.id,
      playlist_slug: playlistSlug,
      media_type: media.media_type,
      original_name: media.original_name,
      stored_name: media.stored_name,
      mime_type: blob.type,
      size: blob.size,
      data: arrayBuffer,
    });

    return await mediaCacheGet(media.id);
  } catch (e) {
    console.warn(`[MediaCache] Falha ao baixar ${media.original_name}:`, e.message);
    return null;
  }
}

// Get cached URL (blob URL) for a media item
async function mediaCacheGetUrl(mediaId) {
  const item = await mediaCacheGet(mediaId);
  if (!item || !item.data) return null;
  const blob = new Blob([item.data], { type: item.mime_type });
  return URL.createObjectURL(blob);
}

// Preload all media for a playlist
async function mediaCachePreloadPlaylist(mediaFiles, playlistSlug, apiBase, onProgress) {
  const results = { cached: 0, failed: 0, total: mediaFiles.length };
  for (let i = 0; i < mediaFiles.length; i++) {
    const media = mediaFiles[i];
    const cached = await mediaCacheDownload(media, playlistSlug, apiBase);
    if (cached) results.cached++; else results.failed++;
    if (onProgress) onProgress(results, media);
  }
  return results;
}

async function queueDelete(id) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function queueClear(playlistSlug, deviceId) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    const store = tx.objectStore(QUEUE_STORE);
    const index = store.index("playlist_slug");
    const req = index.openCursor(playlistSlug);
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        if (cursor.value.device_id === deviceId) cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
}

async function queueReorder(playlistSlug, deviceId, itemIds) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readwrite");
    const store = tx.objectStore(QUEUE_STORE);
    const index = store.index("playlist_slug");
    const req = index.openCursor(playlistSlug);
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        if (cursor.value.device_id === deviceId) {
          const newPos = itemIds.indexOf(cursor.value.id);
          if (newPos >= 0) {
            cursor.value.position = newPos;
            store.put(cursor.value);
          }
        }
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
}

async function queueGetNext(playlistSlug, deviceId, now) {
  const db = await initQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, "readonly");
    const store = tx.objectStore(QUEUE_STORE);
    const index = store.index("playlist_slug");
    const req = index.openCursor(playlistSlug);
    const candidates = [];
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        const item = cursor.value;
        if (item.device_id === deviceId &&
            item.status === "pending" &&
            (!item.scheduled_at || item.scheduled_at <= now)) {
          candidates.push(item);
        }
        cursor.continue();
      } else {
        candidates.sort((a, b) => (a.position || 0) - (b.position || 0));
        resolve(candidates[0] || null);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

let outboxDB = null;

async function initOutboxDB() {
  if (outboxDB) return outboxDB;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB_NAME, OUTBOX_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { outboxDB = req.result; resolve(outboxDB); };
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const store = db.createObjectStore(OUTBOX_STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("synced", "synced", { unique: false });
        store.createIndex("playlist_slug", "playlist_slug", { unique: false });
        store.createIndex("device_id", "device_id", { unique: false });
        store.createIndex("created_at", "created_at", { unique: false });
      }
    };
  });
}

async function outboxAdd(log) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    const store = tx.objectStore(OUTBOX_STORE);
    const req = store.add({ ...log, created_at: Date.now(), synced: false, retries: 0 });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function outboxGetUnsynced(limit = 100) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readonly");
    const store = tx.objectStore(OUTBOX_STORE);
    const index = store.index("synced");
    const req = index.getAll(IDBKeyRange.only(false));
    req.onsuccess = () => resolve(req.result.slice(0, limit));
    req.onerror = () => reject(req.error);
  });
}

async function outboxMarkSynced(id) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    const store = tx.objectStore(OUTBOX_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const log = getReq.result;
      if (log) {
        log.synced = true;
        store.put(log);
      }
      resolve();
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

async function outboxIncrementRetry(id) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    const store = tx.objectStore(OUTBOX_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const log = getReq.result;
      if (log) {
        log.retries = (log.retries || 0) + 1;
        store.put(log);
      }
      resolve();
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

async function outboxGetAll(limit = 500) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readonly");
    const store = tx.objectStore(OUTBOX_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result.slice(0, limit));
    req.onerror = () => reject(req.error);
  });
}

async function outboxDelete(id) {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    const store = tx.objectStore(OUTBOX_STORE);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function outboxClearSynced() {
  const db = await initOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, "readwrite");
    const store = tx.objectStore(OUTBOX_STORE);
    const index = store.index("synced");
    const req = index.openCursor(IDBKeyRange.only(true));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
}

// Envia log de exibição de playlist SEM autenticação (endpoint público)
// Usa OUTBOX (IndexedDB) + fire-and-forget com retry exponencial
async function sendPlaylistLog(base, payload) {
  const idempotencyKey = `${payload.playlist_slug}:${payload.media_id}:${payload.viewed_at || Date.now()}:${payload.device_id || "unknown"}`;
  const logEntry = { ...payload, idempotency_key: idempotencyKey };

  // 1. Salva no outbox local (IndexedDB) — NUNCA falha
  await outboxAdd(logEntry);

  // 2. Tenta enviar imediatamente (fire-and-forget)
  try {
    const r = await fetch(`${base}/playlist-logs/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(logEntry),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const resp = await r.json();
    // Marca como sincronizado no outbox
    // Nota: não temos o ID local aqui, mas o backend retorna ID
    // O player fará sync periódico via /ack
    return { ...resp, fromOutbox: false };
  } catch(e) {
    // Falhou — fica no outbox para retry posterior
    throw e;
  }
}

// Background sync: envia logs não sincronizados do outbox
async function syncOutboxLogs(base) {
  const unsynced = await outboxGetUnsynced(50);
  if (!unsynced.length) return { sent: 0, failed: 0 };

  let sent = 0, failed = 0;
  for (const log of unsynced) {
    try {
      const r = await fetch(`${base}/playlist-logs/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(log),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await outboxMarkSynced(log.id);
      sent++;
    } catch(e) {
      await outboxIncrementRetry(log.id);
      failed++;
      // Backoff: para no primeiro erro de rede
      if (failed === 1 && e instanceof TypeError) break;
    }
  }
  return { sent, failed };
}

// ACK: confirma logs sincronizados com backend
async function ackSyncedLogs(base, logIds) {
  try {
    const r = await fetch(`${base}/playlist-logs/ack`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ log_ids: logIds }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch(e) {
    throw e;
  }
}

// Retry manual: busca logs pendentes do backend
async function retryPendingLogs(base, filters = {}) {
  try {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k,v]) => { if(v) params.set(k, v); });
    const r = await fetch(`${base}/playlist-logs/retry?${params}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(filters),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch(e) {
    throw e;
  }
}

// ──────────────────────────────────────────────────────────────
// PERSIST SETTINGS
// ──────────────────────────────────────────────────────────────
const SETTINGS_KEY = "mediacast_settings_v2";
const SESSION_KEY  = "mediacast_session_v2";

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); } catch { return {}; }
}
function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}
function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
}
function saveSession(s) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch {}
}
function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch {}
}

// ──────────────────────────────────────────────────────────────
// CONSTANTS
// ──────────────────────────────────────────────────────────────
const RESOLUTIONS = [
  {key:"480p", lbl:"SD",   sub:"480p",  w:854,  h:480 },
  {key:"720p", lbl:"HD",   sub:"720p",  w:1280, h:720 },
  {key:"1080p",lbl:"FHD",  sub:"1080p", w:1920, h:1080},
  {key:"1440p",lbl:"QHD",  sub:"1440p", w:2560, h:1440},
  {key:"4K",   lbl:"4K",   sub:"UHD",   w:3840, h:2160},
  {key:"fill", lbl:"FILL", sub:"tela",  w:null, h:null },
];
const TRANSITIONS = [
  {key:"fade",       ico:"✦", lbl:"FADE"},
  {key:"slide-left", ico:"→", lbl:"SLIDE →"},
  {key:"slide-up",   ico:"↑", lbl:"SLIDE ↑"},
  {key:"zoom-in",    ico:"▥", lbl:"ZOOM"},
  {key:"flip",       ico:"⏳", lbl:"FLIP"},
  {key:"glitch",     ico:"▶", lbl:"GLITCH"},
  {key:"dissolve",   ico:"◆", lbl:"DISSOLVE"},
  {key:"none",       ico:"░", lbl:"CORTE"},
];
const FIT_MODES = [
  {key:"contain", lbl:"CONTER"},
  {key:"cover",   lbl:"COBRIR"},
  {key:"fill",    lbl:"ESTICAR"},
];
const TICKER_SPEEDS = [
  {key:"slow",  lbl:"LENTA",  dur:30},
  {key:"med",   lbl:"MÉDIA",  dur:18},
  {key:"fast",  lbl:"RÁPIDA", dur:10},
];

// ──────────────────────────────────────────────────────────────
// UTILS
// ──────────────────────────────────────────────────────────────
const pad    = n => String(n).padStart(2,"0");
const nowTime= () => { const n=new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}:${pad(n.getSeconds())}`; };
const nowDate= () => { const n=new Date(); return `${n.getFullYear()}-${pad(n.getMonth()+1)}-${pad(n.getDate())}`; };
const fmtSec = s  => { if(!s)return"0:00"; const m=Math.floor(s/60),ss=Math.floor(s%60); return `${m}:${pad(ss)}`; };
const fmtSize= b  => !b?"":(b>1048576?`${(b/1048576).toFixed(1)}MB`:`${(b/1024).toFixed(0)}KB`);
const dateStr= d  => { const dt=new Date(d); return `${pad(dt.getDate())}/${pad(dt.getMonth()+1)}`; };

function isInSchedule(c) {
  if(!c) return false;
  const today=nowDate(), sd=c.start_date, ed=c.end_date;
  if(today<sd||today>ed) return false;
  const now=nowTime().substring(0,5);
  const st=(c.start_time||"00:00").substring(0,5);
  const et=(c.end_time||"23:59").substring(0,5);
  return now>=st && now<=et;
}
function scheduleStatus(c) {
  if(!c) return {status:"none",label:"SEM CAMPANHA",cls:"off"};
  const today=nowDate();
  if(today<c.start_date) return {status:"pending",label:"AGUARDANDO INÍCIO",cls:"warn"};
  if(today>c.end_date)   return {status:"ended",  label:"ENCERRADA",cls:"off"};
  const now=nowTime().substring(0,5);
  const st=(c.start_time||"00:00").substring(0,5);
  const et=(c.end_time||"23:59").substring(0,5);
  if(now<st) return {status:"before",label:`INICIA ÀS ${st}`,cls:"warn"};
  if(now>et) return {status:"after", label:`ENCERROU ÀS ${et}`,cls:"off"};
  return {status:"live",label:"ON AIR",cls:"live"};
}
function secsUntil(timeStr) {
  const now=new Date(), t=new Date(now);
  const [h,m]=(timeStr||"00:00").substring(0,5).split(":").map(Number);
  t.setHours(h,m,0,0);
  if(t<=now) t.setDate(t.getDate()+1);
  return Math.max(0,Math.floor((t-now)/1000));
}

// ──────────────────────────────────────────────────────────────
// TOAST STORE
// ──────────────────────────────────────────────────────────────
let _tid=0; const _tl=new Set(); const _ts={items:[]};
const toast={
  _e(){ _tl.forEach(f=>f([..._ts.items])); },
  show(msg,type="info",dur=3500){
    const id=++_tid;
    _ts.items=[..._ts.items,{id,msg,type}]; this._e();
    setTimeout(()=>{ _ts.items=_ts.items.filter(t=>t.id!==id); this._e(); },dur);
  },
  ok:  m=>toast.show(m,"ok"),
  err: m=>toast.show(m,"err",5000),
  info:m=>toast.show(m,"info"),
  warn:m=>toast.show(m,"warn"),
};
function useToasts(){ const[i,s]=useState([]); useEffect(()=>{_tl.add(s);return()=>_tl.delete(s)},[]);return i; }

// ──────────────────────────────────────────────────────────────
// HOOKS
// ──────────────────────────────────────────────────────────────
function useClock(){ const[t,s]=useState(nowTime()); useEffect(()=>{const i=setInterval(()=>s(nowTime()),1000);return()=>clearInterval(i)},[]);return t; }
function useInterval(fn,ms){ const r=useRef(fn); useEffect(()=>{r.current=fn},[fn]); useEffect(()=>{if(ms===null)return;const i=setInterval(()=>r.current(),ms);return()=>clearInterval(i)},[ms]); }

// ──────────────────────────────────────────────────────────────
// STYLES
// ──────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;500;700;900&family=Rajdhani:wght@400;500;600;700&family=Share+Tech+Mono&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#040407;--bg2:#0b0b11;--bg3:#11111a;--bg4:#181825;--bg5:#1f1f30;
  --b1:#ffffff09;--b2:#ffffff14;--b3:#ffffff22;--b4:#ffffff35;
  --neon:#00f5c4;--neon2:#00aaff;--neon3:#b060ff;
  --amber:#ffb300;--red:#ff3355;--green:#00e676;--orange:#ff6b35;
  --text:#dde0f0;--muted:#35364a;--muted2:#5a5c78;--muted3:#8888aa;
  --r:10px;--rsm:6px;--rxs:4px;
  --glow-n:0 0 18px #00f5c440,0 0 50px #00f5c415;
  --glow-a:0 0 18px #ffb30050;
  --glow-r:0 0 14px #ff335540;
  --shadow:0 8px 40px #00000099;
}
html,body,#root{height:100%;min-height:100%;overflow:hidden}
body{font-family:'Rajdhani',sans-serif;background:var(--bg);color:var(--text);user-select:none}

/* grain */
body::after{content:'';position:fixed;inset:0;z-index:9997;pointer-events:none;opacity:.65;
  background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.04'/%3E%3C/svg%3E")}

/* ── LAYOUT ──────────────────────────────────────── */
.app{display:flex;height:100vh;overflow:hidden;position:relative}
.app.kiosk .sidebar,.app.kiosk .ctrl-bar,.app.kiosk .log-panel{display:none!important}
:fullscreen .sidebar,:fullscreen .ctrl-bar,:fullscreen .log-panel,
:-webkit-full-screen .sidebar,:-webkit-full-screen .ctrl-bar{display:none!important}

/* ── SIDEBAR ─────────────────────────────────────── */
.sidebar{
  width:290px;min-width:290px;background:var(--bg2);border-right:1px solid var(--b2);
  display:flex;flex-direction:column;overflow:hidden;z-index:60;position:relative;
  transition:width .3s cubic-bezier(.4,0,.2,1),min-width .3s cubic-bezier(.4,0,.2,1)
}
.sidebar.collapsed{width:0;min-width:0;border-right:none}
.sb-inner{width:290px;min-width:290px;height:100%;display:flex;flex-direction:column;overflow:hidden}
.sb-tab{
  position:absolute;right:-18px;top:50%;transform:translateY(-50%);
  width:18px;height:56px;background:var(--bg2);border:1px solid var(--b2);border-left:none;
  border-radius:0 8px 8px 0;cursor:pointer;display:flex;align-items:center;justify-content:center;
  color:var(--muted2);font-size:8px;z-index:61;transition:color .15s;
  writing-mode:vertical-rl;letter-spacing:2px;font-family:'Share Tech Mono',monospace
}
.sb-tab:hover{color:var(--neon)}

/* tabs inside sidebar */
.sb-tabs{display:flex;border-bottom:1px solid var(--b2);flex-shrink:0}
.sb-tab-btn{
  flex:1;padding:9px 4px;font-family:'Share Tech Mono',monospace;font-size:9px;
  color:var(--muted2);background:none;border:none;border-bottom:2px solid transparent;
  cursor:pointer;letter-spacing:1px;transition:all .15s;text-align:center
}
.sb-tab-btn:hover{color:var(--text)}
.sb-tab-btn.active{color:var(--neon);border-bottom-color:var(--neon)}

.sb-scroll{flex:1;overflow-y:auto;overflow-x:hidden}
.sb-scroll::-webkit-scrollbar{width:2px}
.sb-scroll::-webkit-scrollbar-thumb{background:var(--b2)}

/* ── BRAND ───────────────────────────────────────── */
.brand{padding:16px 18px 12px;border-bottom:1px solid var(--b1);display:flex;align-items:center;gap:10px;flex-shrink:0}
.brand-mark{width:36px;height:36px;border-radius:9px;flex-shrink:0;
  background:linear-gradient(135deg,var(--neon),var(--neon2));
  display:flex;align-items:center;justify-content:center;font-size:18px;
  box-shadow:0 0 14px #00f5c428}
.brand-name{font-family:'Orbitron',monospace;font-size:12px;font-weight:700;letter-spacing:2px;color:var(--neon);text-shadow:var(--glow-n)}
.brand-ver{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:2px;margin-top:1px}
.brand-clock{margin-left:auto;text-align:right}
.brand-time{font-family:'Orbitron',monospace;font-size:11px;color:var(--muted3);letter-spacing:1px}
.brand-date{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);margin-top:1px}

/* ── SECTION ─────────────────────────────────────── */
.sec{padding:10px 14px;border-bottom:1px solid var(--b1)}
.sec-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:2px;text-transform:uppercase;margin-bottom:7px;display:flex;align-items:center;justify-content:space-between}

/* ── INPUTS ──────────────────────────────────────── */
.inp{width:100%;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  padding:7px 10px;color:var(--text);font-family:'Share Tech Mono',monospace;font-size:11px;
  outline:none;transition:border-color .2s,box-shadow .2s}
.inp:focus{border-color:var(--neon);box-shadow:0 0 0 2px #00f5c410}
.inp::placeholder{color:var(--muted2)}
select.inp{appearance:none;cursor:pointer;padding-right:28px;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%235a5c78' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 10px center}
select.inp option{background:#11111a}
textarea.inp{resize:none;min-height:52px;line-height:1.5}

/* ── BUTTONS ─────────────────────────────────────── */
.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;
  border-radius:var(--rsm);font-family:'Share Tech Mono',monospace;font-size:10px;
  letter-spacing:.5px;border:1px solid transparent;cursor:pointer;transition:all .15s;white-space:nowrap}
.btn-neon{background:var(--neon);color:#000;border-color:var(--neon);font-weight:700}
.btn-neon:hover{box-shadow:var(--glow-n)}
.btn-ghost{background:transparent;color:var(--muted2);border-color:var(--b2)}
.btn-ghost:hover{border-color:var(--b3);color:var(--text)}
.btn-sm{padding:5px 10px;font-size:9px}
.btn:disabled{opacity:.4;cursor:not-allowed}

/* ── API CONNECT ─────────────────────────────────── */
.connect-row{display:flex;gap:6px;margin-bottom:7px}
.api-status{display:flex;align-items:center;gap:6px;font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted2)}
.dot{width:5px;height:5px;border-radius:50%;background:var(--muted);flex-shrink:0}
.dot.on{background:var(--green);box-shadow:0 0 7px var(--green);animation:dotpulse 2s infinite}
.dot.off{background:var(--red)}
@keyframes dotpulse{0%,100%{opacity:1}50%{opacity:.35}}

/* ── SCHEDULE BLOCK ──────────────────────────────── */
.sch-block{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);overflow:hidden}
.sch-row{display:flex;justify-content:space-between;align-items:center;padding:6px 11px;border-bottom:1px solid var(--b1);font-size:12px}
.sch-row:last-child{border-bottom:none}
.sch-k{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:.5px}
.sch-v{font-family:'Share Tech Mono',monospace;font-size:10px;font-weight:600}
.sch-v.live{color:var(--green)}
.sch-v.warn{color:var(--amber)}
.sch-v.off{color:var(--red)}

/* countdown ring */
.ctr-wrap{display:flex;justify-content:center;padding:10px 0 4px}
.ctr{position:relative;width:76px;height:76px}
.ctr svg{transform:rotate(-90deg)}
.ctr circle{fill:none;stroke-width:3;stroke-linecap:round}
.ctr .ctr-bg{stroke:var(--b2)}
.ctr .ctr-fg{stroke:var(--neon);filter:drop-shadow(0 0 3px var(--neon))}
.ctr-txt{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ctr-time{font-family:'Orbitron',monospace;font-size:14px;font-weight:700;color:var(--neon);text-shadow:var(--glow-n);line-height:1}
.ctr-unit{font-family:'Share Tech Mono',monospace;font-size:7px;color:var(--muted2);letter-spacing:1px;margin-top:2px}

/* ── RESOLUTION ──────────────────────────────────── */
.res-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.res-btn{padding:7px 3px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);font-family:'Share Tech Mono',monospace;font-size:9px;cursor:pointer;
  text-align:center;transition:all .15s;line-height:1.4}
.res-btn:hover{border-color:var(--b3);color:var(--text)}
.res-btn.active{border-color:var(--neon);color:var(--neon);background:#00f5c40c}
.res-lbl{font-size:11px;font-weight:700;display:block}
.res-sub{font-size:7px;opacity:.6}

.row2{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:4px}
.row3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-top:4px}
.pill{padding:6px 4px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);font-family:'Share Tech Mono',monospace;font-size:8px;cursor:pointer;
  text-align:center;transition:all .15s;letter-spacing:.5px;line-height:1.4}
.pill:hover{border-color:var(--b3);color:var(--text)}
.pill.active{border-color:var(--neon2);color:var(--neon2);background:#00aaff0c}
.pill.active-n3{border-color:var(--neon3);color:var(--neon3);background:#b060ff0c}
.pill-ico{font-size:13px;display:block;margin-bottom:2px}

/* slider */
.slider-row{display:flex;align-items:center;gap:8px;margin-top:5px}
.slider{flex:1;-webkit-appearance:none;height:3px;border-radius:2px;background:var(--b3);outline:none;cursor:pointer}
.slider::-webkit-slider-thumb{-webkit-appearance:none;width:11px;height:11px;border-radius:50%;cursor:pointer}
.slider.amber::-webkit-slider-thumb{background:var(--amber);box-shadow:0 0 5px var(--amber)}
.slider.neon::-webkit-slider-thumb{background:var(--neon);box-shadow:0 0 5px var(--neon)}
.slider-val{font-family:'Orbitron',monospace;font-size:10px;min-width:26px;text-align:right}
.slider-val.amber{color:var(--amber)}
.slider-val.neon{color:var(--neon)}

/* toggle */
.toggle-row{display:flex;align-items:center;justify-content:space-between;padding:4px 0}
.toggle-lbl{font-family:'Share Tech Mono',monospace;font-size:10px;color:var(--muted3)}
.toggle{position:relative;width:32px;height:16px;cursor:pointer}
.toggle input{opacity:0;width:0;height:0}
.toggle-track{position:absolute;inset:0;background:var(--bg4);border:1px solid var(--b2);border-radius:99px;transition:all .2s}
.toggle input:checked+.toggle-track{background:var(--neon);border-color:var(--neon);box-shadow:0 0 8px var(--neon)}
.toggle-thumb{position:absolute;width:10px;height:10px;background:#000;border-radius:50%;top:2px;left:2px;transition:transform .2s}
.toggle input:checked~.toggle-thumb{transform:translateX(16px);background:#000}

/* ── TICKER ──────────────────────────────────────── */
.ticker-preview{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  padding:6px 10px;margin-top:6px;font-family:'Share Tech Mono',monospace;font-size:10px;
  color:var(--muted3);overflow:hidden;white-space:nowrap;letter-spacing:.5px}

/* ── QUEUE PANEL ─────────────────────────────────── */
.queue-item{
  display:flex;align-items:center;gap:8px;padding:7px 10px;
  border-radius:var(--rsm);border:1px solid transparent;margin-bottom:3px;
  background:var(--bg3);cursor:pointer;transition:all .15s;position:relative;overflow:hidden
}
.queue-item:hover{border-color:var(--b2)}
.queue-item.active-q{border-color:var(--neon);background:#00f5c408}
.queue-item.active-q::before{content:'';position:absolute;left:0;top:0;bottom:0;width:2px;background:var(--neon);box-shadow:0 0 6px var(--neon)}
.queue-order{font-family:'Orbitron',monospace;font-size:9px;color:var(--muted);width:14px;text-align:center;flex-shrink:0}
.queue-info{flex:1;min-width:0}
.queue-name{font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.queue-meta{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);margin-top:1px}
.queue-sch{font-family:'Share Tech Mono',monospace;font-size:8px}
.queue-sch.live{color:var(--green)}
.queue-sch.warn{color:var(--amber)}
.queue-sch.off{color:var(--muted2)}
.queue-rm{background:none;border:none;color:var(--muted2);cursor:pointer;font-size:12px;padding:2px 4px;border-radius:3px;opacity:0;transition:opacity .15s}
.queue-item:hover .queue-rm{opacity:1}
.queue-rm:hover{color:var(--red)}

/* Drag styles for queue items */
.queue-item-drag.dragging{opacity:0.4;transform:scale(1.01);box-shadow:0 4px 20px #00f5c430}
.queue-item-drag{cursor:grab}
.queue-item-drag:active{cursor:grabbing}

/* ── PLAYLIST QUEUE PANEL ─────────────────────────── */
.queue-list{display:flex;flex-direction:column;gap:3px}
.queue-item-drag{
  display:flex;align-items:center;gap:8px;padding:7px 10px;
  border-radius:var(--rsm);border:1px solid transparent;margin-bottom:3px;
  background:var(--bg3);cursor:grab;transition:all .15s;position:relative;overflow:hidden
}
.queue-item-drag:hover{border-color:var(--b2)}
.queue-item-drag.dragging{opacity:0.4;transform:scale(1.01);box-shadow:0 4px 20px #00f5c430}
.queue-schedule-row{display:flex;align-items:center;gap:8px;margin-top:3px;flex-wrap:wrap}
.queue-sch{font-family:'Share Tech Mono',monospace;font-size:7px;padding:2px 5px;border-radius:99px;background:var(--bg2)}
.queue-sch.live{color:var(--green);background:#00e67615;border:1px solid #00e67630}
.queue-sch.warn{color:var(--amber);background:#ffb30015;border:1px solid #ffb30030}
.queue-status{font-family:'Share Tech Mono',monospace;font-size:7px;padding:2px 5px;border-radius:99px;background:var(--bg2)}
.queue-status.status-pending{color:var(--muted2)}
.queue-status.status-playing{color:var(--neon);background:#00f5c415;border:1px solid #00f5c430}
.queue-status.status-done{color:var(--green);background:#00e67615;border:1px solid #00e67630}
.queue-status.status-skipped{color:var(--red);background:#ff335515;border:1px solid #ff335530}
.queue-count{font-family:'Share Tech Mono',monospace;font-size:7px;color:var(--muted2)}

/* Media list drag styles */
.mi.dragging{opacity:0.4;transform:scale(1.01);box-shadow:0 4px 20px #00f5c430}
.mi-ord{cursor:grab}

/* ── PLAYLIST ────────────────────────────────────── */
.pl-header{display:flex;align-items:center;justify-content:space-between;padding:8px 14px 5px;flex-shrink:0}
.pl-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:2px}
.pl-actions{display:flex;gap:3px}
.pl-act{padding:3px 7px;background:var(--bg3);border:1px solid var(--b2);border-radius:99px;
  color:var(--muted2);font-family:'Share Tech Mono',monospace;font-size:8px;cursor:pointer;transition:all .15s;letter-spacing:.5px}
.pl-act:hover{border-color:var(--b3);color:var(--text)}
.pl-act.on{border-color:var(--neon);color:var(--neon)}

.media-list{overflow-y:auto;padding:3px 8px 8px}
.media-list::-webkit-scrollbar{width:2px}
.media-list::-webkit-scrollbar-thumb{background:var(--b2);border-radius:2px}
.mi{
  display:flex;align-items:center;gap:7px;padding:7px 9px;
  border-radius:var(--rsm);border:1px solid transparent;cursor:pointer;
  transition:all .15s;margin-bottom:2px;position:relative;overflow:hidden
}
.mi:hover{background:var(--bg3);border-color:var(--b2)}
.mi.cur{background:#00f5c408;border-color:#00f5c428}
.mi-bar{position:absolute;left:0;top:3px;bottom:3px;width:2px;background:var(--neon);box-shadow:0 0 6px var(--neon)}
.mi-ord{font-family:'Orbitron',monospace;font-size:8px;color:var(--muted);width:14px;text-align:center;flex-shrink:0}
.mi-thumb{width:44px;height:28px;background:var(--bg);border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;border:1px solid var(--b2);overflow:hidden}
.mi-info{flex:1;min-width:0}
.mi-name{font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:1px}
.mi-meta{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2)}
.mi-live{font-family:'Orbitron',monospace;font-size:6px;color:var(--neon);letter-spacing:1px;animation:blink-live .8s step-end infinite}
@keyframes blink-live{0%,100%{opacity:1}50%{opacity:0}}
.mi-dl{background:none;border:none;color:var(--muted2);cursor:pointer;font-size:12px;padding:3px;border-radius:3px;opacity:0;transition:all .15s;flex-shrink:0}
.mi:hover .mi-dl{opacity:1}
.mi-dl:hover{color:var(--neon2)}
.mi-prog{position:absolute;bottom:0;left:0;height:2px;background:var(--neon);border-radius:0 2px 0 0;box-shadow:0 0 4px var(--neon);transition:width .5s linear;pointer-events:none}
.mi-prog.img-prog{background:var(--amber);box-shadow:0 0 4px var(--amber)}

/* ── STATS PANEL ─────────────────────────────────── */
.stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
.stat-card{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);padding:9px 11px}
.stat-num{font-family:'Orbitron',monospace;font-size:20px;font-weight:900;line-height:1;margin-bottom:2px}
.stat-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:1px}
.stat-sub{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);margin-top:2px}

/* progress bar (goal) */
.goal-bar{height:3px;background:var(--b2);border-radius:2px;margin-top:5px;overflow:hidden}
.goal-fill{height:100%;border-radius:2px;transition:width .5s ease}

/* mini chart */
.mini-chart{display:flex;align-items:flex-end;gap:2px;height:36px;margin-bottom:8px;padding:0 1px}
.mbar{flex:1;border-radius:2px 2px 0 0;opacity:.55;transition:opacity .1s;min-height:3px;position:relative;cursor:default}
.mbar:hover{opacity:1}
.mbar.today{opacity:1}
.mbar-tip{
  position:absolute;bottom:calc(100%+4px);left:50%;transform:translateX(-50%);
  background:var(--bg4);border:1px solid var(--b2);border-radius:3px;
  padding:2px 5px;font-family:'Share Tech Mono',monospace;font-size:8px;
  white-space:nowrap;opacity:0;transition:opacity .1s;color:var(--text);z-index:10;pointer-events:none
}
.mbar:hover .mbar-tip{opacity:1}

/* insertion card */
.ins-card{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);padding:9px 12px;
  display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;position:relative;overflow:hidden}
.ins-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:2px;
  background:linear-gradient(180deg,var(--neon),var(--neon2))}
.ins-num{font-family:'Orbitron',monospace;font-size:28px;font-weight:900;color:var(--neon);text-shadow:var(--glow-n);line-height:1}
.ins-rt{text-align:right}
.ins-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:1px}
.ins-date{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);margin-top:1px}
.ins-pend{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--amber);margin-top:2px}

.sync-btn{width:100%;padding:7px;background:transparent;border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);font-family:'Share Tech Mono',monospace;font-size:9px;letter-spacing:1px;
  cursor:pointer;transition:all .2s;display:flex;align-items:center;justify-content:center;gap:6px}
.sync-btn:hover{border-color:var(--neon);color:var(--neon)}
.sync-btn.syncing{color:var(--amber);border-color:var(--amber);animation:pulse .8s ease infinite}
.sync-btn.synced{color:var(--green);border-color:var(--green)}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.45}}

/* ── LOG PANEL ───────────────────────────────────── */
.log-panel{background:var(--bg2);border-top:1px solid var(--b2);height:0;overflow:hidden;transition:height .3s ease;flex-shrink:0}
.log-panel.open{height:120px}
.log-inner{height:100%;overflow-y:auto;padding:6px 12px}
.log-inner::-webkit-scrollbar{width:2px}
.log-inner::-webkit-scrollbar-thumb{background:var(--b2)}
.log-row{display:flex;gap:8px;padding:2px 0;border-bottom:1px solid var(--b1);font-family:'Share Tech Mono',monospace;font-size:9px}
.log-t{color:var(--muted2);flex-shrink:0;min-width:38px}
.log-m{flex:1}
.log-m.ok{color:var(--green)}
.log-m.err{color:var(--red)}
.log-m.info{color:var(--neon)}
.log-m.warn{color:var(--amber)}

/* ── PLAYER AREA ─────────────────────────────────── */
.player-area{flex:1;display:flex;flex-direction:column;position:relative;background:#000;overflow:hidden;min-width:0}

/* ── STAGE ───────────────────────────────────────── */
.stage{flex:1;position:relative;display:flex;align-items:center;justify-content:center;
  background:#000;overflow:hidden;cursor:none}
.stage.show-cur{cursor:default}

.stage-media{display:flex;align-items:center;justify-content:center;overflow:hidden}
.stage-media.fill{position:absolute;inset:0}
.stage-media img,.stage-media video{width:100%;height:100%;display:block}
.fit-contain img,.fit-contain video{object-fit:contain}
.fit-cover   img,.fit-cover   video{object-fit:cover}
.fit-fill    img,.fit-fill    video{object-fit:fill}

/* transitions */
.tr-fade        {animation:tr-fade        .55s ease            both}
.tr-slide-left  {animation:tr-slide-left  .45s cubic-bezier(.4,0,.2,1) both}
.tr-slide-up    {animation:tr-slide-up    .45s cubic-bezier(.4,0,.2,1) both}
.tr-zoom-in     {animation:tr-zoom-in     .5s  cubic-bezier(.4,0,.2,1) both}
.tr-flip        {animation:tr-flip        .6s  cubic-bezier(.4,0,.2,1) both}
.tr-glitch      {animation:tr-glitch      .5s  steps(1)        both}
.tr-dissolve    {animation:tr-dissolve    .7s  ease             both}
.tr-none        {}
@keyframes tr-fade       {from{opacity:0}to{opacity:1}}
@keyframes tr-slide-left {from{transform:translateX(50px);opacity:0}to{transform:none;opacity:1}}
@keyframes tr-slide-up   {from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
@keyframes tr-zoom-in    {from{transform:scale(1.08);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes tr-flip       {from{transform:perspective(600px) rotateY(45deg);opacity:0}to{transform:perspective(600px) rotateY(0);opacity:1}}
@keyframes tr-glitch     {0%{clip-path:inset(30% 0 50% 0);transform:translateX(-8px)}
                          20%{clip-path:inset(60% 0 10% 0);transform:translateX(8px)}
                          40%{clip-path:inset(10% 0 80% 0);transform:translateX(-4px)}
                          60%{clip-path:inset(80% 0 5% 0); transform:translateX(4px)}
                          80%{clip-path:none;transform:none;opacity:.8}
                          100%{clip-path:none;transform:none;opacity:1}}
@keyframes tr-dissolve   {0%{opacity:0;filter:blur(12px)}100%{opacity:1;filter:blur(0)}}

/* scanlines */
.scanlines{position:absolute;inset:0;pointer-events:none;z-index:4;
  background:repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,.02) 2px,rgba(0,0,0,.02) 4px)}

/* vignette */
.vignette{position:absolute;inset:0;pointer-events:none;z-index:5;
  background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,.55) 100%)}

/* ── TICKER ──────────────────────────────────────── */
.ticker-bar{
  position:absolute;bottom:0;left:0;right:0;z-index:20;
  background:linear-gradient(90deg,#000000e0,#000000a0);
  border-top:1px solid var(--neon);padding:5px 0;overflow:hidden;
  display:flex;align-items:center
}
.ticker-label{
  font-family:'Orbitron',monospace;font-size:9px;font-weight:700;
  color:var(--neon);letter-spacing:2px;padding:0 14px;flex-shrink:0;
  border-right:1px solid var(--neon);margin-right:0;text-shadow:var(--glow-n)
}
.ticker-scroll{flex:1;overflow:hidden;white-space:nowrap}
.ticker-text{
  display:inline-block;font-family:'Share Tech Mono',monospace;font-size:11px;color:var(--text);
  padding-left:100%;letter-spacing:.5px
}
/* speed classes */
.ticker-text.slow    {animation:ticker linear 30s infinite}
.ticker-text.med     {animation:ticker linear 18s infinite}
.ticker-text.fast    {animation:ticker linear 10s infinite}
@keyframes ticker{from{transform:translateX(0)}to{transform:translateX(-200%)}}

/* ── OVERLAY TEXT ────────────────────────────────── */
.overlay-txt{
  position:absolute;z-index:15;pointer-events:none;
  font-family:'Orbitron',monospace;font-weight:700;letter-spacing:1px;
  text-shadow:0 2px 8px #000,0 0 20px currentColor
}
.overlay-tl{top:16px;left:16px}
.overlay-tr{top:16px;right:16px;text-align:right}
.overlay-bl{bottom:48px;left:16px}
.overlay-br{bottom:48px;right:16px;text-align:right}
.overlay-c{top:50%;left:50%;transform:translate(-50%,-50%);text-align:center}

/* ── HUD ─────────────────────────────────────────── */
.hud{position:absolute;inset:0;pointer-events:none;z-index:12;display:flex;flex-direction:column;transition:opacity .4s ease}
.hud.hidden{opacity:0}
.hud-top{display:flex;justify-content:space-between;align-items:flex-start;padding:12px}
.hud-bot{display:flex;justify-content:space-between;align-items:flex-end;padding:12px;margin-top:auto}
.chip{background:#00000088;backdrop-filter:blur(8px);border:1px solid var(--b2);border-radius:5px;
  padding:4px 9px;font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted2);letter-spacing:1px;display:flex;align-items:center;gap:5px}
.chip.live{border-color:#00f5c438;color:var(--neon)}
.chip.live::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--neon);animation:dotpulse 1s infinite}
.chip.warn{border-color:#ffb30038;color:var(--amber)}
.chips{display:flex;gap:5px}
.ins-flash{font-family:'Orbitron',monospace;font-size:10px;color:var(--neon);text-shadow:var(--glow-n);
  letter-spacing:2px;animation:flash-up 2.8s ease forwards;pointer-events:none}
@keyframes flash-up{0%{opacity:0;transform:translateY(6px)}8%{opacity:1;transform:none}75%{opacity:1}100%{opacity:0}}

/* ── SCRUBBER ────────────────────────────────────── */
.scrub-wrap{position:absolute;bottom:0;left:0;right:0;height:22px;cursor:pointer;
  display:flex;align-items:flex-end;z-index:14;pointer-events:all}
.scrub-track{position:absolute;bottom:0;left:0;right:0;height:3px;background:var(--b1);transition:height .15s}
.scrub-wrap:hover .scrub-track{height:5px}
.scrub-fill{height:100%;background:linear-gradient(90deg,var(--neon),var(--neon2));
  border-radius:0 2px 2px 0;box-shadow:0 0 5px var(--neon);position:relative}
.scrub-thumb{position:absolute;right:-5px;top:50%;transform:translateY(-50%);
  width:10px;height:10px;border-radius:50%;background:var(--neon);
  box-shadow:var(--glow-n);opacity:0;transition:opacity .15s}
.scrub-wrap:hover .scrub-thumb{opacity:1}
.scrub-time{position:absolute;bottom:10px;font-family:'Share Tech Mono',monospace;font-size:9px;
  color:var(--text);background:#000000b0;padding:2px 5px;border-radius:3px;transform:translateX(-50%);pointer-events:none}

/* ── OFF / STANDBY ───────────────────────────────── */
.off-screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
  background:radial-gradient(ellipse at center,#0a0a14 0%,#000 70%);z-index:3}
.off-ico{font-size:56px;opacity:.1;margin-bottom:12px}
.off-title{font-family:'Orbitron',monospace;font-size:11px;color:var(--muted);letter-spacing:4px;margin-bottom:5px}
.off-sub{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted);opacity:.5;letter-spacing:1px}
.standby{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#000;z-index:3}
.sb-clock{font-family:'Orbitron',monospace;font-size:72px;font-weight:900;color:var(--muted);letter-spacing:4px;line-height:1;opacity:.18;margin-bottom:10px}
.sb-lbl{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted);opacity:.22;letter-spacing:3px}
.sb-next{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--amber);opacity:.32;margin-top:8px;letter-spacing:1px}

/* ── PiP PREVIEW ─────────────────────────────────── */
.pip{
  position:absolute;bottom:72px;right:12px;width:180px;height:101px;z-index:30;
  border:1px solid var(--neon);border-radius:var(--rsm);overflow:hidden;
  box-shadow:0 0 16px #00f5c430,var(--shadow);cursor:move
}
.pip-lbl{position:absolute;top:4px;left:6px;font-family:'Share Tech Mono',monospace;
  font-size:8px;color:var(--neon);letter-spacing:1px;text-shadow:var(--glow-n)}
.pip-close{position:absolute;top:3px;right:5px;background:none;border:none;
  color:var(--muted2);cursor:pointer;font-size:12px;line-height:1;transition:color .15s}
.pip-close:hover{color:var(--red)}
.pip img,.pip video{width:100%;height:100%;object-fit:contain;background:#000}

/* ── CTRL BAR ────────────────────────────────────── */
.ctrl-bar{padding:0 16px;height:60px;background:var(--bg2);border-top:1px solid var(--b2);
  display:flex;align-items:center;gap:8px;flex-shrink:0}
.ctrl{width:32px;height:32px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;
  transition:all .15s;flex-shrink:0}
.ctrl:hover{border-color:var(--b3);color:var(--text)}
.ctrl.on{border-color:var(--neon);color:var(--neon);background:#00f5c40a}
.ctrl.warn{border-color:var(--amber);color:var(--amber);background:#ffb3000a}
.ctrl.danger{border-color:var(--red);color:var(--red)}
.play-ctrl{width:42px;height:42px;background:var(--neon);color:#000;border-color:var(--neon);font-size:17px;border-radius:50%;transition:all .2s}
.play-ctrl:hover{box-shadow:var(--glow-n);transform:scale(1.05)}
.play-ctrl.paused{background:var(--bg3);color:var(--neon);border-color:var(--neon)}
.ctrl-sep{width:1px;height:20px;background:var(--b2);flex-shrink:0}
.ctrl-spacer{flex:1}
.ctrl-label{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted2);letter-spacing:1px;white-space:nowrap}
.vol-row{display:flex;align-items:center;gap:5px}
.vol-slider{-webkit-appearance:none;width:64px;height:3px;border-radius:2px;background:var(--b3);outline:none;cursor:pointer}
.vol-slider::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:10px;border-radius:50%;background:var(--neon);box-shadow:0 0 5px var(--neon);cursor:pointer}
.ins-badge{font-family:'Orbitron',monospace;font-size:10px;color:var(--neon);text-shadow:var(--glow-n);letter-spacing:1px}

/* ── TOAST ───────────────────────────────────────── */
.toasts{position:fixed;top:14px;right:14px;z-index:9999;display:flex;flex-direction:column;gap:5px;pointer-events:none}
.toast{background:var(--bg2);border:1px solid var(--b2);border-radius:var(--rsm);
  padding:8px 12px;font-family:'Share Tech Mono',monospace;font-size:10px;
  display:flex;align-items:center;gap:7px;animation:t-in .2s ease;backdrop-filter:blur(10px);min-width:200px}
.toast.ok  {border-left:3px solid var(--green);color:var(--green)}
.toast.err {border-left:3px solid var(--red);color:var(--red)}
.toast.info{border-left:3px solid var(--neon);color:var(--neon)}
.toast.warn{border-left:3px solid var(--amber);color:var(--amber)}
@keyframes t-in{from{transform:translateX(12px);opacity:0}to{transform:none;opacity:1}}

/* ── EMPTY ───────────────────────────────────────── */
.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px 14px;color:var(--muted);text-align:center;gap:6px}
.empty-ico{font-size:28px;opacity:.18}
.empty-txt{font-family:'Share Tech Mono',monospace;font-size:8px;letter-spacing:1px;opacity:.45}

/* ── img countdown animation ─────────────────────── */
@keyframes img-cnt{from{width:100%}to{width:0}}

/* ── FADE TO BLACK ───────────────────────────────── */
.fade-black{position:absolute;inset:0;background:#000;z-index:50;pointer-events:none;
  opacity:0;transition:opacity .8s ease}
.fade-black.active{opacity:1}

/* ── HOTKEYS MODAL ───────────────────────────────── */
.modal-overlay{position:fixed;inset:0;background:#00000090;backdrop-filter:blur(6px);
  z-index:200;display:flex;align-items:center;justify-content:center;padding:20px;
  animation:mo-in .15s ease}
@keyframes mo-in{from{opacity:0}to{opacity:1}}
.modal{background:var(--bg2);border:1px solid var(--b3);border-radius:var(--r);
  width:100%;max-width:560px;max-height:86vh;overflow:hidden;display:flex;flex-direction:column;
  box-shadow:var(--shadow);animation:md-in .2s ease}
@keyframes md-in{from{transform:translateY(16px);opacity:0}to{transform:none;opacity:1}}
.modal-head{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;
  border-bottom:1px solid var(--b2)}
.modal-title{font-family:'Orbitron',monospace;font-size:13px;font-weight:700;
  color:var(--neon);letter-spacing:2px;text-shadow:var(--glow-n)}
.modal-close{background:none;border:none;color:var(--muted2);cursor:pointer;font-size:20px;
  width:28px;height:28px;border-radius:6px;display:flex;align-items:center;justify-content:center;transition:all .15s}
.modal-close:hover{background:var(--bg3);color:var(--text)}
.modal-body{overflow-y:auto;padding:18px 22px}
.modal-body::-webkit-scrollbar{width:2px}
.modal-body::-webkit-scrollbar-thumb{background:var(--b2)}

/* hotkeys table */
.hk-section{margin-bottom:18px}
.hk-section-lbl{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--neon2);
  letter-spacing:2px;margin-bottom:8px;text-transform:uppercase}
.hk-row{display:flex;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid var(--b1)}
.hk-row:last-child{border-bottom:none}
.hk-key{display:flex;gap:4px;flex-shrink:0;min-width:90px}
.kbd{background:var(--bg4);border:1px solid var(--b3);border-radius:4px;
  padding:3px 7px;font-family:'Share Tech Mono',monospace;font-size:10px;
  color:var(--text);box-shadow:0 2px 0 var(--b3)}
.hk-desc{font-family:'Rajdhani',sans-serif;font-size:13px;color:var(--muted3)}

/* ── REPORT MODAL ────────────────────────────────── */
.report-block{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);padding:12px 14px;margin-bottom:10px}
.report-title{font-family:'Orbitron',monospace;font-size:10px;color:var(--neon);letter-spacing:1px;margin-bottom:8px}
.report-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
.report-stat{text-align:center;padding:8px 4px;background:var(--bg4);border-radius:var(--rxs)}
.report-num{font-family:'Orbitron',monospace;font-size:18px;font-weight:900;line-height:1;margin-bottom:2px}
.report-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:.5px}
.report-table{width:100%;border-collapse:collapse;font-size:12px}
.report-table th{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted2);
  padding:5px 8px;text-align:left;letter-spacing:1px;border-bottom:1px solid var(--b2)}
.report-table td{padding:5px 8px;border-bottom:1px solid var(--b1);font-family:'Share Tech Mono',monospace;font-size:10px}
.report-table tr:last-child td{border-bottom:none}
.export-row{display:flex;gap:8px;margin-top:12px}

/* ── SPLIT SCREEN ────────────────────────────────── */
.split-stage{display:grid;width:100%;height:100%}
.split-stage.h2{grid-template-columns:1fr 1fr}
.split-stage.v2{grid-template-rows:1fr 1fr}
.split-stage.h3{grid-template-columns:1fr 1fr 1fr}
.split-stage.pip-lg{grid-template-columns:2fr 1fr}
.split-cell{position:relative;overflow:hidden;background:#000;display:flex;align-items:center;justify-content:center;border:1px solid var(--b1)}
.split-cell img,.split-cell video{width:100%;height:100%;object-fit:contain;display:block}
.split-cell-lbl{position:absolute;top:4px;left:6px;font-family:'Share Tech Mono',monospace;
  font-size:8px;color:var(--muted2);letter-spacing:1px;pointer-events:none;z-index:2}
.split-empty{display:flex;align-items:center;justify-content:center;font-family:'Share Tech Mono',monospace;
  font-size:10px;color:var(--muted);letter-spacing:1px;opacity:.4}

/* split layout picker */
.split-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.split-btn{padding:8px 4px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);cursor:pointer;text-align:center;transition:all .15s;font-size:14px;line-height:1.3}
.split-btn:hover{border-color:var(--b3);color:var(--text)}
.split-btn.active{border-color:var(--neon3);color:var(--neon3);background:#b060ff0c}
.split-sub{font-family:'Share Tech Mono',monospace;font-size:8px;display:block;margin-top:2px}

/* ── CALENDAR / SCHEDULER ────────────────────────── */
.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-bottom:8px}
.cal-day-hdr{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);
  text-align:center;padding:3px 0;letter-spacing:.5px}
.cal-cell{aspect-ratio:1;border-radius:4px;display:flex;flex-direction:column;align-items:center;
  justify-content:center;font-family:'Share Tech Mono',monospace;font-size:9px;cursor:default;
  position:relative;transition:all .1s}
.cal-cell.today{border:1px solid var(--neon);color:var(--neon)}
.cal-cell.active-day{background:#00f5c415}
.cal-cell.has-ins{background:var(--bg4)}
.cal-cell.outside{opacity:.25}
.cal-cell.future{opacity:.45}
.cal-cell-num{line-height:1}
.cal-cell-dot{width:4px;height:4px;border-radius:50%;margin-top:2px;background:var(--amber)}
.cal-cell-dot.hit{background:var(--green)}
.cal-nav{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.cal-nav-btn{background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);cursor:pointer;padding:4px 10px;font-size:14px;transition:all .15s}
.cal-nav-btn:hover{border-color:var(--b3);color:var(--text)}
.cal-month{font-family:'Orbitron',monospace;font-size:11px;color:var(--text);letter-spacing:1px}

/* ── DESKTOP NOTIFY banner ───────────────────────── */
.notify-bar{position:absolute;top:0;left:0;right:0;z-index:40;
  background:linear-gradient(90deg,var(--bg2),var(--bg3));
  border-bottom:1px solid var(--neon);padding:7px 14px;
  display:flex;align-items:center;gap:10px;
  font-family:'Share Tech Mono',monospace;font-size:11px;color:var(--neon);
  animation:nb-in .3s ease;letter-spacing:.5px}
.notify-bar .nb-close{margin-left:auto;background:none;border:none;color:var(--muted2);cursor:pointer;font-size:14px}
@keyframes nb-in{from{transform:translateY(-100%);opacity:0}to{transform:none;opacity:1}}

/* ── AUTO-RECONNECT badge ────────────────────────── */
.reconnect-badge{
  position:absolute;top:8px;left:50%;transform:translateX(-50%);z-index:60;
  background:var(--bg2);border:1px solid var(--amber);border-radius:99px;
  padding:4px 14px;font-family:'Share Tech Mono',monospace;font-size:10px;
  color:var(--amber);display:flex;align-items:center;gap:6px;letter-spacing:.5px;
  animation:pulse .8s ease infinite
}

/* ── MODE SWITCHER ───────────────────────────────────────────── */
.mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:10px}
.mode-btn{
  padding:9px 4px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);font-family:'Share Tech Mono',monospace;font-size:9px;cursor:pointer;
  text-align:center;transition:all .15s;letter-spacing:.5px;line-height:1.5
}
.mode-btn:hover{border-color:var(--b3);color:var(--text)}
.mode-btn.active-camp{border-color:var(--neon);color:var(--neon);background:#00f5c40c}
.mode-btn.active-pl{border-color:var(--neon3);color:var(--neon3);background:#b060ff0c}
.mode-icon{font-size:14px;display:block;margin-bottom:2px}

/* ── PLAYLIST SELECT ─────────────────────────────────────────── */
select.inp.pl-sel{border-color:#b060ff40}
select.inp.pl-sel:focus{border-color:var(--neon3);box-shadow:0 0 0 2px #b060ff15}

/* ── PLAYLIST INFO BLOCK ─────────────────────────────────────── */
.pl-info{
  background:var(--bg3);border:1px solid #b060ff30;border-radius:var(--rsm);overflow:hidden
}
.pl-info-head{
  background:linear-gradient(90deg,#b060ff14,transparent);
  padding:8px 12px;border-bottom:1px solid var(--b1);
  display:flex;align-items:center;gap:8px
}
.pl-badge{
  font-family:'Orbitron',monospace;font-size:7px;font-weight:700;letter-spacing:2px;
  color:var(--neon3);text-shadow:0 0 10px var(--neon3);flex-shrink:0
}
.pl-name{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pl-slug-row{
  padding:5px 12px;border-bottom:1px solid var(--b1);
  font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--muted2)
}
.pl-slug-val{color:var(--neon3)}

/* ── PLAYLIST ITEM DUR BADGE ─────────────────────────────────── */
.mi-dur{
  font-family:'Orbitron',monospace;font-size:8px;color:var(--neon3);
  padding:1px 5px;background:#b060ff18;border:1px solid #b060ff30;
  border-radius:3px;flex-shrink:0;white-space:nowrap
}

/* ── RELOAD BTN ──────────────────────────────────────────────── */
.reload-btn{
  width:28px;height:28px;background:var(--bg3);border:1px solid var(--b2);
  border-radius:var(--rsm);color:var(--muted2);cursor:pointer;
  display:flex;align-items:center;justify-content:center;font-size:13px;transition:all .15s
}
.reload-btn:hover{border-color:var(--neon3);color:var(--neon3)}

/* ── LOGIN SCREEN ────────────────────────────────────────────── */
.login-screen{
  min-height:100vh;display:flex;align-items:center;justify-content:center;
  background:radial-gradient(ellipse at 60% 40%,#0d0d1a 0%,var(--bg) 70%)
}
.login-card{
  background:var(--bg2);border:1px solid var(--b3);border-radius:16px;
  padding:44px 40px;width:100%;max-width:380px;box-shadow:var(--shadow)
}
.login-logo{text-align:center;margin-bottom:32px}
.login-brand{
  font-family:'Orbitron',monospace;font-size:20px;font-weight:900;
  letter-spacing:3px;color:var(--neon);text-shadow:var(--glow-n)
}
.login-sub-lbl{
  font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);
  letter-spacing:3px;text-transform:uppercase;margin-top:6px
}
.login-field{margin-bottom:13px}
.login-field label{
  display:block;font-family:'Share Tech Mono',monospace;font-size:8px;
  color:var(--muted2);letter-spacing:1.5px;text-transform:uppercase;margin-bottom:5px
}
.login-field input{
  width:100%;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);
  padding:10px 13px;color:var(--text);font-family:'Share Tech Mono',monospace;font-size:12px;
  outline:none;transition:border-color .2s
}
.login-field input:focus{border-color:var(--neon);box-shadow:0 0 0 2px #00f5c410}
.login-btn{
  width:100%;padding:12px;background:var(--neon);color:#000;border:none;
  border-radius:var(--rsm);font-family:'Orbitron',monospace;font-size:10px;
  font-weight:700;letter-spacing:2px;cursor:pointer;transition:all .2s;margin-top:6px
}
.login-btn:hover{box-shadow:var(--glow-n)}
.login-btn:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
.login-error{
  background:#ff335518;border:1px solid #ff335530;border-radius:var(--rsm);
  padding:8px 12px;font-family:'Share Tech Mono',monospace;font-size:9px;
  color:var(--red);margin-bottom:12px;letter-spacing:.3px
}

/* ── USER BAR (sidebar footer) ───────────────────────────────── */
.user-bar{
  padding:10px 14px;border-top:1px solid var(--b1);
  display:flex;align-items:center;gap:8px;flex-shrink:0
}
.user-avatar{
  width:28px;height:28px;border-radius:50%;
  background:linear-gradient(135deg,var(--neon3),var(--neon2));
  display:flex;align-items:center;justify-content:center;
  font-size:12px;font-weight:700;color:#fff;flex-shrink:0
}
.user-name-lbl{
  font-size:11px;font-weight:600;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0
}
.user-role-lbl{
  font-family:'Share Tech Mono',monospace;font-size:8px;
  color:var(--muted2);letter-spacing:.5px;text-transform:uppercase
}
.logout-btn{
  background:none;border:1px solid var(--b2);border-radius:var(--rsm);
  color:var(--muted2);cursor:pointer;padding:4px 8px;
  font-family:'Share Tech Mono',monospace;font-size:9px;
  transition:all .15s;white-space:nowrap;flex-shrink:0
}
.logout-btn:hover{border-color:var(--red);color:var(--red)}

/* ── GRID MODE ───────────────────────────────────────────── */
.grid-stage{width:100%;height:100%;display:grid;background:#000;gap:2px;overflow:hidden}
.grid-stage.g1x1{grid-template-columns:1fr}
.grid-stage.g2x1{grid-template-columns:1fr 1fr}
.grid-stage.g1x2{grid-template-rows:1fr 1fr}
.grid-stage.g2x2{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.grid-stage.g3x1{grid-template-columns:1fr 1fr 1fr}
.grid-stage.g2x1b{grid-template-columns:2fr 1fr}
.grid-stage.g3x2{grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr}

.grid-cell{position:relative;overflow:hidden;background:#000;display:flex;align-items:center;justify-content:center}
.grid-cell img,.grid-cell video{width:100%;height:100%;object-fit:contain;display:block}
.grid-cell iframe{width:100%;height:100%;border:none;pointer-events:none;background:#000}
.grid-cell-lbl{position:absolute;top:4px;left:6px;z-index:2;font-family:'Share Tech Mono',monospace;font-size:8px;color:#ffffff50;letter-spacing:1px;pointer-events:none}
.grid-cell-timer{position:absolute;bottom:5px;right:7px;z-index:2;font-family:'Orbitron',monospace;font-size:9px;color:#ffffff80;background:#00000060;padding:1px 5px;border-radius:3px;pointer-events:none}
.grid-cell-empty{display:flex;align-items:center;justify-content:center;font-family:'Share Tech Mono',monospace;font-size:9px;color:#ffffff20;letter-spacing:1px}
.grid-layout-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px}
.grid-layout-btn{padding:7px 2px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);color:var(--muted2);cursor:pointer;text-align:center;transition:all .15s;font-size:12px;line-height:1.4}
.grid-layout-btn:hover{border-color:var(--b3);color:var(--text)}
.grid-layout-btn.active{border-color:var(--neon2);color:var(--neon2);background:#00c0ff0c}
.grid-layout-sub{font-family:'Share Tech Mono',monospace;font-size:7px;display:block;margin-top:2px}

/* ── KIOSK TIMER ─────────────────────────────────────────── */
.kiosk-timer{
  position:absolute;bottom:64px;left:50%;transform:translateX(-50%);z-index:35;
  background:var(--bg2);border:1px solid var(--neon);border-radius:10px;
  padding:10px 28px;text-align:center;pointer-events:none
}
.kiosk-timer-val{font-family:'Orbitron',monospace;font-size:36px;font-weight:900;color:var(--neon);text-shadow:var(--glow-n);line-height:1}
.kiosk-timer-lbl{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2);letter-spacing:2px;margin-top:4px}

/* ── NTP BADGE ───────────────────────────────────────────── */
.ntp-badge{
  position:absolute;bottom:6px;right:56px;z-index:40;
  font-family:'Share Tech Mono',monospace;font-size:8px;
  color:var(--muted2);display:flex;align-items:center;gap:4px;letter-spacing:.5px;opacity:.55
}
.ntp-dot{width:5px;height:5px;border-radius:50%;flex-shrink:0}
.ntp-dot.ok{background:var(--green)}
.ntp-dot.warn{background:var(--amber)}
.ntp-dot.bad{background:var(--red)}

/* ── HTML BADGE ──────────────────────────────────────────── */
.html-badge{position:absolute;top:4px;right:6px;z-index:3;font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--neon2);background:#00c0ff18;border:1px solid #00c0ff30;padding:1px 5px;border-radius:3px;letter-spacing:.5px}

/* ── CACHE BADGE ──────────────────────────────────────────── */
.cache-badge{position:absolute;top:4px;right:24px;z-index:3;font-size:10px;color:var(--green);text-shadow:0 0 4px var(--green);background:rgba(0,0,0,.6);border:1px solid var(--green);padding:1px 4px;border-radius:3px;animation:pulse 1.5s ease-in-out infinite}

/* ── FLEX LAYOUTS — Layouts com zonas de tamanhos variados ─── */
.flex-stage{width:100%;height:100%;display:grid;background:#000;gap:2px;overflow:hidden;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr)}
.flex-stage.flex-off{grid-template-columns:1fr;grid-template-rows:1fr}
/* main-side: hero 2x2 top-left, 2 small right stacked */
.flex-stage.flex-main-side{grid-template-areas:"main main side1" "main main side2" "main main side2";}
.flex-stage.flex-main-side .zone-main{grid-area:main}
.flex-stage.flex-main-side .zone-side1{grid-area:side1}
.flex-stage.flex-main-side .zone-side2{grid-area:side2}
/* left-stack: main left 2x2, 2 small right stacked */
.flex-stage.flex-left-stack{grid-template-areas:"left r1" "left r2" "left r2";}
.flex-stage.flex-left-stack .zone-left{grid-area:left}
.flex-stage.flex-left-stack .zone-r1{grid-area:r1}
.flex-stage.flex-left-stack .zone-r2{grid-area:r2}
/* top-bottom: top full width, 3 bottom */
.flex-stage.flex-top-bottom{grid-template-areas:"top top top" "bot1 bot2 bot3" "bot1 bot2 bot3";}
.flex-stage.flex-top-bottom .zone-top{grid-area:top}
.flex-stage.flex-top-bottom .zone-bot1{grid-area:bot1}
.flex-stage.flex-top-bottom .zone-bot2{grid-area:bot2}
.flex-stage.flex-top-bottom .zone-bot3{grid-area:bot3}
/* quad-split: 4 equal quadrants */
.flex-stage.flex-quad{grid-template-areas:"tl tr" "bl br"; grid-template-columns:1fr 1fr; grid-template-rows:1fr 1fr;}
.flex-stage.flex-quad .zone-tl{grid-area:tl}
.flex-stage.flex-quad .zone-tr{grid-area:tr}
.flex-stage.flex-quad .zone-bl{grid-area:bl}
.flex-stage.flex-quad .zone-br{grid-area:br}
/* hero-3: hero 2x2, 3 small right */
.flex-stage.flex-hero-3{grid-template-areas:"hero hero s1" "hero hero s2" "hero hero s3";}
.flex-stage.flex-hero-3 .zone-hero{grid-area:hero}
.flex-stage.flex-hero-3 .zone-s1{grid-area:s1}
.flex-stage.flex-hero-3 .zone-s2{grid-area:s2}
.flex-stage.flex-hero-3 .zone-s3{grid-area:s3}
/* video-wall: 3 horizontal bands */
.flex-stage.flex-video-wall{grid-template-areas:"c1 c1" "c2 c2" "c3 c3"; grid-template-rows:1fr 1fr 1fr;}
.flex-stage.flex-video-wall .zone-c1{grid-area:c1}
.flex-stage.flex-video-wall .zone-c2{grid-area:c2}
.flex-stage.flex-video-wall .zone-c3{grid-area:c3}
/* portrait-main: main landscape 2x3, 3 portrait right */
.flex-stage.flex-portrait-main{grid-template-areas:"main p1" "main p2" "main p3"; grid-template-columns:2fr 1fr; grid-template-rows:1fr 1fr 1fr;}
.flex-stage.flex-portrait-main .zone-main{grid-area:main}
.flex-stage.flex-portrait-main .zone-p1{grid-area:p1}
.flex-stage.flex-portrait-main .zone-p2{grid-area:p2}
.flex-stage.flex-portrait-main .zone-p3{grid-area:p3}

.flex-cell{position:relative;overflow:hidden;background:#000;display:flex;align-items:center;justify-content:center;border:1px solid var(--b1)}
.flex-cell img,.flex-cell video,.flex-cell iframe{width:100%;height:100%;object-fit:contain;display:block}
.flex-cell-lbl{position:absolute;top:4px;left:6px;z-index:2;font-family:'Share Tech Mono',monospace;font-size:8px;color:#ffffff50;letter-spacing:1px;pointer-events:none}
.flex-cell-timer{position:absolute;bottom:5px;right:7px;z-index:2;font-family:'Orbitron',monospace;font-size:9px;color:#ffffff80;background:#00000060;padding:1px 5px;border-radius:3px;pointer-events:none}
.flex-cell-empty{display:flex;align-items:center;justify-content:center;font-family:'Share Tech Mono',monospace;font-size:9px;color:#ffffff20;letter-spacing:1px}
.flex-layout-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:4px}
.flex-layout-btn{padding:7px 2px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);color:var(--muted2);cursor:pointer;text-align:center;transition:all .15s;font-size:12px;line-height:1.4}
.flex-layout-btn:hover{border-color:var(--b3);color:var(--text)}
.flex-layout-btn.active{border-color:var(--neon);color:var(--neon);background:#00f5c40c}
.flex-layout-sub{font-family:'Share Tech Mono',monospace;font-size:7px;display:block;margin-top:2px}

/* ── CUSTOM LAYOUT — Layout personalizado com zonas absolutas ─── */
.custom-stage{position:relative;width:100%;height:100%;background:#000;overflow:hidden}
.custom-cell{position:absolute;overflow:hidden;background:#000;display:flex;align-items:center;justify-content:center;border:1px solid var(--b1);box-sizing:border-box}
.custom-cell img,.custom-cell video,.custom-cell iframe{width:100%;height:100%;object-fit:contain;display:block}
.custom-cell-lbl{position:absolute;top:4px;left:6px;z-index:2;font-family:'Share Tech Mono',monospace;font-size:8px;color:#ffffff50;letter-spacing:1px;pointer-events:none}
.custom-cell-timer{position:absolute;bottom:5px;right:7px;z-index:2;font-family:'Orbitron',monospace;font-size:9px;color:#ffffff80;background:#00000060;padding:1px 5px;border-radius:3px;pointer-events:none}
.custom-cell-empty{display:flex;align-items:center;justify-content:center;font-family:'Share Tech Mono',monospace;font-size:9px;color:#ffffff20;letter-spacing:1px}

/* Zone editor in sidebar */
.zone-editor{position:relative;background:#000;border:1px solid var(--b2);border-radius:var(--rsm);overflow:hidden}
.zone-editor-canvas{position:relative;width:100%;aspect-ratio:16/9;background:#111}
.zone-editor-zone{position:absolute;background:rgba(0,245,196,0.1);border:2px solid var(--neon);box-sizing:border-box;cursor:move;min-width:40px;min-height:30px;display:flex;align-items:center;justify-content:center}
.zone-editor-zone.selected{border-color:var(--amber);background:rgba(255,180,0,0.15)}
.zone-editor-zone-label{font-family:'Share Tech Mono',monospace;font-size:10px;color:var(--neon);pointer-events:none;z-index:10}
.zone-editor-handle{position:absolute;width:10px;height:10px;background:var(--neon);border:1px solid #000;border-radius:2px;opacity:0;transition:opacity .2s}
.zone-editor-zone:hover .zone-editor-handle,.zone-editor-zone.selected .zone-editor-handle{opacity:1}
.zone-editor-handle.tl{top:-5px;left:-5px;cursor:nwse-resize}
.zone-editor-handle.tr{top:-5px;right:-5px;cursor:nesw-resize}
.zone-editor-handle.bl{bottom:-5px;left:-5px;cursor:nesw-resize}
.zone-editor-handle.br{bottom:-5px;right:-5px;cursor:nwse-resize}
.zone-list{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.zone-list-item{display:flex;align-items:center;gap:8px;padding:6px 8px;background:var(--bg3);border:1px solid var(--b2);border-radius:var(--rsm);font-size:11px}
.zone-list-item.selected{border-color:var(--amber);background:#b060ff0c}
.zone-list-color{width:12px;height:12px;border-radius:2px;flex-shrink:0}
.zone-list-info{flex:1;min-width:0;display:flex;flex-direction:column}
.zone-list-name{font-family:'Share Tech Mono',monospace;font-size:9px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.zone-list-pos{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--muted2)}
.zone-list-fit{font-size:9px;padding:1px 4px;background:var(--bg4);border-radius:3px;color:var(--muted3)}
.zone-list-del{background:none;border:none;color:var(--muted2);cursor:pointer;padding:2px;font-size:12px}
.zone-list-del:hover{color:var(--red)}
.zone-form{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid var(--b1)}
.zone-form-full{grid-column:1/-1}
.zone-preview{margin-top:8px;border:1px solid var(--b2);border-radius:var(--rsm);overflow:hidden;background:#000}
.zone-preview-canvas{width:100%;aspect-ratio:16/9;background:#111;position:relative}
.zone-preview-zone{position:absolute;background:rgba(0,245,196,0.1);border:1px dashed var(--neon);box-sizing:border-box;display:flex;align-items:center;justify-content:center}
.zone-preview-label{font-family:'Share Tech Mono',monospace;font-size:8px;color:var(--neon);opacity:.7}
`;


// ──────────────────────────────────────────────────────────────
// LOGIN SCREEN
// ──────────────────────────────────────────────────────────────
function LoginScreen({ apiInput, setApiInput, onLogin }) {
  const [email,    setEmail]    = useState("admin@mediaos.com");
  const [password, setPassword] = useState("");
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");

  const submit = async (e) => {
    e?.preventDefault();
    if (!email || !password) { setError("Preencha e-mail e senha."); return; }
    if (!apiInput)            { setError("Informe o endpoint da API."); return; }
    setLoading(true); setError("");
    try {
      const base = apiInput.endsWith("/api/v1") ? apiInput.replace("/api/v1","") : apiInput;
      const data = await api.login(base + "/api/v1", email, password);
      onLogin(data, apiInput.includes("/api/v1") ? apiInput : apiInput + "/api/v1");
    } catch(err) {
      setError(err.message || "Credenciais inválidas.");
    }
    setLoading(false);
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">
          <div className="login-brand">MEDIACAST</div>
          <div className="login-sub-lbl">Digital Signage Player</div>
        </div>
        {error && <div className="login-error">⚠ {error}</div>}
        <form onSubmit={submit}>
          <div className="login-field">
            <label>API Endpoint</label>
            <input value={apiInput} onChange={e => setApiInput(e.target.value)}
              placeholder="http://localhost:8000/api/v1" />
          </div>
          <div className="login-field">
            <label>E-mail</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="admin@mediaos.com" autoFocus />
          </div>
          <div className="login-field">
            <label>Senha</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              onKeyDown={e => e.key === "Enter" && submit()} />
          </div>
          <button className="login-btn" type="submit" disabled={loading}>
            {loading ? "CONECTANDO..." : "ENTRAR"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// GRID LAYOUTS
// ──────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────
// GRID LAYOUTS — Grade multi-zona (slots de tamanho igual)
// ──────────────────────────────────────────────────────────────
const GRID_LAYOUTS = [
  { key:"off",   ico:"░",  sub:"OFF",    cls:"g1x1",   slots:1,  zones: [{cols:1, rows:1}] },
  { key:"2x1",   ico:"▦",  sub:"2×1H",   cls:"g2x1",   slots:2,  zones: [{cols:1, rows:1}, {cols:1, rows:1}] },
  { key:"1x2",   ico:"▨",  sub:"1×2V",   cls:"g1x2",   slots:2,  zones: [{cols:1, rows:1}, {cols:1, rows:1}] },
  { key:"2x2",   ico:"▩",  sub:"2×2",    cls:"g2x2",   slots:4,  zones: [{cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}] },
  { key:"3x1",   ico:"▣",  sub:"3×1H",   cls:"g3x1",   slots:3,  zones: [{cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}] },
  { key:"2x1b",  ico:"⧉",  sub:"Big+1",  cls:"g2x1b",  slots:2,  zones: [{cols:2, rows:1}, {cols:1, rows:1}] },
  { key:"3x2",   ico:"▥",  sub:"3×2",    cls:"g3x2",   slots:6,  zones: [{cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}, {cols:1, rows:1}] },
];

// ──────────────────────────────────────────────────────────────
// FLEX LAYOUTS — Layouts flexíveis com zonas de tamanhos diferentes
// Cada zona define colSpan/rowSpan para criar áreas de tamanhos variados
// ──────────────────────────────────────────────────────────────
const FLEX_LAYOUTS = [
  { key:"off",       ico:"░",  sub:"OFF",       cls:"flex-off",       zones: [] },
  { key:"main-side", ico:"⬜",  sub:"Main+Side", cls:"flex-main-side", zones: [
    { id:"main",  colSpan:2, rowSpan:2, label:"A" }, // 2/3 largura, 2/3 altura
    { id:"side1", colSpan:1, rowSpan:1, label:"B" }, // 1/3 largura, 1/3 altura (topo direita)
    { id:"side2", colSpan:1, rowSpan:1, label:"C" }, // 1/3 largura, 1/3 altura (baixo direita)
  ]},
  { key:"left-stack", ico:"📐", sub:"Left Stack", cls:"flex-left-stack", zones: [
    { id:"left",  colSpan:2, rowSpan:2, label:"A" }, // 2/3 largura, altura total
    { id:"r1",    colSpan:1, rowSpan:1, label:"B" }, // 1/3 largura, 1/2 altura
    { id:"r2",    colSpan:1, rowSpan:1, label:"C" }, // 1/3 largura, 1/2 altura
  ]},
  { key:"top-bottom", ico:"📊", sub:"Top+Bottom", cls:"flex-top-bottom", zones: [
    { id:"top",    colSpan:3, rowSpan:1, label:"A" }, // largura total, 1/3 altura
    { id:"bot1",   colSpan:1, rowSpan:1, label:"B" }, // 1/3 largura, 1/3 altura
    { id:"bot2",   colSpan:1, rowSpan:1, label:"C" },
    { id:"bot3",   colSpan:1, rowSpan:1, label:"D" },
  ]},
  { key:"quad-split", ico:"⧉", sub:"Quad Split", cls:"flex-quad", zones: [
    { id:"tl", colSpan:1, rowSpan:1, label:"A" }, // 4 quadrantes iguais
    { id:"tr", colSpan:1, rowSpan:1, label:"B" },
    { id:"bl", colSpan:1, rowSpan:1, label:"C" },
    { id:"br", colSpan:1, rowSpan:1, label:"D" },
  ]},
  { key:"hero-3", ico:"🎬", sub:"Hero+3", cls:"flex-hero-3", zones: [
    { id:"hero", colSpan:2, rowSpan:2, label:"A" }, // Hero grande (2x2)
    { id:"s1",   colSpan:1, rowSpan:1, label:"B" }, // 3 pequenos ao lado
    { id:"s2",   colSpan:1, rowSpan:1, label:"C" },
    { id:"s3",   colSpan:1, rowSpan:1, label:"D" },
  ]},
  { key:"video-wall", ico:"🖥", sub:"Video Wall", cls:"flex-video-wall", zones: [
    { id:"c1", colSpan:2, rowSpan:1, label:"A" }, // 3 zonas horizontais retangulares
    { id:"c2", colSpan:2, rowSpan:1, label:"B" },
    { id:"c3", colSpan:2, rowSpan:1, label:"C" },
  ]},
  { key:"portrait-main", ico:"📱", sub:"Portrait+Main", cls:"flex-portrait-main", zones: [
    { id:"main", colSpan:2, rowSpan:3, label:"A" }, // Main paisagem (2/3 largura)
    { id:"p1",   colSpan:1, rowSpan:1, label:"B" }, // 3 retratos empilhados (1/3 largura)
    { id:"p2",   colSpan:1, rowSpan:1, label:"C" },
    { id:"p3",   colSpan:1, rowSpan:1, label:"D" },
  ]},
];

// ──────────────────────────────────────────────────────────────
// MEDIA CACHE HOOK — retorna URL (cache ou rede) para uma mídia
// ──────────────────────────────────────────────────────────────
function useMediaUrl(media, apiBase, isOnline) {
  const [url, setUrl] = useState(null);
  const [isCached, setIsCached] = useState(false);

  useEffect(() => {
    if (!media) { setUrl(null); setIsCached(false); return; }
    let cancelled = false;

    async function loadUrl() {
      const isHTML = media.media_type === "html" || media.original_name?.endsWith(".html");
      if (isHTML) {
        // HTML não é cacheado (precisa de servidor para scripts)
        const base = apiBase.replace("/api/v1", "");
        if (!cancelled) setUrl(`${base}/uploads/html/${media.stored_name}`);
        return;
      }

      if (!isOnline) {
        // Offline: tenta cache
        const cachedUrl = await mediaCacheGetUrl(media.id);
        if (cachedUrl && !cancelled) {
          setUrl(cachedUrl);
          setIsCached(true);
          return;
        }
      }

      // Online ou cache miss: usa URL de rede
      const base = apiBase.replace("/api/v1", "");
      const sub = media.media_type === "video" ? "videos" : "images";
      const networkUrl = `${base}/uploads/${sub}/${media.stored_name}`;

      if (!cancelled) {
        setUrl(networkUrl);
        setIsCached(false);

        // Se online, tenta baixar em background para cache futuro
        if (isOnline) {
          mediaCacheDownload(media, "", apiBase).catch(() => {});
        }
      }
    }

    loadUrl();
    return () => { cancelled = true; };
  }, [media?.id, apiBase, isOnline]);

  return { url, isCached };
}

// ── GridCell — renderiza mídia num slot da grade ──────────────
function GridCell({ media, apiBase, label, fitMode, showTimer, itemSecs, isOnline }) {
  const [timeLeft, setTimeLeft] = useState(itemSecs || 0);
  const { url, isCached } = useMediaUrl(media, apiBase, isOnline);

  useEffect(() => {
    if (!showTimer || !itemSecs) return;
    setTimeLeft(itemSecs);
    const t = setInterval(() => setTimeLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [media?.id, itemSecs, showTimer]);

  if (!media) {
    return (
      <div className="grid-cell">
        <div className="grid-cell-empty">SLOT VAZIO</div>
        <div className="grid-cell-lbl">{label}</div>
      </div>
    );
  }

  if (!url) {
    return (
      <div className="grid-cell">
        <div className="grid-cell-empty">CARREGANDO...</div>
        <div className="grid-cell-lbl">{label}</div>
      </div>
    );
  }

  const isHTML = media.media_type === "html" || media.original_name?.endsWith(".html");

  return (
    <div className="grid-cell">
      <div className="grid-cell-lbl">{label}</div>
      {isCached && <div className="cache-badge" title="Offline cache">◈</div>}
      {isHTML ? (
        <>
          <iframe src={url} title={media.original_name} sandbox="allow-scripts allow-same-origin" />
          <div className="html-badge">HTML</div>
        </>
      ) : media.media_type === "video" ? (
        <video src={url} autoPlay muted loop playsInline crossOrigin="anonymous"
          style={{ objectFit: fitMode }} />
      ) : (
        <img src={url} alt={media.original_name} style={{ objectFit: fitMode }} />
      )}
      {showTimer && itemSecs > 0 && (
        <div className="grid-cell-timer">{timeLeft}s</div>
      )}
    </div>
  );
}

// ── NTP Sync hook — sincroniza offset do relógio com o servidor ─
// ──────────────────────────────────────────────────────────────
// NTP SYNC MULTI-SOURCE — melhor precisão com múltiplos servidores
// ──────────────────────────────────────────────────────────────

const NTP_SOURCES = [
  "https://time.cloudflare.com/v1/time",
  "https://time.google.com/api/time",
  "https://worldtimeapi.org/api/timezone/Etc/UTC",
];

async function fetchNtpTime(source, timeout = 3000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const t0 = Date.now();
    const r = await fetch(source, { signal: controller.signal, cache: "no-store" });
    const t1 = Date.now();
    const rtt = t1 - t0;

    let serverMs = null;

    if (source.includes("cloudflare")) {
      // Cloudflare: { "unixtime": 1234567890 }
      const data = await r.json();
      serverMs = data.unixtime * 1000;
    } else if (source.includes("google")) {
      // Google: { "time": "2024-01-15T10:30:00Z" }
      const data = await r.json();
      serverMs = new Date(data.time).getTime();
    } else if (source.includes("worldtimeapi")) {
      // WorldTimeAPI: { "unixtime": 1234567890 }
      const data = await r.json();
      serverMs = data.unixtime * 1000;
    }

    clearTimeout(id);
    if (serverMs) {
      // NTP algorithm: offset = (t2 - t1 + t3 - t4) / 2
      // Simplificado: server_time + RTT/2 - local_time_received
      const offset = serverMs + rtt / 2 - t1;
      return { offset, rtt, source };
    }
  } catch(e) {
    clearTimeout(id);
  }
  return null;
}

function useNTPSync(apiBase, enabled) {
  const [offset, setOffset]   = useState(0);   // ms
  const [quality, setQuality] = useState(null); // "ok" | "warn" | "bad" | null
  const [stratum, setStratum] = useState(null); // 1=excelente, 2=bom, 3=aceitável, 4=ruim

  useEffect(() => {
    if (!enabled || !apiBase) return;

    async function sync() {
      try {
        // 1. Tenta múltiplas fontes externas em paralelo
        const results = await Promise.allSettled(
          NTP_SOURCES.map(s => fetchNtpTime(s, 2000))
        );

        const validResults = results
          .filter(r => r.status === "fulfilled" && r.value)
          .map(r => r.value);

        if (validResults.length > 0) {
          // Usa o resultado com menor RTT (mais confiável)
          const best = validResults.reduce((a, b) => a.rtt < b.rtt ? a : b);

          // Se temos múltiplos, calculamos mediana dos offsets para robustez
          const offsets = validResults.map(r => r.offset).sort((a, b) => a - b);
          const medianOffset = offsets[Math.floor(offsets.length / 2)];

          setOffset(medianOffset);

          // Classificação por stratum (qualidade)
          const absDrift = Math.abs(medianOffset);
          if (absDrift < 100)      { setQuality("ok"); setStratum(1); }
          else if (absDrift < 500) { setQuality("ok"); setStratum(2); }
          else if (absDrift < 2000){ setQuality("warn"); setStratum(3); }
          else if (absDrift < 5000){ setQuality("warn"); setStratum(4); }
          else                     { setQuality("bad"); setStratum(5); }

          // Fallback: também sincroniza com backend local se disponível
          try {
            const t0 = Date.now();
            const r = await fetch(`${apiBase.replace("/api/v1", "")}/health`, { cache: "no-store" });
            const t1 = Date.now();
            const localDate = r.headers.get("date");
            if (localDate) {
              const localMs = new Date(localDate).getTime();
              const localDrift = localMs + (t1 - t0) / 2 - t1;
              // Média ponderada: 70% NTP externo, 30% backend local
              setOffset(prev => Math.round(0.7 * medianOffset + 0.3 * localDrift));
            }
          } catch {}

        } else {
          // Fallback total: apenas backend local
          try {
            const t0 = Date.now();
            const r = await fetch(`${apiBase.replace("/api/v1", "")}/health`, { cache: "no-store" });
            const t1 = Date.now();
            const serverDate = r.headers.get("date");
            if (serverDate) {
              const serverMs = new Date(serverDate).getTime();
              const drift = serverMs + (t1 - t0) / 2 - t1;
              setOffset(drift);
              const absDrift = Math.abs(drift);
              if (absDrift < 1000)      { setQuality("ok"); setStratum(3); }
              else if (absDrift < 5000) { setQuality("warn"); setStratum(4); }
              else                      { setQuality("bad"); setStratum(5); }
            } else {
              setQuality("bad"); setStratum(5);
            }
          } catch {
            setQuality("bad"); setStratum(5);
          }
        }
      } catch {
        setQuality("bad"); setStratum(5);
      }
    }

    sync();
    const t = setInterval(sync, 30000); // a cada 30s
    return () => clearInterval(t);
  }, [apiBase, enabled]);

  return { offset, quality, stratum };
}

// ──────────────────────────────────────────────────────────────
// SUB-COMPONENTS
// ──────────────────────────────────────────────────────────────

// ── Toggle ──────────────────────────────────────────────────
function Toggle({checked, onChange}){
  return(
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>
      <div className="toggle-track"/>
      <div className="toggle-thumb"/>
    </label>
  );
}

// ── Countdown Ring ──────────────────────────────────────────
function CountdownRing({totalSec,label}){
  const[rem,setRem]=useState(totalSec);
  const tot=useRef(totalSec);
  useEffect(()=>{
    tot.current=totalSec;setRem(totalSec);
    const i=setInterval(()=>setRem(r=>Math.max(0,r-1)),1000);
    return()=>clearInterval(i);
  },[totalSec]);
  const R=28,circ=2*Math.PI*R,pct=tot.current>0?rem/tot.current:0,offset=circ*(1-pct);
  const h=Math.floor(rem/3600),m=Math.floor((rem%3600)/60),s=rem%60;
  const display=h>0?`${h}:${pad(m)}:${pad(s)}`:`${pad(m)}:${pad(s)}`;
  return(
    <div className="ctr-wrap">
      <div className="ctr">
        <svg viewBox="0 0 64 64" width="76" height="76">
          <circle className="ctr-bg" cx="32" cy="32" r={R} strokeDasharray={circ}/>
          <circle className="ctr-fg" cx="32" cy="32" r={R} strokeDasharray={circ} strokeDashoffset={offset}/>
        </svg>
        <div className="ctr-txt">
          <span className="ctr-time" style={{fontSize:rem>=3600?9:14}}>{display}</span>
          <span className="ctr-unit">{label||"ATÉ INÍCIO"}</span>
        </div>
      </div>
    </div>
  );
}

// ── Mini Chart ──────────────────────────────────────────────
function MiniChart({data}){
  if(!data||!data.length)return null;
  const max=Math.max(...data.map(d=>d.v),1);
  const colors=["var(--neon)","var(--neon2)","var(--neon3)"];
  return(
    <div className="mini-chart">
      {data.map((d,i)=>(
        <div key={i} className={`mbar${d.today?" today":""}`}
          style={{height:`${Math.max(5,(d.v/max)*100)}%`,background:d.today?"var(--amber)":colors[i%colors.length]}}>
          <div className="mbar-tip">{d.label}: {d.v}</div>
        </div>
      ))}
    </div>
  );
}

// ── Scrubber ────────────────────────────────────────────────
function Scrubber({progress,duration,onSeek}){
  const[hov,setHov]=useState(false);
  const[hx,setHx]=useState(0);
  const[ht,setHt]=useState(0);
  const ref=useRef();
  const calc=(e)=>{
    const r=ref.current.getBoundingClientRect();
    return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  };
  return(
    <div className="scrub-wrap" ref={ref}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      onMouseMove={e=>{const p=calc(e);setHx(e.clientX-ref.current.getBoundingClientRect().left);setHt(p*duration)}}
      onClick={e=>onSeek(calc(e)*duration)}>
      <div className="scrub-track">
        <div className="scrub-fill" style={{width:`${progress}%`}}>
          <div className="scrub-thumb"/>
        </div>
      </div>
      {hov&&duration>0&&<div className="scrub-time" style={{left:hx}}>{fmtSec(ht)}</div>}
    </div>
  );
}

// ── Log Panel ───────────────────────────────────────────────
function LogPanel({entries,open}){
  const ref=useRef();
  useEffect(()=>{if(ref.current)ref.current.scrollTop=ref.current.scrollHeight},[entries]);
  return(
    <div className={`log-panel${open?" open":""}`}>
      <div className="log-inner" ref={ref}>
        {entries.length===0&&<div className="log-row"><span className="log-m" style={{color:"var(--muted2)"}}>aguardando eventos...</span></div>}
        {entries.map((e,i)=>(
          <div key={i} className="log-row">
            <span className="log-t">{e.time}</span>
            <span className={`log-m ${e.type}`}>{e.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// HOTKEYS MODAL
// ──────────────────────────────────────────────────────────────
const HOTKEYS = [
  { section:"REPRODUÇÃO", keys:[
    {k:["Espaço"],      d:"Play / Pause"},
    {k:["←"],           d:"Mídia anterior"},
    {k:["→"],           d:"Próxima mídia"},
    {k:["M"],           d:"Silenciar / ativar áudio"},
  ]},
  { section:"INTERFACE", keys:[
    {k:["F"],           d:"Tela cheia / janela"},
    {k:["K"],           d:"Modo quiosque (oculta controles)"},
    {k:["L"],           d:"Painel de log"},
    {k:["P"],           d:"Preview PiP da próxima mídia"},
    {k:["H"],           d:"Exibir atalhos de teclado"},
    {k:["R"],           d:"Relatório de performance"},
  ]},
  { section:"INSERÇÕES", keys:[
    {k:["S"],           d:"Sincronizar inserções pendentes ao backend"},
    {k:["Ctrl","Z"],    d:"Desfazer última inserção local"},
  ]},
  { section:"REPRODUÇÃO", keys:[
    {k:["B"],           d:"Fade to black (escurecer tela)"},
    {k:["Z"],           d:"Alternar Split-Screen"},
    {k:["0–9"],         d:"Pular para mídia pelo índice"},
  ]},
];
function HotkeysModal({onClose}){
  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape"||e.key==="h"||e.key==="H") onClose(); };
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[onClose]);
  return(
    <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal">
        <div className="modal-head">
          <span className="modal-title">ATALHOS DE TECLADO</span>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {HOTKEYS.map(sec=>(
            <div key={sec.section} className="hk-section">
              <div className="hk-section-lbl">{sec.section}</div>
              {sec.keys.map((hk,i)=>(
                <div key={i} className="hk-row">
                  <div className="hk-key">
                    {hk.k.map((k,j)=>(
                      <span key={j}><span className="kbd">{k}</span>{j<hk.k.length-1&&<span style={{color:"var(--muted2)",fontSize:10,margin:"0 2px"}}>+</span>}</span>
                    ))}
                  </div>
                  <span className="hk-desc">{hk.d}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// REPORT MODAL
// ──────────────────────────────────────────────────────────────
function ReportModal({campaign, weekData, todayIns, logs, onClose}){
  const total=weekData.reduce((s,d)=>s+d.v,0);
  const avg=weekData.length>0?(total/weekData.length).toFixed(1):0;
  const max=weekData.length>0?Math.max(...weekData.map(d=>d.v)):0;
  const goal=campaign?.daily_insertions||0;
  const goalPct=goal>0?Math.min(100,Math.round((todayIns/goal)*100)):0;
  const errLogs=logs.filter(l=>l.type==="err").length;
  const okLogs=logs.filter(l=>l.type==="ok").length;

  function exportCSV(){
    const rows=[["Data","Inserções","Meta","% Meta"],...weekData.map(d=>[d.label,d.v,goal,goal>0?Math.round((d.v/goal)*100)+"%":"—"])];
    const csv=rows.map(r=>r.join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=`relatorio_${campaign?.name||"campanha"}_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    toast.ok("RELATÓRIO CSV EXPORTADO");
  }
  function exportJSON(){
    const data={campaign:campaign?.name,period:{start:campaign?.start_date,end:campaign?.end_date},
      window:{start:campaign?.start_time,end:campaign?.end_time},
      target_daily:goal,today:todayIns,week_total:total,week_avg:avg,week_max:max,
      days:weekData,generated:new Date().toISOString()};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=`relatorio_${campaign?.name||"campanha"}_${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    toast.ok("RELATÓRIO JSON EXPORTADO");
  }
  useEffect(()=>{
    const h=e=>{ if(e.key==="Escape") onClose(); };
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[onClose]);
  return(
    <div className="modal-overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal" style={{maxWidth:600}}>
        <div className="modal-head">
          <span className="modal-title">RELATÓRIO DE PERFORMANCE</span>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {campaign&&(
            <div className="report-block">
              <div className="report-title">📢 {campaign.name}</div>
              <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",marginBottom:10}}>
                {campaign.start_date} → {campaign.end_date} · Janela: {(campaign.start_time||"").substring(0,5)}–{(campaign.end_time||"").substring(0,5)}
              </div>
              <div className="report-grid">
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--neon)"}}>{todayIns}</div>
                  <div className="report-lbl">HOJE</div>
                </div>
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--amber)"}}>{goalPct}%</div>
                  <div className="report-lbl">DA META</div>
                </div>
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--neon2)"}}>{goal}</div>
                  <div className="report-lbl">TARGET/DIA</div>
                </div>
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--neon3)"}}>{total}</div>
                  <div className="report-lbl">SEMANA</div>
                </div>
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--green)",fontSize:16}}>{avg}</div>
                  <div className="report-lbl">MÉDIA/DIA</div>
                </div>
                <div className="report-stat">
                  <div className="report-num" style={{color:"var(--orange)",fontSize:16}}>{max}</div>
                  <div className="report-lbl">MÁXIMO</div>
                </div>
              </div>
            </div>
          )}
          <div className="report-block">
            <div className="report-title">📊 INSERÇÕES — ÚLTIMOS 7 DIAS</div>
            <table className="report-table">
              <thead><tr><th>DATA</th><th>INSERÇÕES</th><th>META</th><th>% META</th><th>STATUS</th></tr></thead>
              <tbody>
                {weekData.map((d,i)=>{
                  const pct=goal>0?Math.round((d.v/goal)*100):null;
                  return(
                    <tr key={i}>
                      <td style={{color:d.today?"var(--amber)":undefined}}>{d.label}{d.today?" ★":""}</td>
                      <td style={{color:"var(--neon)",fontWeight:600}}>{d.v}</td>
                      <td style={{color:"var(--muted2)"}}>{goal||"—"}</td>
                      <td style={{color:"var(--muted2)"}}>{pct!==null?`${pct}%`:"—"}</td>
                      <td>{d.v===0?<span style={{color:"var(--muted)"}}>—</span>:pct>=100?<span style={{color:"var(--green)"}}>✓ META</span>:pct>=60?<span style={{color:"var(--amber)"}}>⚡ PARCIAL</span>:<span style={{color:"var(--red)"}}>✗ BAIXO</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="report-block">
            <div className="report-title">🔧 SESSÃO ATUAL</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
              <div className="report-stat"><div className="report-num" style={{color:"var(--green)",fontSize:16}}>{okLogs}</div><div className="report-lbl">EVENTOS OK</div></div>
              <div className="report-stat"><div className="report-num" style={{color:"var(--red)",fontSize:16}}>{errLogs}</div><div className="report-lbl">ERROS</div></div>
            </div>
          </div>
          <div className="export-row">
            <button className="btn btn-neon" onClick={exportCSV}>⬇ EXPORTAR CSV</button>
            <button className="btn btn-ghost" onClick={exportJSON}>⬇ EXPORTAR JSON</button>
            <button className="btn btn-ghost" onClick={onClose} style={{marginLeft:"auto"}}>FECHAR</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// SCHEDULER CALENDAR
// ──────────────────────────────────────────────────────────────
function SchedulerCalendar({campaign, weekData}){
  const[viewDate,setViewDate]=useState(new Date());
  const today=new Date();
  const pad=n=>String(n).padStart(2,"0");
  const yr=viewDate.getFullYear(), mo=viewDate.getMonth();
  const firstDay=new Date(yr,mo,1).getDay();
  const daysInMonth=new Date(yr,mo+1,0).getDate();
  const cells=[];
  // previous month padding
  const prevDays=new Date(yr,mo,0).getDate();
  for(let i=firstDay-1;i>=0;i--) cells.push({day:prevDays-i,outside:true,past:true});
  for(let d=1;d<=daysInMonth;d++){
    const dt=new Date(yr,mo,d);
    const ds=`${yr}-${pad(mo+1)}-${pad(d)}`;
    const isToday=dt.toDateString()===today.toDateString();
    const isPast=dt<today&&!isToday;
    const isFuture=dt>today;
    const inCampaign=campaign&&ds>=campaign.start_date&&ds<=campaign.end_date;
    // Find insertion data for this day
    const wItem=weekData.find(w=>w.label===`${pad(mo+1)}/${pad(d)}`);
    cells.push({day:d,isToday,isPast,isFuture,inCampaign,ins:wItem?.v||0,today:wItem?.today});
  }
  // next month padding
  const remaining=(7-cells.length%7)%7;
  for(let d=1;d<=remaining;d++) cells.push({day:d,outside:true,future:true});

  function prevMonth(){ setViewDate(new Date(yr,mo-1,1)); }
  function nextMonth(){ setViewDate(new Date(yr,mo+1,1)); }
  const monthNames=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  return(
    <div>
      <div className="cal-nav">
        <button className="cal-nav-btn" onClick={prevMonth}>◀</button>
        <span className="cal-month">{monthNames[mo]} {yr}</span>
        <button className="cal-nav-btn" onClick={nextMonth}>▶</button>
      </div>
      <div className="cal-grid">
        {["D","S","T","Q","Q","S","S"].map((d,i)=><div key={i} className="cal-day-hdr">{d}</div>)}
        {cells.map((c,i)=>(
          <div key={i} className={`cal-cell${c.isToday?" today":""}${c.inCampaign&&!c.outside?" active-day":""}${c.ins>0?" has-ins":""}${c.outside?" outside":""}${c.isFuture&&!c.isToday?" future":""}`}>
            <span className="cal-cell-num" style={{color:c.isToday?"var(--neon)":c.inCampaign?"var(--text)":undefined}}>{c.day}</span>
            {c.ins>0&&<div className={`cal-cell-dot${c.ins>=(campaign?.daily_insertions||999)?" hit":""}`}/>}
          </div>
        ))}
      </div>
      {campaign&&(
        <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",textAlign:"center",marginTop:4}}>
          ░ campanha ativa &nbsp;· &nbsp;● inserção registrada &nbsp;· &nbsp;<span style={{color:"var(--green)"}}>●</span> meta atingida
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// SPLIT SCREEN CELL
// ──────────────────────────────────────────────────────────────
const SPLIT_LAYOUTS=[
  {key:"off",   ico:"░",  sub:"OFF",   cls:""},
  {key:"h2",    ico:"▦",  sub:"H×2",   cls:"h2"},
  {key:"v2",    ico:"▨",  sub:"V×2",   cls:"v2"},
  {key:"pip-lg",ico:"⧉",  sub:"PiP+",  cls:"pip-lg"},
];
function SplitCell({media,apiBase,label,fitMode,isOnline}){
  if(!media) return <div className="split-cell"><div className="split-empty">SLOT VAZIO</div></div>;
  const { url, isCached } = useMediaUrl(media, apiBase, isOnline);
  if(!url) return <div className="split-cell"><div className="split-empty">CARREGANDO...</div></div>;
  return(
    <div className="split-cell">
      <div className="split-cell-lbl">{label}</div>
      {isCached && <div className="cache-badge" title="Offline cache" style={{fontSize:10}}>◈</div>}
      {media.media_type==="video"
        ?<video src={url} autoPlay muted loop playsInline crossOrigin="anonymous" style={{objectFit:fitMode}}/>
        :<img src={url} alt={media.original_name} style={{objectFit:fitMode}}/>
      }
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// FLEX LAYOUT CELL — Para layouts com zonas de tamanhos variados
// ──────────────────────────────────────────────────────────────
function FlexCell({media,apiBase,label,fitMode,showTimer,itemSecs,isOnline,zoneStyle}){
  const [timeLeft, setTimeLeft] = useState(itemSecs || 0);
  const { url, isCached } = useMediaUrl(media, apiBase, isOnline);

  useEffect(() => {
    if (!showTimer || !itemSecs) return;
    setTimeLeft(itemSecs);
    const t = setInterval(() => setTimeLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [media?.id, itemSecs, showTimer]);

  if (!media) {
    return (
      <div className="flex-cell" style={zoneStyle}>
        <div className="flex-cell-empty">SLOT VAZIO</div>
        <div className="flex-cell-lbl">{label}</div>
      </div>
    );
  }

  if (!url) {
    return (
      <div className="flex-cell" style={zoneStyle}>
        <div className="flex-cell-empty">CARREGANDO...</div>
        <div className="flex-cell-lbl">{label}</div>
      </div>
    );
  }

  const isHTML = media.media_type === "html" || media.original_name?.endsWith(".html");

  return (
    <div className="flex-cell" style={zoneStyle}>
      <div className="flex-cell-lbl">{label}</div>
      {isCached && <div className="cache-badge" title="Offline cache">◈</div>}
      {isHTML ? (
        <>
          <iframe src={url} title={media.original_name} sandbox="allow-scripts allow-same-origin" style={{width:"100%",height:"100%",border:"none",background:"#000"}} />
          <div className="html-badge">HTML</div>
        </>
      ) : media.media_type === "video" ? (
        <video src={url} autoPlay muted loop playsInline crossOrigin="anonymous" style={{objectFit: fitMode, width:"100%", height:"100%"}} />
      ) : (
        <img src={url} alt={media.original_name} style={{objectFit: fitMode, width:"100%", height:"100%"}} />
      )}
      {showTimer && itemSecs > 0 && (
        <div className="flex-cell-timer">{timeLeft}s</div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// CUSTOM LAYOUT CELL — Para layouts definidos pelo usuário
// ──────────────────────────────────────────────────────────────
function CustomCell({media, apiBase, label, fitMode, showTimer, itemSecs, isOnline, zoneStyle, zoneFitMode}){
  const [timeLeft, setTimeLeft] = useState(itemSecs || 0);
  const { url, isCached } = useMediaUrl(media, apiBase, isOnline);
  const effectiveFitMode = zoneFitMode || fitMode;

  useEffect(() => {
    if (!showTimer || !itemSecs) return;
    setTimeLeft(itemSecs);
    const t = setInterval(() => setTimeLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [media?.id, itemSecs, showTimer]);

  if (!media) {
    return (
      <div className="custom-cell" style={zoneStyle}>
        <div className="custom-cell-empty">VAZIO</div>
        <div className="custom-cell-lbl">{label}</div>
      </div>
    );
  }

  if (!url) {
    return (
      <div className="custom-cell" style={zoneStyle}>
        <div className="custom-cell-empty">CARREGANDO...</div>
        <div className="custom-cell-lbl">{label}</div>
      </div>
    );
  }

  const isHTML = media.media_type === "html" || media.original_name?.endsWith(".html");

  return (
    <div className="custom-cell" style={zoneStyle}>
      <div className="custom-cell-lbl">{label}</div>
      {isCached && <div className="cache-badge" title="Offline cache">◈</div>}
      {isHTML ? (
        <>
          <iframe src={url} title={media.original_name} sandbox="allow-scripts allow-same-origin" style={{width:"100%",height:"100%",border:"none",background:"#000"}} />
          <div className="html-badge">HTML</div>
        </>
      ) : media.media_type === "video" ? (
        <video src={url} autoPlay muted loop playsInline crossOrigin="anonymous" style={{objectFit: effectiveFitMode, width:"100%", height:"100%"}} />
      ) : (
        <img src={url} alt={media.original_name} style={{objectFit: effectiveFitMode, width:"100%", height:"100%"}} />
      )}
      {showTimer && itemSecs > 0 && (
        <div className="custom-cell-timer">{timeLeft}s</div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// CUSTOM LAYOUT EDITOR — Editor visual de zonas
// ──────────────────────────────────────────────────────────────
function CustomLayoutEditor({cfg, setCfg, mediaFiles, curIdx}) {
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [editingName, setEditingName] = useState(cfg.customLayout?.name || "Meu Layout");
  const [canvasRef, setCanvasRef] = useState(null);

  const zones = cfg.customLayout?.zones || [];
  const zoneColors = ["#00f5c4", "#b060ff", "#ffb400", "#ff4444", "#44aaff", "#00ff88", "#ff88ff", "#88ffff"];

  // Adicionar nova zona
  const addZone = () => {
    const newZone = {
      id: `zone_${Date.now()}`,
      label: String.fromCharCode(65 + zones.length),
      x: 10 + (zones.length % 3) * 30,
      y: 10 + Math.floor(zones.length / 3) * 30,
      w: 30,
      h: 30,
      fitMode: cfg.fitMode,
    };
    setCfg(c => ({
      ...c,
      customLayout: {
        name: editingName,
        zones: [...zones, newZone],
      },
      flexLayout: "off",
      gridLayout: "off",
      splitLayout: "off",
    }));
    setSelectedZoneId(newZone.id);
  };

  // Atualizar zona
  const updateZone = (zoneId, updates) => {
    setCfg(c => ({
      ...c,
      customLayout: c.customLayout ? {
        ...c.customLayout,
        name: editingName,
        zones: c.customLayout.zones.map(z => z.id === zoneId ? { ...z, ...updates } : z),
      } : null,
    }));
  };

  // Remover zona
  const removeZone = (zoneId) => {
    setCfg(c => ({
      ...c,
      customLayout: c.customLayout ? {
        ...c.customLayout,
        name: editingName,
        zones: c.customLayout.zones.filter(z => z.id !== zoneId),
      } : null,
    }));
    if (selectedZoneId === zoneId) setSelectedZoneId(null);
  };

  // Limpar layout
  const clearLayout = () => {
    setCfg(c => ({ ...c, customLayout: null }));
    setSelectedZoneId(null);
  };

  // Duplicar zona
  const duplicateZone = (zone) => {
    const newZone = {
      ...zone,
      id: `zone_${Date.now()}`,
      label: String.fromCharCode(65 + zones.length),
      x: Math.min(zone.x + 5, 65),
      y: Math.min(zone.y + 5, 65),
    };
    setCfg(c => ({
      ...c,
      customLayout: {
        name: editingName,
        zones: [...zones, newZone],
      },
      flexLayout: "off",
      gridLayout: "off",
      splitLayout: "off",
    }));
  };

  // Presets rápidos
  const applyPreset = (presetZones) => {
    setCfg(c => ({
      ...c,
      customLayout: {
        name: editingName,
        zones: presetZones,
      },
      flexLayout: "off",
      gridLayout: "off",
      splitLayout: "off",
    }));
  };

  // Converter layout flex para custom
  const convertFlexToCustom = () => {
    if (!cfg.flexLayout || cfg.flexLayout === "off") return;
    const fl = FLEX_LAYOUTS.find(f => f.key === cfg.flexLayout);
    if (!fl) return;
    // Mapear grid areas para porcentagens (aproximado)
    const zoneMap = {
      main: {x:0, y:0, w:66, h:66}, side1: {x:66, y:0, w:34, h:50}, side2: {x:66, y:50, w:34, h:50},
      left: {x:0, y:0, w:66, h:100}, r1: {x:66, y:0, w:34, h:50}, r2: {x:66, y:50, w:34, h:50},
      top: {x:0, y:0, w:100, h:33}, bot1: {x:0, y:33, w:33, h:67}, bot2: {x:33, y:33, w:34, h:67}, bot3: {x:67, y:33, w:33, h:67},
      tl: {x:0, y:0, w:50, h:50}, tr: {x:50, y:0, w:50, h:50}, bl: {x:0, y:50, w:50, h:50}, br: {x:50, y:50, w:50, h:50},
      hero: {x:0, y:0, w:66, h:66}, s1: {x:66, y:0, w:34, h:33}, s2: {x:66, y:33, w:34, h:33}, s3: {x:66, y:66, w:34, h:34},
      c1: {x:0, y:0, w:100, h:33}, c2: {x:0, y:33, w:100, h:34}, c3: {x:0, y:67, w:100, h:33},
      p1: {x:66, y:0, w:34, h:33}, p2: {x:66, y:33, w:34, h:33}, p3: {x:66, y:66, w:34, h:34},
    };
    const zones = fl.zones.map((zone, i) => {
      const pos = zoneMap[zone.id] || {x:0, y:0, w:25, h:25};
      return {
        id: `zone_${Date.now()}_${i}`,
        label: zone.label,
        x: pos.x,
        y: pos.y,
        w: pos.w,
        h: pos.h,
        fitMode: cfg.fitMode,
      };
    });
    setCfg(c => ({
      ...c,
      customLayout: { name: `${fl.sub} (custom)`, zones },
      flexLayout: "off",
      gridLayout: "off",
      splitLayout: "off",
    }));
  };

  // Handle drag/resize
  const handleMouseDown = (e, zone, handleType) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedZoneId(zone.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const startZone = { ...zone };

    const onMouseMove = (moveE) => {
      const dx = ((moveE.clientX - startX) / (canvasRef?.offsetWidth || 1)) * 100;
      const dy = ((moveE.clientY - startY) / (canvasRef?.offsetHeight || 1)) * 100;

      let updates = {};
      if (handleType === "move") {
        updates.x = Math.max(0, Math.min(95, startZone.x + dx));
        updates.y = Math.max(0, Math.min(95, startZone.y + dy));
      } else if (handleType === "tl") {
        updates.x = Math.max(0, Math.min(95, startZone.x + dx));
        updates.y = Math.max(0, Math.min(95, startZone.y + dy));
        updates.w = Math.max(5, Math.min(100 - updates.x, startZone.w - dx));
        updates.h = Math.max(5, Math.min(100 - updates.y, startZone.h - dy));
      } else if (handleType === "tr") {
        updates.y = Math.max(0, Math.min(95, startZone.y + dy));
        updates.w = Math.max(5, Math.min(100 - startZone.x, startZone.w + dx));
        updates.h = Math.max(5, Math.min(100 - updates.y, startZone.h - dy));
      } else if (handleType === "bl") {
        updates.x = Math.max(0, Math.min(95, startZone.x + dx));
        updates.w = Math.max(5, Math.min(100 - updates.x, startZone.w - dx));
        updates.h = Math.max(5, Math.min(100 - startZone.y, startZone.h + dy));
      } else if (handleType === "br") {
        updates.w = Math.max(5, Math.min(100 - startZone.x, startZone.w + dx));
        updates.h = Math.max(5, Math.min(100 - startZone.y, startZone.h + dy));
      }
      updateZone(zone.id, updates);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // Preview canvas
  const renderPreview = () => (
    <div className="zone-preview">
      <div className="zone-preview-canvas" ref={setCanvasRef}>
        {zones.map((zone, i) => (
          <div
            key={zone.id}
            className={`zone-preview-zone${selectedZoneId === zone.id ? " selected" : ""}`}
            style={{
              left: `${zone.x}%`,
              top: `${zone.y}%`,
              width: `${zone.w}%`,
              height: `${zone.h}%`,
            }}
            onClick={() => setSelectedZoneId(zone.id)}
          >
            <span className="zone-preview-label">{zone.label}</span>
          </div>
        ))}
      </div>
    </div>
  );

  if (!cfg.customLayout) {
    return (
      <div>
        <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"center"}}>
          <input
            className="inp"
            style={{flex:1,fontSize:11}}
            placeholder="Nome do layout..."
            value={editingName}
            onChange={e => setEditingName(e.target.value)}
          />
          <button className="btn btn-primary btn-sm" onClick={() => {
            const newLayout = { name: editingName, zones: [] };
            setCfg(c => ({ ...c, customLayout: newLayout, flexLayout: "off", gridLayout: "off", splitLayout: "off" }));
          }}>
            + CRIAR NOVO
          </button>
        </div>
        {cfg.flexLayout !== "off" && (
          <button className="btn btn-ghost btn-sm" onClick={convertFlexToCustom} style={{marginBottom:8}}>
            📥 CONVERTER LAYOUT FLEX ATUAL
          </button>
        )}
        <div style={{fontSize:9,color:"var(--muted3)",fontFamily:"'Share Tech Mono',monospace"}}>
          Crie um layout personalizado definindo a área total (100%×100%) e subdividindo em zonas.
          Cada zona pode ter tamanho, posição e modo de ajuste independentes.
        </div>
      </div>
    );
  }

  const zone = zones.find(z => z.id === selectedZoneId);

  return (
    <div>
      {/* Header */}
      <div style={{display:"flex",gap:6,marginBottom:8,alignItems:"center",flexWrap:"wrap"}}>
        <input
          className="inp"
          style={{flex:1,minWidth:120,fontSize:11}}
          placeholder="Nome do layout..."
          value={editingName}
          onChange={e => setEditingName(e.target.value)}
        />
        <button className="btn btn-primary btn-sm" onClick={addZone} title="Adicionar zona">+ ZONA</button>
        <button className="btn btn-ghost btn-sm" onClick={clearLayout} title="Limpar layout">🗑</button>
        {cfg.flexLayout !== "off" && (
          <button className="btn btn-ghost btn-sm" onClick={convertFlexToCustom} title="Converter layout flex atual">
            📥 CONVERTER FLEX
          </button>
        )}
      </div>

      {/* Presets rápidos */}
      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:8}}>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:50,h:100,fitMode:cfg.fitMode},
          {id:`z2`,label:"B",x:50,y:0,w:50,h:50,fitMode:cfg.fitMode},
          {id:`z3`,label:"C",x:50,y:50,w:50,h:50,fitMode:cfg.fitMode},
        ])}>📐 2-col</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:100,h:50,fitMode:cfg.fitMode},
          {id:`z2`,label:"B",x:0,y:50,w:50,h:50,fitMode:cfg.fitMode},
          {id:`z3`,label:"C",x:50,y:50,w:50,h:50,fitMode:cfg.fitMode},
        ])}>📊 2-row</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:50,h:50,fitMode:cfg.fitMode},
          {id:`z2`,label:"B",x:50,y:0,w:50,h:50,fitMode:cfg.fitMode},
          {id:`z3`,label:"C",x:0,y:50,w:50,h:50,fitMode:cfg.fitMode},
          {id:`z4`,label:"D",x:50,y:50,w:50,h:50,fitMode:cfg.fitMode},
        ])}>⧉ 2×2</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:66,h:66,fitMode:cfg.fitMode},
          {id:`z2`,label:"B",x:66,y:0,w:34,h:33,fitMode:cfg.fitMode},
          {id:`z3`,label:"C",x:66,y:33,w:34,h:33,fitMode:cfg.fitMode},
          {id:`z4`,label:"D",x:66,y:66,w:34,h:34,fitMode:cfg.fitMode},
        ])}>🎬 Hero+3</button>
        <button className="pill" style={{fontSize:9,padding:"2px 6px"}} onClick={() => applyPreset([
          {id:`z1`,label:"A",x:0,y:0,w:100,h:33,fitMode:cfg.fitMode},
          {id:`z2`,label:"B",x:0,y:33,w:100,h:34,fitMode:cfg.fitMode},
          {id:`z3`,label:"C",x:0,y:67,w:100,h:33,fitMode:cfg.fitMode},
        ])}>🖥 Video Wall</button>
      </div>

      {/* Preview visual */}
      {renderPreview()}

      {/* Lista de zonas */}
      <div className="zone-list" style={{maxHeight:200,overflow:"auto"}}>
        {zones.map((zone, i) => (
          <div
            key={zone.id}
            className={`zone-list-item${selectedZoneId === zone.id ? " selected" : ""}`}
            onClick={() => setSelectedZoneId(zone.id)}
            style={{background: selectedZoneId === zone.id ? "rgba(255,180,0,0.1)" : "var(--bg3)", borderColor: selectedZoneId === zone.id ? "var(--amber)" : "var(--b2)"}}
          >
            <div className="zone-list-color" style={{background: zoneColors[i % zoneColors.length]}} />
            <div className="zone-list-info">
              <span className="zone-list-name">{zone.label} — {zone.w}%×{zone.h}% @ {zone.x}%,{zone.y}%</span>
              <span className="zone-list-pos">fit: {zone.fitMode || cfg.fitMode}</span>
            </div>
            <span className="zone-list-fit">{zone.fitMode || cfg.fitMode}</span>
            <button className="zone-list-del" onClick={e=>{e.stopPropagation();duplicateZone(zone);}} title="Duplicar">📋</button>
            <button className="zone-list-del" onClick={e=>{e.stopPropagation();removeZone(zone.id);}} title="Remover">✕</button>
          </div>
        ))}
      </div>

      {/* Editor da zona selecionada */}
      {zone && (
        <div className="zone-form">
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>Rótulo (A-Z)</label>
            <input className="inp" style={{fontSize:11}} value={zone.label} onChange={e => updateZone(zone.id, {label: e.target.value.toUpperCase().substring(0,1)})} maxLength={1} />
          </div>
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>Ajuste</label>
            <select className="inp" style={{fontSize:11}} value={zone.fitMode || cfg.fitMode} onChange={e => updateZone(zone.id, {fitMode: e.target.value})}>
              {FIT_MODES.map(f => <option key={f.key} value={f.key}>{f.lbl}</option>)}
            </select>
          </div>
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>X (%)</label>
            <input className="inp" type="number" min="0" max="95" step="1" style={{fontSize:11}} value={zone.x} onChange={e => updateZone(zone.id, {x: Math.max(0, Math.min(95, parseInt(e.target.value)||0))})} />
          </div>
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>Y (%)</label>
            <input className="inp" type="number" min="0" max="95" step="1" style={{fontSize:11}} value={zone.y} onChange={e => updateZone(zone.id, {y: Math.max(0, Math.min(95, parseInt(e.target.value)||0))})} />
          </div>
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>Largura (%)</label>
            <input className="inp" type="number" min="5" max="100" step="1" style={{fontSize:11}} value={zone.w} onChange={e => updateZone(zone.id, {w: Math.max(5, Math.min(100 - zone.x, parseInt(e.target.value)||5))})} />
          </div>
          <div>
            <label style={{fontSize:9,color:"var(--muted2)",display:"block",marginBottom:2}}>Altura (%)</label>
            <input className="inp" type="number" min="5" max="100" step="1" style={{fontSize:11}} value={zone.h} onChange={e => updateZone(zone.id, {h: Math.max(5, Math.min(100 - zone.y, parseInt(e.target.value)||5))})} />
          </div>
          <div className="zone-form-full" style={{display:"flex",gap:4,marginTop:4}}>
            <button className="btn btn-ghost btn-sm" onClick={() => duplicateZone(zone)}>📋 Duplicar</button>
            <button className="btn btn-danger btn-sm" onClick={() => removeZone(zone.id)}>🗑 Remover</button>
          </div>
        </div>
      )}

      {/* Dica de uso */}
      <div style={{fontSize:9,color:"var(--muted3)",fontFamily:"'Share Tech Mono',monospace",marginTop:8,lineHeight:1.5}}>
        💡 Clique numa zona no preview ou na lista para editar · Arraste as bordas para redimensionar · Área total = 100%×100% · Cada zona reproduz mídia independente da playlist
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// SIDEBAR PANELS
// ──────────────────────────────────────────────────────────────

function PanelPlayer({cfg,setCfg,mediaFiles,curIdx}){
  return(
    <div className="sb-scroll">
      {/* Resolution */}
      <div className="sec">
        <div className="sec-lbl">RESOLUÇÃO</div>
        <div className="res-grid">
          {RESOLUTIONS.map(r=>(
            <button key={r.key} className={`res-btn${cfg.resolution===r.key?" active":""}`}
              onClick={()=>setCfg(c=>({...c,resolution:r.key}))}>
              <span className="res-lbl">{r.lbl}</span>
              <span className="res-sub">{r.sub}</span>
            </button>
          ))}
        </div>
        {cfg.resolution!=="fill"&&(()=>{const r=RESOLUTIONS.find(x=>x.key===cfg.resolution);return r?(<div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",textAlign:"center",marginTop:5}}>{r.w} × {r.h} px</div>):null})()}
        <div className="sec-lbl" style={{marginTop:10,marginBottom:5}}>AJUSTE DA IMAGEM</div>
        <div className="row3">
          {FIT_MODES.map(f=>(
            <button key={f.key} className={`pill${cfg.fitMode===f.key?" active":""}`}
              onClick={()=>setCfg(c=>({...c,fitMode:f.key}))}>{f.lbl}</button>
          ))}
        </div>
      </div>

      {/* Transition */}
      <div className="sec">
        <div className="sec-lbl">TRANSIÇÃO ENTRE MÍDIAS</div>
        <div className="row2" style={{gridTemplateColumns:"1fr 1fr 1fr 1fr"}}>
          {TRANSITIONS.map(t=>(
            <button key={t.key} className={`pill${cfg.transition===t.key?" active-n3":""}`}
              onClick={()=>setCfg(c=>({...c,transition:t.key}))}>
              <span className="pill-ico">{t.ico}</span>
              {t.lbl.split(" ")[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Image duration */}
      <div className="sec">
        <div className="sec-lbl">DURAÇÃO POR IMAGEM</div>
        <div className="slider-row">
          <input type="range" className="slider amber" min="2" max="60" value={cfg.imgDur}
            onChange={e=>setCfg(c=>({...c,imgDur:+e.target.value}))}/>
          <span className="slider-val amber">{cfg.imgDur}s</span>
        </div>
      </div>

      {/* Ticker */}
      <div className="sec">
        <div className="sec-lbl">TICKER / RODAPÉ</div>
        <div className="toggle-row">
          <span className="toggle-lbl">Exibir ticker</span>
          <Toggle checked={cfg.tickerOn} onChange={v=>setCfg(c=>({...c,tickerOn:v}))}/>
        </div>
        {cfg.tickerOn&&(
          <>
            <textarea className="inp" style={{marginTop:6}} rows={2} placeholder="Texto do ticker..."
              value={cfg.tickerText} onChange={e=>setCfg(c=>({...c,tickerText:e.target.value}))}/>
            <div className="sec-lbl" style={{marginTop:8,marginBottom:4}}>VELOCIDADE</div>
            <div className="row3">
              {TICKER_SPEEDS.map(s=>(
                <button key={s.key} className={`pill${cfg.tickerSpeed===s.key?" active":""}`}
                  onClick={()=>setCfg(c=>({...c,tickerSpeed:s.key}))}>{s.lbl}</button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Overlay text */}
      <div className="sec">
        <div className="sec-lbl">TEXTO SOBREPOSTO</div>
        <div className="toggle-row">
          <span className="toggle-lbl">Exibir overlay</span>
          <Toggle checked={cfg.overlayOn} onChange={v=>setCfg(c=>({...c,overlayOn:v}))}/>
        </div>
        {cfg.overlayOn&&(
          <>
            <input className="inp" style={{marginTop:6}} placeholder="Texto do overlay..."
              value={cfg.overlayText} onChange={e=>setCfg(c=>({...c,overlayText:e.target.value}))}/>
            <div className="sec-lbl" style={{marginTop:8,marginBottom:4}}>POSIÇÃO</div>
            <div className="row2" style={{gridTemplateColumns:"1fr 1fr 1fr 1fr 1fr"}}>
              {["TL","TR","C","BL","BR"].map(p=>(
                <button key={p} className={`pill${cfg.overlayPos===p?" active":""}`}
                  onClick={()=>setCfg(c=>({...c,overlayPos:p}))}>{p}</button>
              ))}
            </div>
            <div className="slider-row" style={{marginTop:6}}>
              <span style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)"}}>TAMANHO</span>
              <input type="range" className="slider neon" min="10" max="80" value={cfg.overlaySize}
                onChange={e=>setCfg(c=>({...c,overlaySize:+e.target.value}))}/>
              <span className="slider-val neon">{cfg.overlaySize}px</span>
            </div>
          </>
        )}
      </div>

      {/* Misc */}
      <div className="sec">
        <div className="sec-lbl">OPÇÕES</div>
        <div className="toggle-row">
          <span className="toggle-lbl">Scanlines</span>
          <Toggle checked={cfg.scanlines} onChange={v=>setCfg(c=>({...c,scanlines:v}))}/>
        </div>
        <div className="toggle-row">
          <span className="toggle-lbl">Vinheta</span>
          <Toggle checked={cfg.vignette} onChange={v=>setCfg(c=>({...c,vignette:v}))}/>
        </div>
        <div className="toggle-row">
          <span className="toggle-lbl">Preview PiP</span>
          <Toggle checked={cfg.pip} onChange={v=>setCfg(c=>({...c,pip:v}))}/>
        </div>
        <div className="toggle-row">
          <span className="toggle-lbl">HUD sempre visível</span>
          <Toggle checked={cfg.hudAlways} onChange={v=>setCfg(c=>({...c,hudAlways:v}))}/>
        </div>
      </div>

      {/* Split screen */}
      <div className="sec">
        <div className="sec-lbl">SPLIT SCREEN</div>
        <div className="split-grid">
          {SPLIT_LAYOUTS.map(sl=>(
            <button key={sl.key} className={`split-btn${cfg.splitLayout===sl.key?" active":""}`}
              onClick={()=>setCfg(c=>({...c,splitLayout:sl.key,gridLayout:"off"}))}>
              {sl.ico}<span className="split-sub">{sl.sub}</span>
            </button>
          ))}
        </div>
        {cfg.splitLayout!=="off"&&(
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",marginTop:6}}>
            O slot B usa a próxima mídia da playlist.
          </div>
        )}
      </div>

      {/* Grade multi-zona */}
      <div className="sec">
        <div className="sec-lbl">MODO GRADE</div>
        <div className="grid-layout-grid">
          {GRID_LAYOUTS.map(gl=>(
            <button key={gl.key}
              className={`grid-layout-btn${cfg.gridLayout===gl.key?" active":""}`}
              onClick={()=>setCfg(c=>({...c,gridLayout:gl.key,splitLayout:"off"}))}>
              {gl.ico}<span className="grid-layout-sub">{gl.sub}</span>
            </button>
          ))}
        </div>
        {cfg.gridLayout!=="off"&&(
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--neon2)",marginTop:6}}>
            {GRID_LAYOUTS.find(g=>g.key===cfg.gridLayout)?.slots||1} slots ativos · cada slot reproduz mídias sequencialmente.
          </div>
        )}
      </div>

      {/* Layouts Flexíveis — zonas de tamanhos variados */}
      <div className="sec">
        <div className="sec-lbl">LAYOUTS FLEXÍVEIS</div>
        <div className="flex-layout-grid">
          {FLEX_LAYOUTS.map(fl=>(
            <button key={fl.key}
              className={`flex-layout-btn${cfg.flexLayout===fl.key?" active":""}`}
              onClick={()=>setCfg(c=>({...c,flexLayout:fl.key,splitLayout:"off",gridLayout:"off"}))}>
              {fl.ico}<span className="flex-layout-sub">{fl.sub}</span>
            </button>
          ))}
        </div>
        {cfg.flexLayout!=="off"&&(
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--neon)",marginTop:6}}>
            {FLEX_LAYOUTS.find(f=>f.key===cfg.flexLayout)?.zones?.length||0} zonas de tamanhos variados · cada zona reproduz mídia independente.
          </div>
        )}
      </div>

      {/* Layout Personalizado — Exibição (criação feita no Admin Panel) */}
      <div className="sec">
        <div className="sec-lbl">LAYOUT PERSONALIZADO</div>
        {cfg.customLayout ? (
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--green)",marginTop:6}}>
            ✓ Layout ativo: "{cfg.customLayout.name}" · {cfg.customLayout.zones?.length||0} zonas · área total 100%×100%
          </div>
        ) : (
          <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",marginTop:6}}>
            Nenhum layout personalizado configurado. Crie no Admin Panel → Players → Editar → Layout Personalizado.
          </div>
        )}
      </div>

      {/* Opções extras */}
      <div className="sec">
        <div className="sec-lbl">OPÇÕES AVANÇADAS</div>
        <div className="toggle-row">
          <span className="toggle-lbl">Timer no modo quiosque</span>
          <Toggle checked={cfg.kioskTimer} onChange={v=>setCfg(c=>({...c,kioskTimer:v}))}/>
        </div>
        <div className="toggle-row">
          <span className="toggle-lbl">Sincronizar relógio (NTP)</span>
          <Toggle checked={cfg.ntpSync} onChange={v=>setCfg(c=>({...c,ntpSync:v}))}/>
        </div>
      </div>
    </div>
  );
}

function PanelQueue({queue,setQueue,campaigns,selId,setSelId,onAdd}){
  const[addId,setAddId]=useState("");
  function addToQueue(){
    if(!addId)return;
    const c=campaigns.find(x=>String(x.id)===String(addId));
    if(!c)return;
    if(queue.find(q=>q.id===c.id))return;
    setQueue(q=>[...q,c]);
    setAddId("");
  }
  function removeFromQueue(id){ setQueue(q=>q.filter(x=>x.id!==id)); }
  function moveUp(i){ if(i===0)return; const q=[...queue]; [q[i],q[i-1]]=[q[i-1],q[i]]; setQueue(q); }
  function moveDown(i){ if(i===queue.length-1)return; const q=[...queue]; [q[i],q[i+1]]=[q[i+1],q[i]]; setQueue(q); }
  return(
    <div className="sb-scroll">
      <div className="sec">
        <div className="sec-lbl">ADICIONAR À FILA</div>
        <div className="connect-row">
          <select className="inp" value={addId} onChange={e=>setAddId(e.target.value)}>
            <option value="">— Campanha —</option>
            {campaigns.filter(c=>!queue.find(q=>q.id===c.id)).map(c=>(
              <option key={c.id} value={c.id}>[#{c.id}] {c.name}</option>
            ))}
          </select>
          <button className="btn btn-neon btn-sm" onClick={addToQueue}>+ ADD</button>
        </div>
        <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)"}}>
          As campanhas serão exibidas na ordem da fila. Cada uma gerencia seu próprio período.
        </div>
      </div>
      <div className="sec">
        <div className="sec-lbl">FILA ({queue.length})</div>
        {queue.length===0?(
          <div className="empty"><div className="empty-ico">📑</div><div className="empty-txt">FILA VAZIA</div></div>
        ):queue.map((c,i)=>{
          const st=scheduleStatus(c);
          return(
            <div key={c.id} className={`queue-item${String(selId)===String(c.id)?" active-q":""}`}
              onClick={()=>setSelId(String(c.id))}>
              <span className="queue-order">{i+1}</span>
              <div className="queue-info">
                <div className="queue-name">{c.name}</div>
                <div className="queue-meta">{c.start_date} → {c.end_date}</div>
                <div className={`queue-sch ${st.cls}`}>{st.label}</div>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:2}}>
                <button className="queue-rm" onClick={e=>{e.stopPropagation();moveUp(i)}}>↑</button>
                <button className="queue-rm" onClick={e=>{e.stopPropagation();moveDown(i)}}>↓</button>
                <button className="queue-rm" onClick={e=>{e.stopPropagation();removeFromQueue(c.id)}}>✕</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────════════
// PANEL PLAYLIST QUEUE — Fila persistente + agendamento + drag-drop
// ──────────────────────────────────────────────────────────────════════
function PanelPlaylistQueue({
  playlist,
  playlistItems,
  setPlaylistItems,
  selPlaylistSlug,
  cfg,
  setCfg,
  deviceId,
  apiBase,
  addLog,
}) {
  const [queueItems, setQueueItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dragItem, setDragItem] = useState(null);

  // Helper: obtém o objeto de mídia do item (suporta ambos formatos)
  const getMedia = useCallback((item) => item.media || item, []);

  // Carrega fila do IndexedDB
  useEffect(() => {
    if (!selPlaylistSlug || !deviceId) return;
    async function load() {
      setLoading(true);
      try {
        const items = await queueGetAll(selPlaylistSlug, deviceId);
        if (items.length > 0) {
          setQueueItems(items);
        } else if (playlistItems && playlistItems.length > 0) {
          // Inicializa a partir da playlist atual
          const initial = playlistItems.map((item, idx) => {
            const media = getMedia(item);
            return {
              ...media,
              item_id: item.id || item.item_id || idx,
              media_id: media.id,
              playlist_slug: selPlaylistSlug,
              device_id: deviceId,
              position: idx,
              scheduled_at: null,
              status: "pending",
            };
          });
          for (const it of initial) await queueAdd(it);
          setQueueItems(initial);
        }
      } catch (e) {
        addLog(`Erro ao carregar fila: ${e.message}`, "err");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [selPlaylistSlug, deviceId, playlistItems, getMedia]);

  // Salva reordenação
  const handleDragEnd = useCallback(async (result) => {
    if (!result.destination || dragItem === null) return;
    const { source, destination } = result;
    if (source.index === destination.index) return;

    const newItems = Array.from(queueItems);
    const [removed] = newItems.splice(source.index, 1);
    newItems.splice(destination.index, 0, removed);

    // Atualiza positions
    newItems.forEach((item, idx) => { item.position = idx; });

    setQueueItems(newItems);
    setDragItem(null);

    // Persiste no IndexedDB
    try {
      await queueReorder(selPlaylistSlug, deviceId, newItems.map(i => i.id));
      addLog("Fila reordenada e salva", "ok");
    } catch (e) {
      addLog(`Erro ao salvar ordem: ${e.message}`, "err");
    }
  }, [queueItems, dragItem, selPlaylistSlug, deviceId, addLog]);

  const handleDragStart = useCallback((e, item) => {
    setDragItem(item);
    e.dataTransfer.effectAllowed = "move";
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const addFromPlaylist = useCallback(async () => {
    if (!playlist || !playlistItems) return;
    try {
      // Pega itens que não estão na fila
      const existingIds = new Set(queueItems.map(i => i.item_id));
      const toAdd = playlistItems.filter(i => !existingIds.has(i.item_id));
      for (const item of toAdd) {
        await queueAdd({
          ...item,
          media: item.media,
          playlist_slug: selPlaylistSlug,
          device_id: deviceId,
          position: queueItems.length + toAdd.indexOf(item),
        });
      }
      const updated = await queueGetAll(selPlaylistSlug, deviceId);
      setQueueItems(updated);
      addLog(`${toAdd.length} item(s) adicionado(s) à fila`, "ok");
    } catch (e) {
      addLog(`Erro ao adicionar: ${e.message}`, "err");
    }
  }, [playlist, playlistItems, queueItems, selPlaylistSlug, deviceId, addLog]);

  const removeItem = useCallback(async (id) => {
    try {
      await queueDelete(id);
      setQueueItems(q => q.filter(i => i.id !== id));
      addLog("Item removido da fila", "ok");
    } catch (e) {
      addLog(`Erro ao remover: ${e.message}`, "err");
    }
  }, [addLog]);

  const updateSchedule = useCallback(async (id, scheduledAt) => {
    try {
      await queueUpdate(id, { scheduled_at: scheduledAt });
      setQueueItems(q => q.map(i => i.id === id ? { ...i, scheduled_at: scheduledAt } : i));
      addLog("Agendamento atualizado", "ok");
    } catch (e) {
      addLog(`Erro ao agendar: ${e.message}`, "err");
    }
  }, [addLog]);

  const updateStatus = useCallback(async (id, status) => {
    try {
      await queueUpdate(id, { status });
      setQueueItems(q => q.map(i => i.id === id ? { ...i, status } : i));
    } catch (e) {
      addLog(`Erro ao atualizar status: ${e.message}`, "err");
    }
  }, [addLog]);

  const incrementPlayCount = useCallback(async (id) => {
    const item = queueItems.find(i => i.id === id);
    if (item) {
      await queueUpdate(id, { play_count: (item.play_count || 0) + 1 });
    }
  }, [queueItems]);

  if (loading) {
    return <div className="sb-scroll"><div className="empty"><div className="empty-ico">⏳</div><div className="empty-txt">CARREGANDO FILA...</div></div></div>;
  }

  return (
    <div className="sb-scroll">
      <div className="sec">
        <div className="sec-lbl">FILA DA PLAYLIST ({queueItems.length})</div>
        {queueItems.length === 0 && playlistItems && playlistItems.length > 0 && (
          <button className="btn btn-neon btn-sm" onClick={addFromPlaylist} style={{marginBottom:8,width:"100%"}}>
            + CARREGAR ITENS DA PLAYLIST
          </button>
        )}
        {queueItems.length === 0 && (!playlistItems || playlistItems.length === 0) && (
          <div className="empty"><div className="empty-ico">📑</div><div className="empty-txt">FILA VAZIA</div></div>
        )}
        <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:8,color:"var(--muted2)",marginBottom:8}}>
          Arraste para reordenar · Clique no 🖐 para agendar · Status: pendente/em execução/concluído
        </div>
      </div>
      <div className="sec">
        <div className="queue-list" role="list" aria-label="Playlist queue">
          {queueItems.map((item, idx) => (
            <div
              key={item.id}
              className={`queue-item-drag${dragItem?.id === item.id ? " dragging" : ""}`}
              draggable
              onDragStart={(e) => handleDragStart(e, item)}
              onDragOver={handleDragOver}
              onDragEnd={() => setDragItem(null)}
              onDragLeave={() => {}}
              style={{opacity: dragItem?.id === item.id ? 0.5 : 1}}
            >
              <span className="queue-order" style={{cursor:"grab"}}>{idx + 1}</span>
              <div className="queue-info" style={{flex:1,minWidth:0,cursor:"grab"}}>
                <div className="queue-name">{item.original_name || item.media_name || "Mídia"}</div>
                <div className="queue-meta">
                  {item.media_type === "video" ? "🎬 VÍDEO" : "🖼 IMAGEM"}
                  {item.resolution ? ` · ${item.resolution}` : ""}
                  {item.duration_seconds ? ` · ${fmtSec(item.duration_seconds)}` : ""}
                </div>
                <div className="queue-schedule-row">
                  {item.scheduled_at ? (
                    <span className="queue-sch live">
                      🖐 {new Date(item.scheduled_at).toLocaleString()}
                    </span>
                  ) : (
                    <span className="queue-sch warn" style={{cursor:"pointer"}} onClick={(e)=>{e.stopPropagation();}}>
                      🖐 Sem agendamento (clique para agendar)
                    </span>
                  )}
                  <span className={`queue-status status-${item.status}`}>
                    {item.status === "pending" && "⏳ Pendente"}
                    {item.status === "playing" && "▶ Em execução"}
                    {item.status === "done" && "✓ Concluído"}
                    {item.status === "skipped" && "⏭ Pulado"}
                  </span>
                  <span className="queue-count">#{(item.play_count || 0)} execuções</span>
                </div>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:2,alignItems:"flex-end"}}>
                <button className="queue-rm" title="Remover da fila" onClick={(e)=>{e.stopPropagation();removeItem(item.id);}}>✕</button>
                <button className="queue-rm" title="Marcar como concluído" onClick={(e)=>{e.stopPropagation();updateStatus(item.id, "done");}}>
                  {item.status === "done" ? "✓" : "✓"}
                </button>
                <button className="queue-rm" title="Marcar como pulado" onClick={(e)=>{e.stopPropagation();updateStatus(item.id, "skipped");}}>⏭</button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="sec">
        <div className="sec-lbl">AÇÕES EM MASSA</div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          <button className="btn btn-sm" onClick={() => { queueItems.forEach(i => updateStatus(i.id, "pending")); setQueueItems(q => q.map(i => ({...i, status:"pending"}))); }}>
            ✓ Resetar status
          </button>
          <button className="btn btn-sm" onClick={async () => { await queueClear(selPlaylistSlug, deviceId); setQueueItems([]); addLog("Fila limpa", "ok"); }}>
            🗑 Limpar fila
          </button>
        </div>
      </div>
    </div>
  );
}

function PanelScheduler({campaign, weekData}){
  return(
    <div className="sb-scroll">
      <div className="sec">
        <div className="sec-lbl">CALENDÁRIO DE EXIBIÇÕES</div>
        <SchedulerCalendar campaign={campaign} weekData={weekData}/>
      </div>
      {campaign&&(
        <div className="sec">
          <div className="sec-lbl">JANELA DIÁRIA</div>
          <div className="sch-block">
            <div className="sch-row">
              <span className="sch-k">INÍCIO</span>
              <span className="sch-v" style={{color:"var(--green)"}}>{(campaign.start_time||"").substring(0,5)}</span>
            </div>
            <div className="sch-row">
              <span className="sch-k">FIM</span>
              <span className="sch-v" style={{color:"var(--red)"}}>{(campaign.end_time||"").substring(0,5)}</span>
            </div>
            <div className="sch-row">
              <span className="sch-k">DURAÇÃO</span>
              <span className="sch-v">{(()=>{
                const[sh,sm]=(campaign.start_time||"00:00").split(":").map(Number);
                const[eh,em]=(campaign.end_time||"23:59").split(":").map(Number);
                const mins=(eh*60+em)-(sh*60+sm);
                return`${Math.floor(mins/60)}h${String(mins%60).padStart(2,"0")}m`;
              })()}</span>
            </div>
            <div className="sch-row">
              <span className="sch-k">TARGET/DIA</span>
              <span className="sch-v" style={{color:"var(--neon)"}}>{campaign.daily_insertions}× ins.</span>
            </div>
            <div className="sch-row">
              <span className="sch-k">INTERVALO</span>
              <span className="sch-v" style={{fontSize:9}}>{(()=>{
                const[sh,sm]=(campaign.start_time||"00:00").split(":").map(Number);
                const[eh,em]=(campaign.end_time||"23:59").split(":").map(Number);
                const totalMins=(eh*60+em)-(sh*60+sm);
                const interval=campaign.daily_insertions>0?Math.round(totalMins/campaign.daily_insertions):0;
                return interval>0?`~${interval} min entre exibições`:"—";
              })()}</span>
            </div>
          </div>
        </div>
      )}
      <div className="sec">
        <div className="sec-lbl">LEGENDA</div>
        <div style={{display:"flex",flexDirection:"column",gap:5}}>
          {[
            {color:"var(--neon)",  label:"Dia atual"},
            {color:"var(--bg4)",   label:"Dia com inserção registrada"},
            {color:"var(--green)", label:"Inserção · meta atingida"},
            {color:"var(--amber)", label:"Inserção · meta parcial"},
            {color:"#00f5c415",    label:"Dia dentro do período da campanha"},
          ].map((l,i)=>(
            <div key={i} style={{display:"flex",alignItems:"center",gap:8,fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted3)"}}>
              <div style={{width:10,height:10,borderRadius:3,background:l.color,border:"1px solid var(--b2)",flexShrink:0}}/>
              {l.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PanelStats({todayIns,weekData,campaign,pendingSync,syncStatus,doSync}){
  const goal=campaign?.daily_insertions||0;
  const pct=goal>0?Math.min(100,Math.round((todayIns/goal)*100)):0;
  const totalWeek=weekData.reduce((s,d)=>s+d.v,0);
  const avg=weekData.length>0?(totalWeek/weekData.length).toFixed(1):0;
  return(
    <div className="sb-scroll">
      <div className="sec">
        <div className="sec-lbl">RESUMO DE HOJE</div>
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--neon)"}}>{todayIns}</div>
            <div className="stat-lbl">INSERÇÕES</div>
            {goal>0&&<div className="stat-sub">META: {goal}</div>}
            {goal>0&&(
              <div className="goal-bar" style={{marginTop:6}}>
                <div className="goal-fill" style={{width:`${pct}%`,background:pct>=100?"var(--green)":pct>60?"var(--neon)":"var(--amber)"}}/>
              </div>
            )}
          </div>
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--amber)"}}>{pct}%</div>
            <div className="stat-lbl">DA META</div>
            <div className="stat-sub">{pendingSync>0?`+${pendingSync} PENDENTE`:"SINCRONIZADO"}</div>
          </div>
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--neon2)",fontSize:18}}>{totalWeek}</div>
            <div className="stat-lbl">SEMANA</div>
            <div className="stat-sub">7 DIAS</div>
          </div>
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--neon3)",fontSize:18}}>{avg}</div>
            <div className="stat-lbl">MÉDIA/DIA</div>
            <div className="stat-sub">ÚLT 7 DIAS</div>
          </div>
        </div>
        <MiniChart data={weekData}/>
        <div className="ins-card">
          <div className="ins-num">{todayIns}</div>
          <div className="ins-rt">
            <div className="ins-lbl">EXIBIÇÕES HOJE</div>
            <div className="ins-date">{nowDate()}</div>
            {pendingSync>0&&<div className="ins-pend">+{pendingSync} PENDENTE</div>}
          </div>
        </div>
        <button className={`sync-btn${syncStatus==="syncing"?" syncing":syncStatus==="synced"?" synced":""}`}
          onClick={()=>doSync(pendingSync>0?pendingSync:todayIns)} disabled={syncStatus==="syncing"}>
          {syncStatus==="syncing"?"⏳ SINCRONIZANDO...":syncStatus==="synced"?"✓ SINCRONIZADO":`☁ SYNC BACKEND${pendingSync>0?` (+${pendingSync})`:""}`}
        </button>
      </div>
      {campaign&&(
        <div className="sec">
          <div className="sec-lbl">DADOS DA CAMPANHA</div>
          <div className="sch-block">
            <div className="sch-row"><span className="sch-k">NOME</span><span className="sch-v" style={{fontSize:9,maxWidth:140,overflow:"hidden",textOverflow:"ellipsis"}}>{campaign.name}</span></div>
            <div className="sch-row"><span className="sch-k">TARGET/DIA</span><span className="sch-v" style={{color:"var(--neon)"}}>{campaign.daily_insertions}×</span></div>
            <div className="sch-row"><span className="sch-k">INÍCIO</span><span className="sch-v">{campaign.start_date}</span></div>
            <div className="sch-row"><span className="sch-k">FIM</span><span className="sch-v">{campaign.end_date}</span></div>
            <div className="sch-row"><span className="sch-k">JANELA</span><span className="sch-v">{(campaign.start_time||"").substring(0,5)}–{(campaign.end_time||"").substring(0,5)}</span></div>
            <div className="sch-row"><span className="sch-k">MÍDIAS</span><span className="sch-v">{campaign.media_files?.length||0} arquivo(s)</span></div>
          </div>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────
// MAIN APP
// ──────────────────────────────────────────────────────────────
const saved=loadSettings();

// Gera deviceId persistente: usa o salvo ou cria novo uma única vez
function getPersistedDeviceId() {
  const existing = saved.cfg?.deviceId;
  if (existing) return existing;
  const newId = `player-${Math.random().toString(36).substring(2, 10)}`; // 8 chars
  return newId;
}

const DEFAULT_CFG={
  resolution:"fill", fitMode:"contain", transition:"fade", imgDur:8,
  tickerOn:false, tickerText:"Bem-vindo! Confira nossas ofertas especiais.", tickerSpeed:"med",
  overlayOn:false, overlayText:"", overlayPos:"BR", overlaySize:22,
  scanlines:true, vignette:true, pip:false, hudAlways:false,
  loop:true, shuffle:false, splitLayout:"off",
  gridLayout:"off", flexLayout:"off", kioskTimer:true, ntpSync:true,
  deviceId: getPersistedDeviceId(), // ID único do player (persistido)
  // Dimensões da tela definidas no Admin Panel (Players → Editar → Resolução/Largura/Altura)
  width: 1920, height: 1080,
  // Layout personalizado: define área total + zonas customizadas
  customLayout: null, // { name, zones: [{id, x, y, w, h, label, fitMode}] }
};

export default function App(){
  // ── Session / Auth ─────────────────────────────────────────
  const[session,setSession]=useState(()=>loadSession()); // { user, access_token, refresh_token }

  // Injeta token assim que sessão muda
  useEffect(()=>{ tokenStore.token=session?.access_token||null; },[session]);

  // Listener de expiração de token (401 capturado pelo api object)
  useEffect(()=>{
    const h=()=>{
      toast.err("SESSÃO EXPIRADA — FAÇA LOGIN NOVAMENTE");
      tokenStore.token=null;
      setSession(null);
      clearSession();
    };
    window.addEventListener("player:auth_expired",h);
    return()=>window.removeEventListener("player:auth_expired",h);
  },[]);

  // ── Auth handlers ───────────────────────────────────────────
  function handleLogin(data, base){
    const s={user:data.user, access_token:data.access_token, refresh_token:data.refresh_token};
    tokenStore.token=data.access_token;
    setSession(s); saveSession(s);
    // Usa a base confirmada pelo login
    setApiBase(base); setApiInput(base);
    setConnected(true);
    addLog(`Login: ${data.user.email} (${data.user.role})`,"ok");
    toast.ok(`BEM-VINDO, ${data.user.name?.toUpperCase()}`);
    // Carrega campanhas e playlists após login bem-sucedido
    Promise.all([
      fetchAllPages(base,"/campaigns/"),
      fetchAllPages(base,"/playlists/?status=active"),
    ]).then(([camps,pls])=>{
      setCampaigns(camps); setPlaylists(pls);
      addLog(`${camps.length} campanha(s) · ${pls.length} playlist(s) carregada(s)`,"ok");
    }).catch(e=>addLog(`Erro ao carregar dados: ${e.message}`,"err"));
  }

  async function handleLogout(){
    if(session?.refresh_token){
      try{ await api.post(apiBaseRef.current,"/auth/logout",{refresh_token:session.refresh_token}); }catch{}
    }
    tokenStore.token=null;
    setSession(null); clearSession();
    setConnected(null); setCampaigns([]); setPlaylists([]);
    setCampaign(null); setMediaFiles([]); setPlaylist(null);
    setSelId(""); setSelPlaylistSlug(""); setPlaying(false);
    addLog("Logout realizado","info");
    toast.info("SESSÃO ENCERRADA");
  }

  // ── Connection ─────────────────────────────────────────────
  const[apiBase,setApiBase]=useState(saved.apiBase||DEFAULT_API);
  const[apiInput,setApiInput]=useState(saved.apiBase||DEFAULT_API);
  const[connected,setConnected]=useState(null);
  const[connecting,setConnecting]=useState(false);

  // ── Campaigns / queue ──────────────────────────────────────
  const[campaigns,setCampaigns]=useState([]);
  const[selId,setSelId]=useState("");
  const[campaign,setCampaign]=useState(null);
  const[mediaFiles,setMediaFiles]=useState([]);
  const[queue,setQueue]=useState([]); // multi-campaign queue

  // ── Playlist mode ───────────────────────────────────────────
  const[mode,setMode]=useState("playlist");         // "playlist" (campaign mode removed v3.4)
  const[playlists,setPlaylists]=useState([]);       // lista de playlists disponíveis
  const[selPlaylistSlug,setSelPlaylistSlug]=useState(""); // slug selecionado
  const[playlist,setPlaylist]=useState(null);       // dados da playlist ativa do /play
  const[playlistImgDurs,setPlaylistImgDurs]=useState({}); // { item_id → display_seconds }
  // Campanha para registrar inserções da playlist — independente do campaign_id da playlist
  const[playlistCampaignId,setPlaylistCampaignId]=useState(""); // string (select value)
  // Drag & drop para reordenação da playlist
  const[mediaDragItem,setMediaDragItem]=useState(null);

  // ── Playback ───────────────────────────────────────────────
  const[curIdx,setCurIdx]=useState(0);
  const[playing,setPlaying]=useState(false);
  const[volume,setVolume]=useState(saved.volume??0.8);
  const[muted,setMuted]=useState(false);
  const[progress,setProgress]=useState(0);
  const[duration,setDuration]=useState(0);
  const[curTime,setCurTime]=useState(0);
  const[transKey,setTransKey]=useState(0);

  // ── Player config ──────────────────────────────────────────
  const[cfg,setCfg]=useState({...DEFAULT_CFG,...saved.cfg});

  // ── UI ─────────────────────────────────────────────────────
  const[sbOpen,setSbOpen]=useState(true);
  const[sbTab,setSbTab]=useState("campaign"); // campaign | stats | cache
  const[hudVis,setHudVis]=useState(true);
  const[isFS,setIsFS]=useState(false);
  const[kiosk,setKiosk]=useState(false);
  const[logOpen,setLogOpen]=useState(false);
  const[showFlash,setShowFlash]=useState(0);
  const[showHotkeys,setShowHotkeys]=useState(false);
  const[showReport,setShowReport]=useState(false);
  const[fadeBlack,setFadeBlack]=useState(false);
  const[notifyBanner,setNotifyBanner]=useState(null);
  const[reconnecting,setReconnecting]=useState(false);
  const[reconnectAttempt,setReconnectAttempt]=useState(0);

  // ── Network / Cache ──────────────────────────────────────────
  const[isOnline,setIsOnline]=useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const[cacheStats,setCacheStats]=useState({ count: 0, totalSizeMB: "0", cachedCount: 0 });
  const[cachePreloading,setCachePreloading]=useState(false);
  const[cachePreloadProgress,setCachePreloadProgress]=useState({ cached: 0, total: 0, current: null });

  // Network listener
  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); toast.ok("CONEXÃO RESTAURADA — ONLINE"); addLog("Rede: ONLINE","ok"); };
    const handleOffline = () => { setIsOnline(false); toast.warn("SEM CONEXÃO — MODO OFFLINE"); addLog("Rede: OFFLINE — usando cache","warn"); };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Periodic cache stats update
  useInterval(async () => {
    try {
      const stats = await mediaCacheGetStats();
      setCacheStats({ count: stats.count, totalSizeMB: stats.totalSizeMB, cachedCount: stats.count });
    } catch (e) {
      console.warn("[MediaCache] Falha ao obter stats:", e);
    }
  }, 30000);

  // Cache cleanup every hour
  useInterval(async () => {
    try {
      await mediaCacheCleanup();
      addLog("Cache: limpeza automática concluída","info");
    } catch (e) {
      console.warn("[MediaCache] Falha na limpeza:", e);
    }
  }, 60 * 60 * 1000);

  // ── Insertions ─────────────────────────────────────────────
  const[todayIns,setTodayIns]=useState(0);
  const[pendingSync,setPendingSync]=useState(0);
  const[syncStatus,setSyncStatus]=useState("idle");
  const[weekData,setWeekData]=useState([]);

  // ── Log ────────────────────────────────────────────────────
  const[logs,setLogs]=useState([]);

  // ── Refs ───────────────────────────────────────────────────
  const playerRef=useRef();
  const videoRef=useRef();
  const pipVideoRef=useRef();
  const hudTimer=useRef();
  const imgTimer=useRef();
  const scheduleRef=useRef();
  // Ref que sempre reflete o apiBase atual — evita stale closure em callbacks assíncronos
  const apiBaseRef=useRef(apiBase);
  useEffect(()=>{ apiBaseRef.current=apiBase; },[apiBase]);

  // NTP-like sync com o servidor
  const { offset: ntpOffset, quality: ntpQuality } = useNTPSync(apiBase, cfg.ntpSync && connected === true);

  const clock=useClock();
  const toasts=useToasts();

  // ── Persist settings ───────────────────────────────────────
  useEffect(()=>{ saveSettings({apiBase,volume,cfg}); },[apiBase,volume,cfg]);

  // ── Logging ────────────────────────────────────────────────
  const addLog=useCallback((msg,type="info")=>{
    setLogs(l=>[...l.slice(-149),{time:nowTime().substring(0,5),msg,type}]);
  },[]);

  // ── Schedule polling ───────────────────────────────────────
  useInterval(()=>{
    if(!campaign)return;
    const inSch=isInSchedule(campaign);
    if(!inSch&&playing){ setPlaying(false); toast.warn("FORA DA JANELA — PAUSADO"); addLog("Pausado — fora da janela","warn"); }
    if(inSch&&!playing&&mediaFiles.length>0){ setPlaying(true); toast.ok("JANELA ATIVA — RETOMANDO"); addLog("Retomando — janela ativa","ok"); }
  },30000);

  // ── Auto-sync every 5 min ──────────────────────────────────
  useInterval(()=>{ if(pendingSync>0&&campaign)doSync(pendingSync); },5*60*1000);

  // Fullscreen listener removed — using custom fullscreen mode (isFS state)

  // ── Auto-reconnect when API goes offline ───────────────────
  useInterval(()=>{
    if(connected!==false||reconnecting)return;
    setReconnecting(true);
    const attempt=reconnectAttempt+1;
    setReconnectAttempt(attempt);
    const base=apiBaseRef.current;
    fetch(`${base.replace("/api/v1","")}/health`)
      .then(r=>{ if(!r.ok) throw new Error(); return r.json(); })
      .then(()=>{
        setConnected(true); setReconnecting(false);
        toast.ok("RECONECTADO À API"); addLog("Auto-reconexão OK","ok");
        fetchAllPages(base,"/campaigns/").then(all=>setCampaigns(all)).catch(()=>{});
      })
      .catch(()=>{ setReconnecting(false); addLog(`Reconexão #${attempt} falhou`,"warn"); });
  },15000);

  // ── Outbox Background Sync (playlist logs) ──────────────────
  // Envia logs pendentes do IndexedDB a cada 30s
  useInterval(async () => {
    if (mode !== "playlist" || !cfg.deviceId) return;
    const baseNoApi = apiBaseRef.current.replace(/\/api\/v1\/?$/, "");
    try {
      const { sent, failed } = await syncOutboxLogs(baseNoApi);
      if (sent > 0) {
        addLog(`Outbox sync: ${sent} log(s) enviado(s)`, "ok");
        setPendingSync(p => Math.max(0, p - sent));
      }
      if (failed > 0) {
        addLog(`Outbox: ${failed} falha(s) — retry na próxima vez`, "warn");
      }
    } catch(e) {
      addLog(`Outbox sync error: ${e.message}`, "err");
    }
  }, 30000);

  // ── Desktop notifications helper ───────────────────────────
  function requestNotifyPermission(){
    if("Notification" in window&&Notification.permission==="default") Notification.requestPermission();
  }
  function sendDesktopNotify(title,body){
    if("Notification" in window&&Notification.permission==="granted"){
      new Notification(title,{body});
    }else{
      setNotifyBanner({title,body});
      setTimeout(()=>setNotifyBanner(null),5000);
    }
  }

  // ── toggleFS declared before keyboard hook uses it ─────────
  function toggleFS(){
    if(!document.fullscreenElement){playerRef.current?.requestFullscreen();addLog("Tela cheia ON","info");}
    else{document.exitFullscreen();addLog("Tela cheia OFF","info");}
  }

  // ── Keyboard shortcuts ─────────────────────────────────────
  useEffect(()=>{
    const h=e=>{
      if(e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA")return;
      if(e.key===" "){e.preventDefault();setPlaying(p=>!p);}
      if(e.key==="ArrowRight")goNext("manual");
      if(e.key==="ArrowLeft")goPrev();
      if(e.key==="f"||e.key==="F")toggleFS();
      if(e.key==="m"||e.key==="M")setMuted(v=>!v);
      if(e.key==="k"||e.key==="K")setKiosk(v=>!v);
      if(e.key==="l"||e.key==="L")setLogOpen(v=>!v);
      if(e.key==="p"||e.key==="P")setCfg(c=>({...c,pip:!c.pip}));
      if(e.key==="h"||e.key==="H")setShowHotkeys(v=>!v);
      if(e.key==="r"||e.key==="R")setShowReport(v=>!v);
      if(e.key==="b"||e.key==="B")setFadeBlack(v=>!v);
      if(e.key==="z"||e.key==="Z"){
        // Cicla entre todos os layouts: split → grid → flex
        const allLayouts = [
          ...SPLIT_LAYOUTS.map(l=>({type:"split", key:l.key})),
          ...GRID_LAYOUTS.map(g=>({type:"grid", key:g.key})),
          ...FLEX_LAYOUTS.map(f=>({type:"flex", key:f.key})),
        ];
        let currentIdx = allLayouts.findIndex(l => {
          if (l.type === "split") return cfg.splitLayout === l.key;
          if (l.type === "grid") return cfg.gridLayout === l.key;
          if (l.type === "flex") return cfg.flexLayout === l.key;
          return false;
        });
        if (currentIdx === -1) currentIdx = 0;
        const next = allLayouts[(currentIdx + 1) % allLayouts.length];
        setCfg(c => {
          const base = {...c, splitLayout:"off", gridLayout:"off", flexLayout:"off"};
          if (next.type === "split") return {...base, splitLayout: next.key};
          if (next.type === "grid") return {...base, gridLayout: next.key};
          if (next.type === "flex") return {...base, flexLayout: next.key};
          return base;
        });
      }
      if((e.key==="s"||e.key==="S")&&!e.ctrlKey)doSync(pendingSync>0?pendingSync:todayIns);
      if(e.ctrlKey&&e.key==="z"){setPendingSync(p=>Math.max(0,p-1));setTodayIns(n=>Math.max(0,n-1));addLog("Inserção local desfeita","warn");}
      if(!e.ctrlKey&&e.key>="1"&&e.key<="9"){
        const idx=parseInt(e.key)-1;
        if(idx<mediaFiles.length){setCurIdx(idx);setProgress(0);setDuration(0);setCurTime(0);setTransKey(k=>k+1);}
      }
      showHud();
    };
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[mediaFiles,cfg,pendingSync,todayIns]);

  // ── HUD ────────────────────────────────────────────────────
  function showHud(){
    setHudVis(true);
    if(!cfg.hudAlways){ clearTimeout(hudTimer.current); hudTimer.current=setTimeout(()=>setHudVis(false),3500); }
  }
  useEffect(()=>{ showHud(); },[cfg.hudAlways]);
  useEffect(()=>{ if(cfg.hudAlways) setHudVis(true); },[cfg.hudAlways]);

  // ── Connect ────────────────────────────────────────────────
  async function handleConnect(){
    setConnecting(true);
    const base = apiInput;
    try{
      // Verifica health (público)
      const health = await fetch(`${base.replace("/api/v1","")}/health`);
      if(!health.ok) throw new Error("API não respondeu");

      setApiBase(base);
      setConnected(true);

      // Busca dados autenticados (token já está no tokenStore)
      const[allCamps, allPls] = await Promise.all([
        fetchAllPages(base,"/campaigns/"),
        fetchAllPages(base,"/playlists/?status=active"),
      ]);
      setCampaigns(allCamps);
      setPlaylists(allPls);
      toast.ok(`CONECTADO · ${allCamps.length} camp. · ${allPls.length} pl.`);
      addLog(`Conectado: ${base} · ${allCamps.length} campanhas · ${allPls.length} playlists`,"ok");

      if(selId) loadCampaign(selId,base);
      if(selPlaylistSlug) loadPlaylist(selPlaylistSlug,base);
    }catch(e){
      setConnected(false);
      toast.err(`FALHA: ${e.message}`);
      addLog(`Falha: ${e.message}`,"err");
    }
    setConnecting(false);
  }

  // ── Load playlist via /play endpoint (com signed URL) ───────────────────────
  async function loadPlaylist(slug, base){
    const resolvedBase = base || apiBaseRef.current;
    if(!slug){ setPlaylist(null); if(mode==="playlist") setMediaFiles([]); return; }
    try{
      // 1. Solicita signed URL ao backend (requer auth)
      const signedResp = await api.post(resolvedBase, `/playlists/${slug}/signed-url`, {
        ttl_seconds: 86400, // 24h
      });

      const signedUrl = signedResp.signed_url; // ex: /api/v1/playlists/slug/play?exp=...&sig=...
      // signedUrl já inclui /api/v1/... — remover prefixo duplicado do resolvedBase
      const baseNoApi = resolvedBase.replace(/\/api\/v1\/?$/, "");
      const fullSignedUrl = `${baseNoApi}${signedUrl}`;

      // 2. Usa a signed URL (sem auth, mas com device_id header para rate limit)
      const deviceId = cfg.deviceId || "unknown";
      const r = await fetch(fullSignedUrl, {
        headers: {
          "Content-Type": "application/json",
          "X-Device-ID": deviceId,
        },
      });

      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.detail || `Erro ${r.status}`);
      }

      const data = await r.json();
      setPlaylist(data.playlist);

      // Mapeia os itens → MediaFile (com display_seconds por item)
      const durs = {};
      const mfs = (data.items || []).map(item => {
        durs[item.item_id] = item.display_seconds;
        return {
          ...item.media,
          media_type: item.media.media_type,
        };
      });

      // Shuffle configurado na playlist
      const finalMfs = data.playlist?.shuffle
        ? [...mfs].sort(()=>Math.random()-.5)
        : mfs;

      setPlaylistImgDurs(durs);
      setMediaFiles(finalMfs);
      setCurIdx(0); setProgress(0); setDuration(0); setCurTime(0);

      // Preload media into cache for offline playback
      if (finalMfs.length > 0) {
        setCachePreloading(true);
        setCachePreloadProgress({ cached: 0, total: finalMfs.length, current: null });
        mediaCachePreloadPlaylist(finalMfs, slug, resolvedBase, (progress, currentMedia) => {
          setCachePreloadProgress({ ...progress, current: currentMedia?.original_name || null });
        }).then(results => {
          setCachePreloading(false);
          addLog(`Cache: ${results.cached}/${results.total} mídias baixadas (${results.failed} falharam)`,"ok");
          toast.info(`CACHE: ${results.cached}/${results.total} mídias prontas para offline`);
        }).catch(e => {
          setCachePreloading(false);
          addLog(`Cache preload error: ${e.message}`,"warn");
        });
      }

      if(finalMfs.length > 0){
        setPlaying(true);
        toast.ok(`PLAYLIST "${data.playlist.name}" — ${finalMfs.length} item(s) · REPRODUZINDO`);
        addLog(`Playlist "${data.playlist.name}" carregada · ${finalMfs.length} item(s)`,"ok");
      } else {
        toast.warn(`PLAYLIST "${data.playlist?.name}" sem itens ativos`);
        addLog(`Playlist vazia ou todas as mídias inativas`,"warn");
      }
    }catch(e){
      // Se falhar por signed URL expirada/inválida, tenta sem signed URL (fallback compatibilidade)
      if (e.message.includes("assinada") || e.message.includes("403")) {
        try {
          addLog("Signed URL falhou, tentando fallback...", "warn");
          const data = await api.get(resolvedBase, `/playlists/${slug}/play`);
          setPlaylist(data.playlist);
          const durs = {};
          const mfs = (data.items || []).map(item => {
            durs[item.item_id] = item.display_seconds;
            return { ...item.media, media_type: item.media.media_type };
          });
          const finalMfs = data.playlist?.shuffle ? [...mfs].sort(()=>Math.random()-.5) : mfs;
          setPlaylistImgDurs(durs);
          setMediaFiles(finalMfs);
          setCurIdx(0); setProgress(0); setDuration(0); setCurTime(0);
          if(finalMfs.length > 0){ setPlaying(true); }
          return;
        } catch {}
      }
      toast.err(`ERRO AO CARREGAR PLAYLIST: ${e.message}`);
      addLog(`Erro playlist "${slug}": ${e.message}`,"err");
    }
  }

  // ── Load playlist via signed URL (já temos a URL assinada) ───────────────────────
  async function loadPlaylistBySignedUrl(slug, signedUrl, base) {
    const resolvedBase = base || apiBaseRef.current;
    if(!slug || !signedUrl){ setPlaylist(null); if(mode==="playlist") setMediaFiles([]); return; }
    try{
      // signedUrl já inclui /api/v1/... — remover prefixo duplicado do resolvedBase
      const baseNoApi = resolvedBase.replace(/\/api\/v1\/?$/, "");
      const fullSignedUrl = `${baseNoApi}${signedUrl}`;

      // Usa a signed URL (sem auth, mas com device_id header para rate limit)
      const deviceId = cfg.deviceId || "unknown";
      const r = await fetch(fullSignedUrl, {
        headers: {
          "Content-Type": "application/json",
          "X-Device-ID": deviceId,
        },
      });

      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.detail || `Erro ${r.status}`);
      }

      const data = await r.json();
      setPlaylist(data.playlist);

      // Mapeia os itens → MediaFile (com display_seconds por item)
      const durs = {};
      const mfs = (data.items || []).map(item => {
        durs[item.item_id] = item.display_seconds;
        return {
          ...item.media,
          media_type: item.media.media_type,
        };
      });

      // Shuffle configurado na playlist
      const finalMfs = data.playlist?.shuffle
        ? [...mfs].sort(()=>Math.random()-.5)
        : mfs;

      setPlaylistImgDurs(durs);
      setMediaFiles(finalMfs);
      setCurIdx(0); setProgress(0); setDuration(0); setCurTime(0);

      // Preload media into cache for offline playback
      if (finalMfs.length > 0) {
        setCachePreloading(true);
        setCachePreloadProgress({ cached: 0, total: finalMfs.length, current: null });
        mediaCachePreloadPlaylist(finalMfs, slug, resolvedBase, (progress, currentMedia) => {
          setCachePreloadProgress({ ...progress, current: currentMedia?.original_name || null });
        }).then(results => {
          setCachePreloading(false);
          addLog(`Cache: ${results.cached}/${results.total} mídias baixadas (${results.failed} falharam)`,"ok");
          toast.info(`CACHE: ${results.cached}/${results.total} mídias prontas para offline`);
        }).catch(e => {
          setCachePreloading(false);
          addLog(`Cache preload error: ${e.message}`,"warn");
        });
      }

      if(finalMfs.length > 0){
        setPlaying(true);
        toast.ok(`PLAYLIST "${data.playlist.name}" — ${finalMfs.length} item(s) · REPRODUZINDO`);
        addLog(`Playlist "${data.playlist.name}" carregada · ${finalMfs.length} item(s)`,"ok");
      } else {
        toast.warn(`PLAYLIST "${data.playlist?.name}" sem itens ativos`);
        addLog(`Playlist vazia ou todas as mídias inativas`,"warn");
      }
    }catch(e){
      toast.err(`ERRO AO CARREGAR PLAYLIST: ${e.message}`);
      addLog(`Erro playlist "${slug}": ${e.message}`,"err");
    }
  }
  useEffect(()=>{ if(selPlaylistSlug&&mode==="playlist") loadPlaylist(selPlaylistSlug); },[selPlaylistSlug,mode]);

  // ── Load campaign ──────────────────────────────────────────
  // base é opcional: quando omitido usa apiBase via ref para evitar stale closure
  async function loadCampaign(id, base){
    const resolvedBase = base || apiBaseRef.current;
    if(!id){ setCampaign(null); setMediaFiles([]); return; }
    try{
      const c = await api.get(resolvedBase, `/campaigns/${id}`);
      setCampaign(c);
      let mfs = c.media_files || [];
      if(cfg.shuffle) mfs = [...mfs].sort(()=>Math.random()-.5);
      setMediaFiles(mfs);
      setCurIdx(0); setProgress(0); setDuration(0); setCurTime(0);

      // Inserções de hoje
      const today = nowDate();
      const ins = await api.get(resolvedBase,
        `/insertions/?campaign_id=${id}&start_date=${today}&end_date=${today}&per_page=100`
      ).catch(()=>({items:[]}));
      setTodayIns((ins.items||[]).reduce((s,i)=>s+i.insertions, 0));
      setPendingSync(0);

      // Gráfico da semana — 7 chamadas sequenciais
      const week = [];
      for(let d=6; d>=0; d--){
        const dt = new Date();
        dt.setDate(dt.getDate()-d);
        const ds = `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}`;
        const r = await api.get(resolvedBase,
          `/insertions/?campaign_id=${id}&start_date=${ds}&end_date=${ds}&per_page=100`
        ).catch(()=>({items:[]}));
        week.push({ label: dateStr(ds), v: (r.items||[]).reduce((s,i)=>s+i.insertions,0), today: d===0 });
      }
      setWeekData(week);

      const inSch = isInSchedule(c);
      if(inSch && mfs.length>0){
        setPlaying(true);
        toast.ok("ON AIR — INICIANDO EXIBIÇÃO");
        addLog(`[${c.name}] ${mfs.length} mídia(s) · ON AIR`,"ok");
      } else {
        const st = scheduleStatus(c);
        toast.info(`${c.name} — ${st.label}`);
        addLog(`[${c.name}] ${st.label}${mfs.length===0?" · SEM MÍDIAS":""}`,"info");
      }
    } catch(e) {
      toast.err(`ERRO AO CARREGAR: ${e.message}`);
      addLog(`Erro ao carregar campanha: ${e.message}`,"err");
    }
  }
  useEffect(()=>{ if(selId) loadCampaign(selId); },[selId]);

  // ── Drag & Drop para reordenação da playlist (media list) ─────
  const handleMediaDragStart = useCallback((e, item, index) => {
    setMediaDragItem({ item, index });
    e.dataTransfer.effectAllowed = "move";
  }, []);

  const handleMediaDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const handleMediaDragEnd = useCallback(async (e, targetIndex) => {
    const drag = mediaDragItem;
    setMediaDragItem(null);
    if (!drag || drag.index === targetIndex) return;

    const newMediaFiles = [...mediaFiles];
    const [removed] = newMediaFiles.splice(drag.index, 1);
    newMediaFiles.splice(targetIndex, 0, removed);

    setMediaFiles(newMediaFiles);

    // Persiste no IndexedDB (queue)
    if (selPlaylistSlug && cfg.deviceId) {
      try {
        await queueReorder(selPlaylistSlug, cfg.deviceId, newMediaFiles.map((m, i) => m.id || i));
        addLog("Playlist reordenada e salva", "ok");
      } catch (err) {
        addLog(`Erro ao salvar ordem: ${err.message}`, "err");
      }
    }
  }, [mediaDragItem, mediaFiles, selPlaylistSlug, cfg.deviceId, addLog]);

  // ── Playback navigation ────────────────────────────────────
  function goNext(reason="auto"){
    if(!mediaFiles.length)return;
    const curM=mediaFiles[curIdx];

    // ── Modo campanha ──────────────────────────────────────────
    if(reason==="insertion"&&mode==="campaign"){
      setTodayIns(n=>{ const next=n+1; addLog(`Inserção #${next} [${nowTime()}] ${curM?.original_name||""}`, "ok"); return next; });
      setPendingSync(p=>p+1);
      setShowFlash(k=>k+1);
      setWeekData(w=>w.map((d,i)=>i===w.length-1?{...d,v:d.v+1}:d));
    }

    // ── Modo playlist: envia log INDIVIDUAL por mídia ──────────
    // Dispara APENAS quando a mídia termina naturalmente (timer ou fim de vídeo)
    // NÃO dispara quando o usuário avança manualmente
    // USA OUTBOX (IndexedDB) + IDEMPOTENCY KEY + DEVICE_ID
    if(mode==="playlist" && curM && reason==="insertion"){
      setTodayIns(n=>n+1);
      setShowFlash(k=>k+1);
      setWeekData(w=>w.map((d,i)=>i===w.length-1?{...d,v:d.v+1}:d));

      // Duração real exibida
      const durSecs = curM.media_type==="video"
        ? (duration > 0 ? Math.round(duration) : null)
        : (playlistImgDurs[curM.id] || cfg.imgDur || 8);

      // Base sem /api/v1 — ex: "http://localhost:8000"
      const baseNoApi = apiBaseRef.current.replace(/\/api\/v1\/?$/, "");
      const deviceId = cfg.deviceId || "unknown";
      const viewedAt = new Date().toISOString();

      // Envia log via OUTBOX (IndexedDB) — fire-and-forget com retry automático
      // Inclui idempotency_key para evitar duplicatas no backend
      sendPlaylistLog(baseNoApi, {
        playlist_slug:  selPlaylistSlug,
        playlist_name:  playlist?.name || selPlaylistSlug,
        media_id:       curM.id       || null,
        media_name:     curM.original_name || null,
        media_type:     curM.media_type    || null,
        duration_secs:  durSecs,
        device_id:      deviceId,
        viewed_at:      viewedAt,
      }).then(r => {
        addLog(`[LOG ✓] ${curM.original_name} → id#${r.id}`, "ok");
      }).catch(e => {
        // Falha vai para outbox — retry automático em background
        addLog(`[LOG → OUTBOX] ${curM.original_name}: ${e.message}`, "warn");
        setPendingSync(p=>p+1);
      });

      // OPCIONAL: também registra em campanha vinculada se configurada
      const campId = playlistCampaignId
        ? Number(playlistCampaignId)
        : (playlist?.campaign_id || null);

      if(campId){
        api.post(apiBaseRef.current, "/insertions/", {
          campaign_id: campId,
          log_date:    nowDate(),
          insertions:  1,
          notes:       `Playlist "${playlist?.name||selPlaylistSlug}" · ${curM.original_name}`,
        }).catch(()=>{});
      }
    }

    setCurIdx(i=>{
      if(!cfg.loop&&i===mediaFiles.length-1){ setPlaying(false); return i; }
      return cfg.shuffle
        ? Math.floor(Math.random()*mediaFiles.length)
        : (i+1)%mediaFiles.length;
    });
    setProgress(0); setDuration(0); setCurTime(0);
    setTransKey(k=>k+1);
  }

  function goPrev(){
    setCurIdx(i=>Math.max(0,i-1));
    setProgress(0);setDuration(0);setCurTime(0);
    setTransKey(k=>k+1);
  }

  // ── Video handlers ─────────────────────────────────────────
  function onEnded(){ goNext("insertion"); }
  function onTimeUpdate(){
    if(!videoRef.current||!duration)return;
    const t=videoRef.current.currentTime;
    setCurTime(t); setProgress((t/duration)*100);
  }
  function onLoadedMeta(){
    if(!videoRef.current)return;
    setDuration(videoRef.current.duration);
    videoRef.current.volume=volume; videoRef.current.muted=muted;
    if(playing)videoRef.current.play().catch(()=>{});
  }
  function onSeek(t){ if(videoRef.current){videoRef.current.currentTime=t;setCurTime(t);setProgress((t/duration)*100);} }

  useEffect(()=>{ if(!videoRef.current)return; if(playing)videoRef.current.play().catch(()=>{}); else videoRef.current.pause(); },[playing]);
  useEffect(()=>{ if(videoRef.current){videoRef.current.volume=volume;videoRef.current.muted=muted;} },[volume,muted]);

  // ── Image timer — respeita display_seconds por item da playlist ──
  useEffect(()=>{
    clearTimeout(imgTimer.current);
    const cur=mediaFiles[curIdx];
    if(!cur||cur.media_type!=="image"||!playing)return;
    const itemSecs = mode==="playlist" && cur.id && playlistImgDurs[cur.id]
      ? playlistImgDurs[cur.id]
      : cfg.imgDur;
    imgTimer.current=setTimeout(()=>goNext("insertion"),itemSecs*1000);
    return()=>clearTimeout(imgTimer.current);
  },[curIdx,playing,mediaFiles,cfg.imgDur,mode,playlistImgDurs]);

  // ── Sync manual (campanha) ou sync de pendentes de playlist ──
  async function doSync(count){
    // Resolve qual campanha usar
    const campId = mode==="playlist"
      ? (playlistCampaignId ? Number(playlistCampaignId) : playlist?.campaign_id)
      : campaign?.id;

    if(!campId||count<=0){
      toast.warn("CONFIGURE UMA CAMPANHA PARA SINCRONIZAR");
      return;
    }
    setSyncStatus("syncing");
    try{
      // 1. Sync inserções na campanha
      await api.post(apiBaseRef.current,"/insertions/",{
        campaign_id: campId,
        log_date:    nowDate(),
        insertions:  count,
        notes:       mode==="playlist"
          ? `Playlist "${playlist?.name||selPlaylistSlug}" · sync manual · ${count} ins.`
          : `Player sync · ${count} ins.`,
      });

      // 2. ACK logs de playlist sincronizados (busca logs não confirmados do backend)
      if (mode === "playlist") {
        try {
          const baseNoApi = apiBaseRef.current.replace(/\/api\/v1\/?$/, "");
          const retryResp = await retryPendingLogs(baseNoApi, {
            playlist_slug: selPlaylistSlug,
            device_id: cfg.deviceId,
            limit: 100,
          });
          if (retryResp.logs && retryResp.logs.length > 0) {
            const logIds = retryResp.logs.map(l => l.id);
            await ackSyncedLogs(apiBaseRef.current, logIds);
            addLog(`ACK: ${logIds.length} log(s) de playlist confirmado(s)`, "ok");
          }
        } catch(e) {
          addLog(`ACK falhou: ${e.message}`, "warn");
        }
      }

      setPendingSync(0); setSyncStatus("synced");
      toast.ok(`${count} INSERÇÃO(ÕES) SINCRONIZADA(S) → CAMP#${campId}`);
      addLog(`Backend sync: ${count} ins. → camp#${campId} ✓`,"ok");
      setTimeout(()=>setSyncStatus("idle"),3000);
    }catch(e){
      setSyncStatus("idle");
      toast.err(`FALHA AO SINCRONIZAR: ${e.message}`);
      addLog(`Falha sync: ${e.message}`,"err");
    }
  }

  // ── Fullscreen ─────────────────────────────────────────────
  // Custom fullscreen: uses configured width/height from Admin Panel instead of browser native fullscreen
  function toggleFS(){
    setIsFS(prev => {
      const next = !prev;
      addLog(next ? "Tela cheia ON (resolução do player)" : "Tela cheia OFF", "info");
      return next;
    });
  }

  // ── Download ───────────────────────────────────────────────
  function downloadMedia(m,e){
    e?.stopPropagation();
    const a=document.createElement("a");
    a.href=`${apiBase}/media/${m.id}/download`;a.download=m.original_name;a.click();
    toast.info(`BAIXANDO: ${m.original_name}`);
    addLog(`Download: ${m.original_name}`,"info");
  }

  // ── Derived ────────────────────────────────────────────────
  const schSt=scheduleStatus(campaign);
  const inSch=schSt.status==="live";
  const curMedia=mediaFiles[curIdx]||null;
  const resConf=RESOLUTIONS.find(r=>r.key===cfg.resolution)||RESOLUTIONS[5];
  // Em modo playlist exibe sempre; em modo campanha só dentro da janela ou se forçado
  const showMedia=(mode==="playlist"||(inSch||playing))&&curMedia;
  const overlayPosClass={"TL":"overlay-tl","TR":"overlay-tr","C":"overlay-c","BL":"overlay-bl","BR":"overlay-br"}[cfg.overlayPos]||"overlay-br";

  const mediaUrl=useMemo(()=>{
    if(!curMedia)return null;
    const sub=curMedia.media_type==="video"?"videos":"images";
    return`${apiBaseRef.current.replace("/api/v1","")}/uploads/${sub}/${curMedia.stored_name}`;
  },[curMedia,apiBase]); // apiBase no dep array para reagir quando mudar

  // Hook para URL com cache do media principal
  const { url: mainMediaUrl, isCached: mainMediaCached } = useMediaUrl(curMedia, apiBaseRef.current, isOnline);

  // Stage style: in fullscreen mode, use player's configured width/height from Admin Panel
  // In normal mode, use the selected resolution preset
  const stageStyle = useMemo(() => {
    if (isFS) {
      // Fullscreen: use player's configured dimensions (from Admin Panel)
      return { width: cfg.width, height: cfg.height, maxWidth: "100%", maxHeight: "100%" };
    }
    // Normal mode: use resolution preset
    if (resConf.key === "fill") return {};
    return { width: resConf.w, height: resConf.h, maxWidth: "100%", maxHeight: "100%" };
  }, [isFS, cfg.width, cfg.height, resConf]);

  const countdownSecs=useMemo(()=>{
    if(!campaign)return 0;
    if(schSt.status==="before")return secsUntil(campaign.start_time||"00:00");
    if(schSt.status==="after"||schSt.status==="pending")return secsUntil(campaign.start_time||"00:00");
    return 0;
  },[schSt.status,campaign]);

  // ══════════════════════════════════════════════════════════
  // RENDER
  // ══════════════════════════════════════════════════════════

  // ── Sem sessão → tela de login ─────────────────────────────
  if(!session){
    return(
      <>
        <style>{CSS}</style>
        <style>{`@keyframes img-cnt{from{width:100%}to{width:0}}`}</style>
        <div className="toasts">
          {toasts.map(t=><div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
        </div>
        <LoginScreen
          apiInput={apiInput}
          setApiInput={setApiInput}
          onLogin={handleLogin}
        />
      </>
    );
  }

  return(
    <>
      <style>{CSS}</style>
      <style>{`@keyframes img-cnt{from{width:100%}to{width:0}}`}</style>

      {/* Toasts */}
      <div className="toasts">
        {toasts.map(t=><div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
      </div>

      <div className={`app${kiosk?" kiosk":""}`} ref={playerRef}>

        {/* ══════ SIDEBAR ══════ */}
        <aside className={`sidebar${sbOpen?"":" collapsed"}`}>
          <div className="sb-inner">

            {/* Brand + clock */}
            <div className="brand">
              <div className="brand-mark">▶</div>
              <div>
                <div className="brand-name">MEDIACAST</div>
                <div className="brand-ver">SIGNAGE PLAYER v3.0</div>
              </div>
              <div className="brand-clock">
                <div className="brand-time">{clock.substring(0,5)}</div>
                <div className="brand-date">{nowDate()}</div>
              </div>
            </div>

            {/* Sidebar sub-tabs */}
            <div className="sb-tabs">
              {[["campaign","📡"],["stats","📊"],["cache","💾"]].map(([k,l])=>(
                <button key={k} className={`sb-tab-btn${sbTab===k?" active":""}`} onClick={()=>setSbTab(k)} title={k.toUpperCase()}>{l}</button>
              ))}
              {mode==="playlist"&&selPlaylistSlug&&(
                <button key="playlistqueue" className={`sb-tab-btn${sbTab==="playlistqueue"?" active":""}`} onClick={()=>setSbTab("playlistqueue")} title="PLAYLIST QUEUE">📑</button>
              )}
            </div>

            {/* ── CAMPAIGN TAB ── */}
            {sbTab==="campaign"&&(
              <div className="sb-scroll">
                {/* API */}
                <div className="sec">
                  <div className="sec-lbl">API ENDPOINT</div>
                  <div className="connect-row">
                    <input className="inp" value={apiInput} onChange={e=>setApiInput(e.target.value)}
                      placeholder="http://localhost:8000/api/v1"
                      onKeyDown={e=>e.key==="Enter"&&handleConnect()}/>
                    <button className="btn btn-neon btn-sm" onClick={handleConnect} disabled={connecting}>
                      {connecting?"...":"LINK"}
                    </button>
                  </div>
                  <div className="api-status">
                    <div className={`dot${connected===true?" on":connected===false?" off":""}`}/>
                    {connected===null?"NÃO TESTADO":connected?`ONLINE · ${campaigns.length} camp. · ${playlists.length} pl.`:"OFFLINE"}
                  </div>
                </div>

                {/* ── PLAYER ID (Admin Panel) ── */}
                <div className="sec">
                  <div className="sec-lbl">PLAYER ID (Admin Panel)</div>
                  <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:8}}>
                    <input className="inp" style={{flex:1,fontFamily:"'Share Tech Mono',monospace",fontSize:11}}
                      value={cfg.deviceId}
                      onChange={e=>{ const v=e.target.value.trim(); setCfg(c=>({...c, deviceId:v})); }}
                      placeholder="player-xxxxxxxx"
                      title="ID único do player — gerado no Admin Panel (Players → Editar → Device ID)"/>
                    <button className="btn btn-neon btn-sm"
                      onClick={async () => {
                        if (!cfg.deviceId) return;
                        addLog(`Buscando configuração do player: ${cfg.deviceId}`, "info");
                        try {
                          const baseNoApi = apiBaseRef.current.replace(/\/api\/v1\/?$/, "");
                          const r = await fetch(`${baseNoApi}/api/v1/players/by-device/${cfg.deviceId}/config`);
                          if (!r.ok) throw new Error(`Erro ${r.status}`);
                          const data = await r.json();
                          // Atualiza config do player
                          if (data.player) {
                            setCfg(c => ({ ...c,
                              resolution: data.player.resolution || c.resolution,
                              width: data.player.width || c.width,
                              height: data.player.height || c.height,
                              fitMode: data.player.fit_mode || c.fitMode,
                              transition: data.player.transition || c.transition,
                              imgDur: data.player.img_dur || c.imgDur,
                              tickerOn: data.player.ticker_on ?? c.tickerOn,
                              tickerText: data.player.ticker_text || c.tickerText,
                              tickerSpeed: data.player.ticker_speed || c.tickerSpeed,
                              overlayOn: data.player.overlay_on ?? c.overlayOn,
                              overlayText: data.player.overlay_text || c.overlayText,
                              overlayPos: data.player.overlay_pos || c.overlayPos,
                              overlaySize: data.player.overlay_size || c.overlaySize,
                              scanlines: data.player.scanlines ?? c.scanlines,
                              vignette: data.player.vignette ?? c.vignette,
                              pip: data.player.pip ?? c.pip,
                              hudAlways: data.player.hud_always ?? c.hudAlways,
                              splitLayout: data.player.split_layout || c.splitLayout,
                              gridLayout: data.player.grid_layout || c.gridLayout,
                              flexLayout: data.player.flex_layout || c.flexLayout,
                              customLayout: data.player.custom_layout || c.customLayout,
                              kioskTimer: data.player.kiosk_timer ?? c.kioskTimer,
                              ntpSync: data.player.ntp_sync ?? c.ntpSync,
                            }));
                            addLog(`Config do player "${data.player.name}" aplicada`, "ok");
                            toast.ok(`CONFIG DO PLAYER CARREGADA: ${data.player.name}`);
                          }
                          // Carrega playlist vinculada
                          if (data.playlist && data.playlist.signed_url) {
                            setSelPlaylistSlug(data.playlist.slug);
                            // Carrega via signed URL
                            await loadPlaylistBySignedUrl(data.playlist.slug, data.playlist.signed_url);
                          }
                        } catch (e) {
                          addLog(`Erro ao buscar player: ${e.message}`, "err");
                          toast.err(`FALHA: ${e.message}`);
                        }
                      }}
                      disabled={!cfg.deviceId || !connected}
                      title="Buscar config e playlist do player no backend">
                      🔍 BUSCAR
                    </button>
                  </div>
                  <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:8,color:"var(--muted2)",letterSpacing:.5}}>
                    Informe o Device ID gerado no Admin Panel (Players → Editar). O player buscará sua configuração e playlist vinculada.
                  </div>
                </div>

                {/* ── MODO DE EXIBIÇÃO ── */}
                <div className="sec">
                  <div className="sec-lbl">MODO DE EXIBIÇÃO</div>
                  <div className="mode-switch">
                    <button className={`mode-btn active-pl`}
                      onClick={()=>{ setMode("playlist"); setCampaign(null);
                        if(selPlaylistSlug) loadPlaylist(selPlaylistSlug); else setMediaFiles([]); }}>
                      <span className="mode-icon">🎵</span>PLAYLIST
                    </button>
                  </div>

                  {/* ── SELETOR DE PLAYLIST (Manual) ── */}
                    <div>
                      <div style={{display:"flex",gap:6,alignItems:"center"}}>
                        <select className="inp pl-sel" value={selPlaylistSlug}
                          onChange={e=>setSelPlaylistSlug(e.target.value)} disabled={!connected}
                          style={{flex:1}}>
                          <option value="">— Selecionar playlist —</option>
                          {playlists.map(p=>(
                            <option key={p.id} value={p.slug} style={{background: p.campaign_id ? "transparent" : "var(--bg4)"}}>
                              {p.name}{!p.campaign_id && " · sem campanha"}
                            </option>
                          ))}
                        </select>
                        <button className="reload-btn"
                          onClick={()=>selPlaylistSlug&&loadPlaylist(selPlaylistSlug)}
                          title="Recarregar playlist">↻</button>
                      </div>
                      {playlists.length===0&&connected&&(
                        <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:9,color:"var(--muted2)",marginTop:6}}>
                          Nenhuma playlist ativa encontrada
                        </div>
                      )}

                      {/* ── Campanha para registrar inserções ── */}
                      <div style={{marginTop:8}}>
                        <div className="sec-lbl" style={{marginBottom:4,display:"flex",alignItems:"center",gap:6}}>
                          REGISTRAR INSERÇÕES EM
                          {!playlist?.campaign_id && !playlistCampaignId && (
                            <span style={{fontSize:8,color:"var(--amber)",background:"var(--amber)",padding:"1px 5px",borderRadius:"3px"}}>
                              ⚠ SEM CAMPANHA
                            </span>
                          )}
                        </div>
                        <select className="inp" value={playlistCampaignId}
                          onChange={e=>setPlaylistCampaignId(e.target.value)}
                          style={{width:"100%",borderColor:playlistCampaignId?"var(--neon)":(playlist?.campaign_id?"var(--b2)":"var(--amber)")}}>
                          <option value="">— Selecione uma campanha —</option>
                          {campaigns.map(c=>(
                            <option key={c.id} value={String(c.id)}>[#{c.id}] {c.name}</option>
                          ))}
                        </select>
                        <div style={{fontFamily:"'Share Tech Mono',monospace",fontSize:8,marginTop:4,letterSpacing:.5}}>
                          {playlistCampaignId ? (
                            <span style={{color:"var(--neon)"}}>✓ 1 inserção/mídia → camp#{playlistCampaignId}</span>
                          ) : playlist?.campaign_id ? (
                            <span style={{color:"var(--neon2)"}}>✓ Usando campanha da playlist: camp#{playlist.campaign_id}</span>
                          ) : (
                            <span style={{color:"var(--amber)"}}>⚠ Selecione uma campanha acima para registrar inserções</span>
                          )}
                        </div>
                      </div>
                    </div>
                </div>

                {/* ── INFO: CAMPANHA ATIVA ── */}
                {mode==="campaign"&&campaign&&(
                  <div className="sec">
                    <div className="sec-lbl">AGENDAMENTO</div>
                    <div className="sch-block">
                      <div className="sch-row"><span className="sch-k">STATUS</span><span className={`sch-v ${schSt.cls}`}>{schSt.label}</span></div>
                      <div className="sch-row"><span className="sch-k">PERÍODO</span><span className="sch-v" style={{fontSize:9}}>{campaign.start_date} → {campaign.end_date}</span></div>
                      <div className="sch-row"><span className="sch-k">JANELA</span><span className="sch-v">{(campaign.start_time||"").substring(0,5)} — {(campaign.end_time||"").substring(0,5)}</span></div>
                      <div className="sch-row"><span className="sch-k">INS./DIA</span><span className="sch-v" style={{color:"var(--neon)"}}>{campaign.daily_insertions}×</span></div>
                      <div className="sch-row"><span className="sch-k">MÍDIAS</span><span className="sch-v">{mediaFiles.length} arq.</span></div>
                    </div>
                    {countdownSecs>0&&<CountdownRing key={schSt.status} totalSec={Math.min(countdownSecs,86400)} label={schSt.status==="before"?"ATÉ INÍCIO":"PRÓX. JANELA"}/>}
                  </div>
                )}

                {/* ── INFO: PLAYLIST ATIVA ── */}
                {mode==="playlist"&&playlist&&(
                  <div className="sec">
                    <div className="sec-lbl">PLAYLIST ATIVA</div>
                    <div className="pl-info">
                      <div className="pl-info-head">
                        <span className="pl-badge">PLAYLIST</span>
                        <span className="pl-name">{playlist.name}</span>
                      </div>
                      <div className="pl-slug-row">
                        slug: <span className="pl-slug-val">{playlist.slug}</span>
                      </div>
                      <div className="sch-block" style={{border:"none"}}>
                        <div className="sch-row"><span className="sch-k">ITENS</span><span className="sch-v" style={{color:"var(--neon3)"}}>{playlist.item_count}×</span></div>
                        <div className="sch-row"><span className="sch-k">LOOP</span><span className="sch-v">{playlist.loop?"✓ SIM":"NÃO"}</span></div>
                        <div className="sch-row"><span className="sch-k">ALEATÓRIO</span><span className="sch-v">{playlist.shuffle?"✓ SIM":"NÃO"}</span></div>
                        <div className="sch-row">
                          <span className="sch-k">LOG AUTO</span>
                          <span className="sch-v" style={{color:"var(--green)",fontSize:9}}>✓ /playlist-logs/</span>
                        </div>
                        {playlistCampaignId&&(
                          <div className="sch-row">
                            <span className="sch-k">+ CAMPANHA</span>
                            <span className="sch-v" style={{color:"var(--neon)",fontSize:9}}>camp#{playlistCampaignId}</span>
                          </div>
                        )}
                        <div className="sch-row">
                          <span className="sch-k">DEVICE ID</span>
                          <span className="sch-v" style={{fontSize:8,color:"var(--muted2)"}}>{cfg.deviceId}</span>
                        </div>
                        {playlist.description&&(
                          <div className="sch-row"><span className="sch-k">DESC.</span><span className="sch-v" style={{fontSize:9,color:"var(--muted2)"}}>{playlist.description}</span></div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Playlist controls */}
                <div className="pl-header">
                  <span className="pl-lbl">
                    {mode==="playlist"?"🎵":"📂"} PLAYLIST ({mediaFiles.length})
                  </span>
                  <div className="pl-actions">
                    <button className={`pl-act${cfg.loop?" on":""}`} onClick={()=>setCfg(c=>({...c,loop:!c.loop}))}>⟲ LOOP</button>
                    <button className={`pl-act${cfg.shuffle?" on":""}`}
                      onClick={()=>setCfg(c=>{setMediaFiles(mfs=>[...mfs].sort(()=>Math.random()-.5));return{...c,shuffle:!c.shuffle}})}>⇄ ALEAT</button>
                  </div>
                </div>
                <div className="media-list" style={{maxHeight:200}}>
                  {mediaFiles.length===0?(
                    <div className="empty"><div className="empty-ico">📁</div><div className="empty-txt">SEM MÍDIAS</div></div>
                  ):mediaFiles.map((m,i)=>(
                    <div
                      key={m.id||i}
                      className={`mi${i===curIdx?" cur":""}${mediaDragItem?.index===i?" dragging":""}`}
                      draggable
                      onDragStart={(e)=>handleMediaDragStart(e,m,i)}
                      onDragOver={handleMediaDragOver}
                      onDragEnd={(e)=>handleMediaDragEnd(e,i)}
                      onDragLeave={()=>{}}
                      onClick={()=>{setCurIdx(i);setProgress(0);setDuration(0);setCurTime(0);setTransKey(k=>k+1);}}
                      style={{opacity: mediaDragItem?.index===i ? 0.5 : 1}}
                    >
                      {i===curIdx&&<div className="mi-bar"/>}
                      <span className="mi-ord" style={{cursor:"grab"}}>{i+1}</span>
                      <div className="mi-thumb">{m.media_type==="video"?"🎬":"🖼"}</div>
                      <div className="mi-info">
                        <div className="mi-name">{m.original_name}</div>
                        <div className="mi-meta">
                          {m.media_type==="video"?"VID":"IMG"}{m.resolution?` · ${m.resolution}`:""}{m.file_size_bytes?` · ${fmtSize(m.file_size_bytes)}`:""}{m.duration_seconds?` · ${fmtSec(m.duration_seconds)}`:""}
                        </div>
                        {i===curIdx&&playing&&<div className="mi-live">● ON AIR</div>}
                      </div>
                      {/* duração por item (playlist mode) */}
                      {mode==="playlist"&&playlistImgDurs[m.id]&&m.media_type==="image"&&(
                        <div className="mi-dur">{playlistImgDurs[m.id]}s</div>
                      )}
                      <button className="mi-dl" onClick={e=>downloadMedia(m,e)}>⬇</button>
                      {i===curIdx&&m.media_type==="video"&&duration>0&&<div className="mi-prog" style={{width:`${progress}%`}}/>}
                      {i===curIdx&&m.media_type==="image"&&playing&&(()=>{
                        const dur=mode==="playlist"&&playlistImgDurs[m.id]?playlistImgDurs[m.id]:cfg.imgDur;
                        return <div className="mi-prog img-prog" style={{animation:`img-cnt ${dur}s linear forwards`}}/>;
                      })()}
                    </div>
                  ))}
                </div>

                {/* Quick insertion display — só no modo campanha */}
                {mode==="campaign"&&(
                <div className="sec">
                  <div className="ins-card">
                    <div className="ins-num">{todayIns}</div>
                    <div className="ins-rt">
                      <div className="ins-lbl">INSERÇÕES HOJE</div>
                      <div className="ins-date">{nowDate()}</div>
                      {pendingSync>0&&<div className="ins-pend">+{pendingSync} PENDENTE</div>}
                    </div>
                  </div>
                  <button className={`sync-btn${syncStatus==="syncing"?" syncing":syncStatus==="synced"?" synced":""}`}
                    onClick={()=>doSync(pendingSync>0?pendingSync:todayIns)} disabled={syncStatus==="syncing"}>
                    {syncStatus==="syncing"?"⏳ SINCRONIZANDO...":syncStatus==="synced"?"✓ SINCRONIZADO":`☁ SYNC${pendingSync>0?` (+${pendingSync})`:""}`}
                  </button>
                </div>
                )}
              </div>
            )}

            {sbTab==="stats"&&<PanelStats todayIns={todayIns} weekData={weekData} campaign={campaign} pendingSync={pendingSync} syncStatus={syncStatus} doSync={doSync}/>}
            {sbTab==="cache"&&<PanelCache
              cacheStats={cacheStats}
              cachePreloading={cachePreloading}
              cachePreloadProgress={cachePreloadProgress}
              isOnline={isOnline}
              mediaFiles={mediaFiles}
              selPlaylistSlug={selPlaylistSlug}
              apiBase={apiBaseRef.current}
              addLog={addLog}
              toast={toast}
            />}
            {sbTab==="playlistqueue"&&<PanelPlaylistQueue
              playlist={playlist}
              playlistItems={mediaFiles}
              selPlaylistSlug={selPlaylistSlug}
              cfg={cfg}
              setCfg={setCfg}
              deviceId={cfg.deviceId}
              apiBase={apiBaseRef.current}
              addLog={addLog}
            />}

          </div>

          {/* User bar — mostra usuário logado, tela cheia e botão de logout */}
          {session&&(
            <div className="user-bar">
              <div className="user-avatar">
                {session.user?.name?.[0]?.toUpperCase()||"U"}
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div className="user-name-lbl">{session.user?.name||"Usuário"}</div>
                <div className="user-role-lbl">{session.user?.role||""}</div>
              </div>
              <button className="logout-btn" onClick={toggleFS} title="Tela Cheia [F]" style={{fontSize:14}}>
                {isFS?"⊡":"▩"}
              </button>
              <button className="logout-btn" onClick={handleLogout} title="Sair">
                ⏻
              </button>
            </div>
          )}

          <div className="sb-tab" onClick={()=>setSbOpen(o=>!o)}>{sbOpen?"◀":"▶"}</div>
        </aside>

        {/* ══════ PLAYER AREA ══════ */}
        <div className="player-area">

          {/* Desktop notify banner */}
          {notifyBanner&&(
            <div className="notify-bar">
              <span>🔔</span>
              <strong>{notifyBanner.title}</strong>
              <span style={{color:"var(--muted3)"}}>{notifyBanner.body}</span>
              <button className="nb-close" onClick={()=>setNotifyBanner(null)}>×</button>
            </div>
          )}

          {/* Auto-reconnect badge */}
          {reconnecting&&(
            <div className="reconnect-badge">
              <span style={{animation:"pulse .6s ease infinite",display:"inline-block"}}>⏳</span>
              RECONECTANDO... ({reconnectAttempt}ª tentativa)
            </div>
          )}

          {/* Stage */}
          <div className={`stage${hudVis?" show-cur":""}`}
            onMouseMove={showHud} onClick={()=>!cfg.customLayout && cfg.splitLayout==="off" && cfg.gridLayout==="off" && cfg.flexLayout==="off" && setPlaying(p=>!p)}>

          {(() => {
            // ── CUSTOM LAYOUT (highest priority) ──
            if (cfg.customLayout && showMedia) {
              const cl = cfg.customLayout;
              const zones = cl.zones || [];
              const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                ? playlistImgDurs[curMedia.id] : cfg.imgDur;
              const zoneMedias = zones.map((zone, i) =>
                mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
              );
              return (
                <div className="custom-stage" onClick={()=>setPlaying(p=>!p)}>
                  {zones.map((zone, i) => (
                    <CustomCell key={zone.id} media={zoneMedias[i]} apiBase={apiBaseRef.current}
                      label={zone.label || String.fromCharCode(65+i)}
                      fitMode={cfg.fitMode}
                      showTimer={kiosk&&cfg.kioskTimer&&zoneMedias[i]?.media_type==="image"}
                      itemSecs={durSecs}
                      isOnline={isOnline}
                      zoneStyle={{
                        left: `${zone.x}%`,
                        top: `${zone.y}%`,
                        width: `${zone.w}%`,
                        height: `${zone.h}%`,
                      }}
                      zoneFitMode={zone.fitMode}
                    />
                  ))}
                </div>
              );
            }
            // ── FLEX LAYOUT ──
            if (cfg.flexLayout !== "off" && showMedia) {
              const fl = FLEX_LAYOUTS.find(f=>f.key===cfg.flexLayout)||FLEX_LAYOUTS[0];
              const zones = fl.zones;
              const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                ? playlistImgDurs[curMedia.id] : cfg.imgDur;
              const zoneMedias = zones.map((zone, i) =>
                mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
              );
              return (
                <div className={`flex-stage ${fl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                  {zones.map((zone, i) => (
                    <FlexCell key={zone.id} media={zoneMedias[i]} apiBase={apiBaseRef.current}
                      label={zone.label}
                      fitMode={cfg.fitMode}
                      showTimer={kiosk&&cfg.kioskTimer&&zoneMedias[i]?.media_type==="image"}
                      itemSecs={durSecs}
                      isOnline={isOnline}
                      zoneStyle={{gridArea: zone.id}}
                    />
                  ))}
                </div>
              );
            }
            // ── GRID MODE ──
            if (cfg.gridLayout !== "off" && showMedia) {
              const gl    = GRID_LAYOUTS.find(g=>g.key===cfg.gridLayout)||GRID_LAYOUTS[0];
              const slots = gl.slots;
              const slotMedias = Array.from({length:slots},(_,i)=>
                mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
              );
              const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                ? playlistImgDurs[curMedia.id] : cfg.imgDur;
              return (
                <div className={`grid-stage ${gl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                  {slotMedias.map((m,i)=>(
                    <GridCell key={i} media={m} apiBase={apiBaseRef.current}
                      label={String.fromCharCode(65+i)}
                      fitMode={cfg.fitMode}
                      showTimer={kiosk&&cfg.kioskTimer&&m?.media_type==="image"}
                      itemSecs={durSecs}
                      isOnline={isOnline}
                    />
                  ))}
                </div>
              );
            }
            // ── SPLIT MODE ──
            if (cfg.splitLayout !== "off" && showMedia) {
              const sl = SPLIT_LAYOUTS.find(s=>s.key===cfg.splitLayout)||SPLIT_LAYOUTS[0];
              const nextIdx = (curIdx+1)%mediaFiles.length;
              const splitMedias = [curMedia, mediaFiles[nextIdx]];
              return (
                <div className={`split-stage ${sl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                  {splitMedias.map((m,i)=>(
                    <SplitCell key={i} media={m} apiBase={apiBaseRef.current}
                      label={String.fromCharCode(65+i)}
                      fitMode={cfg.fitMode}
                      isOnline={isOnline}
                    />
                  ))}
                </div>
              );
            }
            // ── SINGLE MEDIA ──
            if (showMedia) {
              const isHTML = curMedia.media_type==="html" || curMedia.original_name?.endsWith(".html");
              const srcUrl = mainMediaUrl || mediaUrl;
              return (
                <div key={`${curMedia.id}-${transKey}`}
                  className={`stage-media fit-${cfg.fitMode} tr-${cfg.transition}${resConf.key==="fill"?" fill":""}`}
                  style={resConf.key!=="fill"?stageStyle:undefined}>
                  {isHTML ? (
                    <>
                      <iframe
                        src={`${apiBaseRef.current.replace("/api/v1","")}/uploads/html/${curMedia.stored_name}`}
                        title={curMedia.original_name}
                        sandbox="allow-scripts allow-same-origin"
                        style={{width:"100%",height:"100%",border:"none",background:"#000"}}/>
                      <div className="html-badge">HTML</div>
                    </>
                  ) : curMedia.media_type==="video" ? (
                    <video ref={videoRef} src={srcUrl} autoPlay={playing} muted={muted} playsInline crossOrigin="anonymous"
                      onEnded={onEnded} onTimeUpdate={onTimeUpdate} onLoadedMetadata={onLoadedMeta}
                      onError={()=>{toast.err("ERRO AO CARREGAR VÍDEO");addLog(`Erro: ${curMedia.original_name}`,"err");goNext("insertion");}}/>
                  ) : (
                    <img src={srcUrl} alt={curMedia.original_name}
                      onError={()=>{toast.err("ERRO AO CARREGAR IMAGEM");addLog(`Erro: ${curMedia.original_name}`,"err");}}/>
                  )}
                </div>
              );
            }
            // ── STANDBY / EMPTY STATES ──
            if (!campaign && !playlist) {
              return (
                <div className="off-screen">
                  <div className="off-ico">📺</div>
                  <div className="off-title">AGUARDANDO SINAL</div>
                  <div className="off-sub">conecte a api · selecione uma campanha ou playlist</div>
                </div>
              );
            }
            if (mode==="playlist" && mediaFiles.length===0) {
              return (
                <div className="off-screen">
                  <div className="off-ico">🎵</div>
                  <div className="off-title">PLAYLIST VAZIA</div>
                  <div className="off-sub">adicione mídias à playlist no painel admin</div>
                </div>
              );
            }
            return (
              <div className="standby">
                <div className="sb-clock">{clock.substring(0,5)}</div>
                <div className="sb-lbl">{schSt.label}</div>
                {schSt.status==="before"&&<div className="sb-next">EXIBIÇÃO INICIA ÀS {(campaign.start_time||"").substring(0,5)}</div>}
              </div>
            );
          })()}

            {/* Fade to black overlay */}
            <div className={`fade-black${fadeBlack?" active":""}`}/>

            {/* Scanlines */}
            {cfg.scanlines&&<div className="scanlines"/>}
            {cfg.vignette&&<div className="vignette"/>}

            {/* ── KIOSK TIMER ── mostrado quando kiosk=true e cfg.kioskTimer=true */}
            {kiosk&&cfg.kioskTimer&&curMedia&&curMedia.media_type==="image"&&playing&&(()=>{
              const secs=mode==="playlist"&&curMedia.id&&playlistImgDurs[curMedia.id]
                ?playlistImgDurs[curMedia.id]:cfg.imgDur;
              return(
                <div className="kiosk-timer">
                  <div className="kiosk-timer-val">{secs}s</div>
                  <div className="kiosk-timer-lbl">PRÓXIMA EM</div>
                </div>
              );
            })()}

            {/* ── NTP SYNC BADGE ── */}
            {cfg.ntpSync&&connected&&ntpQuality&&(
              <div className="ntp-badge">
                <div className={`ntp-dot ${ntpQuality}`}/>
                NTP {ntpQuality==="ok"?"sync":ntpQuality==="warn"?"±"+Math.round(Math.abs(ntpOffset)/1000)+"s":"erro"}
              </div>
            )}

            {/* Overlay text */}
            {cfg.overlayOn&&cfg.overlayText&&showMedia&&(
              <div className={`overlay-txt ${overlayPosClass}`}
                style={{fontSize:cfg.overlaySize,color:"#ffffffcc"}}>
                {cfg.overlayText}
              </div>
            )}

            {/* Ticker */}
            {cfg.tickerOn&&cfg.tickerText&&showMedia&&(
              <div className="ticker-bar">
                <div className="ticker-label">INFO</div>
                <div className="ticker-scroll">
                  <span className={`ticker-text ${cfg.tickerSpeed}`}>{cfg.tickerText} ⬥ {cfg.tickerText} ⬥ {cfg.tickerText}</span>
                </div>
              </div>
            )}

            {/* HUD */}
            <div className={`hud${hudVis?"":" hidden"}`}>
              <div className="hud-top">
                <div className={`chip${mode==="playlist"||(mode==="campaign"&&inSch)?" live":schSt.status==="before"?" warn":""}`}>
                  {mode==="playlist"
                    ? (playlist?`🎵 ${playlist.name.substring(0,20)}`:"🎵 PLAYLIST")
                    : (inSch?"ON AIR":schSt.label)
                  }
                </div>
                <div className="chips">
                  {curMedia&&<div className="chip">{curIdx+1}/{mediaFiles.length}</div>}
                  {curMedia?.media_type==="video"&&duration>0&&(
                    <div className="chip">{fmtSec(curTime)} / {fmtSec(duration)}</div>
                  )}
                  <div className="chip"><span style={{fontFamily:"'Orbitron',monospace",fontSize:10,letterSpacing:1}}>{clock}</span></div>
                </div>
              </div>
              <div className="hud-bot">
                {curMedia&&(
                  <div className="chip" style={{maxWidth:260,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {curMedia.original_name}{curMedia.resolution?` · ${curMedia.resolution}`:""}
                  </div>
                )}
                {showFlash>0&&<div key={showFlash} className="ins-flash">⬆ INSERÇÃO #{todayIns}</div>}
              </div>
              {/* Video scrubber */}
              {curMedia?.media_type==="video"&&duration>0&&<Scrubber progress={progress} duration={duration} onSeek={onSeek}/>}
              {/* Image countdown bar */}
              {curMedia?.media_type==="image"&&playing&&(
                <div style={{position:"absolute",bottom:0,left:0,right:0,height:3,background:"var(--b1)"}}>
                  <div style={{height:"100%",background:"var(--amber)",boxShadow:"0 0 5px var(--amber)",
                    animation:`img-cnt ${cfg.imgDur}s linear forwards`}}/>
                </div>
              )}
            </div>

            {/* PiP */}
            {cfg.pip&&curMedia&&showMedia&&(()=>{
              const nextIdx=(curIdx+1)%mediaFiles.length;
              const nextMedia=mediaFiles[nextIdx];
              if(!nextMedia||nextMedia.id===curMedia.id)return null;
              // Use cached URL if available
              const { url: pipUrl } = useMediaUrl(nextMedia, apiBaseRef.current, isOnline);
              const srcUrl = pipUrl || `${apiBase.replace("/api/v1","")}/uploads/${nextMedia.media_type==="video"?"videos":"images"}/${nextMedia.stored_name}`;
              return(
                <div className="pip">
                  <div className="pip-lbl">PRÓXIMA</div>
                  <button className="pip-close" onClick={e=>{e.stopPropagation();setCfg(c=>({...c,pip:false}))}}>×</button>
                  {nextMedia.media_type==="video"?<video src={srcUrl} muted autoPlay loop playsInline crossOrigin="anonymous"/>:<img src={srcUrl} alt="preview"/>}
                </div>
              );
            })()}
          </div>

          {/* Log panel */}
          <LogPanel entries={logs} open={logOpen}/>
        </div>

        {/* ══════ CUSTOM FULLSCREEN OVERLAY ══════ */}
        {/* Renders media at configured width/height from Admin Panel, centered on black background */}
        {isFS && (
          <div
            className="fullscreen-overlay"
            onClick={() => setIsFS(false)}
            style={{
              position: "fixed",
              top: 0, left: 0, right: 0, bottom: 0,
              width: "100vw", height: "100vh",
              background: "#000",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              cursor: "pointer"
            }}
          >
            <div
              className={`stage${hudVis?" show-cur":""}`}
              style={{
                width: cfg.width,
                height: cfg.height,
                maxWidth: "100%",
                maxHeight: "100%",
                background: "#000"
              }}
              onMouseMove={showHud}
              onClick={(e) => {
                e.stopPropagation();
                if(!cfg.customLayout && cfg.splitLayout==="off" && cfg.gridLayout==="off" && cfg.flexLayout==="off") setPlaying(p=>!p);
              }}
            >
              {(() => {
                // Reuse the same rendering logic for media
                if (!showMedia) return null;

                // ── CUSTOM LAYOUT (highest priority) ──
                if (cfg.customLayout) {
                  const cl = cfg.customLayout;
                  const zones = cl.zones || [];
                  const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                    ? playlistImgDurs[curMedia.id] : cfg.imgDur;
                  const zoneMedias = zones.map((zone, i) =>
                    mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
                  );
                  return (
                    <div className="custom-stage" onClick={()=>setPlaying(p=>!p)}>
                      {zones.map((zone, i) => (
                        <CustomCell key={zone.id} media={zoneMedias[i]} apiBase={apiBaseRef.current}
                          label={zone.label || String.fromCharCode(65+i)}
                          fitMode={cfg.fitMode}
                          showTimer={kiosk&&cfg.kioskTimer&&zoneMedias[i]?.media_type==="image"}
                          itemSecs={durSecs}
                          isOnline={isOnline}
                          zoneStyle={{
                            left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.w}%`, height: `${zone.h}%`
                          }}
                          zoneFitMode={zone.fitMode}
                        />
                      ))}
                    </div>
                  );
                }
                // ── FLEX LAYOUT ──
                if (cfg.flexLayout !== "off") {
                  const fl = FLEX_LAYOUTS.find(f=>f.key===cfg.flexLayout)||FLEX_LAYOUTS[0];
                  const zones = fl.zones;
                  const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                    ? playlistImgDurs[curMedia.id] : cfg.imgDur;
                  const zoneMedias = zones.map((zone, i) =>
                    mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
                  );
                  return (
                    <div className={`flex-stage ${fl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                      {zones.map((zone, i) => (
                        <FlexCell key={zone.id} media={zoneMedias[i]} apiBase={apiBaseRef.current}
                          label={zone.label}
                          fitMode={cfg.fitMode}
                          showTimer={kiosk&&cfg.kioskTimer&&zoneMedias[i]?.media_type==="image"}
                          itemSecs={durSecs}
                          isOnline={isOnline}
                          zoneStyle={{gridArea: zone.id}}
                        />
                      ))}
                    </div>
                  );
                }
                // ── GRID MODE ──
                if (cfg.gridLayout !== "off") {
                  const gl    = GRID_LAYOUTS.find(g=>g.key===cfg.gridLayout)||GRID_LAYOUTS[0];
                  const slots = gl.slots;
                  const slotMedias = Array.from({length:slots},(_,i)=>
                    mediaFiles[(curIdx+i)%Math.max(mediaFiles.length,1)]||null
                  );
                  const durSecs = mode==="playlist"&&curMedia?.id&&playlistImgDurs[curMedia.id]
                    ? playlistImgDurs[curMedia.id] : cfg.imgDur;
                  return (
                    <div className={`grid-stage ${gl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                      {slotMedias.map((m,i)=>(
                        <GridCell key={i} media={m} apiBase={apiBaseRef.current}
                          label={String.fromCharCode(65+i)}
                          fitMode={cfg.fitMode}
                          showTimer={kiosk&&cfg.kioskTimer&&m?.media_type==="image"}
                          itemSecs={durSecs}
                          isOnline={isOnline}
                        />
                      ))}
                    </div>
                  );
                }
                // ── SPLIT MODE ──
                if (cfg.splitLayout !== "off") {
                  const sl = SPLIT_LAYOUTS.find(s=>s.key===cfg.splitLayout)||SPLIT_LAYOUTS[0];
                  const nextIdx = (curIdx+1)%mediaFiles.length;
                  const splitMedias = [curMedia, mediaFiles[nextIdx]];
                  return (
                    <div className={`split-stage ${sl.cls}`} onClick={()=>setPlaying(p=>!p)}>
                      {splitMedias.map((m,i)=>(
                        <SplitCell key={i} media={m} apiBase={apiBaseRef.current}
                          label={String.fromCharCode(65+i)}
                          fitMode={cfg.fitMode}
                          isOnline={isOnline}
                        />
                      ))}
                    </div>
                  );
                }
                // ── SINGLE MEDIA ──
                const isHTML = curMedia.media_type==="html" || curMedia.original_name?.endsWith(".html");
                const srcUrl = mainMediaUrl || mediaUrl;
                return (
                  <div key={`${curMedia.id}-${transKey}`}
                    className={`stage-media fit-${cfg.fitMode} tr-${cfg.transition}`}
                    style={stageStyle}>
                    {isHTML ? (
                      <>
                        <iframe
                          src={`${apiBaseRef.current.replace("/api/v1","")}/uploads/html/${curMedia.stored_name}`}
                          title={curMedia.original_name}
                          sandbox="allow-scripts allow-same-origin"
                          style={{width:"100%",height:"100%",border:"none",background:"#000"}}/>
                        <div className="html-badge">HTML</div>
                      </>
                    ) : curMedia.media_type==="video" ? (
                      <video ref={videoRef} src={srcUrl} autoPlay={playing} muted={muted} playsInline crossOrigin="anonymous"
                        onEnded={onEnded} onTimeUpdate={onTimeUpdate} onLoadedMetadata={onLoadedMeta}
                        onError={()=>{toast.err("ERRO AO CARREGAR VÍDEO");addLog(`Erro: ${curMedia.original_name}`,"err");goNext("insertion");}}/>
                    ) : (
                      <img src={srcUrl} alt={curMedia.original_name}
                        onError={()=>{toast.err("ERRO AO CARREGAR IMAGEM");addLog(`Erro: ${curMedia.original_name}`,"err");}}/>
                    )}
                  </div>
                );
              })()}
            </div>
            {/* Exit hint */}
            <div style={{
              position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)",
              color: "#666", fontSize: 12, fontFamily: "'Share Tech Mono',monospace",
              pointerEvents: "none", opacity: 0.7
            }}>
              Pressione F ou clique para sair da tela cheia
            </div>
          </div>
        )}

      </div>

      {/* ══ MODALS ══ */}
      {showHotkeys&&<HotkeysModal onClose={()=>setShowHotkeys(false)}/>}
      {showReport&&<ReportModal campaign={campaign} weekData={weekData} todayIns={todayIns} logs={logs} onClose={()=>setShowReport(false)}/>}
    </>
  );
}
// ──────────────────────────────────────────────────────────────
// PANEL CACHE — Gerenciamento de cache offline
// ──────────────────────────────────────────────────────────────
function PanelCache({ cacheStats, cachePreloading, cachePreloadProgress, isOnline, mediaFiles, selPlaylistSlug, apiBase, addLog, toast }) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshStats = async () => {
    setRefreshing(true);
    try {
      const stats = await mediaCacheGetStats();
      addLog(`Cache: ${stats.count} itens · ${stats.totalSizeMB} MB`,"info");
    } catch (e) {
      addLog(`Cache refresh error: ${e.message}`,"err");
    }
    setRefreshing(false);
  };

  const handleClearCache = async () => {
    if (!confirm("Limpar todo o cache de mídia? Isso removerá todos os arquivos offline.")) return;
    try {
      const db = await initMediaCacheDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_CACHE_STORE, "readwrite");
        const store = tx.objectStore(MEDIA_CACHE_STORE);
        const req = store.clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      addLog("Cache limpo completamente","ok");
      toast.ok("CACHE LIMPO");
      handleRefreshStats();
    } catch (e) {
      addLog(`Erro ao limpar cache: ${e.message}`,"err");
      toast.err("FALHA AO LIMPAR CACHE");
    }
  };

  const handlePreloadAll = async () => {
    if (!selPlaylistSlug || mediaFiles.length === 0) {
      toast.warn("Nenhuma playlist carregada");
      return;
    }
    setCachePreloading(true);
    setCachePreloadProgress({ cached: 0, total: mediaFiles.length, current: null });
    try {
      const results = await mediaCachePreloadPlaylist(mediaFiles, selPlaylistSlug, apiBase, (progress) => {
        setCachePreloadProgress({ ...progress, current: progress.current?.original_name || null });
      });
      addLog(`Cache preload: ${results.cached}/${results.total} mídias`,"ok");
      toast.ok(`CACHE: ${results.cached}/${results.total} mídias baixadas`);
    } catch (e) {
      addLog(`Cache preload error: ${e.message}`,"err");
      toast.err("FALHA NO PRELOAD");
    } finally {
      setCachePreloading(false);
      handleRefreshStats();
    }
  };

  const handleCleanup = async () => {
    try {
      await mediaCacheCleanup();
      addLog("Cache: limpeza manual concluída","ok");
      toast.ok("LIMPEZA CONCLUÍDA");
      handleRefreshStats();
    } catch (e) {
      addLog(`Cache cleanup error: ${e.message}`,"err");
      toast.err("FALHA NA LIMPEZA");
    }
  };

  return (
    <div className="sb-scroll">
      {/* Network Status */}
      <div className="sec">
        <div className="sec-lbl">STATUS DE REDE</div>
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0"}}>
          <div className={`dot${isOnline?" on":" off"}`} style={{width:12,height:12}}/>
          <span style={{fontSize:14,fontWeight:600,color:isOnline?"var(--green)":"var(--red)"}}>
            {isOnline ? "ONLINE" : "OFFLINE (MODO CACHE)"}
          </span>
        </div>
        <div style={{fontSize:11,color:"var(--muted3)",marginTop:4}}>
          {isOnline
            ? "Conexão ativa — mídias serão baixadas automaticamente"
            : "Sem conexão — exibindo apenas mídias em cache"}
        </div>
      </div>

      {/* Cache Stats */}
      <div className="sec">
        <div className="sec-lbl" style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          ESTATÍSTICAS DO CACHE
          <button className="btn btn-ghost btn-sm" onClick={handleRefreshStats} disabled={refreshing} title="Atualizar">
            {refreshing?"⏳":"↻"}
          </button>
        </div>
        <div className="stat-grid" style={{gridTemplateColumns:"1fr 1fr"}}>
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--neon)"}}>{cacheStats.count || 0}</div>
            <div className="stat-lbl">ITENS EM CACHE</div>
          </div>
          <div className="stat-card">
            <div className="stat-num" style={{color:"var(--amber)"}}>{cacheStats.totalSizeMB || "0"} MB</div>
            <div className="stat-lbl">TAMANHO TOTAL</div>
            <div className="stat-sub">Máx: {MEDIA_CACHE_MAX_SIZE_MB} MB</div>
          </div>
        </div>
        {cacheStats.oldestAccess && (
          <div style={{fontSize:10,color:"var(--muted3)",marginTop:8,display:"flex",flexDirection:"column",gap:2}}>
            <div>Mais antigo: {new Date(cacheStats.oldestAccess).toLocaleString("pt-BR")}</div>
            <div>Mais recente: {new Date(cacheStats.newestAccess).toLocaleString("pt-BR")}</div>
            <div>TTL: {MEDIA_CACHE_TTL_DAYS} dias</div>
          </div>
        )}
      </div>

      {/* Preload Progress */}
      {cachePreloading && (
        <div className="sec">
          <div className="sec-lbl">PRELOAD EM ANDAMENTO</div>
          <div style={{marginTop:8}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}>
              <span>{cachePreloadProgress.cached} / {cachePreloadProgress.total}</span>
              <span>{Math.round((cachePreloadProgress.cached / cachePreloadProgress.total) * 100)}%</span>
            </div>
            <div style={{height:6,background:"var(--b2)",borderRadius:3,overflow:"hidden"}}>
              <div style={{
                height:"100%",
                width:`${(cachePreloadProgress.cached / cachePreloadProgress.total) * 100}%`,
                background:"var(--neon)",
                transition:"width .3s ease"
              }}/>
            </div>
            {cachePreloadProgress.current && (
              <div style={{fontSize:9,color:"var(--muted3)",marginTop:4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                {cachePreloadProgress.current}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="sec">
        <div className="sec-lbl">AÇÕES</div>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          <button className="btn btn-primary" onClick={handlePreloadAll} disabled={cachePreloading || !selPlaylistSlug || mediaFiles.length === 0}>
            {cachePreloading ? "⏳ PRELOAD..." : `⬇ BAIXAR ${mediaFiles.length} MÍDIA(S) DA PLAYLIST`}
          </button>
          <button className="btn btn-ghost" onClick={handleCleanup} disabled={cachePreloading}>
            🧹 LIMPEZA (expirados + LRU)
          </button>
          <button className="btn btn-danger" onClick={handleClearCache} disabled={cachePreloading}>
            🗑 LIMPAR TODO O CACHE
          </button>
        </div>
      </div>

      {/* Media list in playlist */}
      {selPlaylistSlug && mediaFiles.length > 0 && (
        <div className="sec">
          <div className="sec-lbl">MÍDIAS DA PLAYLIST ATUAL</div>
          <div style={{maxHeight:200,overflow:"auto",display:"flex",flexDirection:"column",gap:4}}>
            {mediaFiles.map((m,i) => (
              <div key={m.id} style={{
                display:"flex",alignItems:"center",gap:8,padding:"6px 8px",
                background:"var(--b2)",borderRadius:6,fontSize:10,
                border:"1px solid var(--b3)"
              }}>
                <span style={{width:18,textAlign:"center",fontFamily:"'Share Tech Mono',monospace",color:"var(--muted)"}}>{i+1}.</span>
                <div style={{flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  {m.original_name}
                </div>
                <span style={{
                  fontSize:9,padding:"1px 5px",borderRadius:3,
                  background: isOnline ? "var(--green)" : "var(--amber)",
                  color: isOnline ? "var(--bg)" : "var(--bg)"
                }}>
                  {isOnline ? "ONLINE" : "CACHE"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}