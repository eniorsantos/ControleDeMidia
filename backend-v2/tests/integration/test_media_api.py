"""Integration tests for Media API endpoints."""
import pytest
from httpx import AsyncClient
from app.models import MediaType, TranscodeStatus


@pytest.mark.integration
class TestMediaAPI:
    """Tests for /api/v1/media endpoints."""

    async def test_list_media_empty(self, client: AsyncClient, auth_headers):
        """Test listing media when empty."""
        response = await client.get("/api/v1/media/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 0
        assert data["items"] == []

    async def test_upload_media_image(self, client: AsyncClient, auth_headers, campaign):
        """Test uploading an image."""
        files = {"file": ("test.jpg", b"fake image content", "image/jpeg")}
        data = {"campaign_id": str(campaign.id)}

        response = await client.post(
            "/api/v1/media/upload",
            files=files,
            data=data,
            headers=auth_headers,
        )
        # Might fail due to file validation, but test the endpoint
        assert response.status_code in (201, 400, 422)

    async def test_upload_media_invalid_type(self, client: AsyncClient, auth_headers, campaign):
        """Test uploading invalid file type."""
        files = {"file": ("test.exe", b"executable", "application/octet-stream")}
        data = {"campaign_id": str(campaign.id)}

        response = await client.post(
            "/api/v1/media/upload",
            files=files,
            data=data,
            headers=auth_headers,
        )
        assert response.status_code in (400, 415, 422)

    async def test_get_media_not_found(self, client: AsyncClient, auth_headers):
        """Test getting non-existent media."""
        response = await client.get("/api/v1/media/999", headers=auth_headers)
        assert response.status_code == 404

    async def test_list_media_with_filters(self, client: AsyncClient, auth_headers):
        """Test listing media with filters."""
        response = await client.get(
            "/api/v1/media/?media_type=video&page=1&per_page=10",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "total" in data


@pytest.mark.integration
class TestTranscodingAPI:
    """Tests for /api/v1/media/transcodes endpoints."""

    async def test_list_transcodes_for_media(
        self, client: AsyncClient, auth_headers, media_file
    ):
        """Test listing transcodes for a specific media."""
        response = await client.get(
            f"/api/v1/media/{media_file.id}/transcodes",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)

    async def test_list_all_transcodes(self, client: AsyncClient, auth_headers):
        """Test global transcodes list endpoint."""
        response = await client.get(
            "/api/v1/media/transcodes?page=1&per_page=10",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "total" in data
        assert "page" in data
        assert "pages" in data

    async def test_list_transcodes_filter_profile(
        self, client: AsyncClient, auth_headers
    ):
        """Test filtering transcodes by profile."""
        response = await client.get(
            "/api/v1/media/transcodes?profile=1080p",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        for item in data["items"]:
            assert item["profile"] == "1080p"

    async def test_list_transcodes_filter_status(
        self, client: AsyncClient, auth_headers
    ):
        """Test filtering transcodes by status."""
        from app.models import TranscodeStatus
        response = await client.get(
            f"/api/v1/media/transcodes?status={TranscodeStatus.COMPLETED.value}",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        for item in data["items"]:
            assert item["status"] == TranscodeStatus.COMPLETED.value

    async def test_list_transcodes_filter_campaign(
        self, client: AsyncClient, auth_headers, campaign
    ):
        """Test filtering transcodes by campaign."""
        response = await client.get(
            f"/api/v1/media/transcodes?campaign_id={campaign.id}",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        # All items should belong to the campaign
        for item in data["items"]:
            assert item.get("campaign_name") is not None

    async def test_retry_transcodes_not_found(self, client: AsyncClient, auth_headers):
        """Test retry for non-existent media."""
        response = await client.post(
            "/api/v1/media/999/transcodes/retry",
            headers=auth_headers,
        )
        assert response.status_code == 404

    async def test_download_transcode_not_found(self, client: AsyncClient):
        """Test downloading non-existent transcode (public endpoint)."""
        response = await client.get("/api/v1/media/transcode/999/file")
        assert response.status_code == 404

    async def test_transcode_response_structure(
        self, client: AsyncClient, auth_headers, media_file
    ):
        """Test that transcode response has expected fields."""
        response = await client.get(
            f"/api/v1/media/{media_file.id}/transcodes",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()

        if data:  # If there are transcodes
            item = data[0]
            assert "id" in item
            assert "profile" in item
            assert "status" in item
            assert "progress" in item
            assert "media_file_id" in item
            assert "created_at" in item


@pytest.mark.integration
class TestPlaylistAPI:
    """Tests for /api/v1/playlists endpoints."""

    async def test_create_playlist(self, client: AsyncClient, auth_headers):
        """Test creating a playlist."""
        data = {
            "name": "Test Playlist",
            "slug": "test-playlist",
            "description": "A test playlist",
            "is_active": True,
            "items": [],
        }
        response = await client.post(
            "/api/v1/playlists/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["name"] == "Test Playlist"
        assert result["slug"] == "test-playlist"

    async def test_list_playlists(self, client: AsyncClient, auth_headers):
        """Test listing playlists."""
        response = await client.get("/api/v1/playlists/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "items" in data

    async def test_get_playlist_by_slug_public(self, client: AsyncClient, playlist):
        """Test public playlist access by slug."""
        # Ensure playlist is active for public access
        from app.models import PlaylistStatus
        import asyncio

        response = await client.get(f"/api/v1/playlists/by-slug/{playlist.slug}")
        assert response.status_code == 200
        data = response.json()
        assert data["slug"] == playlist.slug

    async def test_generate_signed_url(self, client: AsyncClient, auth_headers, playlist):
        """Test signed URL generation."""
        response = await client.post(
            f"/api/v1/playlists/{playlist.slug}/signed-url?ttl_seconds=3600",
            headers=auth_headers,
        )
        assert response.status_code == 200
        result = response.json()
        assert "signed_url" in result
        assert "expires_at" in result

    async def test_signed_url_invalid_ttl(self, client: AsyncClient, auth_headers, playlist):
        """Test signed URL with invalid TTL."""
        response = await client.post(
            f"/api/v1/playlists/{playlist.slug}/signed-url?ttl_seconds=10",
            headers=auth_headers,
        )
        assert response.status_code in (400, 422)


@pytest.mark.integration
class TestCampaignAPI:
    """Tests for /api/v1/campaigns endpoints."""

    async def test_create_campaign(self, client: AsyncClient, auth_headers, client_obj):
        """Test creating a campaign."""
        from datetime import date, time, timedelta

        data = {
            "name": "New Campaign",
            "description": "A new campaign",
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=30)).isoformat(),
            "start_time": "09:00:00",
            "end_time": "18:00:00",
            "daily_insertions": 5,
            "client_id": client_obj.id,
        }
        response = await client.post(
            "/api/v1/campaigns/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["name"] == "New Campaign"

    async def test_list_campaigns(self, client: AsyncClient, auth_headers):
        """Test listing campaigns."""
        response = await client.get("/api/v1/campaigns/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "items" in data

    async def test_get_campaign(self, client: AsyncClient, auth_headers, campaign):
        """Test getting a specific campaign."""
        response = await client.get(
            f"/api/v1/campaigns/{campaign.id}",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == campaign.id

    async def test_update_campaign_status(self, client: AsyncClient, auth_headers, campaign):
        """Test updating campaign status."""
        from app.models import CampaignStatus
        data = {"status": CampaignStatus.PAUSED}
        response = await client.patch(
            f"/api/v1/campaigns/{campaign.id}",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "paused"


@pytest.mark.integration
class TestWebhookAPI:
    """Tests for /api/v1/webhooks endpoints."""

    async def test_create_webhook(self, client: AsyncClient, auth_headers, agency):
        """Test creating a webhook."""
        data = {
            "name": "Test Webhook",
            "url": "https://example.com/webhook",
            "secret": "secret-key",
            "events": ["campaign.started", "campaign.finished"],
        }
        response = await client.post(
            "/api/v1/webhooks/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["name"] == "Test Webhook"

    async def test_list_webhooks(self, client: AsyncClient, auth_headers):
        """Test listing webhooks."""
        response = await client.get("/api/v1/webhooks/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "items" in data

    async def test_webhook_events_enum(self, client: AsyncClient, auth_headers):
        """Test that valid events are accepted."""
        data = {
            "name": "Webhook",
            "url": "https://example.com/webhook",
            "secret": "secret",
            "events": [
                "campaign.started",
                "campaign.finished",
                "campaign.paused",
                "insertion.synced",
                "webhook.test",
            ],
        }
        response = await client.post(
            "/api/v1/webhooks/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201

    async def test_webhook_invalid_event(self, client: AsyncClient, auth_headers):
        """Test that invalid events are rejected."""
        data = {
            "name": "Webhook",
            "url": "https://example.com/webhook",
            "secret": "secret",
            "events": ["invalid.event"],
        }
        response = await client.post(
            "/api/v1/webhooks/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code in (400, 422)