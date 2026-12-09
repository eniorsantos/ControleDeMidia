# MediaCast — API Reference (Secure Backend Access)

**Versão:** Backend v2.7  
**Base URL:** `http://localhost:8000/api/v1` (dev) / `https://api.seudominio.com/api/v1` (prod)  
**Autenticação:** JWT Bearer Token (HS256) — Access 60min, Refresh 7d  
**Autorização:** Policy-based RBAC (4 roles + permissões granulares)

---

## 🔐 Autenticação

### Login
```bash
POST /auth/login
Content-Type: application/x-www-form-urlencoded

username=admin@mediaos.com&password=Admin@1234
```

**Resposta:**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "refresh_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": { "id": 1, "name": "Admin", "email": "admin@mediaos.com", "role": "superadmin" }
}
```

### Refresh Token
```bash
POST /auth/refresh
Content-Type: application/json
{"refresh_token": "..."}
```

### Usar Token
```bash
Authorization: Bearer <access_token>
```

---

## 📋 Roles & Permissões

| Role | Permissões Padrão |
|------|-------------------|
| `superadmin` | Todas (inclui gestão de usuários, roles, webhooks, settings) |
| `admin` | Gestão completa da agência (campanhas, mídias, players, inserções, playlists) |
| `operator` | Operação: criar/editar campanhas, mídias, inserções, playlists, players |
| `viewer` | Leitura apenas: listar campanhas, mídias, inserções, playlists, players, stats |

### Permissões Granulares (Policy-based)
```
MEDIA_UPLOAD, MEDIA_READ, MEDIA_UPDATE, MEDIA_DELETE, MEDIA_DOWNLOAD
INSERTION_CREATE, INSERTION_READ, INSERTION_UPDATE, INSERTION_DELETE, INSERTION_SYNC
CAMPAIGN_CREATE, CAMPAIGN_READ, CAMPAIGN_UPDATE, CAMPAIGN_DELETE, CAMPAIGN_CHANGE_STATUS, CAMPAIGN_MANAGE_MEDIA
PLAYLIST_CREATE, PLAYLIST_READ, PLAYLIST_UPDATE, PLAYLIST_DELETE, PLAYLIST_MANAGE_ITEMS, PLAYLIST_GENERATE_SIGNED_URL
PLAYER_CREATE, PLAYER_READ, PLAYER_UPDATE, PLAYER_DELETE
STATS_READ, SETTINGS_READ, SETTINGS_UPDATE
WEBHOOK_CREATE, WEBHOOK_READ, WEBHOOK_UPDATE, WEBHOOK_DELETE, WEBHOOK_TEST
AUDIT_READ, USER_CREATE, USER_READ, USER_UPDATE, USER_DELETE, USER_MANAGE_ROLE, USER_MANAGE_TOKENS
```

---

## 📁 MÍDIAS — CRUD Completo

**Base:** `/media` | **Tags:** `Arquivos de Mídia`

| Método | Endpoint | Permissão | Descrição |
|--------|----------|-----------|-----------|
| `POST` | `/media/upload` | `MEDIA_UPLOAD` | Upload de arquivo (multipart/form-data) |
| `GET` | `/media/` | `MEDIA_READ` | Listar com paginação/filtros |
| `GET` | `/media/{media_id}` | `MEDIA_READ` | Detalhes de uma mídia |
| `GET` | `/media/{media_id}/download` | *público* | Download do arquivo (player usa sem auth) |
| `PATCH` | `/media/{media_id}` | `MEDIA_UPDATE` | Atualizar metadados |
| `PUT` | `/media/{media_id}/replace` | `MEDIA_UPDATE` | Substituir arquivo físico |
| `DELETE` | `/media/{media_id}` | `MEDIA_DELETE` | Excluir (opcional remove arquivo físico) |

### Upload
```bash
POST /media/upload
Authorization: Bearer <token>
Content-Type: multipart/form-data

campaign_id=1
file=@video.mp4
```

**Resposta:** `MediaFileResponse` (id, original_name, stored_name, file_path, mime_type, file_size_bytes, width, height, duration_seconds, fps, codec, media_type, resolution, created_at)

### Listar
```bash
GET /media/?page=1&per_page=20&campaign_id=1&media_type=video&is_active=true
Authorization: Bearer <token>
```

### Atualizar Metadados
```bash
PATCH /media/42
Authorization: Bearer <token>
Content-Type: application/json

{"resolution": "1080p", "is_active": true}
```

### Substituir Arquivo
```bash
PUT /media/42/replace
Authorization: Bearer <token>
Content-Type: multipart/form-data

