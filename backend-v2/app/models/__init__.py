from sqlalchemy import (
    Column, Integer, String, Text, DateTime, Date, Time,
    Boolean, ForeignKey, Numeric, Enum as SAEnum, UniqueConstraint, JSON
)
from sqlalchemy.dialects import sqlite

# Helper for SQLite-compatible enums
def enum_column(enum_class, default=None, nullable=False):
    """Create an SAEnum column compatible with SQLite."""
    return Column(
        SAEnum(
            enum_class,
            native_enum=False,
            values_callable=lambda x: [e.value for e in x],
        ),
        default=default,
        nullable=nullable,
    )
from sqlalchemy.orm import relationship, declared_attr
from sqlalchemy.sql import func
from app.database import Base
import enum


# ─────────────────────────────────────────────
# ENUMS
# ─────────────────────────────────────────────

class MediaType(str, enum.Enum):
    IMAGE = "image"
    VIDEO = "video"


class CampaignStatus(str, enum.Enum):
    DRAFT    = "draft"
    ACTIVE   = "active"
    PAUSED   = "paused"
    FINISHED = "finished"


class VideoResolution(str, enum.Enum):
    SD_480   = "480p"
    HD_720   = "720p"
    FHD_1080 = "1080p"
    QHD_1440 = "1440p"
    UHD_4K   = "4K"
    CUSTOM   = "custom"


class PlaylistStatus(str, enum.Enum):
    ACTIVE   = "active"
    INACTIVE = "inactive"
    ARCHIVED = "archived"


class PlayerOS(str, enum.Enum):
    WINDOWS  = "windows"
    LINUX    = "linux"
    ANDROID  = "android"
    IOS      = "ios"
    WEB      = "web"
    OTHER    = "other"


# ─────────────────────────────────────────────
# PERMISSÕES (Policy-based RBAC)
# ─────────────────────────────────────────────

class Permission(str, enum.Enum):
    # Agências
    AGENCY_CREATE      = "agency:create"
    AGENCY_READ        = "agency:read"
    AGENCY_UPDATE      = "agency:update"
    AGENCY_DELETE      = "agency:delete"
    AGENCY_MANAGE_USERS = "agency:manage_users"

    # Clientes
    CLIENT_CREATE      = "client:create"
    CLIENT_READ        = "client:read"
    CLIENT_UPDATE      = "client:update"
    CLIENT_DELETE      = "client:delete"

    # Campanhas
    CAMPAIGN_CREATE    = "campaign:create"
    CAMPAIGN_READ      = "campaign:read"
    CAMPAIGN_UPDATE    = "campaign:update"
    CAMPAIGN_DELETE    = "campaign:delete"
    CAMPAIGN_CHANGE_STATUS = "campaign:change_status"
    CAMPAIGN_MANAGE_MEDIA    = "campaign:manage_media"

    # Mídias
    MEDIA_UPLOAD       = "media:upload"
    MEDIA_READ         = "media:read"
    MEDIA_UPDATE       = "media:update"
    MEDIA_DELETE       = "media:delete"
    MEDIA_DOWNLOAD     = "media:download"

    # Inserções
    INSERTION_CREATE   = "insertion:create"
    INSERTION_READ     = "insertion:read"
    INSERTION_UPDATE   = "insertion:update"
    INSERTION_DELETE   = "insertion:delete"
    INSERTION_SYNC     = "insertion:sync"

    # Playlists
    PLAYLIST_CREATE    = "playlist:create"
    PLAYLIST_READ      = "playlist:read"
    PLAYLIST_UPDATE    = "playlist:update"
    PLAYLIST_DELETE    = "playlist:delete"
    PLAYLIST_MANAGE_ITEMS = "playlist:manage_items"
    PLAYLIST_GENERATE_SIGNED_URL = "playlist:generate_signed_url"

    # Players
    PLAYER_CREATE      = "player:create"
    PLAYER_READ        = "player:read"
    PLAYER_UPDATE      = "player:update"
    PLAYER_DELETE      = "player:delete"

    # Playlist Logs
    PLAYLIST_LOG_CREATE = "playlist_log:create"
    PLAYLIST_LOG_READ   = "playlist_log:read"
    PLAYLIST_LOG_ACK    = "playlist_log:ack"
    PLAYLIST_LOG_RETRY  = "playlist_log:retry"
    PLAYLIST_LOG_DELETE = "playlist_log:delete"

    # Usuários
    USER_CREATE        = "user:create"
    USER_READ          = "user:read"
    USER_UPDATE        = "user:update"
    USER_DELETE        = "user:delete"
    USER_MANAGE_ROLE   = "user:manage_role"
    USER_MANAGE_TOKENS = "user:manage_tokens"

    # Auditoria
    AUDIT_READ         = "audit:read"

    # Webhooks
    WEBHOOK_CREATE     = "webhook:create"
    WEBHOOK_READ       = "webhook:read"
    WEBHOOK_UPDATE     = "webhook:update"
    WEBHOOK_DELETE     = "webhook:delete"
    WEBHOOK_TEST       = "webhook:test"

    # Configurações do sistema
    SETTINGS_READ      = "settings:read"
    SETTINGS_UPDATE    = "settings:update"


