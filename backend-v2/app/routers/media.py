from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from pathlib import Path
from typing import Optional, List
from app.database import get_db
from app.models import MediaFile as MediaFileModel, Campaign as CampaignModel, MediaType, MediaTranscode, TranscodeStatus
from app.schemas import MediaFileResponse, MediaFileUpdate, PaginatedResponse, MessageResponse, MediaTranscodeResponse
from app.services.media_service import save_upload_file, delete_file, MEDIA_FILE_FIELDS
from app.services.transcode_service import create_transcode_jobs, get_transcode_status, retry_failed_transcodes
from app.services.deps import (
    require_media_upload, require_media_read, require_media_update, require_media_delete,
    require_media_download,
)
from app.services.metrics import media_uploads_total, transcode_jobs_total

router = APIRouter(prefix="/media", tags=["Arquivos de Mídia"])

@router.post("/upload", response_model=MediaFileResponse, status_code=201,
             dependencies=[Depends(require_media_upload)])
async def upload_media(
    campaign_id: int = Form(...), file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    if not await db.get(CampaignModel, campaign_id):
        raise HTTPException(status_code=404, detail="Campanha não encontrada.")
    meta = await save_upload_file(file, campaign_id)
    safe = {k: v for k, v in meta.items() if k in MEDIA_FILE_FIELDS}
    media = MediaFileModel(**safe)
    db.add(media); await db.flush(); await db.refresh(media)

    # Métrica de upload
    media_type = media.media_type.value if hasattr(media.media_type, "value") else str(media.media_type)
    media_uploads_total.labels(media_type=media_type, result="success").inc()

    # Cria jobs de transcoding/thumbnail assíncronos para vídeos
    if media.media_type == MediaType.VIDEO:
        await create_transcode_jobs(db, media)

    return media

@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_media_read)])
async def list_media(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    campaign_id: Optional[int] = Query(None), media_type: Optional[MediaType] = Query(None),
    is_active: Optional[bool] = Query(None), db: AsyncSession = Depends(get_db),
):
    q = select(MediaFileModel); cq = select(func.count()).select_from(MediaFileModel)
    filters = []
    if campaign_id: filters.append(MediaFileModel.campaign_id == campaign_id)
    if media_type: filters.append(MediaFileModel.media_type == media_type)
    if is_active is not None: filters.append(MediaFileModel.is_active == is_active)
    if filters: q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(MediaFileModel.created_at.desc()))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [MediaFileResponse.model_validate(m) for m in rows]}


# ─────────────────────────────────────────────────────────────
# TRANSCODING ENDPOINTS (must come before /{media_id} routes)
# ─────────────────────────────────────────────────────────────

