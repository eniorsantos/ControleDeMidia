from pydantic import BaseModel, Field, field_validator, model_validator, EmailStr
from typing import Optional, List
from datetime import date, time, datetime
from decimal import Decimal
from app.models import MediaType, CampaignStatus, VideoResolution, PlaylistStatus, UserRole, PlayerOS
import re


# ══════════════════════════════════════════════════════
# BASE
# ══════════════════════════════════════════════════════

class TimestampMixin(BaseModel):
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


def empty_to_none(v):
    """Converte string vazia para None — evita 422 quando frontend envia campos vazios."""
    if isinstance(v, str) and v.strip() == "":
        return None
    return v


# ══════════════════════════════════════════════════════
# AGENCY
# ══════════════════════════════════════════════════════

class AgencyBase(BaseModel):
    name:      str            = Field(..., min_length=2, max_length=200)
    cnpj:      Optional[str]  = Field(None, max_length=18)
    email:     Optional[str]  = Field(None, max_length=200)
    phone:     Optional[str]  = Field(None, max_length=30)
    address:   Optional[str]  = None
    is_active: bool           = True

    @field_validator("cnpj", "email", "phone", "address", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        return empty_to_none(v)


class AgencyCreate(AgencyBase):
    pass


class AgencyUpdate(BaseModel):
    name:      Optional[str]  = Field(None, min_length=2, max_length=200)
    cnpj:      Optional[str]  = Field(None, max_length=18)
    email:     Optional[str]  = Field(None, max_length=200)
    phone:     Optional[str]  = Field(None, max_length=30)
    address:   Optional[str]  = None
    is_active: Optional[bool] = None

    @field_validator("cnpj", "email", "phone", "address", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        return empty_to_none(v)


class AgencyResponse(AgencyBase, TimestampMixin):
    id: int


class AgencyWithClients(AgencyResponse):
    clients: List["ClientResponse"] = []


# ══════════════════════════════════════════════════════
# CLIENT
# ══════════════════════════════════════════════════════

class ClientBase(BaseModel):
    agency_id: int
    name:      str           = Field(..., min_length=2, max_length=200)
    cnpj:      Optional[str] = Field(None, max_length=18)
    email:     Optional[str] = Field(None, max_length=200)
    phone:     Optional[str] = Field(None, max_length=30)
    contact:   Optional[str] = Field(None, max_length=200)
    address:   Optional[str] = None
    is_active: bool          = True

    @field_validator("cnpj", "email", "phone", "contact", "address", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        return empty_to_none(v)


class ClientCreate(ClientBase):
    pass


class ClientUpdate(BaseModel):
    agency_id: Optional[int]  = None
    name:      Optional[str]  = Field(None, min_length=2, max_length=200)
    cnpj:      Optional[str]  = Field(None, max_length=18)
    email:     Optional[str]  = Field(None, max_length=200)
    phone:     Optional[str]  = Field(None, max_length=30)
    contact:   Optional[str]  = Field(None, max_length=200)
    address:   Optional[str]  = None
    is_active: Optional[bool] = None

    @field_validator("cnpj", "email", "phone", "contact", "address", mode="before")
    @classmethod
    def empty_str_to_none(cls, v):
        return empty_to_none(v)


class ClientResponse(ClientBase, TimestampMixin):
    id: int


class ClientWithAgency(ClientResponse):
    agency: Optional[AgencyResponse] = None


# ══════════════════════════════════════════════════════
# CAMPAIGN
# ══════════════════════════════════════════════════════

class CampaignBase(BaseModel):
    agency_id:        Optional[int]          = None
    client_id:        int
    name:             str                    = Field(..., min_length=2, max_length=300)
    description:      Optional[str]          = None
    status:           CampaignStatus         = CampaignStatus.DRAFT
    start_date:       date
    end_date:         date
    start_time:       time
    end_time:         time
    daily_insertions: int                    = Field(..., ge=1, le=9999)

    @model_validator(mode="after")
    def validate_dates_times(self):
        if self.end_date < self.start_date:
            raise ValueError("end_date deve ser >= start_date")
        if self.end_time <= self.start_time:
            raise ValueError("end_time deve ser > start_time")
        return self


class CampaignCreate(CampaignBase):
    pass


class CampaignUpdate(BaseModel):
    agency_id:        Optional[int]          = None
    client_id:        Optional[int]          = None
    name:             Optional[str]          = Field(None, min_length=2, max_length=300)
    description:      Optional[str]          = None
    status:           Optional[CampaignStatus] = None
    start_date:       Optional[date]         = None
    end_date:         Optional[date]         = None
    start_time:       Optional[time]         = None
    end_time:         Optional[time]         = None
    daily_insertions: Optional[int]          = Field(None, ge=1, le=9999)


class CampaignResponse(CampaignBase, TimestampMixin):
    id: int


class CampaignDetail(CampaignResponse):
    agency:      Optional[AgencyResponse]    = None
    client:      Optional[ClientResponse]    = None
    media_files: List["MediaFileResponse"]   = []
    insertions:  List["InsertionLogResponse"]= []


# ══════════════════════════════════════════════════════
# MEDIA FILE
# ══════════════════════════════════════════════════════

class MediaFileBase(BaseModel):
    campaign_id:      Optional[int] = None
    media_type:       MediaType
    resolution:       Optional[VideoResolution] = None
    resolution_custom:Optional[str]             = Field(None, max_length=50)
    is_active:        bool                      = True


class MediaFileResponse(MediaFileBase, TimestampMixin):
    id:               int
    original_name:    str
    stored_name:      str
    file_path:        str
    mime_type:        Optional[str]             = None
    file_size_bytes:  Optional[int]             = None
    width:            Optional[int]             = None
    height:           Optional[int]             = None
    duration_seconds: Optional[Decimal]         = None
    fps:              Optional[Decimal]         = None
    codec:            Optional[str]             = None


class MediaFileUpdate(BaseModel):
    resolution:       Optional[VideoResolution] = None
    resolution_custom:Optional[str]             = Field(None, max_length=50)
    is_active:        Optional[bool]            = None
    campaign_id:      Optional[int]             = None


# ─────────────────────────────────────────────────────────────
# TRANSCODING SCHEMAS
# ─────────────────────────────────────────────────────────────

from app.models import TranscodeStatus

class MediaTranscodeBase(BaseModel):
    media_file_id: int
    profile:       Optional[str] = Field(None, max_length=50)
    output_path:   Optional[str] = None
    output_name:   Optional[str] = None
    width:         Optional[int] = None
    height:        Optional[int] = None
    bitrate_kbps:  Optional[int] = None
    file_size_bytes: Optional[int] = None
    status:        TranscodeStatus = TranscodeStatus.PENDING
    error_message: Optional[str] = None
    progress:      int = 0


class MediaTranscodeResponse(MediaTranscodeBase, TimestampMixin):
    id: int
    started_at:    Optional[datetime] = None
    completed_at:  Optional[datetime] = None

    class Config:
        from_attributes = True


class MediaTranscodeListResponse(MediaTranscodeResponse):
    """Extended response for list endpoint with media and campaign names."""
    media_file_name: Optional[str] = None
    campaign_name: Optional[str] = None


class TranscodeProfilesConfig(BaseModel):
    profiles: List[str] = Field(default_factory=lambda: ["1080p", "720p", "480p"])
    thumbnail_enabled: bool = True
    thumbnail_time: str = "00:00:05"  # HH:MM:SS


# ══════════════════════════════════════════════════════
# INSERTION LOG
# ══════════════════════════════════════════════════════

class InsertionLogBase(BaseModel):
    campaign_id: int
    log_date:    date
    insertions:  int  = Field(..., ge=0)
    notes:       Optional[str] = None


class InsertionLogCreate(InsertionLogBase):
    pass


class InsertionLogUpdate(BaseModel):
    insertions: Optional[int] = Field(None, ge=0)
    notes:      Optional[str] = None


class InsertionLogResponse(InsertionLogBase, TimestampMixin):
    id: int


# ══════════════════════════════════════════════════════
# PLAYLIST
# ══════════════════════════════════════════════════════

class PlaylistItemBase(BaseModel):
    media_file_id:   int
    position:        int           = Field(..., ge=0)
    display_seconds: Optional[int] = Field(None, ge=1, le=3600)
    note:            Optional[str] = Field(None, max_length=500)


class PlaylistItemCreate(PlaylistItemBase):
    pass


class PlaylistItemUpdate(BaseModel):
    position:        Optional[int] = Field(None, ge=0)
    display_seconds: Optional[int] = Field(None, ge=1, le=3600)
    note:            Optional[str] = Field(None, max_length=500)


class PlaylistItemResponse(PlaylistItemBase, TimestampMixin):
    id:          int
    playlist_id: int
    media_file:  Optional[MediaFileResponse] = None


class PlaylistBase(BaseModel):
    name:        str           = Field(..., min_length=2, max_length=300)
    slug:        str           = Field(..., min_length=2, max_length=300)
    description: Optional[str]= None
    status:      str           = Field("active", pattern=r"^(active|inactive|archived)$")
    loop:        bool          = True
    shuffle:     bool          = False
    cover_url:   Optional[str] = Field(None, max_length=1000)
    campaign_id: Optional[int] = None

    @field_validator("slug", mode="before")
    @classmethod
    def normalize_slug(cls, v: str) -> str:
        v = v.strip().lower()
        v = re.sub(r"[^a-z0-9\-_]", "-", v)
        v = re.sub(r"-{2,}", "-", v)
        return v.strip("-")


class PlaylistCreate(PlaylistBase):
    items: List[PlaylistItemCreate] = Field(default_factory=list)


class PlaylistUpdate(BaseModel):
    name:        Optional[str]  = Field(None, min_length=2, max_length=300)
    slug:        Optional[str]  = Field(None, min_length=2, max_length=300)
    description: Optional[str]  = None
    status:      Optional[str]  = Field(None, pattern=r"^(active|inactive|archived)$")
    loop:        Optional[bool]  = None
    shuffle:     Optional[bool]  = None
    cover_url:   Optional[str]   = None
    campaign_id: Optional[int]   = None


class PlaylistResponse(PlaylistBase, TimestampMixin):
    id:         int
    item_count: int = 0


class PlaylistDetail(PlaylistResponse):
    items: List[PlaylistItemResponse] = []


class PlaylistReorderRequest(BaseModel):
    item_ids: List[int] = Field(..., min_length=1)


class PlaylistBulkAddRequest(BaseModel):
    media_file_ids:  List[int]      = Field(..., min_length=1)
    display_seconds: Optional[int]  = Field(None, ge=1, le=3600)


# ══════════════════════════════════════════════════════
# PLAYER
# ══════════════════════════════════════════════════════

class PlayerBase(BaseModel):
    name:              str                  = Field(..., min_length=2, max_length=200)
    description:       Optional[str]         = None
    playlist_id:       Optional[int]         = None
    width:             int                  = Field(1920, ge=1, le=7680)
    height:            int                  = Field(1080, ge=1, le=4320)
    resolution:        Optional[VideoResolution] = None
    resolution_custom: Optional[str]         = Field(None, max_length=50)
    os_type:           PlayerOS             = PlayerOS.WEB
    os_version:        Optional[str]         = Field(None, max_length=100)
    device_id:         Optional[str]         = Field(None, max_length=200)
    is_active:         bool                 = True

    # LED / Ticker settings
    ticker_on:         bool                 = False
    ticker_text:       Optional[str]         = None
    ticker_speed:      str                  = "med"  # slow, med, fast

    # Overlay text settings
    overlay_on:        bool                 = False
    overlay_text:      Optional[str]         = None
    overlay_pos:       str                  = "BR"   # TL, TR, C, BL, BR
    overlay_size:      int                  = Field(22, ge=10, le=80)

    # Display / Rendering settings
    fit_mode:          str                  = "contain"  # contain, cover, fill
    transition:        str                  = "none"     # fade, slide-left, slide-up, zoom-in, flip, glitch, dissolve, none
    img_dur:           int                  = Field(10, ge=2, le=60)

    # Visual effects
    scanlines:         bool                 = False
    vignette:          bool                 = False
    pip:               bool                 = False
    hud_always:        bool                 = False

    # Layout settings
    split_layout:      str                  = "off"      # off, h2, v2, pip-lg
    grid_layout:       str                  = "off"      # off, 2x1, 1x2, 2x2, 3x1, 2x1b, 3x2
    flex_layout:       str                  = "off"      # off, main-side, left-stack, top-bottom, quad-split, hero-3, video-wall, portrait-main
    custom_layout:     Optional[str]        = None       # JSON string

    # Advanced options
    kiosk_timer:       bool                 = False
    ntp_sync:          bool                 = True


class PlayerCreate(PlayerBase):
    pass


class PlayerUpdate(BaseModel):
    name:              Optional[str]                  = Field(None, min_length=2, max_length=200)
    description:       Optional[str]                  = None
    playlist_id:       Optional[int]                  = None
    width:             Optional[int]                  = Field(None, ge=1, le=7680)
    height:            Optional[int]                  = Field(None, ge=1, le=4320)
    resolution:        Optional[VideoResolution]      = None
    resolution_custom: Optional[str]                  = Field(None, max_length=50)
    os_type:           Optional[PlayerOS]             = None
    os_version:        Optional[str]                  = Field(None, max_length=100)
    device_id:         Optional[str]                  = Field(None, max_length=200)
    is_active:         Optional[bool]                 = None

    # LED / Ticker settings
    ticker_on:         Optional[bool]                 = None
    ticker_text:       Optional[str]                  = None
    ticker_speed:      Optional[str]                  = None

    # Overlay text settings
    overlay_on:        Optional[bool]                 = None
    overlay_text:      Optional[str]                  = None
    overlay_pos:       Optional[str]                  = None
    overlay_size:      Optional[int]                  = Field(None, ge=10, le=80)

    # Display / Rendering settings
    fit_mode:          Optional[str]                  = None
    transition:        Optional[str]                  = None
    img_dur:           Optional[int]                  = Field(None, ge=2, le=60)

    # Visual effects
    scanlines:         Optional[bool]                 = None
    vignette:          Optional[bool]                 = None
    pip:               Optional[bool]                 = None
    hud_always:        Optional[bool]                 = None

    # Layout settings
    split_layout:      Optional[str]                  = None
    grid_layout:       Optional[str]                  = None
    flex_layout:       Optional[str]                  = None
    custom_layout:     Optional[str]                  = None

    # Advanced options
    kiosk_timer:       Optional[bool]                 = None
    ntp_sync:          Optional[bool]                 = None


class PlayerResponse(PlayerBase, TimestampMixin):
    id:                int
    last_seen_at:      Optional[datetime] = None


class PlayerDetail(PlayerResponse):
    playlist: Optional[PlaylistResponse] = None


# ══════════════════════════════════════════════════════
# USER SCHEMAS
# ══════════════════════════════════════════════════════

class UserBase(BaseModel):
    name:      str           = Field(..., min_length=2, max_length=200)
    email:     EmailStr
    role:      UserRole      = UserRole.VIEWER
    agency_id: Optional[int] = None
    is_active: bool          = True
    avatar_url:Optional[str] = None


class UserCreate(UserBase):
    password: str = Field(..., min_length=8, description="Mínimo 8 caracteres")


class UserUpdate(BaseModel):
    name:      Optional[str]     = Field(None, min_length=2, max_length=200)
    email:     Optional[EmailStr]= None
    password:  Optional[str]     = Field(None, min_length=8)
    role:      Optional[UserRole]= None
    agency_id: Optional[int]     = None
    is_active: Optional[bool]    = None
    avatar_url:Optional[str]     = None


class UserUpdateMe(BaseModel):
    """Atualização do próprio perfil — não permite mudar papel."""
    name:             Optional[str] = Field(None, min_length=2, max_length=200)
    avatar_url:       Optional[str] = None
    current_password: Optional[str] = None
    new_password:     Optional[str] = Field(None, min_length=8)


class UserResponse(UserBase, TimestampMixin):
    id:            int
    last_login_at: Optional[datetime] = None


class UserListResponse(BaseModel):
    """Versão resumida para listagem — sem dados sensíveis."""
    id:        int
    name:      str
    email:     str
    role:      UserRole
    agency_id: Optional[int] = None
    is_active: bool
    last_login_at: Optional[datetime] = None
    created_at:    Optional[datetime] = None

    class Config:
        from_attributes = True


# ── Auth schemas ──────────────────────────────────────

class TokenResponse(BaseModel):
    access_token:  str
    refresh_token: str
    token_type:    str = "bearer"
    expires_in:    int          # segundos
    user:          UserResponse


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


# ══════════════════════════════════════════════════════
# AUDIT LOG SCHEMA
# ══════════════════════════════════════════════════════

class AuditLogResponse(BaseModel):
    id:          int
    user_id:     Optional[int]    = None
    action:      str
    resource:    Optional[str]    = None
    resource_id: Optional[int]    = None
    detail:      Optional[str]    = None
    ip_address:  Optional[str]    = None
    created_at:  Optional[datetime] = None

    class Config:
        from_attributes = True


# ══════════════════════════════════════════════════════
# PAGINATION & RESPONSES
# ══════════════════════════════════════════════════════

class PaginatedResponse(BaseModel):
    total:    int
    page:     int
    per_page: int
    pages:    int
    items:    list


class MessageResponse(BaseModel):
    message: str
    detail:  Optional[str] = None


# Resolve forward references
AgencyWithClients.model_rebuild()
CampaignDetail.model_rebuild()
PlaylistItemResponse.model_rebuild()
PlaylistDetail.model_rebuild()


# ══════════════════════════════════════════════════════
# WEBHOOK SCHEMAS
# ══════════════════════════════════════════════════════

from pydantic import HttpUrl

class WebhookBase(BaseModel):
    name:      str            = Field(..., min_length=2, max_length=200)
    url:       HttpUrl
    secret:    Optional[str]  = Field(None, max_length=200)
    events:    List[str]      = Field(default_factory=list,
                                      description="Lista de eventos: campaign.started, campaign.finished, campaign.paused, insertion.synced")
    is_active: bool           = True
    agency_id: Optional[int]  = None

    @field_validator("events")
    @classmethod
    def validate_events(cls, v):
        allowed = {"campaign.started","campaign.finished","campaign.paused","insertion.synced","webhook.test"}
        invalid = [e for e in v if e not in allowed]
        if invalid:
            raise ValueError(f"Eventos inválidos: {invalid}. Permitidos: {sorted(allowed)}")
        return v


class WebhookCreate(WebhookBase):
    pass


class WebhookUpdate(BaseModel):
    name:      Optional[str]  = Field(None, min_length=2, max_length=200)
    url:       Optional[HttpUrl] = None
    secret:    Optional[str]  = None
    events:    Optional[List[str]] = None
    is_active: Optional[bool] = None
    agency_id: Optional[int]  = None


class WebhookResponse(WebhookBase, TimestampMixin):
    id:     int
    secret: Optional[str] = None   # retorna mascarado


class WebhookLogResponse(BaseModel):
    id:          int
    webhook_id:  int
    event:       str
    status_code: Optional[int]  = None
    success:     bool
    duration_ms: Optional[int]  = None
    response:    Optional[str]  = None
    created_at:  Optional[datetime] = None

    class Config:
        from_attributes = True
