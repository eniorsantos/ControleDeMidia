"""
Worker Celery para transcoding assíncrono.
Executa: celery -A app.workers.transcode_worker worker --loglevel=info
"""
from celery import Celery
from app.config import settings

celery_app = Celery(
    "transcode_worker",
    broker=settings.CELERY_BROKER_URL if hasattr(settings, 'CELERY_BROKER_URL') else "redis://localhost:6379/0",
    backend=settings.CELERY_RESULT_BACKEND if hasattr(settings, 'CELERY_RESULT_BACKEND') else "redis://localhost:6379/0",
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=7200,  # 2 horas max por task
    worker_prefetch_multiplier=1,
)


@celery_app.task(bind=True, max_retries=3, default_retry_delay=60)
def process_transcode_task(self, job_id: int):
    """Task Celery para processar job de transcoding."""
    import asyncio
    from app.services.transcode_service import process_transcode_job

    try:
        asyncio.run(process_transcode_job(job_id))
    except Exception as exc:
        # Retry on failure
        raise self.retry(exc=exc)


@celery_app.task
def process_transcode_batch(job_ids: list[int]):
    """Processa múltiplos jobs em sequência."""
    import asyncio
    from app.services.transcode_service import process_transcode_job

    for job_id in job_ids:
        try:
            asyncio.run(process_transcode_job(job_id))
        except Exception:
            # Log error but continue with next job
            pass


# Auto-discover tasks
celery_app.autodiscover_tasks(["app.workers"])