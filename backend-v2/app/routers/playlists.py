"""Playlists router with auth protection."""
from fastapi import APIRouter, Depends, HTTPException, status, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, delete as sa_delete
from sqlalchemy.orm import selectinload
from typing import Optional
import re
import time

from app.database import get_db
from app.models import (
    Playlist as PlaylistModel, PlaylistItem as PlaylistItemModel,
    MediaFile as MediaFileModel, Campaign as CampaignModel, PlaylistStatus,
)
from app.schemas import (
    PlaylistCreate, PlaylistUpdate, PlaylistResponse, PlaylistDetail,
    PlaylistItemCreate, PlaylistItemUpdate, PlaylistItemResponse,
    PlaylistReorderRequest, PlaylistBulkAddRequest,
    PaginatedResponse, MessageResponse,
)
from app.config import settings
from app.services.deps import (
    require_playlist_create, require_playlist_read, require_playlist_update, require_playlist_delete,
    require_playlist_items, require_playlist_signed,
)
from app.services.playlist_signed_url import verify_playlist_signature, sign_playlist_url
from app.services.rate_limit import play_limiter
from app.services.metrics import playlist_plays_total

router = APIRouter(prefix="/playlists", tags=["Playlists"])


# ── Helpers ───────────────────────────────────────────────────

def _slug(raw: str) -> str:
    s = raw.strip().lower()
    s = re.sub(r"[^a-z0-9\-_]", "-", s)
    s = re.sub(r"-{2,}", "-", s)
    return s.strip("-")


async def _by_id(db, pid, with_items=False):
    q = select(PlaylistModel)
    if with_items:
        q = q.options(selectinload(PlaylistModel.items).selectinload(PlaylistItemModel.media_file))
    r = await db.execute(q.where(PlaylistModel.id == pid))
    pl = r.scalar_one_or_none()
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist nao encontrada.")
    return pl


async def _by_slug(db, slug, with_items=False):
    q = select(PlaylistModel)
    if with_items:
        q = q.options(selectinload(PlaylistModel.items).selectinload(PlaylistItemModel.media_file))
    r = await db.execute(q.where(PlaylistModel.slug == slug))
    pl = r.scalar_one_or_none()
    if not pl:
        raise HTTPException(status_code=404, detail=f"Playlist '{slug}' nao encontrada.")
    return pl


def _require_valid_signature(request: Request, slug: str) -> None:
    """Valida assinatura HMAC na query string para endpoint /play."""
    exp, sig = request.query_params.get("exp"), request.query_params.get("sig")
    if not exp or not sig:
        raise HTTPException(
            status_code=403,
            detail="URL assinada requerida. Use o endpoint /playlists/{slug}/signed-url para gerar."
        )
    valid, msg = verify_playlist_signature(slug, exp, sig)
    if not valid:
        raise HTTPException(status_code=403, detail=msg)


async def _fix_pos(db, pid):
    r = await db.execute(
        select(PlaylistItemModel).where(PlaylistItemModel.playlist_id == pid)
        .order_by(PlaylistItemModel.position)
    )
    for i, item in enumerate(r.scalars().all()):
        item.position = i
    await db.flush()


def _pl_dict(pl):
    return {
        "id": pl.id, "name": pl.name, "slug": pl.slug,
        "description": pl.description, "status": pl.status,
        "loop": pl.loop, "shuffle": pl.shuffle, "cover_url": pl.cover_url,
        "campaign_id": pl.campaign_id,
        "item_count": len(pl.items) if pl.items is not None else 0,
        "created_at": pl.created_at, "updated_at": pl.updated_at,
    }


# ── 1. POST /  Criar ──────────────────────────────────────────

@router.post("/", response_model=PlaylistDetail, status_code=201,
             dependencies=[Depends(require_playlist_create)])
async def create_playlist(payload: PlaylistCreate, db: AsyncSession = Depends(get_db)):
    slug = _slug(payload.slug)
    if (await db.execute(select(PlaylistModel).where(PlaylistModel.slug == slug))).scalar_one_or_none():
        raise HTTPException(status_code=400, detail=f"Slug '{slug}' já existe.")
    if payload.campaign_id and not await db.get(CampaignModel, payload.campaign_id):
        raise HTTPException(status_code=404, detail="Campanha nao encontrada.")
    pl = PlaylistModel(name=payload.name, slug=slug, description=payload.description,
                       status=payload.status, loop=payload.loop, shuffle=payload.shuffle,
                       cover_url=payload.cover_url, campaign_id=payload.campaign_id)
    db.add(pl); await db.flush()
    for pos, item in enumerate(payload.items):
        if not await db.get(MediaFileModel, item.media_file_id):
            raise HTTPException(status_code=404, detail=f"Mídia #{item.media_file_id} nao encontrada.")
        db.add(PlaylistItemModel(playlist_id=pl.id, media_file_id=item.media_file_id,
                                 position=pos, display_seconds=item.display_seconds, note=item.note))
    await db.flush()
    return await _by_id(db, pl.id, with_items=True)


