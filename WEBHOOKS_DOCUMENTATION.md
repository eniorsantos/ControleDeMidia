# MediaCast — Webhooks Documentation

**Versão:** Backend v2.7  
**Data:** Dezembro 2026

---

## 🎯 Visão Geral

O sistema de webhooks permite que sistemas externos recebam notificações em tempo real sobre eventos do MediaCast. Implementado com **assinatura HMAC-SHA256** para verificação de integridade e **retry automático** com backoff exponencial.

---

## 📡 Eventos Suportados

| Evento | Trigger | Payload Principal |
|--------|---------|-------------------|
| `campaign.started` | Campanha muda para `active` | Campanha completa |
| `campaign.finished` | Campanha muda para `finished` | Campanha completa |
| `campaign.paused` | Campanha muda para `paused` | Campanha completa |
| `insertion.synced` | Inserção registrada/atualizada | Resumo da inserção |

---

## ⚙️ Configuração

### 1. Criar Webhook via API

```bash
POST /api/v1/webhooks/
Content-Type: application/json
Authorization: Bearer <token>

{
  "name": "Meu Sistema Externo",
  "url": "https://meu-sistema.com/webhook/mediacast",
  "events": [
    "campaign.started",
    "campaign.finished",
    "campaign.paused",
    "insertion.synced"
  ],
  "secret": "minha-chave-secreta-super-segura-32-chars-min",
  "is_active": true
}
```

### 2. Parâmetros

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| `name` | string | Sim | Nome identificador |
| `url` | string (URL) | Sim | Endpoint HTTPS que receberá POST |
| `events` | array[string] | Sim | Lista de eventos para assinar |
| `secret` | string | Sim | Chave HMAC (mín. 32 chars, use `openssl rand -hex 32`) |
| `is_active` | boolean | Não | Default: `true` |
| `headers` | object | Não | Headers extras customizados |

### 3. Via Admin Panel

```
Admin Panel → Webhooks → Novo Webhook
- Preencha todos os campos
- Teste com botão "Testar" (envia payload de exemplo)
- Salve
```

---

## 🔐 Segurança — Assinatura HMAC

### Como Funciona

1. Backend gera payload JSON
2. Calcula `signature = HMAC-SHA256(secret, payload_body)`
3. Envia no header: `X-MediaOS-Signature: sha256=<hex_signature>`
4. Seu sistema verifica recalculando com o mesmo secret

### Verificação (Python)

```python
import hmac
import hashlib
import json
from fastapi import Request, HTTPException

WEBHOOK_SECRET = "seu-secret-aqui"

async def verify_webhook(request: Request):
    body = await request.body()
    signature_header = request.headers.get("X-MediaOS-Signature", "")
    
    if not signature_header.startswith("sha256="):
        raise HTTPException(400, "Invalid signature format")
    
    received_sig = signature_header[7:]  # remove "sha256="
    expected_sig = hmac.new(
        WEBHOOK_SECRET.encode(),
        body,
        hashlib.sha256
    ).hexdigest()
    
    if not hmac.compare_digest(received_sig, expected_sig):
        raise HTTPException(401, "Invalid signature")
    
    return json.loads(body)
```

### Verificação (Node.js)

```javascript
const crypto = require('crypto');

function verifyWebhook(req, res, next) {
  const secret = process.env.MEDIACAST_WEBHOOK_SECRET;
  const signature = req.headers['x-medios-signature']?.replace('sha256=', '');
  
  if (!signature) return res.status(400).send('Missing signature');
  
  const payload = JSON.stringify(req.body);
  const expected = crypto.createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return res.status(401).send('Invalid signature');
  }
  
  next();
}
```

### Verificação (PHP)

```php
<?php
$secret = 'seu-secret-aqui';
$signature = $_SERVER['HTTP_X_MEDIOS_SIGNATURE'] ?? '';
$signature = str_replace('sha256=', '', $signature);

$payload = file_get_contents('php://input');
$expected = hash_hmac('sha256', $payload, $secret);

if (!hash_equals($expected, $signature)) {
    http_response_code(401);
    exit('Invalid signature');
}

$data = json_decode($payload, true);
// process $data
?>
```

---

## 📦 Payloads dos Eventos

### 1. campaign.started / campaign.finished / campaign.paused

