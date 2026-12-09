# MediaCast — Grafana Integration Guide

**Versão:** Backend v2.7 / Player v3.4.1  
**Data:** Dezembro 2026

---

## 📊 Visão Geral

O backend expõe métricas Prometheus em `/metrics` (sem autenticação). Este guia cobre a configuração completa do Grafana para monitoramento de produção.

---

## 🔧 Configuração do Data Source

### 1. Adicionar Prometheus no Grafana

```
Configuration → Data Sources → Add data source → Prometheus
```

| Campo | Valor |
|-------|-------|
| **Name** | `MediaCast Prometheus` |
| **URL** | `http://backend-v2:8000/metrics` (Docker) ou `http://localhost:8000/metrics` (dev) |
| **Scrape Interval** | `15s` |
| **Query Timeout** | `30s` |
| **HTTP Method** | `GET` |
| **TLS/SSL** | Desativado (dev) / Ativado com certs (prod) |

> **Produção:** Use `http://api:8000/metrics` dentro da rede Docker. Exponha apenas para o scraper do Prometheus/Grafana — **não público**.

---

## 📈 Métricas Disponíveis

### HTTP & API
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `http_requests_total` | Counter | `endpoint`, `method`, `status` | Total de requisições |
| `http_request_duration_seconds` | Histogram | `endpoint`, `method`, `status` | Latência (buckets: .005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5, 10) |
| `http_errors_total` | Counter | `endpoint`, `method`, `status` | Erros 4xx/5xx |

### Autenticação
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `auth_logins_total` | Counter | `status` (success/failed) | Logins |
| `auth_refresh_total` | Counter | `status` | Refresh tokens |

### Campanhas
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `campaign_created_total` | Counter | — | Campanhas criadas |
| `campaign_status_changes_total` | Counter | `from_status`, `to_status` | Mudanças de status |
| `active_campaigns` | Gauge | — | Campanhas ativas agora |

### Inserções
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `insertions_recorded_total` | Counter | `campaign_id` | Inserções registradas |

### Playlists & Player
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `playlist_plays_total` | Counter | `slug`, `result` (success/failed/rate_limited) | Plays de playlist |
| `playlist_logs_received_total` | Counter | `result` (success/duplicate/failed) | Logs recebidos |
| `pending_playlist_logs` | Gauge | — | Logs pendentes de sync |

### Mídia & Transcoding
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `media_uploads_total` | Counter | `type` (image/video), `result` | Uploads |
| `transcode_jobs_total` | Counter | `status` (pending/queued/running/completed/failed) | Jobs de transcoding |
| `transcode_duration_seconds` | Histogram | `profile` | Duração do transcoding |
| `pending_transcode_jobs` | Gauge | — | Jobs na fila |

### Webhooks
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `webhook_dispatches_total` | Counter | `event`, `status` (success/failed/timeout) | Dispatches |
| `webhook_delivery_duration_seconds` | Histogram | `event` | Latência de entrega |

### Rate Limiting
| Métrica | Tipo | Labels | Descrição |
|---------|------|--------|-----------|
| `rate_limit_exceeded_total` | Counter | `endpoint`, `key` | 429s gerados |

---

## 📋 Dashboards Recomendados

### 1. **Dashboard Principal — "MediaCast Overview"**

#### Row 1: System Health (Stat panels)
| Panel | Query | Thresholds |
|-------|-------|------------|
| API Uptime | `up{job="mediacast"}` | Green=1, Red=0 |
| Active Campaigns | `active_campaigns` | — |
| Pending Logs | `pending_playlist_logs` | Green<100, Yellow<1000, Red>1000 |
| Pending Transcodes | `pending_transcode_jobs` | Green<5, Yellow<20, Red>20 |

#### Row 2: HTTP Latency (Time series)
| Panel | Query |
|-------|-------|
| p50 Latency | `histogram_quantile(0.50, rate(http_request_duration_seconds_bucket[5m]))` |
| p95 Latency | `histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))` |
| p99 Latency | `histogram_quantile(0.99, rate(http_request_duration_seconds_bucket[5m]))` |

