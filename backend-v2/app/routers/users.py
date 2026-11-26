"""
Router de Usuários — gerenciamento pelo admin.
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from typing import Optional

from app.database import get_db
from app.models import User, UserRole, RefreshToken, AuditLog, Agency
from app.schemas import (
    UserCreate, UserUpdate, UserResponse, UserListResponse,
    AuditLogResponse, PaginatedResponse, MessageResponse,
)
from app.services.auth_service import hash_password, get_user_by_email, revoke_all_user_tokens
from app.services.deps import get_current_user, require_admin, require_superadmin, require_user_create, require_user_read, require_user_update, require_user_delete, require_user_role, require_user_tokens, require_audit_read

router = APIRouter(tags=["Usuários"])


def _role_val(r) -> str:
    """Extrai o valor string de um enum UserRole ou string."""
    return r.value if hasattr(r, "value") else str(r)


def _user_dict(u: User) -> dict:
    """Converte User em dict primitivo dentro da sessão."""
    return {
        "id": u.id, "name": u.name, "email": u.email,
        "role": u.role, "agency_id": u.agency_id, "is_active": u.is_active,
        "avatar_url": u.avatar_url, "last_login_at": u.last_login_at,
        "created_at": u.created_at, "updated_at": u.updated_at,
    }


# ── Listar usuários ───────────────────────────────────────────

@router.get("/users/", response_model=PaginatedResponse,
            summary="Listar usuários",
            dependencies=[Depends(require_user_read)])
async def list_users(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    agency_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q  = select(User)
    cq = select(func.count()).select_from(User)
    filters = []
    if search:
        filters.append(User.name.ilike(f"%{search}%") | User.email.ilike(f"%{search}%"))
    if role:
        filters.append(User.role == role)
    if is_active is not None:
        filters.append(User.is_active == is_active)
    if agency_id:
        filters.append(User.agency_id == agency_id)
    if filters:
        q  = q.where(and_(*filters))
        cq = cq.where(and_(*filters))
    total  = (await db.execute(cq)).scalar()
    offset = (page - 1) * per_page
    rows   = (await db.execute(q.offset(offset).limit(per_page).order_by(User.name))).scalars().all()
    return {
        "total": total, "page": page, "per_page": per_page,
        "pages": -(-total // per_page),
        "items": [UserListResponse.model_validate(_user_dict(u)) for u in rows],
    }


# ── Criar usuário ─────────────────────────────────────────────

@router.post("/users/", response_model=UserResponse,
             status_code=status.HTTP_201_CREATED,
             summary="Criar usuário",
             dependencies=[Depends(require_user_create)])
async def create_user(
    payload: UserCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    curr_role = _role_val(current_user.role)
    new_role  = _role_val(payload.role)

    if new_role == "superadmin" and curr_role != "superadmin":
        raise HTTPException(status_code=403, detail="Apenas superadmin pode criar outro superadmin.")
    if await get_user_by_email(db, payload.email):
        raise HTTPException(status_code=400, detail="E-mail já cadastrado.")
    if payload.agency_id and not await db.get(Agency, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Senha deve ter ao menos 8 caracteres.")

    user = User(
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        hashed_password=hash_password(payload.password),
        role=payload.role,
        agency_id=payload.agency_id,
        is_active=payload.is_active,
    )
    db.add(user)
    await db.flush()
    return UserResponse.model_validate(_user_dict(user))


# ── Detalhar usuário ──────────────────────────────────────────

@router.get("/users/{user_id}", response_model=UserResponse,
            summary="Detalhar usuário",
            dependencies=[Depends(require_user_read)])
async def get_user(user_id: int, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    return UserResponse.model_validate(_user_dict(user))


# ── Atualizar usuário ─────────────────────────────────────────

@router.patch("/users/{user_id}", response_model=UserResponse,
              summary="Atualizar usuário",
              dependencies=[Depends(require_user_update)])
async def update_user(
    user_id: int,
    payload: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")

    curr_role = _role_val(current_user.role)
    if payload.role and _role_val(payload.role) == "superadmin" and curr_role != "superadmin":
        raise HTTPException(status_code=403, detail="Apenas superadmin pode promover a superadmin.")
    if user_id == current_user.id and payload.role and _role_val(payload.role) != curr_role:
        raise HTTPException(status_code=400, detail="Você não pode alterar o próprio papel.")
    if payload.agency_id and not await db.get(Agency, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")

    data = payload.model_dump(exclude_unset=True)
    if "password" in data:
        if len(data["password"]) < 8:
            raise HTTPException(status_code=400, detail="Senha deve ter ao menos 8 caracteres.")
        data["hashed_password"] = hash_password(data.pop("password"))
    else:
        data.pop("password", None)

    for k, v in data.items():
        setattr(user, k, v)

    await db.flush()
    return UserResponse.model_validate(_user_dict(user))


# ── Alterar papel ─────────────────────────────────────────────

@router.patch("/users/{user_id}/role", response_model=UserResponse,
              summary="Alterar papel do usuário",
              dependencies=[Depends(require_user_role)])
async def change_role(
    user_id: int,
    new_role: UserRole,
    db: AsyncSession = Depends(get_db),
):
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Você não pode alterar o próprio papel.")
    user.role = new_role
    await db.flush()
    return UserResponse.model_validate(_user_dict(user))


# ── Ativar/desativar ──────────────────────────────────────────

@router.patch("/users/{user_id}/activate", response_model=UserResponse,
              summary="Ativar ou desativar usuário",
              dependencies=[Depends(require_user_update)])
async def toggle_active(
    user_id: int,
    is_active: bool,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Você não pode desativar a própria conta.")
    user.is_active = is_active
    if not is_active:
        await revoke_all_user_tokens(db, user_id)
    await db.flush()
    return UserResponse.model_validate(_user_dict(user))


# ── Remover usuário ───────────────────────────────────────────

@router.delete("/users/{user_id}", response_model=MessageResponse,
               summary="Remover usuário permanentemente",
               dependencies=[Depends(require_user_delete)])
async def delete_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
):
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Usuário não encontrado.")
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Você não pode remover a própria conta.")
    email = user.email
    await db.delete(user)
    return {"message": f"Usuário '{email}' removido permanentemente."}


# ── Tokens do usuário ─────────────────────────────────────────

@router.get("/users/{user_id}/tokens",
            summary="Listar refresh tokens ativos",
            dependencies=[Depends(require_user_tokens)])
async def list_tokens(user_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked == False)  # noqa
        .order_by(RefreshToken.created_at.desc())
    )
    return [
        {"id": t.id, "created_at": t.created_at, "expires_at": t.expires_at,
         "user_agent": t.user_agent, "ip_address": t.ip_address}
        for t in result.scalars().all()
    ]


@router.delete("/users/{user_id}/tokens", response_model=MessageResponse,
               summary="Revogar todos os tokens",
               dependencies=[Depends(require_user_tokens)])
async def revoke_tokens(user_id: int, db: AsyncSession = Depends(get_db)):
    await revoke_all_user_tokens(db, user_id)
    return {"message": "Todos os tokens foram revogados."}


# ── Audit log ─────────────────────────────────────────────────

@router.get("/audit-logs/", response_model=PaginatedResponse,
            summary="Log de auditoria",
            dependencies=[Depends(require_audit_read)])
async def list_audit(
    page: int = Query(1, ge=1), per_page: int = Query(50, ge=1, le=100),
    user_id: Optional[int] = Query(None),
    action: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q  = select(AuditLog)
    cq = select(func.count()).select_from(AuditLog)
    filters = []
    if user_id:
        filters.append(AuditLog.user_id == user_id)
    if action:
        filters.append(AuditLog.action.ilike(f"%{action}%"))
    if filters:
        q  = q.where(and_(*filters))
        cq = cq.where(and_(*filters))
    total  = (await db.execute(cq)).scalar()
    offset = (page - 1) * per_page
    rows   = (await db.execute(
        q.offset(offset).limit(per_page).order_by(AuditLog.created_at.desc())
    )).scalars().all()
    return {
        "total": total, "page": page, "per_page": per_page,
        "pages": -(-total // per_page),
        "items": [AuditLogResponse.model_validate({
            "id": r.id, "user_id": r.user_id, "action": r.action,
            "resource": r.resource, "resource_id": r.resource_id,
            "detail": r.detail, "ip_address": r.ip_address, "created_at": r.created_at,
        }) for r in rows],
    }