# ─────────────────────────────────────────────
# ROLES (Papeis) — com mapeamento de permissões padrão
# ─────────────────────────────────────────────

class UserRole(str, enum.Enum):
    SUPERADMIN = "superadmin"
    ADMIN      = "admin"
    OPERATOR   = "operator"
    VIEWER     = "viewer"

    def default_permissions(self) -> set["Permission"]:
        """Retorna o conjunto padrão de permissões para este papel."""
        perms = {
            UserRole.SUPERADMIN: set(Permission),  # Todas as permissões
            UserRole.ADMIN: {
                Permission.AGENCY_CREATE, Permission.AGENCY_READ, Permission.AGENCY_UPDATE,
                Permission.AGENCY_DELETE, Permission.AGENCY_MANAGE_USERS,
                Permission.CLIENT_CREATE, Permission.CLIENT_READ, Permission.CLIENT_UPDATE,
                Permission.CLIENT_DELETE,
                Permission.CAMPAIGN_CREATE, Permission.CAMPAIGN_READ, Permission.CAMPAIGN_UPDATE,
                Permission.CAMPAIGN_DELETE, Permission.CAMPAIGN_CHANGE_STATUS,
                Permission.CAMPAIGN_MANAGE_MEDIA,
                Permission.MEDIA_UPLOAD, Permission.MEDIA_READ, Permission.MEDIA_UPDATE,
                Permission.MEDIA_DELETE, Permission.MEDIA_DOWNLOAD,
                Permission.INSERTION_CREATE, Permission.INSERTION_READ,
                Permission.INSERTION_UPDATE, Permission.INSERTION_DELETE,
                Permission.INSERTION_SYNC,
                Permission.PLAYLIST_CREATE, Permission.PLAYLIST_READ,
                Permission.PLAYLIST_UPDATE, Permission.PLAYLIST_DELETE,
                Permission.PLAYLIST_MANAGE_ITEMS, Permission.PLAYLIST_GENERATE_SIGNED_URL,
                Permission.PLAYER_CREATE, Permission.PLAYER_READ,
                Permission.PLAYER_UPDATE, Permission.PLAYER_DELETE,
                Permission.PLAYLIST_LOG_READ, Permission.PLAYLIST_LOG_ACK,
                Permission.PLAYLIST_LOG_RETRY,
                Permission.USER_CREATE, Permission.USER_READ, Permission.USER_UPDATE,
                Permission.USER_MANAGE_ROLE, Permission.USER_MANAGE_TOKENS,
                Permission.AUDIT_READ,
                Permission.WEBHOOK_CREATE, Permission.WEBHOOK_READ,
                Permission.WEBHOOK_UPDATE, Permission.WEBHOOK_DELETE,
                Permission.WEBHOOK_TEST,
                Permission.SETTINGS_READ,
            },
            UserRole.OPERATOR: {
                Permission.AGENCY_READ,
                Permission.CLIENT_READ,
                Permission.CAMPAIGN_CREATE, Permission.CAMPAIGN_READ,
                Permission.CAMPAIGN_UPDATE, Permission.CAMPAIGN_CHANGE_STATUS,
                Permission.CAMPAIGN_MANAGE_MEDIA,
                Permission.MEDIA_UPLOAD, Permission.MEDIA_READ, Permission.MEDIA_UPDATE,
                Permission.MEDIA_DOWNLOAD,
                Permission.INSERTION_CREATE, Permission.INSERTION_READ,
                Permission.INSERTION_SYNC,
                Permission.PLAYLIST_CREATE, Permission.PLAYLIST_READ,
                Permission.PLAYLIST_UPDATE, Permission.PLAYLIST_MANAGE_ITEMS,
                Permission.PLAYLIST_GENERATE_SIGNED_URL,
                Permission.PLAYER_CREATE, Permission.PLAYER_READ,
                Permission.PLAYER_UPDATE,
                Permission.PLAYLIST_LOG_CREATE, Permission.PLAYLIST_LOG_READ,
                Permission.WEBHOOK_READ,
            },
            UserRole.VIEWER: {
                Permission.AGENCY_READ,
                Permission.CLIENT_READ,
                Permission.CAMPAIGN_READ,
                Permission.MEDIA_READ,
                Permission.INSERTION_READ,
                Permission.PLAYLIST_READ,
                Permission.PLAYER_READ,
                Permission.PLAYLIST_LOG_READ,
            },
        }
        return perms.get(self, set())


