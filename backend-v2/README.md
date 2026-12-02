# 🎬 Media Campaign API v2.7

Backend completo em **Python + FastAPI + PostgreSQL** para gestão de campanhas de mídia e playlists.

**Novidades v2.7:** **Cascade Delete & Nullable campaign_id** — `passive_deletes=True` em relationships, `campaign_id` nullable com `ON DELETE SET NULL`, delete de mídia em playlists funciona (CASCADE), remoção de campanha preserva mídias.
**Novidades v2.6:** **Player Resolution Config** — `resolution` (VideoResolution enum) + `resolution_custom` (String) no model Player + migration.
**Novidades v2.5:** **E2E Tests (Playwright + pytest)** — 76 testes totais (39 unit + 37 integration) — Todos passando.
**Novidades v2.4:** **GET /media/transcodes** — Endpoint global com filtros + joins.
**Novidades v2.3:** **Prometheus Metrics** (`/metrics`), **Webhooks de Campanha** (start/pause/finish/insertion).
**Novidades v2.2:** **Transcoding Assíncrono** (Celery + ffmpeg), **Thumbnails Automáticos**, **RBAC Policy-based** permissions.

---

## 📁 Estrutura

```
backend-v2/
├── app/
│   ├── __init__.py
│   ├── config.py              # Settings via .env (pydantic-settings)
│   ├── database.py            # AsyncEngine, Base, get_db
│   ├── main.py                # FastAPI, CORS, routers, exception handlers
│   ├── models/
│   │   └── __init__.py        # Agency, Client, Campaign, MediaFile,
│   │                          # MediaTranscode, InsertionLog, Playlist, PlaylistItem,
│   │                          # PlaylistViewLog, User, UserPermission, Webhook, AuditLog,
│   │                          # **Player** (+ resolution, resolution_custom v2.6)
│   ├── schemas/
│   │   └── __init__.py        # Pydantic schemas (request/response) — Player + resolution
│   ├── routers/
│   │   ├── agencies.py        # CRUD /api/v1/agencies
│   │   ├── clients.py         # CRUD /api/v1/clients
│   │   ├── campaigns.py       # CRUD /api/v1/campaigns + status
│   │   ├── media.py           # Upload + CRUD + download + **Transcoding** /api/v1/media
│   │   ├── insertions.py      # CRUD /api/v1/insertions + summary
│   │   ├── playlists.py       # CRUD + itens + /play + signed-url
│   │   ├── playlist_logs.py   # Logs públicos + idempotência + ACK/retry
│   │   ├── auth.py            # Login, refresh, users, audit, **RBAC Policy-based**
│   │   ├── webhooks.py        # Webhooks + logs
│   │   └── players.py         # CRUD Players (+ resolution config v2.6)
│   ├── services/
│   │   ├── deps.py            # **Policy-based RBAC** (require_permission, shortcuts)
│   │   ├── rate_limit.py      # SlowAPI limiters (play_limiter, limiter)
│   │   ├── playlist_signed_url.py  # HMAC sign/verify para /play
│   │   ├── media_service.py   # Upload, validação, ffprobe metadados
│   │   └── transcode_service.py    # ffmpeg + progress tracking + Celery jobs
│   └── workers/
│       └── transcode_worker.py     # Celery app + tasks (process_transcode_task)
├── migrations/
│   ├── env.py                 # Config Alembic
│   ├── script.py.mako         # Template de migration
│   └── versions/              # Migrations geradas
│       ├── 001_initial_with_users.py
│       ├── 002_add_webhooks_stats.py
│       ├── 003_add_playlist_view_logs.py
│       ├── 3708d1d61fa7_add_media_transcodes_table_for_async_.py  # Transcoding
│       ├── 37438dbd2ec5_add_idempotency_key_and_synced_to_.py  # Idempotency + synced
│       ├── 609de00b6973_add_resolution_and_resolution_custom_to_.py  # Player resolution v2.6
│       ├── b74e26eecfbe_make_campaign_id_nullable_in_media_.py  # campaign_id nullable v2.7
│       └── 14e12cab1008_update_playlist_items_fk_for_cascade_.py  # playlist_items FK v2.7
├── uploads/
│   ├── images/                # JPG, PNG
│   ├── videos/                # MP4, MOV, AVI, WEBM, MKV
│   └── transcodes/            # Arquivos transcodificados + thumbnails (auto-criado)
├── .env.example
├── alembic.ini
├── docker-compose.yml
├── Dockerfile
├── requirements.txt
└── README.md
```

