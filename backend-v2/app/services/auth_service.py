"""
Serviço de autenticação — JWT, hashing de senha, geração de tokens.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional
import secrets

from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.config import settings
from app.models import User, RefreshToken, UserRole

# ── Hashing ───────────────────────────────────────────────────
pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(plain: str) -> str:
    return pwd_ctx.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_ctx.verify(plain, hashed)


# ── JWT ───────────────────────────────────────────────────────

def create_access_token(user_id: int, email: str, role: str, agency_id: Optional[int] = None) -> str:
    """Cria access token a partir de valores primitivos — evita acesso lazy ao model."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub":       str(user_id),
        "email":     email,
        "role":      role,
        "agency_id": agency_id,
        "exp":       expire,
        "type":      "access",
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token_str() -> str:
    """Gera um refresh token opaco e aleatório (não JWT)."""
    return secrets.token_urlsafe(64)


def decode_access_token(token: str) -> dict:
    """Decodifica e valida o access token. Lança JWTError se inválido."""
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])


# ── DB helpers ────────────────────────────────────────────────

async def get_user_by_email(db: AsyncSession, email: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: int) -> Optional[User]:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def authenticate_user(db: AsyncSession, email: str, password: str) -> Optional[User]:
    user = await get_user_by_email(db, email)
    if not user or not user.is_active:
        return None
    if not verify_password(password, user.hashed_password):
        return None
    return user


async def save_refresh_token(
    db: AsyncSession, user_id: int, token: str,
    user_agent: str = None, ip_address: str = None,
) -> None:
    expires = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    rt = RefreshToken(
        user_id=user_id, token=token, expires_at=expires,
        user_agent=user_agent, ip_address=ip_address,
    )
    db.add(rt)
    await db.flush()


async def get_valid_refresh_token(db: AsyncSession, token: str) -> Optional[RefreshToken]:
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token == token,
            RefreshToken.revoked == False,  # noqa
            RefreshToken.expires_at > datetime.now(timezone.utc),
        )
    )
    return result.scalar_one_or_none()


async def revoke_refresh_token(db: AsyncSession, token: str) -> None:
    rt = (await db.execute(
        select(RefreshToken).where(RefreshToken.token == token)
    )).scalar_one_or_none()
    if rt:
        rt.revoked = True
        await db.flush()


async def revoke_all_user_tokens(db: AsyncSession, user_id: int) -> None:
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.user_id == user_id,
            RefreshToken.revoked == False,  # noqa
        )
    )
    for rt in result.scalars().all():
        rt.revoked = True
    await db.flush()


async def create_first_admin(db: AsyncSession) -> None:
    """
    Cria o primeiro superadmin se não existir nenhum usuário.
    Usa count() para evitar lazy-loading de objetos User.
    """
    count = (await db.execute(select(func.count(User.id)))).scalar()
    if count and count > 0:
        return
    admin = User(
        name=settings.FIRST_ADMIN_NAME,
        email=settings.FIRST_ADMIN_EMAIL,
        hashed_password=hash_password(settings.FIRST_ADMIN_PASSWORD),
        role=UserRole.SUPERADMIN,
        is_active=True,
    )
    db.add(admin)
    await db.flush()
    print(f"✅  Admin criado: {settings.FIRST_ADMIN_EMAIL} / {settings.FIRST_ADMIN_PASSWORD}")
