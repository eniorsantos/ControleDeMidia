# 🛠️ MediaCast — Manual Técnico

**Versão:** 2.7 (backend) / 3.4.1 (player) | **Data:** Dezembro 2026  
**Arquitetura, Implementação e Operação**

---

## 🏗️ Visão Geral da Arquitetura

```
┌─────────────────────┐     HTTPS/JSON      ┌──────────────────────┐
│  media-admin-panel  │ ◄─────────────────► │      backend-v2      │
│  React 18 + Vite    │   JWT Bearer +      │  FastAPI + SQLAlchemy│
│  :5173 (dev)        │   HMAC signed URLs  │  + PostgreSQL/SQLite │
└─────────────────────┘                     │  :8000               │
                                            └──────────┬───────────┘
┌─────────────────────┐     Signed URL (sem JWT)        │
│  media-player-app   │ ◄───────────────────────────────┤
│  React 18 + Vite    │   X-Device-ID (rate limit)      │
│  :5174 (dev)        │                                 │
└─────────────────────┘                                 ▼
      │                                       ┌──────────────────────┐
      │ IndexedDB (outbox/queue/cache)        │  Celery Worker       │
      │ localStorage (cfg, device_id)         │  ffmpeg transcoding  │
      └──────────────────────────────────────► │  Redis broker        │
                                               └──────────────────────┘
```

### Componentes
| Componente | Stack | Porta | Papel |
|------------|-------|-------|-------|
| **backend-v2** | Python 3.11+, FastAPI, SQLAlchemy 2.0 async, Alembic | 8000 | API REST, auth, RBAC, transcoding, webhooks, métricas |
| **media-admin-panel** | React 18, Vite 5, Recharts, Playwright | 5173 | Dashboard administrativo (CRUD, monitoramento) |
| **media-player-app** | React 18, Vite 5 (single-file JSX ~3500 linhas) | 5174 | Player digital signage 24/7 |
| **Redis** | Redis 7 | 6379 | Celery broker + rate limit storage (produção) |
| **PostgreSQL** | PostgreSQL 16 (dev: SQLite via `media_dev.db`) | 5432 | Persistência principal |

---

## 🐍 Backend (FastAPI)

### Estrutura
```
backend-v2/app/
├── config.py                  # pydantic-settings (.env)
├── database.py                # AsyncEngine, Base, get_db, FK PRAGMA (SQLite)
├── main.py                    # FastAPI app, CORS, routers, exception handlers, /metrics
├── models/__init__.py         # SQLAlchemy models (12 entidades)
├── schemas/__init__.py        # Pydantic v2 schemas (Create/Update/Response/Detail)
├── routers/                   # 14 routers
├── services/
│   ├── deps.py                # RBAC policy-based
│   ├── rate_limit.py          # SlowAPI (limiter + play_limiter)
│   ├── playlist_signed_url.py # HMAC-SHA256 sign/verify
│   ├── media_service.py       # Upload + ffprobe
│   ├── transcode_service.py   # ffmpeg + Celery dispatch
│   ├── webhook_service.py     # dispatch_event + HMAC signature
│   └── metrics.py             # Prometheus (Counters/Histograms/Gauges)
└── workers/transcode_worker.py # Celery app + tasks
```

### Models (Entidades)
| Model | Tabela | Highlights |
|-------|--------|-----------|
| `Agency` | `agencies` | FK para clientes/users |
| `Client` | `clients` | FK agency_id, campaigns |
| `Campaign` | `campaigns` | Status enum (draft/active/paused/finished), daily window, daily_insertions |
| `MediaFile` | `media_files` | **campaign_id nullable** (v2.7, ON DELETE SET NULL), ffprobe metadata (width/height/duration/resolution) |
| `MediaTranscode` | `media_transcodes` | UNIQUE (media_file_id, profile), progress 0-100, status enum |
| `InsertionLog` | `insertion_logs` | UNIQUE (campaign_id, log_date) → acumula |
| `Playlist` | `playlists` | Slug único, cover, items |
| `PlaylistItem` | `playlist_items` | FK media_file_id **ON DELETE CASCADE** (v2.7), position |
| `PlaylistViewLog` | `playlist_view_logs` | **idempotency_key UNIQUE** + **synced INDEX** (v2.1) |
| `User` | `users` | Role enum, JWT refresh tokens, permissions overrides |
| `UserPermission` | `user_permissions` | Override granular por usuário |
| `Webhook` / `WebhookLog` | `webhooks`/`webhook_logs` | Events list, HMAC secret, delivery log |
| `AuditLog` | `audit_logs` | Quem fez o quê e quando |
| `Player` | `players` | device_id, **resolution enum + resolution_custom** (v2.6) |

