"""
Router de Logs de Exibição de Playlist

Endpoint público (sem auth) — consumido pelo player automaticamente.
Registra cada exibição individual de mídia em uma playlist,
sem necessidade de campaign_id.

POST /playlist-logs/          Registrar exibição de uma mídia (com idempotency key)
POST /playlist-logs/ack       Confirmar recebimento de logs (ACK)
POST /playlist-logs/retry     Reenviar logs pendentes (retry manual)
GET  /playlist-logs/          Listar logs (requer auth)
GET  /playlist-logs/summary   Resumo por playlist/mídia (requer auth)
GET  /playlist-logs/pending   Listar logs não confirmados (requer auth)
DELETE /playlist-logs/{id}    Remover log (requer admin)
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_
from typing import Optional, List
from datetime import date, datetime, timezone
from pydantic import BaseModel, Field

from app.database import get_db
from app.models import PlaylistViewLog
from app.services.deps import (
    require_playlist_log_read, require_playlist_log_ack, require_playlist_log_retry,
    require_playlist_log_delete,
)
from app.services.metrics import (
    playlist_logs_received_total, playlist_plays_total, pending_playlist_logs
)

router = APIRouter(prefix="/playlist-logs", tags=["Logs de Exibição de Playlist"])


# ── Schemas internos ao router ────────────────────────────────

class PlaylistLogCreate(BaseModel):
    playlist_slug:  str            = Field(..., max_length=300)
    playlist_name:  Optional[str]  = Field(None, max_length=300)
    media_id:       Optional[int]  = None
    media_name:     Optional[str]  = Field(None, max_length=500)
    media_type:     Optional[str]  = Field(None, max_length=20)   # image | video | html
    duration_secs:  Optional[float]= None   # tempo real exibido em segundos
    device_id:      Optional[str]  = Field(None, max_length=200)  # identificador do player
    idempotency_key: Optional[str] = Field(None, max_length=200)  # chave única para evitar duplicatas


class PlaylistLogResponse(BaseModel):
    id:             int
    playlist_slug:  str
    playlist_name:  Optional[str]
    media_id:       Optional[int]
    media_name:     Optional[str]
    media_type:     Optional[str]
    duration_secs:  Optional[float]
    device_id:      Optional[str]
    viewed_at:      datetime
    idempotency_key: Optional[str] = None

    class Config:
        from_attributes = True


class PlaylistLogAckRequest(BaseModel):
    log_ids: List[int] = Field(..., min_length=1, max_length=500)


class PlaylistLogRetryRequest(BaseModel):
    playlist_slug: Optional[str] = None
    device_id:     Optional[str] = None
    start_date:    Optional[date] = None
    end_date:      Optional[date] = None
    limit:         int = Field(100, ge=1, le=1000)


# ── POST — Registrar exibição (PÚBLICO — player envia sem auth) ──

@router.post(
    "/",
    status_code=status.HTTP_201_CREATED,
    summary="Registrar exibição de mídia em playlist (público — sem auth necessária)",
)
async def log_view(
    payload: PlaylistLogCreate,
    db: AsyncSession = Depends(get_db),
):
    """
    Chamado automaticamente pelo player a cada mídia exibida.
    Não requer autenticação nem campaign_id.

    Idempotência: se `idempotency_key` for fornecida e já existir um log com essa chave,
    retorna o log existente (200 OK) em vez de criar duplicata.
    """
    # Se tem idempotency_key, verifica se já existe
    if payload.idempotency_key:
        existing = await db.execute(
            select(PlaylistViewLog).where(PlaylistViewLog.idempotency_key == payload.idempotency_key)
        )
        existing_log = existing.scalar_one_or_none()
        if existing_log:
            playlist_logs_received_total.labels(result="duplicate").inc()
            return {
                "id": existing_log.id,
                "message": "Exibição já registrada (idempotente).",
                "duplicate": True,
            }

    log = PlaylistViewLog(
        playlist_slug  = payload.playlist_slug,
        playlist_name  = payload.playlist_name,
        media_id       = payload.media_id,
        media_name     = payload.media_name,
        media_type     = payload.media_type,
        duration_secs  = payload.duration_secs,
        device_id      = payload.device_id,
        viewed_at      = datetime.now(timezone.utc),
        idempotency_key = payload.idempotency_key,
    )
    db.add(log)
    await db.flush()

    # Métricas
    playlist_logs_received_total.labels(result="success").inc()
    playlist_plays_total.labels(playlist_slug=payload.playlist_slug, result="success").inc()
    # Atualiza gauge de logs pendentes
    pending_count = (await db.execute(
        select(func.count()).select_from(PlaylistViewLog).where(PlaylistViewLog.synced == False)  # noqa
    )).scalar() or 0
    pending_playlist_logs.set(pending_count)

    return {"id": log.id, "message": "Exibição registrada.", "duplicate": False}


# ── POST /ack — Confirmar recebimento (player confirma logs sincronizados) ──

@router.post(
    "/ack",
    summary="Confirmar que logs foram recebidos pelo player (ACK)",
)
async def ack_logs(
    payload: PlaylistLogAckRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Player chama este endpoint após sincronizar logs com sucesso.
    Marca os logs como 'synced' = true.
    Retorna contagem de logs confirmados.
    """
    if not payload.log_ids:
        raise HTTPException(status_code=400, detail="Lista de log_ids vazia.")

    result = await db.execute(
        select(PlaylistViewLog).where(
            PlaylistViewLog.id.in_(payload.log_ids),
            PlaylistViewLog.synced == False,  # noqa
        )
    )
    logs = result.scalars().all()

    count = 0
    for log in logs:
        log.synced = True
        count += 1

    if count > 0:
        await db.flush()

    # Atualiza gauge de logs pendentes
    pending_count = (await db.execute(
        select(func.count()).select_from(PlaylistViewLog).where(PlaylistViewLog.synced == False)  # noqa
    )).scalar() or 0
    pending_playlist_logs.set(pending_count)

    return {"acknowledged": count, "message": f"{count} log(s) confirmado(s)."}


