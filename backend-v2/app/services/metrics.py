"""
Prometheus Metrics — Métricas expostas em /metrics para Grafana/Prometheus.
"""
from prometheus_client import Counter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST
from fastapi import Response

# ── Contadores ───────────────────────────────────────────────────

# Requisições HTTP
http_requests_total = Counter(
    "http_requests_total",
    "Total de requisições HTTP",
    ["method", "endpoint", "status"],
)

# Erros HTTP
http_errors_total = Counter(
    "http_errors_total",
    "Total de erros HTTP (4xx, 5xx)",
    ["method", "endpoint", "status"],
)

# Autenticação
auth_logins_total = Counter(
    "auth_logins_total",
    "Total de logins",
    ["result"],  # success, failure
)

auth_refresh_total = Counter(
    "auth_refresh_total",
    "Total de refresh tokens",
    ["result"],  # success, failure
)

# Campanhas
campaign_status_changes_total = Counter(
    "campaign_status_changes_total",
    "Total de mudanças de status de campanha",
    ["from_status", "to_status"],
)

campaign_created_total = Counter(
    "campaign_created_total",
    "Total de campanhas criadas",
)

# Inserções
insertions_recorded_total = Counter(
    "insertions_recorded_total",
    "Total de inserções registradas",
    ["campaign_id"],
)

# Playlists
playlist_plays_total = Counter(
    "playlist_plays_total",
    "Total de reproduções de playlist (/play endpoint)",
    ["playlist_slug", "result"],  # success, signature_invalid, rate_limited
)

# Webhooks
webhook_dispatches_total = Counter(
    "webhook_dispatches_total",
    "Total de disparos de webhook",
    ["event", "result"],  # success, failure
)

# Transcoding
transcode_jobs_total = Counter(
    "transcode_jobs_total",
    "Total de jobs de transcoding",
    ["profile", "status"],  # completed, failed
)

# Upload de mídia
media_uploads_total = Counter(
    "media_uploads_total",
    "Total de uploads de mídia",
    ["media_type", "result"],  # success, failure
)

# Playlist Logs
playlist_logs_received_total = Counter(
    "playlist_logs_received_total",
    "Total de logs de playlist recebidos",
    ["result"],  # success, duplicate, error
)

# Rate Limiting
rate_limit_exceeded_total = Counter(
    "rate_limit_exceeded_total",
    "Total de requisições que excederam o rate limit",
    ["endpoint", "key_type"],  # user, device, ip
)

# ── Histogramas (latência) ──────────────────────────────────────

http_request_duration_seconds = Histogram(
    "http_request_duration_seconds",
    "Duração das requisições HTTP em segundos",
    ["method", "endpoint"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0),
)

transcode_duration_seconds = Histogram(
    "transcode_duration_seconds",
    "Duração do transcoding em segundos",
    ["profile"],
    buckets=(10, 30, 60, 120, 300, 600, 1800, 3600),
)

webhook_delivery_duration_seconds = Histogram(
    "webhook_delivery_duration_seconds",
    "Duração do disparo de webhook em segundos",
    ["event"],
    buckets=(0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 30.0),
)

# ── Gauges (estado atual) ──────────────────────────────────────

active_campaigns = Gauge(
    "active_campaigns",
    "Número de campanhas ativas no momento",
)

active_players = Gauge(
    "active_players",
    "Número de players ativos (visto nos últimos 5 min)",
)

pending_playlist_logs = Gauge(
    "pending_playlist_logs",
    "Logs de playlist pendentes de sync (synced=false)",
)

pending_transcode_jobs = Gauge(
    "pending_transcode_jobs",
    "Jobs de transcoding pendentes (queued/running)",
    ["profile"],
)

db_connections_active = Gauge(
    "db_connections_active",
    "Conexões ativas no pool do banco de dados",
)

# ── Helpers ─────────────────────────────────────────────────────

def record_http_request(method: str, endpoint: str, status: int, duration: float):
    """Registra métricas de uma requisição HTTP."""
    http_requests_total.labels(method=method, endpoint=endpoint, status=str(status)).inc()
    http_request_duration_seconds.labels(method=method, endpoint=endpoint).observe(duration)
    if 400 <= status < 600:
        http_errors_total.labels(method=method, endpoint=endpoint, status=str(status)).inc()


def get_metrics_response() -> Response:
    """Retorna Response com métricas no formato Prometheus."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)