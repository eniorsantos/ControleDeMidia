# 📺 MediaCast — Manual do Usuário

**Versão:** 3.4.1 | **Data:** Dezembro 2026  
**Player Digital Signage Profissional**

---

## 🎯 Visão Geral

O **MediaCast** é um player de Digital Signage robusto, desenhado para rodar 24/7 em ambientes profissionais (lojas, shoppings, corporativo, eventos). Opera exclusivamente no modo **Playlist**:

| Modo | Ideal para | Agendamento | Logs |
|------|------------|-------------|------|
| **🎵 Playlist** | Loops contínuos, sinalização digital | Loop/shuffle + duração por item | **Automático** por mídia |

> **Nota v3.4:** Modo **Campanha removido** — apenas Playlist mode permanece para simplicidade.

### 🆕 Auto-Configuração via Player ID (NOVO v3.4)
**Elimina a seleção manual de playlists!** Configure o player apenas digitando o **Device ID** gerado no Admin Panel.

**Fluxo simplificado:**
1. **Admin Panel → Players** → Criar/Editar player → Preencher **Device ID** (ex: `LOJA-SP-01`) → Vincular **Playlist** → Salvar
2. **Player App** → Sidebar → Digitar Device ID no campo **"PLAYER ID (Admin Panel)"** → Clicar **"🔍 BUSCAR"**
3. **Automaticamente:** Todas configurações + playlist carregadas e aplicadas

---

## 🚀 Primeiros Passos

## 🚀 Primeiros Passos

### 1. Acesso
```
http://localhost:5174    (desenvolvimento)
https://seu-dominio.com  (produção)
```

### 2. Login
- **Endpoint API:** `http://localhost:8000/api/v1` (ou URL de produção)
- **Credenciais padrão:** `admin@mediaos.com` / `Admin@1234`
- **Device ID:** Gerado automaticamente na primeira execução (salvo no navegador)
- **Player ID (Device ID do Admin):** Opcional — usado para auto-configuração completa

### 3. Modo de Operação
O player inicia diretamente no modo **🎵 Playlist** (único modo disponível).

---

## 🎵 Modo Playlist (Único modo disponível)

### Fluxo Básico
1. Selecione **🎵 Playlist** no modo
2. Escolha uma **Playlist** no dropdown (carrega via **Signed URL**)
3. Mídias tocam em **loop** automático
4. **Logs de exibição** enviados automaticamente a cada mídia
5. **Sync em background** a cada 30s (Outbox Pattern)

### 🆕 Fluxo Automático via Player ID (NOVO v3.4) — **Recomendado**
1. **Admin Panel:** Players → Novo/Editar → Preencha **Device ID** (ex: `TOTEM-SHOPPING-01`) → Selecione **Playlist** ativa → Salvar
2. **Player App:** Sidebar → Aba 🎵 Playlist → Campo **"PLAYER ID (Admin Panel)"** → Digite o Device ID → Clique **"🔍 BUSCAR"**
3. **Resultado automático:**
   - ✅ Resolução, layouts, efeitos visuais aplicados
   - ✅ Ticker, Overlay, textos aplicados
   - ✅ Playlist vinculada carregada via Signed URL
   - ✅ Device ID salvo no navegador (localStorage)

> **Dica:** Use Player ID para deploy em massa — configure uma vez no Admin, digite o ID em cada player, pronto.

### Sidebar — Aba 🎵 Playlist
| Item | Função |
|------|--------|
| **PLAYER ID (Admin Panel)** | **NOVO v3.4** — Campo acima de "Modo de Exibição". Digite o **Device ID** criado no Admin Panel (Players → Editar). Clique **"🔍 BUSCAR"** para buscar configuração completa + playlist vinculada e aplicar automaticamente. |
| **Playlist Selector** | Carrega playlist via Signed URL (requer geração prévia no Admin) — *Opcional se usar Player ID* |
| **Loop/Shuffle** | Toggle no header da lista |
| **Duração Imagens** | Slider (padrão: 8s) — aplica a TODAS imagens |
| **Duração por Item** | Clique no ⏱️ ao lado da mídia para definir individual |

---

## 🎛 Aba Player — Configurações de Exibição

Acesse: **Sidebar → 🎛 Player**