@router.get("/transcodes", response_model=PaginatedResponse, dependencies=[Depends(require_media_read)])
async def list_all_transcodes(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    profile: Optional[str] = Query(None),
    status: Optional[TranscodeStatus] = Query(None),
    campaign_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Lista todos os jobs de transcoding com filtros opcionais."""
    from app.models import Campaign as CampaignModel

    # Base query com joins para obter nome da mídia e campanha
    q = select(
        MediaTranscode,
        MediaFileModel.original_name.label("media_file_name"),
        CampaignModel.name.label("campaign_name"),
    ).join(
        MediaFileModel, MediaTranscode.media_file_id == MediaFileModel.id
    ).outerjoin(
        CampaignModel, MediaFileModel.campaign_id == CampaignModel.id
    )

    cq = select(func.count()).select_from(
        MediaTranscode
    ).join(
        MediaFileModel, MediaTranscode.media_file_id == MediaFileModel.id
    ).outerjoin(
        CampaignModel, MediaFileModel.campaign_id == CampaignModel.id
    )

    filters = []
    if profile:
        filters.append(MediaTranscode.profile == profile)
    if status:
        filters.append(MediaTranscode.status == status)
    if campaign_id:
        filters.append(MediaFileModel.campaign_id == campaign_id)

    if filters:
        q = q.where(and_(*filters))
        cq = cq.where(and_(*filters))

    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(
        q.offset((page-1)*per_page)
         .limit(per_page)
         .order_by(MediaTranscode.created_at.desc())
    )).all()

    items = []
    for transcode, media_name, campaign_name in rows:
        item = MediaTranscodeResponse.model_validate(transcode).model_dump()
        item["media_file_name"] = media_name
        item["campaign_name"] = campaign_name
        items.append(item)

    return {
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": -(-total//per_page),
        "items": items
    }


@router.get("/transcode/{transcode_id}/file")
async def download_transcode(transcode_id: int, db: AsyncSession = Depends(get_db)):
    """Download do arquivo transcodificado (thumbnail ou vídeo)."""
    transcode = await db.get(MediaTranscode, transcode_id)
    if not transcode: raise HTTPException(status_code=404, detail="Transcode não encontrado.")
    if transcode.status != TranscodeStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Transcode não concluído.")
    fp = Path(transcode.output_path)
    if not fp.exists(): raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    return FileResponse(
        path=str(fp),
        filename=transcode.output_name,
        media_type="video/mp4" if transcode.profile != "thumbnail" else "image/jpeg",
    )


@router.get("/{media_id}/transcodes", response_model=List[MediaTranscodeResponse],
            dependencies=[Depends(require_media_read)])
async def list_transcodes(media_id: int, db: AsyncSession = Depends(get_db)):
    """Lista status de todos os jobs de transcoding de uma mídia."""
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Mídia não encontrada.")
    return await get_transcode_status(db, media_id)


@router.post("/{media_id}/transcodes/retry", response_model=MessageResponse,
             dependencies=[Depends(require_media_update)])
async def retry_transcodes(media_id: int, db: AsyncSession = Depends(get_db)):
    """Reencoda jobs falhados de uma mídia."""
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Mídia não encontrada.")
    count = await retry_failed_transcodes(db, media_id)
    return {"message": f"{count} job(s) reencaminhado(s) para reprocessamento."}


# ─────────────────────────────────────────────────────────────
# MEDIA FILE ENDPOINTS (with /{media_id} path parameter)
# ─────────────────────────────────────────────────────────────

@router.get("/{media_id}", response_model=MediaFileResponse, dependencies=[Depends(require_media_read)])
async def get_media(media_id: int, db: AsyncSession = Depends(get_db)):
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    return media

@router.get("/{media_id}/download")  # público — player acessa sem auth
async def download_media(media_id: int, db: AsyncSession = Depends(get_db)):
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    fp = Path(media.file_path)
    if not fp.exists(): raise HTTPException(status_code=404, detail="Arquivo físico não encontrado.")
    return FileResponse(path=str(fp), filename=media.original_name,
                        media_type=media.mime_type or "application/octet-stream")

@router.patch("/{media_id}", response_model=MediaFileResponse, dependencies=[Depends(require_media_update)])
async def update_media(media_id: int, payload: MediaFileUpdate, db: AsyncSession = Depends(get_db)):
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    for k, v in payload.model_dump(exclude_unset=True).items(): setattr(media, k, v)
    await db.flush(); await db.refresh(media)
    return media

@router.put("/{media_id}/replace", response_model=MediaFileResponse, dependencies=[Depends(require_media_update)])
async def replace_media(media_id: int, file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    delete_file(media.file_path)
    meta = await save_upload_file(file, media.campaign_id)
    for k, v in meta.items():
        if k in MEDIA_FILE_FIELDS and k != "campaign_id": setattr(media, k, v)
    await db.flush(); await db.refresh(media)
    return media

@router.delete("/{media_id}", response_model=MessageResponse, dependencies=[Depends(require_media_delete)])
async def delete_media(
    media_id: int, remove_file: bool = Query(True), db: AsyncSession = Depends(get_db),
):
    media = await db.get(MediaFileModel, media_id)
    if not media: raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    fp = media.file_path; await db.delete(media)
    if remove_file: delete_file(fp)
    return {"message": f"Arquivo '{media.original_name}' removido."}
