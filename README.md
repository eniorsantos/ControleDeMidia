# 🎬 CONTROLE DE MÍDIA — Ecossistema Completo

Sistema profissional de **Digital Signage / Gestão de Mídia** com arquitetura moderna, segurança avançada e player robusto para produção 24/7.

---

## 🏗️ Arquitetura do Projeto

```
CONTROLE_DE_MIDIA/
├── backend-v2/              # 🐍 FastAPI + PostgreSQL (API REST + Auth + Signed URLs + Transcoding)
├── media-admin-panel/       # ⚛️ React 18 + Vite (Dashboard administrativo)
├── media-player-app/        # 📺 React 18 + Vite (Player Digital Signage — Web)
├── media-player-builds/     # 📦 Builds instaláveis (NOVO v3.4)
│   ├── desktop/             # 🖥️ Electron → Windows (.exe NSIS/Portable) + Linux (AppImage/.deb)
│   └── mobile/              # 📱 Capacitor → Android (APK/AAB)
├── MANUAL_USUARIO.md        # 📖 Manual do usuário (Player v3.4.1)
├── MANUAL_TECNICO.md        # 🛠️ Manual técnico (Arquitetura completa)
└── README.md                # Este arquivo
```

---

## 🚀 Início Rápido (Windows)

### 1. Backend
```powershell
cd backend-v2
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# Edite .env com suas credenciais PostgreSQL
python -m alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
→ API: http://localhost:8000/docs

### 2. Admin Panel
```powershell
cd media-admin-panel
npm install
npm run dev
```
→ UI: http://localhost:5173 (login: admin@mediaos.com / Admin@1234)

### 3. Player App
```powershell
cd media-player-app
npm install
npm run dev
```
→ Player: http://localhost:5174

---

## ✨ Funcionalidades Principais

| Módulo | Destaques |
|--------|-----------|
| **Backend** | FastAPI async, SQLAlchemy 2.0, JWT (access/refresh), **RBAC Policy-based 4 níveis**, **Webhooks de Campanha**, Auditoria, **Transcoding Assíncrono (Celery + ffmpeg)**, **Prometheus /metrics** |
| **Admin** | CRUD completo, Dashboard com Recharts, Design System custom CSS-in-JS, **Signed URL Generator** |
| **Player** | Multi-mode (Campanha/Playlist), Split-screen, PiP, Outbox IndexedDB, NTP Multi-source, **Drag-drop Queue**, **Signed URLs + Rate Limit**, **Device ID Persistente** |

---

## 🔐 Segurança Avançada (Implementado)

### Signed URLs — HMAC-SHA256
```
POST /api/v1/playlists/{slug}/signed-url  →  Gera URL assinada (expira em 24h default)
GET  /api/v1/playlists/{slug}/play?exp=...&sig=...  →  Player consome SEM auth
```
- Assinatura truncada a 128 bits (16 chars hex)
- Validação em tempo constante (`hmac.compare_digest`)
- TTL configurável via `PLAY_URL_TTL_SECONDS` (60s a 7 dias)
- Fallback compatível para URLs não assinadas

### Rate Limiting por Device
```
Endpoint /play: 60 req/min por X-Device-ID (header) ou device_id (query)
Storage: memory:// (produção: Redis via RATE_LIMIT_STORAGE)
Headers: X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After
```

### Idempotência + Outbox Pattern
```javascript
// Player gera idempotency_key única
const key = `${playlist_slug}:${media_id}:${viewed_at}:${device_id}`;

// Salva no IndexedDB (NUNCA falha) → Tenta enviar → Se falha, retry automático 30s
// Backend: UNIQUE INDEX em idempotency_key evita duplicatas
// ACK: POST /playlist-logs/ack { log_ids: [...] } marca synced=true
```

### NTP Multi-source
```
Fontes: Cloudflare (time.cloudflare.com) + Google (time.google.com) + WorldTimeAPI
Algoritmo: Mediana dos offsets válidos → Classificação Stratum 1-5
Badge visual: 🟢 Stratum 1 (≤10ms)  🟡 Stratum 2-3  🔴 Stratum 4-5
```

---

## 🎬 Transcoding Assíncrono + Thumbnails (NOVO v2.2)

### Pipeline Completo
```
Upload Vídeo (POST /media/upload)
    ↓
Criação automática de jobs MediaTranscode (perfis + thumbnail)
    ↓
Celery Worker (Redis broker) processa em background
    ↓
ffmpeg: libx264 + AAC + faststart (vídeo) | frame único (thumbnail)
    ↓
Progresso em tempo real (0-100%) via stderr parsing
    ↓
