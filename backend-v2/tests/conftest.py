"""Pytest configuration and shared fixtures."""
import asyncio
import os
from typing import AsyncGenerator, Generator
from unittest.mock import AsyncMock, MagicMock

import pytest
import pytest_asyncio
from faker import Faker
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

# Set test environment before importing app
os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["SECRET_KEY"] = "test-secret-key-for-testing-only"
os.environ["PLAY_SIGNING_KEY"] = "test-signing-key-for-testing-only"

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import (
    Agency, Campaign, CampaignStatus, Client, InsertionLog, MediaFile, MediaType,
    MediaTranscode, Playlist, PlaylistItem, PlaylistStatus, PlaylistViewLog,
    TranscodeStatus, User, UserRole, Webhook, WebhookEvent, WebhookLog
)
from app.services.auth_service import hash_password as get_password_hash, create_access_token


fake = Faker("pt_BR")
pytest_plugins = ["pytest_asyncio"]


# ══════════════════════════════════════════════════════════════
# DATABASE FIXTURES
# ══════════════════════════════════════════════════════════════

@pytest_asyncio.fixture(scope="function")
async def test_engine():
    """Create test database engine."""
    # Use file-based SQLite for testing to avoid connection isolation issues
    import tempfile
    import os
    tmp_db = tempfile.NamedTemporaryFile(suffix='.db', delete=False)
    tmp_db.close()
    db_path = tmp_db.name

    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_path}",
        echo=False,
        poolclass=NullPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()
    # Cleanup
    try:
        os.unlink(db_path)
    except OSError:
        pass