### Resolução de Tela
| Opção | Efeito |
|-------|--------|
| 480p / 720p / 1080p / 1440p / 4K | Presets padrão |
| **Preencher** | Ajusta ao tamanho da janela (aspect ratio mantido) |
| **Personalizado** | Digite Largura (1-7680) × Altura (1-4320) |

> **Tecla rápida:** `,` (vírgula) abre modal de Settings

### Áudio
| Controle | Padrão | Tecla |
|----------|--------|-------|
| **Volume** | 80% | — |
| **Mudo** | Off | `M` |

### Layouts Split-Screen (Tela Cheia / Dividida)
| Layout | Key | Visual |
|--------|-----|--------|
| Tela cheia | `off` | ████ |
| 2 colunas | `h2` | ██ ██ |
| 2 linhas | `v2` | ██<br>██ |
| Grid 2×2 | `grid2x2` | ██ ██<br>██ ██ |
| Principal + Lateral | `main-side` | ██████ ██ |
| Picture-in-Picture | `pip` | ██████<br>  ██ |

> **Tecla `Z`** cicla entre layouts

---

## 🆕 Layouts Flexíveis (NOVO v3.4) — Zonas de Tamanhos Diferentes

**7 layouts pré-definidos** com áreas de tamanhos variados para mostrar múltiplos vídeos simultâneos:

| Layout | Zonas | Distribuição | Ideal para |
|--------|-------|--------------|------------|
| **Main-Side** | 2 | 66% + 33% | Vídeo principal + info lateral |
| **Left-Stack** | 3 | 33% (empilhada) + 2× 66% | Menu lateral + 2 conteúdos |
| **Top-Bottom** | 2 | 50% + 50% | Dois vídeos verticais |
| **Quad-Split** | 4 | 25% cada (2×2) | 4 conteúdos iguais |
| **Hero-3** | 4 | 50%×50% (hero) + 3× 25%×25% | Destaque + 3 secundários |
| **Video-Wall** | 6 | 6 zonas iguais (3×2) | Mosaico de vídeos |
| **Portrait-Main** | 3 | 33%×66% (retrato) + 2× 66%×33% | Display vertical principal |

### Como funciona
- Cada zona recebe **uma mídia da playlist** (round-robin a partir da mídia atual)
- Zonas **reproduzem independentemente** (loop individual)
- Mídias de vídeo: auto-play + loop | Imagens: duração configurada
- **Prioridade:** Custom Layout → Flex Layout → Grid Layout → Split Screen → Tela Cheia

### Ativação
1. Sidebar → 🎛 Player → seção **LAYOUTS FLEXÍVEIS**
2. Clique no botão do layout desejado
3. Para desativar: clique no botão ativo novamente (volta para "off")

---

## 🎨 Layout Personalizado (Custom Layout) — v3.4

**Crie suas próprias subdivisões da tela** com posicionamento por porcentagem (0-100%).

### Criação (Admin Panel)
**Admin Panel → Players → Editar → Layout Personalizado** — Editor visual completo

### Ativação no Player
Sidebar → 🎛 Player → role para baixo → **LAYOUT PERSONALIZADO** → Toggle **Ativar Layout Personalizado** = ON

### Editor Visual
```
┌─────────────────────────────────────┐
│  Canvas 100%×100%                   │
│  ┌─────────┐ ┌─────────┐            │
│  │ Zona 1  │ │ Zona 2  │  ← Drag para mover
│  │  50%×50%│ │  50%×50%│  ← Resize nas bordas
│  └─────────┘ └─────────┘            │
│  ┌─────────────────────┐            │
│  │      Zona 3         │            │
│  │      100%×50%       │            │
│  └─────────────────────┘            │
└─────────────────────────────────────┘
```

### Controles do Editor
| Ação | Como fazer |
|------|------------|
| **Criar zona** | Botão `+ Adicionar Zona` |
| **Mover zona** | Arraste pelo centro da zona |
| **Redimensionar** | Arraste as alças nas 4 bordas/cantos |
| **Deletar zona** | Botão `🗑` no canto da zona |
| **Pré-visualizar** | Canvas mostra layout em tempo real |
| **Salvar** | Botão `Salvar Layout` → digite nome |

### Presets Rápidos (Botões no topo)
| Preset | Zonas | Configuração |
|--------|-------|--------------|
| **Hero+3** | 4 | Hero 50%×50% + 3 pequenas 25%×25% |
| **Video Wall 3×2** | 6 | Grid uniforme 3 colunas × 2 linhas |
| **Grid 2×2** | 4 | 4 quadrantes iguais |
| **Main+Sidebar** | 2 | Principal 66% + Lateral 33% |
| **3 Colunas** | 3 | 33% cada, altura total |
| **2 Linhas** | 2 | 50% cada, largura total |

