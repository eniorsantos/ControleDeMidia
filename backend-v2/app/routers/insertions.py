from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from typing import Optional
from datetime import date
from app.database import get_db
from app.models import InsertionLog as InsertionLogModel, Campaign as CampaignModel
from app.schemas import InsertionLogCreate, InsertionLogUpdate, InsertionLogResponse, PaginatedResponse, MessageResponse
from app.services.deps import (
    require_insertion_create, require_insertion_read, require_insertion_update, require_insertion_delete,
    require_insertion_sync,
)
from app.services.metrics import insertions_recorded_total

router = APIRouter(prefix="/insertions", tags=["Acumulador de Inserções"])

@router.post("/", response_model=InsertionLogResponse, status_code=201,
             dependencies=[Depends(require_insertion_create)])
async def create_or_accumulate(payload: InsertionLogCreate, db: AsyncSession = Depends(get_db)):
    if not await db.get(CampaignModel, payload.campaign_id):
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    existing = (await db.execute(
        select(InsertionLogModel).where(and_(
            InsertionLogModel.campaign_id == payload.campaign_id,
            InsertionLogModel.log_date == payload.log_date))
    )).scalar_one_or_none()
    if existing:
        existing.insertions += payload.insertions
        if payload.notes: existing.notes = payload.notes
        await db.flush(); await db.refresh(existing)
        await _fire_insertion_webhook(db, payload.campaign_id, existing.insertions, existing.log_date)
    else:
        log = InsertionLogModel(**payload.model_dump())
        db.add(log); await db.flush(); await db.refresh(log)
        await _fire_insertion_webhook(db, payload.campaign_id, log.insertions, log.log_date)
        existing = log

    # Métrica: inserções registradas
    insertions_recorded_total.labels(campaign_id=str(payload.campaign_id)).inc(payload.insertions)

    return existing

@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_insertion_read)])
async def list_insertions(
    page: int = Query(1, ge=1), per_page: int = Query(30, ge=1, le=100),
    campaign_id: Optional[int] = Query(None),
    start_date: Optional[date] = Query(None), end_date: Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q = select(InsertionLogModel); cq = select(func.count()).select_from(InsertionLogModel)
    filters = []
    if campaign_id: filters.append(InsertionLogModel.campaign_id == campaign_id)
    if start_date: filters.append(InsertionLogModel.log_date >= start_date)
    if end_date: filters.append(InsertionLogModel.log_date <= end_date)
    if filters: q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(InsertionLogModel.log_date.desc()))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [InsertionLogResponse.model_validate(l) for l in rows]}

@router.get("/summary/{campaign_id}", dependencies=[Depends(require_insertion_read)])
async def insertion_summary(
    campaign_id: int, start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None), db: AsyncSession = Depends(get_db),
):
    if not await db.get(CampaignModel, campaign_id):
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    filters = [InsertionLogModel.campaign_id == campaign_id]
    if start_date: filters.append(InsertionLogModel.log_date >= start_date)
    if end_date: filters.append(InsertionLogModel.log_date <= end_date)
    row = (await db.execute(select(
        func.count(InsertionLogModel.id).label("days_logged"),
        func.sum(InsertionLogModel.insertions).label("total_insertions"),
        func.avg(InsertionLogModel.insertions).label("avg_daily"),
        func.max(InsertionLogModel.insertions).label("max_daily"),
        func.min(InsertionLogModel.insertions).label("min_daily"),
    ).where(and_(*filters)))).one()
    return {"campaign_id": campaign_id, "days_logged": row.days_logged or 0,
            "total_insertions": int(row.total_insertions or 0),
            "avg_daily_insertions": round(float(row.avg_daily or 0), 2),
            "max_daily_insertions": row.max_daily or 0,
            "min_daily_insertions": row.min_daily or 0}

@router.get("/{log_id}", response_model=InsertionLogResponse, dependencies=[Depends(require_insertion_read)])
async def get_insertion(log_id: int, db: AsyncSession = Depends(get_db)):
    log = await db.get(InsertionLogModel, log_id)
    if not log: raise HTTPException(status_code=404, detail="Log não encontrado.")
    return log

@router.patch("/{log_id}", response_model=InsertionLogResponse, dependencies=[Depends(require_insertion_update)])
async def update_insertion(log_id: int, payload: InsertionLogUpdate, db: AsyncSession = Depends(get_db)):
    log = await db.get(InsertionLogModel, log_id)
    if not log: raise HTTPException(status_code=404, detail="Log não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items(): setattr(log, k, v)
    await db.flush(); await db.refresh(log)
    return log

@router.delete("/{log_id}", response_model=MessageResponse, dependencies=[Depends(require_insertion_delete)])
async def delete_insertion(log_id: int, db: AsyncSession = Depends(get_db)):
    log = await db.get(InsertionLogModel, log_id)
    if not log: raise HTTPException(status_code=404, detail="Log não encontrado.")
    await db.delete(log)
    return {"message": "Log removido."}

# Webhook dispatch on insertion sync — importado no final para evitar circular
async def _fire_insertion_webhook(db, campaign_id: int, insertions: int, log_date):
    from app.services.webhook_service import dispatch_event
    from sqlalchemy import select as _select
    from app.models import Campaign as _Campaign
    c = (await db.execute(_select(_Campaign).where(_Campaign.id == campaign_id))).scalar_one_or_none()
    if c:
        await dispatch_event(db, "insertion.synced", {
            "campaign_id":   campaign_id,
            "campaign_name": c.name,
            "log_date":      str(log_date),
            "insertions":    insertions,
        }, agency_id=c.agency_id)
