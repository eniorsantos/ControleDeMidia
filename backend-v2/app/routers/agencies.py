from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from sqlalchemy.orm import selectinload
from typing import Optional

from app.database import get_db
from app.models import Agency as AgencyModel
from app.schemas import AgencyCreate, AgencyUpdate, AgencyResponse, AgencyWithClients, PaginatedResponse, MessageResponse
from app.services.deps import (
    require_agency_create, require_agency_read, require_agency_update, require_agency_delete,
    require_agency_manage_users,
)

router = APIRouter(prefix="/agencies", tags=["Agências"])


@router.post("/", response_model=AgencyResponse, status_code=status.HTTP_201_CREATED,
             summary="Criar agência", dependencies=[Depends(require_agency_create)])
async def create_agency(payload: AgencyCreate, db: AsyncSession = Depends(get_db)):
    if (await db.execute(select(AgencyModel).where(AgencyModel.name == payload.name))).scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Já existe uma agência com este nome.")
    agency = AgencyModel(**payload.model_dump())
    db.add(agency)
    await db.flush()
    await db.refresh(agency)
    return agency


@router.get("/", response_model=PaginatedResponse, summary="Listar agências",
            dependencies=[Depends(require_agency_read)])
async def list_agencies(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None), is_active: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    q = select(AgencyModel); cq = select(func.count()).select_from(AgencyModel)
    filters = []
    if search: filters.append(AgencyModel.name.ilike(f"%{search}%"))
    if is_active is not None: filters.append(AgencyModel.is_active == is_active)
    if filters: q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(AgencyModel.name))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [AgencyResponse.model_validate(a) for a in rows]}


@router.get("/{agency_id}", response_model=AgencyWithClients, summary="Detalhar agência",
            dependencies=[Depends(require_agency_read)])
async def get_agency(agency_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(AgencyModel).options(selectinload(AgencyModel.clients)).where(AgencyModel.id == agency_id))
    agency = result.scalar_one_or_none()
    if not agency: raise HTTPException(status_code=404, detail="Agência não encontrada.")
    return agency


@router.patch("/{agency_id}", response_model=AgencyResponse, summary="Atualizar agência",
              dependencies=[Depends(require_agency_update)])
async def update_agency(agency_id: int, payload: AgencyUpdate, db: AsyncSession = Depends(get_db)):
    agency = (await db.execute(select(AgencyModel).where(AgencyModel.id == agency_id))).scalar_one_or_none()
    if not agency: raise HTTPException(status_code=404, detail="Agência não encontrada.")
    for k, v in payload.model_dump(exclude_unset=True).items(): setattr(agency, k, v)
    await db.flush(); await db.refresh(agency)
    return agency


@router.delete("/{agency_id}", response_model=MessageResponse, summary="Remover agência",
               dependencies=[Depends(require_agency_delete)])
async def delete_agency(agency_id: int, db: AsyncSession = Depends(get_db)):
    agency = (await db.execute(select(AgencyModel).where(AgencyModel.id == agency_id))).scalar_one_or_none()
    if not agency: raise HTTPException(status_code=404, detail="Agência não encontrada.")
    await db.delete(agency)
    return {"message": f"Agência '{agency.name}' removida com sucesso."}
