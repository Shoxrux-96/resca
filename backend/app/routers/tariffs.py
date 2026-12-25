"""Router: Tariffs & Subscriptions"""
from __future__ import annotations

from typing import Optional

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import now_utc, require_venue_access

router = APIRouter(tags=["Tariffs & Subscriptions"])


@router.get("/api/tariff-plans", response_model=list[schemas.TariffPlan], tags=["tariff"],
    summary="Tarif rejalar ro'yxati",
    description="Barcha mavjud tarif rejalar: nomi, narxi, davri, yo'nalishi (horeca/retail/all), xususiyatlari. vertical parametri bilan filtrlash.",
)
async def list_tariff_plans(
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner", "admin", "shop_admin")),
    vertical: Optional[str] = None,
) -> list[schemas.TariffPlan]:
    q = select(models.TariffPlan).order_by(models.TariffPlan.monthly_price)
    if vertical:
        q = q.where(models.TariffPlan.vertical == vertical)
    if current_user.role != "owner":
        q = q.where(models.TariffPlan.is_active.is_(True))
    plans = db.scalars(q).all()
    return [plan_to_schema(p) for p in plans]


@router.post("/api/tariff-plans", response_model=schemas.TariffPlan, tags=["tariff"], status_code=201,
    summary="Yangi tarif reja yaratish",
    description="Yangi tarif reja yaratish. Faqat owner roli.",
)
async def create_tariff_plan(
    payload: schemas.TariffPlanInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.TariffPlan:
    p = models.TariffPlan(
        name=payload.name,
        description=payload.description,
        monthly_price=payload.monthlyPrice,
        yearly_price=payload.yearlyPrice,
        max_products=payload.maxProducts,
        max_staff=payload.maxStaff,
        features_json=payload.featuresJson,
        vertical=payload.vertical,
        trial_days=payload.trialDays,
        is_active=payload.isActive,
    )
    db.add(p)
    db.flush()
    db.refresh(p)
    return plan_to_schema(p)


@router.patch("/api/tariff-plans/{plan_id}", response_model=schemas.TariffPlan, tags=["tariff"],
    summary="Tarif rejani yangilash",
    description="Tarif reja narxi, nomi yoki xususiyatlarini yangilash.",
)
async def update_tariff_plan(
    plan_id: int,
    payload: schemas.TariffPlanInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.TariffPlan:
    p = db.get(models.TariffPlan, plan_id)
    if not p:
        raise HTTPException(404, "Tariff plan not found")
    p.name = payload.name
    p.description = payload.description
    p.monthly_price = payload.monthlyPrice
    p.yearly_price = payload.yearlyPrice
    p.max_products = payload.maxProducts
    p.max_staff = payload.maxStaff
    p.features_json = payload.featuresJson
    p.trial_days = payload.trialDays
    p.is_active = payload.isActive
    db.flush()
    db.refresh(p)
    return plan_to_schema(p)


@router.delete("/api/tariff-plans/{plan_id}", status_code=204, tags=["tariff"], response_model=None,
    summary="Tarif rejani o'chirish",
    description="Tarif rejani o'chirish. Faol obunalari bor reja o'chirilmaydi.",
)
async def delete_tariff_plan(
    plan_id: int,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> None:
    p = db.get(models.TariffPlan, plan_id)
    if not p:
        raise HTTPException(404, "Tariff plan not found")
    # Unlink subscriptions
    subs = db.scalars(select(models.VenueSubscription).where(models.VenueSubscription.tariff_plan_id == plan_id)).all()
    for s in subs:
        s.status = "cancelled"
    db.delete(p)
    db.flush()


# ─── Venue Subscriptions ───


@router.get("/api/subscriptions", response_model=list[schemas.VenueSubscriptionSchema], tags=["subscriptions"],
    summary="Obunalar ro'yxati",
    description="Barcha korxonalar obunalari: tarif reja, boshlash/tugash sanasi, holat.",
)
async def list_subscriptions(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> list[schemas.VenueSubscriptionSchema]:
    subs = db.scalars(select(models.VenueSubscription).order_by(models.VenueSubscription.created_at.desc())).all()
    result: list[schemas.VenueSubscriptionSchema] = []
    for s in subs:
        venue = db.get(models.Venue, s.venue_id)
        plan = db.get(models.TariffPlan, s.tariff_plan_id)
        result.append(schemas.VenueSubscriptionSchema(
            id=s.id,
            venueId=s.venue_id,
            tariffPlanId=s.tariff_plan_id,
            startDate=s.start_date,
            endDate=s.end_date,
            status=s.status,
            billingCycle=s.billing_cycle,
            autoRenew=s.auto_renew,
            createdAt=s.created_at,
            updatedAt=s.updated_at,
            tariffPlan=plan_to_schema(plan) if plan else None,
            venueName=venue.name if venue else None,
        ))
    return result


@router.get("/api/venues/{venue_id}/subscription", response_model=schemas.VenueSubscriptionSchema | None, tags=["subscriptions"],
    summary="Korxona obunasi",
    description="Berilgan korxonaning joriy obuna ma'lumotlari: tarif reja, qolgan kunlar, holat.",
)
async def get_venue_subscription(
    venue_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.VenueSubscriptionSchema | None:
    require_venue_access(current_user, venue_id)
    s = db.scalar(
        select(models.VenueSubscription).where(
            models.VenueSubscription.venue_id == venue_id,
            models.VenueSubscription.status == "active",
        ).limit(1)
    )
    if not s:
        return None
    plan = db.get(models.TariffPlan, s.tariff_plan_id)
    venue = db.get(models.Venue, s.venue_id)
    return schemas.VenueSubscriptionSchema(
        id=s.id,
        venueId=s.venue_id,
        tariffPlanId=s.tariff_plan_id,
        startDate=s.start_date,
        endDate=s.end_date,
        status=s.status,
        billingCycle=s.billing_cycle,
        autoRenew=s.auto_renew,
        createdAt=s.created_at,
        updatedAt=s.updated_at,
        tariffPlan=plan_to_schema(plan) if plan else None,
        venueName=venue.name if venue else None,
    )


@router.post("/api/venues/{venue_id}/subscription", response_model=schemas.VenueSubscriptionSchema, tags=["subscriptions"], status_code=201,
    summary="Korxonaga obuna berish",
    description="Korxonaga tarif reja obunasini yaratish yoki yangilash.",
)
async def create_venue_subscription(
    venue_id: int,
    payload: schemas.VenueSubscriptionInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.VenueSubscriptionSchema:
    venue = db.get(models.Venue, venue_id)
    if not venue:
        raise HTTPException(404, "Venue not found")
    plan = db.get(models.TariffPlan, payload.tariffPlanId)
    if not plan:
        raise HTTPException(404, "Tariff plan not found")

    # Cancel old active subscription if exists
    old = db.scalar(
        select(models.VenueSubscription).where(
            models.VenueSubscription.venue_id == venue_id,
            models.VenueSubscription.status == "active",
        ).limit(1)
    )
    if old:
        old.status = "cancelled"

    now = now_utc()
    if payload.billingCycle == "yearly":
        end_date = now.replace(year=now.year + 1)
    else:
        end_date = now.replace(month=now.month + 1) if now.month < 12 else now.replace(year=now.year + 1, month=1)

    s = models.VenueSubscription(
        venue_id=venue_id,
        tariff_plan_id=payload.tariffPlanId,
        start_date=now,
        end_date=end_date,
        status="active",
        billing_cycle=payload.billingCycle,
        auto_renew=payload.autoRenew,
    )
    db.add(s)
    db.flush()
    db.refresh(s)
    return schemas.VenueSubscriptionSchema(
        id=s.id,
        venueId=s.venue_id,
        tariffPlanId=s.tariff_plan_id,
        startDate=s.start_date,
        endDate=s.end_date,
        status=s.status,
        billingCycle=s.billing_cycle,
        autoRenew=s.auto_renew,
        createdAt=s.created_at,
        updatedAt=s.updated_at,
        tariffPlan=plan_to_schema(plan),
        venueName=venue.name,
    )


@router.patch("/api/subscriptions/{sub_id}", response_model=schemas.VenueSubscriptionSchema, tags=["subscriptions"],
    summary="Obunani yangilash",
    description="Obuna holatini yangilash: faollashtirish, to'xtatish, uzaytirish.",
)
async def update_subscription(
    sub_id: int,
    payload: schemas.VenueSubscriptionInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.VenueSubscriptionSchema:
    s = db.get(models.VenueSubscription, sub_id)
    if not s:
        raise HTTPException(404, "Subscription not found")
    plan = db.get(models.TariffPlan, payload.tariffPlanId)
    if not plan:
        raise HTTPException(404, "Tariff plan not found")
    s.tariff_plan_id = payload.tariffPlanId
    s.billing_cycle = payload.billingCycle
    s.auto_renew = payload.autoRenew
    now = now_utc()
    if payload.billingCycle == "yearly":
        s.end_date = now.replace(year=now.year + 1)
    else:
        s.end_date = now.replace(month=now.month + 1) if now.month < 12 else now.replace(year=now.year + 1, month=1)
    db.add(s)
    db.flush()
    db.refresh(s)
    venue = db.get(models.Venue, s.venue_id)
    return schemas.VenueSubscriptionSchema(
        id=s.id,
        venueId=s.venue_id,
        tariffPlanId=s.tariff_plan_id,
        startDate=s.start_date,
        endDate=s.end_date,
        status=s.status,
        billingCycle=s.billing_cycle,
        autoRenew=s.auto_renew,
        createdAt=s.created_at,
        updatedAt=s.updated_at,
        tariffPlan=plan_to_schema(plan),
        venueName=venue.name if venue else None,
    )


# ─── Payments ───


@router.get("/api/payments", response_model=list[schemas.PaymentSchema], tags=["payments"],
    summary="To'lovlar ro'yxati",
    description="Barcha to'lovlar tarixi: summa, sana, korxona, holat, to'lov turi.",
)
async def list_payments(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> list[schemas.PaymentSchema]:
    payments = db.scalars(select(models.Payment).order_by(models.Payment.created_at.desc())).all()
    result: list[schemas.PaymentSchema] = []
    for pm in payments:
        venue = db.get(models.Venue, pm.venue_id)
        result.append(payment_to_schema(pm, venue.name if venue else None))
    return result


@router.post("/api/payments", response_model=schemas.PaymentSchema, tags=["payments"], status_code=201,
    summary="To'lov yaratish",
    description="Yangi to'lov ro'yxatga olish: summa, korxona, to'lov turi, izoh.",
)
async def create_payment(
    payload: schemas.PaymentInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.PaymentSchema:
    venue = db.get(models.Venue, payload.venueId)
    if not venue:
        raise HTTPException(404, "Venue not found")
    pm = models.Payment(
        venue_id=payload.venueId,
        subscription_id=payload.subscriptionId,
        amount=payload.amount,
        currency=payload.currency,
        status=payload.status,
        payment_method=payload.paymentMethod,
        billing_cycle=payload.billingCycle,
        notes=payload.notes,
        paid_at=payload.paidAt or now_utc(),
    )
    db.add(pm)
    db.flush()
    db.refresh(pm)
    return payment_to_schema(pm, venue.name)


@router.patch("/api/payments/{payment_id}", response_model=schemas.PaymentSchema, tags=["payments"],
    summary="To'lovni yangilash",
    description="To'lov holatini yangilash: tasdiqlash yoki bekor qilish.",
)
async def update_payment(
    payment_id: int,
    payload: schemas.PaymentInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.PaymentSchema:
    pm = db.get(models.Payment, payment_id)
    if not pm:
        raise HTTPException(404, "Payment not found")
    if pm.status == "paid":
        raise HTTPException(400, "To'langan to'lovni o'zgartirib bo'lmaydi")
    venue = db.get(models.Venue, payload.venueId)
    if not venue:
        raise HTTPException(404, "Venue not found")
    pm.venue_id = payload.venueId
    pm.subscription_id = payload.subscriptionId
    pm.amount = payload.amount
    pm.currency = payload.currency
    pm.status = payload.status
    pm.payment_method = payload.paymentMethod
    pm.billing_cycle = payload.billingCycle
    pm.notes = payload.notes
    if payload.paidAt:
        pm.paid_at = payload.paidAt
    db.flush()
    db.refresh(pm)
    return payment_to_schema(pm, venue.name)



def plan_to_schema(p: models.TariffPlan) -> schemas.TariffPlan:
    return schemas.TariffPlan(
        id=p.id,
        name=p.name,
        description=p.description,
        monthlyPrice=float(p.monthly_price),
        yearlyPrice=float(p.yearly_price),
        maxProducts=p.max_products,
        maxStaff=p.max_staff,
        featuresJson=p.features_json,
        vertical=getattr(p, "vertical", "horeca"),
        trialDays=p.trial_days,
        isActive=p.is_active,
        createdAt=p.created_at,
    )


def payment_to_schema(pm: models.Payment, venue_name: str | None = None) -> schemas.PaymentSchema:
    return schemas.PaymentSchema(
        id=pm.id,
        venueId=pm.venue_id,
        subscriptionId=pm.subscription_id,
        amount=float(pm.amount),
        currency=pm.currency,
        status=pm.status,
        paymentMethod=pm.payment_method,
        billingCycle=pm.billing_cycle,
        notes=pm.notes,
        paidAt=pm.paid_at,
        createdAt=pm.created_at,
        venueName=venue_name,
    )


