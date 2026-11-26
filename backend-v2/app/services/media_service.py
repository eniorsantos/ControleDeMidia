import uuid
from pathlib import Path
from typing import Dict, Any

from fastapi import UploadFile, HTTPException, status
from app.config import settings
from app.models import MediaType, VideoResolution


# ── Mapeamentos ───────────────────────────────────────────────

EXT_TO_TYPE: Dict[str, MediaType] = {
    ".jpg":  MediaType.IMAGE,
    ".jpeg": MediaType.IMAGE,
    ".png":  MediaType.IMAGE,
    ".mp4":  MediaType.VIDEO,
    ".mov":  MediaType.VIDEO,
    ".avi":  MediaType.VIDEO,
    ".webm": MediaType.VIDEO,
    ".mkv":  MediaType.VIDEO,
}

MIME_TO_TYPE: Dict[str, MediaType] = {
    "image/jpeg":        MediaType.IMAGE,
    "image/jpg":         MediaType.IMAGE,
    "image/png":         MediaType.IMAGE,
    "video/mp4":         MediaType.VIDEO,
    "video/quicktime":   MediaType.VIDEO,
    "video/x-msvideo":   MediaType.VIDEO,
    "video/webm":        MediaType.VIDEO,
    "video/x-matroska":  MediaType.VIDEO,
}

RESOLUTION_MAP: Dict[str, VideoResolution] = {
    "640x480":   VideoResolution.SD_480,
    "854x480":   VideoResolution.SD_480,
    "1280x720":  VideoResolution.HD_720,
    "1920x1080": VideoResolution.FHD_1080,
    "2560x1440": VideoResolution.QHD_1440,
    "3840x2160": VideoResolution.UHD_4K,
}

# Campos aceitos pelo model MediaFile
MEDIA_FILE_FIELDS = {
    "campaign_id", "original_name", "stored_name", "file_path",
    "media_type", "mime_type", "file_size_bytes",
    "width", "height", "resolution", "resolution_custom",
    "duration_seconds", "fps", "codec", "is_active",
}


def _upload_dirs():
    base = Path(settings.UPLOAD_DIR).resolve()
    image_dir = base / "images"
    video_dir = base / "videos"
    image_dir.mkdir(parents=True, exist_ok=True)
    video_dir.mkdir(parents=True, exist_ok=True)
    return image_dir, video_dir


def _resolve_media_type(filename: str, content_type: str | None) -> MediaType:
    """
    Valida por extensão primeiro, depois pelo MIME type como fallback.
    Isso garante que MP4 seja aceito mesmo quando o browser não envia extensão.
    """
    ext = Path(filename or "").suffix.lower()
    if ext in EXT_TO_TYPE:
        return EXT_TO_TYPE[ext]

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime in MIME_TO_TYPE:
        return MIME_TO_TYPE[mime]

    allowed = ", ".join(sorted(EXT_TO_TYPE.keys()))
    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail=(
            f"Arquivo '{filename}' não suportado "
            f"(tipo recebido: {content_type or 'desconhecido'}). "
            f"Extensões aceitas: {allowed}"
        ),
    )


def _unique_filename(original: str, media_type: MediaType) -> str:
    ext = Path(original or "").suffix.lower()
    if not ext:
        ext = ".mp4" if media_type == MediaType.VIDEO else ".jpg"
    return f"{uuid.uuid4().hex}{ext}"


def _image_metadata(file_path: Path) -> Dict[str, Any]:
    try:
        from PIL import Image
        with Image.open(file_path) as img:
            w, h = img.size
        return {"width": w, "height": h}
    except Exception:
        return {}


def _video_metadata(file_path: Path) -> Dict[str, Any]:
    meta: Dict[str, Any] = {}
    try:
        from moviepy.editor import VideoFileClip
        clip = VideoFileClip(str(file_path))
        w, h = int(clip.w), int(clip.h)
        meta["width"]             = w
        meta["height"]            = h
        meta["duration_seconds"]  = round(clip.duration, 2)
        meta["fps"]               = round(clip.fps, 2)
        clip.close()
        res_key = f"{w}x{h}"
        meta["resolution"]        = RESOLUTION_MAP.get(res_key, VideoResolution.CUSTOM)
        meta["resolution_custom"] = res_key
    except Exception:
        meta["resolution"] = VideoResolution.CUSTOM
    return meta


async def save_upload_file(upload_file: UploadFile, campaign_id: int) -> Dict[str, Any]:
    """
    Salva o arquivo no disco e retorna dict com APENAS os campos do model MediaFile.
    Aceita MP4 tanto por extensão quanto por MIME type.
    """
    image_dir, video_dir = _upload_dirs()

    filename     = upload_file.filename or ""
    content_type = upload_file.content_type or ""

    media_type  = _resolve_media_type(filename, content_type)
    stored_name = _unique_filename(filename, media_type)
    dest_dir    = image_dir if media_type == MediaType.IMAGE else video_dir
    dest_path   = dest_dir / stored_name

    total_bytes = 0
    try:
        with open(dest_path, "wb") as f:
            while True:
                chunk = await upload_file.read(1024 * 1024)  # 1 MB
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > settings.max_file_size_bytes:
                    f.close()
                    dest_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Arquivo excede o limite de {settings.MAX_FILE_SIZE_MB} MB",
                    )
                f.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Erro ao salvar arquivo: {exc}",
        )

    extra = _image_metadata(dest_path) if media_type == MediaType.IMAGE else _video_metadata(dest_path)

    raw = {
        "campaign_id":      campaign_id,
        "original_name":    filename or stored_name,
        "stored_name":      stored_name,
        "file_path":        str(dest_path),
        "media_type":       media_type,
        "mime_type":        content_type or None,
        "file_size_bytes":  total_bytes,
        "width":            extra.get("width"),
        "height":           extra.get("height"),
        "duration_seconds": extra.get("duration_seconds"),
        "fps":              extra.get("fps"),
        "resolution":       extra.get("resolution"),
        "resolution_custom":extra.get("resolution_custom"),
        "codec":            extra.get("codec"),
    }

    return {k: v for k, v in raw.items() if v is not None and k in MEDIA_FILE_FIELDS}


def delete_file(file_path: str) -> None:
    try:
        Path(file_path).unlink(missing_ok=True)
    except Exception:
        pass
