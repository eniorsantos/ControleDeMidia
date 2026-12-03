"""
Router de Estatísticas Agregadas por Agência

GET /stats/agency/{id}         Estatísticas completas de uma agência
GET /stats/agencies/overview   Visão geral de todas as agências
GET /stats/dashboard           Métricas globais do sistema
"""
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, case

from app.database import get_db
from app.models import (
    Agency, Client, Campaign, InsertionLog,
    MediaFile, Playlist, CampaignStatus,
    Player as PlayerModel,
)
from app.services.deps import require_settings_read

router = APIRouter(prefix="/stats", tags=["Estatísticas"])


# ── Estatísticas de uma agência ───────────────────────────────

@router.get("/agency/{agency_id}", summary="Estatísticas completas de uma agência",
            dependencies=[Depends(require_settings_read)])
async def agency_stats(
    agency_id:  int,
    start_date: Optional[date] = Query(None, description="Início do período de inserções"),
    end_date:   Optional[date] = Query(None, description="Fim do período de inserções"),
    db: AsyncSession = Depends(get_db),
):
    agency = await db.get(Agency, agency_id)
    if not agency:
        raise HTTPException(status_code=404, detail="Agência não encontrada.")

    # ── Totais de clientes e campanhas ────────────────────────
    clients_total = (await db.execute(
        select(func.count(Client.id)).where(Client.agency_id == agency_id)
    )).scalar() or 0

    campaigns_q = select(
        func.count(Campaign.id).label("total"),
        func.sum(case((Campaign.status == CampaignStatus.ACTIVE,   1), else_=0)).label("active"),
        func.sum(case((Campaign.status == CampaignStatus.FINISHED, 1), else_=0)).label("finished"),
        func.sum(case((Campaign.status == CampaignStatus.PAUSED,   1), else_=0)).label("paused"),
        func.sum(case((Campaign.status == CampaignStatus.DRAFT,    1), else_=0)).label("draft"),
    ).where(Campaign.agency_id == agency_id)
    camp_row = (await db.execute(campaigns_q)).one()

    # ── Inserções no período ──────────────────────────────────
    ins_q = (
        select(
            func.sum(InsertionLog.insertions).label("total_insertions"),
            func.count(InsertionLog.id).label("days_logged"),
            func.avg(InsertionLog.insertions).label("avg_daily"),
            func.max(InsertionLog.insertions).label("max_daily"),
        )
        .join(Campaign, InsertionLog.campaign_id == Campaign.id)
        .where(Campaign.agency_id == agency_id)
    )
    ins_filters = []
    if start_date: ins_filters.append(InsertionLog.log_date >= start_date)
    if end_date:   ins_filters.append(InsertionLog.log_date <= end_date)
    if ins_filters:
        ins_q = ins_q.where(and_(*ins_filters))
    ins_row = (await db.execute(ins_q)).one()

    # ── Mídias ────────────────────────────────────────────────
    media_q = (
        select(
            func.count(MediaFile.id).label("total"),
            func.sum(MediaFile.file_size_bytes).label("total_bytes"),
            func.sum(case((MediaFile.media_type == "image", 1), else_=0)).label("images"),
            func.sum(case((MediaFile.media_type == "video", 1), else_=0)).label("videos"),
        )
        .join(Campaign, MediaFile.campaign_id == Campaign.id)
        .where(Campaign.agency_id == agency_id)
    )
    media_row = (await db.execute(media_q)).one()

    # ── Top 5 campanhas por inserções ─────────────────────────
    top_q = (
        select(
            Campaign.name,
            Campaign.status,
            func.sum(InsertionLog.insertions).label("total_ins"),
            func.count(InsertionLog.id).label("days"),
        )
        .join(InsertionLog, Campaign.id == InsertionLog.campaign_id, isouter=True)
        .where(Campaign.agency_id == agency_id)
        .group_by(Campaign.id, Campaign.name, Campaign.status)
        .order_by(func.sum(InsertionLog.insertions).desc().nulls_last())
        .limit(5)
    )
    top_camps = (await db.execute(top_q)).all()

    # ── Inserções por dia (últimos 30 dias) ───────────────────
    thirty_days_ago = (end_date or date.today()) - timedelta(days=29)
    daily_q = (
        select(
            InsertionLog.log_date,
            func.sum(InsertionLog.insertions).label("total"),
        )
        .join(Campaign, InsertionLog.campaign_id == Campaign.id)
        .where(
            Campaign.agency_id == agency_id,
            InsertionLog.log_date >= thirty_days_ago,
        )
        .group_by(InsertionLog.log_date)
        .order_by(InsertionLog.log_date)
    )
    if end_date:
        daily_q = daily_q.where(InsertionLog.log_date <= end_date)
    daily_rows = (await db.execute(daily_q)).all()

    total_bytes = int(media_row.total_bytes or 0)

    return {
        "agency": {
            "id":       agency.id,
            "name":     agency.name,
            "is_active":agency.is_active,
        },
        "period": {
            "start_date": str(start_date) if start_date else None,
            "end_date":   str(end_date)   if end_date   else None,
        },
        "clients": {
            "total": clients_total,
        },
        "campaigns": {
            "total":    int(camp_row.total    or 0),
            "active":   int(camp_row.active   or 0),
            "finished": int(camp_row.finished or 0),
            "paused":   int(camp_row.paused   or 0),
            "draft":    int(camp_row.draft    or 0),
        },
        "insertions": {
            "total":       int(ins_row.total_insertions or 0),
            "days_logged": int(ins_row.days_logged      or 0),
            "avg_daily":   round(float(ins_row.avg_daily or 0), 2),
            "max_daily":   int(ins_row.max_daily        or 0),
        },
        "media": {
            "total":       int(media_row.total  or 0),
            "images":      int(media_row.images or 0),
            "videos":      int(media_row.videos or 0),
            "total_mb":    round(total_bytes / 1048576, 2),
        },
        "top_campaigns": [
            {
                "name":      r.name,
                "status":    r.status,
                "total_ins": int(r.total_ins or 0),
                "days":      int(r.days      or 0),
            }
            for r in top_camps
        ],
        "daily_insertions": [
            {"date": str(r.log_date), "total": int(r.total or 0)}
            for r in daily_rows
        ],
    }


