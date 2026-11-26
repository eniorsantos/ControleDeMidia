"""
Utilitários para URLs assinadas do endpoint /play (playlist pública).
"""
import hmac
import hashlib
import time
from urllib.parse import urlencode
from app.config import settings


def sign_playlist_url(slug: str, ttl_seconds: int | None = None) -> str:
    """
    Gera URL assinada para /api/v1/playlists/{slug}/play.

    Args:
        slug: Slug da playlist
        ttl_seconds: Tempo de vida em segundos (default: settings.PLAY_URL_TTL_SECONDS)

    Returns:
        URL completa com parâmetros exp e sig
    """
    if ttl_seconds is None:
        ttl_seconds = settings.PLAY_URL_TTL_SECONDS

    exp = int(time.time()) + ttl_seconds
    payload = f"{slug}:{exp}"

    # HMAC-SHA256 truncado a 16 chars (128 bits)
    sig = hmac.new(
        settings.PLAY_SIGNING_KEY.encode(),
        payload.encode(),
        hashlib.sha256
    ).hexdigest()[:16]

    base = "/api/v1/playlists"
    params = {"exp": str(exp), "sig": sig}
    return f"{base}/{slug}/play?{urlencode(params)}"


def verify_playlist_signature(slug: str, exp: str, sig: str) -> tuple[bool, str | None]:
    """
    Verifica assinatura de URL de playlist.

    Returns:
        (válido, mensagem_erro)
    """
    # Verifica expiração
    try:
        exp_ts = int(exp)
    except ValueError:
        return False, "Parâmetro exp inválido"

    if time.time() > exp_ts:
        return False, "URL expirada"

    # Recalcula assinatura esperada
    payload = f"{slug}:{exp}"
    expected_sig = hmac.new(
        settings.PLAY_SIGNING_KEY.encode(),
        payload.encode(),
        hashlib.sha256
    ).hexdigest()[:16]

    # Comparação em tempo constante
    if not hmac.compare_digest(sig, expected_sig):
        return False, "Assinatura inválida"

    return True, None


def extract_signature_params(query_string: str) -> tuple[str | None, str | None]:
    """Extrai exp e sig da query string."""
    from urllib.parse import parse_qs
    params = parse_qs(query_string)
    exp = params.get("exp", [None])[0]
    sig = params.get("sig", [None])[0]
    return exp, sig