---

## 🚀 Como Rodar (Windows)

### Pré-requisitos
- Python 3.11+ — https://python.org
- PostgreSQL 15+ — https://postgresql.org
- **Redis** (Celery broker) — https://redis.io (ou Docker)
- **ffmpeg/ffprobe** (transcoding) — https://ffmpeg.org

### 1. Configurar ambiente
```powershell
cd backend-v2
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Configurar banco
```powershell
copy .env.example .env
# Edite .env com suas credenciais PostgreSQL
```
```env
DATABASE_URL=postgresql+asyncpg://postgres:SUA_SENHA@localhost:5432/media_db
DATABASE_URL_SYNC=postgresql://postgres:SUA_SENHA@localhost:5432/media_db
SECRET_KEY=gere-com-openssl-rand-hex-32
PLAY_SIGNING_KEY=gere-outra-chave-com-openssl-rand-hex-32

# Transcoding (v2.2)
TRANSCODE_ENABLED=True
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/0
```

Crie o banco no PostgreSQL:
```sql
CREATE DATABASE media_db;
```

### 3. Rodar migrations
```powershell
python -m alembic upgrade head
```

### 4. Iniciar infraestrutura (terminais separados)

**Terminal 1 — Redis:**
```powershell
# Opção A: Docker (recomendado)
docker run -d -p 6379:6379 --name redis redis:7-alpine

# Opção B: Redis nativo (se instalado)
redis-server
```

**Terminal 2 — Celery Worker (Transcoding):**
```powershell
cd backend-v2
venv\Scripts\activate
celery -A app.workers.transcode_worker worker --loglevel=info
```

**Terminal 3 — API Server:**
```powershell
cd backend-v2
venv\Scripts\activate
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Acesse: http://localhost:8000/docs

---

## 🐳 Docker (Produção)

```bash
cd backend-v2
docker-compose up --build -d
docker exec media_api python -m alembic upgrade head
```

---

## 📡 Endpoints Principais

Base URL: `http://localhost:8000/api/v1`

### Autenticação
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/auth/login` | Login (form-urlencoded: username/password) |
| POST | `/auth/refresh` | Renovar access_token |
| POST | `/auth/logout` | Revogar refresh_token |
| GET | `/auth/me` | Perfil do usuário logado |
| PATCH | `/auth/me` | Atualizar nome/senha |

### Recursos — Policy-based RBAC (v2.2)
| Recurso | Prefixo | Permissões Requeridas |
|---------|---------|----------------------|
| Agências | `/agencies` | `agency:create/read/update/delete/manage_users` |
| Clientes | `/clients` | `client:create/read/update/delete` |
| Campanhas | `/campaigns` | `campaign:create/read/update/delete/change_status/manage_media` |
| Mídias | `/media` | `media:upload/read/update/delete/download` |
| Inserções | `/insertions` | `insertion:create/read/update/delete/sync` |
| Playlists | `/playlists` | `playlist:create/read/update/delete/manage_items/generate_signed_url` |
| Playlist Logs | `/playlist-logs` | `playlist_log:create/read/ack/retry/delete` |
| Usuários | `/users` | `user:create/read/update/delete/manage_role/manage_tokens` |
| Auditoria | `/audit` | `audit:read` |
| Webhooks | `/webhooks` | `webhook:create/read/update/delete/test` |
| Configurações | `/settings` | `settings:read/update` |

### Playlists — Endpoints Especiais
| Método | Rota | Auth | Descrição |
|--------|------|------|-----------|
| GET | `/playlists/by-slug/{slug}` | **Público** | Consulta por slug |
| GET | `/playlists/{slug}/play` | **Público** | **Requer signed URL** |
| POST | `/playlists/{slug}/signed-url` | `playlist:generate_signed_url` | Gera URL assinada HMAC |
| POST | `/playlists/{id}/items/bulk` | `playlist:manage_items` | Adição em lote |
| PUT | `/playlists/{id}/items/reorder` | `playlist:manage_items` | Reordenação drag-drop |

### Playlist Logs (Público — Consumido pelo Player)
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/playlist-logs/` | Registrar exibição (com `idempotency_key`) |
| POST | `/playlist-logs/ack` | Confirmar logs sincronizados (`synced=true`) |
| POST | `/playlist-logs/retry` | Buscar logs pendentes para retry |
| GET | `/playlist-logs/pending` | Listar não confirmados (requer auth) |
| GET | `/playlist-logs/summary` | Resumo agregado por playlist/mídia (auth) |
| GET | `/playlist-logs/` | Listar paginado com filtros (auth) |