# ── 2. GET /  Listar ──────────────────────────────────────────

@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_playlist_read)])
async def list_playlists(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None), status: Optional[str] = Query(None),
    campaign_id: Optional[int] = Query(None), db: AsyncSession = Depends(get_db),
):
    q = select(PlaylistModel).options(selectinload(PlaylistModel.items))
    cq = select(func.count()).select_from(PlaylistModel)
    filters = []
    if search:
        filters.append(PlaylistModel.name.ilike(f"%{search}%") | PlaylistModel.slug.ilike(f"%{search}%"))
    if status:
        filters.append(PlaylistModel.status == status)
    if campaign_id:
        filters.append(PlaylistModel.campaign_id == campaign_id)
    if filters:
        q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(PlaylistModel.name))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [PlaylistResponse.model_validate(_pl_dict(pl)) for pl in rows]}


# ── 3. GET /by-slug/{slug}  — ANTES de /{id} ─────────────────

@router.get("/by-slug/{slug}", response_model=PlaylistDetail)
async def get_by_slug(slug: str, db: AsyncSession = Depends(get_db)):
    """Público — player e outros clientes podem consumir sem auth."""
    return await _by_slug(db, slug, with_items=True)


# ── 4. GET /{slug}/play  ★ Endpoint dinâmico — PÚBLICO (com signed URL) ───────