### Routers & Endpoints
Base: `http://localhost:8000/api/v1` — docs em `/docs` (Swagger)

| Router | Prefixo | Endpoints principais |
|--------|---------|---------------------|
| `auth.py` | `/auth` | login (form), refresh, logout, me (GET/PATCH), users CRUD, audit |
| `agencies.py` | `/agencies` | CRUD |
| `clients.py` | `/clients` | CRUD |
| `campaigns.py` | `/campaigns` | CRUD + status change (dispara webhooks) |
| `media.py` | `/media` | upload (multipart), download (**público**), list, `/transcodes` (per-mídia + global), `/transcode/{id}/file` |
| `insertions.py` | `/insertions` | create/accumulate (upsert por campaign+date), list, summary, PATCH/DELETE, webhook `insertion.synced` |
| `playlists.py` | `/playlists` | CRUD, `by-slug/{slug}` (**público**), `{slug}/play` (**público + signed URL + rate limit**), `{slug}/signed-url`, items bulk, reorder |
| `playlist_logs.py` | `/playlist-logs` | POST (público, idempotente), `/ack`, `/retry`, GET list/pending/summary/**by-media**, DELETE (admin) |
| `players.py` | `/players` | CRUD + `/{id}/config` (retorna settings) + `/by-device/{device_id}/config` (**público**, config + signed URL da playlist vinculada) |
| `reports.py` / `stats.py` | `/reports`, `/stats` | Agregados para dashboard |
| `users.py` | `/users` | CRUD + role management + tokens |
| `webhooks.py` | `/webhooks` | CRUD + test + logs |

### Autenticação & RBAC

**JWT (2 tokens):**
- Access: 60 min (Bearer)
- Refresh: 7 dias (revogável, tabela `refresh_tokens`)
- Algoritmo: HS256, `SECRET_KEY` via .env

**Policy-based RBAC (v2.2):**
```python
# Hierarquia de papéis
superadmin ⊃ admin ⊃ operator ⊃ viewer

# Mecanismo:
# 1. UserRole.default_permissions() → conjunto base
# 2. UserPermission → overrides (grant/revoke específico)
# 3. require_permission(Permission.X) → validação em tempo real

# Shortcuts em services/deps.py:
require_media_upload, require_campaign_create,
require_playlist_signed, require_user_role, require_audit_read,
require_playlist_log_read, require_playlist_log_ack,
require_playlist_log_retry, require_playlist_log_delete,
require_insertion_create/read/update/delete/sync, ...
```

### Segurança

#### Signed URLs (HMAC-SHA256) — `services/playlist_signed_url.py`
```python
# Geração:
sign_playlist_url(slug, ttl_seconds)
# payload = f"{slug}:{exp_timestamp}"
# sig = HMAC-SHA256(PLAY_SIGNING_KEY, payload) → hex[:16] (128 bits)

# Validação:
verify_playlist_signature(slug, exp, sig) → (bool, error_msg)
# hmac.compare_digest (tempo constante)
# Janela: 60s ≤ TTL ≤ 7 dias (PLAY_URL_TTL_SECONDS)

# Endpoint /play:
# 1. Extraindo exp/sig da query string
# 2. Verifica expiracao + assinatura
# 3. play_limiter (60/min por X-Device-ID)
# 4. Fallback compatível sem assinatura (se validacao falhar)
```

#### Rate Limiting — `services/rate_limit.py` (SlowAPI)
| Limiter | Escopo | Chave | Limite |
|---------|--------|-------|--------|
| `play_limiter` | `/play` público | `X-Device-ID` → `device:{id}` | 60/min |
| `limiter` | Endpoints autenticados | `user:{id}` | Por role: superadmin/admin=300, operator=120, viewer=60, anon=30 (todos/min) |

Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` (429).

#### Idempotência — `playlist_view_logs`
```
POST /playlist-logs/
{
  "playlist_slug": "...", "media_id": 42, "viewed_at": "...",
  "device_id": "player-xxxx",
  "idempotency_key": "slug:42:timestamp:device_id"   ← UNIQUE INDEX
}
→ Se key já existe: 200 { "duplicate": true } (não cria)
```

### Webhooks — `services/webhook_service.py`
```python
await dispatch_event(db, event, payload, agency_id=None)
# 1. Busca webhooks ativos cujo events[] inclui o evento
# 2. POST payload JSON + headers:
#    X-MediaOS-Signature: sha256=<HMAC(secret, body)>
#    X-MediaOS-Event: <evento>
# 3. Log em webhook_logs (status_code, duration, error)
# 4. Métricas: webhook_dispatches_total, webhook_delivery_duration_seconds
```
Eventos automáticos: `campaign.started`, `campaign.finished`, `campaign.paused`, `insertion.synced`.

### Transcoding Assíncrono (Celery + ffmpeg)
```
POST /media/upload (vídeo)
  → media_service.save_upload + ffprobe metadata
  → create_transcode_jobs(db, media_file)
      → jobs por perfil em TRANSCODE_PROFILES + thumbnail
  → celery process_transcode_task.delay(job_id)

Celery worker (app/workers/transcode_worker.py):
  task_time_limit=7200, prefetch_multiplier=1
  max_retries=3, retry_delay exponencial (base 60s)

ffmpeg comandos (transcode_service.py):
  Vídeo:  -i in.mp4 -c:v libx264 -b:v {bitrate}k -c:a aac -movflags +faststart out.mp4
  Thumb:  -ss {THUMBNAIL_TIME} -i in.mp4 -frames:v 1 -vf scale=320:-2 out.jpg

Progress: parse de stderr ffmpeg → UPDATE media_transcodes SET progress=N
Status: pending → queued → running → completed | failed
```

### Métricas Prometheus (`GET /metrics`, sem auth)
| Família | Métrica |
|---------|---------|
| HTTP | `http_request_duration_seconds` (histograma por método/rota/status) |
| Auth | `auth_logins_total`, `auth_refresh_total` |
| Campaigns | `campaign_created_total`, `campaign_status_changes_total`, `active_campaigns` (gauge) |
| Insertions | `insertions_recorded_total{campaign_id}` |
| Playlists | `playlist_plays_total{slug,result}` |
| Logs | `playlist_logs_received_total{result}` (success/duplicate), `pending_playlist_logs` (gauge) |
| Media | `media_uploads_total{type,result}` |
| Transcoding | `transcode_jobs_total{status}`, `transcode_duration_seconds`, `pending_transcode_jobs` (gauge) |
| Webhooks | `webhook_dispatches_total{event,status}`, `webhook_delivery_duration_seconds` |
| Rate Limit | Custom handler 429 → counter |

### Migrations (Alembic)
```
001_initial_with_users      → Tabelas base + Users/RBAC
002_add_webhooks_stats      → Webhooks + WebhookLogs
003_add_playlist_view_logs  → PlaylistViewLog
3708d1d61fa7                → MediaTranscode
37438dbd2ec5                → idempotency_key UNIQUE + synced INDEX
609de00b6973                → Player resolution + resolution_custom (v2.6)
b74e26eecfbe                → media_files.campaign_id NULL + ON DELETE SET NULL (v2.7)
14e12cab1008 (HEAD)         → playlist_items.media_file_id ON DELETE CASCADE (v2.7)
```
```powershell
python -m alembic upgrade head       # aplicar
python -m alembic revision --autogenerate -m "msg"  # nova
python -m alembic downgrade -1       # reverter
```

> **v2.7 — Delete cascade:** `passive_deletes=True` nos relationships; excluir mídia remove `playlist_items` (CASCADE) e zera `campaign_id` dos demais (SET NULL).

---

## 📺 Player App (React)

### Arquitetura
Single-file `src/media-player-app.jsx` (~3500 linhas) + `main.jsx` entry. Estado central no componente `App`, persistido em `localStorage` (`mediacast_settings_v2`).

### State Principal
| State | Fonte | Persistência |
|-------|-------|--------------|
| `session` | `/auth/login` | localStorage (tokens) |
| `cfg` | DEFAULT_CFG + `/players/{id}/config` | localStorage `mediacast_settings_v2` |
| `mediaFiles` | `GET /playlists/{slug}/play` (signed URL) | Memória |
| `curIdx` | Playback atual | Memória |
| `queue` | IndexedDB `mediacast_queue` | IndexedDB |
| `isOnline` | `window.online/offline` | Memória |
| `ntp` | `useNTPSync` hook | Memória |
| `deviceId` | Geração UUID v1 → `cfg.deviceId` | localStorage |

### DEFAULT_CFG (resumo)
```javascript
{
  mode: "playlist", volume: 0.8, loop: true, shuffle: false,  // v3.4: apenas playlist
  imgDur: 8, splitLayout: "off", gridLayout: "off",
  flexLayout: "off",          // v3.4: off|main-side|left-stack|top-bottom|
                              //        quad-split|hero-3|video-wall|portrait-main
  customLayout: null,         // v3.4: { name, zones: [{x,y,w,h}] } (0-100%) — criado no Admin Panel
  resolution: "fill", customWidth: 1920, customHeight: 1080,
  tickerOn, tickerText, tickerSpeed, overlayOn, overlayText, overlayPos, overlaySize,
  scanlines, vignette, pip, hudAlways, ntpSync, kioskTimer,
  deviceId: "player-xxxxxxxx"
}
```

### Sistema de Layouts (prioridade decrescente)
```
1. customLayout (cfg.customLayout)   → CustomCell (absoluto %, preview canvas)
2. flexLayout (FLEX_LAYOUTS)         → FlexCell (CSS Grid, colSpan/rowSpan)
3. gridLayout (GRID_LAYOUTS)         → GridCell (grid-template-areas)
4. splitLayout (SPLIT_LAYOUTS)       → SplitCell (slot A + B)
5. default                           → mídia única tela cheia
```

**Distribuição round-robin:** zona `i` recebe `mediaFiles[(curIdx + i) % mediaFiles.length]` — cada zona roda loop independente a partir da posição deslocada.

**CustomCell:** posicionamento absoluto por porcentagem (`left/top/width/height: %`), vídeo `object-fit: cover`, imagens com `imgDur`. `CustomLayoutEditor` (Admin Panel): canvas drag/resize (pointer events), presets, validação min 5%, aviso de overlap, save em `cfg.customLayout` do Player.

### Hooks Customizados
| Hook | Função |
|------|--------|
| `useClock()` | HH:MM:SS tick 1s |
| `useInterval(fn, ms)` | setInterval com cleanup |
| `useNTPSync(apiBase, enabled)` | 3 fetch paralelos → mediana de offsets → `{ offset, stratum, quality }` |
| `useToasts()` | Notificações ok/warn/err/info (auto-dismiss) |
| `useMediaUrl(media, apiBase, isOnline)` | Blob URL (cache) se offline / network URL se online |

### IndexedDB — 3 Databases
```
mediacast_outbox / playlist_logs
  { id, playlist_slug, media_id, media_name, media_type, duration_secs,
    device_id, viewed_at, idempotency_key, created_at, synced, retries }
  Índices: synced, playlist_slug, device_id, created_at

mediacast_queue / playlist_queue
  { id, item_id, media_id, original_name, media_type, resolution,
    duration_seconds, playlist_slug, device_id, position, scheduled_at,
    status, play_count, created_at }
  Índices: playlist_slug, device_id, position, scheduled_at, status

mediacast_media_cache / media_files
  { media_id (PK), playlist_slug, media_type, original_name, stored_name,
    mime_type, size, data: ArrayBuffer, cached_at, last_accessed }
  Config: MAX 500MB · TTL 30d · LRU eviction · cleanup a cada 1h
```

### Outbox Sync (background 30s)
```javascript
syncOutboxLogs(base):
  logs = outboxGetUnsynced(50)
  for log: POST /playlist-logs/ (com idempotency_key)
    ok    → outboxMarkSynced(log.id)
    fail  → outboxIncrementRetry(log.id)  // backoff exponencial
  if sent > 0: POST /playlist-logs/ack { log_ids: [ids enviados] }
  → retorna { sent, failed }
```

### Fluxo de Load Playlist (Signed URL)
```javascript
async function loadPlaylist(slug):
  1. signed = POST /playlists/{slug}/signed-url { ttl_seconds }     (JWT)
  2. resp  = GET  {signed_url}  headers: { "X-Device-ID": deviceId } (sem JWT)
     └─ rate limit: 60/min por device (headers X-RateLimit-*)
  3. setMediaFiles(resp.items)
  4. mediaCachePreloadPlaylist(items, slug, apiBase, onProgress)    (fire-and-forget)
     └─ baixa cada mídia p/ IndexedDB (500MB/LRU)
```

### Auto-Configuração via Device ID (Player ID) — **NOVO v3.4**
O player agora suporta configuração automática completa via **Device ID** (Player ID), eliminando seleção manual de playlists.

**Fluxo:**
```javascript
async function loadPlayerConfig(deviceId):
  // 1. Buscar configuração completa do backend
  resp = GET /api/v1/players/by-device/{deviceId}/config   (público, sem auth)
  
  // 2. Aplicar TODAS as configurações do player vindas do backend
  cfg = {
    width, height, resolution, resolution_custom,
    ticker_on, ticker_text, ticker_speed,
    overlay_on, overlay_text, overlay_pos, overlay_size,
    fit_mode, transition, img_dur,
    scanlines, vignette, pip, hud_always,
    split_layout, grid_layout, flex_layout, custom_layout,
    kiosk_timer, ntp_sync,
    device_id  // salvo no localStorage
  }
  setCfg(cfg)
  saveToLocalStorage()
  
  // 3. Carregar playlist via signed URL (já incluída na resposta)
  await loadPlaylistBySignedUrl(playlist.signed_url)
```

**Endpoint Backend:** `GET /players/by-device/{device_id}/config`
- Público (sem JWT)
- Retorna: `player` (todos os settings) + `playlist` (com `signed_url`)
- Valida: player existe, `is_active=true`, playlist vinculada e `status=active`

**UI no Player App (Sidebar):**
- Campo **"PLAYER ID (Admin Panel)"** acima de "Modo de Exibição"
- Botão **"🔍 BUSCAR"** → dispara fetch e auto-aplica config
- Device ID salvo em `localStorage` (`mediacast_settings_v2.deviceId`)

**Workflow Admin → Player:**
1. Admin Panel → **Players** → Novo/Editar
2. Preencher **Device ID** (ex: `LOJA-SP-01`, `TOTEM-CENTRO-03`)
3. Vincular **Playlist** ativa
4. Salvar
5. Player App → Sidebar → Digitar Device ID → Clicar **BUSCAR**
6. Configuração + Playlist carregadas automaticamente

### Kiosk / Quiosque
- `K` toggle: esconde sidebar, controles e HUD (sem botão na UI — barra inferior removida v3.4)
- `kioskTimer`: auto-exit após N minutos (opcional)
- Recomendado para produção: `F` fullscreen + `K` kiosk

### Build & Deploy
```powershell
npm run build   # vite → dist/ (base: './' para subpath)
```
Deploy estático (nginx/IIS/any static host). Player funciona **offline** com cache IndexedDB após primeiro preload.

---

## 🖥️ Admin Panel (React)

### Estrutura
`src/media-admin-panel.jsx` (monolítico ~195KB) + páginas auxiliares (`PlayersPage.jsx`, `PlaylistLogsPage.jsx`).

### Páginas
| Página | Endpoints consumidos |
|--------|---------------------|
| Dashboard | `/stats/*`, `/campaigns/`, `/reports/*` (Recharts) |
| Agências / Clientes | CRUD `/agencies`, `/clients` |
| Campanhas | CRUD `/campaigns` + status + mídias vinculadas |
| Mídias | `/media/upload` (drag-drop), list, download, delete |
| Transcoding | `GET /media/transcodes` (global, filtros), download, retry |
| Playlists | CRUD + itens (reorder drag-drop) + **Gerar Signed URL** |
| Inserções | CRUD `/insertions` + **por mídia** (`/playlist-logs/by-media` + busca `media_name`) + export CSV |
| Logs | `/playlist-logs/` list/pending/summary + DELETE |
| Usuários | CRUD + roles + audit log |
| Webhooks | CRUD + test + logs de entrega |
| Players | CRUD + **resolução personalizada** (480p–4K + custom W×H) |
| Configurações | API URL, tema, backup/restore |

### Dashboard Stats Endpoint — `GET /stats/dashboard` (v3.4 Atualizado)

Retorna métricas globais do sistema para o dashboard do Admin Panel:

```json
{
  "summary": {
    "agencies": 5,
    "clients": 42,
    "campaigns_total": 12,
    "campaigns_active": 5,
    "playlists": 8,
    "media_files": 156,
    "storage_mb": 2048.5
  },
  "insertions": {
    "today": 124,
    "month": 3456,
    "all_time": 45231
  },
  "players": {
    "total": 10,
    "active": 7,
    "online": 5,
    "offline": 2
  },
  "media_storage": {
    "total_mb": 2048.5,
    "by_type": [
      { "type": "image", "count": 89, "size_mb": 512.3 },
      { "type": "video", "count": 67, "size_mb": 1536.2 }
    ]
  },
  "daily_insertions": [
    { "date": "2026-12-01", "total": 45 },
    { "date": "2026-12-02", "total": 52 }
  ]
}
```

**Campos:**
| Campo | Descrição |
|-------|-----------|
| `summary` | Totais gerais (agências, clientes, campanhas, playlists, mídias, armazenamento) |
| `insertions` | Inserções hoje / mês / total |
| `players` | **NOVO v3.4** — `total` (cadastrados), `active` (`is_active=true`), `online` (visto nos últimos 5 min), `offline` (ativos mas offline) |
| `media_storage` | **NOVO v3.4** — `total_mb` + breakdown `by_type` (image/video) com `count` e `size_mb` |
| `daily_insertions` | Últimos 14 dias para gráfico de barras |

### Auth no Frontend
- Axios interceptors: injeta `Bearer {access_token}`
- 401 → tenta `/auth/refresh` → retry automático (1x) → redirect `/login`
- Sessão em localStorage

### Design System
CSS-in-JS custom (sem libs): Orbitron/Rajdhani/Share Tech Mono, paleta neon (cyan `#00f5c4`, blue `#00aaff`, amber `#ffb300`, green `#00e676`, red `#ff3355`), tema escuro com `:root` CSS vars.

---

## 🔄 Fluxos de Sistema (End-to-End)

### 1. Upload → Transcoding → Playlist → Exibição → Log
```
Admin: upload vídeo
  → POST /media/upload (multipart, 500MB max)
  → ffprobe: width/height/duration/resolution
  → create_transcode_jobs (1080p/720p/480p + thumbnail)
  → Celery: ffmpeg → progress 0-100 → completed
Admin: cria playlist + adiciona mídias (items/reorder)
  → Gera signed URL (TTL 24h default)
Player: recebe URL
  → GET /play?exp&sig (X-Device-ID)
  → loop playback + cache IndexedDB
  → a cada mídia: POST /playlist-logs/ (idempotente)
  → 30s: sync + ACK → synced=true
Admin: monitora em Logs/Inserções + dashboard
```

### 2. Rate Limit Cycle (player)
```
60ª req/min do device → 429 + Retry-After: N
player: aguarda backoff → reenvia (outbox preserva ordem)
produção: RATE_LIMIT_STORAGE=redis:// (shared multi-instance)
```

### 3. Webhook Dispatch (campanha)
```
PATCH /campaigns/{id} → status=active
  → dispatch_event("campaign.started", payload, agency_id)
  → para cada webhook ativo com evento:
      POST url (JSON + X-MediaOS-Signature)
  → webhook_logs: {status_code, duration_ms, error}
  → métricas prometheus
```

---

## ⚙️ Configuração (Variáveis de Ambiente)

### Obrigatórias
| Var | Descrição |
|-----|-----------|
| `DATABASE_URL` | `postgresql+asyncpg://user:pass@host:5432/db` (dev: sqlite) |
| `DATABASE_URL_SYNC` | Synchronous (Alembic/ffprobe) |
| `SECRET_KEY` | JWT — `python -c "import secrets; print(secrets.token_hex(32))"` |
| `PLAY_SIGNING_KEY` | HMAC signed URLs (outra chave) |

### Transcoding
| Var | Padrão |
|-----|--------|
| `FFMPEG_PATH` / `FFPROBE_PATH` | `ffmpeg` / `ffprobe` |
| `TRANSCODE_ENABLED` / `THUMBNAIL_ENABLED` | `True` |
| `THUMBNAIL_TIME` | `00:00:05` |
| `TRANSCODE_PROFILES` | `1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k` |
| `CELERY_BROKER_URL` / `CELERY_RESULT_BACKEND` | `redis://localhost:6379/0` |

### Upload / Segurança
| Var | Padrão |
|-----|--------|
| `MAX_FILE_SIZE_MB` | `500` |
| `ALLOWED_IMAGE_EXTENSIONS` | `jpg,jpeg,png` |
| `ALLOWED_VIDEO_EXTENSIONS` | `mp4,mov,avi,webm,mkv` |
| `PLAY_URL_TTL_SECONDS` | `86400` (24h) |
| `RATE_LIMIT_ENABLED` | `True` |
| `RATE_LIMIT_STORAGE` | `memory://` → produção: `redis://` |

---

## 🐳 Produção (Docker)

```bash
cd backend-v2
docker-compose up --build -d
docker exec media_api python -m alembic upgrade head
```
Serviços: `postgres:16-alpine` · `redis:7-alpine` · `api` (uvicorn) · `worker` (celery). Volumes: `./uploads` + postgres/redis data.

**Checklist produção:**
- [x] `SECRET_KEY` e `PLAY_SIGNING_KEY` geradas (64 hex)
- [x] `RATE_LIMIT_STORAGE=redis://redis:6379/1`
- [x] HTTPS (reverse proxy nginx) — Signed URLs exigem mesma base
- [x] `FIRST_ADMIN_*` alterados após 1º boot
- [x] `/metrics` exposto só para scraper (Grafana), não público
- [x] Player: `F` + `K` (fullscreen + kiosk), NTP sync ON

---

## 🧪 Testes

### Backend (pytest) — 76 testes
```powershell
pytest -v                 # todos
pytest -m unit            # 39 unit (schemas)
pytest -m integration     # 37 integration (auth, media, playlists, logs, webhooks...)
pytest --cov=app          # cobertura
```
Fixtures em `tests/conftest.py`: DB SQLite in-mem, tokens JWT, entidades base.

### Admin Panel (Playwright) — 33 specs × 3 browsers = 99
```powershell
npm run test:e2e          # headless (Chromium/Firefox/WebKit, workers:1)
npm run test:e2e:headed   # com UI
npm run test:e2e:ui       # interativo
```

---

## 🐛 Troubleshooting Técnico

| Problema | Diagnóstico | Correção |
|----------|-------------|----------|
| 500 no upload de vídeo | ffmpeg ausente | `FFMPEG_PATH` correto; `ffmpeg -version` no worker |
| Transcode parado em `queued` | Worker Celery não roda | `celery -A app.workers.transcode_worker worker --loglevel=info`; Redis alcançável |
| `429 Too Many Requests` em `/play` | Mesma `X-Device-ID` repetida | Verificar device_id único por player; `RATE_LIMIT_STORAGE` em Redis p/ multi-instance |
| `401 Invalid signature` em `/play` | TTL expirou ou `PLAY_SIGNING_KEY` divergente entre instâncias | Gerar nova signed URL; sincronizar chave |
| Duplicatas nos logs | Player sem `idempotency_key` (versão antiga) | Atualizar player v3.1+; UNIQUE INDEX bloqueia no banco |
| Delete de mídia falha (FK) | Rodando < v2.7 | `alembic upgrade head` (CASCADE em playlist_items) |
| SQLite + FK não enforced | Falta PRAGMA | Já aplicado via event listener em `database.py` (v2.7) |
| Webhook 500 no target | Ver `webhook_logs.error_message` | Corrigir URL/secret; teste manual via Admin → Webhooks → Test |
| Grafana sem métricas | Endpoint bloqueado | `GET /metrics` sem auth — verificar firewall/ingress |
| Admin 401 em loop | Refresh expirado + clock skew | Sincronizar relógio do host; logout/login |
| Player: layout custom não renderiza | `zones` vazia ou w/h < 5 | Validar `cfg.customLayout.zones` no DevTools |
| Player ID não limpa no campo de busca | `onChange` com `if(v)` bloqueava string vazia | Atualizar player v3.4+ (fix: remover `if(v)` no handler) |
| Admin: busca não encontra por Device ID | Backend filtra apenas por `name` | Backend v2.7+: busca agora inclui `device_id` (GET /players/?search=...) |

---

## 📈 Monitoramento

| Fonte | O quê |
|-------|-------|
| `GET /metrics` | Latência HTTP, 429s, auth, uploads, transcoding, webhooks, logs pendentes |
| `webhook_logs` | Entregas falhadas (5xx, timeout) |
| `/playlist-logs/pending` | Acúmulo de `synced=false` (players offline) |
| `media_transcodes.status=failed` | Jobs de transcoding (retry via endpoint) |
| `audit_logs` | Ações de usuários (quem/quando) |

Sugestão Grafana: dashboard com `http_request_duration_seconds:95`, `pending_playlist_logs`, `pending_transcode_jobs`, `webhook_dispatches_total{status="5xx"}`.

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**

---

*Manual técnico gerado a partir da análise do código — backend v2.7 / player v3.4.1 — Dezembro 2026*