"""Router: Debts"""
from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from fastapi import Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import local_day_range, now_utc, require_venue_access

router = APIRouter(tags=["Debts"])


def _method_totals(payments: list[models.DebtPayment]) -> dict[str, float]:
    totals = {k: Decimal(0) for k in ("total", "cash", "card", "transfer")}
    for p in payments:
        totals["total"] += p.amount
        totals[p.method] += p.amount
    return {k: float(v) for k, v in totals.items()}


def _record_payment(
    db: Session, venue_id: int, customer_id: int, amount: Decimal, method: str, user: schemas.User
) -> None:
    c = db.get(models.Customer, customer_id)
    db.add(models.DebtPayment(
        venue_id=venue_id,
        customer_id=customer_id,
        customer_name=c.name if c else None,
        amount=amount,
        method=method,
        user_id=user.id,
        user_name=user.name or user.phone,
    ))


@router.get(
    "/api/venues/{venueId}/debts",
    response_model=list[schemas.Debt],
    tags=["debts"],
    summary="Qarzlar ro'yxati",
    description="Korxonadagi barcha qarzlarni qaytaradi: mijoz nomi, summa, sana, holat (unpaid/paid). status parametri bilan filtrlash.",
)
async def list_debts(
    venueId: int,
    state: str | None = Query(None, alias="status", pattern="^(open|unpaid|partial|paid)$", description="open: to'liq to'lanmaganlari"),
    customerId: int | None = None,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Debt]:
    require_venue_access(current_user, venueId)
    q = select(models.Debt).where(models.Debt.venue_id == venueId).order_by(models.Debt.id.desc())
    if state == "open":
        q = q.where(models.Debt.paid_amount < models.Debt.amount)
    elif state:
        q = q.where(models.Debt.status == state)
    if customerId is not None:
        q = q.where(models.Debt.customer_id == customerId)
    debts = page.rows(db, q)
    customers = {c.id: c for c in db.scalars(select(models.Customer).where(models.Customer.venue_id == venueId))}
    result: list[schemas.Debt] = []
    for d in debts:
        c = customers.get(d.customer_id)
        remaining = round(float(d.amount) - float(d.paid_amount), 2)
        result.append(
            schemas.Debt(
                id=d.id,
                venueId=d.venue_id,
                customerId=d.customer_id,
                customerName=c.name if c else tr("Noma'lum"),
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
    # Qulf: birdan kelgan ikki to'lovdan biri yo'qolib qolmasin
    d = db.get(models.Debt, id, with_for_update=True, populate_existing=True)
    if not d or d.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Qarz topilmadi"))
    amount = Decimal(str(payload.amount)).quantize(Decimal("0.01"), ROUND_HALF_UP)
    left = Decimal(d.amount) - Decimal(d.paid_amount)
    if amount <= 0 or amount > left:
        raise HTTPException(status_code=422, detail=tr("To'lov 0 dan katta va qarzdan ko'p bo'lmasligi kerak. Qolgan qarz: {0} so'm", left))
    d.paid_amount = Decimal(d.paid_amount) + amount
    d.status = "partial"
    if amount == left:
        d.status, d.paid_at = "paid", now_utc()
    # To'lov turi ko'rsatilmagan bo'lsa (HoReCa qarz daftari) undiruv tarixiga yozilmaydi
    if payload.method:
        _record_payment(db, venueId, d.customer_id, amount, payload.method, current_user)
    db.add(d)
    db.flush()
    db.refresh(d)
    c = db.get(models.Customer, d.customer_id)
    return schemas.Debt(
        id=d.id,
        venueId=d.venue_id,
        customerId=d.customer_id,
        customerName=c.name if c else tr("Noma'lum"),
        customerPhone=c.phone if c else None,
        orderId=d.order_id,
        amount=float(d.amount),
        paidAmount=float(d.paid_amount),
        remaining=max(round(float(d.amount) - float(d.paid_amount), 2), 0.0),
        status=d.status,  # type: ignore[arg-type]
        paidAt=d.paid_at,
        createdAt=d.created_at,
    )



@router.post(
    "/api/venues/{venueId}/customers/{customerId}/pay-debt",
    response_model=schemas.CustomerDebtPayResult,
    tags=["debts"],
    summary="Mijoz qarzini to'liq yoki qisman to'lash",
    description="To'lov mijozning faol qarzlariga eng eskisidan boshlab taqsimlanadi.",
)
async def pay_customer_debt(
    venueId: int,
    customerId: int,
    payload: schemas.CustomerDebtPayInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.CustomerDebtPayResult:
    require_venue_access(current_user, venueId)
    amount = Decimal(str(round(payload.amount, 2)))
    if amount <= 0:
        raise HTTPException(status_code=422, detail=tr("To'lov summasi 0 dan katta bo'lishi kerak"))
    debts = db.scalars(
        select(models.Debt)
        .where(
            models.Debt.venue_id == venueId,
            models.Debt.customer_id == customerId,
            models.Debt.paid_amount < models.Debt.amount,
        )
        .order_by(models.Debt.created_at, models.Debt.id)
        .with_for_update()
    ).all()
    total = sum((d.amount - d.paid_amount for d in debts), Decimal(0))
    if amount > total:
        raise HTTPException(status_code=422, detail=tr("To'lov qarzdan ko'p. Qolgan qarz: {0} so'm", total))
    left = amount
    for d in debts:
        if left <= 0:
            break
        part = min(left, d.amount - d.paid_amount)
        d.paid_amount += part
        left -= part
        if d.paid_amount >= d.amount:
            d.status = "paid"
            d.paid_at = now_utc()
        else:
            d.status = "partial"
    _record_payment(db, venueId, customerId, amount, payload.method, current_user)
    db.commit()
    return schemas.CustomerDebtPayResult(paid=float(amount), remaining=float(total - amount))


@router.get(
    "/api/venues/{venueId}/debt-payments",
    response_model=schemas.DebtCollections,
    tags=["debts"],
    summary="Qarz undiruvi",
    description="Tanlangan kunlarda undirilgan qarzlar: har bir to'lov va kassirlar kesimida jami.",
)
async def list_debt_payments(
    venueId: int,
    start: date = Query(..., description="Boshlanish sanasi, YYYY-MM-DD"),
    end: date | None = Query(None, description="Tugash sanasi (shu kun ham kiradi)"),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.DebtCollections:
    require_venue_access(current_user, venueId)
    begin, finish = local_day_range(start, end)
    rows = db.execute(
        select(models.DebtPayment, models.Customer)
        .outerjoin(models.Customer, models.Customer.id == models.DebtPayment.customer_id)
        .where(
            models.DebtPayment.venue_id == venueId,
            models.DebtPayment.method.is_not(None),
            models.DebtPayment.created_at >= begin,
            models.DebtPayment.created_at < finish,
        )
        .order_by(models.DebtPayment.created_at.desc(), models.DebtPayment.id.desc())
    ).all()
    collectors: dict[int | None, list[models.DebtPayment]] = {}
    for p, _ in rows:
        collectors.setdefault(p.user_id, []).append(p)
    items = [
        # Eng yangi to'lovdagi ism olinadi (hodim ismi o'zgargan bo'lishi mumkin)
        schemas.DebtCollector(userId=uid, userName=ps[0].user_name, count=len(ps), **_method_totals(ps))
        for uid, ps in collectors.items()
    ]
    return schemas.DebtCollections(
        **_method_totals([p for p, _ in rows]),
        count=len(rows),
        collectors=sorted(items, key=lambda c: -c.total),
        payments=[
            schemas.DebtPayment(
                id=p.id,
                customerId=p.customer_id,
                customerName=(c.name if c else p.customer_name) or tr("Noma'lum"),
                customerPhone=c.phone if c else None,
                amount=float(p.amount),
                method=p.method,
                userId=p.user_id,
                userName=p.user_name,
                createdAt=p.created_at,
            )
            for p, c in rows
        ],
    )
