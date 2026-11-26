"""
Router de Webhooks — CRUD completo + teste manual + logs.

GET    /webhooks/              Listar webhooks
POST   /webhooks/              Criar webhook
GET    /webhooks/{id}          Detalhar
PATCH  /webhooks/{id}          Atualizar
DELETE /webhooks/{id}          Remover
POST   /webhooks/{id}/test     Disparar evento de teste
GET    /webhooks/{id}/logs     Ver logs de disparo
DELETE /webhooks/{id}/logs     Limpar logs
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, delete as sa_delete
from typing import Optional

from app.database import get_db
from app.models import Webhook, WebhookLog, Agency, WebhookEvent
from app.schemas import (
    WebhookCreate, WebhookUpdate, WebhookResponse,
    WebhookLogResponse, PaginatedResponse, MessageResponse,
)
from app.services.deps import (
    require_webhook_create, require_webhook_read, require_webhook_update, require_webhook_delete,
    require_webhook_test,
)
from app.services.webhook_service import dispatch_event

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])


# ── CREATE ────────────────────────────────────────────────────

@router.post("/", response_model=WebhookResponse, status_code=201,
             dependencies=[Depends(require_webhook_create)])
async def create_webhook(payload: WebhookCreate, db: AsyncSession = Depends(get_db)):
    if payload.agency_id and not await db.get(Agency, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")
    wh = Webhook(
        name=payload.name, url=str(payload.url),
        secret=payload.secret, events=payload.events,
        is_active=payload.is_active, agency_id=payload.agency_id,
    )
    db.add(wh)
    await db.flush()
    await db.refresh(wh)
    return _wh_dict(wh)


# ── LIST ──────────────────────────────────────────────────────

@router.get("/", response_model=PaginatedResponse,
            dependencies=[Depends(require_webhook_read)])
async def list_webhooks(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    agency_id:  Optional[int]  = Query(None),
    is_active:  Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q  = select(Webhook)
    cq = select(func.count()).select_from(Webhook)
    filters = []
    if agency_id:  filters.append(Webhook.agency_id == agency_id)
    if is_active is not None: filters.append(Webhook.is_active == is_active)
    if filters:
        q  = q.where(and_(*filters))
        cq = cq.where(and_(*filters))
    total  = (await db.execute(cq)).scalar()
    offset = (page-1)*per_page
    rows   = (await db.execute(q.offset(offset).limit(per_page).order_by(Webhook.name))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page,
            "pages": -(-total//per_page), "items": [_wh_dict(w) for w in rows]}


# ── GET ONE ───────────────────────────────────────────────────

@router.get("/{webhook_id}", response_model=WebhookResponse,
            dependencies=[Depends(require_webhook_read)])
async def get_webhook(webhook_id: int, db: AsyncSession = Depends(get_db)):
    wh = await db.get(Webhook, webhook_id)
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    return _wh_dict(wh)


# ── UPDATE ────────────────────────────────────────────────────

@router.patch("/{webhook_id}", response_model=WebhookResponse,
              dependencies=[Depends(require_webhook_update)])
async def update_webhook(
    webhook_id: int, payload: WebhookUpdate, db: AsyncSession = Depends(get_db),
):
    wh = await db.get(Webhook, webhook_id)
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    data = payload.model_dump(exclude_unset=True)
    if "url" in data:
        data["url"] = str(data["url"])
    if "agency_id" in data and data["agency_id"]:
        if not await db.get(Agency, data["agency_id"]):
            raise HTTPException(status_code=404, detail="Agência não encontrada.")
    for k, v in data.items():
        setattr(wh, k, v)
    await db.flush()
    await db.refresh(wh)
    return _wh_dict(wh)


# ── DELETE ────────────────────────────────────────────────────

@router.delete("/{webhook_id}", response_model=MessageResponse,
               dependencies=[Depends(require_webhook_delete)])
async def delete_webhook(webhook_id: int, db: AsyncSession = Depends(get_db)):
    wh = await db.get(Webhook, webhook_id)
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    name = wh.name
    await db.delete(wh)
    return {"message": f"Webhook '{name}' removido."}


# ── TEST ──────────────────────────────────────────────────────

@router.post("/{webhook_id}/test", response_model=dict,
             summary="Disparar evento de teste para o webhook",
             dependencies=[Depends(require_webhook_test)])
async def test_webhook(webhook_id: int, db: AsyncSession = Depends(get_db)):
    wh = await db.get(Webhook, webhook_id)
    if not wh:
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    from app.services.webhook_service import fire_webhook
    log = await fire_webhook(
        wh,
        event="webhook.test",
        payload={"message": "Teste de webhook do MediaOS", "webhook_id": webhook_id},
        db=db,
    )
    return {
        "success":     log.success,
        "status_code": log.status_code,
        "duration_ms": log.duration_ms,
        "response":    log.response,
    }


# ── LOGS ──────────────────────────────────────────────────────

@router.get("/{webhook_id}/logs", response_model=PaginatedResponse,
            dependencies=[Depends(require_webhook_read)])
async def list_logs(
    webhook_id: int,
    page: int = Query(1, ge=1), per_page: int = Query(30, ge=1, le=100),
    success: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    if not await db.get(Webhook, webhook_id):
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    q  = select(WebhookLog).where(WebhookLog.webhook_id == webhook_id)
    cq = select(func.count()).select_from(WebhookLog).where(WebhookLog.webhook_id == webhook_id)
    if success is not None:
        q  = q.where(WebhookLog.success == success)
        cq = cq.where(WebhookLog.success == success)
    total  = (await db.execute(cq)).scalar()
    offset = (page-1)*per_page
    rows   = (await db.execute(q.offset(offset).limit(per_page).order_by(WebhookLog.created_at.desc()))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page,
            "pages": -(-total//per_page), "items": [_log_dict(l) for l in rows]}


@router.delete("/{webhook_id}/logs", response_model=MessageResponse,
               dependencies=[Depends(require_webhook_delete)])
async def clear_logs(webhook_id: int, db: AsyncSession = Depends(get_db)):
    if not await db.get(Webhook, webhook_id):
        raise HTTPException(status_code=404, detail="Webhook não encontrado.")
    await db.execute(sa_delete(WebhookLog).where(WebhookLog.webhook_id == webhook_id))
    return {"message": "Logs removidos."}


# ── helpers ───────────────────────────────────────────────────

def _wh_dict(w: Webhook) -> dict:
    return {
        "id": w.id, "name": w.name, "url": w.url,
        "secret": "••••" if w.secret else None,
        "events": w.events, "is_active": w.is_active,
        "agency_id": w.agency_id,
        "created_at": w.created_at, "updated_at": w.updated_at,
    }


def _log_dict(l: WebhookLog) -> dict:
    return {
        "id": l.id, "webhook_id": l.webhook_id, "event": l.event,
        "status_code": l.status_code, "success": l.success,
        "duration_ms": l.duration_ms, "response": l.response,
        "created_at": l.created_at,
    }