file=@novo_video.mp4
```

### Excluir
```bash
DELETE /media/42?remove_file=true
Authorization: Bearer <token>
```

---

## 🎬 TRANSCODING (Vídeos)

| Método | Endpoint | Permissão | Descrição |
|--------|----------|-----------|-----------|
| `GET` | `/media/transcodes` | `MEDIA_READ` | Listar todos jobs com filtros |
| `GET` | `/media/{media_id}/transcodes` | `MEDIA_READ` | Status dos jobs de uma mídia |
| `GET` | `/media/transcode/{transcode_id}/file` | `MEDIA_READ` | Download do transcodificado |
| `POST` | `/media/{media_id}/transcodes/retry` | `MEDIA_UPDATE` | Reprocessar jobs falhados |

**Perfis padrão:** `1080p`, `720p`, `480p` + `thumbnail` (5s)

---

## 📊 INSERÇÕES — Acumulador Diário

**Base:** `/insertions` | **Tags:** `Acumulador de Inserções`

| Método | Endpoint | Permissão | Descrição |
|--------|----------|-----------|-----------|
| `POST` | `/insertions/` | `INSERTION_CREATE` | Criar ou acumular (upsert por campaign_id+log_date) |
| `GET` | `/insertions/` | `INSERTION_READ` | Listar com paginação/filtros |
| `GET` | `/insertions/summary/{campaign_id}` | `INSERTION_READ` | Resumo estatístico da campanha |
| `GET` | `/insertions/{log_id}` | `INSERTION_READ` | Detalhes de um log |
| `PATCH` | `/insertions/{log_id}` | `INSERTION_UPDATE` | Atualizar log |
| `DELETE` | `/insertions/{log_id}` | `INSERTION_DELETE` | Excluir log |

### Criar/Acumular (Upsert)
```bash
POST /insertions/
Authorization: Bearer <token>
Content-Type: application/json

