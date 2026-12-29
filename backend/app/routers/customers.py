"""Router: Customers"""
from __future__ import annotations


from fastapi import Depends, HTTPException, Response, status, Query
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..paging import Page, matches
from ..routing import APIRouter
from ..db import get_db
from ..helpers import clean_phone, require_venue_access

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
    search: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Customer]:
    require_venue_access(current_user, venueId)
    q = select(models.Customer).where(models.Customer.venue_id == venueId).order_by(models.Customer.id)
    found = matches(search, models.Customer.name, models.Customer.phone)
    if found is not None:
        q = q.where(found)
    customers = page.rows(db, q)
    debt = models.Debt
    owed = dict(db.execute(select(debt.customer_id, func.sum(debt.amount - debt.paid_amount))
                           .where(debt.venue_id == venueId).group_by(debt.customer_id)).tuples().all())
    result: list[schemas.Customer] = []
    for c in customers:
        result.append(
            schemas.Customer(
                id=c.id,
                venueId=c.venue_id,
                name=c.name,
                phone=c.phone,
                address=c.address,
                notes=c.notes,
                totalDebt=float(owed.get(c.id, 0)),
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
    phone = clean_phone(payload.phone)
    # Bitta odam ikki marta yozilsa, qarzi ham ikkiga bo'linib ketadi
    if phone and (same := db.scalar(select(models.Customer).where(
            models.Customer.venue_id == venueId, models.Customer.phone.in_([phone, phone.removeprefix("+998")])).limit(1))):
        raise HTTPException(status_code=409, detail=tr("Bu raqam bilan mijoz bor: {0}. Uni ro'yxatdan tanlang", same.name))
    c = models.Customer(
        venue_id=venueId, name=payload.name, phone=phone,
        address=payload.address or None, notes=payload.notes or None,
    )
    db.add(c)
    db.flush()
    db.refresh(c)
    return schemas.Customer(
        id=c.id,
        venueId=c.venue_id,
        name=c.name,
        phone=c.phone,
        address=c.address,
        notes=c.notes,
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
        raise HTTPException(status_code=404, detail=tr("Mijoz topilmadi"))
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
        address=c.address,
        notes=c.notes,
        totalDebt=float(debt_sum or 0),
        createdAt=c.created_at,
    )



@router.put(
    "/api/venues/{venueId}/customers/{id}",
    response_model=schemas.Customer,
    tags=["customers"],
    summary="Mijozni tahrirlash",
)
async def update_customer(
    venueId: int,
    id: int,
    payload: schemas.CustomerInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Customer:
    require_venue_access(current_user, venueId)
    c = db.get(models.Customer, id)
    if not c or c.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Mijoz topilmadi"))
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail=tr("Mijoz ismini kiriting"))
    c.name = name
    c.phone = clean_phone(payload.phone)
    c.address = payload.address or None
    c.notes = payload.notes or None
    db.commit()
    return await get_customer(venueId, id, db, current_user)


@router.delete(
    "/api/venues/{venueId}/customers/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    tags=["customers"],
    summary="Mijozni o'chirish",
    description="To'lanmagan qarzi bor mijoz o'chirilmaydi.",
)
async def delete_customer(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    c = db.get(models.Customer, id)
    if not c or c.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Mijoz topilmadi"))
    has_debt = db.scalar(
        select(models.Debt.id).where(
            models.Debt.venue_id == venueId,
            models.Debt.customer_id == id,
            models.Debt.paid_amount < models.Debt.amount,
        ).limit(1)
    )
    if has_debt:
        raise HTTPException(status_code=409, detail=tr("Mijozning to'lanmagan qarzi bor. Avval qarzni yoping."))
    db.delete(c)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
