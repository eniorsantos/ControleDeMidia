"""
Router de Autenticação

POST  /auth/login       Login — retorna access + refresh token
POST  /auth/refresh     Renova access token com refresh token
POST  /auth/logout      Revoga o refresh token atual
POST  /auth/logout-all  Revoga todos os tokens do usuário
GET   /auth/me          Perfil do usuário autenticado
PATCH /auth/me          Atualizar próprio perfil (nome, senha)
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import User, RefreshToken
from app.schemas import (
    TokenResponse, RefreshRequest, UserResponse, UserUpdateMe, MessageResponse,
)
from app.services.auth_service import (
    authenticate_user, create_access_token, create_refresh_token_str,
    save_refresh_token, get_valid_refresh_token, revoke_refresh_token,
    revoke_all_user_tokens, get_user_by_id, hash_password, verify_password,
)
from app.services.deps import get_current_user, audit
from app.services.metrics import auth_logins_total, auth_refresh_total

router = APIRouter(prefix="/auth", tags=["Autenticação"])


def _user_to_dict(user: User) -> dict:
    """
    Converte User em dict de valores primitivos DENTRO da sessão async.
    Evita o PendingRollbackError causado por acesso lazy fora do contexto.
    """
    return {
        "id":            user.id,
        "name":          user.name,
        "email":         user.email,
        "role":          user.role,
        "agency_id":     user.agency_id,
        "is_active":     user.is_active,
        "avatar_url":    user.avatar_url,
        "last_login_at": user.last_login_at,
        "created_at":    user.created_at,
        "updated_at":    user.updated_at,
    }


# ─────────────────────────────────────────────
# LOGIN
# ─────────────────────────────────────────────

@router.post("/login", response_model=TokenResponse, summary="Login")
async def login(
    request: Request,
    form: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
):
    user = await authenticate_user(db, form.username, form.password)
    if not user:
        auth_logins_total.labels(result="failure").inc()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha incorretos.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Lê todos os valores ANTES de qualquer commit/flush adicional
    user_id    = user.id
    user_email = user.email
    user_role  = user.role.value if hasattr(user.role, "value") else str(user.role)
    agency_id  = user.agency_id
    user_dict  = _user_to_dict(user)

    # Atualiza last_login
    user.last_login_at = datetime.now(timezone.utc)

    # Gera tokens
    access_token  = create_access_token(user_id, user_email, user_role, agency_id)
    refresh_token = create_refresh_token_str()

    await save_refresh_token(
        db, user_id, refresh_token,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )

    await audit(db, user, "login", request=request)

    # Métrica de login bem-sucedido
    auth_logins_total.labels(result="success").inc()

    # Monta resposta com dict primitivo — sem depender de lazy-load pós-sessão
    user_dict["last_login_at"] = user.last_login_at  # atualizado acima

    return {
        "access_token":  access_token,
        "refresh_token": refresh_token,
        "token_type":    "bearer",
        "expires_in":    settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user":          UserResponse.model_validate(user_dict),
    }


# ─────────────────────────────────────────────
# REFRESH TOKEN
# ─────────────────────────────────────────────

@router.post("/refresh", response_model=TokenResponse, summary="Renovar access token")
async def refresh_token_endpoint(
    payload: RefreshRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rt = await get_valid_refresh_token(db, payload.refresh_token)
    if not rt:
        auth_refresh_total.labels(result="failure").inc()
        raise HTTPException(status_code=401, detail="Refresh token inválido ou expirado.")

    user = await get_user_by_id(db, rt.user_id)
    if not user or not user.is_active:
        auth_refresh_total.labels(result="failure").inc()
        raise HTTPException(status_code=401, detail="Usuário inativo.")

    user_id    = user.id
    user_email = user.email
    user_role  = user.role.value if hasattr(user.role, "value") else str(user.role)
    agency_id  = user.agency_id
    user_dict  = _user_to_dict(user)

    # Rotação: revoga o atual, emite novo
    rt.revoked = True
    new_refresh = create_refresh_token_str()
    await save_refresh_token(
        db, user_id, new_refresh,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )

    access_token = create_access_token(user_id, user_email, user_role, agency_id)

    # Métrica de refresh bem-sucedido
    auth_refresh_total.labels(result="success").inc()

    return {
        "access_token":  access_token,
        "refresh_token": new_refresh,
        "token_type":    "bearer",
        "expires_in":    settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user":          UserResponse.model_validate(user_dict),
    }


# ─────────────────────────────────────────────
# LOGOUT
# ─────────────────────────────────────────────

@router.post("/logout", response_model=MessageResponse, summary="Logout")
async def logout(
    payload: RefreshRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await revoke_refresh_token(db, payload.refresh_token)
    await audit(db, current_user, "logout", request=request)
    return {"message": "Logout realizado com sucesso."}


@router.post("/logout-all", response_model=MessageResponse, summary="Logout em todos os dispositivos")
async def logout_all(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await revoke_all_user_tokens(db, current_user.id)
    await audit(db, current_user, "logout_all", request=request)
    return {"message": f"Todos os tokens revogados para {current_user.email}."}


# ─────────────────────────────────────────────
# PERFIL DO USUÁRIO ATUAL
# ─────────────────────────────────────────────

@router.get("/me", response_model=UserResponse, summary="Meu perfil")
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Re-busca o usuário dentro da sessão ativa para garantir dados frescos
    user = await get_user_by_id(db, current_user.id)
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    return UserResponse.model_validate(_user_to_dict(user))


@router.patch("/me", response_model=UserResponse, summary="Atualizar meu perfil")
async def update_me(
    payload: UserUpdateMe,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Re-busca dentro da sessão
    user = await get_user_by_id(db, current_user.id)
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")

    if payload.name:
        user.name = payload.name.strip()

    if payload.avatar_url is not None:
        user.avatar_url = payload.avatar_url or None

    if payload.new_password:
        if not payload.current_password:
            raise HTTPException(status_code=400, detail="Informe a senha atual para alterá-la.")
        if not verify_password(payload.current_password, user.hashed_password):
            raise HTTPException(status_code=400, detail="Senha atual incorreta.")
        if len(payload.new_password) < 8:
            raise HTTPException(status_code=400, detail="Nova senha deve ter ao menos 8 caracteres.")
        user.hashed_password = hash_password(payload.new_password)

    await db.flush()
    return UserResponse.model_validate(_user_to_dict(user))


# import settings para usar em expires_in
from app.config import settings
