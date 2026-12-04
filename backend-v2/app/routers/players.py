"""Players router with auth protection."""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_
from sqlalchemy.orm import selectinload
from typing import Optional, List

from app.database import get_db
from app.models import Player as PlayerModel, Playlist as PlaylistModel, PlayerOS
from app.schemas import (
    PlayerCreate, PlayerUpdate, PlayerResponse, PlayerDetail,
    PaginatedResponse, MessageResponse,
)
from app.services.deps import (
    require_player_create, require_player_read, require_player_update, require_player_delete,
)
from app.config import settings

router = APIRouter(prefix="/players", tags=["Players"])


# ── Helpers ───────────────────────────────────────────────────


async def _by_id(db, pid, with_playlist=False):
    q = select(PlayerModel)
    if with_playlist:
        q = q.options(selectinload(PlayerModel.playlist))
    r = await db.execute(q.where(PlayerModel.id == pid))
    pl = r.scalar_one_or_none()
    if not pl:
        raise HTTPException(status_code=404, detail="Player nao encontrado.")
    return pl


def _player_dict(pl):
    return {
        "id": pl.id,
        "name": pl.name,
        "description": pl.description,
        "playlist_id": pl.playlist_id,
        "width": pl.width,
        "height": pl.height,
        "resolution": pl.resolution.value if pl.resolution else None,
        "resolution_custom": pl.resolution_custom,
        "os_type": pl.os_type.value if pl.os_type else None,
        "os_version": pl.os_version,
        "device_id": pl.device_id,
        "is_active": pl.is_active,
        "last_seen_at": pl.last_seen_at,
        "created_at": pl.created_at,
        "updated_at": pl.updated_at,
        # LED / Ticker
        "ticker_on": pl.ticker_on,
        "ticker_text": pl.ticker_text,
        "ticker_speed": pl.ticker_speed,
        # Overlay
        "overlay_on": pl.overlay_on,
        "overlay_text": pl.overlay_text,
        "overlay_pos": pl.overlay_pos,
        "overlay_size": pl.overlay_size,
        # Display / Rendering
        "fit_mode": pl.fit_mode,
        "transition": pl.transition,
        "img_dur": pl.img_dur,
        # Visual effects
        "scanlines": pl.scanlines,
        "vignette": pl.vignette,
        "pip": pl.pip,
        "hud_always": pl.hud_always,
        # Layout
        "split_layout": pl.split_layout,
        "grid_layout": pl.grid_layout,
        "flex_layout": pl.flex_layout,
        "custom_layout": pl.custom_layout,
        # Advanced
        "kiosk_timer": pl.kiosk_timer,
        "ntp_sync": pl.ntp_sync,
    }


# ── 1. POST /  Criar ──────────────────────────────────────────

@router.post("/", response_model=PlayerDetail, status_code=201,
             dependencies=[Depends(require_player_create)])
async def create_player(payload: PlayerCreate, db: AsyncSession = Depends(get_db)):
    if payload.playlist_id and not await db.get(PlaylistModel, payload.playlist_id):
        raise HTTPException(status_code=404, detail="Playlist nao encontrada.")
    if payload.device_id:
        existing = await db.execute(select(PlayerModel).where(PlayerModel.device_id == payload.device_id))
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="device_id ja cadastrado.")
    player = PlayerModel(
        name=payload.name,
        description=payload.description,
        playlist_id=payload.playlist_id,
        width=payload.width,
        height=payload.height,
        resolution=payload.resolution,
        resolution_custom=payload.resolution_custom,
        os_type=payload.os_type,
        os_version=payload.os_version,
        device_id=payload.device_id,
        is_active=payload.is_active,
        # LED / Ticker
        ticker_on=payload.ticker_on,
        ticker_text=payload.ticker_text,
        ticker_speed=payload.ticker_speed,
        # Overlay
        overlay_on=payload.overlay_on,
        overlay_text=payload.overlay_text,
        overlay_pos=payload.overlay_pos,
        overlay_size=payload.overlay_size,
        # Display / Rendering
        fit_mode=payload.fit_mode,
        transition=payload.transition,
        img_dur=payload.img_dur,
        # Visual effects
        scanlines=payload.scanlines,
        vignette=payload.vignette,
        pip=payload.pip,
        hud_always=payload.hud_always,
        # Layout
        split_layout=payload.split_layout,
        grid_layout=payload.grid_layout,
        flex_layout=payload.flex_layout,
        custom_layout=payload.custom_layout,
        # Advanced
        kiosk_timer=payload.kiosk_timer,
        ntp_sync=payload.ntp_sync,
    )
    db.add(player)
    await db.flush()
    return await _by_id(db, player.id, with_playlist=True)


