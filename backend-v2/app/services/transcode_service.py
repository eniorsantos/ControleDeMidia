"""
Serviço de Transcoding Assíncrono + Thumbnails
Usa ffmpeg via subprocess com Celery/RQ para processamento em background.
"""
import json
import subprocess
import shlex
from pathlib import Path
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, func

from app.config import settings
from app.models import MediaFile, MediaTranscode, TranscodeStatus, MediaType, VideoResolution
from app.database import AsyncSessionLocal
from app.services.metrics import transcode_jobs_total, transcode_duration_seconds, pending_transcode_jobs
from app.services.webhook_service import dispatch_event


def parse_profiles(profiles_str: str) -> List[Dict[str, Any]]:
    """
    Parse TRANSCODE_PROFILES string into list of dicts.
    Format: "1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k"
    """
    profiles = []
    for part in profiles_str.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            name, resolution, bitrate = part.split(":")
            w, h = map(int, resolution.split("x"))
            profiles.append({
                "name": name,
                "width": w,
                "height": h,
                "bitrate": bitrate,
            })
        except ValueError:
            continue
    return profiles


def get_video_duration(file_path: Path) -> Optional[float]:
    """Obtém duração do vídeo via ffprobe."""
    try:
        cmd = [
            settings.FFPROBE_PATH, "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(file_path)
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode == 0 and result.stdout.strip():
            return float(result.stdout.strip())
    except Exception:
        pass
    return None


def get_video_info(file_path: Path) -> Dict[str, Any]:
    """Obtém info completa do vídeo via ffprobe (JSON)."""
    try:
        cmd = [
            settings.FFPROBE_PATH, "-v", "error",
            "-show_entries", "stream=width,height,codec_name,bit_rate,r_frame_rate:format=duration,bit_rate",
            "-of", "json",
            str(file_path)
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode == 0:
            return json.loads(result.stdout)
    except Exception:
        pass
    return {}


def build_transcode_cmd(
    input_path: Path,
    output_path: Path,
    width: int,
    height: int,
    bitrate: str,
    profile_name: str,
) -> List[str]:
    """Constrói comando ffmpeg para transcoding."""
    return [
        settings.FFMPEG_PATH, "-y",  # -y = overwrite
        "-i", str(input_path),
        "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
        "-c:v", "libx264",
        "-preset", "medium",
        "-b:v", bitrate,
        "-maxrate", bitrate,
        "-bufsize", f"{int(bitrate.rstrip('k')) * 2}k",
        "-c:a", "aac",
        "-b:a", "128k",
        "-movflags", "+faststart",
        str(output_path),
    ]


def build_thumbnail_cmd(
    input_path: Path,
    output_path: Path,
    timestamp: str = "00:00:05",
    width: Optional[int] = None,
) -> List[str]:
    """Constrói comando ffmpeg para gerar thumbnail."""
    vf = []
    if width:
        vf.append(f"scale={width}:-1")
    vf_str = ",".join(vf) if vf else "scale=320:-1"

    return [
        settings.FFMPEG_PATH, "-y",
        "-ss", timestamp,
        "-i", str(input_path),
        "-vframes", "1",
        "-vf", vf_str,
        "-q:v", "2",
        str(output_path),
    ]


async def create_transcode_jobs(db: AsyncSession, media_file: MediaFile) -> List[MediaTranscode]:
    """
    Cria jobs de transcoding e thumbnail para um MediaFile recém-carregado.
    Retorna lista de MediaTranscode criados.
    """
    if media_file.media_type != MediaType.VIDEO:
        return []

    jobs = []
    transcode_dir = Path(settings.UPLOAD_DIR).resolve() / "transcodes" / str(media_file.id)
    transcode_dir.mkdir(parents=True, exist_ok=True)

    # 1. Transcoding profiles
    if settings.TRANSCODE_ENABLED:
        profiles = parse_profiles(settings.TRANSCODE_PROFILES)
        for profile in profiles:
            output_name = f"{media_file.stored_name.rsplit('.', 1)[0]}_{profile['name']}.mp4"
            output_path = transcode_dir / output_name

            job = MediaTranscode(
                media_file_id=media_file.id,
                profile=profile["name"],
                output_path=str(output_path),
                output_name=output_name,
                width=profile["width"],
                height=profile["height"],
                bitrate_kbps=int(profile["bitrate"].rstrip("k")),
                status=TranscodeStatus.QUEUED,
            )
            db.add(job)
            jobs.append(job)

    # 2. Thumbnail
    if settings.THUMBNAIL_ENABLED:
        thumb_name = f"{media_file.stored_name.rsplit('.', 1)[0]}_thumb.jpg"
        thumb_path = transcode_dir / thumb_name

        job = MediaTranscode(
            media_file_id=media_file.id,
            profile="thumbnail",
            output_path=str(thumb_path),
            output_name=thumb_name,
            width=320,  # largura padrão do thumbnail
            status=TranscodeStatus.QUEUED,
        )
        db.add(job)
        jobs.append(job)

    await db.flush()

    # Atualiza gauge de jobs pendentes
    for job in jobs:
        pending = (await db.execute(
            select(func.count()).select_from(MediaTranscode).where(
                MediaTranscode.status.in_([TranscodeStatus.QUEUED, TranscodeStatus.RUNNING])
            )
        )).scalar() or 0
        pending_transcode_jobs.labels(profile=job.profile).set(pending)

    return jobs


async def process_transcode_job(job_id: int) -> None:
    """
    Processa um job de transcoding/thumbnail individual.
    Chamado pelo worker Celery/RQ.
    """
    async with AsyncSessionLocal() as db:
        job = await db.get(MediaTranscode, job_id)
        if not job:
            return

        media_file = await db.get(MediaFile, job.media_file_id)
        if not media_file:
            job.status = TranscodeStatus.FAILED
            job.error_message = "MediaFile não encontrado"
            await db.flush()
            return

        input_path = Path(media_file.file_path)
        if not input_path.exists():
            job.status = TranscodeStatus.FAILED
            job.error_message = "Arquivo de origem não encontrado"
            await db.flush()
            return

        output_path = Path(job.output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        job.status = TranscodeStatus.RUNNING
        job.started_at = datetime.now(timezone.utc)
        job.progress = 0
        await db.flush()

        try:
            if job.profile == "thumbnail":
                # Thumbnail generation
                cmd = build_thumbnail_cmd(
                    input_path, output_path,
                    timestamp=settings.THUMBNAIL_TIME if hasattr(settings, 'THUMBNAIL_TIME') else "00:00:05",
                    width=job.width,
                )
            else:
                # Video transcoding
                cmd = build_transcode_cmd(
                    input_path, output_path,
                    job.width, job.height,
                    f"{job.bitrate_kbps}k",
                    job.profile,
                )

            # Executa ffmpeg com monitoramento de progresso
            proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                universal_newlines=True,
            )

            # Monitora progresso via stderr (ffmpeg output)
            while True:
                line = proc.stderr.readline()
                if not line and proc.poll() is not None:
                    break
                if "time=" in line:
                    # Parse progress from ffmpeg output
                    try:
                        import re
                        time_match = re.search(r"time=(\d+):(\d+):(\d+\.\d+)", line)
                        if time_match:
                            h, m, s = map(float, time_match.groups())
                            current_sec = h * 3600 + m * 60 + s
                            total_sec = float(media_file.duration_seconds or 0)
                            if total_sec > 0:
                                job.progress = min(int((current_sec / total_sec) * 100), 99)
                                await db.flush()
                    except Exception:
                        pass

            returncode = proc.wait(timeout=3600)  # 1 hora max

            if returncode == 0 and output_path.exists():
                job.status = TranscodeStatus.COMPLETED
                job.progress = 100
                job.completed_at = datetime.now(timezone.utc)
                job.file_size_bytes = output_path.stat().st_size

                # Se for thumbnail, atualiza cover_url do media_file
                if job.profile == "thumbnail":
                    media_file.cover_url = f"/api/v1/media/transcode/{job.id}/file"
            else:
                stderr = proc.stderr.read() if proc.stderr else "Unknown error"
                job.status = TranscodeStatus.FAILED
                job.error_message = stderr[:1000]
                job.completed_at = datetime.now(timezone.utc)

        except subprocess.TimeoutExpired:
            proc.kill()
            job.status = TranscodeStatus.FAILED
            job.error_message = "Timeout (excedeu 1 hora)"
            job.completed_at = datetime.now(timezone.utc)
        except Exception as e:
            job.status = TranscodeStatus.FAILED
            job.error_message = str(e)[:1000]
            job.completed_at = datetime.now(timezone.utc)

        # Métricas de transcoding
        duration_sec = (job.completed_at - job.started_at).total_seconds() if job.started_at else 0
        if job.status == TranscodeStatus.COMPLETED:
            transcode_jobs_total.labels(profile=job.profile, status="completed").inc()
            transcode_duration_seconds.labels(profile=job.profile).observe(duration_sec)
        else:
            transcode_jobs_total.labels(profile=job.profile, status="failed").inc()

        # Atualiza gauge de jobs pendentes
        pending = (await db.execute(
            select(func.count()).select_from(MediaTranscode).where(
                MediaTranscode.status.in_([TranscodeStatus.QUEUED, TranscodeStatus.RUNNING])
            )
        )).scalar() or 0
        pending_transcode_jobs.labels(profile=job.profile).set(pending)

        await db.flush()

        # Dispara webhook de transcoding completed/failed
        event = "transcode.completed" if job.status == TranscodeStatus.COMPLETED else "transcode.failed"
        await dispatch_event(db, event, {
            "job_id": job.id,
            "media_file_id": job.media_file_id,
            "media_file_name": media_file.original_name,
            "profile": job.profile,
            "status": job.status.value,
            "width": job.width,
            "height": job.height,
            "bitrate_kbps": job.bitrate_kbps,
            "file_size_bytes": job.file_size_bytes,
            "duration_seconds": duration_sec,
            "error_message": job.error_message,
            "started_at": job.started_at.isoformat() if job.started_at else None,
            "completed_at": job.completed_at.isoformat() if job.completed_at else None,
        }, agency_id=media_file.campaign.agency_id if media_file.campaign else None)


async def get_transcode_status(db: AsyncSession, media_file_id: int) -> List[Dict[str, Any]]:
    """Retorna status de todos os jobs de transcoding de um media_file."""
    result = await db.execute(
        select(MediaTranscode).where(MediaTranscode.media_file_id == media_file_id)
    )
    jobs = result.scalars().all()
    return [
        {
            "id": j.id,
            "profile": j.profile,
            "status": j.status.value,
            "progress": j.progress,
            "width": j.width,
            "height": j.height,
            "bitrate_kbps": j.bitrate_kbps,
            "file_size_bytes": j.file_size_bytes,
            "error_message": j.error_message,
            "started_at": j.started_at,
            "completed_at": j.completed_at,
        }
        for j in jobs
    ]


async def retry_failed_transcodes(db: AsyncSession, media_file_id: int) -> int:
    """Reencoda jobs falhados de um media_file."""
    result = await db.execute(
        select(MediaTranscode).where(
            MediaTranscode.media_file_id == media_file_id,
            MediaTranscode.status == TranscodeStatus.FAILED,
        )
    )
    jobs = result.scalars().all()

    count = 0
    for job in jobs:
        job.status = TranscodeStatus.QUEUED
        job.error_message = None
        job.progress = 0
        job.started_at = None
        job.completed_at = None
        count += 1

    if count > 0:
        await db.flush()
    return count