Concluído: GET /media/{id}/transcodes → status + download
```

### Perfis de Transcoding (Configurável)
```
TRANSCODE_PROFILES="1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k"
```
- **1080p**: 1920×1080 @ 5000 kbps
- **720p**: 1280×720 @ 2500 kbps
- **480p**: 854×480 @ 1000 kbps
- **Thumbnail**: frame em 00:00:05 (configurável), 320px largura

### Endpoints de Transcoding
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | `/media/{media_id}/transcodes` | Lista jobs com status/progresso |
| POST | `/media/{media_id}/transcodes/retry` | Reencoda jobs falhados |
| GET | `/media/transcode/{transcode_id}/file` | Download arquivo (vídeo/thumbnail) |

### Status dos Jobs
| Status | Descrição |
|--------|-----------|
| `pending` | Aguardando criação |
| `queued` | Na fila do Celery |
| `running` | Processando (progress 0-99%) |
| `completed` | Finalizado com sucesso (progress 100%) |
| `failed` | Erro (ver `error_message`) |

### Infraestrutura Necessária
```bash
# Redis (Celery broker)
docker run -d -p 6379:6379 --name redis redis:7-alpine

# ffmpeg/ffprobe (transcoding)
# Windows: choco install ffmpeg
# Linux: apt install ffmpeg

# Worker Celery
celery -A app.workers.transcode_worker worker --loglevel=info
```

---

## 📊 Base de Dados — Migrations

```powershell
# Ver status
python -m alembic current

# Histórico
python -m alembic history
# 001_initial_with_users        → Tabelas base + Users/RBAC
# 002_add_webhooks_stats        → Webhooks + WebhookLogs
# 003_add_playlist_view_logs    → PlaylistViewLog (view logs)
# 3708d1d61fa7                  → MediaTranscode (transcoding/thumbnail)
# 37438dbd2ec5 (HEAD)           → + idempotency_key (UNIQUE) + synced (INDEX)
```

### Tabela `media_transcodes` (NOVA v2.2)
| Coluna | Tipo | Constraints | Descrição |
|--------|------|-------------|-----------|
| `id` | SERIAL | PK | Identificador |
| `media_file_id` | INTEGER | FK, NOT NULL, INDEX | Referência à mídia |
| `profile` | VARCHAR(50) | INDEX | "1080p", "720p", "480p", "thumbnail" |
| `output_path` | VARCHAR(1000) | NULL | Caminho físico do arquivo |
| `output_name` | VARCHAR(500) | NULL | Nome do arquivo de saída |
| `width` | INTEGER | NULL | Largura do vídeo |
| `height` | INTEGER | NULL | Altura do vídeo |
| `bitrate_kbps` | INTEGER | NULL | Bitrate em kbps |
| `file_size_bytes` | INTEGER | NULL | Tamanho final |
| `status` | ENUM | NOT NULL, INDEX | pending/queued/running/completed/failed |
| `error_message` | TEXT | NULL | Detalhes do erro |
| `progress` | INTEGER | DEFAULT 0 | 0-100 |
| `started_at` | TIMESTAMPTZ | NULL | Início do processamento |
| `completed_at` | TIMESTAMPTZ | NULL | Fim do processamento |
| `created_at` | TIMESTAMPTZ | DEFAULT now() | Criação do job |
| `updated_at` | TIMESTAMPTZ | ON UPDATE | Última atualização |

**Constraint:** `UNIQUE (media_file_id, profile)` — um job por perfil por mídia.

### Tabela `playlist_view_logs` (atualizada v2.1)
| Coluna | Tipo | Constraints | Descrição |
|--------|------|-------------|-----------|
| `id` | SERIAL | PK | Identificador |
| `playlist_slug` | VARCHAR(300) | NOT NULL, INDEX | Slug da playlist |
| `playlist_name` | VARCHAR(300) | NULL | Nome (cache) |
| `media_id` | INTEGER | NULL | FK opcional MediaFile |
| `media_name` | VARCHAR(500) | NULL | Nome da mídia |
| `media_type` | VARCHAR(20) | NULL | image \| video \| html |
| `duration_secs` | NUMERIC(10,2) | NULL | Tempo real exibido |
| `device_id` | VARCHAR(200) | NULL | ID do player |
| `viewed_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | Timestamp exibição |
| `idempotency_key` | VARCHAR(200) | UNIQUE INDEX | Chave deduplicação |
| `synced` | BOOLEAN | NOT NULL DEFAULT false, INDEX | Confirmado via ACK |

---

## 🎮 Player App — Recursos Avançados

### Modos de Exibição
| Modo | Descrição |
|------|-----------|
| **Playlist** | Loop/shuffle, duração por item, logs automáticos por mídia |