#### Row 3: Request Rate & Errors (Time series)
| Panel | Query |
|-------|-------|
| Requests/sec | `sum(rate(http_requests_total[1m])) by (endpoint)` |
| Error Rate | `sum(rate(http_errors_total[1m])) / sum(rate(http_requests_total[1m])) * 100` |

#### Row 4: Player Metrics (Time series)
| Panel | Query |
|-------|-------|
| Playlist Plays | `sum(rate(playlist_plays_total[5m])) by (slug, result)` |
| Logs Sync Rate | `rate(playlist_logs_received_total[5m])` |
| Pending Logs Trend | `pending_playlist_logs` |

#### Row 5: Transcoding (Time series + Table)
| Panel | Query |
|-------|-------|
| Jobs by Status | `transcode_jobs_total` |
| Queue Depth | `pending_transcode_jobs` |
| Avg Duration | `rate(transcode_duration_seconds_sum[5m]) / rate(transcode_duration_seconds_count[5m])` |
| Failed Jobs (Table) | `transcode_jobs_total{status="failed"}` |

#### Row 6: Webhooks (Time series)
| Panel | Query |
|-------|-------|
| Dispatch Rate | `sum(rate(webhook_dispatches_total[5m])) by (event, status)` |
| Delivery Latency p95 | `histogram_quantile(0.95, rate(webhook_delivery_duration_seconds_bucket[5m]))` |

---

### 2. **Dashboard Player-Specific — "Player Monitoring"**

| Panel | Query |
|-------|-------|
| Active Players (Gauge) | Custom: query `/api/v1/stats/dashboard` via Infinity plugin |
| Devices Online/Offline | Custom: `/api/v1/stats/dashboard` → players.online/offline |
| Plays by Device | `sum(rate(playlist_plays_total[5m])) by (slug)` |
| Rate Limit Hits | `rate_limit_exceeded_total` |
| Sync Lag (Logs Pending) | `pending_playlist_logs` |

---

### 3. **Dashboard Business — "Campaign & Media Ops"**

| Panel | Query |
|-------|-------|
| Campaigns by Status | `campaign_status_changes_total` |
| Insertions Today | `increase(insertions_recorded_total[24h])` |
| Media Uploads | `sum(rate(media_uploads_total[1h])) by (type, result)` |
| Storage Growth | Custom: `/api/v1/stats/dashboard` → media_storage |

---

## 🚨 Alertas Recomendados

### Critical (P1 - Page Immediately)
```yaml
# Pending logs accumulating (players offline)
- alert: MediaCastHighPendingLogs
  expr: pending_playlist_logs > 5000
  for: 5m
  labels:
    severity: critical
  annotations:
    summary: "High pending playlist logs ({{ $value }})"
    description: "Players offline or sync failing. Check /playlist-logs/pending"

# Transcoding queue blocked
- alert: MediaCastTranscodeQueueBlocked
  expr: pending_transcode_jobs > 50
  for: 10m
  labels:
    severity: critical
  annotations:
    summary: "Transcoding queue blocked ({{ $value }} jobs)"
    description: "Celery worker may be down. Check worker logs."

# Webhook delivery failures
- alert: MediaCastWebhookFailures
  expr: rate(webhook_dispatches_total{status="failed"}[5m]) > 0.1
  for: 2m
  labels:
    severity: critical
  annotations:
    summary: "Webhook delivery failures spike"
    description: "{{ $value }} failures/sec. Check webhook_logs."
```

### Warning (P2 - Notify)
```yaml
# High API latency
- alert: MediaCastHighLatency
  expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 2
  for: 5m
  labels:
    severity: warning
  annotations:
    summary: "API p95 latency > 2s"
    description: "Investigate slow endpoints."

# Error rate elevated
- alert: MediaCastErrorRate
  expr: (sum(rate(http_errors_total[5m])) / sum(rate(http_requests_total[5m]))) > 0.05
  for: 3m
  labels:
    severity: warning
  annotations:
    summary: "Error rate > 5%"
    description: "Check logs for 5xx errors."

# Rate limiting triggered
- alert: MediaCastRateLimited
  expr: rate_limit_exceeded_total > 0
  for: 1m
  labels:
    severity: warning
  annotations:
    summary: "Rate limit exceeded"
    description: "Device {{ $labels.key }} hit limit on {{ $labels.endpoint }}."
```