# ── POST /retry — Reenviar logs pendentes (manual) ──

@router.post(
    "/retry",
    summary="Reenviar logs que falharam (retry manual do player)",
)
async def retry_logs(
    payload: PlaylistLogRetryRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Retorna logs não confirmados (synced=false) para o player tentar reenviar.
    Filtros opcionais por playlist, device, período.
    """
    filters = [PlaylistViewLog.synced == False]  # noqa

    if payload.playlist_slug:
        filters.append(PlaylistViewLog.playlist_slug == payload.playlist_slug)
    if payload.device_id:
        filters.append(PlaylistViewLog.device_id == payload.device_id)
    if payload.start_date:
        filters.append(func.date(PlaylistViewLog.viewed_at) >= payload.start_date)
    if payload.end_date:
        filters.append(func.date(PlaylistViewLog.viewed_at) <= payload.end_date)

    result = await db.execute(
        select(PlaylistViewLog)
        .where(and_(*filters))
        .order_by(PlaylistViewLog.viewed_at.asc())
        .limit(payload.limit)
    )
    logs = result.scalars().all()

    return {
        "logs": [PlaylistLogResponse.model_validate(log) for log in logs],
        "count": len(logs),
        "message": f"{len(logs)} log(s) pendente(s) para retry." if logs else "Nenhum log pendente.",
    }


# ── GET — Listar logs (requer auth) ──────────────────────────

@router.get(
    "/",
    summary="Listar logs de exibição",
    dependencies=[Depends(require_playlist_log_read)],
)
async def list_logs(
    page:          int            = Query(1,    ge=1),
    per_page:      int            = Query(50,   ge=1, le=100),
    playlist_slug: Optional[str]  = Query(None),
    media_id:      Optional[int]  = Query(None),
    media_name:    Optional[str]  = Query(None),
    start_date:    Optional[date] = Query(None),
    end_date:      Optional[date] = Query(None),
    device_id:     Optional[str]  = Query(None),
    synced_only:   Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q  = select(PlaylistViewLog)
    cq = select(func.count()).select_from(PlaylistViewLog)

    filters = []
    if playlist_slug: filters.append(PlaylistViewLog.playlist_slug == playlist_slug)
    if media_id:      filters.append(PlaylistViewLog.media_id == media_id)
    if media_name:    filters.append(PlaylistViewLog.media_name.ilike(f"%{media_name}%"))
    if device_id:     filters.append(PlaylistViewLog.device_id == device_id)
    if start_date:    filters.append(func.date(PlaylistViewLog.viewed_at) >= start_date)
    if end_date:      filters.append(func.date(PlaylistViewLog.viewed_at) <= end_date)
    if synced_only is not None:
        filters.append(PlaylistViewLog.synced == synced_only)
    if filters:
        q  = q.where(and_(*filters))
        cq = cq.where(and_(*filters))

    total  = (await db.execute(cq)).scalar() or 0
    offset = (page - 1) * per_page
    rows   = (await db.execute(
        q.offset(offset).limit(per_page).order_by(PlaylistViewLog.viewed_at.desc())
    )).scalars().all()

    return {
        "total":    total,
        "page":     page,
        "per_page": per_page,
        "pages":    -(-total // per_page),
        "items":    [PlaylistLogResponse.model_validate(r) for r in rows],
    }


# ── GET /pending — Logs não confirmados (para dashboard/monitor) ──

@router.get(
    "/pending",
    summary="Logs pendentes de sincronização (synced=false)",
    dependencies=[Depends(require_playlist_log_read)],
)
async def pending_logs(
    playlist_slug: Optional[str]  = Query(None),
    device_id:     Optional[str]  = Query(None),
    limit:         int            = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    filters = [PlaylistViewLog.synced == False]  # noqa
    if playlist_slug:
        filters.append(PlaylistViewLog.playlist_slug == playlist_slug)
    if device_id:
        filters.append(PlaylistViewLog.device_id == device_id)

    result = await db.execute(
        select(PlaylistViewLog)
        .where(and_(*filters))
        .order_by(PlaylistViewLog.viewed_at.asc())
        .limit(limit)
    )
    logs = result.scalars().all()

    return {
        "count": len(logs),
        "logs": [PlaylistLogResponse.model_validate(log) for log in logs],
    }


# ── GET /summary — Resumo agregado ───────────────────────────

@router.get(
    "/summary",
    summary="Resumo de exibições por playlist e mídia",
    dependencies=[Depends(require_playlist_log_read)],
)
async def summary(
    playlist_slug: Optional[str]  = Query(None),
    start_date:    Optional[date] = Query(None),
    end_date:      Optional[date] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    filters = []
    if playlist_slug: filters.append(PlaylistViewLog.playlist_slug == playlist_slug)
    if start_date:    filters.append(func.date(PlaylistViewLog.viewed_at) >= start_date)
    if end_date:      filters.append(func.date(PlaylistViewLog.viewed_at) <= end_date)

    # Totais por playlist
    q_pl = select(
        PlaylistViewLog.playlist_slug,
        PlaylistViewLog.playlist_name,
        func.count(PlaylistViewLog.id).label("total_views"),
        func.count(func.distinct(func.date(PlaylistViewLog.viewed_at))).label("active_days"),
        func.sum(PlaylistViewLog.duration_secs).label("total_duration_secs"),
    ).group_by(PlaylistViewLog.playlist_slug, PlaylistViewLog.playlist_name)

    if filters:
        q_pl = q_pl.where(and_(*filters))

    pl_rows = (await db.execute(q_pl)).all()

    # Totais por mídia (top 20)
    q_media = select(
        PlaylistViewLog.media_id,
        PlaylistViewLog.media_name,
        PlaylistViewLog.media_type,
        func.count(PlaylistViewLog.id).label("views"),
    ).group_by(
        PlaylistViewLog.media_id,
        PlaylistViewLog.media_name,
        PlaylistViewLog.media_type,
    ).order_by(func.count(PlaylistViewLog.id).desc()).limit(20)

    if filters:
        q_media = q_media.where(and_(*filters))

    media_rows = (await db.execute(q_media)).all()

    return {
        "period": {
            "start_date": str(start_date) if start_date else None,
            "end_date":   str(end_date)   if end_date   else None,
        },
        "playlists": [
            {
                "slug":                r.playlist_slug,
                "name":                r.playlist_name,
                "total_views":         r.total_views,
                "active_days":         r.active_days,
                "total_duration_secs": round(float(r.total_duration_secs or 0), 1),
            }
            for r in pl_rows
        ],
        "top_media": [
            {
                "media_id":   r.media_id,
                "media_name": r.media_name,
                "media_type": r.media_type,
                "views":      r.views,
            }
            for r in media_rows
        ],
        "totals": {
            "total_views":      sum(r.total_views for r in pl_rows),
            "playlists_active": len(pl_rows),
        },
    }


# ── GET /by-media — Resumo agregado por mídia ───────────────────

@router.get(
    "/by-media",
    summary="Contagem de exibições por mídia (agregado de playlist_view_logs)",
    dependencies=[Depends(require_playlist_log_read)],
)
async def by_media(
    playlist_slug: Optional[str]  = Query(None),
    media_name:    Optional[str]  = Query(None),
    start_date:    Optional[date] = Query(None),
    end_date:      Optional[date] = Query(None),
    device_id:     Optional[str]  = Query(None),
    limit:         int            = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    """
    Retorna a contagem de exibições (views) agrupada por mídia.
    Útil para ver quantas vezes cada mídia foi exibida nas playlists.
    """
    filters = []
    if playlist_slug:
        filters.append(PlaylistViewLog.playlist_slug == playlist_slug)
    if media_name:
        filters.append(PlaylistViewLog.media_name.ilike(f"%{media_name}%"))
    if start_date:
        filters.append(func.date(PlaylistViewLog.viewed_at) >= start_date)
    if end_date:
        filters.append(func.date(PlaylistViewLog.viewed_at) <= end_date)
    if device_id:
        filters.append(PlaylistViewLog.device_id == device_id)
    # Apenas logs com media_id (exibições de mídia, não eventos genéricos de playlist)
    filters.append(PlaylistViewLog.media_id.isnot(None))

    q = select(
        PlaylistViewLog.media_id,
        PlaylistViewLog.media_name,
        PlaylistViewLog.media_type,
        func.count(PlaylistViewLog.id).label("views"),
        func.sum(PlaylistViewLog.duration_secs).label("total_duration_secs"),
        func.count(func.distinct(func.date(PlaylistViewLog.viewed_at))).label("active_days"),
    ).group_by(
        PlaylistViewLog.media_id,
        PlaylistViewLog.media_name,
        PlaylistViewLog.media_type,
    ).order_by(func.count(PlaylistViewLog.id).desc()).limit(limit)

    if filters:
        q = q.where(and_(*filters))

    rows = (await db.execute(q)).all()

    return {
        "period": {
            "start_date": str(start_date) if start_date else None,
            "end_date":   str(end_date)   if end_date   else None,
        },
        "media": [
            {
                "media_id":            r.media_id,
                "media_name":          r.media_name,
                "media_type":          r.media_type,
                "views":               r.views,
                "total_duration_secs": round(float(r.total_duration_secs or 0), 1),
                "active_days":         r.active_days,
            }
            for r in rows
        ],
        "totals": {
            "total_views": sum(r.views for r in rows),
            "media_count": len(rows),
        },
    }


# ── DELETE — Remover log ──────────────────────────────────────

@router.delete(
    "/{log_id}",
    summary="Remover log de exibição",
    dependencies=[Depends(require_playlist_log_delete)],
)
async def delete_log(log_id: int, db: AsyncSession = Depends(get_db)):
    log = await db.get(PlaylistViewLog, log_id)
    if not log:
        raise HTTPException(status_code=404, detail="Log não encontrado.")
    await db.delete(log)
    return {"message": "Log removido."}