### Mídias
| Método | Rota | Notas |
|--------|------|-------|
| POST | `/media/upload` | Multipart, valida tipo/tamanho (500MB max) |
| GET | `/media/{id}/download` | **Público** — Player baixa arquivo |
| GET | `/media/` | Lista com paginação/filtros |

### Transcoding (NOVO v2.2)
| Método | Rota | Permissão | Notas |
|--------|------|-----------|-------|
| GET | `/media/{media_id}/transcodes` | `media:read` | Lista jobs + progresso |
| POST | `/media/{media_id}/transcodes/retry` | `media:upload` | Reencoda jobs falhados |
| GET | `/media/transcode/{transcode_id}/file` | `media:download` | Download transcodificado |

### Prometheus Metrics (NOVO v2.3)
| Método | Rota | Auth | Descrição |
|--------|------|------|-----------|
| GET | `/metrics` | **Público** | Métricas Prometheus para Grafana |

### Webhooks — Eventos de Campanha (NOVO v2.3)
Além dos webhooks configuráveis via CRUD (`/webhooks`), os seguintes eventos de campanha são disparados automaticamente:

| Evento | Trigger | Payload |
|--------|---------|---------|
| `campaign.started` | Campanha → `active` | `id, name, status, start_date, end_date, daily_insertions, agency_id, client_id` |
| `campaign.finished` | Campanha → `finished` | `id, name, status, start_date, end_date, daily_insertions, agency_id, client_id` |
| `campaign.paused` | Campanha → `paused` | `id, name, status, start_date, end_date, daily_insertions, agency_id, client_id` |
| `insertion.synced` | POST/PATCH `/insertions/` | `campaign_id, campaign_name, log_date, insertions` |

Configure no webhook:
```json
{
  "events": ["campaign.started", "campaign.finished", "campaign.paused", "insertion.synced"]
}
```

---

## 🔐 Segurança Avançada

### RBAC Policy-based (NOVO v2.2)
Sistema de permissões granulares por recurso/ação, substituindo roles simples.

**4 Papéis Base:**
| Papel | Descrição |
|-------|-----------|
| `superadmin` | Acesso total (todas as permissões) |
| `admin` | Gestão completa exceto superadmin |
| `operator` | Operações de criação/edição de campanhas, mídias, playlists |
| `viewer` | Apenas leitura |

**Como funciona:**
1. Cada `UserRole` tem `default_permissions()` — conjunto base de `Permission` enums
2. `UserPermission` permite overrides por usuário (conceder/revogar específicas)
3. Dependência `require_permission(Permission.X)` valida em tempo real
4. Shortcuts prontos: `require_media_upload`, `require_campaign_create`, etc.

**Exemplo de uso:**
```python
from app.services.deps import require_media_upload, require_permission
from app.models import Permission

@router.post("/media/upload", dependencies=[Depends(require_media_upload)])
async def upload_media(...): ...

# Ou granular:
@router.delete("/media/{id}", dependencies=[Depends(require_permission(Permission.MEDIA_DELETE))])
async def delete_media(...): ...
```

### Signed URLs (HMAC-SHA256)
```python
# Geração (backend)
POST /api/v1/playlists/{slug}/signed-url
{ "ttl_seconds": 86400 }  # default: settings.PLAY_URL_TTL_SECONDS

# Resposta
{
  "signed_url": "/api/v1/playlists/minha-playlist/play?exp=1700000000&sig=a1b2c3d4e5f6...",
  "expires_at": 1700000000,
  "expires_in_seconds": 86400,
  "playlist_slug": "minha-playlist",
  "playlist_name": "Minha Playlist"
}

# Consumo (player — SEM auth, COM device_id)
GET /api/v1/playlists/minha-playlist/play?exp=1700000000&sig=a1b2c3d4e5f6...
Headers: { "X-Device-ID": "player-001" }
```

