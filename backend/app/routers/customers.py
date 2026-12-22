"""Router: Customers"""
from __future__ import annotations


from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..db import get_db
from ..helpers import require_venue_access

router = APIRouter(tags=["Customers"])


@router.get(
    "/api/venues/{venueId}/customers",
    response_model=list[schemas.Customer],
    tags=["customers"],
    summary="Mijozlar ro'yxati",
    description="Korxonadagi barcha doimiy mijozlar ro'yxati. Qidirish (search) parametri bilan ism yoki telefon bo'yicha filtrlash mumkin.",
)
async def list_customers(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Customer]:
    require_venue_access(current_user, venueId)
    customers = db.scalars(select(models.Customer).where(models.Customer.venue_id == venueId)).all()
    result: list[schemas.Customer] = []
    for c in customers:
        debt_sum = db.scalar(
            select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(
                models.Debt.venue_id == venueId, models.Debt.customer_id == c.id
            )
        )
        result.append(
            schemas.Customer(
                id=c.id,
                venueId=c.venue_id,
                name=c.name,
                phone=c.phone,
                totalDebt=float(debt_sum or 0),
                createdAt=c.created_at,
            )
        )
    return result


@router.post(
    "/api/venues/{venueId}/customers",
    response_model=schemas.Customer,
    status_code=status.HTTP_201_CREATED,
    tags=["customers"],
    summary="Yangi mijoz qo'shish",
    description="Yangi doimiy mijoz yaratish: ism, telefon, manzil, izoh.",
)
async def create_customer(
    venueId: int,
    payload: schemas.CustomerInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Customer:
    require_venue_access(current_user, venueId)
    c = models.Customer(venue_id=venueId, name=payload.name, phone=payload.phone)
    db.add(c)
    db.flush()
    db.refresh(c)
    return schemas.Customer(
        id=c.id,
        venueId=c.venue_id,
        name=c.name,
        phone=c.phone,
        totalDebt=0.0,
        createdAt=c.created_at,
    )


@router.get(
    "/api/venues/{venueId}/customers/{id}",
    response_model=schemas.Customer,
    tags=["customers"],
    summary="Mijoz tafsilotlari",
    description="Bitta mijozning to'liq ma'lumotlari va uning buyurtmalar tarixi.",
)
async def get_customer(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Customer:
    require_venue_access(current_user, venueId)
    c = db.get(models.Customer, id)
    if not c or c.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Customer not found")
    debt_sum = db.scalar(
        select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(
            models.Debt.venue_id == venueId, models.Debt.customer_id == c.id
        )
    )
    return schemas.Customer(
        id=c.id,
        venueId=c.venue_id,
        name=c.name,
        phone=c.phone,
        totalDebt=float(debt_sum or 0),
        createdAt=c.created_at,
    )