class WebhookEvent(str, enum.Enum):
    CAMPAIGN_STARTED      = "campaign.started"
    CAMPAIGN_FINISHED     = "campaign.finished"
    CAMPAIGN_PAUSED       = "campaign.paused"
    INSERTION_SYNCED      = "insertion.synced"
    TRANSCODE_COMPLETED   = "transcode.completed"
    TRANSCODE_FAILED      = "transcode.failed"


# ─────────────────────────────────────────────
# USUÁRIO
# ─────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id               = Column(Integer, primary_key=True, index=True)
    name             = Column(String(200), nullable=False)
    email            = Column(String(200), nullable=False, unique=True, index=True)
    hashed_password  = Column(String(500), nullable=False)
    role             = enum_column(UserRole, default=UserRole.VIEWER, nullable=False)
    is_active        = Column(Boolean, default=True, nullable=False)
    avatar_url       = Column(String(500), nullable=True)
    agency_id        = Column(Integer, ForeignKey("agencies.id", ondelete="SET NULL"), nullable=True)
    last_login_at    = Column(DateTime(timezone=True), nullable=True)
    created_at       = Column(DateTime(timezone=True), server_default=func.now())
    updated_at       = Column(DateTime(timezone=True), onupdate=func.now())

    agency         = relationship("Agency", backref="users")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    audit_logs     = relationship("AuditLog",     back_populates="user", cascade="all, delete-orphan")
    @declared_attr
    def permissions(cls):
        return relationship("UserPermission", back_populates="user", cascade="all, delete-orphan", foreign_keys=lambda: [UserPermission.user_id])


# ─────────────────────────────────────────────
# PERMISSÕES CUSTOMIZADAS POR USUÁRIO
# ─────────────────────────────────────────────

