"""Integration tests for Playlist Logs API endpoints."""
import pytest
from httpx import AsyncClient
from datetime import datetime, timezone


@pytest.mark.integration
class TestPlaylistLogsAPI:
    """Tests for /api/v1/playlist-logs endpoints."""

    async def test_create_playlist_log_public(self, client: AsyncClient, playlist, playlist_item):
        """Test creating a playlist log (public endpoint)."""
        data = {
            "playlist_slug": playlist.slug,
            "media_id": playlist_item.media_file_id,
            "media_name": "test_video.mp4",
            "media_type": "video",
            "duration_secs": 30,
            "device_id": "test-device-123",
            "viewed_at": datetime.now(timezone.utc).isoformat(),
            "idempotency_key": "test-key-123",
        }
        response = await client.post("/api/v1/playlist-logs/", json=data)
        assert response.status_code == 201
        result = response.json()
        assert "id" in result
        assert result["message"] == "Exibição registrada."
        assert result["duplicate"] is False

    async def test_create_playlist_log_idempotency(self, client: AsyncClient, playlist, playlist_item):
        """Test idempotency key prevents duplicates."""
        data = {
            "playlist_slug": playlist.slug,
            "media_id": playlist_item.media_file_id,
            "media_name": "test_video.mp4",
            "media_type": "video",
            "duration_secs": 30,
            "device_id": "test-device-123",
            "viewed_at": datetime.now(timezone.utc).isoformat(),
            "idempotency_key": "duplicate-key-123",
        }

        # First request
        response1 = await client.post("/api/v1/playlist-logs/", json=data)
        assert response1.status_code == 201

        # Second request with same idempotency key
        response2 = await client.post("/api/v1/playlist-logs/", json=data)
        assert response2.status_code == 201

        # Should return same log (idempotent)
        assert response1.json()["id"] == response2.json()["id"]

    async def test_acknowledge_logs(self, client: AsyncClient, auth_headers, playlist, playlist_item):
        """Test acknowledging synced logs."""
        # First create some logs
        for i in range(3):
            await client.post("/api/v1/playlist-logs/", json={
                "playlist_slug": playlist.slug,
                "media_id": playlist_item.media_file_id,
                "media_name": f"video_{i}.mp4",
                "media_type": "video",
                "duration_secs": 30,
                "device_id": "test-device-123",
                "viewed_at": datetime.now(timezone.utc).isoformat(),
                "idempotency_key": f"ack-key-{i}",
            })

        # Get pending logs
        pending_resp = await client.get(
            "/api/v1/playlist-logs/pending",
            headers=auth_headers,
        )
        assert pending_resp.status_code == 200
        pending = pending_resp.json()["logs"]
        assert len(pending) >= 3

        # Acknowledge them
        log_ids = [log["id"] for log in pending[:3]]
        ack_resp = await client.post(
            "/api/v1/playlist-logs/ack",
            json={"log_ids": log_ids},
            headers=auth_headers,
        )
        assert ack_resp.status_code == 200
        assert ack_resp.json()["acknowledged"] == len(log_ids)

    async def test_list_logs_with_auth(self, client: AsyncClient, auth_headers):
        """Test listing logs with authentication."""
        response = await client.get(
            "/api/v1/playlist-logs/?page=1&per_page=10",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "total" in data

    async def test_summary_endpoint(self, client: AsyncClient, auth_headers, playlist):
        """Test playlist logs summary."""
        response = await client.get(
            f"/api/v1/playlist-logs/summary?playlist_slug={playlist.slug}",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "period" in data
        assert "playlists" in data
        assert "top_media" in data
        assert "totals" in data
        assert "total_views" in data["totals"]
        assert "playlists_active" in data["totals"]


@pytest.mark.integration
class TestInsertionsAPI:
    """Tests for /api/v1/insertions endpoints."""

    async def test_create_insertion_log(self, client: AsyncClient, auth_headers, campaign):
        """Test creating an insertion log."""
        from datetime import date

        data = {
            "campaign_id": campaign.id,
            "log_date": date.today().isoformat(),
            "insertions": 10,
            "notes": "Daily insertions",
        }
        response = await client.post(
            "/api/v1/insertions/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["campaign_id"] == campaign.id
        assert result["insertions"] == 10

    async def test_list_insertions(self, client: AsyncClient, auth_headers):
        """Test listing insertion logs."""
        response = await client.get(
            "/api/v1/insertions/?page=1&per_page=10",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "items" in data

    async def test_insertion_summary(self, client: AsyncClient, auth_headers, campaign):
        """Test insertion summary for a campaign."""
        response = await client.get(
            f"/api/v1/insertions/summary/{campaign.id}",
            headers=auth_headers,
        )
        assert response.status_code == 200
        data = response.json()
        assert "campaign_id" in data
        assert "total_insertions" in data

    async def test_update_insertion_log(self, client: AsyncClient, auth_headers, campaign):
        """Test updating an insertion log."""
        from datetime import date

        # Create first
        create_resp = await client.post(
            "/api/v1/insertions/",
            json={
                "campaign_id": campaign.id,
                "log_date": date.today().isoformat(),
                "insertions": 5,
            },
            headers=auth_headers,
        )
        log_id = create_resp.json()["id"]

        # Update
        update_resp = await client.patch(
            f"/api/v1/insertions/{log_id}",
            json={"insertions": 15, "notes": "Updated"},
            headers=auth_headers,
        )
        assert update_resp.status_code == 200
        assert update_resp.json()["insertions"] == 15


@pytest.mark.integration
class TestAgencyClientAPI:
    """Tests for /api/v1/agencies and /api/v1/clients endpoints."""

    async def test_create_agency(self, client: AsyncClient, superadmin_headers):
        """Test creating an agency (superadmin only)."""
        data = {
            "name": "New Agency",
            "cnpj": "99.888.777/0001-66",
            "email": "new@agency.com",
            "phone": "(11) 99999-9999",
            "address": "Rua Nova, 123",
        }
        response = await client.post(
            "/api/v1/agencies/",
            json=data,
            headers=superadmin_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["name"] == "New Agency"

    async def test_operator_cannot_create_agency(self, client: AsyncClient, operator_headers):
        """Test operator cannot create agency."""
        data = {
            "name": "Operator Agency",
            "cnpj": "11.222.333/0001-44",
            "email": "operator@agency.com",
        }
        response = await client.post(
            "/api/v1/agencies/",
            json=data,
            headers=operator_headers,
        )
        assert response.status_code == 403

    async def test_create_client(self, client: AsyncClient, auth_headers, agency):
        """Test creating a client."""
        data = {
            "name": "New Client",
            "document": "11.222.333/0001-44",
            "email": "client@test.com",
            "phone": "(11) 99999-9999",
            "address": "Av. Cliente, 456",
            "agency_id": agency.id,
        }
        response = await client.post(
            "/api/v1/clients/",
            json=data,
            headers=auth_headers,
        )
        assert response.status_code == 201
        result = response.json()
        assert result["name"] == "New Client"
        assert result["agency_id"] == agency.id

    async def test_list_agencies(self, client: AsyncClient, auth_headers):
        """Test listing agencies."""
        response = await client.get("/api/v1/agencies/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "items" in data

    async def test_list_clients(self, client: AsyncClient, auth_headers):
        """Test listing clients."""
        response = await client.get("/api/v1/clients/", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "items" in data