@pytest_asyncio.fixture(scope="function")
async def db_session(test_engine) -> AsyncGenerator[AsyncSession, None]:
    """Create a new database session for each test."""
    async_session = async_sessionmaker(
        test_engine, class_=AsyncSession, expire_on_commit=False
    )
    async with async_session() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture(scope="function")
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Create test client with overridden database dependency."""

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()


# ══════════════════════════════════════════════════════════════
# AUTH FIXTURES
# ══════════════════════════════════════════════════════════════

@pytest_asyncio.fixture
async def superadmin_user(db_session: AsyncSession) -> User:
    """Create a superadmin user."""
    user = User(
        email="superadmin@test.com",
        name="Super Admin",
        hashed_password=get_password_hash("Test@123"),
        role=UserRole.SUPERADMIN,
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def admin_user(db_session: AsyncSession) -> User:
    """Create an admin user."""
    user = User(
        email="admin@test.com",
        name="Admin User",
        hashed_password=get_password_hash("Test@123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def operator_user(db_session: AsyncSession) -> User:
    """Create an operator user."""
    user = User(
        email="operator@test.com",
        name="Operator User",
        hashed_password=get_password_hash("Test@123"),
        role=UserRole.OPERATOR,
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def viewer_user(db_session: AsyncSession) -> User:
    """Create a viewer user."""
    user = User(
        email="viewer@test.com",
        name="Viewer User",
        hashed_password=get_password_hash("Test@123"),
        role=UserRole.VIEWER,
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def superadmin_token(superadmin_user: User) -> str:
    """Generate access token for superadmin."""
    return create_access_token(superadmin_user.id, superadmin_user.email, superadmin_user.role.value)


@pytest_asyncio.fixture
async def admin_token(admin_user: User) -> str:
    """Generate access token for admin."""
    return create_access_token(admin_user.id, admin_user.email, admin_user.role.value)


@pytest_asyncio.fixture
async def operator_token(operator_user: User) -> str:
    """Generate access token for operator."""
    return create_access_token(operator_user.id, operator_user.email, operator_user.role.value)


@pytest_asyncio.fixture
async def viewer_token(viewer_user: User) -> str:
    """Generate access token for viewer."""
    return create_access_token(viewer_user.id, viewer_user.email, viewer_user.role.value)


@pytest_asyncio.fixture
async def auth_headers(superadmin_token: str) -> dict:
    """Authorization headers for superadmin."""
    return {"Authorization": f"Bearer {superadmin_token}"}


@pytest_asyncio.fixture
async def superadmin_headers(superadmin_token: str) -> dict:
    """Authorization headers for superadmin (alias)."""
    return {"Authorization": f"Bearer {superadmin_token}"}


@pytest_asyncio.fixture
async def admin_headers(admin_token: str) -> dict:
    """Authorization headers for admin."""
    return {"Authorization": f"Bearer {admin_token}"}


@pytest_asyncio.fixture
async def operator_headers(operator_token: str) -> dict:
    """Authorization headers for operator."""
    return {"Authorization": f"Bearer {operator_token}"}


@pytest_asyncio.fixture
async def viewer_headers(viewer_token: str) -> dict:
    """Authorization headers for viewer."""
    return {"Authorization": f"Bearer {viewer_token}"}


# ══════════════════════════════════════════════════════════════
# ENTITY FIXTURES
# ══════════════════════════════════════════════════════════════

@pytest_asyncio.fixture
async def agency(db_session: AsyncSession, superadmin_user: User) -> Agency:
    """Create a test agency."""
    agency = Agency(
        name=fake.company(),
        cnpj=fake.cnpj(),
        email=fake.company_email(),
        phone=fake.phone_number(),
        address=fake.address(),
    )
    db_session.add(agency)
    await db_session.flush()
    await db_session.refresh(agency)
    return agency


@pytest_asyncio.fixture
async def client_obj(db_session: AsyncSession, agency: Agency) -> Client:
    """Create a test client."""
    client = Client(
        name=fake.company(),
        cnpj=fake.cnpj(),
        email=fake.company_email(),
        phone=fake.phone_number(),
        address=fake.address(),
        agency_id=agency.id,
    )
    db_session.add(client)
    await db_session.flush()
    await db_session.refresh(client)
    return client


@pytest_asyncio.fixture
async def campaign(db_session: AsyncSession, client_obj: Client, agency: Agency) -> Campaign:
    """Create a test campaign."""
    from datetime import date, time, timedelta

    campaign = Campaign(
        name=fake.catch_phrase(),
        description=fake.text(max_nb_chars=200),
        start_date=date.today(),
        end_date=date.today() + timedelta(days=30),
        start_time=time(9, 0),
        end_time=time(18, 0),
        daily_insertions=10,
        status=CampaignStatus.ACTIVE,
        client_id=client_obj.id,
        agency_id=agency.id,
    )
    db_session.add(campaign)
    await db_session.flush()
    await db_session.refresh(campaign)
    return campaign


@pytest_asyncio.fixture
async def media_file(db_session: AsyncSession, campaign: Campaign) -> MediaFile:
    """Create a test media file."""
    media = MediaFile(
        campaign_id=campaign.id,
        original_name="test_video.mp4",
        stored_name="test_video_abc123.mp4",
        file_path="/uploads/test_video_abc123.mp4",
        mime_type="video/mp4",
        media_type=MediaType.VIDEO,
        file_size_bytes=1024000,
        width=1920,
        height=1080,
        duration_seconds=30.0,
        codec="h264",
        fps=30,
    )
    db_session.add(media)
    await db_session.flush()
    await db_session.refresh(media)
    return media


@pytest_asyncio.fixture
async def playlist(db_session: AsyncSession, campaign: Campaign) -> Playlist:
    """Create a test playlist."""
    playlist = Playlist(
        name=fake.catch_phrase(),
        slug=fake.slug(),
        description=fake.text(max_nb_chars=200),
        status=PlaylistStatus.ACTIVE,
    )
    db_session.add(playlist)
    await db_session.flush()
    await db_session.refresh(playlist)
    return playlist


@pytest_asyncio.fixture
async def playlist_item(db_session: AsyncSession, playlist: Playlist, media_file: MediaFile) -> PlaylistItem:
    """Create a test playlist item."""
    item = PlaylistItem(
        playlist_id=playlist.id,
        media_file_id=media_file.id,
        position=0,
        display_seconds=30,
    )
    db_session.add(item)
    await db_session.flush()
    await db_session.refresh(item)
    return item


@pytest_asyncio.fixture
async def webhook(db_session: AsyncSession, agency: Agency) -> Webhook:
    """Create a test webhook."""
    webhook = Webhook(
        name="Test Webhook",
        url="https://example.com/webhook",
        secret="test-secret-key",
        events=["campaign.started", "campaign.finished", "transcode.completed"],
        is_active=True,
        agency_id=agency.id,
    )
    db_session.add(webhook)
    await db_session.flush()
    await db_session.refresh(webhook)
    return webhook


# ══════════════════════════════════════════════════════════════
# UTILITY FIXTURES
# ══════════════════════════════════════════════════════════════

@pytest.fixture
def fake_data() -> Faker:
    """Provide Faker instance for test data generation."""
    return fake


@pytest.fixture
def sample_video_metadata() -> dict:
    """Sample video metadata for testing."""
    return {
        "width": 1920,
        "height": 1080,
        "duration_seconds": 30.5,
        "codec": "h264",
        "fps": 30,
        "bitrate": 5000000,
    }