class UserPermission(Base):
    """
    Permissões adicionais/removidas por usuário (além das do role).
    allow=True  → concede permissão extra
    allow=False → revoga permissão do role
    """
    __tablename__ = "user_permissions"

    id            = Column(Integer, primary_key=True, index=True)
    user_id       = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    permission    = enum_column(Permission, nullable=False)
    allow         = Column(Boolean, default=True, nullable=False)  # True=concede, False=revoga
    granted_by    = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("user_id", "permission", name="uq_user_permission"),
    )

    user      = relationship("User", back_populates="permissions", foreign_keys="UserPermission.user_id")
    grantor   = relationship("User", foreign_keys="UserPermission.granted_by")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id         = Column(Integer, primary_key=True, index=True)
    user_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token      = Column(String(500), nullable=False, unique=True, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked    = Column(Boolean, default=False, nullable=False)
    user_agent = Column(String(500), nullable=True)
    ip_address = Column(String(50),  nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="refresh_tokens")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id          = Column(Integer, primary_key=True, index=True)
    user_id     = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action      = Column(String(100), nullable=False)
    resource    = Column(String(100), nullable=True)
    resource_id = Column(Integer,     nullable=True)
    detail      = Column(Text,        nullable=True)
    ip_address  = Column(String(50),  nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="audit_logs")


# ─────────────────────────────────────────────
# AGÊNCIA
# ─────────────────────────────────────────────

class Agency(Base):
    __tablename__ = "agencies"

    id         = Column(Integer, primary_key=True, index=True)
    name       = Column(String(200), nullable=False, unique=True)
    cnpj       = Column(String(18),  nullable=True, unique=True)
    email      = Column(String(200), nullable=True)
    phone      = Column(String(30),  nullable=True)
    address    = Column(Text,        nullable=True)
    is_active  = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    clients   = relationship("Client",   back_populates="agency", cascade="all, delete-orphan")
    campaigns = relationship("Campaign", back_populates="agency")


# ─────────────────────────────────────────────
# CLIENTE
# ─────────────────────────────────────────────

class Client(Base):
    __tablename__ = "clients"

    id         = Column(Integer, primary_key=True, index=True)
    agency_id  = Column(Integer, ForeignKey("agencies.id", ondelete="CASCADE"), nullable=False)
    name       = Column(String(200), nullable=False)
    cnpj       = Column(String(18),  nullable=True, unique=True)
    email      = Column(String(200), nullable=True)
    phone      = Column(String(30),  nullable=True)
    contact    = Column(String(200), nullable=True)
    address    = Column(Text,        nullable=True)
    is_active  = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    agency    = relationship("Agency",   back_populates="clients")
    campaigns = relationship("Campaign", back_populates="client")


# ─────────────────────────────────────────────
# CAMPANHA
# ─────────────────────────────────────────────

class Campaign(Base):
    __tablename__ = "campaigns"

    id               = Column(Integer, primary_key=True, index=True)
    agency_id        = Column(Integer, ForeignKey("agencies.id",  ondelete="SET NULL"), nullable=True)
    client_id        = Column(Integer, ForeignKey("clients.id",   ondelete="CASCADE"),  nullable=False)
    name             = Column(String(300), nullable=False)
    description      = Column(Text,        nullable=True)
    status           = enum_column(CampaignStatus, default=CampaignStatus.DRAFT, nullable=False)
    start_date       = Column(Date, nullable=False)
    end_date         = Column(Date, nullable=False)
    start_time       = Column(Time, nullable=False)
    end_time         = Column(Time, nullable=False)
    daily_insertions = Column(Integer, nullable=False, default=1)
    created_at       = Column(DateTime(timezone=True), server_default=func.now())
    updated_at       = Column(DateTime(timezone=True), onupdate=func.now())

    agency      = relationship("Agency",       back_populates="campaigns")
    client      = relationship("Client",       back_populates="campaigns")
    media_files = relationship("MediaFile",    back_populates="campaign")
    insertions  = relationship("InsertionLog", back_populates="campaign", cascade="all, delete-orphan")


# ─────────────────────────────────────────────
# ARQUIVO DE MÍDIA
# ─────────────────────────────────────────────

class MediaFile(Base):
    __tablename__ = "media_files"

    id                = Column(Integer, primary_key=True, index=True)
    campaign_id       = Column(Integer, ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True)
    original_name     = Column(String(500),  nullable=False)
    stored_name       = Column(String(500),  nullable=False, unique=True)
    file_path         = Column(String(1000), nullable=False)
    media_type        = enum_column(MediaType, nullable=False)
    mime_type         = Column(String(100),  nullable=True)
    file_size_bytes   = Column(Integer,      nullable=True)
    width             = Column(Integer,      nullable=True)
    height            = Column(Integer,      nullable=True)
    resolution        = enum_column(VideoResolution, nullable=True)
    resolution_custom = Column(String(50),   nullable=True)
    duration_seconds  = Column(Numeric(10,2),nullable=True)
    fps               = Column(Numeric(6,2), nullable=True)
    codec             = Column(String(50),   nullable=True)
    is_active         = Column(Boolean, default=True)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())
    updated_at        = Column(DateTime(timezone=True), onupdate=func.now())

    campaign          = relationship("Campaign", back_populates="media_files")
    transcodes        = relationship("MediaTranscode", back_populates="media_file", cascade="all, delete-orphan")
    playlist_items    = relationship("PlaylistItem", back_populates="media_file", passive_deletes=True)


# ─────────────────────────────────────────────
# TRANSCODING / THUMBNAILS
# ─────────────────────────────────────────────

class TranscodeStatus(str, enum.Enum):
    PENDING   = "pending"
    QUEUED    = "queued"
    RUNNING   = "running"
    COMPLETED = "completed"
    FAILED    = "failed"


