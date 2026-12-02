# 📺 MediaCast — Digital Signage Player v3.4

Player profissional para Digital Signage com **multi-mode**, **split-screen**, **outbox persistente**, **NTP multi-source**, **queue com drag-drop**, **cache offline de mídia**, **Device ID persistente** e **configuração de resolução customizada**.

**Novidades v3.4:** **Configuração de Resolução Personalizada** — Menu Settings (⚙️) com selector (480p/720p/1080p/1440p/4K/Preencher/Personalizado) + inputs largura/altura custom + persistência no localStorage + envio via `/config` endpoint.
**Novidades v3.3:** **Device ID persistente** (localStorage, sobrevive a reloads) — essencial para rate limiting, idempotência e queue.
**Novidades v3.2:** Cache offline IndexedDB (500MB, TTL 30d, LRU), Network Detection ONLINE/OFFLINE, `useMediaUrl` hook, PanelCache sidebar tab, Auto-preload playlist, Cache badge UI.

---

## 🚀 Instalação e Execução

```powershell
cd media-player-app
npm install
npm run dev        # http://localhost:5174
npm run build      # Produção → dist/
```

---

## 🎯 Fluxo de Uso

1. **Login** — Informe endpoint (ex: `http://localhost:8000/api/v1`), e-mail e senha
2. **Modo** — Sidebar → 📡 **Campanha** ou 🎵 **Playlist**
3. **Playlist** — Selecione slug → Carrega via **Signed URL** + `X-Device-ID`
4. **Queue** — Nova aba **📋 Playlist Queue** → Arraste para reordenar, agende 🕐
5. **Playback** — Auto-play na janela (campanha) ou loop (playlist)
6. **Logs** — Cada mídia → POST `/playlist-logs/` (outbox + idempotency_key)
7. **Sync** — Background 30s → ACK `/playlist-logs/ack` → `synced=true`

---

## ⚡ Recursos Principais

### Modos de Exibição
| Modo | Agendamento | Logs | Uso |
|------|-------------|------|-----|
| **Campanha** | Janela diária (start/end time) + inserções/dia | Manual (Sync button) | TV linear, spots programados |
| **Playlist** | Loop/shuffle + duração por item | **Automático** por mídia | Digital signage, loops contínuos |

### Layouts Split-Screen
| Key | Layout | Descrição |
|-----|--------|-----------|
| `off` | Tela cheia | Padrão |
| `h2` | 2 colunas | Horizontal split |
| `v2` | 2 linhas | Vertical split |
| `grid2x2` | 4 quadrantes | Grid 2×2 |
| `main-side` | Principal + lateral | 70/30 |
| `pip` | Picture-in-Picture | Overlay menor |

### Queue Persistente + Drag-Drop (NOVO v3.1)
```
IndexedDB: mediacast_queue / playlist_queue
Índices: playlist_slug, device_id, position, scheduled_at, status

Features:
✅ Reordenação nativa HTML5 Drag & Drop (media list + queue panel)
✅ Agendamento por item (scheduled_at — data/hora ISO)
✅ Status machine: pending → playing → done / skipped
✅ Contador de execuções (play_count)
✅ Ações em massa: Reset status, Limpar fila
✅ Persistência total — sobrevive a reload/fechar navegador
✅ Aba dedicada "📋 Playlist Queue" no sidebar (só aparece no modo playlist)
```

### Outbox Pattern + Idempotência
```javascript
// sendPlaylistLog() — NUNCA falha localmente
const idempotencyKey = `${playlist_slug}:${media_id}:${viewed_at}:${device_id}`;
await outboxAdd({ ...payload, idempotency_key: idempotencyKey });

// Tenta enviar imediatamente (fire-and-forget)
try {
  await fetch(`${base}/playlist-logs/`, { method: "POST", body: JSON.stringify(log) });
  // Sucesso → marca synced no outbox local
} catch {
  // Falha → fica no IndexedDB para retry automático
}

// Background sync (30s interval)
const { sent, failed } = await syncOutboxLogs(baseNoApi);
// Envia batch → POST /playlist-logs/
// Se OK: outboxMarkSynced(id)
// Se falha: outboxIncrementRetry(id) → backoff exponencial

// ACK periódico
await ackSyncedLogs(apiBase, logIds);  // POST /playlist-logs/ack { log_ids: [...] }
```

