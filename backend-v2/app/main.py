from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from pathlib import Path
import traceback
import time

from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.config import settings
from app.database import create_tables, AsyncSessionLocal
from app.services.rate_limit import limiter, play_limiter
from app.services.metrics import get_metrics_response, record_http_request, rate_limit_exceeded_total
from app.routers import agencies, clients, campaigns, media, insertions, playlists, players
from app.routers import auth, users, reports, webhooks, stats, playlist_logs


@asynccontextmanager
async def lifespan(app: FastAPI):
    upload_base = Path(settings.UPLOAD_DIR).resolve()
    (upload_base / "images").mkdir(parents=True, exist_ok=True)
    (upload_base / "videos").mkdir(parents=True, exist_ok=True)
    print(f"[UPLOAD] Upload dir: {upload_base}")

    await create_tables()
    print("[OK] Banco inicializado.")

    from app.services.auth_service import create_first_admin
    async with AsyncSessionLocal() as session:
        try:
            await create_first_admin(session)
            await session.commit()
        except Exception as e:
            await session.rollback()
            print(f"[WARN] Admin: {e}")

    yield
    print("[EXIT] Encerrando.")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="""
## Media Campaign API v2.0 🎬

### Novidades
- 🔐 **Auth JWT** com RBAC (superadmin / admin / operator / viewer)
- 📊 **Relatórios** em PDF e Excel de inserções
- 🔔 **Webhooks** com assinatura HMAC-SHA256 e retry automático
- 🚦 **Rate limiting** por papel de usuário
- 📈 **Estatísticas** agregadas por agência e dashboard global

### Autenticação
`POST /api/v1/auth/login` → Bearer token → `Authorization: Bearer {token}`

### Credenciais padrão
`admin@mediaos.com` / `Admin@1234`
    """,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# ── Rate Limiting ──────────────────────────────────────────────

# Custom handler para métricas de rate limit
async def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded):
    # Determina o tipo de chave (user, device, ip)
    key_type = "unknown"
    if request.url.path.startswith("/api/v1/playlists/") and request.url.path.endswith("/play"):
        key_type = "device"
    elif request.headers.get("Authorization", "").startswith("Bearer "):
        key_type = "user"
    else:
        key_type = "ip"

    rate_limit_exceeded_total.labels(endpoint=request.url.path, key_type=key_type).inc()
    return await _rate_limit_exceeded_handler(request, exc)


app.state.limiter = limiter
app.state.play_limiter = play_limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

# ── CORS ──────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# ── Static Files ───────────────────────────────────────────────
_upload_abs = str(Path(settings.UPLOAD_DIR).resolve())
app.mount("/uploads", StaticFiles(directory=_upload_abs), name="uploads")

# ── Metrics Middleware ─────────────────────────────────────────
@app.middleware("http")
async def metrics_middleware(request: Request, call_next):
    start = time.monotonic()
    response = await call_next(request)
    duration = time.monotonic() - start

    # Normaliza path para agrupamento (ex: /api/v1/campaigns/123 -> /api/v1/campaigns/{id})
    path = request.url.path
    for route in app.routes:
        if hasattr(route, "path") and route.path and route.path != "/":
            import re
            pattern = route.path.replace("{", "(?P<").replace("}", ">[^/]+)")
            if re.match(f"^{pattern}$", path):
                path = route.path
                break

    record_http_request(request.method, path, response.status_code, duration)
    return response

# ── Prometheus /metrics endpoint ───────────────────────────────
@app.get("/metrics", tags=["Sistema"], include_in_schema=False)
async def metrics():
    """Endpoint Prometheus para scraping de métricas."""
    return get_metrics_response()

# ── Routers ────────────────────────────────────────────────────
app.include_router(auth.router,       prefix="/api/v1")
app.include_router(users.router,      prefix="/api/v1")
app.include_router(agencies.router,   prefix="/api/v1")
app.include_router(clients.router,    prefix="/api/v1")
app.include_router(campaigns.router,  prefix="/api/v1")
app.include_router(media.router,      prefix="/api/v1")
app.include_router(insertions.router, prefix="/api/v1")
app.include_router(playlists.router,  prefix="/api/v1")
app.include_router(players.router,    prefix="/api/v1")
app.include_router(reports.router,    prefix="/api/v1")
app.include_router(webhooks.router,   prefix="/api/v1")
app.include_router(stats.router,      prefix="/api/v1")
app.include_router(playlist_logs.router, prefix="/api/v1")


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exc()
    print(f"[ERROR] {request.method} {request.url}\n{tb}")
    return JSONResponse(status_code=500, content={"detail": str(exc)})


@app.get("/health", tags=["Sistema"])
async def health_check():
    return {"status": "ok", "app": settings.APP_NAME, "version": settings.APP_VERSION}


@app.get("/", tags=["Sistema"])
async def root():
    return {"message": f"Bem-vindo à {settings.APP_NAME}", "docs": "/docs", "health": "/health"}