> **Nota v3.4:** Modo **Campanha removido** — apenas Playlist mode permanece para simplicidade.

### Layouts Split-Screen (Tecla `Z` cicla)
- `off` — Tela cheia
- `h2` — 2 colunas horizontais
- `v2` — 2 linhas verticais
- `grid2x2` — 4 quadrantes
- `main-side` — Principal + lateral
- `pip` — Picture-in-Picture

### Layouts Flexíveis (Grid Multi-Zona) — v3.4
| Layout | Zonas | Descrição |
|--------|-------|-----------|
| `main-side` | 2 | Principal (66%) + Lateral (33%) |
| `left-stack` | 3 | Lateral empilhada (33%) + 2 à direita (66% cada) |
| `top-bottom` | 2 | Topo (50%) + Base (50%) |
| `quad-split` | 4 | 2×2 quadrantes iguais |
| `hero-3` | 4 | Hero (50%×50%) + 3 menores (25%×25% cada) |
| `video-wall` | 6 | 3×2 grid uniforme (6 zonas iguais) |
| `portrait-main` | 3 | Principal retrato (33%×66%) + 2 laterais (66%×33% cada) |

> **Prioridade de renderização:** Custom Layout → Flex Layout → Grid Layout → Split Screen → Single Media
> **Distribuição de mídia:** Round-robin a partir do `curIdx` da playlist ativa — cada zona toca mídia independente em loop.

### Layout Personalizado (Custom Layout) — v3.4
**Criação exclusiva no Admin Panel** → Players ▸ Editar ▸ Layout Personalizado
- **Editor Visual no Admin:** Canvas 100%×100% com drag/resize de zonas
- **Posicionamento por porcentagem:** x, y, width, height (0-100%)
- **Presets Rápidos:** Hero+3, Video Wall 3×2, Grid 2×2, Main+Sidebar, 3 Colunas, 2 Linhas
- **Validações:** Zonas não podem ter width/height < 5%, overlap warning visual
- **Persistência:** Salvo no Player via `cfg.customLayout` (nome, zonas[]) — sobrevive a reload
- **Ativação no Player:** Toggle "Ativar Layout Personalizado" na sidebar do Player

### Fila Persistente + Drag-Drop (v3.1)
```
IndexedDB: mediacast_queue / playlist_queue
Índices: playlist_slug, device_id, position, scheduled_at, status

Features:
✅ Reordenação arrastando (lista de mídias)
✅ Agendamento por item (scheduled_at)
✅ Status: pending → playing → done / skipped
✅ Contador de execuções (play_count)
✅ Ações em massa: reset status, limpar fila
✅ Acesso via aba "📋 Playlist Queue" no sidebar (apenas modo Playlist)
```

### Outbox Background Sync
```javascript
// A cada 30s (useInterval)
syncOutboxLogs(base) → { sent, failed }
→ POST /playlist-logs/  (com idempotency_key)
→ Se OK: marca synced local
→ Se falha: incrementa retries, backoff exponencial
→ ACK periódico: POST /playlist-logs/ack { log_ids }
```

### Cache Offline de Mídia (NOVO v3.2)
```javascript
// IndexedDB: mediacast_media_cache / media_files
// Config: 500MB max, TTL 30 dias, LRU eviction

Features:
✅ Download automático ao carregar playlist (loadPlaylist)
✅ Preload manual via sidebar "💾 Cache"
✅ useMediaUrl hook: blob URL offline, network URL online
✅ GridCell/SplitCell mostram badge ◉ quando cacheado
✅ Network listeners: toast ONLINE/OFFLINE + auto-switch
✅ Stats periódicas (30s) + cleanup automático (1h)
✅ PanelCache: actions preload/cleanup/clear + lista mídias

Storage Schema:
{
  media_id, playlist_slug, media_type, original_name,
  stored_name, mime_type, size, data: ArrayBuffer,
  cached_at, last_accessed
}
```

---

## 📡 Endpoints Principais