---

## 🐳 Docker Compose (Produção)

```yaml
# docker-compose.monitoring.yml
services:
  prometheus:
    image: prom/prometheus:v2.54
    ports: ["9090:9090"]
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
      - '--web.enable-lifecycle'
    networks: [mediacast_net]

  grafana:
    image: grafana/grafana:11.1
    ports: ["3000:3000"]
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}
      - GF_INSTALL_PLUGINS=grafana-infinity-datasource
    volumes:
      - ./grafana/dashboards:/etc/grafana/provisioning/dashboards
      - ./grafana/datasources:/etc/grafana/provisioning/datasources
      - grafana_data:/var/lib/grafana
    networks: [mediacast_net]
    depends_on: [prometheus]

  # Opcional: Alertmanager
  alertmanager:
    image: prom/alertmanager:v0.27
    ports: ["9093:9093"]
    volumes:
      - ./alertmanager.yml:/etc/alertmanager/alertmanager.yml
    networks: [mediacast_net]

volumes:
  prometheus_data:
  grafana_data:

networks:
  mediacast_net:
    external: true
```

### prometheus.yml
```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']

rule_files:
  - '/etc/prometheus/rules/*.yml'

scrape_configs:
  - job_name: 'mediacast-api'
    metrics_path: '/metrics'
    static_configs:
      - targets: ['api:8000']  # nome do serviço Docker
    # Para produção com auth no /metrics (se habilitado):
    # basic_auth:
    #   username: 'prometheus'
    #   password: '${PROMETHEUS_PASSWORD}'
```

---

## 📥 Provisioning Automático (Grafana as Code)

### datasources/datasource.yml
```yaml
apiVersion: 1
datasources:
  - name: MediaCast Prometheus
    type: prometheus
    url: http://prometheus:9090
    access: proxy
    isDefault: true
    editable: false
```

### dashboards/dashboard.yml
```yaml
apiVersion: 1
providers:
  - name: 'MediaCast'
    orgId: 1
    folder: 'MediaCast'
    type: file
    disableDeletion: false
    updateIntervalSeconds: 10
    allowUiUpdates: true
    options:
      path: /etc/grafana/provisioning/dashboards
```

### Dashboards JSON — Salve como arquivos em `grafana/dashboards/`
- `mediacast-overview.json`
- `mediacast-player-monitoring.json`
- `mediacast-business-ops.json`

> Exporte do Grafana UI: **Dashboard → Settings → JSON Model → Save**

---

## 🔐 Segurança

| Camada | Recomendação |
|--------|--------------|
| **Rede** | `/metrics` apenas na rede interna (Docker network / VPC) |
| **Prometheus** | Basic Auth ou mTLS se exposto |
| **Grafana** | HTTPS obrigatório, OAuth/SAML/LDAP para auth |
| **Alertmanager** | Rotas por severidade (critical→PagerDuty/Slack, warning→email) |

---

## 📊 Queries Úteis (Explore / Ad-hoc)

```promql
# Top 5 endpoints mais lentos (p95)
topk(5, histogram_quantile(0.95, sum by (endpoint, le) (rate(http_request_duration_seconds_bucket[5m]))))

# Dispositivos com rate limit
rate_limit_exceeded_total > 0

# Players únicos ativos (via player plays)
count by (device_id) (playlist_plays_total)  -- requer label device_id no plays

# Throughput de logs por playlist
sum(rate(playlist_logs_received_total[5m])) by (playlist_slug)

# Health check de todos os componentes
up{job=~"mediacast.*"}
```

---

## 📚 Referências

- [Prometheus Querying](https://prometheus.io/docs/prometheus/latest/querying/)
- [Grafana Dashboard Best Practices](https://grafana.com/docs/grafana/latest/dashboards/best-practices/)
- [MediaCast Metrics Code](backend-v2/app/services/metrics.py)
- [Alerting Rules](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/)

---

*Documentação gerada para MediaCast v3.4.1 — Dezembro 2026*