@router.get("/{slug}/play", response_model=None)
@play_limiter.limit("60/minute")
async def play_playlist(
    request: Request,
    slug: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Endpoint público consumido pelo player.
    Requer URL assinada (parâmetros exp e sig na query string).
    Rate limited: 60 req/min por device (header X-Device-ID ou query device_id).
    Retorna 403 se a playlist não estiver ativa ou assinatura inválida/expirada.
    Mídias inativas são omitidas automaticamente.
    """
    # Valida assinatura HMAC
    try:
        _require_valid_signature(request, slug)
    except HTTPException as e:
        playlist_plays_total.labels(playlist_slug=slug, result="signature_invalid").inc()
        raise

    pl = await _by_slug(db, slug, with_items=True)
    if pl.status != PlaylistStatus.ACTIVE:
        playlist_plays_total.labels(playlist_slug=slug, result="inactive").inc()
        raise HTTPException(status_code=403,
                            detail=f"Playlist '{slug}' está {pl.status.value} e não pode ser reproduzida.")
    items_sorted = sorted(pl.items, key=lambda i: i.position)
    media_list = []
    for item in items_sorted:
        mf = item.media_file
        if not mf or not mf.is_active:
            continue
        media_list.append({
            "item_id": item.id, "position": item.position,
            "display_seconds": item.display_seconds, "note": item.note,
            "media": {
                "id": mf.id, "original_name": mf.original_name, "stored_name": mf.stored_name,
                "media_type": mf.media_type, "mime_type": mf.mime_type,
                "file_size_bytes": mf.file_size_bytes, "width": mf.width, "height": mf.height,
                "resolution": mf.resolution, "resolution_custom": mf.resolution_custom,
                "duration_seconds": float(mf.duration_seconds) if mf.duration_seconds else None,
                "fps": float(mf.fps) if mf.fps else None,
                "download_url": f"/api/v1/media/{mf.id}/download",
            },
        })

    # Métrica de sucesso
    playlist_plays_total.labels(playlist_slug=slug, result="success").inc()

    return {
        "playlist": {
            "id": pl.id, "name": pl.name, "slug": pl.slug,
            "description": pl.description, "loop": pl.loop, "shuffle": pl.shuffle,
            "cover_url": pl.cover_url, "campaign_id": pl.campaign_id,
            "item_count": len(media_list),
        },
        "items": media_list,
    }


# ── 4b. POST /{slug}/signed-url  ★ Gera URL assinada para player ───────

@router.post("/{slug}/signed-url", dependencies=[Depends(require_playlist_signed)])
async def generate_signed_url(
    slug: str,
    ttl_seconds: int = Query(settings.PLAY_URL_TTL_SECONDS, ge=60, le=604800),  # 1min a 7 dias
    db: AsyncSession = Depends(get_db),
):
    """
    Gera URL assinada para o endpoint /play.
    Requer papel operator ou superior.
    O player deve usar esta URL completa (com exp e sig) para acessar /play.
    """
    pl = await _by_slug(db, slug)
    if pl.status != PlaylistStatus.ACTIVE:
        raise HTTPException(status_code=400, detail="Playlist não está ativa.")

    signed_url = sign_playlist_url(slug, ttl_seconds)
    exp_ts = int(time.time()) + ttl_seconds

    return {
        "signed_url": signed_url,
        "expires_at": exp_ts,
        "expires_in_seconds": ttl_seconds,
        "playlist_slug": slug,
        "playlist_name": pl.name,
    }


# ── 5. GET /{id}  Detalhar ────────────────────────────────────

@router.get("/{playlist_id}", response_model=PlaylistDetail, dependencies=[Depends(require_playlist_read)])
async def get_playlist(playlist_id: int, db: AsyncSession = Depends(get_db)):
    return await _by_id(db, playlist_id, with_items=True)


# ── 6. PATCH /{id}  Atualizar ─────────────────────────────────

@router.patch("/{playlist_id}", response_model=PlaylistResponse,
              dependencies=[Depends(require_playlist_update)])
async def update_playlist(playlist_id: int, payload: PlaylistUpdate, db: AsyncSession = Depends(get_db)):
    pl = await _by_id(db, playlist_id, with_items=True)
    data = payload.model_dump(exclude_unset=True)
    if "slug" in data:
        new_slug = _slug(data["slug"])
        if (await db.execute(select(PlaylistModel).where(
                PlaylistModel.slug == new_slug, PlaylistModel.id != playlist_id))).scalar_one_or_none():
            raise HTTPException(status_code=400, detail=f"Slug '{new_slug}' já está em uso.")
        data["slug"] = new_slug
    if data.get("campaign_id") and not await db.get(CampaignModel, data["campaign_id"]):
        raise HTTPException(status_code=404, detail="Campanha nao encontrada.")
    for k, v in data.items():
        setattr(pl, k, v)
    await db.flush(); await db.refresh(pl)
    return PlaylistResponse.model_validate(_pl_dict(pl))


# ── 7. DELETE /{id}  Remover ──────────────────────────────────

@router.delete("/{playlist_id}", response_model=MessageResponse, dependencies=[Depends(require_playlist_delete)])
async def delete_playlist(playlist_id: int, db: AsyncSession = Depends(get_db)):
    pl = await _by_id(db, playlist_id)
    name = pl.name; await db.delete(pl)
    return {"message": f"Playlist '{name}' removida."}


# ── 8. POST /{id}/clone  ──────────────────────────────────────

@router.post("/{playlist_id}/clone", response_model=PlaylistDetail, status_code=201,
             dependencies=[Depends(require_playlist_create)])
async def clone_playlist(
    playlist_id: int, new_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    original = await _by_id(db, playlist_id, with_items=True)
    copy_name = new_name or f"Cópia de {original.name}"
    base_slug = _slug(copy_name)
    slug, n = base_slug, 1
    while (await db.execute(select(PlaylistModel).where(PlaylistModel.slug == slug))).scalar_one_or_none():
        slug = f"{base_slug}-{n}"; n += 1
    clone = PlaylistModel(name=copy_name, slug=slug, description=original.description,
                          status=PlaylistStatus.INACTIVE, loop=original.loop, shuffle=original.shuffle,
                          cover_url=original.cover_url, campaign_id=original.campaign_id)
    db.add(clone); await db.flush()
    for item in sorted(original.items, key=lambda i: i.position):
        db.add(PlaylistItemModel(playlist_id=clone.id, media_file_id=item.media_file_id,
                                 position=item.position, display_seconds=item.display_seconds, note=item.note))
    await db.flush()
    return await _by_id(db, clone.id, with_items=True)


# ── 9. POST /{id}/items  Adicionar item ───────────────────────

@router.post("/{playlist_id}/items", response_model=PlaylistItemResponse, status_code=201,
             dependencies=[Depends(require_playlist_items)])
async def add_item(playlist_id: int, payload: PlaylistItemCreate, db: AsyncSession = Depends(get_db)):
    await _by_id(db, playlist_id)
    if not await db.get(MediaFileModel, payload.media_file_id):
        raise HTTPException(status_code=404, detail="Mídia nao encontrada.")
    max_pos = (await db.execute(select(func.max(PlaylistItemModel.position))
                                .where(PlaylistItemModel.playlist_id == playlist_id))).scalar()
    position = payload.position if payload.position is not None else (max_pos or -1) + 1
    shift = (await db.execute(select(PlaylistItemModel).where(
        PlaylistItemModel.playlist_id == playlist_id, PlaylistItemModel.position >= position)
        .order_by(PlaylistItemModel.position.desc()))).scalars().all()
    for it in shift:
        it.position += 1
    await db.flush()
    item = PlaylistItemModel(playlist_id=playlist_id, media_file_id=payload.media_file_id,
                             position=position, display_seconds=payload.display_seconds, note=payload.note)
    db.add(item); await db.flush()
    r = await db.execute(select(PlaylistItemModel).options(selectinload(PlaylistItemModel.media_file))
                         .where(PlaylistItemModel.id == item.id))
    return r.scalar_one()


# ── 10. POST /{id}/items/bulk  — ANTES de /{id}/items/{iid} ──

@router.post("/{playlist_id}/items/bulk", response_model=PlaylistDetail, status_code=201,
             dependencies=[Depends(require_playlist_items)])
async def bulk_add(playlist_id: int, payload: PlaylistBulkAddRequest, db: AsyncSession = Depends(get_db)):
    await _by_id(db, playlist_id)
    next_pos = ((await db.execute(select(func.max(PlaylistItemModel.position))
                                  .where(PlaylistItemModel.playlist_id == playlist_id))).scalar() or -1) + 1
    for mid in payload.media_file_ids:
        if not await db.get(MediaFileModel, mid):
            continue
        db.add(PlaylistItemModel(playlist_id=playlist_id, media_file_id=mid,
                                 position=next_pos, display_seconds=payload.display_seconds))
        next_pos += 1
    await db.flush()
    return await _by_id(db, playlist_id, with_items=True)


# ── 11. PUT /{id}/items/reorder  — ANTES de /{id}/items/{iid}

@router.put("/{playlist_id}/items/reorder", response_model=PlaylistDetail,
            dependencies=[Depends(require_playlist_items)])
async def reorder_items(playlist_id: int, payload: PlaylistReorderRequest, db: AsyncSession = Depends(get_db)):
    await _by_id(db, playlist_id)
    for new_pos, iid in enumerate(payload.item_ids):
        r = await db.execute(select(PlaylistItemModel).where(
            PlaylistItemModel.id == iid, PlaylistItemModel.playlist_id == playlist_id))
        item = r.scalar_one_or_none()
        if not item:
            raise HTTPException(status_code=404, detail=f"Item #{iid} nao pertence a esta playlist.")
        item.position = new_pos
    await db.flush()
    return await _by_id(db, playlist_id, with_items=True)


# ── 12. DELETE /{id}/items  Limpar — ANTES de /{id}/items/{iid}

@router.delete("/{playlist_id}/items", response_model=MessageResponse,
               dependencies=[Depends(require_playlist_delete)])
async def clear_items(playlist_id: int, db: AsyncSession = Depends(get_db)):
    await _by_id(db, playlist_id)
    await db.execute(sa_delete(PlaylistItemModel).where(PlaylistItemModel.playlist_id == playlist_id))
    return {"message": "Todos os itens foram removidos."}


# ── 13. PATCH /{id}/items/{iid}  Atualizar item ───────────────

@router.patch("/{playlist_id}/items/{item_id}", response_model=PlaylistItemResponse,
              dependencies=[Depends(require_playlist_items)])
async def update_item(playlist_id: int, item_id: int, payload: PlaylistItemUpdate,
                      db: AsyncSession = Depends(get_db)):
    r = await db.execute(select(PlaylistItemModel).options(selectinload(PlaylistItemModel.media_file))
                         .where(PlaylistItemModel.id == item_id, PlaylistItemModel.playlist_id == playlist_id))
    item = r.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item nao encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    await db.flush(); await _fix_pos(db, playlist_id); await db.refresh(item)
    return item


# ── 14. DELETE /{id}/items/{iid}  Remover item ────────────────

@router.delete("/{playlist_id}/items/{item_id}", response_model=MessageResponse,
               dependencies=[Depends(require_playlist_delete)])
async def remove_item(playlist_id: int, item_id: int, db: AsyncSession = Depends(get_db)):
    r = await db.execute(select(PlaylistItemModel).where(
        PlaylistItemModel.id == item_id, PlaylistItemModel.playlist_id == playlist_id))
    item = r.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Item nao encontrado.")
    await db.delete(item); await db.flush(); await _fix_pos(db, playlist_id)
    return {"message": "Item removido."}