### Autenticação
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/auth/login` | Login (form-urlencoded) |
| POST | `/auth/refresh` | Renovar access_token |
| POST | `/auth/logout` | Revogar refresh_token |
| GET/PATCH | `/auth/me` | Perfil do usuário |

### Campanhas & Inserções
| Método | Rota | Papel |
|--------|------|-------|
| GET | `/campaigns/` | viewer+ |
| POST/PATCH | `/campaigns/` | operator+ |
| GET | `/insertions/` | viewer+ |
| POST | `/insertions/` | operator+ |
| GET | `/insertions/summary` | viewer+ |

### Playlists
| Método | Rota | Papel | Notas |
|--------|------|-------|-------|
| GET | `/playlists/` | viewer+ | Lista paginada |
| POST | `/playlists/` | operator+ | Criar com itens |
| GET | `/playlists/by-slug/{slug}` | **público** | Player consome |
| GET | `/playlists/{slug}/play` | **público** | **Requer signed URL** |
| POST | `/playlists/{slug}/signed-url` | operator+ | Gera URL assinada |
| PATCH | `/playlists/{id}` | operator+ | Atualizar |
| POST | `/playlists/{id}/items/bulk` | operator+ | Adição em lote |
| PUT | `/playlists/{id}/items/reorder` | operator+ | Drag-drop order |

### Playlist Logs (Público — Player)
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/playlist-logs/` | Registrar exibição (idempotente) |
| POST | `/playlist-logs/ack` | Confirmar logs sincronizados |
| POST | `/playlist-logs/retry` | Buscar logs pendentes |
| GET | `/playlist-logs/pending` | Lista não confirmados (auth) |
| GET | `/playlist-logs/summary` | Agregado por playlist/mídia (auth) |

### Mídias & Upload
| Método | Rota | Notas |
|--------|------|-------|
| POST | `/media/upload` | Multipart, valida tipo/tamanho |
| GET | `/media/{id}/download` | **Público** — Player baixa |
| GET | `/media/` | Lista com filtros |

### Transcoding (NOVO v2.2 / v2.4)
| Método | Rota | Notas |
|--------|------|-------|
| GET | `/media/{media_id}/transcodes` | Lista jobs + progresso |
| POST | `/media/{media_id}/transcodes/retry` | Reencoda falhados |
| GET | `/media/transcode/{transcode_id}/file` | Download transcodificado |
| GET | `/media/transcodes` | **NOVO v2.4** Lista global com filtros (profile, status, campaign) |

### Prometheus Metrics (NOVO v2.3)
| Método | Rota | Notas |
|--------|------|-------|
| GET | `/metrics` | Métricas Prometheus (sem auth) |

### Webhooks — Eventos de Campanha (NOVO v2.3)
Os webhooks configurados em `/api/v1/webhooks/` agora disparam eventos automáticos para campanhas:

| Evento | Trigger | Payload |
|--------|---------|---------|
| `campaign.started` | Campanha muda para status `active` | `{id, name, status, start_date, end_date, daily_insertions, agency_id, client_id}` |
| `campaign.finished` | Campanha muda para status `finished` | `{id, name, status, start_date, end_date, daily_insertions, agency_id, client_id}` |
| `campaign.paused` | Campanha muda para status `paused` | `{id, name, status, start_date, end_date, daily_insertions, agency_id, client_id}` |
| `insertion.synced` | Inserção registrada/atualizada via `/api/v1/insertions/` | `{campaign_id, campaign_name, log_date, insertions}` |

**Configuração:** No cadastro do webhook, inclua estes eventos na lista `events`:
```json
{
  "name": "Meu Webhook",
  "url": "https://meu-sistema.com/webhook",
  "events": ["campaign.started", "campaign.finished", "campaign.paused", "insertion.synced"],
  "secret": "chave-secreta-para-hmac"
}
```

**Assinatura HMAC:** O header `X-MediaOS-Signature` contém `sha256=<hash>` para verificação de integridade.

---

## ⚙️ Variáveis de Ambiente (.env)

```env
# =============================================
# BANCO DE DADOS
# =============================================
DATABASE_URL=postgresql+asyncpg://postgres:password@localhost:5432/media_db
DATABASE_URL_SYNC=postgresql://postgres:password@localhost:5432/media_db

# =============================================
# APLICAÇÃO
# =============================================
APP_NAME="Media Campaign API"
APP_VERSION="2.2.0"
DEBUG=True

# =============================================
# UPLOAD DE ARQUIVOS
# =============================================
UPLOAD_DIR=uploads
MAX_FILE_SIZE_MB=500
ALLOWED_IMAGE_EXTENSIONS=jpg,jpeg,png
ALLOWED_VIDEO_EXTENSIONS=mp4,mov,avi,webm,mkv

# =============================================
# SERVIDOR
# =============================================
HOST=0.0.0.0
PORT=8000

# =============================================
# SEGURANÇA / JWT
# =============================================
SECRET_KEY=TROQUE-ESTA-CHAVE-EM-PRODUCAO-use-openssl-rand-hex-32
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
REFRESH_TOKEN_EXPIRE_DAYS=7
FIRST_ADMIN_EMAIL=admin@mediaos.com
FIRST_ADMIN_PASSWORD=Admin@1234
FIRST_ADMIN_NAME=Administrador

# =============================================
# SIGNED URLs (Playlist /play)
# =============================================
PLAY_SIGNING_KEY=CHAVE-ASSINATURA-PLAY-TROQUE-EM-PRODUCAO
PLAY_URL_TTL_SECONDS=86400

# =============================================
# RATE LIMITING
# =============================================
RATE_LIMIT_ENABLED=True
RATE_LIMIT_STORAGE=memory://  # produção: redis://localhost:6379

# =============================================
# TRANSCODING / THUMBNAILS (v2.2)
# =============================================
FFMPEG_PATH=ffmpeg
FFPROBE_PATH=ffprobe
TRANSCODE_ENABLED=True
THUMBNAIL_ENABLED=True
THUMBNAIL_TIME=00:00:05
TRANSCODE_PROFILES=1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k

# =============================================
# CELERY (Transcoding assíncrono)
# =============================================
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/0
```

