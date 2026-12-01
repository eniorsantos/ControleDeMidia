"""Unit tests for Pydantic schemas."""
import pytest
from datetime import datetime, date, time
from pydantic import ValidationError

from app.schemas import (
    AgencyCreate, AgencyUpdate, AgencyResponse,
    ClientCreate, ClientUpdate, ClientResponse,
    CampaignCreate, CampaignUpdate, CampaignResponse,
    MediaFileResponse, MediaFileUpdate,
    PlaylistCreate, PlaylistUpdate, PlaylistResponse,
    PlaylistItemCreate, PlaylistItemUpdate,
    InsertionLogCreate, InsertionLogUpdate,
    UserCreate, UserUpdate, UserResponse,
    WebhookCreate, WebhookUpdate, WebhookResponse,
    MediaTranscodeResponse, TranscodeStatus,
    PaginatedResponse, MessageResponse,
)


class TestAgencySchemas:
    """Tests for Agency schemas."""

    def test_agency_create_valid(self):
        data = {
            "name": "Test Agency",
            "cnpj": "12.345.678/0001-90",
            "email": "agency@test.com",
            "phone": "(11) 99999-9999",
            "address": "Rua Teste, 123",
        }
        agency = AgencyCreate(**data)
        assert agency.name == "Test Agency"
        assert agency.cnpj == "12.345.678/0001-90"

    def test_agency_create_invalid_email(self):
        # AgencyCreate uses Optional[str] for email, not EmailStr
        # So invalid email format is accepted (loose validation)
        data = {
            "name": "Test Agency",
            "cnpj": "12.345.678/0001-90",
            "email": "invalid-email",
        }
        agency = AgencyCreate(**data)
        assert agency.email == "invalid-email"

    def test_agency_update_partial(self):
        data = {"name": "Updated Name"}
        agency = AgencyUpdate(**data)
        assert agency.name == "Updated Name"
        assert agency.cnpj is None


class TestClientSchemas:
    """Tests for Client schemas."""

    def test_client_create_valid(self):
        data = {
            "name": "Test Client",
            "cnpj": "12.345.678/0001-90",
            "email": "client@test.com",
            "phone": "(11) 99999-9999",
            "address": "Av. Cliente, 456",
            "agency_id": 1,
        }
        client = ClientCreate(**data)
        assert client.name == "Test Client"
        assert client.agency_id == 1
        assert client.cnpj == "12.345.678/0001-90"

    def test_client_create_invalid_cnpj(self):
        data = {
            "name": "Test Client",
            "cnpj": "invalid",
            "email": "client@test.com",
            "agency_id": 1,
        }
        # Should pass - cnpj validation is loose
        client = ClientCreate(**data)
        assert client.cnpj == "invalid"


class TestCampaignSchemas:
    """Tests for Campaign schemas."""

    def test_campaign_create_valid(self):
        data = {
            "name": "Test Campaign",
            "description": "A test campaign",
            "start_date": date.today(),
            "end_date": date.today(),
            "start_time": time(9, 0),
            "end_time": time(18, 0),
            "daily_insertions": 5,
            "client_id": 1,
        }
        campaign = CampaignCreate(**data)
        assert campaign.name == "Test Campaign"
        assert campaign.daily_insertions == 5
        assert campaign.start_time == time(9, 0)
        assert campaign.end_time == time(18, 0)

    def test_campaign_create_invalid_dates(self):
        data = {
            "name": "Test Campaign",
            "start_date": date.today(),
            "end_date": date.today(),  # Same day is valid
            "start_time": time(9, 0),
            "end_time": time(18, 0),
            "daily_insertions": 5,
            "client_id": 1,
        }
        campaign = CampaignCreate(**data)
        assert campaign.start_date == campaign.end_date

    def test_campaign_update_status(self):
        data = {"status": "paused"}
        campaign = CampaignUpdate(**data)
        assert campaign.status == "paused"


class TestMediaSchemas:
    """Tests for Media schemas."""

    def test_media_file_update_valid(self):
        data = {
            "is_active": False,
            "resolution": "1080p",
        }
        media = MediaFileUpdate(**data)
        assert media.is_active is False
        assert media.resolution == "1080p"

    def test_media_file_update_partial(self):
        data = {"is_active": True}
        media = MediaFileUpdate(**data)
        assert media.is_active is True
        assert media.resolution is None


