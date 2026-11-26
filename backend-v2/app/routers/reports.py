"""
Router de Relatórios

GET /reports/insertions/campaign/{id}?format=pdf|xlsx&start_date=&end_date=
GET /reports/insertions/agency/{id}?format=pdf|xlsx&start_date=&end_date=
GET /reports/insertions/all?format=pdf|xlsx&start_date=&end_date=
"""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_

from app.database import get_db
from app.models import (
    InsertionLog, Campaign, Client, Agency,
)
from app.services.deps import require_insertion_read
from app.services.report_service import generate_excel, generate_pdf

router = APIRouter(prefix="/reports", tags=["Relatórios"])

INSERTION_COLS = [
    ("Data",         "log_date"),
    ("Campanha",     "campaign_name"),
    ("Cliente",      "client_name"),
    ("Agência",      "agency_name"),
    ("Inserções",    "insertions"),
    ("Meta/Dia",     "daily_target"),
    ("% Meta",       "goal_pct"),
    ("Notas",        "notes"),
]


def _fmt_date(d) -> str:
    if not d:
        return "—"
    return d.strftime("%d/%m/%Y") if hasattr(d, "strftime") else str(d)


def _build_rows(records) -> list:
    rows = []
    for r in records:
        target  = r.daily_target or 0
        ins     = r.insertions or 0
        pct     = f"{round(ins/target*100)}%" if target > 0 else "—"
        rows.append({
            "log_date":      _fmt_date(r.log_date),
            "campaign_name": r.campaign_name or "—",
            "client_name":   r.client_name   or "—",
            "agency_name":   r.agency_name   or "—",
            "insertions":    ins,
            "daily_target":  target,
            "goal_pct":      pct,
            "notes":         r.notes or "—",
        })
    return rows


def _stream(buf, filename: str, fmt: str) -> StreamingResponse:
    if fmt == "xlsx":
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        media_type = "application/pdf"
    return StreamingResponse(
        buf,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _query_insertions(
    db: AsyncSession,
    start_date: Optional[date],
    end_date:   Optional[date],
    campaign_id: Optional[int] = None,
    agency_id:   Optional[int] = None,
):
    """Query base que une InsertionLog + Campaign + Client + Agency."""
    q = (
        select(
            InsertionLog.log_date,
            InsertionLog.insertions,
            InsertionLog.notes,
            Campaign.name.label("campaign_name"),
            Campaign.daily_insertions.label("daily_target"),
            Client.name.label("client_name"),
            Agency.name.label("agency_name"),
        )
        .join(Campaign, InsertionLog.campaign_id == Campaign.id)
        .join(Client,   Campaign.client_id == Client.id)
        .outerjoin(Agency, Campaign.agency_id == Agency.id)
    )

    filters = []
    if start_date:
        filters.append(InsertionLog.log_date >= start_date)
    if end_date:
        filters.append(InsertionLog.log_date <= end_date)
    if campaign_id:
        filters.append(InsertionLog.campaign_id == campaign_id)
    if agency_id:
        filters.append(Campaign.agency_id == agency_id)

    if filters:
        q = q.where(and_(*filters))

    q = q.order_by(InsertionLog.log_date.desc(), Campaign.name)
    result = await db.execute(q)
    return result.all()


def _build_summary(rows: list) -> dict:
    total = sum(r.get("insertions", 0) for r in rows)
    days  = len({r.get("log_date") for r in rows})
    avg   = round(total / days, 1) if days else 0
    return {
        "Total de Inserções": total,
        "Dias Registrados":   days,
        "Média / Dia":        avg,
        "Registros":          len(rows),
    }


# ── Por campanha ──────────────────────────────────────────────

@router.get(
    "/insertions/campaign/{campaign_id}",
    summary="Relatório de inserções por campanha (PDF ou Excel)",
    dependencies=[Depends(require_insertion_read)],
)
async def report_campaign(
    campaign_id: int,
    format:      str           = Query("xlsx", pattern="^(xlsx|pdf)$"),
    start_date:  Optional[date]= Query(None),
    end_date:    Optional[date]= Query(None),
    db: AsyncSession = Depends(get_db),
):
    campaign = await db.get(Campaign, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")

    records = await _query_insertions(db, start_date, end_date, campaign_id=campaign_id)
    rows    = _build_rows(records)
    title   = f"Inserções — {campaign.name}"
    sub     = f"Período: {_fmt_date(start_date)} a {_fmt_date(end_date)}"
    fname   = f"relatorio_campanha_{campaign_id}"

    if format == "xlsx":
        buf = generate_excel(title, rows, INSERTION_COLS)
        return _stream(buf, f"{fname}.xlsx", "xlsx")
    else:
        buf = generate_pdf(title, sub, rows, INSERTION_COLS, _build_summary(rows))
        return _stream(buf, f"{fname}.pdf", "pdf")


# ── Por agência ───────────────────────────────────────────────

@router.get(
    "/insertions/agency/{agency_id}",
    summary="Relatório de inserções por agência (PDF ou Excel)",
    dependencies=[Depends(require_insertion_read)],
)
async def report_agency(
    agency_id:  int,
    format:     str            = Query("xlsx", pattern="^(xlsx|pdf)$"),
    start_date: Optional[date] = Query(None),
    end_date:   Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    agency = await db.get(Agency, agency_id)
    if not agency:
        raise HTTPException(status_code=404, detail="Agência não encontrada.")

    records = await _query_insertions(db, start_date, end_date, agency_id=agency_id)
    rows    = _build_rows(records)
    title   = f"Inserções — {agency.name}"
    sub     = f"Período: {_fmt_date(start_date)} a {_fmt_date(end_date)}"
    fname   = f"relatorio_agencia_{agency_id}"

    if format == "xlsx":
        buf = generate_excel(title, rows, INSERTION_COLS)
        return _stream(buf, f"{fname}.xlsx", "xlsx")
    else:
        buf = generate_pdf(title, sub, rows, INSERTION_COLS, _build_summary(rows))
        return _stream(buf, f"{fname}.pdf", "pdf")


# ── Todos (global) ────────────────────────────────────────────

@router.get(
    "/insertions/all",
    summary="Relatório global de inserções (PDF ou Excel)",
    dependencies=[Depends(require_insertion_read)],
)
async def report_all(
    format:     str            = Query("xlsx", pattern="^(xlsx|pdf)$"),
    start_date: Optional[date] = Query(None),
    end_date:   Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    records = await _query_insertions(db, start_date, end_date)
    rows    = _build_rows(records)
    title   = "Relatório Global de Inserções"
    sub     = f"Período: {_fmt_date(start_date)} a {_fmt_date(end_date)}"

    if format == "xlsx":
        buf = generate_excel(title, rows, INSERTION_COLS)
        return _stream(buf, "relatorio_global.xlsx", "xlsx")
    else:
        buf = generate_pdf(title, sub, rows, INSERTION_COLS, _build_summary(rows))
        return _stream(buf, "relatorio_global.pdf", "pdf")