---

## 🐳 Docker (Produção)

```bash
cd backend-v2
docker-compose up --build -d
docker exec media_api python -m alembic upgrade head
```

```yaml
# docker-compose.yml
services:
  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]
    volumes: [redis_data:/data]
    healthcheck: { test: ["CMD", "redis-cli", "ping"] }

  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: media_db
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: password
    ports: ["5432:5432"]
    volumes: [postgres_data:/var/lib/postgresql/data]
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"] }

  api:
    build: .
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
    environment:
      DATABASE_URL: postgresql+asyncpg://postgres:password@postgres:5432/media_db
      DATABASE_URL_SYNC: postgresql://postgres:password@postgres:5432/media_db
      CELERY_BROKER_URL: redis://redis:6379/0
      CELERY_RESULT_BACKEND: redis://redis:6379/0
    ports: ["8000:8000"]
    volumes: [./uploads:/app/uploads]

  worker:
    build: .
    command: celery -A app.workers.transcode_worker worker --loglevel=info
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
    environment:
      DATABASE_URL: postgresql+asyncpg://postgres:password@postgres:5432/media_db
      CELERY_BROKER_URL: redis://redis:6379/0
      CELERY_RESULT_BACKEND: redis://redis:6379/0
    volumes: [./uploads:/app/uploads]

volumes: { postgres_data: {}, redis_data: {} }
```

---

## 🔧 Desenvolvimento

### Estrutura de Pastas (Backend)
```
app/
├── config.py              # Settings (pydantic-settings)
├── database.py            # AsyncEngine, Base, get_db
├── main.py                # FastAPI, CORS, Exception handlers
├── models/__init__.py     # Todos os models SQLAlchemy
├── schemas/__init__.py    # Pydantic schemas (request/response)
├── routers/               # Um arquivo por recurso
│   ├── agencies.py
│   ├── clients.py
│   ├── campaigns.py
│   ├── media.py           # Inclui endpoints de transcoding
│   ├── insertions.py
│   ├── playlists.py       # Inclui /play + signed-url
│   ├── playlist_logs.py   # Logs públicos + idempotência
│   ├── auth.py            # Login, refresh, users, audit, RBAC
│   └── webhooks.py
├── services/
│   ├── deps.py            # Dependências auth (policy-based RBAC)
│   ├── rate_limit.py      # SlowAPI limiters (play_limiter, limiter)
│   ├── playlist_signed_url.py  # HMAC sign/verify
│   ├── media_service.py   # Upload, ffprobe metadados
│   └── transcode_service.py    # ffmpeg + progress + Celery tasks
└── workers/
    └── transcode_worker.py     # Celery app + tasks
```

### Comandos Úteis
```powershell
# Nova migration
python -m alembic revision --autogenerate -m "descrição"

# Aplicar / Reverter
python -m alembic upgrade head
python -m alembic downgrade -1

# Testes Backend (pytest)
pytest -v                    # Todos os testes
pytest -m unit              # Apenas unitários
pytest -m integration       # Apenas integração
pytest --cov=app            # Com cobertura
pytest -x                   # Para no primeiro erro

# Testes Frontend (Playwright)
cd media-admin-panel
npm run test:e2e            # Headless
npm run test:e2e:headed     # Com UI
npm run test:e2e:ui         # Modo interativo
npm run test:e2e:install    # Instalar browsers

# Lint
ruff check app/

# Worker Celery (terminal separado)
celery -A app.workers.transcode_worker worker --loglevel=info
```

---

## 📦 Builds Instaláveis (NOVO v3.4) — `media-player-builds/`

O player web (`media-player-app`) agora possui builds nativos para **produção 24/7** em três plataformas:

| Plataforma | Tecnologia | Formatos | Uso Recomendado |
|------------|------------|----------|-----------------|
| **Windows** | Electron 31 | `.exe` (NSIS Installer + Portable) | PCs, mini-PCs, TVs Box Windows |
| **Linux** | Electron 31 | `AppImage` (universal) + `.deb` (Debian/Ubuntu) | Raspberry Pi, PCs Linux, servidores |
| **Android** | Capacitor 6 | `APK` (direct) + `AAB` (Play Store) | Tablets, TVs Box Android, painéis dedicados |

### 🖥️ Desktop (Electron) — `media-player-builds/desktop/`
```bash
cd media-player-builds/desktop
npm install
npm run build:win    # Windows: Setup.exe + Portable.exe
npm run build:linux  # Linux: AppImage + .deb
```
**Recursos nativos:**
- ✅ **Kiosk Mode** real (`setKiosk(true)`) — tela cheia travada, sem bordas
- ✅ **Auto-start no boot** (Registro Windows / systemd Linux)
- ✅ **Protocolo `mediacast://`** — abre player via link (ex: `mediacast://playlist/minha-playlist`)
- ✅ **Frameless + Immersive** — ideal para digital signage
- ✅ **Single Instance** — previne múltiplas execuções
- ✅ **Auto-play policy** — vídeos tocam sem interação do usuário
- ✅ **IPC Bridge** — `electronAPI` para kiosk, displays, auto-start, quit/restart

### 📱 Mobile (Capacitor/Android) — `media-player-builds/mobile/`
```bash
cd media-player-builds/mobile
npm install
npx cap sync
npm run build:android:prod  # AAB para Play Store / APK para distribuição direta
```
**Recursos nativos:**
- ✅ **Kiosk Mode Real** (Device Owner) — `lockTaskMode`, não sai do app, barra oculta
- ✅ **Screen Pinning** (fallback sem Device Owner)
- ✅ **Auto-start no boot** (`BOOT_COMPLETED` + `LOCKED_BOOT_COMPLETED`)
- ✅ **Wake Lock** (`PARTIAL_WAKE_LOCK`) — tela acesa 24/7
- ✅ **Immersive Fullscreen** (`SYSTEM_UI_FLAG_IMMERSIVE_STICKY`)
- ✅ **Foreground Service** — reprodução em background com notificação
- ✅ **Network Monitoring** — online/offline + cache offline IndexedDB
- ✅ **Haptics** — feedback tátil
- ✅ **Permissões especiais**: `SYSTEM_ALERT_WINDOW`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `KIOSK_MODE`

### 🔧 Configuração de Produção
```bash
# Desktop — Assinatura de código (Windows)
export CSC_LINK=/path/to/cert.p12
export CSC_KEY_PASSWORD=senha
npm run build:win

# Android — Keystore de release
# Crie android/keystore.properties (NÃO commite!):
storeFile=release.keystore
storePassword=xxx
keyAlias=mediacast
keyPassword=xxx
```

### 📁 Estrutura dos Builds
```
media-player-builds/
├── README.md                 # Documentação completa de build
├── desktop/
│   ├── package.json          # electron-builder (NSIS + AppImage + deb)
│   ├── main.js               # Main process: kiosk, IPC, single-instance
│   ├── preload.js            # Secure bridge (contextIsolation + sandbox)
│   ├── src/electron-integration.js  # APIs: kiosk, displays, auto-start
│   └── build/
│       ├── icon.svg          # Fonte vetorial
│       ├── generate-icons.js # Script sharp (PNGs)
│       └── installer.nsh     # NSIS custom: protocolo, auto-start, firewall
└── mobile/
    ├── capacitor.config.ts   # Config: kiosk, permissions, plugins
    ├── src/capacitor-integration.js # Bridge: network, wake lock, haptics
    └── android/              # Projeto nativo completo
        ├── app/src/main/java/.../MainActivity.java  # KioskPlugin, BootReceiver, AdminReceiver
        ├── app/src/main/AndroidManifest.xml         # Permissões kiosk, boot, wake, foreground
        └── app/build.gradle                       # minSdk 24, target 34, ProGuard
```

> **Documentação completa:** `media-player-builds/README.md`, `media-player-builds/desktop/README.md`, `media-player-builds/mobile/README.md`

---

## 📝 Changelog Recente

