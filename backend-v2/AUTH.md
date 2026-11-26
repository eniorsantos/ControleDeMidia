# Controle de Usuarios - Media Campaign API v2.0

## Papeis (Roles)

| Papel       | Criar/Editar | Excluir | Gerenciar Usuarios | Acesso |
|-------------|-------------|---------|-------------------|--------|
| superadmin  | Sim         | Sim     | Sim (total)       | Total  |
| admin       | Sim         | Sim     | Nao               | Total  |
| operator    | Sim         | Nao     | Nao               | Total  |
| viewer      | Nao         | Nao     | Nao               | Leitura|

## Endpoints de Autenticacao

### Login
```
POST /api/v1/auth/login
Content-Type: application/x-www-form-urlencoded

username=admin@mediaos.com&password=Admin@1234
```
Retorna:
```json
{
  "access_token": "eyJ...",
  "refresh_token": "abc123...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": { "id": 1, "name": "Administrador", "role": "superadmin" }
}
```

### Usar o token
```
Authorization: Bearer eyJ...
```

### Renovar token
```
POST /api/v1/auth/refresh
{ "refresh_token": "abc123..." }
```

### Logout
```
POST /api/v1/auth/logout
{ "refresh_token": "abc123..." }
```

### Meu perfil
```
GET  /api/v1/auth/me
PATCH /api/v1/auth/me
{ "name": "Novo Nome", "current_password": "...", "new_password": "..." }
```

## Endpoints de Usuarios (requer admin+)

| Metodo | Rota                          | Papel minimo  |
|--------|-------------------------------|---------------|
| GET    | /api/v1/users/                | admin         |
| POST   | /api/v1/users/                | admin         |
| GET    | /api/v1/users/{id}            | admin         |
| PATCH  | /api/v1/users/{id}            | admin         |
| DELETE | /api/v1/users/{id}            | superadmin    |
| PATCH  | /api/v1/users/{id}/role       | superadmin    |
| PATCH  | /api/v1/users/{id}/activate   | admin         |
| GET    | /api/v1/users/{id}/tokens     | admin         |
| DELETE | /api/v1/users/{id}/tokens     | admin         |
| GET    | /api/v1/audit-logs/           | admin         |

## Primeiro Admin

Criado automaticamente no startup com as credenciais do .env:

```env
FIRST_ADMIN_EMAIL=admin@mediaos.com
FIRST_ADMIN_PASSWORD=Admin@1234
FIRST_ADMIN_NAME=Administrador
```

Altere a senha apos o primeiro login via PATCH /api/v1/auth/me

## Endpoints Publicos (sem auth)

- GET  /health
- GET  /
- GET  /api/v1/playlists/{slug}/play     (player consome sem auth)
- GET  /api/v1/playlists/by-slug/{slug}  (consulta por slug)
- GET  /api/v1/media/{id}/download       (player baixa midias)

## Variaveis de Ambiente para JWT

```env
SECRET_KEY=troque-com-openssl-rand-hex-32
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
REFRESH_TOKEN_EXPIRE_DAYS=7
```

Gere uma chave segura:
```bash
# Linux/Mac
openssl rand -hex 32

# Windows PowerShell
python -c "import secrets; print(secrets.token_hex(32))"
```

## Permissoes por Endpoint

### Agencias, Clientes
- GET    -> viewer+
- POST/PATCH -> admin+
- DELETE -> admin+

### Campanhas, Midias, Insercoes, Playlists
- GET    -> viewer+
- POST/PATCH -> operator+
- DELETE -> admin+

### Playlists (endpoints publicos para o player)
- GET /{slug}/play -> publico
- GET /by-slug/{slug} -> publico