### Validações
- ❌ Zona não pode ter largura/altura < 5%
- ⚠️ Overlap detectado → aviso visual (borda vermelha)
- ✅ Área total = 100%×100% (sempre)

### Ativar Layout Personalizado
1. Crie/edite o layout no editor
2. Toggle **Ativar Layout Personalizado** = ON
3. Layout entra em vigor imediatamente
4. Prioridade **máxima** — sobrepõe Flex/Grid/Split

---

## 📋 Aba Playlist Queue (Fila Persistente) — v3.1

**Apenas no modo Playlist** — Sidebar → aba **📋 Playlist Queue** (aparece quando há playlist selecionada)

### Recursos
| Feature | Descrição |
|---------|-----------|
| **Drag-Drop** | Reordene arrastando itens (⋮⋮ handle) |
| **Agendamento** | Clique 🕐 → define data/hora ISO (ex: `2026-12-25T10:00:00`) |
| **Status** | `pending` → `playing` → `done` / `skipped` |
| **Play Count** | Contador de quantas vezes tocou |
| **Persistência** | IndexedDB — sobrevive a reload/fechar navegador |
| **Ações em Massa** | `Reset Status` (todos → pending) | `Limpar Fila` |

### Fluxo de Agendamento
1. Item com `scheduled_at` futuro → status `pending` (amarelo)
2. Chega horário → auto-muda para `playing` (verde) → toca
3. Termina → `done` (cinza) | Se pulou → `skipped` (laranja)
4. Próximo item sem agendamento ou no horário → toca

---

## 💾 Aba Cache — Cache Offline de Mídia (NOVO v3.2)

**Sidebar → 💾 Cache**

### Status de Rede
- 🟢 **ONLINE** — Baixa da rede, preenche cache
- 🔴 **OFFLINE — MODO CACHE** — Usa apenas mídias já baixadas

### Estatísticas
| Métrica | Descrição |
|---------|-----------|
| **Itens em Cache** | Total de arquivos salvos |
| **Tamanho Total** | MB ocupados (máx: 500MB) |
| **Mais Antigo** | Data do cache mais velho |
| **Mais Recente** | Data do último download |
| **TTL** | 30 dias (expira automaticamente) |

### Ações
| Botão | Função |
|-------|--------|
| **⬇ BAIXAR N MÍDIAS** | Preload da playlist atual (com barra de progresso) |
| **🧹 LIMPEZA** | Remove expirados (30d) + LRU se > 500MB |
| **🗑 LIMPAR TODO CACHE** | Apaga tudo (confirmação) |

### Badge na Lista de Mídias
- ◉ **Verde** = Em cache (offline OK)
- ○ **Cinza** = Só online (precisa internet)

---

## 📅 Aba Schedule — Calendário Semanal

Visualiza janela diária da campanha ativa:
- **Blocos azuis** = janela ativa (start_time → end_time)
- **Hoje** destacado
- Clique no dia → detalhes

---

## 📊 Aba Stats — Estatísticas

| Painel | Conteúdo |
|--------|----------|
| **Inserções Hoje** | Contador + botão SYNC |
| **Semana** | Gráfico de barras (Recharts) |
| **Sync Status** | `synced` / `pending` / `syncing` |

---

## 🖥️ Dashboard do Admin Panel — Métricas do Sistema

O **Dashboard** (página inicial do Admin Panel) agora exibe métricas completas:

### Cards de Resumo
| Card | Métrica | Detalhes |
|------|---------|----------|
| 🏢 Agências | Total cadastradas | — |
| 👤 Clientes | Total cadastrados | — |
| 📢 Campanhas Ativas | Ativas / Total | Ex: "5 de 12 total" |
| 🎬 Arquivos de Mídia | Total de arquivos | Armazenamento em MB |
| **🖥️ Players Ativos** | **Players ativos** | **Online / Total** |

### Inserções
- **Hoje** — Inserções do dia corrente
- **No Mês** — Inserções do mês atual
- **Total** — Inserções acumuladas

### Gráfico de Inserções por Dia
- Período: 7, 14 ou 30 dias (botões)
- Barras coloridas com tooltip