**Detalhes:**
- Algoritmo: HMAC-SHA256 truncado a 16 chars (128 bits)
- Payload: `{slug}:{exp_timestamp}`
- Validação: tempo constante (`hmac.compare_digest`)
- TTL: 60s a 7 dias (configurável via `PLAY_URL_TTL_SECONDS`)
- Fallback: se signed URL falhar, tenta endpoint sem assinatura (compatibilidade)

### Rate Limiting
| Endpoint | Limite | Chave | Storage |
|----------|--------|-------|---------|
| `/play` (público) | 60/min | `X-Device-ID` header → `device:{id}` | memory:// |
| Demais (autenticados) | Por role | User ID → `user:{id}` | memory:// |

**Roles limits:**
- superadmin/admin: 300/min
- operator: 120/min
- viewer: 60/min
- não autenticado: 30/min

**Headers de resposta:**
```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 59
Retry-After: 45  (quando excedido)
```

### Idempotência + Outbox (Playlist Logs)
```json
// Player envia (POST /playlist-logs/)
{
  "playlist_slug": "minha-playlist",
  "playlist_name": "Minha Playlist",
  "media_id": 42,
  "media_name": "video.mp4",
  "media_type": "video",
  "duration_secs": 30.5,
  "device_id": "player-001",
  "idempotency_key": "minha-playlist:42:2026-11-26T10:30:00Z:player-001"
}

// Backend: UNIQUE INDEX em idempotency_key evita duplicatas
// Retorna 200 se já existe: { "id": 123, "message": "Exibição já registrada (idempotente).", "duplicate": true }
```

**ACK Flow:**
```
1. Player envia log → salva no IndexedDB (outbox local)
2. Tenta POST /playlist-logs/ → se OK, marca synced local
3. A cada 30s: syncOutboxLogs() envia pendentes
4. Após sync bem-sucedido: POST /playlist-logs/ack { log_ids: [...] }
5. Backend marca synced=true nos logs confirmados
```

