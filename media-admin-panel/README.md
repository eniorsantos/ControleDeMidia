# MediaOS - Painel Administrativo v2.6

Dashboard React 18 + Vite para gestão do Media Campaign API.

**Novidades v2.6:** **Configuração de Resolução Personalizada para Players** — Selector (480p/720p/1080p/1440p/4K/Personalizado) + inputs largura/altura custom + coluna "Resolução" na tabela.
**Novidades v2.5:** **E2E Tests (Playwright)** — 33 testes cobrindo Auth, Dashboard, Campaigns, Media, Playlists, Webhooks, Users (3 browsers = 99 total).
**Novidades v2.4:** **Transcoding Job Monitoring** — Tabela paginada com filtros, progress bars, download/retry, detail modal.
**Novidades v2.1:** Compatível com Signed URLs, Rate Limiting, Playlist Logs com idempotência.

---

## 🚀 Instalação e Execução

```powershell
cd media-admin-panel
npm install
npm run dev        # http://localhost:5173
npm run build      # Produção → dist/
```

---

## ⚙️ Configuração

| Item | Padrão | Como Alterar |
|------|--------|--------------|
| API Base URL | `http://localhost:8000/api/v1` | Menu **Configurações** ou constante `API_BASE` em `src/services/api.js` |
| Login | `admin@mediaos.com` / `Admin@1234` | Altere no primeiro login via **Perfil** |

---

## 📋 Funcionalidades

| Módulo | Recursos |
|--------|----------|
| **Dashboard** | Visão geral: campanhas ativas, playlists, inserções hoje, gráficos Recharts |
| **Agências** | CRUD completo + usuários vinculados |
| **Clientes** | CRUD + campanhas associadas |
| **Campanhas** | CRUD + status (draft/active/paused/finished) + agendamento + mídias |
| **Mídias** | Upload (drag-drop) + validação + metadados ffprobe + download |
| **Transcoding** | **NOVO v2.4** — Monitoramento de jobs: tabela paginada, filtros (profile/status/campanha), progress bars, download (vídeo/thumbnail), retry falhados, modal detalhes |
| **Playlists** | CRUD + itens (reorder drag-drop) + **Signed URL generator** + cover |
| **Inserções** | Registro manual + summary semanal + export CSV |
| **Usuários** | Gestão RBAC (superadmin/admin/operator/viewer) + audit log |
| **Webhooks** | Configuração + logs de disparo |
| **Configurações** | API URL, tema, backup/restore |
| **Players** | **NOVO v2.6** — CRUD + **Resolução personalizada** (selector 480p/720p/1080p/1440p/4K/Personalizado + inputs largura/altura custom) + coluna Resolução na tabela |

---

## 🔗 Integração com Backend v2.1

### Signed URLs (Playlist)
```
Admin Panel → Playlists → Botão "Gerar Signed URL"
→ POST /api/v1/playlists/{slug}/signed-url
→ Retorna URL completa com exp/sig (TTL configurável)
→ Copiar e fornecer ao player
```

### Rate Limiting
- Endpoints autenticados: limite por role (admin=300/min, operator=120/min, viewer=60/min)
- Headers de resposta: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`

### Playlist Logs (Monitoramento)
```
Admin Panel → Logs → Playlist Logs
→ GET /api/v1/playlist-logs/ (paginado, filtros)
→ GET /api/v1/playlist-logs/summary (agregado)
→ GET /api/v1/playlist-logs/pending (não confirmados)
→ DELETE /api/v1/playlist-logs/{id} (admin)
```

### Transcoding Job Monitoring (NOVO v2.4)
```
Admin Panel → Transcoding (sidebar ⚙️)
→ GET /api/v1/media/transcodes (paginado, filtros)
→ GET /api/v1/media/transcode/{id}/file (download)

Recursos:
✅ Tabela paginada (20 por página) com ordenação por data
✅ Filtros: Profile (thumbnail/480p/720p/1080p/1440p/4K), Status (pending/queued/running/completed/failed), Campaign
✅ Status badges coloridos: 🟢 Concluído, 🔴 Falhou, 🟡 Processando, ⚪ Na Fila/Pendente
✅ Progress bars: Verde (concluído), Vermelho (falhou), Amarelo animado (processando), Cinza (pendente)
✅ Ações por linha: 👁️ Ver detalhes (modal), 📼/🖼️ Baixar (concluídos), 🔁 Reencaminhar (falhados)
✅ Modal de detalhes: ID, perfil, status, progresso, dimensões, bitrate, tamanho, duração, timestamps, erro, media_id
✅ Auto-refresh via botão ↻
✅ Colunas: ID, Mídia (nome + campanha), Perfil, Status, Progresso, Dimensões, Tamanho, Iniciado, Concluído, Ações
```

---

## 🎨 Design System

- **CSS-in-JS** customizado (sem bibliotecas externas)
- **Tema escuro** com variáveis CSS (`:root`)
- **Fontes:** Orbitron (títulos), Rajdhani (UI), Share Tech Mono (dados técnicos)
- **Paleta:** Neon cyan (`#00f5c4`), Neon blue (`#00aaff`), Amber (`#ffb300`), Green (`#00e676`), Red (`#ff3355`)
- **Componentes:** Button, Input, Select, Toggle, Card, Table, Modal, Toast, Badge, Progress, Tooltip

---

## 🏗️ Estrutura