### Visão Geral de Agências
Lista lateral com:
- Inserções totais (barra de progresso)
- Quantidade de clientes
- Campanhas ativas

### Detalhamento de Armazenamento (NOVO v3.4)
| Tipo | Quantidade | Tamanho (MB) |
|------|------------|--------------|
| image | N arquivos | XX MB |
| video | N arquivos | XX MB |

> **Nota:** O armazenamento total já era mostrado no card "Arquivos de Mídia". Agora há breakdown detalhado por tipo de mídia.

| Painel | Conteúdo |
|--------|----------|
| **Inserções Hoje** | Contador + botão SYNC |
| **Semana** | Gráfico de barras (Recharts) |
| **Sync Status** | `synced` / `pending` / `syncing` |

---

## ⌨️ Atalhos de Teclado (Global)

| Tecla | Ação |
|-------|------|
| `Espaço` | Play / Pause |
| `→` | Próxima mídia |
| `←` | Mídia anterior |
| `F` | Toggle Fullscreen (também via botão ▩ na sidebar) |
| `M` | Mudo / Som |
| `K` | Modo Quiosque (esconde UI) |
| `L` | Toggle Painel de Logs |
| `P` | Toggle PiP |
| `H` | Mostrar atalhos de teclado |
| `R` | Toggle Report Overlay |
| `B` | Fade to Black |
| `Z` | Cicla Split-Screen layouts |
| `S` | Sync manual (inserções — modo Campanha) |
| `Ctrl+Z` | Desfazer última inserção local |
| `1-9` | Pula para mídia #N da lista |
| `,` (vírgula) | Abre Settings (resolução, etc) |

> **Nota v3.4:** Controles de play/pause/volume/avanço/retrocesso **removidos da UI** — apenas via teclado (Espaço, ←, →, M).

---

## 🖥️ Modo Quiosque (Kiosk)

- **Tecla `K`** (não há mais botão na UI — removida barra inferior)
- Esconde **toda UI** (sidebar, controles, HUD)
- Apenas vídeo/imagem em tela cheia
- **Ideal para produção** — previne interação acidental
- **Timer opcional** (Player → Opções Avançadas → Timer no modo quiosque): auto-sai após X minutos

---

## 📱 Picture-in-Picture (PiP)

- **Tecla `P`** ou toggle no Player
- Janela flutuante com mídia atual
- Útil para monitorar enquanto mexe em outra aba
- Funciona em **qualquer layout** (inclui Flex/Custom)

---

## 🏷️ Overlay de Texto & Ticker

### Texto Sobreposto (Overlay)
- Player → **TEXTO SOBREPOSTO** → Ativar
- Digite texto → Escolha posição (TL/TR/C/BL/BR) → Tamanho (10-80px)
- Aparece sobre **todas as zonas** (Flex, Grid, Custom)

### Ticker / Rodapé
- Player → **TICKER / RODAPÉ** → Ativar
- Texto rolante na base da tela
- Velocidade: Lento / Normal / Rápido
- Cor neon theme

---

## 🔧 Configurações Avançadas (Player → Opções Avançadas)

| Opção | Padrão | Descrição |
|-------|--------|-----------|
| **Timer no modo quiosque** | Off | Auto-exit kiosk após N min |
| **Sincronizar relógio (NTP)** | On | Multi-source (Cloudflare/Google/WorldTimeAPI) |
| **Scanlines** | Off | Efeito CRT retro |
| **Vinheta** | Off | Escurece bordas |
| **Preview PiP** | Off | Mostra PiP na UI |
| **HUD sempre visível** | Off | Relógio + status sempre na tela |

---

## 🌐 NTP — Sincronismo de Relógio (Multi-Source)

O player sincroniza automaticamente com **3 fontes NTP** em paralelo:

| Fonte | URL |
|-------|-----|
| Cloudflare | `time.cloudflare.com` |
| Google | `time.google.com` |
| WorldTimeAPI | `worldtimeapi.org/api/timezone/Etc/UTC` |

### Algoritmo
1. Fetch paralelo (timeout 3s cada)
2. Calcula `offset = server_time - local_time`
3. Remove outliers (>500ms da mediana)
4. **Mediana** dos offsets válidos = offset final
5. Classificação **Stratum** (precisão)

