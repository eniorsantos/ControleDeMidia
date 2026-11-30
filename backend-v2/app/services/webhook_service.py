"""
Serviço de Webhooks — disparo assíncrono com assinatura HMAC-SHA256,
retry automático e log de cada tentativa.
"""
import asyncio
import hashlib
import hmac
import json
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Webhook, WebhookLog, WebhookEvent
from app.services.metrics import webhook_dispatches_total, webhook_delivery_duration_seconds


async def _sign_payload(secret: str, payload_bytes: bytes) -> str:
    """Assina o payload com HMAC-SHA256 usando o secret do webhook."""
    sig = hmac.new(secret.encode(), payload_bytes, hashlib.sha256).hexdigest()
    return f"sha256={sig}"


async def fire_webhook(
    webhook: Webhook,
    event: str,
    payload: Dict[str, Any],
    db: AsyncSession,
) -> WebhookLog:
    """
    Dispara um webhook e registra o resultado no log.
    Tenta até 3 vezes com backoff exponencial (1s, 2s, 4s).
    """
    payload_data = {
        "event":     event,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "data":      payload,
    }
    payload_bytes = json.dumps(payload_data, default=str).encode()

    headers = {
        "Content-Type":       "application/json",
        "X-MediaOS-Event":    event,
        "X-MediaOS-Delivery": f"{webhook.id}-{int(time.time())}",
    }
    if webhook.secret:
        headers["X-MediaOS-Signature"] = await _sign_payload(webhook.secret, payload_bytes)

    status_code = None
    response_text = None
    success = False
    start = time.monotonic()

    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.post(webhook.url, content=payload_bytes, headers=headers)
                status_code  = r.status_code
                response_text = r.text[:500]
                success       = 200 <= r.status_code < 300
                if success:
                    break
        except Exception as e:
            response_text = str(e)[:500]
            success = False

        if attempt < 2:
            await asyncio.sleep(2 ** attempt)  # 1s, 2s

    duration_ms = int((time.monotonic() - start) * 1000)
    duration_sec = time.monotonic() - start

    # Métricas Prometheus
    webhook_dispatches_total.labels(event=event, result="success" if success else "failure").inc()
    webhook_delivery_duration_seconds.labels(event=event).observe(duration_sec)

    log = WebhookLog(
        webhook_id  = webhook.id,
        event       = event,
        payload     = payload_data,
        status_code = status_code,
        response    = response_text,
        success     = success,
        duration_ms = duration_ms,
    )
    db.add(log)
    await db.flush()
    return log


async def dispatch_event(
    db: AsyncSession,
    event: str,
    payload: Dict[str, Any],
    agency_id: Optional[int] = None,
) -> None:
    """
    Busca todos os webhooks ativos que escutam o evento e dispara em paralelo.
    Filtra por agência se informado.
    """
    q = select(Webhook).where(
        Webhook.is_active == True,  # noqa
    )
    if agency_id:
        from sqlalchemy import or_
        q = q.where(or_(Webhook.agency_id == agency_id, Webhook.agency_id == None))  # noqa

    result  = await db.execute(q)
    hooks   = result.scalars().all()
    targets = [wh for wh in hooks if event in (wh.events or [])]

    if not targets:
        return

    # Dispara todos em paralelo (fire-and-forget com log)
    await asyncio.gather(
        *[fire_webhook(wh, event, payload, db) for wh in targets],
        return_exceptions=True,
    )