### NTP Multi-source (Player)
```
Fontes: time.cloudflare.com + time.google.com + worldtimeapi.org
Algoritmo: Mediana dos offsets válidos
Classificação Stratum:
  1 (🟢)  ≤10ms    — Excelente
  2 (🟢)  ≤50ms    — Bom
  3 (🟡)  ≤200ms   — Aceitável
  4 (🟠)  ≤500ms   — Ruim
  5 (🔴)  >500ms   — Crítico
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

### Perfis de Transcoding (Configurável via .env)
```
TRANSCODE_PROFILES="1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k"
```
- **1080p**: 1920×1080 @ 5000 kbps
- **720p**: 1280×720 @ 2500 kbps
- **480p**: 854×480 @ 1000 kbps
- **Thumbnail**: frame em 00:00:05 (configurável via `THUMBNAIL_TIME`), 320px largura

### Model: `MediaTranscode`
```python
class MediaTranscode(Base):
    id              = Column(Integer, primary_key=True, index=True)
    media_file_id   = Column(Integer, FK, nullable=False, index=True)
    profile         = Column(String(50), nullable=True, index=True)  # "1080p", "thumbnail"
    output_path     = Column(String(1000), nullable=True)
    output_name     = Column(String(500),  nullable=True)
    width           = Column(Integer, nullable=True)
    height          = Column(Integer, nullable=True)
    bitrate_kbps    = Column(Integer, nullable=True)
    file_size_bytes = Column(Integer, nullable=True)
    status          = Column(SAEnum(TranscodeStatus), default=PENDING, index=True)
    error_message   = Column(Text, nullable=True)
    progress        = Column(Integer, default=0)  # 0-100
    started_at      = Column(DateTime(timezone=True), nullable=True)
    completed_at    = Column(DateTime(timezone=True), nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    updated_at      = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (UniqueConstraint("media_file_id", "profile", name="uq_media_transcode_profile"),)
```

### Status dos Jobs
| Status | Descrição |
|--------|-----------|
| `pending` | Aguardando criação |
| `queued` | Na fila do Celery |
| `running` | Processando (progress 0-99%) |
| `completed` | Finalizado com sucesso (progress 100%) |
| `failed` | Erro (ver `error_message`) |

### Worker Celery (`app/workers/transcode_worker.py`)
```python
celery_app = Celery(
    "transcode_worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

@celery_app.task(bind=True, max_retries=3, default_retry_delay=60)
def process_transcode_task(self, job_id: int):
    asyncio.run(process_transcode_job(job_id))
```

**Execução:**
```bash
celery -A app.workers.transcode_worker worker --loglevel=info
```

**Configurações:**
- `task_time_limit=7200` (2h max por task)
- `worker_prefetch_multiplier=1` (um job por worker)
- Retry automático: max 3 tentativas, delay 60s exponencial

### Serviço de Transcoding (`app/services/transcode_service.py`)
| Função | Descrição |
|--------|-----------|
| `parse_profiles()` | Parse string TRANSCODE_PROFILES → lista de dicts |
| `build_transcode_cmd()` | Constrói comando ffmpeg para vídeo |
| `build_thumbnail_cmd()` | Constrói comando ffmpeg para thumbnail |
| `create_transcode_jobs()` | Cria jobs no upload de vídeo |
| `process_transcode_job()` | Executa ffmpeg + monitora progresso |
| `get_transcode_status()` | Retorna lista de jobs com status |
| `retry_failed_transcodes()` | Reencoda jobs falhados |

---

## 📊 Migrations (Alembic)

```powershell
# Status atual
python -m alembic current
# 14e12cab1008 (head)

# Histórico
python -m alembic history
# 001_initial_with_users        → Tabelas base + Users/RBAC + RefreshTokens + AuditLog
# 002_add_webhooks_stats        → Webhooks + WebhookLogs
# 003_add_playlist_view_logs    → PlaylistViewLog
# 3708d1d61fa7                  → MediaTranscode (transcoding/thumbnail)
# 37438dbd2ec5                  → + idempotency_key (UNIQUE) + synced (INDEX)
# 609de00b6973                  → Player resolution + resolution_custom (v2.6)
# b74e26eecfbe                  → campaign_id nullable + ON DELETE SET NULL (v2.7)
# 14e12cab1008 (HEAD)           → playlist_items FK ON DELETE CASCADE (v2.7)

# Gerar nova migration
python -m alembic revision --autogenerate -m "descrição"

# Aplicar / Reverter
python -m alembic upgrade head
python -m alembic downgrade -1
```

### Tabela `media_transcodes` (v2.2)
```sql
CREATE TABLE media_transcodes (
    id              SERIAL PRIMARY KEY,
    media_file_id   INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
    profile         VARCHAR(50),           -- "1080p", "720p", "480p", "thumbnail"
    output_path     VARCHAR(1000),
    output_name     VARCHAR(500),
    width           INTEGER,
    height          INTEGER,
    bitrate_kbps    INTEGER,
    file_size_bytes INTEGER,
    status          VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending/queued/running/completed/failed
    error_message   TEXT,
    progress        INTEGER NOT NULL DEFAULT 0,  -- 0-100
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ,
    
    CONSTRAINT uq_media_transcode_profile UNIQUE (media_file_id, profile)
);

CREATE INDEX ix_media_transcodes_media_file_id ON media_transcodes (media_file_id);
CREATE INDEX ix_media_transcodes_profile ON media_transcodes (profile);
CREATE INDEX ix_media_transcodes_status ON media_transcodes (status);
```

### Tabela `playlist_view_logs` (v2.1)
```sql
CREATE TABLE playlist_view_logs (
    id              SERIAL PRIMARY KEY,
    playlist_slug   VARCHAR(300) NOT NULL,
    playlist_name   VARCHAR(300),
    media_id        INTEGER,
    media_name      VARCHAR(500),
    media_type      VARCHAR(20),        -- image | video | html
    duration_secs   NUMERIC(10,2),
    device_id       VARCHAR(200),
    viewed_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    idempotency_key VARCHAR(200) UNIQUE,  -- NOVO v2.1
    synced          BOOLEAN NOT NULL DEFAULT false  -- NOVO v2.1
);

CREATE INDEX ix_playlist_view_logs_playlist_slug ON playlist_view_logs (playlist_slug);
CREATE INDEX ix_playlist_view_logs_idempotency_key ON playlist_view_logs (idempotency_key) UNIQUE;
CREATE INDEX ix_playlist_view_logs_synced ON playlist_view_logs (synced);
```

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
RATE_LIMIT_STORAGE=memory://  # Produção: redis://localhost:6379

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

**Gere chaves seguras:**
```bash
# Linux/Mac
openssl rand -hex 32

# Windows PowerShell
python -c "import secrets; print(secrets.token_hex(32))"
```

---

## 🔧 Desenvolvimento

### Estrutura de Schemas (Pydantic v2)
- `*Create` — campos obrigatórios para criação
- `*Update` — campos opcionais para PATCH
- `*Response` — resposta da API (inclui ID, timestamps)
- `*Detail` — resposta com relacionamentos carregados

### Dependências de Auth (`services/deps.py`)
```python
# Legacy (role-based — compatibilidade)
require_any      # viewer+ (qualquer autenticado)
require_operator # operator+
require_admin    # admin+
require_superadmin # superadmin

# Policy-based (recomendado — v2.2)
require_permission(Permission.X)        # Permissão única
require_any_permission(Permission.A, Permission.B)  # OR
require_all_permissions(Permission.A, Permission.B) # AND

# Shortcuts prontos (exemplos):
require_media_upload       # Permission.MEDIA_UPLOAD
require_campaign_create    # Permission.CAMPAIGN_CREATE
require_playlist_signed    # Permission.PLAYLIST_GENERATE_SIGNED_URL
require_user_role          # Permission.USER_MANAGE_ROLE
require_audit_read         # Permission.AUDIT_READ
# ... (ver deps.py para lista completa)
```

### Rate Limiters (`services/rate_limit.py`)
```python
limiter        # Endpoints autenticados (por user role)
play_limiter   # Endpoint /play público (por device_id)
```

### Signed URL Service (`services/playlist_signed_url.py`)
```python
sign_playlist_url(slug, ttl_seconds)     # Gera URL assinada
verify_playlist_signature(slug, exp, sig) # Valida (bool, msg_erro)
extract_signature_params(query_string)   # Extrai exp/sig da query
```

### Transcoding Service (`services/transcode_service.py`)
```python
# Cria jobs automaticamente no upload de vídeo
await create_transcode_jobs(db, media_file)

# Status
jobs = await get_transcode_status(db, media_file_id)
# [{id, profile, status, progress, width, height, bitrate_kbps, file_size_bytes, error_message, started_at, completed_at}]

# Retry falhados
count = await retry_failed_transcodes(db, media_file_id)
```

---

## 📝 Changelog

### v2.7 (2026-12) — Cascade Delete & Nullable campaign_id
| Arquivo | Mudança |
|---------|---------|
| `database.py` | + `PRAGMA foreign_keys=ON` event listener para SQLite (FK enforcement) |
| `models/__init__.py` | + `passive_deletes=True` em `Playlist.items` relationship; + `playlist_items` backref em `MediaFile` com `passive_deletes=True`; removido `cascade="all, delete-orphan"` de `Campaign.media_files` |
| `schemas/__init__.py` | `MediaFileBase.campaign_id`: `int` → `Optional[int] = None` |
| `migrations/versions/b74e26eecfbe_*.py` | **NOVO** — Recria `media_files` com `campaign_id` nullable + `FK ON DELETE SET NULL` |
| `migrations/versions/14e12cab1008_*.py` | **NOVO** — Recria `playlist_items` com `FK media_file_id ON DELETE CASCADE` + indexes |

**Fixes:**
- Delete mídia (🗑) funciona mesmo quando mídia está em playlist (CASCADE remove `playlist_items`)
- Remover da campanha (➖) faz `PATCH campaign_id=null` preservando arquivo
- Delete campanha preserva mídias (`campaign_id → NULL` via FK)

### v2.6 (2026-12) — Player Resolution Config
| Arquivo | Mudança |
|---------|---------|
| `models/__init__.py` | + `resolution` (VideoResolution enum), `resolution_custom` (String) no model `Player` |
| `schemas/__init__.py` | + `resolution`, `resolution_custom` em `PlayerBase`, `PlayerCreate`, `PlayerUpdate`, `PlayerResponse` |
| `routers/players.py` | + `resolution`, `resolution_custom` no create/update + no endpoint `/config` para player |
| `migrations/versions/609de00b6973_*.py` | **NOVO** — Migration adicionando colunas `resolution`, `resolution_custom` na tabela `players` |

### v2.5 (2026-11) — Testing
| Arquivo | Mudança |
|---------|---------|
| `tests/conftest.py` | **NOVO** — Pytest config, fixtures (DB, auth, entities, tokens) |
| `tests/unit/test_schemas.py` | **NOVO** — Unit tests para todos os schemas Pydantic (39 tests) |
| `tests/integration/test_auth_api.py` | **NOVO** — Integration tests para Auth (login, refresh, roles) (8 tests) |
| `tests/integration/test_media_api.py` | **NOVO** — Integration tests para Media, Transcoding, Playlists, Campaigns, Webhooks (16 tests) |
| `tests/integration/test_playlist_logs_api.py` | **NOVO** — Integration tests para Playlist Logs, Insertions, Agencies, Clients (13 tests) |
| `pytest.ini` | **NOVO** — Pytest config com markers (unit, integration, e2e, slow) |
| `requirements.txt` | + `pytest`, `pytest-asyncio`, `pytest-cov`, `faker` |

**Total: 76 tests (39 unit + 37 integration) — Todos passando**

### v2.4 (2026-11)
| Arquivo | Mudança |
|---------|---------|
| `routers/media.py` | + `GET /media/transcodes` endpoint global com paginação + filtros (profile, status, campaign_id) + joins para media_file_name, campaign_name |
| `schemas/__init__.py` | + `MediaTranscodeListResponse` schema estendido com `media_file_name`, `campaign_name` |

### v2.3 (2026-11)
| Arquivo | Mudança |
|---------|---------|
| `services/metrics.py` | **NOVO** — Prometheus metrics (Counters, Histograms, Gauges) |
| `main.py` | + Metrics middleware HTTP + `/metrics` endpoint + custom rate limit handler |
| `routers/campaigns.py` | + Métricas: `campaign_created_total`, `campaign_status_changes_total`, `active_campaigns` gauge |
| `routers/insertions.py` | + Métrica: `insertions_recorded_total` por campaign_id |
| `routers/playlist_logs.py` | + Métricas: `playlist_logs_received_total`, `pending_playlist_logs` gauge |
| `routers/playlists.py` | + Métrica: `playlist_plays_total` por slug/result |
| `routers/media.py` | + Métrica: `media_uploads_total` por media_type/result |
| `routers/auth.py` | + Métricas: `auth_logins_total`, `auth_refresh_total` |
| `services/webhook_service.py` | + Métricas: `webhook_dispatches_total`, `webhook_delivery_duration_seconds` |
| `services/transcode_service.py` | + Métricas: `transcode_jobs_total`, `transcode_duration_seconds`, `pending_transcode_jobs` gauge |
| `requirements.txt` | + `prometheus-client==0.20.0` |

### v2.2 (2026-11)
| Arquivo | Mudança |
|---------|---------|
| `config.py` | + `TRANSCODE_*`, `THUMBNAIL_*`, `CELERY_*`, `FFMPEG_PATH`, `FFPROBE_PATH` |
| `models/__init__.py` | + `MediaTranscode`, `TranscodeStatus`, `Permission` enum, `UserPermission`, `UserRole.default_permissions()` |
| `routers/media.py` | + `/transcodes`, `/transcodes/retry`, `/transcode/{id}/file` |
| `services/transcode_service.py` | **NOVO** — ffmpeg + progress + Celery integration |
| `services/deps.py` | **NOVO** — Policy-based RBAC (require_permission, shortcuts, overrides) |
| `workers/transcode_worker.py` | **NOVO** — Celery app + task process_transcode_task |
| `migrations/versions/3708d1d61fa7_*.py` | **NOVO** — MediaTranscode table |
| `.env.example` | + Transcoding, Celery, ffmpeg vars |

### v2.1 (2026-11)
| Arquivo | Mudança |
|---------|---------|
| `config.py` | + `PLAY_SIGNING_KEY`, `PLAY_URL_TTL_SECONDS`, `RATE_LIMIT_*` |
| `models/__init__.py` | `PlaylistViewLog`: + `idempotency_key` (UNIQUE), + `synced` (INDEX) |
| `routers/playlists.py` | + `generate_signed_url`, `_require_valid_signature`, `@play_limiter.limit("60/minute")` |
| `routers/playlist_logs.py` | Reescrito: idempotência, ACK, retry, pending, summary |
| `services/playlist_signed_url.py` | **NOVO** — HMAC sign/verify |
| `services/rate_limit.py` | + `play_limiter` com `_key_for_play_endpoint` |
| `main.py` | Registra `play_limiter` em `app.state` |
| `migrations/versions/37438dbd2ec5_*.py` | **NOVO** — Migration das colunas |
| `.env.example` | + Variáveis de signed URL, rate limit, transcoding |