# ── Visão geral de todas as agências ─────────────────────────

@router.get("/agencies/overview", summary="Visão geral de todas as agências",
            dependencies=[Depends(require_settings_read)])
async def agencies_overview(
    start_date: Optional[date] = Query(None),
    end_date:   Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    # Agências ativas
    agencies_q = select(Agency).where(Agency.is_active == True).order_by(Agency.name)  # noqa
    agencies   = (await db.execute(agencies_q)).scalars().all()

    results = []
    for ag in agencies:
        # Inserções da agência no período
        ins_q = (
            select(func.sum(InsertionLog.insertions).label("total"))
            .join(Campaign, InsertionLog.campaign_id == Campaign.id)
            .where(Campaign.agency_id == ag.id)
        )
        if start_date: ins_q = ins_q.where(InsertionLog.log_date >= start_date)
        if end_date:   ins_q = ins_q.where(InsertionLog.log_date <= end_date)
        ins_total = (await db.execute(ins_q)).scalar() or 0

        # Campanhas ativas
        active_camps = (await db.execute(
            select(func.count(Campaign.id))
            .where(Campaign.agency_id == ag.id, Campaign.status == CampaignStatus.ACTIVE)
        )).scalar() or 0

        # Clientes
        clients_count = (await db.execute(
            select(func.count(Client.id)).where(Client.agency_id == ag.id)
        )).scalar() or 0

        results.append({
            "agency_id":        ag.id,
            "agency_name":      ag.name,
            "clients":          int(clients_count),
            "active_campaigns": int(active_camps),
            "total_insertions": int(ins_total),
        })

    return {
        "period":   {"start_date": str(start_date) if start_date else None,
                     "end_date":   str(end_date)   if end_date   else None},
        "agencies": results,
        "totals":   {
            "agencies":          len(results),
            "total_insertions":  sum(r["total_insertions"]  for r in results),
            "active_campaigns":  sum(r["active_campaigns"]  for r in results),
        },
    }


# ── Dashboard global ──────────────────────────────────────────

@router.get("/dashboard", summary="Métricas globais do sistema",
            dependencies=[Depends(require_settings_read)])
async def dashboard_stats(db: AsyncSession = Depends(get_db)):
    today = date.today()
    month_start = today.replace(day=1)

    agencies_total   = (await db.execute(select(func.count(Agency.id)))).scalar()   or 0
    clients_total    = (await db.execute(select(func.count(Client.id)))).scalar()   or 0
    campaigns_total  = (await db.execute(select(func.count(Campaign.id)))).scalar() or 0
    playlists_total  = (await db.execute(select(func.count(Playlist.id)))).scalar() or 0
    media_total      = (await db.execute(select(func.count(MediaFile.id)))).scalar()or 0

    active_camps = (await db.execute(
        select(func.count(Campaign.id)).where(Campaign.status == CampaignStatus.ACTIVE)
    )).scalar() or 0

    ins_today = (await db.execute(
        select(func.sum(InsertionLog.insertions))
        .where(InsertionLog.log_date == today)
    )).scalar() or 0

    ins_month = (await db.execute(
        select(func.sum(InsertionLog.insertions))
        .where(InsertionLog.log_date >= month_start)
    )).scalar() or 0

    ins_total = (await db.execute(
        select(func.sum(InsertionLog.insertions))
    )).scalar() or 0

    total_bytes = (await db.execute(
        select(func.sum(MediaFile.file_size_bytes))
    )).scalar() or 0

    # Inserções dos últimos 14 dias
    fourteen_ago = today - timedelta(days=13)
    daily_rows = (await db.execute(
        select(InsertionLog.log_date, func.sum(InsertionLog.insertions).label("total"))
        .where(InsertionLog.log_date >= fourteen_ago)
        .group_by(InsertionLog.log_date)
        .order_by(InsertionLog.log_date)
    )).all()

    # Players stats
    players_total = (await db.execute(select(func.count(PlayerModel.id)))).scalar() or 0
    players_active = (await db.execute(select(func.count(PlayerModel.id)).where(PlayerModel.is_active == True))).scalar() or 0  # noqa
    players_online = (await db.execute(
        select(func.count(PlayerModel.id)).where(
            PlayerModel.is_active == True,  # noqa
            PlayerModel.last_seen_at >= func.now() - timedelta(minutes=5)
        )
    )).scalar() or 0

    # Media storage breakdown
    media_by_type = (await db.execute(
        select(
            MediaFile.media_type,
            func.count(MediaFile.id).label("count"),
            func.sum(MediaFile.file_size_bytes).label("total_bytes"),
        ).group_by(MediaFile.media_type)
    )).all()

    return {
        "summary": {
            "agencies":          int(agencies_total),
            "clients":           int(clients_total),
            "campaigns_total":   int(campaigns_total),
            "campaigns_active":  int(active_camps),
            "playlists":         int(playlists_total),
            "media_files":       int(media_total),
            "storage_mb":        round(int(total_bytes) / 1048576, 2),
        },
        "insertions": {
            "today":  int(ins_today),
            "month":  int(ins_month),
            "all_time": int(ins_total),
        },
        "players": {
            "total":       int(players_total),
            "active":      int(players_active),
            "online":      int(players_online),
            "offline":     int(players_active - players_online),
        },
        "media_storage": {
            "total_mb":      round(int(total_bytes) / 1048576, 2),
            "by_type": [
                {
                    "type":     r.media_type,
                    "count":    int(r.count or 0),
                    "size_mb":  round(int(r.total_bytes or 0) / 1048576, 2),
                }
                for r in media_by_type
            ],
        },
        "daily_insertions": [
            {"date": str(r.log_date), "total": int(r.total or 0)}
            for r in daily_rows
        ],
    }
