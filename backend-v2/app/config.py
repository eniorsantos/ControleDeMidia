from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    APP_NAME: str = "Media Campaign API"
    APP_VERSION: str = "2.0.0"
    DEBUG: bool = True

    DATABASE_URL: str = "postgresql+asyncpg://postgres:password@localhost:5432/media_db"
    DATABASE_URL_SYNC: str = "postgresql://postgres:password@localhost:5432/media_db"

    UPLOAD_DIR: str = "uploads"
    MAX_FILE_SIZE_MB: int = 500
    ALLOWED_IMAGE_EXTENSIONS: str = "jpg,jpeg,png"
    ALLOWED_VIDEO_EXTENSIONS: str = "mp4,mov,avi,webm,mkv"

    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # ── JWT / Segurança ───────────────────────────────────────
    SECRET_KEY: str = "TROQUE-ESTA-CHAVE-EM-PRODUCAO-use-openssl-rand-hex-32"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60          # 1 hora
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7             # 7 dias

    # ── Primeiro admin (criado automaticamente no startup) ────
    FIRST_ADMIN_EMAIL: str = "admin@mediaos.com"
    FIRST_ADMIN_PASSWORD: str = "Admin@1234"
    FIRST_ADMIN_NAME: str = "Administrador"

    # ── Signed URLs (playlist /play) ──────────────────────────
    PLAY_SIGNING_KEY: str = "CHAVE-ASSINATURA-PLAY-TROQUE-EM-PRODUCAO"
    PLAY_URL_TTL_SECONDS: int = 86400              # 24h

    # ── Rate Limiting ─────────────────────────────────────────
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_STORAGE: str = "memory://"          # ou redis://...

    # ── Transcoding / Thumbnails ──────────────────────────────
    FFMPEG_PATH: str = "ffmpeg"
    FFPROBE_PATH: str = "ffprobe"
    TRANSCODE_ENABLED: bool = False
    THUMBNAIL_ENABLED: bool = True
    THUMBNAIL_TIME: str = "00:00:05"
    TRANSCODE_PROFILES: str = "1080p:1920x1080:5000k,720p:1280x720:2500k,480p:854x480:1000k"

    # ── Celery (para transcoding assíncrono) ────────────────
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/0"

    @property
    def max_file_size_bytes(self) -> int:
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