### Badge Visual (HUD)
| Stratum | Precisão | Cor | Label |
|---------|----------|-----|-------|
| 1 | ≤10ms | 🟢 Verde | EXCELENTE |
| 2 | ≤50ms | 🟢 Verde | BOM |
| 3 | ≤200ms | 🟡 Amarelo | ACEITÁVEL |
| 4 | ≤500ms | 🟠 Laranja | RUIM |
| 5 | >500ms | 🔴 Vermelho | CRÍTICO |

> Se todas falharem → usa relógio local (fallback)

---

## 📦 Armazenamento Local (Persistência)

Tudo salvo no **navegador** — sobrevive a reload, fechar, reiniciar PC:

| Storage | Chave | Conteúdo |
|---------|-------|----------|
| **localStorage** | `mediacast_settings_v2` | Volume, config, deviceId, resolução, layouts |
| **IndexedDB** | `mediacast_outbox` | Logs de exibição para retry (outbox pattern) |
| **IndexedDB** | `mediacast_queue` | Fila persistente da playlist |
| **IndexedDB** | `mediacast_media_cache` | Arquivos de mídia para offline (500MB, 30d TTL) |

### Device ID
- Formato: `player-a1b2c3d4` (8 chars aleatórios)
- Gerado na **primeira execução**
- Essencial para: Rate limiting, Idempotência, Queue, Outbox, Auditoria
- **Não muda** a menos que limpe localStorage

---

## 🔄 Fluxo de Logs (Playlist Mode) — Automático

```
Mídia toca completamente
        ↓
Gera idempotency_key: "slug:media_id:timestamp:device_id"
        ↓
Salva no IndexedDB (outbox) — NUNCA falha local
        ↓
Tenta POST /playlist-logs/ (Signed URL + X-Device-ID)
        ↓
   Sucesso → marca synced=true local
   Falha  → fica no IndexedDB (retries++)
        ↓
A cada 30s: Background Sync envia pendentes
        ↓
Após envio OK: POST /playlist-logs/ack { log_ids: [...] }
        ↓
Backend marca synced=true → limpa do outbox local
```

### Rate Limiting (Backend)
- **60 req/min** por `X-Device-ID`
- Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`
- Player respeita automaticamente + backoff exponencial

---

## 🐛 Solução de Problemas

| Sintoma | Causa Provável | Solução |
|---------|----------------|---------|
| "Signed URL requerida" | Admin não gerou | Admin Panel → Playlists → Gerar Signed URL |
| "Rate limit exceeded" | Muitos players mesmo IP/Device | Verificar Device ID único por player; aguardar Retry-After |
| Logs não sincronizam | Rede / Backend down | Console → `syncOutboxLogs()` manual; ver outbox no DevTools |
| NTP "CRÍTICO" | Sem internet | Player usa relógio local; verificar firewall |
| Queue não carrega | Device ID corrompido | Limpar localStorage → recarregar (gera novo ID) |
| Drag não funciona | Browser sem suporte DnD | Chrome/Edge/Firefox/Safari modernos OK |
| Mídia não toca offline | Não está em cache | Aba 💾 Cache → ⬇ BAIXAR MÍDIAS DA PLAYLIST |
| Layout Personalizado não ativa | Toggle OFF | Player → LAYOUT PERSONALIZADO → Ativar = ON |
| Zona custom não aparece | Width/Height < 5% | Editor avisa: aumente zona para ≥ 5% |
| Botão tela cheia não está na barra inferior | Movido para sidebar | Use botão ▩ na barra lateral (User Bar) ou tecla `F` |
| Campo "PLAYER ID" não apaga ao limpar | Bug no handler `onChange` | Atualizar player v3.4+ (campo agora aceita limpar) |
| Busca no Admin Panel não acha por Device ID | Backend não buscava por device_id | Backend v2.7+: busca agora funciona por Device ID |

---

## 📞 Suporte & Logs

### Console do Navegador (F12)
- **Logs do Player:** `[MediaCast] ...`
- **Outbox/Queue/Cache:** Abas Application → IndexedDB
- **Network:** Verificar chamadas `/playlist-logs/`, `/play`, `/signed-url`

### Health Checks
- **Backend:** `GET /api/v1/health` (se implementado)
- **Player:** Badge NTP no HUD + Network status no Cache

---

## 📄 Licença

**Proprietário — Uso interno autorizado.**

---

*Manual gerado automaticamente baseado no código v3.4.1 — Dezembro 2026*