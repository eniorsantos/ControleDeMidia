import { useState, useEffect, useCallback, useRef } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { PlaylistLogsPage } from "./PlaylistLogsPage.jsx";
import { PlayersPage } from "./PlayersPage.jsx";

// â”€â”€â”€ API CONFIG â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const API_BASE = "http://localhost:8000/api/v1";

// Token store â€” atualizado apÃ³s login, lido por todas as requisiÃ§Ãµes
export const tokenStore = { token: null };

export function authHeaders(extra = {}) {
  const h = { ...extra };
  if (tokenStore.token) h["Authorization"] = `Bearer ${tokenStore.token}`;
  return h;
}

// Dispara evento global quando recebe 401 â€” capturado pelo App para deslogar
export function handle401() {
  window.dispatchEvent(new CustomEvent("auth:expired"));
}

const api = {
  get: (path) => fetch(`${API_BASE}${path}`, { headers: authHeaders() }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  post: (path, body) => fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(body !== null && body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(body !== null && body !== undefined ? { body: JSON.stringify(body) } : {}),
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  postForm: (path, formData) => fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(),
    body: formData,
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  patch: (path, body) => fetch(`${API_BASE}${path}`, {
    method: "PATCH", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(body)
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  delete: (path) => fetch(`${API_BASE}${path}`, { method: "DELETE", headers: authHeaders() }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  put: (path, body) => fetch(`${API_BASE}${path}`, {
    method: "PUT", headers: authHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(body)
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  upload: (path, formData) => fetch(`${API_BASE}${path}`, {
    method: "POST", headers: authHeaders(), body: formData
  }).then(async r => {
    if (r.status === 401) { handle401(); throw new Error("SessÃ£o expirada"); }
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || `Erro ${r.status}`);
    return data;
  }),
  // Login usa form-encoded (OAuth2PasswordRequestForm no backend)
  login: (email, password) => fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: email, password }),
  }).then(async r => {
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || "Credenciais invÃ¡lidas");
    return data;
  }),
};

// Helper: busca todas as pÃ¡ginas respeitando o limite mÃ¡ximo de 100 do backend
async function fetchAll(path) {
  let page = 1, all = [];
  while (true) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await api.get(`${path}${sep}page=${page}&per_page=100`).catch(() => ({ items: [], total: 0 }));
    const items = r.items || [];
    all = [...all, ...items];
    if (all.length >= (r.total || 0) || items.length === 0) break;
    page++;
  }
  return all;
}
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;500;600;700;800&family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg:        #0a0a0f;
    --bg2:       #111118;
    --bg3:       #18181f;
    --border:    #ffffff12;
    --border2:   #ffffff1e;
    --accent:    #e8ff47;
    --accent2:   #ff6b35;
    --accent3:   #7c3aed;
    --text:      #f0f0f5;
    --muted:     #6b6b80;
    --success:   #22c55e;
    --warning:   #f59e0b;
    --danger:    #ef4444;
    --info:      #3b82f6;
    --radius:    12px;
    --radius-sm: 8px;
    --shadow:    0 4px 32px #00000060;
  }

  html, body, #root { height: 100%; }
  body {
    font-family: 'DM Sans', sans-serif;
    background: var(--bg);
    color: var(--text);
    overflow: hidden;
  }

  /* Scrollbar */
  ::-webkit-scrollbar { width: 4px; height: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 4px; }

  /* Layout */
  .layout { display: flex; height: 100vh; }

  /* Sidebar */
  .sidebar {
    width: 240px;
    min-width: 240px;
    background: var(--bg2);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    padding: 24px 0;
    z-index: 100;
  }
  .sidebar-logo {
    padding: 0 24px 28px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 16px;
  }
  .logo-mark {
    font-family: 'Syne', sans-serif;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: -0.5px;
    color: var(--text);
  }
  .logo-mark span { color: var(--accent); }
  .logo-sub {
    font-family: 'DM Mono', monospace;
    font-size: 10px;
    color: var(--muted);
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-top: 2px;
  }
  .nav-section { padding: 0 12px; margin-bottom: 8px; }
  .nav-label {
    font-family: 'DM Mono', monospace;
    font-size: 9px;
    color: var(--muted);
    letter-spacing: 2px;
    text-transform: uppercase;
    padding: 4px 12px 8px;
  }
  .nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: all 0.15s ease;
    font-size: 14px;
    font-weight: 500;
    color: var(--muted);
    border: 1px solid transparent;
    margin-bottom: 2px;
    user-select: none;
  }
  .nav-item:hover { background: var(--bg3); color: var(--text); }
  .nav-item.active {
    background: #e8ff4715;
    color: var(--accent);
    border-color: #e8ff4725;
  }
  .nav-icon { font-size: 16px; width: 20px; text-align: center; }
  .nav-badge {
    margin-left: auto;
    background: var(--accent);
    color: #000;
    font-size: 10px;
    font-weight: 700;
    font-family: 'DM Mono', monospace;
    padding: 2px 6px;
    border-radius: 20px;
    min-width: 20px;
    text-align: center;
  }
  .sidebar-footer {
    margin-top: auto;
    padding: 16px 24px 0;
    border-top: 1px solid var(--border);
    padding-top: 16px;
  }
  .api-status {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    color: var(--muted);
  }
  .status-dot {
    width: 6px; height: 6px;
    border-radius: 50%;
    background: var(--muted);
    flex-shrink: 0;
  }
  .status-dot.online { background: var(--success); box-shadow: 0 0 8px var(--success); }
  .status-dot.offline { background: var(--danger); }

  /* Main */
  .main { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
  .topbar {
    display: flex;
    align-items: center;
    padding: 0 32px;
    height: 64px;
    border-bottom: 1px solid var(--border);
    background: var(--bg2);
    gap: 16px;
    flex-shrink: 0;
  }
  .page-title {
    font-family: 'Syne', sans-serif;
    font-size: 18px;
    font-weight: 700;
    flex: 1;
  }
  .topbar-actions { display: flex; gap: 8px; align-items: center; }

  /* Content */
  .content { flex: 1; overflow-y: auto; padding: 32px; }

  /* Buttons */
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 18px;
    border-radius: var(--radius-sm);
    font-family: 'DM Sans', sans-serif;
    font-size: 13px;
    font-weight: 500;
    border: 1px solid transparent;
    cursor: pointer;
    transition: all 0.15s ease;
    white-space: nowrap;
  }
  .btn-primary {
    background: var(--accent);
    color: #000;
    border-color: var(--accent);
  }
  .btn-primary:hover { background: #d4e840; }
  .btn-ghost {
    background: transparent;
    color: var(--muted);
    border-color: var(--border2);
  }
  .btn-ghost:hover { background: var(--bg3); color: var(--text); }
  .btn-danger { background: #ef444420; color: var(--danger); border-color: #ef444430; }
  .btn-danger:hover { background: #ef444430; }
  .btn-sm { padding: 6px 12px; font-size: 12px; }
  .btn-icon { padding: 8px; gap: 0; }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }

  /* Cards */
  .card {
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 24px;
    border-bottom: 1px solid var(--border);
  }
  .card-title {
    font-family: 'Syne', sans-serif;
    font-size: 15px;
    font-weight: 700;
  }
  .card-body { padding: 24px; }

  /* Stats grid */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
    margin-bottom: 28px;
  }
  .stat-card {
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 22px 24px;
    position: relative;
    overflow: hidden;
  }
  .stat-card::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 2px;
  }
  .stat-card.yellow::before { background: var(--accent); }
  .stat-card.orange::before { background: var(--accent2); }
  .stat-card.purple::before { background: var(--accent3); }
  .stat-card.blue::before { background: var(--info); }
  .stat-label {
    font-family: 'DM Mono', monospace;
    font-size: 10px;
    color: var(--muted);
    letter-spacing: 1.5px;
    text-transform: uppercase;
    margin-bottom: 10px;
  }
  .stat-value {
    font-family: 'Syne', sans-serif;
    font-size: 32px;
    font-weight: 800;
    line-height: 1;
    margin-bottom: 6px;
  }
  .stat-icon {
    position: absolute;
    top: 22px; right: 20px;
    font-size: 28px;
    opacity: 0.15;
  }
  .stat-sub { font-size: 12px; color: var(--muted); }

  /* Table */
  .table-wrapper { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; }
  thead tr { border-bottom: 1px solid var(--border2); }
  th {
    font-family: 'DM Mono', monospace;
    font-size: 10px;
    color: var(--muted);
    letter-spacing: 1.5px;
    text-transform: uppercase;
    padding: 12px 16px;
    text-align: left;
    font-weight: 400;
  }
  td {
    padding: 14px 16px;
    font-size: 13px;
    border-bottom: 1px solid var(--border);
  }
  tr:last-child td { border-bottom: none; }
  tbody tr {
    transition: background 0.1s;
    cursor: pointer;
  }
  tbody tr:hover { background: var(--bg3); }

  /* Badge */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    font-family: 'DM Mono', monospace;
    letter-spacing: 0.3px;
  }
  .badge-dot { width: 5px; height: 5px; border-radius: 50%; }
  .badge.active { background: #22c55e20; color: var(--success); }
  .badge.draft { background: #6b6b8020; color: var(--muted); }
  .badge.paused { background: #f59e0b20; color: var(--warning); }
  .badge.finished { background: #3b82f620; color: var(--info); }
  .badge.image { background: #7c3aed20; color: #a78bfa; }
  .badge.video { background: #f59e0b20; color: var(--warning); }

  /* Form */
  .form-grid { display: grid; gap: 16px; }
  .form-grid-2 { grid-template-columns: 1fr 1fr; }
  .form-grid-3 { grid-template-columns: 1fr 1fr 1fr; }
  .form-group { display: flex; flex-direction: column; gap: 6px; }
  .form-group.full { grid-column: 1 / -1; }
  label {
    font-family: 'DM Mono', monospace;
    font-size: 11px;
    color: var(--muted);
    letter-spacing: 1px;
    text-transform: uppercase;
  }
  input, select, textarea {
    background: var(--bg3);
    border: 1px solid var(--border2);
    border-radius: var(--radius-sm);
    padding: 10px 14px;
    color: var(--text);
    font-family: 'DM Sans', sans-serif;
    font-size: 14px;
    outline: none;
    transition: border-color 0.15s;
    width: 100%;
  }
  input:focus, select:focus, textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px #e8ff4710;
  }
  select option { background: var(--bg3); }
  textarea { resize: vertical; min-height: 80px; }
  input[type="file"] { padding: 8px 14px; cursor: pointer; }

  /* Modal */
  .modal-overlay {
    position: fixed; inset: 0;
    background: #00000080;
    backdrop-filter: blur(4px);
    z-index: 200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    animation: fadeIn 0.15s ease;
  }
  @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
  .modal {
    background: var(--bg2);
    border: 1px solid var(--border2);
    border-radius: 16px;
    width: 100%;
    max-width: 640px;
    max-height: 90vh;
    overflow-y: auto;
    animation: slideUp 0.2s ease;
    box-shadow: var(--shadow);
  }
  .modal-lg { max-width: 860px; }
  @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24px 28px;
    border-bottom: 1px solid var(--border);
  }
  .modal-title {
    font-family: 'Syne', sans-serif;
    font-size: 18px;
    font-weight: 700;
  }
  .modal-body { padding: 28px; }
  .modal-footer {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    padding: 20px 28px;
    border-top: 1px solid var(--border);
  }
  .close-btn {
    background: none; border: none;
    color: var(--muted); cursor: pointer;
    font-size: 20px;
    width: 32px; height: 32px;
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    transition: all 0.1s;
  }
  .close-btn:hover { background: var(--bg3); color: var(--text); }

  /* Pagination */
  .pagination {
    display: flex;
    align-items: center;
    gap: 8px;
    justify-content: flex-end;
    padding: 16px 24px;
    border-top: 1px solid var(--border);
  }
  .page-info { font-family: 'DM Mono', monospace; font-size: 11px; color: var(--muted); margin-right: 8px; }

  /* Search */
  .search-box {
    position: relative;
    flex: 1;
    max-width: 320px;
  }
  .search-box input { padding-left: 36px; }
  .search-icon {
    position: absolute;
    left: 12px; top: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    font-size: 14px;
    pointer-events: none;
  }

  /* Upload zone */
  .upload-zone {
    border: 2px dashed var(--border2);
    border-radius: var(--radius);
    padding: 40px;
    text-align: center;
    cursor: pointer;
    transition: all 0.2s;
    background: var(--bg3);
  }
  .upload-zone:hover, .upload-zone.drag-over {
    border-color: var(--accent);
    background: #e8ff4708;
  }
  .upload-icon { font-size: 40px; margin-bottom: 12px; }
  .upload-text { font-size: 14px; color: var(--muted); }
  .upload-text strong { color: var(--text); }

  /* Detail panel */
  .detail-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
    font-size: 13px;
  }
  .detail-row:last-child { border-bottom: none; }
  .detail-key { color: var(--muted); font-family: 'DM Mono', monospace; font-size: 11px; letter-spacing: 0.5px; }
  .detail-val { text-align: right; max-width: 60%; word-break: break-word; }

  /* Media grid */
  .media-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 16px;
  }
  .media-thumb {
    background: var(--bg3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow: hidden;
    cursor: pointer;
    transition: all 0.15s;
    position: relative;
  }
  .media-thumb:hover { border-color: var(--accent); transform: translateY(-2px); }
  .media-thumb-img { width: 100%; aspect-ratio: 16/9; object-fit: cover; background: var(--bg); display: flex; align-items: center; justify-content: center; font-size: 40px; }
  .media-thumb-info { padding: 10px 12px; }
  .media-thumb-name { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .media-thumb-meta { font-family: 'DM Mono', monospace; font-size: 10px; color: var(--muted); margin-top: 4px; }
  .media-thumb-del {
    position: absolute;
    top: 6px; right: 6px;
    background: #00000090;
    border: none;
    color: #fff;
    border-radius: 6px;
    width: 28px; height: 28px;
    display: flex; align-items: center; justify-content: center;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s;
    font-size: 13px;
  }
  .media-thumb:hover .media-thumb-del { opacity: 1; }

  /* Toast */
  .toast-container {
    position: fixed;
    bottom: 24px; right: 24px;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .toast {
    background: var(--bg2);
    border: 1px solid var(--border2);
    border-radius: var(--radius-sm);
    padding: 12px 16px;
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 280px;
    box-shadow: var(--shadow);
    animation: toastIn 0.2s ease;
  }
  @keyframes toastIn { from { transform: translateX(20px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
  .toast.success { border-left: 3px solid var(--success); }
  .toast.error { border-left: 3px solid var(--danger); }
  .toast.info { border-left: 3px solid var(--info); }

  /* Empty state */
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 64px 32px;
    color: var(--muted);
    text-align: center;
    gap: 12px;
  }
  .empty-icon { font-size: 48px; opacity: 0.3; }
  .empty-text { font-size: 14px; }

  /* Spinner */
  .spinner {
    width: 20px; height: 20px;
    border: 2px solid var(--border2);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .loading-center { display: flex; align-items: center; justify-content: center; padding: 64px; }

  /* Charts / mini-chart */
  .bar-chart { display: flex; align-items: flex-end; gap: 4px; height: 60px; padding: 0 2px; }
  .bar { flex: 1; background: var(--accent); border-radius: 3px 3px 0 0; opacity: 0.7; transition: opacity 0.1s; min-height: 4px; }
  .bar:hover { opacity: 1; }

  /* Tab */
  .tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--border); margin-bottom: 24px; }
  .tab {
    padding: 10px 18px;
    font-size: 13px;
    font-weight: 500;
    color: var(--muted);
    cursor: pointer;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    transition: all 0.15s;
  }
  .tab:hover { color: var(--text); }
  .tab.active { color: var(--accent); border-bottom-color: var(--accent); }

  /* Confirm dialog */
  .confirm-modal { max-width: 400px; }

  /* Responsive hint */
  @media (max-width: 1200px) {
    .stats-grid { grid-template-columns: repeat(2, 1fr); }
  }

  /* â”€â”€ LOGIN SCREEN â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  .login-screen {
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: radial-gradient(ellipse at 60% 40%, #1a1a2e 0%, var(--bg) 70%);
  }
  .login-card {
    background: var(--bg2); border: 1px solid var(--border2); border-radius: 20px;
    padding: 48px 44px; width: 100%; max-width: 420px; box-shadow: var(--shadow);
  }
  .login-logo { text-align: center; margin-bottom: 36px; }
  .login-logo-mark {
    font-family: 'Syne', sans-serif; font-size: 28px; font-weight: 800;
    letter-spacing: -0.5px; color: var(--text);
  }
  .login-logo-mark span { color: var(--accent); }
  .login-logo-sub {
    font-family: 'DM Mono', monospace; font-size: 10px; color: var(--muted);
    letter-spacing: 3px; text-transform: uppercase; margin-top: 4px;
  }
  .login-title {
    font-family: 'Syne', sans-serif; font-size: 20px; font-weight: 700;
    margin-bottom: 6px;
  }
  .login-sub { font-size: 13px; color: var(--muted); margin-bottom: 28px; }
  .login-field { margin-bottom: 16px; }
  .login-field label {
    display: block; font-family: 'DM Mono', monospace; font-size: 11px;
    color: var(--muted); letter-spacing: 1px; text-transform: uppercase; margin-bottom: 6px;
  }
  .login-field input {
    width: 100%; background: var(--bg3); border: 1px solid var(--border2);
    border-radius: var(--radius-sm); padding: 11px 14px; color: var(--text);
    font-size: 14px; outline: none; transition: border-color .2s;
  }
  .login-field input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px #e8ff4710; }
  .login-btn {
    width: 100%; padding: 12px; background: var(--accent); color: #000;
    border: none; border-radius: var(--radius-sm); font-family: 'Syne', sans-serif;
    font-size: 15px; font-weight: 700; cursor: pointer; transition: all .2s; margin-top: 8px;
  }
  .login-btn:hover { opacity: .9; transform: translateY(-1px); }
  .login-btn:disabled { opacity: .5; cursor: not-allowed; transform: none; }
  .login-error {
    background: #ef444415; border: 1px solid #ef444430; border-radius: var(--radius-sm);
    padding: 10px 14px; font-size: 13px; color: var(--danger); margin-bottom: 16px;
  }

  /* â”€â”€ USER MENU (sidebar footer) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  .user-menu {
    padding: 12px 16px; border-top: 1px solid var(--border);
    display: flex; align-items: center; gap: 10px; cursor: pointer;
    transition: background .15s; border-radius: 0 0 var(--radius) var(--radius);
  }
  .user-menu:hover { background: var(--bg3); }
  .user-avatar {
    width: 32px; height: 32px; border-radius: 50%; background: var(--accent3);
    display: flex; align-items: center; justify-content: center;
    font-size: 13px; font-weight: 700; color: #fff; flex-shrink: 0;
  }
  .user-info { flex: 1; min-width: 0; }
  .user-name {
    font-size: 13px; font-weight: 600; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap;
  }
  .user-role {
    font-family: 'DM Mono', monospace; font-size: 10px; color: var(--muted);
    letter-spacing: .5px; text-transform: uppercase;
  }
  .role-badge {
    display: inline-block; padding: 1px 7px; border-radius: 99px;
    font-family: 'DM Mono', monospace; font-size: 9px; font-weight: 600; letter-spacing: .5px;
  }
  .role-badge.superadmin { background: #e8ff4720; color: var(--accent); border: 1px solid #e8ff4730; }
  .role-badge.admin      { background: #3b82f620; color: var(--info);    border: 1px solid #3b82f630; }
  .role-badge.operator   { background: #f59e0b20; color: var(--warning); border: 1px solid #f59e0b30; }
  .role-badge.viewer     { background: #6b6b8020; color: var(--muted);   border: 1px solid #6b6b8030; }

  /* â”€â”€ USER DROPDOWN â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  .user-dropdown {
    position: absolute; bottom: 60px; left: 12px; right: 12px;
    background: var(--bg2); border: 1px solid var(--border2); border-radius: var(--radius);
    box-shadow: var(--shadow); z-index: 200; overflow: hidden;
    animation: fadeIn .15s ease;
  }
  .user-dropdown-item {
    display: flex; align-items: center; gap: 10px; padding: 11px 16px;
    font-size: 13px; cursor: pointer; transition: background .1s;
  }
  .user-dropdown-item:hover { background: var(--bg3); }
  .user-dropdown-item.danger { color: var(--danger); }
  .user-dropdown-sep { height: 1px; background: var(--border); }

  /* â”€â”€ USERS PAGE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  .role-select {
    padding: 4px 10px; background: var(--bg3); border: 1px solid var(--border2);
    border-radius: var(--radius-sm); color: var(--text); font-size: 12px;
    font-family: 'DM Mono', monospace; cursor: pointer; outline: none;
  }
  .role-select:focus { border-color: var(--accent); }
  .user-active-dot {
    width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px;
  }

  /* â”€â”€ PROFILE MODAL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
  .profile-avatar-big {
    width: 72px; height: 72px; border-radius: 50%; background: var(--accent3);
    display: flex; align-items: center; justify-content: center;
    font-size: 28px; font-weight: 700; color: #fff; margin: 0 auto 20px; flex-shrink: 0;
  }
`;


// â”€â”€â”€ TOAST â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
let _toastId = 0;
const _toastListeners = new Set();
const toastStore = {
  items: [],
  add(msg, type = "info") {
    const id = ++_toastId;
    toastStore.items = [...toastStore.items, { id, msg, type }];
    _toastListeners.forEach(fn => fn(toastStore.items));
    setTimeout(() => toastStore.remove(id), 3500);
  },
  remove(id) {
    toastStore.items = toastStore.items.filter(t => t.id !== id);
    _toastListeners.forEach(fn => fn(toastStore.items));
  },
};
function useToasts() {
  const [items, setItems] = useState([]);
  useEffect(() => { _toastListeners.add(setItems); return () => _toastListeners.delete(setItems); }, []);
  return items;
}
const toast = { success: m => toastStore.add(m, "success"), error: m => toastStore.add(m, "error"), info: m => toastStore.add(m, "info") };

// â”€â”€â”€ HELPERS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const STATUS_LABELS = { draft: "Rascunho", active: "Ativo", paused: "Pausado", finished: "Encerrado" };
const STATUS_COLORS = { draft: "draft", active: "active", paused: "paused", finished: "finished" };
const RES_LABELS = { "480p": "SD 480p", "720p": "HD 720p", "1080p": "Full HD 1080p", "1440p": "QHD 1440p", "4K": "4K UHD", "custom": "Personalizada" };
const fmt = { date: d => d ? new Date(d).toLocaleDateString("pt-BR") : "â€”", num: n => n?.toLocaleString("pt-BR") ?? "â€”", size: b => b ? (b / 1048576).toFixed(1) + " MB" : "â€”" };

// â”€â”€â”€ MODALS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Modal({ title, onClose, children, footer, size = "" }) {
  useEffect(() => {
    const handler = e => e.key === "Escape" && onClose();
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${size}`}>
        <div className="modal-header">
          <span className="modal-title">{title}</span>
          <button className="close-btn" onClick={onClose}>Ã—</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

function ConfirmModal({ msg, onConfirm, onClose }) {
  return (
    <Modal title="Confirmar aÃ§Ã£o" onClose={onClose} size="confirm-modal"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-danger" onClick={onConfirm}>Confirmar</button></>}>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>{msg}</p>
    </Modal>
  );
}

// â”€â”€â”€ BADGES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function StatusBadge({ status }) {
  const cls = STATUS_COLORS[status] || "draft";
  const colors = { active: "#22c55e", draft: "#6b6b80", paused: "#f59e0b", finished: "#3b82f6" };
  return <span className={`badge ${cls}`}><span className="badge-dot" style={{ background: colors[status] }} />{STATUS_LABELS[status]}</span>;
}

// â”€â”€â”€ PAGINATION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Pagination({ page, pages, total, perPage, onChange }) {
  return (
    <div className="pagination">
      <span className="page-info">{total} registros Â· pÃ¡gina {page}/{pages || 1}</span>
      <button className="btn btn-ghost btn-sm" onClick={() => onChange(page - 1)} disabled={page <= 1}>â€¹</button>
      {Array.from({ length: Math.min(5, pages) }, (_, i) => {
        const p = page <= 3 ? i + 1 : page - 2 + i;
        if (p < 1 || p > pages) return null;
        return <button key={p} className={`btn btn-sm ${p === page ? "btn-primary" : "btn-ghost"}`} onClick={() => onChange(p)}>{p}</button>;
      })}
      <button className="btn btn-ghost btn-sm" onClick={() => onChange(page + 1)} disabled={page >= pages}>â€º</button>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// DASHBOARD
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function Dashboard() {
  const [dash,     setDash]     = useState(null);
  const [overview, setOverview] = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [period,   setPeriod]   = useState(14); // dias no grÃ¡fico

  useEffect(() => {
    Promise.all([
      api.get("/stats/dashboard"),
      api.get("/stats/agencies/overview"),
    ]).then(([d, o]) => {
      setDash(d); setOverview(o); setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const chartData = (dash?.daily_insertions || []).slice(-period).map(d => ({
    date:  d.date?.substring(5),
    total: d.total,
  }));

  return (
    <div>
      {/* â”€â”€ Stats cards â”€â”€ */}
      <div className="stats-grid">
        {[
          { icon: "ðŸ¢", label: "AgÃªncias",         val: dash?.summary?.agencies,         sub: "cadastradas",    color: "yellow" },
          { icon: "ðŸ‘¤", label: "Clientes",          val: dash?.summary?.clients,          sub: "cadastrados",    color: "orange" },
          { icon: "ðŸ“¢", label: "Campanhas Ativas",  val: dash?.summary?.campaigns_active, sub: `de ${dash?.summary?.campaigns_total||0} total`, color: "purple" },
          { icon: "ðŸŽ¬", label: "Arquivos de MÃ­dia", val: dash?.summary?.media_files,      sub: `${dash?.summary?.storage_mb||0} MB`,  color: "blue" },
        ].map(s => (
          <div key={s.label} className={`stat-card ${s.color}`}>
            <div className="stat-icon">{s.icon}</div>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{loading ? "â€”" : (s.val ?? "â€”")}</div>
            <div className="stat-sub">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* â”€â”€ InserÃ§Ãµes summary â”€â”€ */}
      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(3,1fr)", marginBottom: 20 }}>
        {[
          { label: "InserÃ§Ãµes Hoje",     val: dash?.insertions?.today,    color: "var(--accent)" },
          { label: "InserÃ§Ãµes no MÃªs",   val: dash?.insertions?.month,    color: "var(--info)" },
          { label: "InserÃ§Ãµes Total",    val: dash?.insertions?.all_time, color: "var(--success)" },
        ].map(s => (
          <div key={s.label} className="card" style={{ padding: "16px 20px" }}>
            <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", letterSpacing: 1, textTransform: "uppercase", marginBottom: 6 }}>{s.label}</div>
            <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 900, fontSize: 32, color: s.color }}>{loading ? "â€”" : fmt.num(s.val || 0)}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 20 }}>

        {/* â”€â”€ GrÃ¡fico de inserÃ§Ãµes â”€â”€ */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">InserÃ§Ãµes por Dia</span>
            <div style={{ display: "flex", gap: 6 }}>
              {[7, 14, 30].map(d => (
                <button key={d} className={`btn btn-ghost btn-sm${period === d ? " active" : ""}`}
                  style={period === d ? { background: "var(--accent)", color: "#000", fontWeight: 700 } : {}}
                  onClick={() => setPeriod(d)}>{d}d</button>
              ))}
            </div>
          </div>
          <div style={{ padding: "0 20px 20px" }}>
            {loading ? <div className="loading-center"><div className="spinner" /></div> :
            chartData.length === 0 ? (
              <div className="empty-state"><div className="empty-icon">ðŸ“Š</div><div className="empty-text">Nenhum dado de inserÃ§Ã£o</div></div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={chartData} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--muted)", fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "var(--muted)", fontFamily: "'DM Mono', monospace" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border2)", borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: "var(--muted)", fontFamily: "'DM Mono', monospace" }}
                    itemStyle={{ color: "var(--accent)" }}
                    formatter={v => [fmt.num(v), "InserÃ§Ãµes"]}
                  />
                  <Bar dataKey="total" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* â”€â”€ Overview de agÃªncias â”€â”€ */}
        <div className="card">
          <div className="card-header"><span className="card-title">AgÃªncias</span></div>
          {loading ? <div className="loading-center"><div className="spinner" /></div> :
          !overview?.agencies?.length ? (
            <div className="empty-state"><div className="empty-icon">ðŸ¢</div><div className="empty-text">Nenhuma agÃªncia</div></div>
          ) : (
            <div style={{ padding: "0 0 12px" }}>
              {overview.agencies.map(ag => {
                const maxIns = Math.max(...overview.agencies.map(a => a.total_insertions), 1);
                const pct    = Math.round((ag.total_insertions / maxIns) * 100);
                return (
                  <div key={ag.agency_id} style={{ padding: "10px 20px", borderBottom: "1px solid var(--border)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{ag.agency_name}</span>
                      <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--accent)" }}>{fmt.num(ag.total_insertions)} ins.</span>
                    </div>
                    <div style={{ height: 4, background: "var(--bg3)", borderRadius: 2 }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: "var(--accent)", borderRadius: 2, transition: "width .6s ease" }} />
                    </div>
                    <div style={{ display: "flex", gap: 12, marginTop: 5 }}>
                      <span style={{ fontSize: 10, color: "var(--muted)", fontFamily: "'DM Mono', monospace" }}>{ag.clients} clientes</span>
                      <span style={{ fontSize: 10, color: "var(--muted)", fontFamily: "'DM Mono', monospace" }}>{ag.active_campaigns} camp. ativas</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// AGENCIES PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function AgencyForm({ initial = {}, onSave, onClose }) {
  const [form, setForm] = useState({ name: "", cnpj: "", email: "", phone: "", address: "", is_active: true, ...initial });
  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (!form.name || form.name.trim().length < 2) { toast.error("Nome deve ter ao menos 2 caracteres"); return; }
    setSaving(true);
    try {
      // Converte strings vazias em null â€” o Pydantic espera Optional[str] = None, nÃ£o ""
      const body = {
        name:      form.name.trim(),
        cnpj:      form.cnpj?.trim()    || null,
        email:     form.email?.trim()   || null,
        phone:     form.phone?.trim()   || null,
        address:   form.address?.trim() || null,
        is_active: form.is_active,
      };
      const result = initial.id
        ? await api.patch(`/agencies/${initial.id}`, body)
        : await api.post("/agencies/", body);
      toast.success(initial.id ? "AgÃªncia atualizada!" : "AgÃªncia criada!");
      onSave(result);
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setSaving(false);
  };

  return (
    <Modal title={initial.id ? "Editar AgÃªncia" : "Nova AgÃªncia"} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button></>}>
      <div className="form-grid form-grid-2">
        <div className="form-group full"><label>Nome *</label><input value={form.name} onChange={set("name")} placeholder="Nome da agÃªncia" /></div>
        <div className="form-group"><label>CNPJ</label><input value={form.cnpj} onChange={set("cnpj")} placeholder="00.000.000/0001-00" /></div>
        <div className="form-group"><label>E-mail</label><input value={form.email} onChange={set("email")} placeholder="contato@agencia.com" /></div>
        <div className="form-group"><label>Telefone</label><input value={form.phone} onChange={set("phone")} placeholder="71 99999-0000" /></div>
        <div className="form-group full"><label>EndereÃ§o</label><input value={form.address} onChange={set("address")} placeholder="EndereÃ§o completo" /></div>
        <div className="form-group"><label>Status</label>
          <select value={form.is_active ? "1" : "0"} onChange={e => setForm(f => ({ ...f, is_active: e.target.value === "1" }))}>
            <option value="1">Ativo</option><option value="0">Inativo</option>
          </select>
        </div>
      </div>
    </Modal>
  );
}

function AgenciesPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p = page, s = search) => {
    setLoading(true);
    const r = await api.get(`/agencies/?page=${p}&per_page=15${s ? `&search=${encodeURIComponent(s)}` : ""}`).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search]);

  useEffect(() => { load(1, search); }, [search]);
  useEffect(() => { load(page, search); }, [page]);

  const del = async (ag) => {
    const r = await api.delete(`/agencies/${ag.id}`);
    if (r.message) { toast.success(r.message); load(1, search); }
    else toast.error(r.detail || "Erro ao remover");
    setConfirm(null);
  };

  return (
    <div>
      {modal && <AgencyForm initial={modal === "new" ? {} : modal} onClose={() => setModal(null)}
        onSave={() => { setModal(null); load(1, search); }} />}
      {confirm && <ConfirmModal msg={`Remover a agÃªncia "${confirm.name}"? Todos os clientes vinculados serÃ£o afetados.`}
        onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      <div className="card">
        <div className="card-header">
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Buscar agÃªncias..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(page, search)}>â†» Atualizar</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Nova AgÃªncia</button>
          </div>
        </div>
        {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ¢</div><div className="empty-text">Nenhuma agÃªncia encontrada</div><button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Criar AgÃªncia</button></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Nome</th><th>CNPJ</th><th>E-mail</th><th>Telefone</th><th>Status</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(ag => (
                  <tr key={ag.id}>
                    <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{ag.id}</td>
                    <td><strong>{ag.name}</strong></td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{ag.cnpj || "â€”"}</td>
                    <td style={{ color: "var(--muted)" }}>{ag.email || "â€”"}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{ag.phone || "â€”"}</td>
                    <td><span className={`badge ${ag.is_active ? "active" : "draft"}`}>{ag.is_active ? "Ativo" : "Inativo"}</span></td>
                    <td onClick={e => e.stopPropagation()}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(ag)} title="Editar">âœ</button>
                        <button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(ag)} title="Remover">ðŸ—‘</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={15} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// CLIENTS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function ClientForm({ initial = {}, onSave, onClose }) {
  const [allAgencies, setAllAgencies] = useState([]);
  const [form, setForm] = useState({
    agency_id: initial.agency_id ? String(initial.agency_id) : "",
    name:      initial.name      || "",
    cnpj:      initial.cnpj      || "",
    email:     initial.email     || "",
    phone:     initial.phone     || "",
    contact:   initial.contact   || "",
    address:   initial.address   || "",
    is_active: initial.is_active !== undefined ? initial.is_active : true,
  });
  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    fetchAll("/agencies/").then(items => setAllAgencies(items));
  }, []);

  const submit = async () => {
    if (!form.name?.trim() || form.name.trim().length < 2) { toast.error("Nome deve ter ao menos 2 caracteres"); return; }
    if (!form.agency_id) { toast.error("Selecione uma agÃªncia"); return; }
    setSaving(true);
    try {
      // Converte strings vazias em null para o Pydantic nÃ£o rejeitar com 422
      const body = {
        agency_id: Number(form.agency_id),
        name:      form.name.trim(),
        cnpj:      form.cnpj?.trim()    || null,
        email:     form.email?.trim()   || null,
        phone:     form.phone?.trim()   || null,
        contact:   form.contact?.trim() || null,
        address:   form.address?.trim() || null,
        is_active: form.is_active,
      };
      const result = initial.id
        ? await api.patch(`/clients/${initial.id}`, body)
        : await api.post("/clients/", body);
      toast.success(initial.id ? "Cliente atualizado!" : "Cliente criado!");
      onSave(result);
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setSaving(false);
  };

  return (
    <Modal title={initial.id ? "Editar Cliente" : "Novo Cliente"} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button></>}>
      <div className="form-grid form-grid-2">
        <div className="form-group full"><label>AgÃªncia *</label>
          <select value={form.agency_id} onChange={e => setForm(f => ({ ...f, agency_id: e.target.value }))}>
            <option value="">â€” Selecione uma agÃªncia â€”</option>
            {allAgencies.map(a => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
          </select>
        </div>
        <div className="form-group full"><label>Nome *</label><input value={form.name} onChange={set("name")} placeholder="Nome do cliente" /></div>
        <div className="form-group"><label>CNPJ</label><input value={form.cnpj} onChange={set("cnpj")} placeholder="00.000.000/0001-00" /></div>
        <div className="form-group"><label>Contato</label><input value={form.contact} onChange={set("contact")} placeholder="Nome do responsÃ¡vel" /></div>
        <div className="form-group"><label>E-mail</label><input value={form.email} onChange={set("email")} placeholder="email@cliente.com" /></div>
        <div className="form-group"><label>Telefone</label><input value={form.phone} onChange={set("phone")} placeholder="71 99999-0000" /></div>
        <div className="form-group full"><label>EndereÃ§o</label><input value={form.address} onChange={set("address")} placeholder="EndereÃ§o completo" /></div>
        <div className="form-group"><label>Status</label>
          <select value={form.is_active ? "1" : "0"} onChange={e => setForm(f => ({ ...f, is_active: e.target.value === "1" }))}>
            <option value="1">Ativo</option><option value="0">Inativo</option>
          </select>
        </div>
      </div>
    </Modal>
  );
}

function ClientsPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [agencies, setAgencies] = useState([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filterAgency, setFilterAgency] = useState("");
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchAll("/agencies/").then(items => setAgencies(items)); }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/clients/?page=${p}&per_page=15`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (filterAgency) url += `&agency_id=${filterAgency}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search, filterAgency]);

  useEffect(() => { load(1); }, [search, filterAgency]);
  useEffect(() => { load(page); }, [page]);

  const del = async cl => {
    const r = await api.delete(`/clients/${cl.id}`);
    if (r.message) { toast.success(r.message); load(1); } else toast.error(r.detail || "Erro");
    setConfirm(null);
  };

  const agencyName = id => agencies.find(a => a.id === id)?.name || `#${id}`;

  return (
    <div>
      {modal && <ClientForm initial={modal === "new" ? {} : modal}
        onClose={() => setModal(null)} onSave={() => { setModal(null); load(1); }} />}
      {confirm && <ConfirmModal msg={`Remover o cliente "${confirm.name}"?`}
        onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Buscar clientes..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select style={{ width: 180 }} value={filterAgency} onChange={e => { setFilterAgency(e.target.value); setPage(1); }}>
            <option value="">Todas as agÃªncias</option>
            {agencies.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Novo Cliente</button>
          </div>
        </div>
        {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ‘¤</div><div className="empty-text">Nenhum cliente encontrado</div></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Nome</th><th>AgÃªncia</th><th>Contato</th><th>E-mail</th><th>CNPJ</th><th>Status</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(cl => (
                  <tr key={cl.id}>
                    <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{cl.id}</td>
                    <td><strong>{cl.name}</strong></td>
                    <td style={{ color: "var(--muted)" }}>{agencyName(cl.agency_id)}</td>
                    <td>{cl.contact || "â€”"}</td>
                    <td style={{ color: "var(--muted)" }}>{cl.email || "â€”"}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{cl.cnpj || "â€”"}</td>
                    <td><span className={`badge ${cl.is_active ? "active" : "draft"}`}>{cl.is_active ? "Ativo" : "Inativo"}</span></td>
                    <td onClick={e => e.stopPropagation()}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(cl)}>âœ</button>
                        <button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(cl)}>ðŸ—‘</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={15} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// CAMPAIGNS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function CampaignForm({ initial = {}, onSave, onClose }) {
  // Busca prÃ³pria de dados â€” nÃ£o depende de props que podem chegar vazios
  const [allClients,  setAllClients]  = useState([]);
  const [allAgencies, setAllAgencies] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  const [form, setForm] = useState(() => ({
    name:             initial.name             || "",
    description:      initial.description      || "",
    status:           initial.status           || "draft",
    start_date:       initial.start_date       || "",
    end_date:         initial.end_date         || "",
    start_time:       (initial.start_time      || "06:00:00").substring(0, 5),
    end_time:         (initial.end_time        || "22:00:00").substring(0, 5),
    daily_insertions: initial.daily_insertions || 1,
    client_id:        initial.client_id  ? String(initial.client_id)  : "",
    agency_id:        initial.agency_id  ? String(initial.agency_id)  : "",
  }));

  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  // Carrega clientes e agÃªncias ao montar â€” usa o helper global que respeita o limite de 100/pÃ¡gina
  useEffect(() => {
    Promise.all([
      fetchAll("/clients/"),
      fetchAll("/agencies/"),
    ]).then(([cl, ag]) => {
      setAllClients(cl);
      setAllAgencies(ag);
      setLoadingData(false);
    }).catch(() => setLoadingData(false));
  }, []);

  // Clientes visÃ­veis: todos, ou filtrados pela agÃªncia escolhida
  const visibleClients = form.agency_id
    ? allClients.filter(c => String(c.agency_id) === form.agency_id)
    : allClients;

  // Quando troca de agÃªncia, zera o cliente se ele nÃ£o pertencer Ã  nova agÃªncia
  function handleAgencyChange(e) {
    const newAgency = e.target.value;
    const clientBelongs = allClients.find(
      c => String(c.id) === form.client_id && String(c.agency_id) === newAgency
    );
    setForm(f => ({
      ...f,
      agency_id: newAgency,
      client_id: (!newAgency || clientBelongs) ? f.client_id : "",
    }));
  }

  const submit = async () => {
    if (!form.name)       { toast.error("Nome Ã© obrigatÃ³rio");    return; }
    if (!form.client_id)  { toast.error("Selecione um cliente");  return; }
    if (!form.start_date) { toast.error("Data inÃ­cio obrigatÃ³ria"); return; }
    if (!form.end_date)   { toast.error("Data fim obrigatÃ³ria");    return; }
    if (form.end_date < form.start_date) { toast.error("Data fim deve ser â‰¥ data inÃ­cio"); return; }
    if (form.end_time <= form.start_time){ toast.error("Hora fim deve ser > hora inÃ­cio"); return; }

    setSaving(true);
    try {
      const body = {
        name:             form.name,
        description:      form.description || null,
        status:           form.status,
        client_id:        Number(form.client_id),
        agency_id:        form.agency_id ? Number(form.agency_id) : null,
        start_date:       form.start_date,
        end_date:         form.end_date,
        start_time:       form.start_time + ":00",
        end_time:         form.end_time   + ":00",
        daily_insertions: Number(form.daily_insertions),
      };
      const result = initial.id
        ? await api.patch(`/campaigns/${initial.id}`, body)
        : await api.post("/campaigns/", body);

      if (result.id) {
        toast.success(initial.id ? "Campanha atualizada!" : "Campanha criada!");
        onSave(result);
      } else {
        toast.error(result.detail || "Erro ao salvar");
      }
    } catch {
      toast.error("Erro de conexÃ£o com a API");
    }
    setSaving(false);
  };

  return (
    <Modal
      title={initial.id ? "Editar Campanha" : "Nova Campanha"}
      onClose={onClose}
      size="modal-lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving || loadingData}>
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </>
      }
    >
      {loadingData ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : (
        <div className="form-grid form-grid-2">

          {/* Nome */}
          <div className="form-group full">
            <label>Nome *</label>
            <input value={form.name} onChange={set("name")} placeholder="Nome da campanha" />
          </div>

          {/* AgÃªncia â€” vem primeiro para filtrar clientes */}
          <div className="form-group">
            <label>AgÃªncia</label>
            <select value={form.agency_id} onChange={handleAgencyChange}>
              <option value="">â€” Todas as agÃªncias â€”</option>
              {allAgencies.map(a => (
                <option key={a.id} value={String(a.id)}>{a.name}</option>
              ))}
            </select>
          </div>

          {/* Cliente filtrado */}
          <div className="form-group">
            <label>Cliente *</label>
            <select value={form.client_id} onChange={set("client_id")}>
              <option value="">â€” Selecione um cliente â€”</option>
              {visibleClients.map(c => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
            {form.agency_id && visibleClients.length === 0 && (
              <span style={{ fontSize: 11, color: "var(--warning)", marginTop: 4, display: "block" }}>
                âš  Nenhum cliente nesta agÃªncia
              </span>
            )}
            {!form.agency_id && (
              <span style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, display: "block" }}>
                Filtre por agÃªncia para restringir a lista
              </span>
            )}
          </div>

          {/* Datas */}
          <div className="form-group">
            <label>Data InÃ­cio *</label>
            <input type="date" value={form.start_date} onChange={set("start_date")} />
          </div>
          <div className="form-group">
            <label>Data Fim *</label>
            <input type="date" value={form.end_date} min={form.start_date} onChange={set("end_date")} />
          </div>

          {/* HorÃ¡rios */}
          <div className="form-group">
            <label>Hora InÃ­cio</label>
            <input type="time" value={form.start_time} onChange={set("start_time")} />
          </div>
          <div className="form-group">
            <label>Hora Fim</label>
            <input type="time" value={form.end_time} onChange={set("end_time")} />
          </div>

          {/* InserÃ§Ãµes e status */}
          <div className="form-group">
            <label>InserÃ§Ãµes por dia</label>
            <input type="number" min="1" max="9999" value={form.daily_insertions} onChange={set("daily_insertions")} />
          </div>
          <div className="form-group">
            <label>Status</label>
            <select value={form.status} onChange={set("status")}>
              <option value="draft">Rascunho</option>
              <option value="active">Ativo</option>
              <option value="paused">Pausado</option>
              <option value="finished">Encerrado</option>
            </select>
          </div>

          {/* DescriÃ§Ã£o */}
          <div className="form-group full">
            <label>DescriÃ§Ã£o</label>
            <textarea value={form.description} onChange={set("description")} placeholder="DescriÃ§Ã£o opcional..." />
          </div>

        </div>
      )}
    </Modal>
  );
}

function CampaignDetailModal({ campaign, clients = [], agencies = [], onClose, onUpdated }) {
  const [detail,     setDetail]     = useState(null);
  const [tab,        setTab]        = useState("info");
  const [insertForm, setInsertForm] = useState({ log_date: new Date().toISOString().split("T")[0], insertions: 1, notes: "" });
  const [uploading,  setUploading]  = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [preview,    setPreview]    = useState(null); // mÃ­dia sendo previsualizanda

  const load = useCallback(async () => {
    const r = await api.get(`/campaigns/${campaign.id}`).catch(() => null);
    if (r) setDetail(r);
  }, [campaign.id]);

  useEffect(() => { load(); }, [load]);

  const doUpload = async () => {
    if (!uploadFile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("campaign_id", campaign.id);
      fd.append("file", uploadFile);
      await api.upload("/media/upload", fd);
      toast.success("Arquivo enviado com sucesso!");
      setUploadFile(null); load();
    } catch(err) { toast.error(`Erro no upload: ${err.message}`); }
    setUploading(false);
  };

  const deleteMedia = async (m) => {
    try {
      await api.delete(`/media/${m.id}`);
      toast.success("MÃ­dia removida"); load();
    } catch(err) { toast.error(err.message); }
  };

  const addInsertion = async () => {
    try {
      await api.post("/insertions/", { ...insertForm, campaign_id: campaign.id, insertions: Number(insertForm.insertions) });
      toast.success("InserÃ§Ã£o registrada!"); load(); onUpdated();
    } catch(err) { toast.error(`Erro: ${err.message}`); }
  };

  // â”€â”€ Exportar relatÃ³rio â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const downloadReport = async (format) => {
    try {
      const token = window._mediaos_token || "";
      const res   = await fetch(`${API_BASE}/reports/insertions/campaign/${campaign.id}?format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement("a");
      a.href     = url;
      a.download = `relatorio_campanha_${campaign.id}.${format}`;
      a.click(); URL.revokeObjectURL(url);
      toast.success(`RelatÃ³rio ${format.toUpperCase()} baixado!`);
    } catch(err) { toast.error(`Erro: ${err.message}`); }
  };

  // â”€â”€ Exportar CSV de inserÃ§Ãµes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const exportCSV = () => {
    const rows   = (detail?.insertions || []);
    if (!rows.length) { toast.error("Sem inserÃ§Ãµes para exportar"); return; }
    const header = "Data,InserÃ§Ãµes,Notas\n";
    const csv    = rows.map(r => `${r.log_date},${r.insertions},"${r.notes || ""}"`).join("\n");
    const blob   = new Blob([header + csv], { type: "text/csv" });
    const url    = URL.createObjectURL(blob);
    const a      = document.createElement("a");
    a.href       = url;
    a.download   = `insercoes_campanha_${campaign.id}.csv`;
    a.click(); URL.revokeObjectURL(url);
    toast.success("CSV exportado!");
  };

  const API_BASE_URL = API_BASE.replace("/api/v1", "");
  const mediaUrl = (m) => {
    const sub = m.media_type === "video" ? "videos" : "images";
    return `${API_BASE_URL}/uploads/${sub}/${m.stored_name}`;
  };

  const statusColors = { active: "var(--success)", draft: "var(--muted)", paused: "var(--warning)", finished: "var(--danger)" };

  return (
    <Modal title={detail?.name || campaign.name} onClose={onClose} size="modal-lg"
      footer={
        <div style={{ display: "flex", gap: 8, width: "100%", alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-ghost btn-sm" onClick={() => downloadReport("pdf")} title="Baixar PDF">ðŸ“„ PDF</button>
          <button className="btn btn-ghost btn-sm" onClick={() => downloadReport("xlsx")} title="Baixar Excel">ðŸ“Š Excel</button>
          <button className="btn btn-ghost btn-sm" onClick={exportCSV} title="Exportar CSV de inserÃ§Ãµes">â¬‡ CSV</button>
          <div style={{ flex: 1 }} />
          <button className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
      }>

      {/* Preview modal */}
      {preview && (
        <div style={{ position: "fixed", inset: 0, background: "#00000090", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setPreview(null)}>
          <div style={{ maxWidth: "90vw", maxHeight: "85vh", position: "relative" }} onClick={e => e.stopPropagation()}>
            <button onClick={() => setPreview(null)}
              style={{ position: "absolute", top: -36, right: 0, background: "none", border: "none", color: "#fff", fontSize: 24, cursor: "pointer" }}>âœ•</button>
            {preview.media_type === "video"
              ? <video src={mediaUrl(preview)} controls autoPlay style={{ maxWidth: "90vw", maxHeight: "80vh", borderRadius: 8 }} />
              : <img src={mediaUrl(preview)} alt={preview.original_name} style={{ maxWidth: "90vw", maxHeight: "80vh", borderRadius: 8, objectFit: "contain" }} />
            }
            <div style={{ textAlign: "center", color: "#fff", marginTop: 8, fontSize: 13 }}>{preview.original_name}</div>
          </div>
        </div>
      )}

      <div className="tabs">
        {[["info","ðŸ“‹ Info"],["media",`ðŸŽ¬ MÃ­dias (${detail?.media_files?.length||0})`],["insertions",`ðŸ“Š InserÃ§Ãµes (${detail?.insertions?.length||0})`]].map(([k,l]) => (
          <div key={k} className={`tab ${tab===k?"active":""}`} onClick={() => setTab(k)}>{l}</div>
        ))}
      </div>

      {!detail ? <div className="loading-center"><div className="spinner"/></div> : (
        <>
          {/* â”€â”€ INFO TAB â”€â”€ */}
          {tab === "info" && (
            <div>
              <div className="detail-row"><span className="detail-key">Status</span>
                <span style={{ color: statusColors[detail.status], fontWeight: 600 }}>{detail.status?.toUpperCase()}</span></div>
              <div className="detail-row"><span className="detail-key">Cliente</span>
                <span className="detail-val">{clients.find(c => String(c.id)===String(detail.client_id))?.name||`#${detail.client_id}`}</span></div>
              <div className="detail-row"><span className="detail-key">AgÃªncia</span>
                <span className="detail-val">{detail.agency_id?(agencies.find(a=>String(a.id)===String(detail.agency_id))?.name||`#${detail.agency_id}`):"â€”"}</span></div>
              <div className="detail-row"><span className="detail-key">PerÃ­odo</span>
                <span className="detail-val">{fmt.date(detail.start_date)} â†’ {fmt.date(detail.end_date)}</span></div>
              <div className="detail-row"><span className="detail-key">Janela</span>
                <span className="detail-val">{detail.start_time?.substring(0,5)} â†’ {detail.end_time?.substring(0,5)}</span></div>
              <div className="detail-row"><span className="detail-key">InserÃ§Ãµes/dia</span>
                <span style={{ fontFamily: "'Syne',sans-serif", fontWeight: 900, fontSize: 24, color: "var(--accent)" }}>{detail.daily_insertions}Ã—</span></div>
              {detail.description && <div className="detail-row"><span className="detail-key">DescriÃ§Ã£o</span>
                <span className="detail-val" style={{ color: "var(--muted)" }}>{detail.description}</span></div>}

              {/* GrÃ¡fico de inserÃ§Ãµes da campanha */}
              {detail.insertions?.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "var(--muted)", letterSpacing: 1, marginBottom: 8 }}>HISTÃ“RICO DE INSERÃ‡Ã•ES</div>
                  <ResponsiveContainer width="100%" height={160}>
                    <BarChart data={[...detail.insertions].sort((a,b)=>a.log_date>b.log_date?1:-1).slice(-14).map(i=>({ date: i.log_date?.substring(5), ins: i.insertions }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 9, fill: "var(--muted)", fontFamily: "'DM Mono',monospace" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border2)", fontSize: 11 }} formatter={v=>[v,"InserÃ§Ãµes"]} />
                      <Bar dataKey="ins" fill="var(--accent)" radius={[3,3,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* â”€â”€ MÃDIAS TAB â”€â”€ */}
          {tab === "media" && (
            <div>
              <div style={{ display: "flex", gap: 10, marginBottom: 14, alignItems: "center", flexWrap: "wrap" }}>
                <input type="file" accept=".jpg,.jpeg,.png,.mp4,.mov,.avi"
                  onChange={e => setUploadFile(e.target.files[0])}
                  style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, flex: 1 }} />
                <button className="btn btn-primary btn-sm" onClick={doUpload} disabled={!uploadFile || uploading}>
                  {uploading ? "Enviando..." : "â¬† Upload"}
                </button>
              </div>
              {!detail.media_files?.length ? (
                <div className="empty-state"><div className="empty-icon">ðŸŽ¬</div><div className="empty-text">Nenhum arquivo ainda</div></div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: 10 }}>
                  {detail.media_files.map(m => (
                    <div key={m.id} style={{ background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden", position: "relative" }}>
                      {/* Preview inline â€” clicÃ¡vel */}
                      <div onClick={() => setPreview(m)} style={{ cursor: "pointer", height: 100, background: "#000", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                        {m.media_type === "video"
                          ? <video src={mediaUrl(m)} style={{ width: "100%", height: "100%", objectFit: "cover" }} muted />
                          : <img src={mediaUrl(m)} alt={m.original_name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        }
                        <div style={{ position: "absolute", inset: 0, background: "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <span style={{ background: "#00000080", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, opacity: 0, transition: "opacity .2s" }}
                            className="preview-play-btn">â–¶</span>
                        </div>
                      </div>
                      <div style={{ padding: "8px 10px" }}>
                        <div style={{ fontSize: 11, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.original_name}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: "var(--muted)", marginTop: 3 }}>
                          {m.media_type?.toUpperCase()}{m.resolution ? ` Â· ${m.resolution}` : ""}{m.file_size_bytes ? ` Â· ${(m.file_size_bytes/1048576).toFixed(1)}MB` : ""}
                        </div>
                        <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
                          <button className="btn btn-ghost btn-sm" style={{ flex: 1, fontSize: 10, padding: "3px 0" }} onClick={() => setPreview(m)}>ðŸ‘</button>
                          <button className="btn btn-danger btn-sm" style={{ flex: 1, fontSize: 10, padding: "3px 0" }} onClick={() => deleteMedia(m)}>ðŸ—‘</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* â”€â”€ INSERÃ‡Ã•ES TAB â”€â”€ */}
          {tab === "insertions" && (
            <div>
              <div style={{ display: "flex", gap: 10, marginBottom: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Data</label>
                  <input type="date" value={insertForm.log_date} onChange={e => setInsertForm(f => ({ ...f, log_date: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0, width: 100 }}>
                  <label>Qtd.</label>
                  <input type="number" min="1" value={insertForm.insertions} onChange={e => setInsertForm(f => ({ ...f, insertions: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0, flex: 1 }}>
                  <label>Notas</label>
                  <input value={insertForm.notes} onChange={e => setInsertForm(f => ({ ...f, notes: e.target.value }))} placeholder="Opcional" />
                </div>
                <button className="btn btn-primary btn-sm" onClick={addInsertion}>+ Registrar</button>
              </div>
              {!detail.insertions?.length ? (
                <div className="empty-state"><div className="empty-icon">ðŸ“Š</div><div className="empty-text">Nenhuma inserÃ§Ã£o registrada</div></div>
              ) : (
                <div className="table-wrapper" style={{ maxHeight: 320, overflowY: "auto" }}>
                  <table>
                    <thead><tr><th>Data</th><th>InserÃ§Ãµes</th><th>Meta</th><th>%</th><th>Notas</th></tr></thead>
                    <tbody>
                      {[...detail.insertions].sort((a,b)=>b.log_date>a.log_date?1:-1).map(ins => {
                        const pct = detail.daily_insertions > 0 ? Math.round((ins.insertions/detail.daily_insertions)*100) : null;
                        return (
                          <tr key={ins.id}>
                            <td style={{ fontFamily: "'DM Mono',monospace", fontSize: 12 }}>{fmt.date(ins.log_date)}</td>
                            <td style={{ fontFamily: "'Syne',sans-serif", fontWeight: 800, fontSize: 20, color: "var(--accent)", textAlign: "center" }}>{ins.insertions}</td>
                            <td style={{ color: "var(--muted)", textAlign: "center" }}>{detail.daily_insertions}</td>
                            <td style={{ textAlign: "center" }}>
                              {pct !== null && <span style={{ color: pct >= 100 ? "var(--success)" : pct >= 60 ? "var(--warning)" : "var(--danger)", fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{pct}%</span>}
                            </td>
                            <td style={{ color: "var(--muted)", fontSize: 12 }}>{ins.notes || "â€”"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function CampaignsPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [clients, setClients] = useState([]);
  const [agencies, setAgencies] = useState([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [filterActiveOn, setFilterActiveOn] = useState(""); // â† filtro data ativa
  const [modal, setModal] = useState(null);
  const [detailModal, setDetailModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAll("/clients/").then(items => setClients(items));
    fetchAll("/agencies/").then(items => setAgencies(items));
  }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/campaigns/?page=${p}&per_page=15`;
    if (search)        url += `&search=${encodeURIComponent(search)}`;
    if (filterStatus)  url += `&status=${filterStatus}`;
    if (filterClient)  url += `&client_id=${filterClient}`;
    if (filterActiveOn)url += `&active_on=${filterActiveOn}`; // â† novo
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search, filterStatus, filterClient, filterActiveOn]);

  useEffect(() => { load(1); }, [search, filterStatus, filterClient, filterActiveOn]);
  useEffect(() => { load(page); }, [page]);

  const del = async c => {
    const r = await api.delete(`/campaigns/${c.id}`);
    if (r.message) { toast.success(r.message); load(1); } else toast.error(r.detail || "Erro");
    setConfirm(null);
  };

  const clientName = id => clients.find(c => String(c.id) === String(id))?.name || `#${id}`;

  return (
    <div>
      {modal && <CampaignForm initial={modal === "new" ? {} : modal}
        onClose={() => setModal(null)} onSave={() => { setModal(null); load(1); }} />}
      {detailModal && <CampaignDetailModal campaign={detailModal} clients={clients} agencies={agencies} onClose={() => setDetailModal(null)} onUpdated={() => load(page)} />}
      {confirm && <ConfirmModal msg={`Remover campanha "${confirm.name}"? MÃ­dias e inserÃ§Ãµes tambÃ©m serÃ£o removidas.`}
        onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Buscar campanhas..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select style={{ width: 160 }} value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            <option value="draft">Rascunho</option><option value="active">Ativo</option>
            <option value="paused">Pausado</option><option value="finished">Encerrado</option>
          </select>
          <select style={{ width: 180 }} value={filterClient} onChange={e => { setFilterClient(e.target.value); setPage(1); }}>
            <option value="">Todos os clientes</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {/* â† Filtro por data ativa */}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <label style={{ fontSize: 11, color: "var(--muted)", fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" }}>Ativa em:</label>
            <input type="date" value={filterActiveOn}
              onChange={e => { setFilterActiveOn(e.target.value); setPage(1); }}
              style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }} />
            {filterActiveOn && <button className="btn btn-ghost btn-sm" onClick={() => setFilterActiveOn("")} title="Limpar filtro de data">âœ•</button>}
          </div>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Nova Campanha</button>
          </div>
        </div>

        {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ“¢</div><div className="empty-text">Nenhuma campanha encontrada</div><button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Criar Campanha</button></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Campanha</th><th>Cliente</th><th>PerÃ­odo</th><th>Janela</th><th>InserÃ§Ãµes/dia</th><th>Status</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(c => (
                  <tr key={c.id} onClick={() => setDetailModal(c)}>
                    <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{c.id}</td>
                    <td><strong>{c.name}</strong></td>
                    <td style={{ color: "var(--muted)" }}>{clientName(c.client_id)}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>{fmt.date(c.start_date)}<br />{fmt.date(c.end_date)}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11 }}>{c.start_time?.substring(0,5)} â†’ {c.end_time?.substring(0,5)}</td>
                    <td style={{ textAlign: "center" }}>
                      <span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 20, color: "var(--accent)" }}>{c.daily_insertions}</span>
                      <span style={{ fontSize: 10, color: "var(--muted)", display: "block" }}>por dia</span>
                    </td>
                    <td><StatusBadge status={c.status} /></td>
                    <td onClick={e => e.stopPropagation()}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setDetailModal(c)} title="Ver detalhes">ðŸ‘</button>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(c)} title="Editar">âœ</button>
                        <button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(c)} title="Remover">ðŸ—‘</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={15} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// MEDIA PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function MediaPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [campaigns, setCampaigns] = useState([]);
  const [page, setPage] = useState(1);
  const [filterType, setFilterType] = useState("");
  const [filterCampaign, setFilterCampaign] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null);
  const [selectedMedia, setSelectedMedia] = useState(null);

  useEffect(() => { fetchAll("/campaigns/").then(items => setCampaigns(items)); }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/media/?page=${p}&per_page=24`;
    if (filterType) url += `&media_type=${filterType}`;
    if (filterCampaign) url += `&campaign_id=${filterCampaign}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, filterType, filterCampaign]);

  useEffect(() => { load(1); }, [filterType, filterCampaign]);
  useEffect(() => { load(page); }, [page]);

  const del = async m => {
    const r = await api.delete(`/media/${m.id}`);
    if (r.message) { toast.success(r.message); load(page); } else toast.error(r.detail || "Erro");
    setConfirm(null);
  };

  const campaignName = id => campaigns.find(c => c.id === id)?.name || `Campanha #${id}`;

  return (
    <div>
      {confirm && <ConfirmModal msg={`Remover o arquivo "${confirm.original_name}"?`}
        onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}
      {selectedMedia && (
        <Modal title={selectedMedia.original_name} onClose={() => setSelectedMedia(null)}
          footer={<><a href={`${API_BASE}/media/${selectedMedia.id}/download`} className="btn btn-primary" target="_blank" rel="noreferrer">â¬‡ Baixar</a><button className="btn btn-ghost" onClick={() => setSelectedMedia(null)}>Fechar</button></>}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
            <div style={{ fontSize: 80, lineHeight: 1 }}>{selectedMedia.media_type === "video" ? "ðŸŽ¬" : "ðŸ–¼"}</div>
          </div>
          <div className="detail-row"><span className="detail-key">Tipo</span><span className="detail-val"><span className={`badge ${selectedMedia.media_type}`}>{selectedMedia.media_type === "video" ? "VÃ­deo" : "Imagem"}</span></span></div>
          <div className="detail-row"><span className="detail-key">Campanha</span><span className="detail-val">{campaignName(selectedMedia.campaign_id)}</span></div>
          <div className="detail-row"><span className="detail-key">MIME</span><span className="detail-val" style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{selectedMedia.mime_type || "â€”"}</span></div>
          <div className="detail-row"><span className="detail-key">Tamanho</span><span className="detail-val">{fmt.size(selectedMedia.file_size_bytes)}</span></div>
          <div className="detail-row"><span className="detail-key">DimensÃµes</span><span className="detail-val" style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{selectedMedia.width && selectedMedia.height ? `${selectedMedia.width} Ã— ${selectedMedia.height} px` : "â€”"}</span></div>
          {selectedMedia.resolution && <div className="detail-row"><span className="detail-key">ResoluÃ§Ã£o</span><span className="detail-val">{RES_LABELS[selectedMedia.resolution] || selectedMedia.resolution}</span></div>}
          {selectedMedia.duration_seconds && <div className="detail-row"><span className="detail-key">DuraÃ§Ã£o</span><span className="detail-val" style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{Math.floor(selectedMedia.duration_seconds / 60)}m {Math.round(selectedMedia.duration_seconds % 60)}s</span></div>}
          {selectedMedia.fps && <div className="detail-row"><span className="detail-key">FPS</span><span className="detail-val" style={{ fontFamily: "'DM Mono', monospace" }}>{selectedMedia.fps}</span></div>}
          {selectedMedia.codec && <div className="detail-row"><span className="detail-key">Codec</span><span className="detail-val" style={{ fontFamily: "'DM Mono', monospace" }}>{selectedMedia.codec}</span></div>}
        </Modal>
      )}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <select style={{ width: 160 }} value={filterType} onChange={e => { setFilterType(e.target.value); setPage(1); }}>
            <option value="">Todos os tipos</option>
            <option value="image">Imagens</option>
            <option value="video">VÃ­deos</option>
          </select>
          <select style={{ width: 200 }} value={filterCampaign} onChange={e => { setFilterCampaign(e.target.value); setPage(1); }}>
            <option value="">Todas as campanhas</option>
            {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="topbar-actions">
            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>{data.total} arquivos</span>
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
          </div>
        </div>

        <div style={{ padding: 24 }}>
          {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
            <div className="empty-state"><div className="empty-icon">ðŸŽ¬</div><div className="empty-text">Nenhum arquivo encontrado.<br />FaÃ§a upload nas campanhas.</div></div>
          ) : (
            <div className="media-grid">
              {data.items.map(m => (
                <div key={m.id} className="media-thumb" onClick={() => setSelectedMedia(m)}>
                  <div className="media-thumb-img">{m.media_type === "video" ? "ðŸŽ¬" : "ðŸ–¼"}</div>
                  <button className="media-thumb-del" onClick={e => { e.stopPropagation(); setConfirm(m); }}>Ã—</button>
                  <div className="media-thumb-info">
                    <div className="media-thumb-name" title={m.original_name}>{m.original_name}</div>
                    <div className="media-thumb-meta">
                      {m.width && m.height ? `${m.width}Ã—${m.height}` : ""}
                      {m.file_size_bytes ? ` Â· ${fmt.size(m.file_size_bytes)}` : ""}
                    </div>
                    <div className="media-thumb-meta" style={{ marginTop: 4 }}>
                      <span className={`badge ${m.media_type}`}>{m.media_type === "video" ? "VÃ­deo" : "Imagem"}</span>
                      {m.resolution && <span style={{ marginLeft: 4, fontSize: 10 }}>{m.resolution}</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} perPage={24} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// INSERTIONS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// TRANSCODING PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function TranscodingPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [page, setPage] = useState(1);
  const [filterProfile, setFilterProfile] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterCampaign, setFilterCampaign] = useState("");
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState(null);
  const [retryLoading, setRetryLoading] = useState(null);

  useEffect(() => { fetchAll("/campaigns/").then(items => setCampaigns(items)); }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/media/transcodes?page=${p}&per_page=20`;
    if (filterProfile) url += `&profile=${encodeURIComponent(filterProfile)}`;
    if (filterStatus) url += `&status=${filterStatus}`;
    if (filterCampaign) url += `&campaign_id=${filterCampaign}`;
    const r = await api.get(url).catch(() => ({ items: [], total: 0, pages: 1 }));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, filterProfile, filterStatus, filterCampaign]);

  useEffect(() => { load(1); }, [filterProfile, filterStatus, filterCampaign]);
  useEffect(() => { load(page); }, [page]);

  const handleRetry = async (mediaId) => {
    setRetryLoading(mediaId);
    try {
      const r = await api.post(`/media/${mediaId}/transcodes/retry`);
      toast.success(r.message || "Jobs reencaminhados");
      load(page);
    } catch (e) {
      toast.error(e.message || "Erro ao reencaminhar");
    } finally {
      setRetryLoading(null);
    }
  };

  const handleDownload = (transcodeId, outputName, isThumbnail) => {
    const url = `${API_BASE}/media/transcode/${transcodeId}/file`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const getStatusBadgeClass = (status) => {
    const map = {
      pending: "draft",
      queued: "draft",
      running: "active",
      completed: "active",
      failed: "danger",
    };
    return map[status] || "draft";
  };

  const getStatusLabel = (status) => {
    const map = {
      pending: "Pendente",
      queued: "Na Fila",
      running: "Processando",
      completed: "ConcluÃ­do",
      failed: "Falhou",
    };
    return map[status] || status;
  };

  const getProfileIcon = (profile) => {
    if (profile === "thumbnail") return "ðŸ–¼ï¸";
    if (profile.includes("4K") || profile.includes("2160")) return "ðŸ“º";
    if (profile.includes("1440") || profile.includes("QHD")) return "ðŸ“º";
    if (profile.includes("1080")) return "ðŸ“º";
    if (profile.includes("720")) return "ðŸ“º";
    if (profile.includes("480")) return "ðŸ“º";
    return "ðŸ“¼";
  };

  return (
    <div>
      {selectedJob && (
        <Modal title={`Job #${selectedJob.id} â€” ${selectedJob.profile}`} onClose={() => setSelectedJob(null)} size="modal-lg"
          footer={<><button className="btn btn-ghost" onClick={() => setSelectedJob(null)}>Fechar</button></>}>
          <div className="detail-row"><span className="detail-key">ID</span><span className="detail-val" style={{fontFamily:"'DM Mono',monospace"}}>#{selectedJob.id}</span></div>
          <div className="detail-row"><span className="detail-key">Perfil</span><span className="detail-val"><span className={`badge ${getStatusBadgeClass(selectedJob.profile)}`}>{getProfileIcon(selectedJob.profile)} {selectedJob.profile}</span></span></div>
          <div className="detail-row"><span className="detail-key">Status</span><span className="detail-val"><span className={`badge ${getStatusBadgeClass(selectedJob.status)}`}>{getStatusLabel(selectedJob.status)}</span></span></div>
          {selectedJob.progress !== undefined && <div className="detail-row"><span className="detail-key">Progresso</span><span className="detail-val"><div style={{width:"200px",height:8,background:"var(--bg3)",borderRadius:4,overflow:"hidden"}}><div style={{width:`${Math.min(100,selectedJob.progress)}%`,height:"100%",background:selectedJob.status==="failed"?"var(--danger)":selectedJob.status==="completed"?"var(--success)":"var(--accent)",transition:"width 0.3s"}}/></div> {selectedJob.progress}%</span></div>}
          {selectedJob.width && selectedJob.height && <div className="detail-row"><span className="detail-key">DimensÃµes</span><span className="detail-val" style={{fontFamily:"'DM Mono',monospace"}}>{selectedJob.width} Ã— {selectedJob.height} px</span></div>}
          {selectedJob.bitrate_kbps && <div className="detail-row"><span className="detail-key">Bitrate</span><span className="detail-val" style={{fontFamily:"'DM Mono',monospace"}}>{selectedJob.bitrate_kbps} kbps</span></div>}
          {selectedJob.file_size_bytes && <div className="detail-row"><span className="detail-key">Tamanho</span><span className="detail-val">{fmt.size(selectedJob.file_size_bytes)}</span></div>}
          {selectedJob.duration_seconds && <div className="detail-row"><span className="detail-key">DuraÃ§Ã£o</span><span className="detail-val" style={{fontFamily:"'DM Mono',monospace"}}>{selectedJob.duration_seconds.toFixed(1)}s</span></div>}
          {selectedJob.started_at && <div className="detail-row"><span className="detail-key">Iniciado em</span><span className="detail-val">{fmt.date(selectedJob.started_at)} {new Date(selectedJob.started_at).toLocaleTimeString("pt-BR")}</span></div>}
          {selectedJob.completed_at && <div className="detail-row"><span className="detail-key">Finalizado em</span><span className="detail-val">{fmt.date(selectedJob.completed_at)} {new Date(selectedJob.completed_at).toLocaleTimeString("pt-BR")}</span></div>}
          {selectedJob.error_message && <div className="detail-row"><span className="detail-key">Erro</span><span className="detail-val" style={{color:"var(--danger)",maxWidth:"100%"}}>{selectedJob.error_message}</span></div>}
          {selectedJob.media_file_id && <div className="detail-row"><span className="detail-key">MÃ­dia ID</span><span className="detail-val">#{selectedJob.media_file_id}</span></div>}
          {selectedJob.status === "completed" && selectedJob.id && (
            <div style={{marginTop:16,display:"flex",gap:8}}>
              <button className="btn btn-primary" onClick={() => handleDownload(selectedJob.id, selectedJob.output_name, selectedJob.profile==="thumbnail")}>
                {selectedJob.profile === "thumbnail" ? "ðŸ–¼ï¸ Baixar Thumbnail" : "ðŸ“¼ Baixar VÃ­deo"}
              </button>
            </div>
          )}
        </Modal>
      )}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <select style={{ width: 200 }} value={filterProfile} onChange={e => { setFilterProfile(e.target.value); setPage(1); }}>
            <option value="">Todos os perfis</option>
            <option value="thumbnail">Thumbnail</option>
            <option value="480p">480p</option>
            <option value="720p">720p</option>
            <option value="1080p">1080p</option>
            <option value="1440p">1440p</option>
            <option value="4K">4K</option>
          </select>
          <select style={{ width: 160 }} value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            <option value="pending">Pendente</option>
            <option value="queued">Na Fila</option>
            <option value="running">Processando</option>
            <option value="completed">ConcluÃ­do</option>
            <option value="failed">Falhou</option>
          </select>
          <select style={{ width: 220 }} value={filterCampaign} onChange={e => { setFilterCampaign(e.target.value); setPage(1); }}>
            <option value="">Todas as campanhas</option>
            {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="topbar-actions">
            <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>{data.total} jobs</span>
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
          </div>
        </div>

        <div style={{ padding: 24 }}>
          {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
            <div className="empty-state"><div className="empty-icon">âš™ï¸</div><div className="empty-text">Nenhum job de transcoding encontrado.</div></div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)", color: "var(--muted)" }}>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>ID</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>MÃ­dia</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>Perfil</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>Status</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>Progresso</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>DimensÃµes</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>Tamanho</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>Iniciado</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>ConcluÃ­do</th>
                    <th style={{ padding: "12px 16px", fontWeight: 600 }}>AÃ§Ãµes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(job => (
                    <tr key={job.id} style={{ borderBottom: "1px solid var(--border)", cursor: "pointer" }} onClick={() => setSelectedJob(job)}>
                      <td style={{ padding: "12px 16px", fontFamily: "'DM Mono',monospace", fontSize: 12 }}>#{job.id}</td>
                      <td style={{ padding: "12px 16px", maxWidth: 200 }}>
                        <div style={{ fontWeight: 500 }}>{job.media_file_name || `MÃ­dia #${job.media_file_id}`}</div>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>Campanha: {job.campaign_name || "â€”"}</div>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span className={`badge ${getStatusBadgeClass(job.profile)}`}>
                          {getProfileIcon(job.profile)} {job.profile}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span className={`badge ${getStatusBadgeClass(job.status)}`}>
                          {getStatusLabel(job.status)}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px", width: 140 }}>
                        {job.status === "running" && job.progress !== undefined ? (
                          <div style={{ height: 8, background: "var(--bg3)", borderRadius: 4, overflow: "hidden" }}>
                            <div style={{ width: `${Math.min(100,job.progress)}%`, height: "100%", background: "var(--accent)", transition: "width 0.3s" }} />
                          </div>
                        ) : job.status === "completed" ? (
                          <div style={{ height: 8, background: "var(--success)", borderRadius: 4 }} />
                        ) : job.status === "failed" ? (
                          <div style={{ height: 8, background: "var(--danger)", borderRadius: 4 }} />
                        ) : (
                          <span style={{ color: "var(--muted)" }}>â€”</span>
                        )}
                        {job.progress !== undefined && job.status !== "pending" && job.status !== "queued" && (
                          <span style={{ marginLeft: 8, fontFamily: "'DM Mono',monospace", fontSize: 11 }}>{job.progress}%</span>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px", fontFamily: "'DM Mono',monospace", fontSize: 12 }}>
                        {job.width && job.height ? `${job.width}Ã—${job.height}` : "â€”"}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        {job.file_size_bytes ? fmt.size(job.file_size_bytes) : "â€”"}
                      </td>
                      <td style={{ padding: "12px 16px", fontSize: 12 }}>
                        {job.started_at ? `${fmt.date(job.started_at)} ${new Date(job.started_at).toLocaleTimeString("pt-BR")}` : "â€”"}
                      </td>
                      <td style={{ padding: "12px 16px", fontSize: 12 }}>
                        {job.completed_at ? `${fmt.date(job.completed_at)} ${new Date(job.completed_at).toLocaleTimeString("pt-BR")}` : "â€”"}
                      </td>
                      <td style={{ padding: "12px 16px", display: "flex", gap: 6 }}>
                        {job.status === "completed" && job.id && (
                          <button className="btn btn-primary btn-sm" onClick={e => { e.stopPropagation(); handleDownload(job.id, job.output_name, job.profile === "thumbnail"); }}>
                            {job.profile === "thumbnail" ? "ðŸ–¼ï¸" : "ðŸ“¼"}
                          </button>
                        )}
                        {job.status === "failed" && job.media_file_id && (
                          <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); handleRetry(job.media_file_id); }} disabled={retryLoading === job.media_file_id}>
                            {retryLoading === job.media_file_id ? "â³" : "ðŸ”"}
                          </button>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); setSelectedJob(job); }}>ðŸ‘</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={setPage} />
      </div>
    </div>
  );
}

function InsertionsPage() {
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [campaigns, setCampaigns] = useState([]);
  const [page, setPage] = useState(1);
  const [filterCampaign, setFilterCampaign] = useState("");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => { fetchAll("/campaigns/").then(items => setCampaigns(items)); }, []);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/insertions/?page=${p}&per_page=20`;
    if (filterCampaign) url += `&campaign_id=${filterCampaign}`;
    if (dateStart) url += `&start_date=${dateStart}`;
    if (dateEnd) url += `&end_date=${dateEnd}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });

    if (filterCampaign) {
      let su = `/insertions/summary/${filterCampaign}?`;
      if (dateStart) su += `start_date=${dateStart}&`;
      if (dateEnd) su += `end_date=${dateEnd}`;
      api.get(su).then(setSummary).catch(() => {});
    } else setSummary(null);

    setLoading(false);
  }, [page, filterCampaign, dateStart, dateEnd]);

  useEffect(() => { load(1); }, [filterCampaign, dateStart, dateEnd]);
  useEffect(() => { load(page); }, [page]);

  const del = async ins => {
    const r = await api.delete(`/insertions/${ins.id}`);
    if (r.message) { toast.success(r.message); load(page); } else toast.error(r.detail || "Erro");
    setConfirm(null);
  };

  const campaignName = id => campaigns.find(c => c.id === id)?.name || `#${id}`;

  return (
    <div>
      {confirm && <ConfirmModal msg="Remover este log de inserÃ§Ã£o?" onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      {summary && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { l: "Total InserÃ§Ãµes", v: fmt.num(summary.total_insertions), color: "var(--accent)" },
            { l: "Dias Logados", v: summary.days_logged },
            { l: "MÃ©dia/Dia", v: summary.avg_daily_insertions?.toFixed(1) },
            { l: "MÃ¡ximo/Dia", v: summary.max_daily_insertions },
            { l: "MÃ­nimo/Dia", v: summary.min_daily_insertions },
          ].map(s => (
            <div key={s.l} style={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "16px 18px" }}>
              <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 }}>{s.l}</div>
              <div style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 26, color: s.color || "var(--text)" }}>{s.v || "0"}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <select style={{ width: 200 }} value={filterCampaign} onChange={e => { setFilterCampaign(e.target.value); setPage(1); }}>
            <option value="">Todas as campanhas</option>
            {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="date" style={{ width: 160 }} value={dateStart} onChange={e => { setDateStart(e.target.value); setPage(1); }} title="Data inÃ­cio" />
          <input type="date" style={{ width: 160 }} value={dateEnd} onChange={e => { setDateEnd(e.target.value); setPage(1); }} title="Data fim" />
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilterCampaign(""); setDateStart(""); setDateEnd(""); setPage(1); }}>Limpar</button>
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
          </div>
        </div>

        {loading ? <div className="loading-center"><div className="spinner" /></div> : data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ“Š</div><div className="empty-text">Nenhum log de inserÃ§Ã£o encontrado</div></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Campanha</th><th>Data</th><th>InserÃ§Ãµes</th><th>Notas</th><th>Criado em</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(ins => (
                  <tr key={ins.id}>
                    <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{ins.id}</td>
                    <td style={{ color: "var(--muted)" }}>{campaignName(ins.campaign_id)}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{fmt.date(ins.log_date)}</td>
                    <td><span style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 22, color: "var(--accent)" }}>{ins.insertions}</span></td>
                    <td style={{ color: "var(--muted)" }}>{ins.notes || "â€”"}</td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>{fmt.date(ins.created_at)}</td>
                    <td><button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(ins)} title="Remover">ðŸ—‘</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// SETTINGS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function SettingsPage({ apiBase, setApiBase }) {
  const [tmp, setTmp] = useState(apiBase);
  const [status, setStatus] = useState(null);

  const test = async () => {
    setStatus("testing");
    try {
      const r = await fetch(tmp.replace("/api/v1", "") + "/health");
      const d = await r.json();
      if (d.status === "ok") { setStatus("ok"); toast.success("ConexÃ£o bem-sucedida!"); }
      else setStatus("err");
    } catch { setStatus("err"); toast.error("NÃ£o foi possÃ­vel conectar"); }
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <div className="card">
        <div className="card-header"><span className="card-title">âš™ ConfiguraÃ§Ãµes da API</span></div>
        <div className="card-body">
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>URL Base da API</label>
            <input value={tmp} onChange={e => setTmp(e.target.value)} placeholder="http://localhost:8000/api/v1" />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-ghost" onClick={test}>ðŸ”Œ Testar ConexÃ£o</button>
            <button className="btn btn-primary" onClick={() => { setApiBase(tmp); toast.success("URL salva!"); }}>Salvar</button>
          </div>
          {status === "ok" && <div style={{ marginTop: 12, color: "var(--success)", fontFamily: "'DM Mono', monospace", fontSize: 12 }}>â— API online e respondendo</div>}
          {status === "err" && <div style={{ marginTop: 12, color: "var(--danger)", fontFamily: "'DM Mono', monospace", fontSize: 12 }}>â— Falha na conexÃ£o â€” verifique a URL e o CORS</div>}
          {status === "testing" && <div style={{ marginTop: 12, color: "var(--muted)", fontFamily: "'DM Mono', monospace", fontSize: 12 }}>Testando...</div>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-header"><span className="card-title">ðŸ“¡ Endpoints DisponÃ­veis</span></div>
        <div className="card-body">
          {[
            ["GET", "/agencies/", "Listar agÃªncias"],
            ["POST", "/agencies/", "Criar agÃªncia"],
            ["GET", "/clients/", "Listar clientes"],
            ["POST", "/campaigns/", "Criar campanha"],
            ["POST", "/media/upload", "Upload de mÃ­dia"],
            ["POST", "/insertions/", "Registrar inserÃ§Ã£o"],
            ["GET", "/insertions/summary/{id}", "Resumo por campanha"],
          ].map(([method, path, desc]) => (
            <div key={path + method} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
              <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, padding: "2px 8px", borderRadius: 4,
                background: method === "GET" ? "#22c55e20" : method === "POST" ? "#3b82f620" : "#f59e0b20",
                color: method === "GET" ? "var(--success)" : method === "POST" ? "var(--info)" : "var(--warning)", minWidth: 42, textAlign: "center" }}>
                {method}
              </span>
              <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, color: "var(--muted)" }}>{path}</span>
              <span style={{ color: "var(--muted)", marginLeft: "auto", fontSize: 12 }}>{desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// PLAYLISTS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

function slugify(str) {
  return str.toLowerCase().trim()
    .replace(/[^a-z0-9\s\-_]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
}

function PlaylistForm({ initial = {}, onSave, onClose }) {
  const [allMedia, setAllMedia] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [form, setForm] = useState({
    name:        initial.name        || "",
    slug:        initial.slug        || "",
    description: initial.description || "",
    status:      initial.status      || "active",
    loop:        initial.loop        !== undefined ? initial.loop    : true,
    shuffle:     initial.shuffle     !== undefined ? initial.shuffle : false,
  });
  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    fetchAll("/media/").then((mf) => {
      setAllMedia(mf);
      setLoadingData(false);
    }).catch(() => setLoadingData(false));
  }, []);

  // Auto-gera slug a partir do nome (apenas em criaÃ§Ã£o)
  useEffect(() => {
    if (!initial.id && form.name) {
      setForm(f => ({ ...f, slug: slugify(f.name) }));
    }
  }, [form.name]);

  const submit = async () => {
    if (!form.name?.trim()) { toast.error("Nome Ã© obrigatÃ³rio"); return; }
    if (!form.slug?.trim()) { toast.error("Slug Ã© obrigatÃ³rio"); return; }
    setSaving(true);
    try {
      const body = {
        name:        form.name.trim(),
        slug:        slugify(form.slug),
        description: form.description?.trim() || null,
        status:      form.status,
        loop:        form.loop,
        shuffle:     form.shuffle,
      };
      const result = initial.id
        ? await api.patch(`/playlists/${initial.id}`, body)
        : await api.post("/playlists/", { ...body, items: [] });
      toast.success(initial.id ? "Playlist atualizada!" : "Playlist criada!");
      onSave(result);
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setSaving(false);
  };

  return (
    <Modal title={initial.id ? "Editar Playlist" : "Nova Playlist"} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={submit} disabled={saving || loadingData}>
          {saving ? "Salvando..." : "Salvar"}
        </button></>}>
      {loadingData ? <div className="loading-center"><div className="spinner"/></div> : (
        <div className="form-grid form-grid-2">
          <div className="form-group full">
            <label>Nome *</label>
            <input value={form.name} onChange={set("name")} placeholder="Ex: Playlist PromoÃ§Ãµes VerÃ£o"/>
          </div>
          <div className="form-group">
            <label>Slug * (URL Ãºnica)</label>
            <input value={form.slug} onChange={e => setForm(f => ({ ...f, slug: slugify(e.target.value) }))}
              placeholder="playlist-promocoes-verao"
              style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}/>
            <span style={{ fontSize: 11, color: "var(--muted)", marginTop: 4, display: "block" }}>
              Endpoint: <code style={{ color: "var(--info)" }}>/api/v1/playlists/{form.slug || "slug"}/play</code>
            </span>
          </div>
          <div className="form-group">
            <label>Status</label>
            <select value={form.status} onChange={set("status")}>
              <option value="active">Ativa</option>
              <option value="inactive">Inativa</option>
              <option value="archived">Arquivada</option>
            </select>
          </div>
          <div className="form-group full"><label>DescriÃ§Ã£o</label>
            <textarea value={form.description} onChange={set("description")} placeholder="DescriÃ§Ã£o opcional..."/>
          </div>
          <div className="form-group">
            <label>Loop</label>
            <select value={form.loop ? "1" : "0"} onChange={e => setForm(f => ({ ...f, loop: e.target.value === "1" }))}>
              <option value="1">Sim â€” repete a playlist</option>
              <option value="0">NÃ£o â€” para ao fim</option>
            </select>
          </div>
          <div className="form-group">
            <label>Ordem aleatÃ³ria</label>
            <select value={form.shuffle ? "1" : "0"} onChange={e => setForm(f => ({ ...f, shuffle: e.target.value === "1" }))}>
              <option value="0">NÃ£o â€” ordem definida</option>
              <option value="1">Sim â€” embaralha</option>
            </select>
          </div>
        </div>
      )}
    </Modal>
  );
}

function PlaylistDetailModal({ playlist, onClose, onUpdated }) {
  const [detail,      setDetail]      = useState(null);
  const [allMedia,    setAllMedia]    = useState([]);
  const [selectedMid, setSelectedMid] = useState("");
  const [bulkIds,     setBulkIds]     = useState([]);
  const [dispSecs,    setDispSecs]    = useState(8);
  const [adding,      setAdding]      = useState(false);
  const [tab,         setTab]         = useState("items");
  const [confirmDel,  setConfirmDel]  = useState(null);
  const [dragging,    setDragging]    = useState(null);

  const load = async () => {
    const r = await api.get(`/playlists/${playlist.id}`);
    setDetail(r);
  };

  useEffect(() => {
    load();
    fetchAll("/media/").then(setAllMedia);
  }, []);

  const addItem = async () => {
    if (!selectedMid) { toast.error("Selecione uma mÃ­dia"); return; }
    setAdding(true);
    try {
      await api.post(`/playlists/${playlist.id}/items`, {
        media_file_id: Number(selectedMid),
        position: (detail?.items?.length || 0),
        display_seconds: dispSecs || null,
      });
      toast.success("MÃ­dia adicionada!");
      setSelectedMid("");
      await load();
      onUpdated();
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setAdding(false);
  };

  const bulkAdd = async () => {
    const ids = bulkIds.filter(Boolean).map(Number);
    if (!ids.length) { toast.error("Selecione ao menos uma mÃ­dia"); return; }
    try {
      await api.post(`/playlists/${playlist.id}/items/bulk`, {
        media_file_ids: ids,
        display_seconds: dispSecs || null,
      });
      toast.success(`${ids.length} mÃ­dia(s) adicionada(s)!`);
      setBulkIds([]);
      await load(); onUpdated();
    } catch(e) { toast.error(`Erro: ${e.message}`); }
  };

  const clonePlaylist = async () => {
    try {
      const r = await api.post(`/playlists/${playlist.id}/clone`, null);
      toast.success(`Playlist clonada como "${r.name}"!`);
      onUpdated();
    } catch(e) { toast.error(`Erro ao clonar: ${e.message}`); }
  };

  const testEndpoint = async () => {
    try {
      const r = await api.get(`/playlists/${playlist.slug}/play`);
      toast.success(`Endpoint OK â€” ${r.items?.length || 0} item(s) retornado(s)`);
    } catch(e) { toast.error(`Endpoint retornou erro: ${e.message}`); }
  };

  const removeItem = async (itemId) => {
    try {
      await api.delete(`/playlists/${playlist.id}/items/${itemId}`);
      toast.success("Item removido");
      await load(); onUpdated();
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setConfirmDel(null);
  };

  const reorder = async (newOrder) => {
    try {
      await api.put(`/playlists/${playlist.id}/items/reorder`, { item_ids: newOrder });
      await load(); onUpdated();
    } catch(e) { toast.error(`Erro ao reordenar: ${e.message}`); }
  };

  const moveItem = (fromIdx, toIdx) => {
    if (!detail) return;
    const items = [...detail.items];
    const [moved] = items.splice(fromIdx, 1);
    items.splice(toIdx, 0, moved);
    setDetail(d => ({ ...d, items }));
    reorder(items.map(i => i.id));
  };

  const clearAll = async () => {
    try {
      await api.delete(`/playlists/${playlist.id}/items`);
      toast.success("Playlist limpa");
      await load(); onUpdated();
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setConfirmDel(null);
  };

  const copyEndpoint = () => {
    const url = `${API_BASE}/playlists/${playlist.slug}/play`;
    navigator.clipboard?.writeText(url).then(() => toast.success("Endpoint copiado!"))
      .catch(() => toast.error("NÃ£o foi possÃ­vel copiar"));
  };

  const statusColors = { active: "var(--success)", inactive: "var(--warning)", archived: "var(--muted)" };

  return (
    <Modal title={detail?.name || playlist.name} onClose={onClose} size="modal-lg"
      footer={
        <div style={{ display: "flex", gap: 8, width: "100%", alignItems: "center" }}>
          <button className="btn btn-ghost btn-sm" onClick={clonePlaylist} title="Clonar esta playlist">âŽ˜ Clonar</button>
          <button className="btn btn-ghost btn-sm" onClick={testEndpoint} title="Testar endpoint /play">âš¡ Testar /play</button>
          <div style={{ flex: 1 }} />
          <button className="btn btn-ghost" onClick={onClose}>Fechar</button>
        </div>
      }>
      {confirmDel && (
        <div style={{ background: "#ef444415", border: "1px solid #ef444430", borderRadius: "var(--radius-sm)", padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ color: "var(--danger)", fontSize: 13 }}>
            {confirmDel === "all" ? "Remover todos os itens?" : "Remover este item?"}
          </span>
          <button className="btn btn-danger btn-sm" onClick={() => confirmDel === "all" ? clearAll() : removeItem(confirmDel)}>Confirmar</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(null)}>Cancelar</button>
        </div>
      )}

      {/* Endpoint dinÃ¢mico */}
      <div style={{ background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 14px", marginBottom: 20, display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, padding: "2px 7px", borderRadius: 4, background: "#22c55e20", color: "var(--success)" }}>GET</span>
        <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, color: "var(--info)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {API_BASE}/playlists/{playlist.slug}/play
        </code>
        <button className="btn btn-ghost btn-sm" onClick={copyEndpoint}>ðŸ“‹ Copiar</button>
      </div>

      <div className="tabs">
        {[
          ["items", `ðŸŽ¬ Itens (${detail?.items?.length || 0})`],
          ["bulk",  "âž• Bulk Add"],
          ["info",  "ðŸ“‹ InformaÃ§Ãµes"],
        ].map(([k, l]) => (
          <div key={k} className={`tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}</div>
        ))}
      </div>

      {!detail ? <div className="loading-center"><div className="spinner"/></div> : (
        <>
          {tab === "bulk" && (
            <div>
              <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", marginBottom: 12, letterSpacing: 1 }}>
                Selecione vÃ¡rias mÃ­dias para adicionar de uma vez
              </div>
              <div style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
                <label style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)" }}>DURAÃ‡ÃƒO IMAGENS (s)</label>
                <input type="number" min="1" max="3600" value={dispSecs}
                  onChange={e => setDispSecs(+e.target.value)}
                  style={{ width: 70, fontFamily: "'DM Mono', monospace", fontSize: 12 }}/>
                <button className="btn btn-ghost btn-sm" onClick={() => setBulkIds(allMedia.map(m => String(m.id)))}>Todos</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setBulkIds([])}>Limpar</button>
              </div>
              <div style={{ maxHeight: 300, overflowY: "auto", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", marginBottom: 14 }}>
                {allMedia.map(m => {
                  const checked = bulkIds.includes(String(m.id));
                  return (
                    <div key={m.id}
                      onClick={() => setBulkIds(ids => checked ? ids.filter(x => x !== String(m.id)) : [...ids, String(m.id)])}
                      style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px",
                        borderBottom: "1px solid var(--border)", cursor: "pointer",
                        background: checked ? "#e8ff4710" : "transparent" }}>
                      <input type="checkbox" checked={checked} readOnly style={{ width: 14, height: 14, flexShrink: 0 }}/>
                      <span style={{ fontSize: 15 }}>{m.media_type === "video" ? "ðŸŽ¬" : "ðŸ–¼"}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.original_name}</div>
                        <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)" }}>
                          {m.media_type?.toUpperCase()}{m.resolution ? ` Â· ${m.resolution}` : ""}
                          {m.file_size_bytes ? ` Â· ${(m.file_size_bytes/1048576).toFixed(1)}MB` : ""}
                        </div>
                      </div>
                      {checked && <span style={{ color: "var(--accent)", fontSize: 16 }}>âœ“</span>}
                    </div>
                  );
                })}
                {allMedia.length === 0 && (
                  <div className="empty-state"><div className="empty-icon">ðŸŽ¬</div><div className="empty-text">Nenhuma mÃ­dia cadastrada</div></div>
                )}
              </div>
              <button className="btn btn-primary" onClick={bulkAdd} disabled={!bulkIds.length}>
                âž• Adicionar {bulkIds.length > 0 ? `${bulkIds.length} mÃ­dia(s)` : "selecionadas"}
              </button>
            </div>
          )}

          {tab === "info" && (
            <div>
              <div className="detail-row"><span className="detail-key">Slug</span>
                <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, color: "var(--info)" }}>{detail.slug}</code>
              </div>
              <div className="detail-row"><span className="detail-key">Status</span>
                <span style={{ color: statusColors[detail.status], fontWeight: 600, fontSize: 12 }}>
                  {detail.status.toUpperCase()}
                </span>
              </div>
              <div className="detail-row"><span className="detail-key">Loop</span><span className="detail-val">{detail.loop ? "âœ“ Sim" : "NÃ£o"}</span></div>
              <div className="detail-row"><span className="detail-key">AleatÃ³rio</span><span className="detail-val">{detail.shuffle ? "âœ“ Sim" : "NÃ£o"}</span></div>
              {detail.description && <div className="detail-row"><span className="detail-key">DescriÃ§Ã£o</span><span className="detail-val" style={{ color: "var(--muted)" }}>{detail.description}</span></div>}
              <div className="detail-row"><span className="detail-key">Total de itens</span>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 20, color: "var(--accent)", fontWeight: 800 }}>{detail.items?.length || 0}</span>
              </div>
            </div>
          )}

          {tab === "items" && (
            <div>
              {/* Adicionar mÃ­dia */}
              <div style={{ background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: 16, marginBottom: 16 }}>
                <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", marginBottom: 12, letterSpacing: 1, textTransform: "uppercase" }}>Adicionar mÃ­dia</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 8 }}>
                  <select value={selectedMid} onChange={e => setSelectedMid(e.target.value)}>
                    <option value="">â€” Selecione uma mÃ­dia â€”</option>
                    {allMedia.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.media_type === "video" ? "ðŸŽ¬" : "ðŸ–¼"} [{m.id}] {m.original_name}
                        {m.resolution ? ` Â· ${m.resolution}` : ""}
                      </option>
                    ))}
                  </select>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <label style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>Dur. imagem</label>
                    <input type="number" min="1" max="3600" value={dispSecs}
                      onChange={e => setDispSecs(+e.target.value)}
                      style={{ width: 70, fontFamily: "'DM Mono', monospace", fontSize: 12 }}/>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>s</span>
                  </div>
                  <button className="btn btn-primary" onClick={addItem} disabled={adding || !selectedMid}>
                    {adding ? "..." : "+ Adicionar"}
                  </button>
                </div>
              </div>

              {/* Lista de itens */}
              {!detail.items?.length ? (
                <div className="empty-state">
                  <div className="empty-icon">ðŸŽ¬</div>
                  <div className="empty-text">Nenhuma mÃ­dia nesta playlist.<br/>Adicione mÃ­dias acima.</div>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", letterSpacing: 1 }}>
                      ARRASTE PARA REORDENAR
                    </span>
                    <button className="btn btn-danger btn-sm" onClick={() => setConfirmDel("all")}>
                      ðŸ—‘ Limpar tudo
                    </button>
                  </div>
                  <div className="table-wrapper">
                    <table>
                      <thead><tr><th>â ¿</th><th>#</th><th>MÃ­dia</th><th>Tipo</th><th>ResoluÃ§Ã£o</th><th>Dur.</th><th>Nota</th><th>AÃ§Ãµes</th></tr></thead>
                      <tbody>
                        {detail.items.map((item, idx) => (
                          <tr key={item.id}
                            draggable
                            onDragStart={() => setDragging(idx)}
                            onDragOver={e => { e.preventDefault(); }}
                            onDrop={() => { if (dragging !== null && dragging !== idx) moveItem(dragging, idx); setDragging(null); }}
                            style={{ cursor: "grab", opacity: dragging === idx ? 0.4 : 1 }}>
                            <td style={{ color: "var(--muted)", fontSize: 16 }}>â ¿</td>
                            <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{item.position + 1}</td>
                            <td>
                              <div style={{ fontSize: 13, fontWeight: 600 }}>
                                {item.media_file?.original_name || `MÃ­dia #${item.media_file_id}`}
                              </div>
                              <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)" }}>
                                ID: {item.media_file_id}
                              </div>
                            </td>
                            <td>
                              <span className={`badge ${item.media_file?.media_type || "image"}`}>
                                {item.media_file?.media_type === "video" ? "VÃ­deo" : "Imagem"}
                              </span>
                            </td>
                            <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                              {item.media_file?.resolution || "â€”"}
                            </td>
                            <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>
                              {item.display_seconds ? `${item.display_seconds}s` : item.media_file?.duration_seconds ? `${Number(item.media_file.duration_seconds).toFixed(0)}s` : "â€”"}
                            </td>
                            <td style={{ color: "var(--muted)", fontSize: 12 }}>{item.note || "â€”"}</td>
                            <td onClick={e => e.stopPropagation()}>
                              <div style={{ display: "flex", gap: 4 }}>
                                <button className="btn btn-ghost btn-sm btn-icon"
                                  onClick={() => idx > 0 && moveItem(idx, idx - 1)} disabled={idx === 0} title="Mover para cima">â†‘</button>
                                <button className="btn btn-ghost btn-sm btn-icon"
                                  onClick={() => idx < detail.items.length - 1 && moveItem(idx, idx + 1)} disabled={idx === detail.items.length - 1} title="Mover para baixo">â†“</button>
                                <button className="btn btn-danger btn-sm btn-icon"
                                  onClick={() => setConfirmDel(item.id)} title="Remover">ðŸ—‘</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function PlaylistsPage() {
  const [data,        setData]        = useState({ items: [], total: 0, pages: 1 });
  const [page,        setPage]        = useState(1);
  const [search,      setSearch]      = useState("");
  const [filterStatus,setFilterStatus]= useState("");
  const [modal,       setModal]       = useState(null);
  const [detailModal, setDetailModal] = useState(null);
  const [confirm,     setConfirm]     = useState(null);
  const [loading,     setLoading]     = useState(true);

  const load = useCallback(async (p = page) => {
    setLoading(true);
    let url = `/playlists/?page=${p}&per_page=15`;
    if (search)       url += `&search=${encodeURIComponent(search)}`;
    if (filterStatus) url += `&status=${filterStatus}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [page, search, filterStatus]);

  useEffect(() => { load(1); }, [search, filterStatus]);
  useEffect(() => { load(page); }, [page]);

  const clone = async (pl) => {
    try {
      const r = await api.post(`/playlists/${pl.id}/clone`, null);
      toast.success(`"${r.name}" criada como cÃ³pia!`);
      load(1);
    } catch(e) { toast.error(`Erro: ${e.message}`); }
  };

  const del = async (pl) => {
    try {
      await api.delete(`/playlists/${pl.id}`);
      toast.success(`Playlist "${pl.name}" removida`);
      load(1);
    } catch(e) { toast.error(`Erro: ${e.message}`); }
    setConfirm(null);
  };

  const copyEndpoint = (slug) => {
    const url = `${API_BASE}/playlists/${slug}/play`;
    navigator.clipboard?.writeText(url).then(() => toast.success("Endpoint copiado!"))
      .catch(() => toast.error("Copie manualmente: " + url));
  };

  const statusBadge = (s) => {
    const map = { active: ["active", "Ativa"], inactive: ["paused", "Inativa"], archived: ["finished", "Arquivada"] };
    const [cls, label] = map[s] || ["draft", s];
    return <StatusBadge status={cls} />;
  };

  return (
    <div>
      {modal && (
        <PlaylistForm initial={modal === "new" ? {} : modal}
          onClose={() => setModal(null)}
          onSave={() => { setModal(null); load(1); }} />
      )}
      {detailModal && (
        <PlaylistDetailModal playlist={detailModal}
          onClose={() => setDetailModal(null)}
          onUpdated={() => load(page)} />
      )}
      {confirm && (
        <ConfirmModal msg={`Remover a playlist "${confirm.name}"? Todos os itens serÃ£o excluÃ­dos.`}
          onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />
      )}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Buscar playlists..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select style={{ width: 160 }} value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            <option value="active">Ativas</option>
            <option value="inactive">Inativas</option>
            <option value="archived">Arquivadas</option>
          </select>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Nova Playlist</button>
          </div>
        </div>

        {loading ? <div className="loading-center"><div className="spinner"/></div>
          : data.items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">ðŸŽµ</div>
              <div className="empty-text">Nenhuma playlist encontrada</div>
              <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Criar Playlist</button>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>#</th><th>Nome</th><th>Slug / Endpoint</th><th>Status</th>
                    <th>Itens</th><th>Loop</th><th>Aleat.</th><th>AÃ§Ãµes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(pl => (
                    <tr key={pl.id} onClick={() => setDetailModal(pl)}>
                      <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{pl.id}</td>
                      <td><strong>{pl.name}</strong></td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <code style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--info)" }}>
                            /playlists/{pl.slug}/play
                          </code>
                          <button className="btn btn-ghost btn-sm btn-icon"
                            onClick={e => { e.stopPropagation(); copyEndpoint(pl.slug); }} title="Copiar endpoint">ðŸ“‹</button>
                        </div>
                      </td>
                      <td>{statusBadge(pl.status)}</td>
                      <td style={{ fontFamily: "'DM Mono', monospace", textAlign: "center" }}>
                        <span style={{ fontSize: 18, fontWeight: 800, color: "var(--accent)" }}>{pl.item_count}</span>
                      </td>
                      <td style={{ textAlign: "center" }}>{pl.loop ? "âœ“" : "â€”"}</td>
                      <td style={{ textAlign: "center" }}>{pl.shuffle ? "âœ“" : "â€”"}</td>
                      <td onClick={e => e.stopPropagation()}>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setDetailModal(pl)} title="Editar itens">ðŸŽ¬</button>
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(pl)} title="Editar metadados">âœ</button>
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => clone(pl)} title="Clonar">â§‰</button>
                          <button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(pl)} title="Remover">ðŸ—‘</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={15} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// LOGIN SCREEN
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function LoginScreen({ onLogin }) {
  const [email, setEmail]       = useState("admin@mediaos.com");
  const [password, setPassword] = useState("");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");

  const submit = async (e) => {
    e?.preventDefault();
    if (!email || !password) { setError("Preencha e-mail e senha."); return; }
    setLoading(true); setError("");
    try {
      const data = await api.login(email, password);
      onLogin(data);
    } catch(err) {
      setError(err.message || "Credenciais invÃ¡lidas.");
    }
    setLoading(false);
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-mark">MEDIA<span>OS</span></div>
          <div className="login-logo-sub">Campaign Manager</div>
        </div>
        <div className="login-title">Entrar na plataforma</div>
        <div className="login-sub">Use suas credenciais de acesso</div>
        {error && <div className="login-error">{error}</div>}
        <form onSubmit={submit}>
          <div className="login-field">
            <label>E-mail</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="admin@mediaos.com" autoFocus />
          </div>
          <div className="login-field">
            <label>Senha</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢" onKeyDown={e => e.key === "Enter" && submit()} />
          </div>
          <button className="login-btn" type="submit" disabled={loading}>
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// PROFILE MODAL
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function ProfileModal({ user, onClose, onUpdated }) {
  const [form, setForm] = useState({ name: user.name || "", current_password: "", new_password: "" });
  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const initial = user.name?.[0]?.toUpperCase() || "U";

  const submit = async () => {
    setSaving(true);
    try {
      const body = { name: form.name };
      if (form.new_password) {
        if (!form.current_password) { toast.error("Informe a senha atual"); setSaving(false); return; }
        body.current_password = form.current_password;
        body.new_password = form.new_password;
      }
      const updated = await api.patch("/auth/me", body);
      toast.success("Perfil atualizado!");
      onUpdated(updated);
      onClose();
    } catch(err) { toast.error(err.message); }
    setSaving(false);
  };

  return (
    <Modal title="Meu Perfil" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
               <button className="btn btn-primary" onClick={submit} disabled={saving}>
                 {saving ? "Salvando..." : "Salvar"}
               </button></>}>
      <div className="profile-avatar-big">{initial}</div>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>{user.email}</div>
        <div style={{ marginTop: 6 }}>
          <span className={`role-badge ${user.role}`}>{user.role?.toUpperCase()}</span>
        </div>
      </div>
      <div className="form-grid">
        <div className="form-group"><label>Nome</label>
          <input value={form.name} onChange={set("name")} /></div>
        <div className="form-group"><label>Senha Atual</label>
          <input type="password" value={form.current_password} onChange={set("current_password")}
            placeholder="Deixe em branco para nÃ£o alterar" /></div>
        <div className="form-group"><label>Nova Senha</label>
          <input type="password" value={form.new_password} onChange={set("new_password")}
            placeholder="MÃ­nimo 8 caracteres" /></div>
      </div>
    </Modal>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// USERS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
const ROLE_LABELS = { superadmin: "Super Admin", admin: "Admin", operator: "Operador", viewer: "Visualizador" };
const ROLE_OPTS   = Object.entries(ROLE_LABELS);

function UserForm({ initial = {}, currentUser, onSave, onClose }) {
  const [agencies, setAgencies] = useState([]);
  const [form, setForm] = useState({
    name: initial.name || "", email: initial.email || "", password: "",
    role: initial.role || "viewer", agency_id: initial.agency_id ? String(initial.agency_id) : "",
    is_active: initial.is_active !== undefined ? initial.is_active : true,
  });
  const [saving, setSaving] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  useEffect(() => { fetchAll("/agencies/").then(setAgencies); }, []);

  const submit = async () => {
    if (!form.name || !form.email) { toast.error("Nome e e-mail sÃ£o obrigatÃ³rios"); return; }
    if (!initial.id && !form.password) { toast.error("Senha Ã© obrigatÃ³ria para novo usuÃ¡rio"); return; }
    setSaving(true);
    try {
      const body = { name: form.name, email: form.email, role: form.role,
        agency_id: form.agency_id ? Number(form.agency_id) : null,
        is_active: form.is_active };
      if (form.password) body.password = form.password;
      const result = initial.id
        ? await api.patch(`/users/${initial.id}`, body)
        : await api.post("/users/", body);
      toast.success(initial.id ? "UsuÃ¡rio atualizado!" : "UsuÃ¡rio criado!");
      onSave(result);
    } catch(err) { toast.error(err.message); }
    setSaving(false);
  };

  return (
    <Modal title={initial.id ? "Editar UsuÃ¡rio" : "Novo UsuÃ¡rio"} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
               <button className="btn btn-primary" onClick={submit} disabled={saving}>
                 {saving ? "Salvando..." : "Salvar"}
               </button></>}>
      <div className="form-grid form-grid-2">
        <div className="form-group full"><label>Nome *</label>
          <input value={form.name} onChange={set("name")} placeholder="Nome completo" /></div>
        <div className="form-group"><label>E-mail *</label>
          <input type="email" value={form.email} onChange={set("email")} placeholder="email@exemplo.com" /></div>
        <div className="form-group"><label>{initial.id ? "Nova Senha" : "Senha *"}</label>
          <input type="password" value={form.password} onChange={set("password")}
            placeholder={initial.id ? "Deixe em branco para nÃ£o alterar" : "MÃ­nimo 8 caracteres"} /></div>
        <div className="form-group"><label>Papel</label>
          <select value={form.role} onChange={set("role")}>
            {ROLE_OPTS.map(([v, l]) => (
              // viewer nÃ£o pode criar superadmin; admin nÃ£o pode criar superadmin
              (v === "superadmin" && currentUser?.role !== "superadmin") ? null :
              <option key={v} value={v}>{l}</option>
            ))}
          </select></div>
        <div className="form-group"><label>AgÃªncia (opcional)</label>
          <select value={form.agency_id} onChange={set("agency_id")}>
            <option value="">â€” Nenhuma â€”</option>
            {agencies.map(a => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
          </select></div>
        <div className="form-group"><label>Status</label>
          <select value={form.is_active ? "1" : "0"}
            onChange={e => setForm(f => ({ ...f, is_active: e.target.value === "1" }))}>
            <option value="1">Ativo</option><option value="0">Inativo</option>
          </select></div>
      </div>
    </Modal>
  );
}

function UsersPage({ currentUser }) {
  const [data,    setData]    = useState({ items: [], total: 0, pages: 1 });
  const [page,    setPage]    = useState(1);
  const [search,  setSearch]  = useState("");
  const [role,    setRole]    = useState("");
  const [modal,   setModal]   = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    let url = `/users/?page=${p}&per_page=20`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (role)   url += `&role=${role}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [search, role]);

  useEffect(() => { load(1); }, [search, role]);
  useEffect(() => { load(page); }, [page]);

  const toggleActive = async (u) => {
    try {
      await api.patch(`/users/${u.id}/activate?is_active=${!u.is_active}`, null);
      toast.success(u.is_active ? "UsuÃ¡rio desativado" : "UsuÃ¡rio ativado");
      load(page);
    } catch(err) { toast.error(err.message); }
  };
  const revokeTokens = async (u) => {
    try {
      await api.delete(`/users/${u.id}/tokens`);
      toast.success("Tokens revogados");
    } catch(err) { toast.error(err.message); }
  };
  const del = async (u) => {
    try {
      await api.delete(`/users/${u.id}`);
      toast.success("UsuÃ¡rio removido");
      setConfirm(null); load(1);
    } catch(err) { toast.error(err.message); setConfirm(null); }
  };

  const canManage = ["superadmin","admin"].includes(currentUser?.role);
  const canDelete = currentUser?.role === "superadmin";

  return (
    <div>
      {modal && <UserForm initial={modal === "new" ? {} : modal} currentUser={currentUser}
        onClose={() => setModal(null)} onSave={() => { setModal(null); load(1); }} />}
      {confirm && <ConfirmModal msg={`Remover permanentemente "${confirm.name}"? Esta aÃ§Ã£o nÃ£o pode ser desfeita.`}
        onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      <div className="card">
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Buscar usuÃ¡rios..." value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select style={{ width: 160 }} value={role}
            onChange={e => { setRole(e.target.value); setPage(1); }}>
            <option value="">Todos os papÃ©is</option>
            {ROLE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(page)}>â†»</button>
            {canManage && <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Novo UsuÃ¡rio</button>}
          </div>
        </div>

        {loading ? <div className="loading-center"><div className="spinner" /></div> :
        data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ‘¤</div><div className="empty-text">Nenhum usuÃ¡rio encontrado</div></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>#</th><th>Nome</th><th>E-mail</th><th>Papel</th><th>Status</th><th>Ãšltimo Login</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(u => (
                  <tr key={u.id}>
                    <td style={{ fontFamily: "'DM Mono', monospace", color: "var(--muted)", fontSize: 11 }}>{u.id}</td>
                    <td><strong>{u.name}</strong>{u.id === currentUser?.id && <span style={{ marginLeft: 6, fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--accent)" }}>â€¢ vocÃª</span>}</td>
                    <td style={{ color: "var(--muted)", fontFamily: "'DM Mono', monospace", fontSize: 12 }}>{u.email}</td>
                    <td><span className={`role-badge ${u.role}`}>{ROLE_LABELS[u.role] || u.role}</span></td>
                    <td>
                      <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                        <span className="user-active-dot" style={{ background: u.is_active ? "var(--success)" : "var(--danger)" }} />
                        {u.is_active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString("pt-BR") : "â€”"}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      {canManage && u.id !== currentUser?.id && (
                        <div style={{ display: "flex", gap: 4 }}>
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(u)} title="Editar">âœ</button>
                          <button className="btn btn-ghost btn-sm btn-icon"
                            onClick={() => toggleActive(u)}
                            title={u.is_active ? "Desativar" : "Ativar"}>
                            {u.is_active ? "ðŸ”’" : "ðŸ”“"}
                          </button>
                          <button className="btn btn-ghost btn-sm btn-icon"
                            onClick={() => revokeTokens(u)} title="Revogar sessÃµes">âŒ«</button>
                          {canDelete && <button className="btn btn-danger btn-sm btn-icon"
                            onClick={() => setConfirm(u)} title="Remover">ðŸ—‘</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={setPage} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// AUDIT LOG PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function AuditLogPage() {
  const [data,    setData]    = useState({ items: [], total: 0, pages: 1 });
  const [page,    setPage]    = useState(1);
  const [action,  setAction]  = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    let url = `/audit-logs/?page=${p}&per_page=50`;
    if (action) url += `&action=${encodeURIComponent(action)}`;
    const r = await api.get(url).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, [action]);

  useEffect(() => { load(1); }, [action]);
  useEffect(() => { load(page); }, [page]);

  const ACTION_COLORS = {
    login: "var(--success)", logout: "var(--muted)", logout_all: "var(--warning)",
    create: "var(--info)", update: "var(--accent)", delete: "var(--danger)",
  };
  const getColor = (a) => {
    for (const [k, v] of Object.entries(ACTION_COLORS)) {
      if (a?.includes(k)) return v;
    }
    return "var(--muted)";
  };

  return (
    <div>
      <div className="card">
        <div className="card-header" style={{ gap: 10 }}>
          <div className="search-box">
            <span className="search-icon">ðŸ”</span>
            <input placeholder="Filtrar por aÃ§Ã£o..." value={action}
              onChange={e => { setAction(e.target.value); setPage(1); }} />
          </div>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(page)}>â†»</button>
          </div>
        </div>

        {loading ? <div className="loading-center"><div className="spinner" /></div> :
        data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ“‹</div><div className="empty-text">Nenhum log encontrado</div></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>Quando</th><th>UsuÃ¡rio</th><th>AÃ§Ã£o</th><th>Recurso</th><th>IP</th></tr></thead>
              <tbody>
                {data.items.map((l, i) => (
                  <tr key={i}>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                      {l.created_at ? new Date(l.created_at).toLocaleString("pt-BR") : "â€”"}
                    </td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11 }}>
                      {l.user_id ? `#${l.user_id}` : <span style={{ color: "var(--muted)" }}>sistema</span>}
                    </td>
                    <td>
                      <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11,
                        color: getColor(l.action), fontWeight: 600 }}>
                        {l.action}
                      </span>
                    </td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>
                      {l.resource ? `${l.resource}${l.resource_id ? ` #${l.resource_id}` : ""}` : "â€”"}
                    </td>
                    <td style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, color: "var(--muted)" }}>
                      {l.ip_address || "â€”"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={50} onChange={p => { setPage(p); load(p); }} />
      </div>
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// WEBHOOKS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function WebhooksPage() {
  const [data,    setData]    = useState({ items: [], total: 0, pages: 1 });
  const [page,    setPage]    = useState(1);
  const [modal,   setModal]   = useState(null);
  const [logs,    setLogs]    = useState(null); // { webhook, items }
  const [confirm, setConfirm] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    const r = await api.get(`/webhooks/?page=${p}&per_page=20`).catch(() => ({}));
    setData({ items: r.items || [], total: r.total || 0, pages: r.pages || 1 });
    setLoading(false);
  }, []);

  useEffect(() => { load(1); }, []);

  const testHook = async (wh) => {
    try {
      const r = await api.post(`/webhooks/${wh.id}/test`, null);
      toast.success(`Teste enviado â€” ${r.success ? `âœ“ ${r.status_code}` : `âœ— ${r.status_code||"sem resposta"}`} (${r.duration_ms}ms)`);
    } catch(err) { toast.error(err.message); }
  };

  const del = async (wh) => {
    try { await api.delete(`/webhooks/${wh.id}`); toast.success("Webhook removido"); setConfirm(null); load(1); }
    catch(err) { toast.error(err.message); setConfirm(null); }
  };

  const loadLogs = async (wh) => {
    try {
      const r = await api.get(`/webhooks/${wh.id}/logs?per_page=50`);
      setLogs({ webhook: wh, items: r.items || [] });
    } catch(err) { toast.error(err.message); }
  };

  const EVENT_COLORS = {
    "campaign.started":  "var(--success)",
    "campaign.finished": "var(--muted)",
    "campaign.paused":   "var(--warning)",
    "insertion.synced":  "var(--info)",
    "webhook.test":      "var(--accent)",
  };

  return (
    <div>
      {confirm && <ConfirmModal msg={`Remover webhook "${confirm.name}"?`} onConfirm={() => del(confirm)} onClose={() => setConfirm(null)} />}

      {/* Logs modal */}
      {logs && (
        <Modal title={`Logs â€” ${logs.webhook.name}`} onClose={() => setLogs(null)} size="modal-lg"
          footer={<button className="btn btn-ghost" onClick={() => setLogs(null)}>Fechar</button>}>
          {logs.items.length === 0 ? (
            <div className="empty-state"><div className="empty-icon">ðŸ“‹</div><div className="empty-text">Nenhum log</div></div>
          ) : (
            <div className="table-wrapper" style={{ maxHeight: 400 }}>
              <table>
                <thead><tr><th>Quando</th><th>Evento</th><th>Status</th><th>Tempo</th><th>Resposta</th></tr></thead>
                <tbody>
                  {logs.items.map(l => (
                    <tr key={l.id}>
                      <td style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, whiteSpace: "nowrap" }}>{l.created_at ? new Date(l.created_at).toLocaleString("pt-BR") : "â€”"}</td>
                      <td><span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: EVENT_COLORS[l.event] || "var(--muted)" }}>{l.event}</span></td>
                      <td style={{ textAlign: "center" }}>
                        <span style={{ color: l.success ? "var(--success)" : "var(--danger)", fontFamily: "'DM Mono',monospace", fontSize: 11 }}>
                          {l.success ? "âœ“" : "âœ—"} {l.status_code || "â€”"}
                        </span>
                      </td>
                      <td style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: "var(--muted)", textAlign: "center" }}>{l.duration_ms ? `${l.duration_ms}ms` : "â€”"}</td>
                      <td style={{ fontSize: 11, color: "var(--muted)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.response || "â€”"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      {/* Form modal */}
      {modal && (
        <WebhookForm initial={modal === "new" ? {} : modal}
          onClose={() => setModal(null)} onSave={() => { setModal(null); load(1); }} />
      )}

      <div className="card">
        <div className="card-header">
          <span className="card-title">Webhooks ({data.total})</span>
          <div className="topbar-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => load(1)}>â†»</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Novo Webhook</button>
          </div>
        </div>
        {loading ? <div className="loading-center"><div className="spinner" /></div> :
        data.items.length === 0 ? (
          <div className="empty-state"><div className="empty-icon">ðŸ””</div><div className="empty-text">Nenhum webhook configurado</div>
            <button className="btn btn-primary btn-sm" onClick={() => setModal("new")}>+ Criar Webhook</button></div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr><th>Nome</th><th>URL</th><th>Eventos</th><th>Status</th><th>AÃ§Ãµes</th></tr></thead>
              <tbody>
                {data.items.map(wh => (
                  <tr key={wh.id}>
                    <td><strong>{wh.name}</strong></td>
                    <td style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: "var(--muted)", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{wh.url}</td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {(wh.events || []).map(e => (
                          <span key={e} style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, padding: "2px 6px", borderRadius: 99, border: `1px solid ${EVENT_COLORS[e]||"var(--border)"}`, color: EVENT_COLORS[e]||"var(--muted)" }}>{e}</span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span style={{ color: wh.is_active ? "var(--success)" : "var(--muted)", fontFamily: "'DM Mono',monospace", fontSize: 11 }}>
                        {wh.is_active ? "â— Ativo" : "â—‹ Inativo"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => testHook(wh)} title="Testar">âš¡</button>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => loadLogs(wh)} title="Ver logs">ðŸ“‹</button>
                        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => setModal(wh)} title="Editar">âœ</button>
                        <button className="btn btn-danger btn-sm btn-icon" onClick={() => setConfirm(wh)} title="Remover">ðŸ—‘</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={data.pages} total={data.total} perPage={20} onChange={p => { setPage(p); load(p); }} />
      </div>
    </div>
  );
}

function WebhookForm({ initial = {}, onClose, onSave }) {
  const [allAgencies, setAllAgencies] = useState([]);
  const ALL_EVENTS = ["campaign.started","campaign.finished","campaign.paused","insertion.synced"];
  const [form, setForm] = useState({
    name:      initial.name      || "",
    url:       initial.url       || "",
    secret:    "",
    events:    initial.events    || [],
    is_active: initial.is_active !== undefined ? initial.is_active : true,
    agency_id: initial.agency_id ? String(initial.agency_id) : "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchAll("/agencies/").then(setAllAgencies); }, []);

  const toggleEvent = (e) => setForm(f => ({
    ...f, events: f.events.includes(e) ? f.events.filter(x => x !== e) : [...f.events, e]
  }));

  const submit = async () => {
    if (!form.name) { toast.error("Nome obrigatÃ³rio"); return; }
    if (!form.url)  { toast.error("URL obrigatÃ³ria"); return; }
    if (!form.events.length) { toast.error("Selecione ao menos um evento"); return; }
    setSaving(true);
    try {
      const body = { ...form, agency_id: form.agency_id ? Number(form.agency_id) : null };
      if (!body.secret) delete body.secret;
      const r = initial.id ? await api.patch(`/webhooks/${initial.id}`, body) : await api.post("/webhooks/", body);
      toast.success(initial.id ? "Webhook atualizado!" : "Webhook criado!");
      onSave(r);
    } catch(err) { toast.error(err.message); }
    setSaving(false);
  };

  return (
    <Modal title={initial.id ? "Editar Webhook" : "Novo Webhook"} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
               <button className="btn btn-primary" onClick={submit} disabled={saving}>{saving?"Salvando...":"Salvar"}</button></>}>
      <div className="form-grid">
        <div className="form-group"><label>Nome *</label><input value={form.name} onChange={e => setForm(f=>({...f,name:e.target.value}))} placeholder="Ex: ERP NotificaÃ§Ãµes" /></div>
        <div className="form-group"><label>URL *</label><input value={form.url} onChange={e => setForm(f=>({...f,url:e.target.value}))} placeholder="https://meuapp.com/webhook" /></div>
        <div className="form-group"><label>Secret (opcional)</label><input type="password" value={form.secret} onChange={e => setForm(f=>({...f,secret:e.target.value}))} placeholder="Deixe em branco para nÃ£o alterar" /></div>
        <div className="form-group"><label>AgÃªncia (opcional)</label>
          <select value={form.agency_id} onChange={e => setForm(f=>({...f,agency_id:e.target.value}))}>
            <option value="">â€” Todas â€”</option>
            {allAgencies.map(a => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
          </select></div>
        <div className="form-group"><label>Status</label>
          <select value={form.is_active?"1":"0"} onChange={e => setForm(f=>({...f,is_active:e.target.value==="1"}))}>
            <option value="1">Ativo</option><option value="0">Inativo</option>
          </select></div>
        <div className="form-group full"><label>Eventos *</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
            {ALL_EVENTS.map(e => (
              <label key={e} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12, fontFamily: "'DM Mono',monospace" }}>
                <input type="checkbox" checked={form.events.includes(e)} onChange={() => toggleEvent(e)} />
                {e}
              </label>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// STATS PAGE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
function StatsPage() {
  const [agencies,   setAgencies]   = useState([]);
  const [selAgency,  setSelAgency]  = useState("");
  const [stats,      setStats]      = useState(null);
  const [loading,    setLoading]    = useState(false);
  const [startDate,  setStartDate]  = useState("");
  const [endDate,    setEndDate]    = useState("");

  useEffect(() => { fetchAll("/agencies/").then(setAgencies); }, []);

  const load = async () => {
    if (!selAgency) return;
    setLoading(true);
    let url = `/stats/agency/${selAgency}`;
    const params = [];
    if (startDate) params.push(`start_date=${startDate}`);
    if (endDate)   params.push(`end_date=${endDate}`);
    if (params.length) url += "?" + params.join("&");
    const r = await api.get(url).catch(() => null);
    setStats(r); setLoading(false);
  };

  useEffect(() => { if (selAgency) load(); }, [selAgency, startDate, endDate]);

  const chartData = (stats?.daily_insertions || []).map(d => ({ date: d.date?.substring(5), ins: d.total }));

  return (
    <div>
      {/* Filtros */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header" style={{ gap: 10, flexWrap: "wrap" }}>
          <select style={{ width: 220 }} value={selAgency} onChange={e => setSelAgency(e.target.value)}>
            <option value="">â€” Selecionar agÃªncia â€”</option>
            {agencies.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ fontFamily: "'DM Mono',monospace", fontSize: 12 }} />
          <input type="date" value={endDate}   onChange={e => setEndDate(e.target.value)}   style={{ fontFamily: "'DM Mono',monospace", fontSize: 12 }} />
          <button className="btn btn-primary btn-sm" onClick={load}>Atualizar</button>
          {(startDate||endDate) && <button className="btn btn-ghost btn-sm" onClick={()=>{setStartDate("");setEndDate("");}}>âœ• Limpar perÃ­odo</button>}
        </div>
      </div>

      {!selAgency ? (
        <div className="empty-state"><div className="empty-icon">ðŸ“ˆ</div><div className="empty-text">Selecione uma agÃªncia para ver as estatÃ­sticas</div></div>
      ) : loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : !stats ? null : (
        <>
          {/* Cards de mÃ©tricas */}
          <div className="stats-grid" style={{ gridTemplateColumns: "repeat(4,1fr)", marginBottom: 20 }}>
            {[
              { label: "Clientes",          val: stats.clients?.total,             icon: "ðŸ‘¤", color: "var(--info)" },
              { label: "Campanhas Ativas",  val: stats.campaigns?.active,          icon: "ðŸ“¢", color: "var(--success)" },
              { label: "Total InserÃ§Ãµes",   val: fmt.num(stats.insertions?.total), icon: "ðŸ“Š", color: "var(--accent)" },
              { label: "Armazenamento",     val: `${stats.media?.total_mb} MB`,    icon: "ðŸ’¾", color: "var(--warning)" },
            ].map(s => (
              <div key={s.label} className="card" style={{ padding: "16px 20px", textAlign: "center" }}>
                <div style={{ fontSize: 24, marginBottom: 6 }}>{s.icon}</div>
                <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 900, fontSize: 28, color: s.color }}>{s.val ?? "â€”"}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "var(--muted)", letterSpacing: 1 }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 20 }}>
            {/* GrÃ¡fico de inserÃ§Ãµes diÃ¡rias */}
            <div className="card">
              <div className="card-header"><span className="card-title">InserÃ§Ãµes DiÃ¡rias â€” Ãºltimos 30 dias</span></div>
              <div style={{ padding: "0 20px 20px" }}>
                {chartData.length === 0 ? (
                  <div className="empty-state"><div className="empty-icon">ðŸ“Š</div><div className="empty-text">Sem dados de inserÃ§Ã£o no perÃ­odo</div></div>
                ) : (
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 9, fill: "var(--muted)", fontFamily: "'DM Mono',monospace" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border2)", fontSize: 11 }} formatter={v=>[fmt.num(v),"InserÃ§Ãµes"]} />
                      <Bar dataKey="ins" fill="var(--accent)" radius={[3,3,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Top campanhas */}
            <div className="card">
              <div className="card-header"><span className="card-title">Top Campanhas</span></div>
              {!stats.top_campaigns?.length ? (
                <div className="empty-state"><div className="empty-icon">ðŸ“¢</div><div className="empty-text">Sem campanhas</div></div>
              ) : (
                <div style={{ padding: "0 0 12px" }}>
                  {stats.top_campaigns.map((c, i) => (
                    <div key={i} style={{ padding: "10px 20px", borderBottom: "1px solid var(--border)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "70%" }}>{c.name}</span>
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: "var(--accent)" }}>{fmt.num(c.total_ins)}</span>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <StatusBadge status={c.status} />
                        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: "var(--muted)" }}>{c.days} dias</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Campanhas por status */}
          <div className="card" style={{ marginTop: 20 }}>
            <div className="card-header"><span className="card-title">Campanhas por Status</span></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", padding: "16px 20px", gap: 12 }}>
              {[
                { label: "Ativas",     val: stats.campaigns?.active,   color: "var(--success)" },
                { label: "Rascunho",   val: stats.campaigns?.draft,    color: "var(--muted)" },
                { label: "Pausadas",   val: stats.campaigns?.paused,   color: "var(--warning)" },
                { label: "Encerradas", val: stats.campaigns?.finished, color: "var(--danger)" },
              ].map(s => (
                <div key={s.label} style={{ textAlign: "center", padding: "12px", background: "var(--bg3)", borderRadius: "var(--radius-sm)" }}>
                  <div style={{ fontFamily: "'Syne',sans-serif", fontWeight: 900, fontSize: 28, color: s.color }}>{s.val ?? 0}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "var(--muted)", marginTop: 4 }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// APP ROOT
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

const ALL_PAGES = [
  { key: "dashboard",  label: "Dashboard",     icon: "â¬¡",  roles: null },
  { key: "agencies",   label: "AgÃªncias",      icon: "ðŸ¢", roles: null },
  { key: "clients",    label: "Clientes",      icon: "ðŸ‘¤", roles: null },
  { key: "campaigns",  label: "Campanhas",     icon: "ðŸ“¢", roles: null },
  { key: "playlists",  label: "Playlists",     icon: "ðŸŽµ", roles: null },
  { key: "players",    label: "Players",       icon: "ðŸ–¥", roles: ["superadmin","admin","operator"] },
  { key: "media",      label: "MÃ­dias",        icon: "ðŸŽ¬", roles: null },
  { key: "insertions", label: "InserÃ§Ãµes",     icon: "ðŸ“Š", roles: null },
  { key: "stats",      label: "EstatÃ­sticas",  icon: "ðŸ“ˆ", roles: null },
  { key: "webhooks",    label: "Webhooks",      icon: "ðŸ””", roles: ["superadmin","admin","operator"] },
  { key: "playlistlogs", label: "Logs Playlist", icon: "ðŸ“Š", roles: ["superadmin","admin","operator"] },
  { key: "users",      label: "UsuÃ¡rios",      icon: "ðŸ‘¥", roles: ["superadmin","admin"] },
  { key: "auditlog",   label: "Auditoria",     icon: "ðŸ“‹", roles: ["superadmin","admin"] },
  { key: "settings",   label: "ConfiguraÃ§Ãµes", icon: "âš™", roles: null },
];

const PAGE_TITLES = {
  dashboard:    "Dashboard",
  agencies:     "AgÃªncias",
  clients:      "Clientes",
  campaigns:    "Campanhas",
  playlists:    "Playlists",
  players:      "Players",
  media:        "Arquivos de MÃ­dia",
  insertions:   "Acumulador de InserÃ§Ãµes",
  stats:        "EstatÃ­sticas por AgÃªncia",
  webhooks:     "Webhooks",
  playlistlogs: "Logs de ExibiÃ§Ã£o (Playlist)",
  users:        "UsuÃ¡rios",
  auditlog:     "Log de Auditoria",
  settings:     "ConfiguraÃ§Ãµes",
};

const SESSION_KEY = "mediaos_session";

function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
}
function saveSession(s) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch {}
}
function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch {}
}

export default function App() {
  const [page,       setPage]       = useState("dashboard");
  const [apiBase,    setApiBase]    = useState(API_BASE);
  const [apiOnline,  setApiOnline]  = useState(null);
  const [session,    setSession]    = useState(() => loadSession()); // { user, access_token, refresh_token }
  const [showDrop,   setShowDrop]   = useState(false);
  const [showProfile,setShowProfile]= useState(false);
  const toasts = useToasts();

  // Injeta o token em todas as requisiÃ§Ãµes assim que a sessÃ£o muda
  useEffect(() => {
    tokenStore.token = session?.access_token || null;
    window._mediaos_token = session?.access_token || null; // exposto para download de relatÃ³rios
  }, [session]);

  // Escuta evento de expiraÃ§Ã£o de token (401 capturado pelo api object)
  useEffect(() => {
    const handler = () => {
      toast.error("SessÃ£o expirada. FaÃ§a login novamente.");
      handleLogout(false);
    };
    window.addEventListener("auth:expired", handler);
    return () => window.removeEventListener("auth:expired", handler);
  }, []);

  // Health check periÃ³dico
  useEffect(() => {
    const check = async () => {
      try {
        const r = await fetch(apiBase.replace("/api/v1", "") + "/health");
        setApiOnline(r.ok);
      } catch { setApiOnline(false); }
    };
    check();
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, [apiBase]);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    if (!showDrop) return;
    const h = () => setShowDrop(false);
    setTimeout(() => window.addEventListener("click", h), 0);
    return () => window.removeEventListener("click", h);
  }, [showDrop]);

  // â”€â”€ Auth handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  function handleLogin(data) {
    const s = { user: data.user, access_token: data.access_token, refresh_token: data.refresh_token };
    tokenStore.token = data.access_token;
    setSession(s);
    saveSession(s);
    toast.success(`Bem-vindo, ${data.user.name}!`);
  }

  async function handleLogout(callApi = true) {
    if (callApi && session?.refresh_token) {
      try { await api.post("/auth/logout", { refresh_token: session.refresh_token }); } catch {}
    }
    tokenStore.token = null;
    setSession(null);
    clearSession();
    setPage("dashboard");
    setShowDrop(false);
  }

  function handleProfileUpdated(updatedUser) {
    const s = { ...session, user: updatedUser };
    setSession(s);
    saveSession(s);
  }

  // â”€â”€ Se nÃ£o tem sessÃ£o â†’ tela de login â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (!session) {
    return (
      <>
        <style>{CSS}</style>
        <div className="toast-container">
          {toasts.map(t => (
            <div key={t.id} className={`toast ${t.type}`}>
              <span>{t.type === "success" ? "âœ“" : t.type === "error" ? "âœ•" : "â„¹"}</span>
              {t.msg}
            </div>
          ))}
        </div>
        <LoginScreen onLogin={handleLogin} />
      </>
    );
  }

  const currentUser = session.user;
  const userRole    = currentUser?.role || "viewer";
  const userInitial = currentUser?.name?.[0]?.toUpperCase() || "U";
  const canAdmin    = ["superadmin","admin"].includes(userRole);

  // Filtra pÃ¡ginas visÃ­veis de acordo com o papel
  const visiblePages = ALL_PAGES.filter(p =>
    !p.roles || p.roles.includes(userRole)
  );

  // Garante que a pÃ¡gina atual Ã© visÃ­vel para o papel do usuÃ¡rio
  const navPages  = visiblePages.filter(p => p.key !== "settings");
  const curPageDef = visiblePages.find(p => p.key === page);
  const activePage = curPageDef ? page : "dashboard";

  return (
    <>
      <style>{CSS}</style>

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.type === "success" ? "âœ“" : t.type === "error" ? "âœ•" : "â„¹"}</span>
            {t.msg}
          </div>
        ))}
      </div>

      {/* Profile Modal */}
      {showProfile && (
        <ProfileModal
          user={currentUser}
          onClose={() => setShowProfile(false)}
          onUpdated={handleProfileUpdated}
        />
      )}

      <div className="layout">
        {/* â”€â”€ SIDEBAR â”€â”€ */}
        <aside className="sidebar">
          <div className="sidebar-logo">
            <div className="logo-mark">MEDIA<span>OS</span></div>
            <div className="logo-sub">Campaign Manager</div>
          </div>

          <div className="nav-section">
            <div className="nav-label">NavegaÃ§Ã£o</div>
            {navPages.filter(p => p.key !== "settings").map(p => (
              <div key={p.key}
                className={`nav-item ${activePage === p.key ? "active" : ""}`}
                onClick={() => setPage(p.key)}>
                <span className="nav-icon">{p.icon}</span>
                {p.label}
              </div>
            ))}
          </div>

          <div className="nav-section" style={{ marginTop: "auto" }}>
            <div className={`nav-item ${activePage === "settings" ? "active" : ""}`}
              onClick={() => setPage("settings")}>
              <span className="nav-icon">âš™</span>
              ConfiguraÃ§Ãµes
            </div>
          </div>

          {/* API status */}
          <div className="sidebar-footer">
            <div className="api-status">
              <div className={`status-dot ${apiOnline === true ? "online" : apiOnline === false ? "offline" : ""}`} />
              {apiOnline === null ? "Verificando..." : apiOnline ? "API conectada" : "API offline"}
            </div>
            <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: "var(--muted)", marginTop: 6 }}>
              v2.0 Â· FastAPI + PostgreSQL
            </div>
          </div>

          {/* User menu */}
          <div style={{ position: "relative" }}>
            {showDrop && (
              <div className="user-dropdown" onClick={e => e.stopPropagation()}>
                <div className="user-dropdown-item" onClick={() => { setShowProfile(true); setShowDrop(false); }}>
                  <span>ðŸ‘¤</span> Meu Perfil
                </div>
                {canAdmin && (
                  <div className="user-dropdown-item" onClick={() => { setPage("users"); setShowDrop(false); }}>
                    <span>ðŸ‘¥</span> Gerenciar UsuÃ¡rios
                  </div>
                )}
                {canAdmin && (
                  <div className="user-dropdown-item" onClick={() => { setPage("auditlog"); setShowDrop(false); }}>
                    <span>ðŸ“‹</span> Log de Auditoria
                  </div>
                )}
                <div className="user-dropdown-sep" />
                <div className="user-dropdown-item danger" onClick={() => handleLogout(true)}>
                  <span>ðŸšª</span> Sair
                </div>
              </div>
            )}
            <div className="user-menu" onClick={e => { e.stopPropagation(); setShowDrop(d => !d); }}>
              <div className="user-avatar">{userInitial}</div>
              <div className="user-info">
                <div className="user-name">{currentUser?.name}</div>
                <div className="user-role">
                  <span className={`role-badge ${userRole}`}>{userRole.toUpperCase()}</span>
                </div>
              </div>
              <span style={{ color: "var(--muted)", fontSize: 12 }}>â‹¯</span>
            </div>
          </div>
        </aside>

        {/* â”€â”€ MAIN â”€â”€ */}
        <main className="main">
          <div className="topbar">
            <h1 className="page-title">{PAGE_TITLES[activePage]}</h1>
            <div className="topbar-actions">
              {apiOnline === false && (
                <div style={{ background: "#ef444420", border: "1px solid #ef444430", borderRadius: "var(--radius-sm)", padding: "6px 14px", fontSize: 12, color: "var(--danger)" }}>
                  âš  API offline
                </div>
              )}
              {/* Badge do usuÃ¡rio na topbar */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--accent3)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff" }}>{userInitial}</div>
                <span style={{ fontSize: 13, color: "var(--muted)" }}>{currentUser?.name}</span>
                <span className={`role-badge ${userRole}`}>{userRole.toUpperCase()}</span>
              </div>
            </div>
          </div>

          <div className="content">
            {activePage === "dashboard"     && <Dashboard />}
            {activePage === "agencies"      && <AgenciesPage />}
            {activePage === "clients"       && <ClientsPage />}
            {activePage === "campaigns"     && <CampaignsPage />}
            {activePage === "playlists"     && <PlaylistsPage />}
            {activePage === "players"       && <PlayersPage />}
            {activePage === "media"         && <MediaPage />}
            {activePage === "insertions"    && <InsertionsPage />}
            {activePage === "stats"         && <StatsPage />}
            {activePage === "webhooks"      && <WebhooksPage />}
            {activePage === "playlistlogs"  && <PlaylistLogsPage />}
            {activePage === "users"         && canAdmin && <UsersPage currentUser={currentUser} />}
            {activePage === "auditlog"      && canAdmin && <AuditLogPage />}
            {activePage === "settings"      && <SettingsPage apiBase={apiBase} setApiBase={setApiBase} />}
          </div>
        </main>
      </div>
    </>
  );
}

