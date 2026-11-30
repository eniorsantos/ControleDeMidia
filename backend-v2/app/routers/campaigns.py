from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from sqlalchemy.orm import selectinload
from typing import Optional
from datetime import date

from app.database import get_db
from app.models import Campaign as CampaignModel, Client as ClientModel, Agency as AgencyModel, CampaignStatus
from app.schemas import CampaignCreate, CampaignUpdate, CampaignResponse, CampaignDetail, PaginatedResponse, MessageResponse
from app.services.deps import (
    require_campaign_create, require_campaign_read, require_campaign_update, require_campaign_delete,
    require_campaign_status, require_campaign_media,
)
from app.services.webhook_service import dispatch_event
from app.services.metrics import (
    campaign_created_total, campaign_status_changes_total, active_campaigns
)

router = APIRouter(prefix="/campaigns", tags=["Campanhas"])

STATUS_TO_EVENT = {
    CampaignStatus.ACTIVE:   "campaign.started",
    CampaignStatus.FINISHED: "campaign.finished",
    CampaignStatus.PAUSED:   "campaign.paused",
}


def _campaign_payload(c: CampaignModel) -> dict:
    return {
        "id":               c.id,
        "name":             c.name,
        "status":           c.status,
        "start_date":       str(c.start_date),
        "end_date":         str(c.end_date),
        "daily_insertions": c.daily_insertions,
        "agency_id":        c.agency_id,
        "client_id":        c.client_id,
    }


@router.post("/", response_model=CampaignResponse, status_code=201,
             dependencies=[Depends(require_campaign_create)])
async def create_campaign(payload: CampaignCreate, db: AsyncSession = Depends(get_db)):
    if not await db.get(ClientModel, payload.client_id):
        raise HTTPException(status_code=404, detail="Cliente não encontrado.")
    if payload.agency_id and not await db.get(AgencyModel, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")
    campaign = CampaignModel(**payload.model_dump())
    db.add(campaign)
    await db.flush()
    await db.refresh(campaign)

    # Métricas
    campaign_created_total.inc()
    if campaign.status == CampaignStatus.ACTIVE:
        active_campaigns.inc()

    return campaign


@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_campaign_read)])
async def list_campaigns(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None), client_id: Optional[int] = Query(None),
    agency_id: Optional[int] = Query(None), status: Optional[CampaignStatus] = Query(None),
    active_on: Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q = select(CampaignModel); cq = select(func.count()).select_from(CampaignModel)
    filters = []
    if search:    filters.append(CampaignModel.name.ilike(f"%{search}%"))
    if client_id: filters.append(CampaignModel.client_id == client_id)
    if agency_id: filters.append(CampaignModel.agency_id == agency_id)
    if status:    filters.append(CampaignModel.status == status)
    if active_on:
        filters.append(CampaignModel.start_date <= active_on)
        filters.append(CampaignModel.end_date >= active_on)
    if filters:
        q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows  = (await db.execute(q.offset((page-1)*per_page).limit(per_page)
                              .order_by(CampaignModel.start_date.desc()))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page,
            "pages": -(-total//per_page),
            "items": [CampaignResponse.model_validate(c) for c in rows]}


@router.get("/{campaign_id}", response_model=CampaignDetail, dependencies=[Depends(require_campaign_read)])
async def get_campaign(campaign_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(CampaignModel).options(
            selectinload(CampaignModel.agency), selectinload(CampaignModel.client),
            selectinload(CampaignModel.media_files), selectinload(CampaignModel.insertions),
        ).where(CampaignModel.id == campaign_id)
    )
    c = result.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    return c


@router.patch("/{campaign_id}", response_model=CampaignResponse,
              dependencies=[Depends(require_campaign_update)])
async def update_campaign(campaign_id: int, payload: CampaignUpdate, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(CampaignModel).where(CampaignModel.id == campaign_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    if payload.client_id and not await db.get(ClientModel, payload.client_id):
        raise HTTPException(status_code=404, detail="Cliente não encontrado.")
    if payload.agency_id and not await db.get(AgencyModel, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")

    old_status = c.status
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(c, k, v)
    if c.end_date < c.start_date:
        raise HTTPException(status_code=400, detail="end_date deve ser >= start_date.")
    if c.end_time <= c.start_time:
        raise HTTPException(status_code=400, detail="end_time deve ser > start_time.")
    await db.flush()
    await db.refresh(c)

    # Métricas de mudança de status
    if payload.status and payload.status != old_status:
        campaign_status_changes_total.labels(
            from_status=old_status.value, to_status=payload.status.value
        ).inc()

        # Atualiza gauge de campanhas ativas
        if old_status == CampaignStatus.ACTIVE and payload.status != CampaignStatus.ACTIVE:
            active_campaigns.dec()
        elif old_status != CampaignStatus.ACTIVE and payload.status == CampaignStatus.ACTIVE:
            active_campaigns.inc()

    # Dispara webhook se status mudou
    if payload.status and payload.status != old_status:
        event = STATUS_TO_EVENT.get(c.status)
        if event:
            await dispatch_event(db, event, _campaign_payload(c), agency_id=c.agency_id)

    return c


@router.patch("/{campaign_id}/status", response_model=CampaignResponse,
              dependencies=[Depends(require_campaign_status)])
async def change_status(campaign_id: int, new_status: CampaignStatus, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(CampaignModel).where(CampaignModel.id == campaign_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    old_status = c.status
    c.status = new_status
    await db.flush()
    await db.refresh(c)

    # Métricas
    campaign_status_changes_total.labels(
        from_status=old_status.value, to_status=new_status.value
    ).inc()

    # Atualiza gauge de campanhas ativas
    if old_status == CampaignStatus.ACTIVE and new_status != CampaignStatus.ACTIVE:
        active_campaigns.dec()
    elif old_status != CampaignStatus.ACTIVE and new_status == CampaignStatus.ACTIVE:
        active_campaigns.inc()

    # Dispara webhook de mudança de status
    event = STATUS_TO_EVENT.get(new_status)
    if event and new_status != old_status:
        await dispatch_event(db, event, _campaign_payload(c), agency_id=c.agency_id)

    return c


@router.delete("/{campaign_id}", response_model=MessageResponse, dependencies=[Depends(require_campaign_delete)])
async def delete_campaign(campaign_id: int, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(CampaignModel).where(CampaignModel.id == campaign_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    await db.delete(c)
    return {"message": f"Campanha '{c.name}' removida."}