### NTP Multi-source (NOVO v3.1)
```
Fontes paralelas (3×):
  1. https://time.cloudflare.com  (Cloudflare)
  2. https://time.google.com      (Google)
  3. http://worldtimeapi.org/api/timezone/Etc/UTC  (WorldTimeAPI)

Algoritmo:
  1. Fetch paralelo com timeout 3s
  2. Calcula offset = server_time - local_time
  3. Filtra outliers (desvio > 500ms da mediana)
  4. Mediana dos offsets válidos → offset final
  5. Classificação Stratum por precisão

Badge visual no HUD:
  🟢 Stratum 1  (≤10ms)   "EXCELENTE"
  🟢 Stratum 2  (≤50ms)   "BOM"
  🟡 Stratum 3  (≤200ms)  "ACEITÁVEL"
  🟠 Stratum 4  (≤500ms)  "RUIM"
  🔴 Stratum 5  (>500ms)  "CRÍTICO"
```

### Device ID Persistente (NOVO v3.3)
O player gera um **ID único persistente** na primeira execução e salva no `localStorage`:
```javascript
// Formato: player-{8 chars aleatórios}  (ex: player-a1b2c3d4)
// Persistido em localStorage: mediacast_settings_v2.cfg.deviceId
// Reutilizado em TODOS os recarregamentos da página
```

**Para que serve:**
- **Rate Limiting** backend: header `X-Device-ID` (60 req/min por device)
- **Idempotência logs**: chave `playlist_slug:media_id:viewed_at:device_id`
- **Queue persistente**: indexada por `device_id` no IndexedDB
- **Outbox pattern**: logs indexados por `device_id` para retry/ACK
- **Identificação** nos logs do servidor (auditoria, debugging)

**Comportamento:**
| Cenário | Resultado |
|---------|-----------|
| Primeira execução | Gera novo ID → salva no localStorage |
| Recarregar página | Lê do localStorage → **mesmo ID** |
| Limpar localStorage | Gera novo ID na próxima carga |
| Múltiplas abas | Cada aba = ID próprio (isolado) |

### Signed URLs + Rate Limit (Backend v2.1)
```javascript
// 1. Solicita signed URL (requer auth)
const signedResp = await api.post(apiBase, `/playlists/${slug}/signed-url`, {
  ttl_seconds: 86400
});
// { signed_url: "/api/v1/playlists/slug/play?exp=...&sig=...", ... }

// 2. Usa signed URL (SEM auth, COM device_id para rate limit)
const deviceId = cfg.deviceId || "unknown";  // ← Agora persistente!
const response = await fetch(`${apiBase}${signed_url}`, {
  headers: { "X-Device-ID": deviceId }
});

// Rate limit: 60 req/min por device
// Headers: X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After

// 3. Fallback compatível se signed URL expirar/inválida
```

### Cache Offline de Mídia (NOVO v3.2)
```javascript
// IndexedDB: mediacast_media_cache / media_files
// Config: 500MB max, TTL 30 dias, LRU eviction

// Download automático ao carregar playlist
await mediaCachePreloadPlaylist(mediaFiles, slug, apiBase, onProgress);
// onProgress({ cached, total, current: mediaName })

// Hook useMediaUrl — retorna blob URL se offline, network URL se online
const { url, isCached } = useMediaUrl(media, apiBase, isOnline);
// <video src={url} /> ou <img src={url} />

// Network detection
window.addEventListener("online",  () => { setIsOnline(true);  toast.ok("ONLINE"); });
window.addEventListener("offline", () => { setIsOnline(false); toast.warn("OFFLINE — MODO CACHE"); });

// PanelCache (Sidebar 💾)
- Network status: 🟢 ONLINE / 🔴 OFFLINE (MODO CACHE)
- Stats: itens em cache, tamanho total (MB), mais antigo/recente, TTL
- Preload: ⬇ BAIXAR N MÍDIAS DA PLAYLIST (com progress bar)
- Cleanup: 🧹 LIMPEZA (expirados + LRU)
- Clear: 🗑 LIMPAR TODO O CACHE
- Lista mídias: status ONLINE/CACHE por item
```

