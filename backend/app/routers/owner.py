"""Router: Owner"""
from __future__ import annotations

from decimal import Decimal

from fastapi import Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import IS_SALE, LOCAL_TZ, SOLD, now_local, start_of_today
from .tariffs import payment_to_schema, sub_to_schema

router = APIRouter(tags=["Owner"])


def _payment_totals(db: Session) -> dict:
    """Obuna to'lovlari kesimlari. To'lov pul to'langan (mahalliy) kunga yoziladi, kiritilgan kunga emas."""
    pay, sub, plan, venue = models.Payment, models.VenueSubscription, models.TariffPlan, models.Venue
    rows = db.execute(
        select(pay, venue.name, plan.id, plan.name).outerjoin(venue, venue.id == pay.venue_id)
        .outerjoin(sub, sub.id == pay.subscription_id).outerjoin(plan, plan.id == sub.tariff_plan_id)
        .order_by(pay.created_at.desc())
    ).all()
    now = now_local()
    day, month, year, by_venue, by_tariff = {}, {}, {}, {}, {}

    def add(groups: dict, key, amount, paid: bool = True) -> None:
        total, count = groups.get(key, (Decimal(0), 0))
        groups[key] = (total + amount, count + 1) if paid else (total, count)

    for pm, venue_name, plan_id, plan_name in rows:
        paid = pm.status == "paid"
        add(by_venue, (pm.venue_id, venue_name or f"#{pm.venue_id}"), pm.amount, paid)
        add(by_tariff, (plan_id or 0, plan_name or tr("Noma'lum")), pm.amount, paid)
        if paid:
            at = (pm.paid_at or pm.created_at).astimezone(LOCAL_TZ)
            add(year, at.year, pm.amount)
            if at.year == now.year:
                add(month, at.month, pm.amount)
                if at.month == now.month:
                    add(day, at.day, pm.amount)

    def ranked(groups: dict) -> list:
        return sorted(groups.items(), key=lambda g: g[1][0], reverse=True)

    counts = {s: sum(r[0].status == s for r in rows) for s in ("paid", "pending", "failed")}
    return {
        "totalRevenue": float(sum((t for t, _ in year.values()), Decimal(0))),
        "paidCount": counts["paid"], "pendingCount": counts["pending"], "failedCount": counts["failed"],
        "dailyBreakdown": [schemas.RevenueByDay(year=now.year, month=now.month, day=d, total=float(t), count=n)
                           for d, (t, n) in sorted(day.items())],
        "monthlyBreakdown": [schemas.RevenueByMonth(year=now.year, month=m, total=float(t), count=n)
                             for m, (t, n) in sorted(month.items())],
        "yearlyBreakdown": [schemas.RevenueByMonth(year=y, month=0, total=float(t), count=n)
                            for y, (t, n) in sorted(year.items())],
        "byVenue": [schemas.RevenueByVenue(venueId=k[0], venueName=k[1], total=float(t), count=n) for k, (t, n) in ranked(by_venue)],
        "byTariff": [schemas.RevenueByTariff(tariffPlanId=k[0], tariffName=k[1], total=float(t), count=n) for k, (t, n) in ranked(by_tariff)],
    }


@router.get(
    "/api/owner/summary",
    response_model=schemas.OwnerSummary,
    tags=["venues"],
    summary="Owner qisqa xulosasi",
    description="Barcha korxonalar bo'yicha umumiy statistika: jami sotuv, buyurtmalar, korxonalar soni.",
)
async def get_owner_summary(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.OwnerSummary:
    venues = db.scalars(select(models.Venue)).all()
    venue_stats: list[schemas.VenueStat] = []
    total_revenue = total_debt = 0  # Decimal yig'indi
    start = start_of_today()
    for v in venues:
        today_rev = db.scalar(
            select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
                models.Order.venue_id == v.id, models.Order.created_at >= start, models.Order.status.in_(SOLD)
            )
        )
        venue_debt = db.scalar(
            select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(models.Debt.venue_id == v.id)
        )
        order_count = db.scalar(select(func.count()).select_from(models.Order).where(models.Order.venue_id == v.id, models.Order.created_at >= start, models.Order.status.in_(SOLD), IS_SALE))
        total_revenue += today_rev or 0
        total_debt += venue_debt or 0
        venue_stats.append(
            schemas.VenueStat(
                venueId=v.id,
                venueName=v.name,
                todayRevenue=float(today_rev or 0),
                totalDebt=float(venue_debt or 0),
                orderCount=int(order_count or 0),
            )
        )
    return schemas.OwnerSummary(
        totalVenues=len(venues),
        totalRevenue=float(total_revenue),
        totalDebt=float(total_debt),
        venueStats=venue_stats,
    )