| Data | Versão | Componente | Mudança |
|------|--------|------------|---------|
| 2026-12 | **v3.4.1** | **Player App** | **Player ID Auto-Config** — Campo "PLAYER ID (Admin Panel)" no sidebar busca config completa + playlist via Device ID (`GET /players/by-device/{id}/config`). Auto-aplica: resolução, layouts, ticker, overlay, efeitos, custom layout. |
| 2026-12 | **v3.4.1** | **Player App** | **Campo Player ID Limpar** — Fix no handler `onChange` permitia limpar o campo (removido `if(v)` que bloqueava string vazia). |
| 2026-12 | **v3.4.1** | **Admin Panel** | **Busca por Device ID** — Endpoint `GET /players/` agora filtra por `device_id` além de `name` (busca `ILIKE` em ambos). |
| 2026-12 | **v3.4.1** | **Builds** | **Versão 3.4.1** — `media-player-app`, `media-player-builds/desktop` (Electron), `media-player-builds/mobile` (Capacitor/Android) atualizados com fixes acima. |
| 2026-12 | **v3.4** | **Admin Panel** | **Dashboard aprimorado** — Cards de métricas agora incluem **"Players Ativos"** (ativos + online/total) e breakdown de **Armazenamento por Tipo** (image/video com count e size_mb). Backend: `GET /stats/dashboard` retorna `players` (total/active/online/offline) e `media_storage.by_type`. |
| 2026-12 | **v3.4** | **Player Builds** | **Builds Instaláveis Nativos** — `media-player-builds/desktop` (Electron: Windows .exe NSIS/Portable + Linux AppImage/.deb) + `media-player-builds/mobile` (Capacitor: Android APK/AAB). Kiosk mode real, auto-start boot, wake lock, immersive fullscreen, protocolo `mediacast://`, foreground service. |
| 2026-12 | **v3.4** | **Player App** | **Layouts Flexíveis (FLEX_LAYOUTS)** — 7 layouts pré-definidos com zonas de tamanhos variados (main-side, left-stack, top-bottom, quad-split, hero-3, video-wall, portrait-main). Grid CSS com `grid-template-areas` + round-robin media distribution. |
| 2026-12 | **v3.4** | **Player App** | **Layout Personalizado (Custom Layout)** — **Criação movida para Admin Panel** (Players → Editar → Layout Personalizado). Player apenas ativa/desativa via toggle. Editor visual com canvas drag/resize, 6 presets, validação overlap. Prioridade máxima de renderização. |
| 2026-12 | **v3.4** | **Player App** | **Modo Campanha removido** — Apenas modo **Playlist** permanece. Seleção de modo eliminada; player inicia direto em Playlist. |
| 2026-12 | **v3.4** | **Player App** | **Abas PLAYER, QUEUE, SCHEDULE removidas** do sidebar — Restam: Campanha (modo), Stats, Cache, Playlist Queue (quando playlist selecionada). |
| 2026-12 | **v3.4** | **Player App** | **Barra inferior (ctrl-bar) removida** — Controles play/pause/next/prev/volume/ticker/fade/layout-cycle/pip/kiosk/log/report/hotkeys/sync **apenas via teclado**. Botão fullscreen (▩) movido para **sidebar User Bar** (próximo ao logout). |
| 2026-12 | **v2.7** | **Admin Panel** | **Inserções por Mídia** — Página "Inserções" agora exibe quantidade de inserções/views **por mídia** (agregado de `playlist_view_logs`), não agrupado por campanha. Terminologia unificada para "Inserções" (era "Exibições"). |
| 2026-12 | **v2.7** | **Admin Panel** | **Busca de Mídia** — Filtro de busca por nome da mídia na página Inserções (campo "Buscar mídia..."). |
| 2026-12 | **v2.7** | **Backend** | **GET `/playlist-logs/by-media`** — Novo parâmetro `media_name` para filtro server-side (ILIKE parcial, case-insensitive). |

## 📝 Changelog Recente (Anterior)