---

## 🎮 Interface — Sidebar Tabs

| Tab | Ícone | Conteúdo |
|-----|-------|----------|
| **Campaign** | 📡 | API endpoint, seletor campanha/playlist, agendamento, inserções |
| **Player** | 🎛 | Config: volume, loop, shuffle, PiP, split-screen, ticker, overlay, scanlines |
| **Queue** | 📋 | Fila multi-campanha (campanha mode) |
| **📋 Playlist Queue** | 📋 | Fila persistente da playlist ativa (drag-drop, agendamento, status) |
| **Schedule** | 📅 | Calendário semanal + janela diária |
| **Stats** | 📊 | Inserções hoje/semana, gráfico, sync status |
| **💾 Cache** | 💾 | **NOVO v3.2** — Cache offline mídia: stats, preload, cleanup, network status |

---

## ⌨️ Atalhos de Teclado

| Tecla | Ação |
|-------|------|
| `Espaço` | Play/Pause |
| `→` | Próxima mídia (manual) |
| `←` | Mídia anterior |
| `F` | Toggle Fullscreen |
| `M` | Toggle Mute |
| `K` | Toggle Kiosk (esconde UI) |
| `L` | Toggle Log panel |
| `P` | Toggle PiP |
| `H` | Mostrar ajuda atalhos |
| `R` | Toggle Report overlay |
| `B` | Toggle Fade to Black |
| `Z` | Cicla Split-screen layouts |
| `S` | Sync manual (inserções pendentes) |
| `Ctrl+Z` | Desfazer última inserção local |
| `1-9` | Pula para mídia #N da lista |

---

## 📦 IndexedDB Stores

| Database | Store | Chave | Índices | Descrição |
|----------|-------|-------|---------|-----------|
| `mediacast_outbox` | `playlist_logs` | `id` (auto) | `synced`, `playlist_slug`, `device_id`, `created_at` | Logs de exibição para retry |
| `mediacast_queue` | `playlist_queue` | `id` (auto) | `playlist_slug`, `device_id`, `position`, `scheduled_at`, `status` | Fila persistente da playlist |
| `mediacast_media_cache` | `media_files` | `media_id` | `playlist_slug`, `cached_at`, `last_accessed`, `media_type`, `size` | **NOVO v3.2** Cache offline mídia |

### Outbox Schema
```javascript
{
  id: 123,                    // auto
  playlist_slug: "slug",
  playlist_name: "Nome",
  media_id: 42,
  media_name: "video.mp4",
  media_type: "video",
  duration_secs: 30.5,
  device_id: "player-001",
  viewed_at: "2026-11-26T10:30:00.000Z",
  idempotency_key: "slug:42:2026-11-26T10:30:00Z:player-001",
  created_at: 1701000000000,
  synced: false,
  retries: 0
}
```

### Queue Schema
```javascript
{
  id: 456,                    // auto
  item_id: 1,                 // playlist_item.id
  media_id: 42,
  original_name: "video.mp4",
  media_type: "video",
  resolution: "1080p",
  duration_seconds: 30.5,
  playlist_slug: "slug",
  device_id: "player-001",
  position: 0,
  scheduled_at: null,         // ISO timestamp ou null
  status: "pending",          // pending | playing | done | skipped
  play_count: 0,
  created_at: 1701000000000
}
```