class MediaTranscode(Base):
    """
    Rastreia jobs de transcoding e geração de thumbnails.
    Cada MediaFile pode ter múltiplos transcodes (perfis diferentes) e thumbnails.
    """
    __tablename__ = "media_transcodes"

    id              = Column(Integer, primary_key=True, index=True)
    media_file_id   = Column(Integer, ForeignKey("media_files.id", ondelete="CASCADE"), nullable=False, index=True)
    profile         = Column(String(50), nullable=True, index=True)  # ex: "1080p", "720p", "thumbnail"
    output_path     = Column(String(1000), nullable=True)
    output_name     = Column(String(500),  nullable=True)
    width           = Column(Integer, nullable=True)
    height          = Column(Integer, nullable=True)
    bitrate_kbps    = Column(Integer, nullable=True)
    file_size_bytes = Column(Integer, nullable=True)
    status          = enum_column(TranscodeStatus, default=TranscodeStatus.PENDING, nullable=False)
    error_message   = Column(Text, nullable=True)
    progress        = Column(Integer, default=0)  # 0-100
    started_at      = Column(DateTime(timezone=True), nullable=True)
    completed_at    = Column(DateTime(timezone=True), nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    updated_at      = Column(DateTime(timezone=True), onupdate=func.now())

    media_file = relationship("MediaFile", back_populates="transcodes")

    __table_args__ = (
        UniqueConstraint("media_file_id", "profile", name="uq_media_transcode_profile"),
    )


# ─────────────────────────────────────────────
# LOG DE INSERÇÕES
# ─────────────────────────────────────────────

class InsertionLog(Base):
    __tablename__ = "insertion_logs"

    id          = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False)
    log_date    = Column(Date,    nullable=False)
    insertions  = Column(Integer, nullable=False, default=0)
    notes       = Column(Text,    nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    updated_at  = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("campaign_id", "log_date", name="uq_campaign_log_date"),
    )

    campaign = relationship("Campaign", back_populates="insertions")


# ─────────────────────────────────────────────
# PLAYLIST
# ─────────────────────────────────────────────