```json
{
  "event": "campaign.started",
  "timestamp": "2026-12-09T14:30:00.123456Z",
  "payload": {
    "id": 42,
    "name": "Black Friday 2026",
    "status": "active",
    "start_date": "2026-11-25",
    "end_date": "2026-11-30",
    "daily_insertions": 100,
    "agency_id": 1,
    "client_id": 5,
    "created_at": "2026-11-01T10:00:00Z",
    "updated_at": "2026-12-09T14:30:00Z"
  }
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `event` | string | Nome do evento |
| `timestamp` | ISO8601 | Momento do disparo (UTC) |
| `payload.id` | integer | ID da campanha |
| `payload.name` | string | Nome da campanha |
| `payload.status` | string | Novo status (`active`, `finished`, `paused`) |
| `payload.start_date` | date | Início da campanha |
| `payload.end_date` | date | Fim da campanha |
| `payload.daily_insertions` | integer | Meta diária de inserções |
| `payload.agency_id` | integer | ID da agência |
| `payload.client_id` | integer | ID do cliente |

---

### 2. insertion.synced

```json
{
  "event": "insertion.synced",
  "timestamp": "2026-12-09T14:35:22.789012Z",
  "payload": {
    "campaign_id": 42,
    "campaign_name": "Black Friday 2026",
    "log_date": "2026-12-09",
    "insertions": 23
  }
}
```

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `event` | string | `insertion.synced` |
| `timestamp` | ISO8601 | Momento do disparo |
| `payload.campaign_id` | integer | ID da campanha |
| `payload.campaign_name` | string | Nome da campanha |
| `payload.log_date` | date | Data da inserção (YYYY-MM-DD) |
| `payload.insertions` | integer | Total de inserções no dia |

---

## 📤 Headers Enviados

| Header | Valor | Descrição |
|--------|-------|-----------|
| `Content-Type` | `application/json` | Payload JSON |
| `X-MediaOS-Signature` | `sha256=<hex>` | Assinatura HMAC |
| `X-MediaOS-Event` | `campaign.started` | Tipo do evento |
| `X-MediaOS-Delivery` | `<uuid>` | ID único da entrega (para idempotência) |
| `User-Agent` | `MediaCast-Webhooks/2.7` | Identificação |

---

## 🔄 Retry & Confiabilidade

### Política de Retry

| Tentativa | Delay | Backoff |
|-----------|-------|---------|
| 1 (inicial) | Imediato | — |
| 2 | 1 minuto | 1x |
| 3 | 5 minutos | 5x |
| 4 | 15 minutos | 3x |
| 5 | 1 hora | 4x |
| 6+ | 6 horas | 6x (máx) |

- **Máximo:** 10 tentativas em ~48 horas
- **Timeout:** 30 segundos por tentativa
- **Sucesso:** HTTP 2xx → para retries
- **Falha permanente:** HTTP 4xx (exceto 429) → para retries, loga erro
- **Rate limit (429):** Respeita `Retry-After` header

### Idempotência

Cada entrega tem `X-MediaOS-Delivery` único (UUID v4). Seu sistema deve:
1. Armazenar IDs processados (com TTL 48h)
2. Ignorar duplicados pelo mesmo ID

---

## 📋 Logs de Entrega

### Via API

```bash
GET /api/v1/webhooks/{id}/logs?page=1&per_page=50
Authorization: Bearer <token>
```

### Resposta

```json
{
  "total": 15,
  "page": 1,
  "per_page": 50,
  "pages": 1,
  "items": [
    {
      "id": 123,
      "webhook_id": 5,
      "event": "campaign.started",
      "status_code": 200,
      "duration_ms": 145,
      "error_message": null,
      "request_body": "{...}",
      "response_body": "OK",
      "attempt": 1,
      "created_at": "2026-12-09T14:30:00.123Z"
    }
  ]
}
```

### Via Admin Panel

```
Admin Panel → Webhooks → [Webhook] → Logs
- Filtra por status (success/failed/pending)
- Reenvia falhas individualmente
- Ver payload request/response
```

---

## 🧪 Testando

### 1. Teste via Admin Panel

```
Admin Panel → Webhooks → [Editar] → Botão "Testar"
```
Envia payload de exemplo para validar conectividade e assinatura.

### 2. Teste via cURL (simula backend)

```bash
# Gere assinatura
SECRET="seu-secret"
PAYLOAD='{"event":"campaign.started","timestamp":"2026-12-09T14:30:00Z","payload":{"id":1,"name":"Teste","status":"active","start_date":"2026-12-01","end_date":"2026-12-31","daily_insertions":10,"agency_id":1,"client_id":1}}'
SIG=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" | cut -d' ' -f2)