### Media Cache Schema (NOVO v3.2)
```javascript
{
  media_id: 42,               // PK
  playlist_slug: "slug",
  media_type: "video",        // image | video | html
  original_name: "video.mp4",
  stored_name: "uuid.mp4",
  mime_type: "video/mp4",
  size: 5242880,              // bytes
  data: ArrayBuffer,          // blob content
  cached_at: 1701000000000,   // timestamp
  last_accessed: 1701000000000 // timestamp (LRU)
}

// Limpeza automática:
// - TTL: 30 dias (MEDIA_CACHE_TTL_DAYS)
// - Max size: 500MB (MEDIA_CACHE_MAX_SIZE_MB) → LRU eviction
// - Roda a cada 1h (useInterval)
```

---

## ⚙️ Configuração (localStorage)

| Chave | Padrão | Descrição |
|-------|--------|-----------|
| `volume` | 0.8 | Volume global (0-1) |
| `cfg.loop` | true | Loop playlist |
| `cfg.shuffle` | false | Aleatório |
| `cfg.imgDur` | 8 | Duração imagens (s) |
| `cfg.splitLayout` | "off" | Split-screen layout |
| `cfg.gridLayout` | "off" | Grid layout |
| `cfg.pip` | false | Picture-in-Picture |
| `cfg.tickerOn` | false | Ticker rodapé |
| `cfg.tickerText` | "" | Texto ticker |
| `cfg.tickerSpeed` | "normal" | slow/normal/fast |
| `cfg.overlayOn` | false | Texto sobreposto |
| `cfg.overlayText` | "" | Texto overlay |
| `cfg.overlayPos` | "BR" | TL/TR/C/BL/BR |
| `cfg.overlaySize` | 24 | Tamanho fonte (px) |
| `cfg.scanlines` | false | Efeito scanlines |
| `cfg.vignette` | false | Vinheta |
| `cfg.hudAlways` | false | HUD sempre visível |
| `cfg.ntpSync` | true | Sincronizar relógio NTP |
| `cfg.kioskTimer` | false | Timer no modo quiosque |
| `cfg.deviceId` | UUID v4 | ID único do player (gerado no 1º load) |

---

## 🏗️ Estrutura do Projeto

```
media-player-app/
├── src/
│   ├── media-player-app.jsx    # App principal (single file ~3500 linhas)
│   ├── main.jsx                # Entry point React 18
│   └── index.css               # Reset + variáveis CSS globais
├── index.html
├── package.json
├── vite.config.js
├── README.md
└── dist/                       # Build produção
```

### Hooks Customizados
| Hook | Descrição |
|------|-----------|
| `useClock()` | Relógio HH:MM:SS atualizado cada 1s |
| `useInterval(fn, ms)` | setInterval com cleanup automático |
| `useNTPSync(apiBase, enabled)` | NTP multi-source → `{ offset, quality, stratum }` |
| `useToasts()` | Sistema de notificações (ok/warn/err/info) |

### Funções IndexedDB (Outbox)
```javascript
initOutboxDB()           // Abre/cria DB
outboxAdd(log)           // Insere log (retorna id)
outboxGetUnsynced(limit) // Busca não sincronizados
outboxMarkSynced(id)     // Marca synced=true
outboxIncrementRetry(id) // retries++
outboxGetAll(limit)      // Todos (debug)
outboxDelete(id)         // Remove
outboxClearSynced()      // Limpa synced=true
```

### Funções IndexedDB (Queue)
```javascript
initQueueDB()                    // Abre/cria DB
queueAdd(item)                   // Insere item fila
queueGetAll(playlistSlug, deviceId) // Lista ordenada por position
queueGetById(id)                 // Busca por ID
queueUpdate(id, updates)         // Atualiza campos
queueDelete(id)                  // Remove item
queueClear(playlistSlug, deviceId) // Limpa tudo
queueReorder(playlistSlug, deviceId, itemIds) // Reordena por array de IDs
queueGetNext(playlistSlug, deviceId, now)     // Próximo agendado/pendente
```

---

## 🔧 Build e Deploy