| Data | Versão | Componente | Mudança |
|------|--------|------------|---------|
| 2026-12 | **v2.6** | **Admin Panel** | **Resolução Personalizada para Players** — Selector de resolução (480p/720p/1080p/1440p/4K/Personalizado) + inputs largura/altura custom + coluna na tabela |
| 2026-12 | **v2.6** | **Backend** | **Player Model** — + `resolution` (VideoResolution enum) + `resolution_custom` (String) + migration Alembic |
| 2026-12 | **v2.6** | **Player App** | **Configuração Resolução** — Suporte a `custom` width/height no `/config` endpoint |
| 2026-11 | **v2.5** | **Testing** | **E2E Tests (Playwright + pytest)** — Auth, Campaigns, Media, Playlists, Webhooks, Users, Dashboard (33 tests × 3 browsers = 99 total) |
| 2026-11 | **v2.5** | **Backend** | **Unit Tests** — Schemas validation (39 tests), **Integration Tests** — Auth, Media, Transcoding, Campaigns, Playlist Logs, Agencies, Clients, Webhooks (37 tests) = 76 total |
| 2026-11 | **v2.4** | **Admin Panel** | **Transcoding Job Monitoring UI** — Tabela paginada com filtros (profile, status, campaign), progress bars, download/retry actions, detail modal |
| 2026-11 | **v2.4** | **Backend** | **GET /media/transcodes** — Endpoint global de listagem com filtros e joins para nomes de mídia/campanha |
| 2026-11 | **v2.3** | **Backend** | **Prometheus Metrics** `/metrics` — HTTP, Auth, Campaigns, Webhooks, Transcoding, Media, Playlist Logs, Rate Limit |
| 2026-11 | **v2.3** | **Backend** | **Webhooks de Campanha** — `campaign.started/finished/paused`, `insertion.synced` disparados automaticamente |
| 2026-11 | v2.3 | Backend | **Prometheus Metrics** `/metrics` — HTTP, Auth, Campaigns, Webhooks, Transcoding, Media, Playlist Logs, Rate Limit |
| 2026-11 | v2.3 | Backend | **Webhooks de Campanha** — `campaign.started/finished/paused`, `insertion.synced` disparados automaticamente |
| 2026-11 | v2.2 | Backend | **Transcoding Assíncrono** Celery + ffmpeg (profiles 1080p/720p/480p) |
| 2026-11 | v2.2 | Backend | **Thumbnails Automáticos** geração no upload de vídeo |
| 2026-11 | v2.2 | Backend | **MediaTranscode model** + progress tracking + retry endpoint |
| 2026-11 | v2.2 | Backend | **Worker Celery** com retry exponencial (max 3) |
| 2026-11 | v2.1 | Backend | **RBAC Policy-based** — Permissões granulares por recurso/ação |
| 2026-11 | v2.1 | Backend | **Signed URLs** HMAC-SHA256 para `/play` + TTL configurável |
| 2026-11 | v2.1 | Backend | **Rate Limiting** 60/min por device no endpoint público |
| 2026-11 | v2.1 | Backend | **Playlist Logs** reescrito: idempotency_key, synced, ACK, retry, pending |
| 2026-11 | v2.1 | Backend | **Migration** `37438dbd2ec5`: + idempotency_key (UNIQUE) + synced (INDEX) |
| 2026-11 | v3.1 | Player | **Queue Persistence** IndexedDB + Drag-drop reorder + Agendamento |
| 2026-11 | v3.1 | Player | **PanelPlaylistQueue** nova aba no sidebar com status/play_count |
| 2026-11 | v3.1 | Player | **NTP Multi-source** (Cloudflare/Google/WorldTimeAPI) + Stratum badges |
| 2026-11 | v3.1 | Player | **Outbox Pattern** IndexedDB para logs + retry exponencial + ACK |
| 2026-11 | v3.1 | Player | **Signed URLs + Rate Limit** integração completa com backend v2.1 |
| 2026-11 | v3.3 | Player | **Device ID Persistente** — ID único salvo no localStorage, sobrevivente a reloads |
| 2026-11 | v3.2 | Player | **Cache Offline Mídia** IndexedDB (500MB, TTL 30d, LRU) + Network Detection |

---

## 🗺️ Roadmap (Próximos Passos)

- [x] **Webhooks Campanha** — Disparos em start/pause/finish/insertion ✅ **v2.3**
- [x] **Métricas Prometheus** — `/metrics` para Grafana ✅ **v2.3**
- [x] **Notificações Webhook** — Transcoding completed/failed ✅ **v2.3**
- [x] **Admin Panel** — UI para monitorar transcoding jobs ✅ **v2.4**
- [x] **Testes E2E** — Playwright (admin/player) + pytest (API) ✅ **v2.5**
- [x] **Builds Nativos Player** — Electron (Win/Linux) + Capacitor (Android) ✅ **v3.4**
- [x] **Kiosk Mode Real** — Device Owner Android + Frameless Desktop ✅ **v3.4**
- [x] **Auto-start Boot** — Registro Windows + BOOT_COMPLETED Android ✅ **v3.4**
- [ ] **Auto-updater** — Electron-updater + Play Store in-app updates
- [ ] **MDM Integration** — Android Enterprise / Windows Intune policies

---

## 📄 Licença

Proprietário — Uso interno autorizado.

---

> **Dica:** Para produção, **sempre** gere `SECRET_KEY` e `PLAY_SIGNING_KEY` com `openssl rand -hex 32` e configure `RATE_LIMIT_STORAGE=redis://...` e `CELERY_BROKER_URL=redis://...`.