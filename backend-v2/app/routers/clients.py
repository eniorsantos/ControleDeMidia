from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from sqlalchemy.orm import selectinload
from typing import Optional
from app.database import get_db
from app.models import Client as ClientModel, Agency as AgencyModel
from app.schemas import ClientCreate, ClientUpdate, ClientResponse, ClientWithAgency, PaginatedResponse, MessageResponse
from app.services.deps import (
    require_client_create, require_client_read, require_client_update, require_client_delete,
)

router = APIRouter(prefix="/clients", tags=["Clientes"])

@router.post("/", response_model=ClientResponse, status_code=201,
             dependencies=[Depends(require_client_create)])
async def create_client(payload: ClientCreate, db: AsyncSession = Depends(get_db)):
    if not await db.get(AgencyModel, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")
    client = ClientModel(**payload.model_dump())
    db.add(client); await db.flush(); await db.refresh(client)
    return client

@router.get("/", response_model=PaginatedResponse, dependencies=[Depends(require_client_read)])
async def list_clients(
    page: int = Query(1, ge=1), per_page: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None), agency_id: Optional[int] = Query(None),
    is_active: Optional[bool] = Query(None), db: AsyncSession = Depends(get_db),
):
    q = select(ClientModel); cq = select(func.count()).select_from(ClientModel)
    filters = []
    if search: filters.append(ClientModel.name.ilike(f"%{search}%") | ClientModel.contact.ilike(f"%{search}%"))
    if agency_id: filters.append(ClientModel.agency_id == agency_id)
    if is_active is not None: filters.append(ClientModel.is_active == is_active)
    if filters: q = q.where(and_(*filters)); cq = cq.where(and_(*filters))
    total = (await db.execute(cq)).scalar()
    rows = (await db.execute(q.offset((page-1)*per_page).limit(per_page).order_by(ClientModel.name))).scalars().all()
    return {"total": total, "page": page, "per_page": per_page, "pages": -(-total//per_page),
            "items": [ClientResponse.model_validate(c) for c in rows]}

@router.get("/{client_id}", response_model=ClientWithAgency, dependencies=[Depends(require_client_read)])
async def get_client(client_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ClientModel).options(selectinload(ClientModel.agency)).where(ClientModel.id == client_id))
    client = result.scalar_one_or_none()
    if not client: raise HTTPException(status_code=404, detail="Cliente não encontrado.")
    return client

@router.patch("/{client_id}", response_model=ClientResponse, dependencies=[Depends(require_client_update)])
async def update_client(client_id: int, payload: ClientUpdate, db: AsyncSession = Depends(get_db)):
    client = (await db.execute(select(ClientModel).where(ClientModel.id == client_id))).scalar_one_or_none()
    if not client: raise HTTPException(status_code=404, detail="Cliente não encontrado.")
    if payload.agency_id and not await db.get(AgencyModel, payload.agency_id):
        raise HTTPException(status_code=404, detail="Agência não encontrada.")
    for k, v in payload.model_dump(exclude_unset=True).items(): setattr(client, k, v)
    await db.flush(); await db.refresh(client)
    return client

@router.delete("/{client_id}", response_model=MessageResponse, dependencies=[Depends(require_client_delete)])
async def delete_client(client_id: int, db: AsyncSession = Depends(get_db)):
    client = (await db.execute(select(ClientModel).where(ClientModel.id == client_id))).scalar_one_or_none()
    if not client: raise HTTPException(status_code=404, detail="Cliente não encontrado.")
    await db.delete(client)
    return {"message": f"Cliente '{client.name}' removido."}