```powershell
# Desenvolvimento
npm run dev

# Produção (gera dist/)
npm run build

# Preview build
npm run preview
```

**vite.config.js** — Configura `base: './'` para deploy em subpath.

---

## 📝 Changelog

### v3.4 (2026-12) — Configuração de Resolução Customizada
| Área | Mudança |
|------|---------|
| **Settings Modal** | Nova modal Settings (⚙️ tecla `,`) com selector de resolução |
| **Resoluções** | 480p, 720p, 1080p, 1440p, 4K, Preencher, **Personalizado** |
| **Custom Resolution** | Inputs largura (1-7680) / altura (1-4320) quando "Personalizado" selecionado |
| **Persistência** | `cfg.resolution`, `cfg.customWidth`, `cfg.customHeight` no localStorage |
| **Backend Config** | Endpoint `/players/{id}/config` retorna `resolution` + `resolution_custom` |
| **Stage Render** | `stageStyle` usa `cfg.customWidth/Height` para resolução custom |
| **Atalhos** | Documentação tecla `,` no hotkeys array |

### v3.3 (2026-11)
| Área | Mudança |
|------|---------|
| **Device ID** | ID único persistente no localStorage (`mediacast_settings_v2.cfg.deviceId`) |
| **Persistência** | Gera na 1ª execução, reutiliza em recarregamentos |
| **Uso** | Rate limiting (`X-Device-ID`), idempotência logs, queue/outbox IndexedDB |

### v3.2 (2026-11)
| Área | Mudança |
|------|---------|
| **Media Cache** | IndexedDB `mediacast_media_cache` (500MB, TTL 30d, LRU) |
| **Network Detection** | Event listeners online/offline + toast notifications |
| **useMediaUrl Hook** | Retorna blob URL offline, network URL online |
| **PanelCache** | Nova aba sidebar 💾: stats, preload, cleanup, clear, media list |
| **Auto Preload** | loadPlaylist() dispara download automático de todas mídias |
| **GridCell/SplitCell** | Usam useMediaUrl + badge ◉ cacheado |
| **CSS** | `.cache-badge` com animação pulse |

### v3.1 (2026-11)
| Área | Mudança |
|------|---------|
| **Queue** | IndexedDB `mediacast_queue` + drag-drop nativo + agendamento + status machine |
| **PanelPlaylistQueue** | Nova aba sidebar com fila visual, reordenação, 🕐 agendamento, play_count |
| **Media List** | Drag-drop reordena + persiste no IndexedDB |
| **Signed URLs** | loadPlaylist usa `/signed-url` + `X-Device-ID` header |
| **Rate Limit** | Respeita headers `X-RateLimit-*` + fallback |
| **Idempotência** | `idempotency_key` em todo log de playlist |
| **Outbox** | Retry exponencial + ACK periódico `/playlist-logs/ack` |
| **NTP** | 3 fontes paralelas + mediana + Stratum 1-5 badges |
| **Sync Manual** | `doSync()` agora faz ACK dos logs sincronizados |
| **CSS** | Estilos `.queue-item-drag.dragging`, `.mi.dragging`, `.queue-schedule-row`, `.queue-status` |

---

## 🐛 Troubleshooting

| Problema | Solução |
|----------|---------|
| "Signed URL requerida" | Admin deve gerar via POST `/playlists/{slug}/signed-url` |
| "Rate limit exceeded" | Aguardar `Retry-After` segundos; verificar `X-Device-ID` único por player |
| Logs não sincronizam | Verificar console → outbox logs; rodar `syncOutboxLogs()` manual |
| NTP "CRÍTICO" | Verificar conectividade internet; player usa hora local como fallback |
| Queue não carrega | Verificar `cfg.deviceId` no localStorage; limpar IndexedDB se corrompido |
| Drag não funciona | Verificar se `mediaDragItem` state existe; browser suporta HTML5 DnD |

---

## 📄 Licença

Proprietário — Uso interno autorizado.