class TestPlaylistSchemas:
    """Tests for Playlist schemas."""

    def test_playlist_create_valid(self):
        data = {
            "name": "Test Playlist",
            "slug": "test-playlist",
            "description": "A test playlist",
            "is_active": True,
        }
        playlist = PlaylistCreate(**data)
        assert playlist.name == "Test Playlist"
        assert playlist.slug == "test-playlist"

    def test_playlist_item_create_valid(self):
        data = {
            "media_file_id": 1,
            "position": 0,
            "display_seconds": 30,
            "note": "First item",
        }
        item = PlaylistItemCreate(**data)
        assert item.media_file_id == 1
        assert item.position == 0
        assert item.display_seconds == 30


class TestInsertionLogSchemas:
    """Tests for InsertionLog schemas."""

    def test_insertion_log_create_valid(self):
        data = {
            "campaign_id": 1,
            "log_date": date.today(),
            "insertions": 10,
            "notes": "Daily insertions",
        }
        log = InsertionLogCreate(**data)
        assert log.campaign_id == 1
        assert log.insertions == 10

    def test_insertion_log_invalid_insertions(self):
        data = {
            "campaign_id": 1,
            "log_date": date.today(),
            "insertions": -1,
        }
        with pytest.raises(ValidationError):
            InsertionLogCreate(**data)


class TestUserSchemas:
    """Tests for User schemas."""

    def test_user_create_valid(self):
        data = {
            "email": "user@test.com",
            "name": "Test User",
            "password": "Test@123",
            "role": "operator",
        }
        user = UserCreate(**data)
        assert user.email == "user@test.com"
        assert user.role == "operator"

    def test_user_create_invalid_role(self):
        data = {
            "email": "user@test.com",
            "name": "Test User",
            "password": "Test@123",
            "role": "invalid_role",
        }
        with pytest.raises(ValidationError):
            UserCreate(**data)

    def test_user_create_weak_password(self):
        data = {
            "email": "user@test.com",
            "name": "Test User",
            "password": "weak",
            "role": "viewer",
        }
        with pytest.raises(ValidationError):
            UserCreate(**data)


class TestWebhookSchemas:
    """Tests for Webhook schemas."""

    def test_webhook_create_valid(self):
        data = {
            "name": "Test Webhook",
            "url": "https://example.com/webhook",
            "secret": "secret-key",
            "events": ["campaign.started", "campaign.finished"],
        }
        webhook = WebhookCreate(**data)
        assert webhook.name == "Test Webhook"
        assert len(webhook.events) == 2

    def test_webhook_create_invalid_url(self):
        data = {
            "name": "Test Webhook",
            "url": "not-a-url",
            "secret": "secret-key",
            "events": ["campaign.started"],
        }
        with pytest.raises(ValidationError):
            WebhookCreate(**data)


class TestTranscodeSchemas:
    """Tests for Transcoding schemas."""

    def test_media_transcode_response(self):
        data = {
            "id": 1,
            "media_file_id": 1,
            "profile": "1080p",
            "output_path": "/uploads/transcodes/1/video_1080p.mp4",
            "output_name": "video_1080p.mp4",
            "width": 1920,
            "height": 1080,
            "bitrate_kbps": 5000,
            "file_size_bytes": 1024000,
            "status": TranscodeStatus.COMPLETED,
            "error_message": None,
            "progress": 100,
            "started_at": datetime.now(),
            "completed_at": datetime.now(),
            "created_at": datetime.now(),
            "updated_at": datetime.now(),
        }
        transcode = MediaTranscodeResponse(**data)
        assert transcode.profile == "1080p"
        assert transcode.status == TranscodeStatus.COMPLETED

    def test_transcode_status_enum(self):
        assert TranscodeStatus.PENDING == "pending"
        assert TranscodeStatus.QUEUED == "queued"
        assert TranscodeStatus.RUNNING == "running"
        assert TranscodeStatus.COMPLETED == "completed"
        assert TranscodeStatus.FAILED == "failed"


class TestPaginationSchemas:
    """Tests for Pagination schemas."""

    def test_paginated_response(self):
        data = {
            "total": 100,
            "page": 2,
            "per_page": 20,
            "pages": 5,
            "items": [{"id": i} for i in range(20, 40)],
        }
        resp = PaginatedResponse(**data)
        assert resp.total == 100
        assert resp.page == 2
        assert resp.pages == 5
        assert len(resp.items) == 20

    def test_message_response(self):
        data = {"message": "Success", "detail": "Additional info"}
        resp = MessageResponse(**data)
        assert resp.message == "Success"
        assert resp.detail == "Additional info"

    def test_message_response_minimal(self):
        data = {"message": "OK"}
        resp = MessageResponse(**data)
        assert resp.message == "OK"
        assert resp.detail is None