"""
Dependências FastAPI para autenticação e autorização (Policy-based RBAC).
"""
from typing import Optional, Set
from functools import lru_cache
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import User, UserRole, AuditLog, Permission, UserPermission
from app.services.auth_service import decode_access_token, get_user_by_id

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Valida o Bearer token e retorna o usuário autenticado."""
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticação não fornecido.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload  = decode_access_token(credentials.credentials)
        user_id  = int(payload.get("sub", 0))
        tok_type = payload.get("type")
        if tok_type != "access":
            raise JWTError("tipo de token inválido")
    except (JWTError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido ou expirado.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Re-busca o usuário na sessão ativa — nunca usa objeto fora de sessão
    user = await get_user_by_id(db, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário não encontrado ou inativo.",
        )
    return user


def require_roles(*roles: UserRole):
    """Dependência de autorização por papel."""
    async def _check(current_user: User = Depends(get_current_user)) -> User:
        role_val = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
        allowed  = [r.value if hasattr(r, "value") else str(r) for r in roles]
        if role_val not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Requer papel: {allowed}",
            )
        return current_user
    return _check


# ─────────────────────────────────────────────
# POLICY-BASED RBAC — Permissões granulares
# ─────────────────────────────────────────────

async def get_user_permissions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Set[Permission]:
    """
    Calcula permissões efetivas do usuário:
    1. Permissões padrão do role
    2. Aplica overrides customizados (UserPermission)
    """
    # 1. Permissões base do role
    perms = current_user.role.default_permissions()

    # 2. Busca overrides customizados
    result = await db.execute(
        select(UserPermission).where(UserPermission.user_id == current_user.id)
    )
    overrides = result.scalars().all()

    # 3. Aplica overrides
    for ov in overrides:
        if ov.allow:
            perms.add(ov.permission)
        else:
            perms.discard(ov.permission)

    return perms


def require_permission(permission: Permission):
    """
    Dependência que exige uma permissão específica.
    Uso: require_permission(Permission.CAMPAIGN_CREATE)
    """
    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        perms = await get_user_permissions(current_user, db)
        if permission not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Requer permissão: {permission.value}",
            )
        return current_user
    return _check


def require_any_permission(*permissions: Permission):
    """Exige pelo menos UMA das permissões (OR)."""
    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        perms = await get_user_permissions(current_user, db)
        if not any(p in perms for p in permissions):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Requer uma das permissões: {[p.value for p in permissions]}",
            )
        return current_user
    return _check


def require_all_permissions(*permissions: Permission):
    """Exige TODAS as permissões (AND)."""
    async def _check(
        current_user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        perms = await get_user_permissions(current_user, db)
        if not all(p in perms for p in permissions):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Requer todas as permissões: {[p.value for p in permissions]}",
            )
        return current_user
    return _check


# ─────────────────────────────────────────────
# SHORTCUTS — Compatibilidade com role-based (legado)
# ─────────────────────────────────────────────

def require_roles(*roles: UserRole):
    """Dependência de autorização por papel (legado)."""
    async def _check(current_user: User = Depends(get_current_user)) -> User:
        role_val = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
        allowed  = [r.value if hasattr(r, "value") else str(r) for r in roles]
        if role_val not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Acesso negado. Requer papel: {allowed}",
            )
        return current_user
    return _check


# Shortcuts prontos para uso (legado — mantidos para compatibilidade)
require_admin      = require_roles(UserRole.ADMIN, UserRole.SUPERADMIN)
require_superadmin = require_roles(UserRole.SUPERADMIN)
require_operator   = require_roles(UserRole.OPERATOR, UserRole.ADMIN, UserRole.SUPERADMIN)
require_any        = get_current_user


# ─────────────────────────────────────────────
# SHORTCUTS — Policy-based (recomendado para novo código)
# ─────────────────────────────────────────────

# Agências
require_agency_create      = require_permission(Permission.AGENCY_CREATE)
require_agency_read        = require_permission(Permission.AGENCY_READ)
require_agency_update      = require_permission(Permission.AGENCY_UPDATE)
require_agency_delete      = require_permission(Permission.AGENCY_DELETE)
require_agency_manage_users = require_permission(Permission.AGENCY_MANAGE_USERS)

# Clientes
require_client_create = require_permission(Permission.CLIENT_CREATE)
require_client_read   = require_permission(Permission.CLIENT_READ)
require_client_update = require_permission(Permission.CLIENT_UPDATE)
require_client_delete = require_permission(Permission.CLIENT_DELETE)

# Campanhas
require_campaign_create    = require_permission(Permission.CAMPAIGN_CREATE)
require_campaign_read      = require_permission(Permission.CAMPAIGN_READ)
require_campaign_update    = require_permission(Permission.CAMPAIGN_UPDATE)
require_campaign_delete    = require_permission(Permission.CAMPAIGN_DELETE)
require_campaign_status    = require_permission(Permission.CAMPAIGN_CHANGE_STATUS)
require_campaign_media     = require_permission(Permission.CAMPAIGN_MANAGE_MEDIA)

# Mídias
require_media_upload  = require_permission(Permission.MEDIA_UPLOAD)
require_media_read    = require_permission(Permission.MEDIA_READ)
require_media_update  = require_permission(Permission.MEDIA_UPDATE)
require_media_delete  = require_permission(Permission.MEDIA_DELETE)
require_media_download = require_permission(Permission.MEDIA_DOWNLOAD)

# Inserções
require_insertion_create = require_permission(Permission.INSERTION_CREATE)
require_insertion_read   = require_permission(Permission.INSERTION_READ)
require_insertion_update = require_permission(Permission.INSERTION_UPDATE)
require_insertion_delete = require_permission(Permission.INSERTION_DELETE)
require_insertion_sync   = require_permission(Permission.INSERTION_SYNC)

# Playlists
require_playlist_create   = require_permission(Permission.PLAYLIST_CREATE)
require_playlist_read     = require_permission(Permission.PLAYLIST_READ)
require_playlist_update   = require_permission(Permission.PLAYLIST_UPDATE)
require_playlist_delete   = require_permission(Permission.PLAYLIST_DELETE)
require_playlist_items    = require_permission(Permission.PLAYLIST_MANAGE_ITEMS)
require_playlist_signed   = require_permission(Permission.PLAYLIST_GENERATE_SIGNED_URL)

# Players
require_player_create = require_permission(Permission.PLAYER_CREATE)
require_player_read   = require_permission(Permission.PLAYER_READ)
require_player_update = require_permission(Permission.PLAYER_UPDATE)
require_player_delete = require_permission(Permission.PLAYER_DELETE)


# Playlist Logs
require_playlist_log_create = require_permission(Permission.PLAYLIST_LOG_CREATE)
require_playlist_log_read   = require_permission(Permission.PLAYLIST_LOG_READ)
require_playlist_log_ack    = require_permission(Permission.PLAYLIST_LOG_ACK)
require_playlist_log_retry  = require_permission(Permission.PLAYLIST_LOG_RETRY)
require_playlist_log_delete = require_permission(Permission.PLAYLIST_LOG_DELETE)

# Usuários
require_user_create   = require_permission(Permission.USER_CREATE)
require_user_read     = require_permission(Permission.USER_READ)
require_user_update   = require_permission(Permission.USER_UPDATE)
require_user_delete   = require_permission(Permission.USER_DELETE)
require_user_role     = require_permission(Permission.USER_MANAGE_ROLE)
require_user_tokens   = require_permission(Permission.USER_MANAGE_TOKENS)

# Auditoria
require_audit_read = require_permission(Permission.AUDIT_READ)

# Webhooks
require_webhook_create = require_permission(Permission.WEBHOOK_CREATE)
require_webhook_read   = require_permission(Permission.WEBHOOK_READ)
require_webhook_update = require_permission(Permission.WEBHOOK_UPDATE)
require_webhook_delete = require_permission(Permission.WEBHOOK_DELETE)
require_webhook_test   = require_permission(Permission.WEBHOOK_TEST)

# Configurações
require_settings_read  = require_permission(Permission.SETTINGS_READ)
require_settings_update = require_permission(Permission.SETTINGS_UPDATE)


async def audit(
    db: AsyncSession,
    user: User,
    action: str,
    resource: str = None,
    resource_id: int = None,
    detail: str = None,
    request: Request = None,
) -> None:
    """Registra ação no log de auditoria."""
    ip  = request.client.host if request and request.client else None
    uid = user.id if user else None
    log = AuditLog(
        user_id=uid, action=action, resource=resource,
        resource_id=resource_id, detail=detail, ip_address=ip,
    )
    db.add(log)