{"campaign_id": 1, "log_date": "2026-12-09", "insertions": 25, "notes": "Primeiro dia"}
```

**Comportamento:** Se já existe log para `campaign_id + log_date`, soma `insertions` ao existente.

### Resumo da Campanha
```bash
GET /insertions/summary/1?start_date=2026-12-01&end_date=2026-12-31
Authorization: Bearer <token>
```

**Resposta:**
```json
{
  "campaign_id": 1,
  "days_logged": 15,
  "total_insertions": 350,
  "avg_daily_insertions": 23.33,
  "max_daily_insertions": 45,
  "min_daily_insertions": 10
}
```

### Webhook Disparado
Evento `insertion.synced` disparado automaticamente em create/update.

---

## 📈 ESTATÍSTICAS & DASHBOARD

**Base:** `/stats` | **Tags:** `Estatísticas` | **Permissão:** `SETTINGS_READ` (ou `STATS_READ`)

| Método | Endpoint | Descrição |
|--------|----------|-----------|
| `GET` | `/stats/dashboard` | Métricas globais do sistema |
| `GET` | `/stats/agency/{agency_id}` | Estatísticas completas de uma agência |
| `GET` | `/stats/agencies/overview` | Visão geral de todas as agências |

### Dashboard Global
```bash
GET /stats/dashboard
Authorization: Bearer <token>
```

**Resposta:**
```json
{
  "summary": {
    "agencies": 5,
    "clients": 23,
    "campaigns_total": 120,
    "campaigns_active": 12,
    "playlists": 45,
    "media_files": 1200,
    "storage_mb": 45200.5
  },
  "insertions": {
    "today": 150,
    "month": 3200,
    "all_time": 125000
  },
  "players": {
    "total": 30,
    "active": 28,
    "online": 25,
    "offline": 3
  },
  "media_storage": {
    "total_mb": 45200.5,
    "by_type": [
      {"type": "video", "count": 800, "size_mb": 40000},
      {"type": "image", "count": 400, "size_mb": 5200}
    ]
  },
  "daily_insertions": [
    {"date": "2026-11-25", "total": 120},
    {"date": "2026-11-26", "total": 135}
  ]
}
```

### Agência Específica
```bash
GET /stats/agency/2?start_date=2026-12-01&end_date=2026-12-31
Authorization: Bearer <token>
```

**Inclui:** clientes, campanhas por status, inserções no período, mídias, top 5 campanhas, inserções diárias (últimos 30 dias).

### Visão Geral Agências
```bash
GET /stats/agencies/overview?start_date=2026-12-01&end_date=2026-12-31
Authorization: Bearer <token>
```

---

## 🎯 CAMPANHAS (Referência)

**Base:** `/campaigns` | **Permissões:** `CAMPAIGN_*`

| Método | Endpoint | Permissão |
|--------|----------|-----------|
| `POST` | `/campaigns/` | `CAMPAIGN_CREATE` |
| `GET` | `/campaigns/` | `CAMPAIGN_READ` |
| `GET` | `/campaigns/{id}` | `CAMPAIGN_READ` |
| `PATCH` | `/campaigns/{id}` | `CAMPAIGN_UPDATE` |
| `PATCH` | `/campaigns/{id}/status` | `CAMPAIGN_CHANGE_STATUS` |
| `DELETE` | `/campaigns/{id}` | `CAMPAIGN_DELETE` |

**Status:** `draft`, `active`, `paused`, `finished` — muda via `/status`

---

## 🎵 PLAYLISTS (Referência)

**Base:** `/playlists` | **Permissões:** `PLAYLIST_*`

| Método | Endpoint | Permissão |
|--------|----------|-----------|
| `POST` | `/playlists/` | `PLAYLIST_CREATE` |
| `GET` | `/playlists/` | `PLAYLIST_READ` |
| `GET` | `/playlists/{id}` | `PLAYLIST_READ` |
| `PATCH` | `/playlists/{id}` | `PLAYLIST_UPDATE` |
| `DELETE` | `/playlists/{id}` | `PLAYLIST_DELETE` |
| `POST` | `/playlists/{id}/items` | `PLAYLIST_MANAGE_ITEMS` |
| `PATCH` | `/playlists/{id}/items/{item_id}` | `PLAYLIST_MANAGE_ITEMS` |
| `DELETE` | `/playlists/{id}/items/{item_id}` | `PLAYLIST_MANAGE_ITEMS` |
| `POST` | `/playlists/{id}/reorder` | `PLAYLIST_MANAGE_ITEMS` |
| `POST` | `/playlists/{id}/bulk-add` | `PLAYLIST_MANAGE_ITEMS` |
| `POST` | `/playlists/{slug}/signed-url` | `PLAYLIST_GENERATE_SIGNED_URL` |

### Signed URL (Player usa)
```bash
POST /playlists/minha-playlist/signed-url
Authorization: Bearer <token>
Content-Type: application/json
{"ttl_seconds": 3600}
```

**Resposta:** `{"signed_url": "https://...", "expires_at": "2026-12-09T15:30:00Z"}`

---

## 🖥️ PLAYERS (Referência)

**Base:** `/players` | **Permissões:** `PLAYER_*`

| Método | Endpoint | Permissão |
|--------|----------|-----------|
| `POST` | `/players/` | `PLAYER_CREATE` |
| `GET` | `/players/` | `PLAYER_READ` |
| `GET` | `/players/{id}` | `PLAYER_READ` |
| `PATCH` | `/players/{id}` | `PLAYER_UPDATE` |
| `DELETE` | `/players/{id}` | `PLAYER_DELETE` |
| `GET` | `/players/by-device/{device_id}/config` | *público* |

### Auto-Configuração (Player App)
```bash
GET /players/by-device/WEBTEST/config
```
**Sem auth** — retorna config completa do player + playlist com signed_url.

---

## 📊 LOGS DE PLAYLIST (Player → Backend)

**Base:** `/playlist-logs` | **Permissões:** `PLAYLIST_LOG_*`

| Método | Endpoint | Permissão |
|--------|----------|-----------|
| `POST` | `/playlist-logs/` | `PLAYLIST_LOG_CREATE` |
| `GET` | `/playlist-logs/` | `PLAYLIST_LOG_READ` |
| `GET` | `/playlist-logs/pending` | `PLAYLIST_LOG_READ` |
| `POST` | `/playlist-logs/{id}/ack` | `PLAYLIST_LOG_ACK` |
| `POST` | `/playlist-logs/{id}/retry` | `PLAYLIST_LOG_RETRY` |
| `DELETE` | `/playlist-logs/{id}` | `PLAYLIST_LOG_DELETE` |

**Idempotência:** Chave única `idempotency_key` evita duplicatas.

---

## 🔔 WEBHOOKS

**Base:** `/webhooks` | **Permissões:** `WEBHOOK_*`

| Método | Endpoint | Permissão |
|--------|----------|-----------|
| `POST` | `/webhooks/` | `WEBHOOK_CREATE` |
| `GET` | `/webhooks/` | `WEBHOOK_READ` |
| `GET` | `/webhooks/{id}` | `WEBHOOK_READ` |
| `PATCH` | `/webhooks/{id}` | `WEBHOOK_UPDATE` |
| `DELETE` | `/webhooks/{id}` | `WEBHOOK_DELETE` |
| `POST` | `/webhooks/{id}/test` | `WEBHOOK_TEST` |
| `GET` | `/webhooks/{id}/logs` | `WEBHOOK_READ` |

**Eventos:** `campaign.started`, `campaign.finished`, `campaign.paused`, `insertion.synced`

Ver documentação completa: `WEBHOOKS_DOCUMENTATION.md`

---

## 👥 USUÁRIOS & AGÊNCIAS (Referência)

| Recurso | Base | Permissões |
|---------|------|------------|
| Agências | `/agencies` | `AGENCY_*` |
| Clientes | `/clients` | `CLIENT_*` |
| Usuários | `/users` | `USER_*` |

---

## 📐 Códigos de Erro Padrão

| Código | Significado |
|--------|-------------|
| `400` | Validação falhou (detalhes no body) |
| `401` | Token ausente/inválido/expirado |
| `403` | Permissão insuficiente (detail mostra permissão requerida) |
| `404` | Recurso não encontrado |
| `409` | Conflito (ex: slug duplicado, device_id duplicado) |
| `422` | Erro de validação Pydantic |
| `429` | Rate limit excedido (headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`) |
| `500` | Erro interno |