# ── 2. GET /  Listar ──────────────────────────────────────────

@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_player_read)])
async def list_players(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    playlist_id: Optional[int] = Query(None),
    os_type: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q = select(PlayerModel).options(selectinload(PlayerModel.playlist))
    cq = select(func.count()).select_from(PlayerModel)
    filters = []
    if search:
        filters.append(or_(PlayerModel.name.ilike(f"%{search}%"), PlayerModel.device_id.ilike(f"%{search}%")))
    if playlist_id:
        filters.append(PlayerModel.playlist_id == playlist_id)
    if os_type:
        filters.append(PlayerModel.os_type == os_type)
    if is_active is not None:
        filters.append(PlayerModel.is_active == is_active)
    if filters:
        q = q.where(and_(*filters))
        cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(PlayerModel.name))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [PlayerResponse.model_validate(_player_dict(pl)) for pl in rows]}


# ── 3. GET /{id}  Detalhar ─────────────────────────────────────

@router.get("/{player_id}", response_model=PlayerDetail, dependencies=[Depends(require_player_read)])
async def get_player(player_id: int, db: AsyncSession = Depends(get_db)):
    return await _by_id(db, player_id, with_playlist=True)


# ── 4. PATCH /{id}  Atualizar ─────────────────────────────────

@router.patch("/{player_id}", response_model=PlayerResponse,
              dependencies=[Depends(require_player_update)])
async def update_player(player_id: int, payload: PlayerUpdate, db: AsyncSession = Depends(get_db)):
    player = await _by_id(db, player_id)
    data = payload.model_dump(exclude_unset=True)
    if "playlist_id" in data and data["playlist_id"]:
        if not await db.get(PlaylistModel, data["playlist_id"]):
            raise HTTPException(status_code=404, detail="Playlist nao encontrada.")
    if "device_id" in data and data["device_id"]:
        existing = await db.execute(select(PlayerModel).where(
            PlayerModel.device_id == data["device_id"], PlayerModel.id != player_id))
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="device_id ja cadastrado.")
    for k, v in data.items():
        setattr(player, k, v)
    await db.flush()
    await db.refresh(player)
    return PlayerResponse.model_validate(_player_dict(player))


# ── 5. DELETE /{id}  Remover ──────────────────────────────────

@router.delete("/{player_id}", response_model=MessageResponse, dependencies=[Depends(require_player_delete)])
async def delete_player(player_id: int, db: AsyncSession = Depends(get_db)):
    player = await _by_id(db, player_id)
    name = player.name
    await db.delete(player)
    return {"message": f"Player '{name}' removido."}


# ── 6. GET /{id}/config  Configuração para o player ───────────

