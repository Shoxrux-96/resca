"""Router: Debts"""
from __future__ import annotations


from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..db import get_db
from ..helpers import now_utc, require_venue_access

router = APIRouter(tags=["Debts"])


@router.get(
    "/api/venues/{venueId}/debts",
    response_model=list[schemas.Debt],
    tags=["debts"],
    summary="Qarzlar ro'yxati",
    description="Korxonadagi barcha qarzlarni qaytaradi: mijoz nomi, summa, sana, holat (unpaid/paid). status parametri bilan filtrlash.",
)
async def list_debts(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Debt]:
    require_venue_access(current_user, venueId)
    debts = db.scalars(select(models.Debt).where(models.Debt.venue_id == venueId).order_by(models.Debt.id.desc())).all()
    result: list[schemas.Debt] = []
    for d in debts:
        c = db.get(models.Customer, d.customer_id)
        remaining = float(d.amount) - float(d.paid_amount)
        result.append(
            schemas.Debt(
                id=d.id,
                venueId=d.venue_id,
                customerId=d.customer_id,
                customerName=c.name if c else "Unknown",
                customerPhone=c.phone if c else None,
                orderId=d.order_id,
                amount=float(d.amount),
                paidAmount=float(d.paid_amount),
                remaining=remaining,
                status=d.status,  # type: ignore[arg-type]
                paidAt=d.paid_at,
                createdAt=d.created_at,
            )
        )
    return result


@router.patch(
    "/api/venues/{venueId}/debts/{id}/pay",
    response_model=schemas.Debt,
    tags=["debts"],
    summary="Qarzni to'lash",
    description="Mijoz qarzini to'langan deb belgilash. To'lov summasi va turi kiritiladi.",
)
async def pay_debt(
    venueId: int,
    id: int,
    payload: schemas.DebtPayInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Debt:
    require_venue_access(current_user, venueId)
    d = db.get(models.Debt, id)
    if not d or d.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Debt not found")
    new_paid = float(d.paid_amount) + payload.amount
    remaining = max(float(d.amount) - new_paid, 0.0)
    if remaining <= 0:
        d.status = "paid"
        d.paid_at = now_utc()
        d.paid_amount = float(d.amount)
    elif new_paid <= 0:
        d.status = "unpaid"
        d.paid_amount = 0
    else:
        d.status = "partial"
        d.paid_amount = new_paid
    db.add(d)
    db.flush()
    db.refresh(d)
    c = db.get(models.Customer, d.customer_id)
    return schemas.Debt(
        id=d.id,
        venueId=d.venue_id,
        customerId=d.customer_id,
        customerName=c.name if c else "Unknown",
        customerPhone=c.phone if c else None,
        orderId=d.order_id,
        amount=float(d.amount),
        paidAmount=float(d.paid_amount),
        remaining=max(float(d.amount) - float(d.paid_amount), 0.0),
        status=d.status,  # type: ignore[arg-type]
        paidAt=d.paid_at,
        createdAt=d.created_at,
    )