---

## ⚡ Rate Limiting

| Endpoint | Limite | Chave |
|----------|--------|-------|
| `/playlists/{slug}/signed-url` | 60/min | `X-Device-ID` |
| `/players/by-device/{id}/config` | 60/min | `X-Device-ID` |
| `/playlist-logs/` | 60/min | `X-Device-ID` |
| Auth endpoints | Role-based | IP + user |
| Demais | 300/min | IP |

**Headers de resposta:**
```
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 59
Retry-After: 45  (quando 429)
```

---

## 🔍 Filtros Comuns (Query Params)

| Parâmetro | Tipo | Padrão | Descrição |
|-----------|------|--------|-----------|
| `page` | int | 1 | Página (≥1) |
| `per_page` | int | 20 | Itens por página (1-100) |
| `campaign_id` | int | — | Filtrar por campanha |
| `media_type` | enum | — | `image` ou `video` |
| `is_active` | bool | — | Filtrar ativos/inativos |
| `start_date` | date | — | Data inicial |
| `end_date` | date | — | Data final |
| `status` | enum | — | Status específico |

---

## 📦 Exemplo Completo: Fluxo de Integração

### 1. Login
```python
import requests

BASE = "https://api.seudominio.com/api/v1"
login = requests.post(f"{BASE}/auth/login", data={
    "username": "seu@email.com",
    "password": "SuaSenh@123"
}).json()
token = login["access_token"]
headers = {"Authorization": f"Bearer {token}"}
```

### 2. Upload Mídia
```python
with open("video.mp4", "rb") as f:
    upload = requests.post(f"{BASE}/media/upload", headers=headers,
        data={"campaign_id": 1}, files={"file": f}).json()
media_id = upload["id"]
```

### 3. Criar Playlist
```python
playlist = requests.post(f"{BASE}/playlists/", headers=headers, json={
    "name": "Playlist Natal",
    "slug": "playlist-natal",
    "items": [{"media_file_id": media_id, "position": 0, "display_seconds": 30}]
}).json()
```

### 4. Associar ao Player
```python
requests.patch(f"{BASE}/players/5", headers=headers, json={
    "playlist_id": playlist["id"]
})
```

### 5. Registrar Inserções (diário)
```python
requests.post(f"{BASE}/insertions/", headers=headers, json={
    "campaign_id": 1,
    "log_date": "2026-12-09",
    "insertions": 25
})
```

### 6. Consultar Dashboard
```python
stats = requests.get(f"{BASE}/stats/dashboard", headers=headers).json()
print(f"Inserções hoje: {stats['insertions']['today']}")
```

---

## 🛡️ Segurança

- **JWT HS256** — Access 60min, Refresh 7d, revogável
- **RBAC Policy-based** — Permissões granulares por recurso/ação
- **Signed URLs** — HMAC-SHA256, TTL configurável (60s-7d), verificação constant-time
- **Rate Limiting** — 60/min por device (player), role-based (admin)
- **Idempotency Keys** — UNIQUE INDEX em playlist_view_logs
- **NTP Multi-source** — Cloudflare + Google + WorldTimeAPI (mediana)
- **Auditoria** — Todas mutações logadas (user, action, resource, IP)
- **CORS** — Origens restritas em produção

---

## 📚 Referências de Código

| Funcionalidade | Arquivo |
|----------------|---------|
| Auth & JWT | `app/services/auth_service.py` |
| RBAC Policies | `app/services/deps.py` |
| Models | `app/models/__init__.py` |
| Schemas | `app/schemas/__init__.py` |
| Media Router | `app/routers/media.py` |
| Insertions Router | `app/routers/insertions.py` |
| Stats Router | `app/routers/stats.py` |
| Webhooks | `app/routers/webhooks.py`, `app/services/webhook_service.py` |
| Metrics Prometheus | `app/services/metrics.py` |

---

*API Reference — MediaCast v2.7 — Dezembro 2026*