curl -X POST https://seu-endpoint.com/webhook \
  -H "Content-Type: application/json" \
  -H "X-MediaOS-Signature: sha256=$SIG" \
  -H "X-MediaOS-Event: campaign.started" \
  -H "X-MediaOS-Delivery: test-$(uuidgen)" \
  -d "$PAYLOAD"
```

### 3. ngrok para Desenvolvimento Local

```bash
# Terminal 1: Exponha seu localhost
ngrok http 3000

# Terminal 2: Configure webhook com URL do ngrok
# https://abc123.ngrok-free.app/webhook
```

---

## 🐛 Troubleshooting

| Problema | Diagnóstico | Solução |
|----------|-------------|---------|
| Webhook não dispara | Evento não na lista `events` | Verifique `events` no cadastro |
| Erro 401 na verificação | Secret divergente | Confirme secret idêntico nos dois lados |
| Timeout | Seu endpoint >30s | Processe assíncrono (queue), retorne 202 rápido |
| Duplicatas | Não usa `X-MediaOS-Delivery` | Implemente deduplicação por delivery ID |
| Payload truncado | Body parser limit | Aumente limit (ex: `express.json({limit: '10mb'})`) |
| SSL erro | Certificado auto-assinado | Use cert válido ou `rejectUnauthorized: false` (só dev) |

---

## 📊 Monitoramento

### Métricas Prometheus

| Métrica | Labels | Descrição |
|---------|--------|-----------|
| `webhook_dispatches_total` | `event`, `status` | Total de disparos |
| `webhook_delivery_duration_seconds` | `event` | Latência de entrega |

### Alertas Recomendados

```yaml
# Falha de entrega
- alert: WebhookDeliveryFailing
  expr: rate(webhook_dispatches_total{status="failed"}[5m]) > 0.1
  for: 2m

# Latência alta
- alert: WebhookHighLatency
  expr: histogram_quantile(0.95, rate(webhook_delivery_duration_seconds_bucket[5m])) > 10
  for: 5m
```

---

## 📝 Exemplo Completo — Receptor (FastAPI)

```python
from fastapi import FastAPI, Request, Header, HTTPException
import hmac, hashlib, json, os

app = FastAPI()
SECRET = os.getenv("MEDIACAST_WEBHOOK_SECRET")
PROCESSED = set()  # Em produção: Redis com TTL

@app.post("/webhook/mediacast")
async def receive_webhook(
    request: Request,
    x_medios_signature: str = Header(None),
    x_medios_event: str = Header(None),
    x_medios_delivery: str = Header(None)
):
    body = await request.body()
    
    # 1. Verifica assinatura
    if not x_medios_signature or not x_medios_signature.startswith("sha256="):
        raise HTTPException(400, "Missing/invalid signature header")
    
    received = x_medios_signature[7:]
    expected = hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()
    
    if not hmac.compare_digest(received, expected):
        raise HTTPException(401, "Invalid signature")
    
    # 2. Idempotência
    if x_medios_delivery in PROCESSED:
        return {"status": "duplicate", "delivery_id": x_medios_delivery}
    PROCESSED.add(x_medios_delivery)
    
    # 3. Processa
    data = json.loads(body)
    event = data["event"]
    payload = data["payload"]
    
    if event == "campaign.started":
        await handle_campaign_started(payload)
    elif event == "campaign.finished":
        await handle_campaign_finished(payload)
    elif event == "campaign.paused":
        await handle_campaign_paused(payload)
    elif event == "insertion.synced":
        await handle_insertion_synced(payload)
    
    return {"status": "ok"}

async def handle_campaign_started(payload):
    print(f"Campanha iniciada: {payload['name']} (ID: {payload['id']})")
    # Sua lógica aqui: notificar equipe, atualizar CRM, etc.

# ... outros handlers
```

---

## 📚 Referência Rápida

| Item | Comando/Link |
|------|--------------|
| Gerar secret | `openssl rand -hex 32` |
| Listar webhooks | `GET /api/v1/webhooks/` |
| Criar webhook | `POST /api/v1/webhooks/` |
| Ver logs | `GET /api/v1/webhooks/{id}/logs` |
| Testar webhook | `POST /api/v1/webhooks/{id}/test` |
| Deletar webhook | `DELETE /api/v1/webhooks/{id}` |
| Código fonte | `backend-v2/app/services/webhook_service.py` |
| Router | `backend-v2/app/routers/webhooks.py` |

---

*Documentação Webhooks — MediaCast v2.7 — Dezembro 2026*