```
media-admin-panel/
├── src/
│   ├── main.jsx              # Entry point
│   ├── App.jsx               # Router + Layout + Auth context
│   ├── services/
│   │   ├── api.js            # Axios instance + interceptors (auth, 401 handling)
│   │   └── auth.js           # Login, refresh, logout, session storage
│   ├── pages/
│   │   ├── Login.jsx
│   │   ├── Dashboard.jsx
│   │   ├── Agencies.jsx
│   │   ├── Clients.jsx
│   │   ├── Campaigns.jsx
│   │   ├── Media.jsx
│   │   ├── Playlists.jsx     # Inclui Signed URL generator
│   │   ├── Insertions.jsx
│   │   ├── Users.jsx
│   │   ├── Webhooks.jsx
│   │   ├── Logs.jsx          # Playlist Logs + Summary + Pending
│   │   └── Settings.jsx
│   ├── components/
│   │   ├── Layout.jsx        # Sidebar + Header + Responsive
│   │   ├── UI/               # Button, Input, Card, Table, Modal...
│   │   └── Charts/           # Recharts wrappers
│   └── styles/
│       └── global.css        # Variáveis CSS + reset
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

---

## 🔧 Scripts Disponíveis

```json
{
  "dev": "vite",
  "build": "vite build",
  "preview": "vite preview",
  "lint": "eslint src --ext js,jsx",
  "test:e2e": "playwright test",
  "test:e2e:headed": "playwright test --headed",
  "test:e2e:ui": "playwright test --ui",
  "test:e2e:install": "playwright install"
}
```

---

## 🧪 Testes E2E (Playwright) — v2.5

### Status
- **33 testes** × **3 browsers** (Chromium, Firefox, WebKit) = **99 testes totais** ✅
- Execução sequencial (`workers: 1`) para estabilidade
- Todos os testes passando

### Estrutura
```
media-admin-panel/
├── tests/
│   └── e2e/
│       ├── auth.spec.ts          # Login, logout, credenciais inválidas (4 testes)
│       ├── dashboard.spec.ts     # Stats cards, charts, period selector (4 testes)
│       ├── campaigns.spec.ts     # Table, status badges, create button (4 testes)
│       ├── media.spec.ts         # Grid, filters, detail modal, download (8 testes)
│       ├── playlists.spec.ts     # Table, signed URL modal (4 testes)
│       ├── webhooks.spec.ts      # Table, events column, create (4 testes)
│       └── users.spec.ts         # Table, role badges, active status (5 testes)
├── playwright.config.ts          # Config: chromium/firefox/webkit, webServer
└── package.json                  # @playwright/test dependency
```

### Executar
```powershell
# Instalar browsers (primeira vez)
npm run test:e2e:install

# Headless (CI)
npm run test:e2e

# Com interface gráfica
npm run test:e2e:headed

# Modo interativo (UI)
npm run test:e2e:ui
```

### Configuração
- **Base URL**: `http://localhost:5173` (configurável em `playwright.config.ts`)
- **Auto-start dev server**: `webServer` config reutiliza servidor existente
- **Browsers**: Chromium, Firefox, WebKit
- **Execução**: Sequencial (`workers: 1`, `fullyParallel: false`) para evitar flakiness
- **Artifacts**: Screenshots, traces, videos em falhas

---

## 📝 Changelog

### v2.6 (2026-12) — Player Resolution Config
| Arquivo | Mudança |
|---------|---------|
| `src/PlayersPage.jsx` | + `RESOLUTION_OPTIONS` constant (480p/720p/1080p/1440p/4K/Personalizado) |
| `src/PlayersPage.jsx` | + Resolution selector no modal criar/editar + inputs custom width/height condicionais |
| `src/PlayersPage.jsx` | + Coluna "Resolução" na tabela de players |
| `src/PlayersPage.jsx` | + `resolution`, `resolution_custom` no state do modal + envio ao backend |

### v2.5 (2026-11) — Testing
| Arquivo | Mudança |
|---------|---------|
| `tests/e2e/*.spec.ts` | **NOVO** — 33 testes E2E (Auth, Dashboard, Campaigns, Media, Playlists, Webhooks, Users) |
| `playwright.config.ts` | Config: 3 browsers (Chromium, Firefox, WebKit), workers: 1, webServer auto-start |
| `package.json` | + `@playwright/test` dependency |

### v2.4 (2026-11) — Transcoding UI
| Arquivo | Mudança |
|---------|---------|
| `src/pages/Media.jsx` | + Aba "Transcoding" no sidebar + tabela paginada + filtros + progress bars + download/retry + modal detalhes |
| `src/services/api.js` | + Endpoints transcoding globais |

### v2.1 (2026-11) — Backend Integration
| Arquivo | Mudança |
|---------|---------|
| `src/pages/Playlists.jsx` | + Signed URL Generator modal |
| `src/services/auth.js` | + Token refresh automático + 401 handling |

---

## 🐛 Troubleshooting

| Problema | Solução |
|----------|---------|
| "Sessão expirada" | Auto-redirect para login; token refresh automático no axios interceptor |
| Erro 403 em playlists | Verificar role (operator+ para criar/editar) |
| Upload falha | Verificar `MAX_FILE_SIZE_MB` no backend .env (padrão 500MB) |
| Signed URL não gera | Verificar `PLAY_SIGNING_KEY` no backend .env |
| Rate limit | Aguardar `Retry-After`; headers informam limite restante |

---

## 📄 Licença

Proprietário — Uso interno autorizado.