"""
Rate Limiting por usuário usando slowapi + limiter em memória.
Limites diferenciados por papel (role):
  superadmin / admin : 300 req/min
  operator           : 120 req/min
  viewer             : 60  req/min
  (não autenticado)  : 30  req/min

Endpoint /play (público):
  - Chave: device_id (header X-Device-ID ou query param) + IP
  - Limite: 60 req/min por device
"""
from slowapi import Limiter
from slowapi.util import get_remote_address
from fastapi import Request
from typing import Optional


def _key_by_user_or_ip(request: Request) -> str:
    """
    Chave de rate limit:
    - Se autenticado (Bearer token) → usa user_id do payload JWT
    - Caso contrário → usa IP do cliente
    """
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            from jose import jwt as jose_jwt
            from app.config import settings
            token   = auth.split(" ", 1)[1]
            payload = jose_jwt.decode(
                token, settings.SECRET_KEY,
                algorithms=[settings.ALGORITHM],
                options={"verify_exp": False},  # só para extrair o sub
            )
            return f"user:{payload.get('sub', 'unknown')}"
        except Exception:
            pass
    return f"ip:{get_remote_address(request)}"


def _limit_for_role(request: Request) -> str:
    """
    Retorna o limite de requisições por minuto de acordo com o papel do usuário.
    Lido diretamente do JWT — sem bater no banco.
    """
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            from jose import jwt as jose_jwt
            from app.config import settings
            token   = auth.split(" ", 1)[1]
            payload = jose_jwt.decode(
                token, settings.SECRET_KEY,
                algorithms=[settings.ALGORITHM],
                options={"verify_exp": False},
            )
            role = payload.get("role", "viewer")
            limits = {
                "superadmin": "300/minute",
                "admin":      "300/minute",
                "operator":   "120/minute",
                "viewer":     "60/minute",
            }
            return limits.get(role, "60/minute")
        except Exception:
            pass
    return "30/minute"   # não autenticado


def _key_for_play_endpoint(request: Request) -> str:
    """
    Chave de rate limit para endpoint /play (público).
    Prioridade:
    1. Header X-Device-ID (enviado pelo player)
    2. Query param device_id
    3. IP do cliente (fallback)
    """
    device_id = request.headers.get("X-Device-ID") or request.query_params.get("device_id")
    if device_id:
        return f"device:{device_id}"
    return f"ip:{get_remote_address(request)}"


def _limit_for_play_endpoint(request: Request) -> str:
    """Limite para endpoint /play: 60 req/min por device."""
    return "60/minute"


# Instância global do Limiter (endpoints autenticados)
limiter = Limiter(
    key_func=_key_by_user_or_ip,
    default_limits=["60/minute"],
    storage_uri="memory://",
)

# Limiter específico para endpoint /play (público)
play_limiter = Limiter(
    key_func=_key_for_play_endpoint,
    default_limits=["60/minute"],
    storage_uri="memory://",
)
