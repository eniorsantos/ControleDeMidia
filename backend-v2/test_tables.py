import os
import tempfile
os.environ['ENVIRONMENT'] = 'test'
os.environ['DATABASE_URL'] = 'sqlite+aiosqlite:///:memory:'
os.environ['SECRET_KEY'] = 'test-secret-key-for-testing-only'
os.environ['PLAY_SIGNING_KEY'] = 'test-signing-key-for-testing-only'

from app.database import Base, get_db
from app.models import *
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.pool import NullPool
from sqlalchemy import text
import asyncio

async def test():
    # Use file-based SQLite for testing
    tmp_db = tempfile.NamedTemporaryFile(suffix='.db', delete=False)
    tmp_db.close()
    db_path = tmp_db.name

    try:
        # Mimic the test fixtures
        engine = create_async_engine(f'sqlite+aiosqlite:///{db_path}', echo=False, poolclass=NullPool)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with async_session() as session:
            # Try to add a user
            from app.services.auth_service import hash_password
            from app.models import User, UserRole

            user = User(
                email="superadmin@test.com",
                name="Super Admin",
                hashed_password=hash_password("Test@123"),
                role=UserRole.SUPERADMIN,
                is_active=True,
            )
            session.add(user)
            await session.flush()
            await session.refresh(user)
            print('User created:', user.id)

        # Check tables
        async with engine.begin() as conn:
            result = await conn.execute(text("SELECT name FROM sqlite_master WHERE type='table'"))
            tables = [row[0] for row in result.fetchall()]
            print('Tables:', tables)
        await engine.dispose()
    finally:
        try:
            os.unlink(db_path)
        except OSError:
            pass

asyncio.run(test())