@router.get("/{player_id}/config", dependencies=[Depends(require_player_read)])
async def get_player_config(
    player_id: int,
    db: AsyncSession = Depends(get_db),
):
    """
    Endpoint público consumido pelo player para obter sua configuração.
    Retorna a playlist vinculada com signed URL para reprodução.
    """
    from app.services.playlist_signed_url import sign_playlist_url

    player = await _by_id(db, player_id, with_playlist=True)

    if not player.playlist_id:
        raise HTTPException(status_code=404, detail="Player nao tem playlist vinculada.")

    if not player.playlist or player.playlist.status.value != "active":
        raise HTTPException(status_code=403, detail="Playlist vinculada nao esta ativa.")

    signed_url = sign_playlist_url(player.playlist.slug, settings.PLAY_URL_TTL_SECONDS)

    return {
        "player": {
            "id": player.id,
            "name": player.name,
            "width": player.width,
            "height": player.height,
            "resolution": player.resolution.value if player.resolution else None,
            "resolution_custom": player.resolution_custom,
            "os_type": player.os_type.value if player.os_type else "web",
            # LED / Ticker settings
            "ticker_on": player.ticker_on,
            "ticker_text": player.ticker_text,
            "ticker_speed": player.ticker_speed,
            # Overlay text settings
            "overlay_on": player.overlay_on,
            "overlay_text": player.overlay_text,
            "overlay_pos": player.overlay_pos,
            "overlay_size": player.overlay_size,
            # Display / Rendering
            "fit_mode": player.fit_mode,
            "transition": player.transition,
            "img_dur": player.img_dur,
            # Visual effects
            "scanlines": player.scanlines,
            "vignette": player.vignette,
            "pip": player.pip,
            "hud_always": player.hud_always,
            # Layout
            "split_layout": player.split_layout,
            "grid_layout": player.grid_layout,
            "flex_layout": player.flex_layout,
            "custom_layout": player.custom_layout,
            # Advanced
            "kiosk_timer": player.kiosk_timer,
            "ntp_sync": player.ntp_sync,
        },
        "playlist": {
            "id": player.playlist.id,
            "name": player.playlist.name,
            "slug": player.playlist.slug,
            "loop": player.playlist.loop,
            "shuffle": player.playlist.shuffle,
            "signed_url": signed_url,
        },
    }


# ── 7. GET /by-device/{device_id}/config  Configuração por Device ID ──

@router.get("/by-device/{device_id}/config")
async def get_player_config_by_device(
    device_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Endpoint público consumido pelo player para obter sua configuração pelo Device ID.
    Retorna a playlist vinculada com signed URL para reprodução.
    Não requer autenticação — usado pelo player app para auto-configuração.
    """
    from app.services.playlist_signed_url import sign_playlist_url

    result = await db.execute(
        select(PlayerModel).options(selectinload(PlayerModel.playlist))
        .where(PlayerModel.device_id == device_id, PlayerModel.is_active == True)
    )
    player = result.scalar_one_or_none()

    if not player:
        raise HTTPException(status_code=404, detail="Player nao encontrado com este Device ID.")

    if not player.playlist_id:
        raise HTTPException(status_code=404, detail="Player nao tem playlist vinculada.")

    if not player.playlist or player.playlist.status.value != "active":
        raise HTTPException(status_code=403, detail="Playlist vinculada nao esta ativa.")

    signed_url = sign_playlist_url(player.playlist.slug, settings.PLAY_URL_TTL_SECONDS)

    return {
        "player": {
            "id": player.id,
            "name": player.name,
            "width": player.width,
            "height": player.height,
            "resolution": player.resolution.value if player.resolution else None,
            "resolution_custom": player.resolution_custom,
            "os_type": player.os_type.value if player.os_type else "web",
            "device_id": player.device_id,
            # LED / Ticker settings
            "ticker_on": player.ticker_on,
            "ticker_text": player.ticker_text,
            "ticker_speed": player.ticker_speed,
            # Overlay text settings
            "overlay_on": player.overlay_on,
            "overlay_text": player.overlay_text,
            "overlay_pos": player.overlay_pos,
            "overlay_size": player.overlay_size,
            # Display / Rendering
            "fit_mode": player.fit_mode,
            "transition": player.transition,
            "img_dur": player.img_dur,
            # Visual effects
            "scanlines": player.scanlines,
            "vignette": player.vignette,
            "pip": player.pip,
            "hud_always": player.hud_always,
            # Layout
            "split_layout": player.split_layout,
            "grid_layout": player.grid_layout,
            "flex_layout": player.flex_layout,
            "custom_layout": player.custom_layout,
            # Advanced
            "kiosk_timer": player.kiosk_timer,
            "ntp_sync": player.ntp_sync,
        },
        "playlist": {
            "id": player.playlist.id,
            "name": player.playlist.name,
            "slug": player.playlist.slug,
            "loop": player.playlist.loop,
            "shuffle": player.playlist.shuffle,
            "signed_url": signed_url,
        },
    }