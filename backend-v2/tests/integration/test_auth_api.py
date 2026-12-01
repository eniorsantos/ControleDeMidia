"""Integration tests for Auth API endpoints."""
import pytest
from httpx import AsyncClient


@pytest.mark.integration
class TestAuthAPI:
    """Tests for /api/v1/auth endpoints."""

    async def test_login_success(self, client: AsyncClient, superadmin_user):
        """Test successful login."""
        response = await client.post(
            "/api/v1/auth/login",
            data={"username": "superadmin@test.com", "password": "Test@123"},
        )
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert data["token_type"] == "bearer"

    async def test_login_wrong_password(self, client: AsyncClient, superadmin_user):
        """Test login with wrong password."""
        response = await client.post(
            "/api/v1/auth/login",
            data={"username": "superadmin@test.com", "password": "Wrong@123"},
        )
        assert response.status_code == 401

    async def test_login_nonexistent_user(self, client: AsyncClient):
        """Test login with nonexistent user."""
        response = await client.post(
            "/api/v1/auth/login",
            data={"username": "nonexistent@test.com", "password": "Test@123"},
        )
        assert response.status_code == 401

    async def test_refresh_token(self, client: AsyncClient, superadmin_user):
        """Test token refresh."""
        # First login
        login_resp = await client.post(
            "/api/v1/auth/login",
            data={"username": "superadmin@test.com", "password": "Test@123"},
        )
        refresh_token = login_resp.json()["refresh_token"]

        # Refresh
        response = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": refresh_token},
        )
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert data["token_type"] == "bearer"

    async def test_refresh_token_invalid(self, client: AsyncClient):
        """Test refresh with invalid token."""
        response = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": "invalid-token"},
        )
        assert response.status_code == 401

    async def test_me_endpoint(self, client: AsyncClient, auth_headers):
        """Test /auth/me endpoint."""
        response = await client.get("/api/v1/auth/me", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["email"] == "superadmin@test.com"
        assert data["role"] == "superadmin"

    async def test_me_unauthorized(self, client: AsyncClient):
        """Test /auth/me without token."""
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 401

    async def test_logout(self, client: AsyncClient, superadmin_user):
        """Test logout."""
        # First login to get tokens
        login_resp = await client.post(
            "/api/v1/auth/login",
            data={"username": "superadmin@test.com", "password": "Test@123"},
        )
        login_data = login_resp.json()
        access_token = login_data["access_token"]
        refresh_token = login_data["refresh_token"]

        # Logout with refresh token and access token
        response = await client.post(
            "/api/v1/auth/logout",
            json={"refresh_token": refresh_token},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        assert response.status_code == 200
        assert response.json()["message"] == "Logout realizado com sucesso."


@pytest.mark.integration
class TestAuthRoles:
    """Tests for role-based access control."""

    async def test_superadmin_access(self, client: AsyncClient, superadmin_user):
        """Superadmin should access everything."""
        # Login to get fresh token
        login_resp = await client.post(
            "/api/v1/auth/login",
            data={"username": "superadmin@test.com", "password": "Test@123"},
        )
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        response = await client.get("/api/v1/users/", headers=headers)
        assert response.status_code == 200

    async def test_admin_access_users(self, client: AsyncClient, admin_headers):
        """Admin should access users."""
        response = await client.get("/api/v1/users/", headers=admin_headers)
        assert response.status_code == 200

    async def test_operator_denied_users(self, client: AsyncClient, operator_headers):
        """Operator should not access users."""
        response = await client.get("/api/v1/users/", headers=operator_headers)
        assert response.status_code == 403

    async def test_viewer_denied_users(self, client: AsyncClient, viewer_headers):
        """Viewer should not access users."""
        response = await client.get("/api/v1/users/", headers=viewer_headers)
        assert response.status_code == 403