class Playlist(Base):
    __tablename__ = "playlists"

    id          = Column(Integer, primary_key=True, index=True)
    name        = Column(String(300), nullable=False)
    slug        = Column(String(300), nullable=False, unique=True, index=True)
    description = Column(Text,        nullable=True)
    status      = enum_column(PlaylistStatus, default=PlaylistStatus.ACTIVE, nullable=False)
    loop        = Column(Boolean, default=True,  nullable=False)
    shuffle     = Column(Boolean, default=False, nullable=False)
    cover_url   = Column(String(1000), nullable=True)
    campaign_id = Column(Integer, ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    updated_at  = Column(DateTime(timezone=True), onupdate=func.now())

    campaign = relationship("Campaign", backref="playlists")
    items    = relationship(
        "PlaylistItem",
        back_populates="playlist",
        cascade="all, delete-orphan",
        order_by="PlaylistItem.position",
        passive_deletes=True,
    )


class PlaylistItem(Base):
    __tablename__ = "playlist_items"

    id              = Column(Integer, primary_key=True, index=True)
    playlist_id     = Column(Integer, ForeignKey("playlists.id",   ondelete="CASCADE"), nullable=False)
    media_file_id   = Column(Integer, ForeignKey("media_files.id", ondelete="CASCADE"), nullable=False)
    position        = Column(Integer, nullable=False, default=0)
    display_seconds = Column(Integer, nullable=True)
    note            = Column(String(500), nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    updated_at      = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("playlist_id", "position", name="uq_playlist_position"),
    )

    playlist   = relationship("Playlist",  back_populates="items")
    media_file = relationship("MediaFile", back_populates="playlist_items")


# ─────────────────────────────────────────────
# PLAYER
# ─────────────────────────────────────────────

class Player(Base):
    """
    Player device que exibe uma playlist específica.
    Cada player tem dimensões, SO, e está vinculado a uma playlist.
    """
    __tablename__ = "players"

    id                = Column(Integer, primary_key=True, index=True)
    name              = Column(String(200), nullable=False, index=True)
    description       = Column(Text, nullable=True)
    playlist_id       = Column(Integer, ForeignKey("playlists.id", ondelete="SET NULL"), nullable=True)
    width             = Column(Integer, nullable=False, default=1920)
    height            = Column(Integer, nullable=False, default=1080)
    resolution        = enum_column(VideoResolution, nullable=True)
    resolution_custom = Column(String(50), nullable=True)
    os_type           = enum_column(PlayerOS, default=PlayerOS.WEB, nullable=False)
    os_version        = Column(String(100), nullable=True)
    device_id         = Column(String(200), nullable=True, unique=True, index=True)  # ID único do device
    is_active         = Column(Boolean, default=True, nullable=False)
    last_seen_at      = Column(DateTime(timezone=True), nullable=True)
    created_at        = Column(DateTime(timezone=True), server_default=func.now())
    updated_at        = Column(DateTime(timezone=True), onupdate=func.now())

    # LED / Ticker settings
    ticker_on         = Column(Boolean, default=False, nullable=False)
    ticker_text       = Column(Text, nullable=True)
    ticker_speed      = Column(String(20), default="med", nullable=False)  # slow, med, fast

    # Overlay text settings
    overlay_on        = Column(Boolean, default=False, nullable=False)
    overlay_text      = Column(Text, nullable=True)
    overlay_pos       = Column(String(10), default="BR", nullable=False)  # TL, TR, C, BL, BR
    overlay_size      = Column(Integer, default=22, nullable=False)

    # Display / Rendering settings
    fit_mode          = Column(String(20), default="contain", nullable=False)  # contain, cover, fill
    transition        = Column(String(20), default="none", nullable=False)     # fade, slide-left, slide-up, zoom-in, flip, glitch, dissolve, none
    img_dur           = Column(Integer, default=10, nullable=False)            # 2-60 seconds

    # Visual effects
    scanlines         = Column(Boolean, default=False, nullable=False)
    vignette          = Column(Boolean, default=False, nullable=False)
    pip               = Column(Boolean, default=False, nullable=False)
    hud_always        = Column(Boolean, default=False, nullable=False)

    # Layout settings
    split_layout      = Column(String(20), default="off", nullable=False)      # off, h2, v2, pip-lg
    grid_layout       = Column(String(20), default="off", nullable=False)      # off, 2x1, 1x2, 2x2, 3x1, 2x1b, 3x2
    flex_layout       = Column(String(30), default="off", nullable=False)      # off, main-side, left-stack, top-bottom, quad-split, hero-3, video-wall, portrait-main
    custom_layout     = Column(Text, nullable=True)                            # JSON string for custom zones

    # Advanced options
    kiosk_timer       = Column(Boolean, default=False, nullable=False)
    ntp_sync          = Column(Boolean, default=True, nullable=False)

    playlist = relationship("Playlist", backref="players")


# ─────────────────────────────────────────────
# WEBHOOK
# ─────────────────────────────────────────────

class Webhook(Base):
    """
    Webhook configurado para receber notificações de eventos de campanha.
    Cada webhook tem uma URL de destino e uma lista de eventos que disparam o envio.
    """
    __tablename__ = "webhooks"

    id         = Column(Integer, primary_key=True, index=True)
    name       = Column(String(200), nullable=False)
    url        = Column(String(1000), nullable=False)
    secret     = Column(String(200), nullable=True)   # usado para assinar o payload (HMAC-SHA256)
    events     = Column(JSON,         nullable=False, default=list)  # lista de WebhookEvent
    is_active  = Column(Boolean, default=True, nullable=False)
    agency_id  = Column(Integer, ForeignKey("agencies.id", ondelete="CASCADE"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    agency = relationship("Agency", backref="webhooks")
    logs   = relationship("WebhookLog", back_populates="webhook", cascade="all, delete-orphan")


class WebhookLog(Base):
    """Log de cada disparo de webhook — status HTTP, resposta e tempo."""
    __tablename__ = "webhook_logs"

    id          = Column(Integer, primary_key=True, index=True)
    webhook_id  = Column(Integer, ForeignKey("webhooks.id", ondelete="CASCADE"), nullable=False)
    event       = Column(String(100), nullable=False)
    payload     = Column(JSON,        nullable=True)
    status_code = Column(Integer,     nullable=True)
    response    = Column(Text,        nullable=True)
    success     = Column(Boolean,     nullable=False, default=False)
    duration_ms = Column(Integer,     nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())

    webhook = relationship("Webhook", back_populates="logs")


# ─────────────────────────────────────────────
# LOG DE EXIBIÇÃO DE PLAYLIST
# ─────────────────────────────────────────────

class PlaylistViewLog(Base):
    """
    Registra cada exibição individual de uma mídia em uma playlist.
    Não requer campaign_id — o player envia automaticamente a cada mídia exibida.
    """
    __tablename__ = "playlist_view_logs"

    id              = Column(Integer, primary_key=True, index=True)
    playlist_slug   = Column(String(300), nullable=False, index=True)
    playlist_name   = Column(String(300), nullable=True)
    media_id        = Column(Integer,     nullable=True)
    media_name      = Column(String(500), nullable=True)
    media_type      = Column(String(20),  nullable=True)   # image | video | html
    duration_secs   = Column(Numeric(10,2), nullable=True)
    device_id       = Column(String(200), nullable=True)   # identificador do player
    viewed_at       = Column(DateTime(timezone=True), nullable=False,
                             server_default=func.now())
    idempotency_key = Column(String(200), nullable=True, unique=True, index=True)  # para idempotência
    synced          = Column(Boolean, default=False, nullable=False, index=True)    # confirmado pelo player