# ─── Tariff Plans ───


@router.get("/api/owner/dashboard", response_model=schemas.OwnerDashboardStats, tags=["owner"],
    summary="Owner boshqaruv paneli",
    description="Owner uchun barcha korxonalar bo'yicha to'liq dashboard: sotuv, buyurtmalar, top korxonalar, obunalar holati, to'lovlar.",
)
async def get_owner_dashboard(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.OwnerDashboardStats:
    venues = db.scalars(select(models.Venue).order_by(models.Venue.created_at.desc())).all()
    today, now = start_of_today(), now_local()
    totals = _payment_totals(db)

    # Subscriptions
    # Muddati o'tgani bazada "active" bo'lib turadi: holat sanasidan aniqlanadi
    sub = models.VenueSubscription
    active_subs, expired_subs = (db.scalar(select(func.count()).select_from(sub).where(sub.status == "active", when))
                                 for when in (sub.end_date > now, sub.end_date <= now))

    # Recent payments (last 20)
    recent_pmts = db.scalars(
        select(models.Payment).order_by(models.Payment.created_at.desc()).limit(20)
    ).all()
    recent_payments: list[schemas.PaymentSchema] = []
    for pm in recent_pmts:
        v = db.get(models.Venue, pm.venue_id)
        recent_payments.append(payment_to_schema(pm, v.name if v else None))

    # Latest venues (last 10)
    latest_venues: list[schemas.VenueStat] = []
    for v in venues[:10]:
        today_rev = db.scalar(
            select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
                models.Order.venue_id == v.id, models.Order.created_at >= today, models.Order.status.in_(SOLD)
            )
        )
        venue_debt = db.scalar(
            select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(models.Debt.venue_id == v.id)
        )
        order_count = db.scalar(
            select(func.count()).select_from(models.Order).where(
                models.Order.venue_id == v.id, models.Order.created_at >= today, models.Order.status.in_(SOLD), IS_SALE
            )
        )
        latest_venues.append(schemas.VenueStat(
            venueId=v.id,
            venueName=v.name,
            todayRevenue=float(today_rev or 0),
            totalDebt=float(venue_debt or 0),
            orderCount=int(order_count or 0),
        ))

    # All venue subscriptions
    subs = db.scalars(select(models.VenueSubscription).order_by(models.VenueSubscription.created_at.desc())).all()
    venue_subs: list[schemas.VenueSubscriptionSchema] = []
    for s in subs:
        v = db.get(models.Venue, s.venue_id)
        plan = db.get(models.TariffPlan, s.tariff_plan_id)
        venue_subs.append(sub_to_schema(s, plan, v))

    return schemas.OwnerDashboardStats(
        totalVenues=len(venues),
        totalMonthlyRevenue=sum(m.total for m in totals["monthlyBreakdown"] if m.month == now.month),
        totalYearlyRevenue=sum(y.total for y in totals["yearlyBreakdown"] if y.year == now.year),
        activeSubscriptions=int(active_subs or 0),
        expiredSubscriptions=int(expired_subs or 0),
        recentPayments=recent_payments,
        latestVenues=latest_venues,
        venueSubscriptions=venue_subs,
        **totals,
    )


# ─── Owner Reports ───


@router.get("/api/owner/reports", response_model=schemas.OwnerReport, tags=["owner"],
    summary="Owner hisobotlari",
    description="Barcha korxonalar bo'yicha batafsil hisobotlar. Sana va korxona bo'yicha filtrlash.",
)
async def get_owner_reports(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.OwnerReport:
    return schemas.OwnerReport(totalPayments=db.scalar(select(func.count()).select_from(models.Payment)) or 0, **_payment_totals(db))


# ─── Mobil ilova havolalari ───


@router.put("/api/owner/app-links", response_model=schemas.AppLinks, tags=["owner"],
    summary="Mobil ilova havolalarini saqlash",
    description="Bosh sahifada ko'rinadigan Google Play va App Store havolalari. Bo'sh qiymat havolani o'chiradi. Faqat owner roli.",
)
async def save_app_links(
    payload: schemas.AppLinks,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.AppLinks:
    for key, value in payload.model_dump().items():
        if value:
            db.merge(models.SiteSetting(key=key, value=value))
        elif row := db.get(models.SiteSetting, key):
            db.delete(row)
    return payload
