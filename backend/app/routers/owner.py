"""Router: Owner"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import now_utc, start_of_today_utc
from .tariffs import payment_to_schema, plan_to_schema

router = APIRouter(tags=["Owner"])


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
    start = start_of_today_utc()
    for v in venues:
        today_rev = db.scalar(
            select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
                models.Order.venue_id == v.id, models.Order.created_at >= start
            )
        )
        venue_debt = db.scalar(
            select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(models.Debt.venue_id == v.id)
        )
        order_count = db.scalar(select(func.count()).select_from(models.Order).where(models.Order.venue_id == v.id, models.Order.created_at >= start))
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
    now = now_utc()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    year_start = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)

    # Monthly revenue from payments
    monthly_rev = db.scalar(
        select(func.coalesce(func.sum(models.Payment.amount), 0)).where(
            models.Payment.status == "paid",
            models.Payment.created_at >= month_start,
        )
    )
    # Yearly revenue from payments
    yearly_rev = db.scalar(
        select(func.coalesce(func.sum(models.Payment.amount), 0)).where(
            models.Payment.status == "paid",
            models.Payment.created_at >= year_start,
        )
    )

    # Subscriptions
    active_subs = db.scalar(
        select(func.count()).select_from(models.VenueSubscription).where(
            models.VenueSubscription.status == "active"
        )
    )
    expired_subs = db.scalar(
        select(func.count()).select_from(models.VenueSubscription).where(
            models.VenueSubscription.status == "expired"
        )
    )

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
                models.Order.venue_id == v.id, models.Order.created_at >= month_start
            )
        )
        venue_debt = db.scalar(
            select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(models.Debt.venue_id == v.id)
        )
        order_count = db.scalar(
            select(func.count()).select_from(models.Order).where(
                models.Order.venue_id == v.id, models.Order.created_at >= month_start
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
        venue_subs.append(schemas.VenueSubscriptionSchema(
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
            venueName=v.name if v else None,
        ))

    # ── Chart data ──
    all_pmts = db.scalars(select(models.Payment).order_by(models.Payment.created_at.desc())).all()
    chart_payments = []
    for pm in all_pmts:
        v = db.get(models.Venue, pm.venue_id)
        plan = None
        if pm.subscription_id:
            sub = db.get(models.VenueSubscription, pm.subscription_id)
            if sub:
                plan = db.get(models.TariffPlan, sub.tariff_plan_id)
        chart_payments.append({
            "pm": pm, "venue": v, "plan": plan,
            "amount": float(pm.amount),
        })

    total_revenue = sum(p["amount"] for p in chart_payments if p["pm"].status == "paid")
    paid_count = sum(1 for p in chart_payments if p["pm"].status == "paid")
    pending_count = sum(1 for p in chart_payments if p["pm"].status == "pending")
    failed_count = sum(1 for p in chart_payments if p["pm"].status == "failed")

    # Daily (current month)
    daily_map: dict[int, list[float]] = {}
    for p in chart_payments:
        if p["pm"].status != "paid":
            continue
        if p["pm"].created_at.year != now.year or p["pm"].created_at.month != now.month:
            continue
        day = p["pm"].created_at.day
        daily_map.setdefault(day, []).append(p["amount"])
    daily_breakdown = [
        schemas.RevenueByDay(year=now.year, month=now.month, day=d, total=sum(vals), count=len(vals))
        for d, vals in sorted(daily_map.items())
    ]

    # Monthly (current year)
    monthly_map: dict[int, list[float]] = {}
    for p in chart_payments:
        if p["pm"].status != "paid":
            continue
        if p["pm"].created_at.year != now.year:
            continue
        month = p["pm"].created_at.month
        monthly_map.setdefault(month, []).append(p["amount"])
    monthly_breakdown = [
        schemas.RevenueByMonth(year=now.year, month=m, total=sum(vals), count=len(vals))
        for m, vals in sorted(monthly_map.items())
    ]

    # Yearly (all years)
    yearly_map: dict[int, list[float]] = {}
    for p in chart_payments:
        if p["pm"].status != "paid":
            continue
        y = p["pm"].created_at.year
        yearly_map.setdefault(y, []).append(p["amount"])
    yearly_breakdown = [
        schemas.RevenueByMonth(year=y, month=0, total=sum(vals), count=len(vals))
        for y, vals in sorted(yearly_map.items())
    ]

    # By venue
    venue_map: dict[int, dict] = {}
    for p in chart_payments:
        vid = p["pm"].venue_id
        if vid not in venue_map:
            venue_map[vid] = {"name": p["venue"].name if p["venue"] else f"#{vid}", "total": 0.0, "count": 0}
        if p["pm"].status == "paid":
            venue_map[vid]["total"] += p["amount"]
            venue_map[vid]["count"] += 1
    by_venue = [
        schemas.RevenueByVenue(venueId=vid, venueName=d["name"], total=d["total"], count=d["count"])
        for vid, d in sorted(venue_map.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    # By tariff
    tariff_map: dict[int, dict] = {}
    for p in chart_payments:
        tid = p["plan"].id if p["plan"] else 0
        if tid not in tariff_map:
            tariff_map[tid] = {"name": p["plan"].name if p["plan"] else "Noma'lum", "total": 0.0, "count": 0}
        if p["pm"].status == "paid":
            tariff_map[tid]["total"] += p["amount"]
            tariff_map[tid]["count"] += 1
    by_tariff = [
        schemas.RevenueByTariff(tariffPlanId=tid, tariffName=d["name"], total=d["total"], count=d["count"])
        for tid, d in sorted(tariff_map.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    return schemas.OwnerDashboardStats(
        totalVenues=len(venues),
        totalMonthlyRevenue=float(monthly_rev or 0),
        totalYearlyRevenue=float(yearly_rev or 0),
        activeSubscriptions=int(active_subs or 0),
        expiredSubscriptions=int(expired_subs or 0),
        recentPayments=recent_payments,
        latestVenues=latest_venues,
        venueSubscriptions=venue_subs,
        totalRevenue=float(total_revenue),
        paidCount=paid_count,
        pendingCount=pending_count,
        failedCount=failed_count,
        dailyBreakdown=daily_breakdown,
        monthlyBreakdown=monthly_breakdown,
        yearlyBreakdown=yearly_breakdown,
        byVenue=by_venue,
        byTariff=by_tariff,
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
    payments = db.scalars(select(models.Payment).order_by(models.Payment.created_at.desc())).all()
    all_payments = []
    for pm in payments:
        v = db.get(models.Venue, pm.venue_id)
        plan = None
        if pm.subscription_id:
            sub = db.get(models.VenueSubscription, pm.subscription_id)
            if sub:
                plan = db.get(models.TariffPlan, sub.tariff_plan_id)
        all_payments.append({
            "pm": pm, "venue": v, "plan": plan,
            "amount": float(pm.amount),
        })

    now = now_utc()
    current_year = now.year
    current_month = now.month

    total_revenue = sum(p["amount"] for p in all_payments if p["pm"].status == "paid")
    paid_count = sum(1 for p in all_payments if p["pm"].status == "paid")
    pending_count = sum(1 for p in all_payments if p["pm"].status == "pending")
    failed_count = sum(1 for p in all_payments if p["pm"].status == "failed")

    # Daily breakdown (current month)
    daily_map: dict[int, list[float]] = {}
    for p in all_payments:
        if p["pm"].status != "paid":
            continue
        if p["pm"].created_at.year != current_year or p["pm"].created_at.month != current_month:
            continue
        day = p["pm"].created_at.day
        daily_map.setdefault(day, []).append(p["amount"])
    daily_breakdown = [
        schemas.RevenueByDay(year=current_year, month=current_month, day=d, total=sum(vals), count=len(vals))
        for d, vals in sorted(daily_map.items())
    ]

    # Monthly breakdown (current year)
    monthly_map: dict[int, list[float]] = {}
    for p in all_payments:
        if p["pm"].status != "paid":
            continue
        if p["pm"].created_at.year != current_year:
            continue
        month = p["pm"].created_at.month
        monthly_map.setdefault(month, []).append(p["amount"])
    monthly_breakdown = [
        schemas.RevenueByMonth(year=current_year, month=m, total=sum(vals), count=len(vals))
        for m, vals in sorted(monthly_map.items())
    ]

    # Yearly breakdown (all years)
    yearly_map: dict[int, list[float]] = {}
    for p in all_payments:
        if p["pm"].status != "paid":
            continue
        y = p["pm"].created_at.year
        yearly_map.setdefault(y, []).append(p["amount"])
    yearly_breakdown = [
        schemas.RevenueByMonth(year=y, month=0, total=sum(vals), count=len(vals))
        for y, vals in sorted(yearly_map.items())
    ]

    # By venue
    venue_map: dict[int, dict] = {}
    for p in all_payments:
        vid = p["pm"].venue_id
        if vid not in venue_map:
            venue_map[vid] = {"name": p["venue"].name if p["venue"] else f"#{vid}", "total": 0.0, "count": 0}
        if p["pm"].status == "paid":
            venue_map[vid]["total"] += p["amount"]
            venue_map[vid]["count"] += 1
    by_venue = [
        schemas.RevenueByVenue(venueId=vid, venueName=d["name"], total=d["total"], count=d["count"])
        for vid, d in sorted(venue_map.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    # By tariff
    tariff_map: dict[int, dict] = {}
    for p in all_payments:
        tid = p["plan"].id if p["plan"] else 0
        if tid not in tariff_map:
            tariff_map[tid] = {"name": p["plan"].name if p["plan"] else "Noma'lum", "total": 0.0, "count": 0}
        if p["pm"].status == "paid":
            tariff_map[tid]["total"] += p["amount"]
            tariff_map[tid]["count"] += 1
    by_tariff = [
        schemas.RevenueByTariff(tariffPlanId=tid, tariffName=d["name"], total=d["total"], count=d["count"])
        for tid, d in sorted(tariff_map.items(), key=lambda x: x[1]["total"], reverse=True)
    ]

    return schemas.OwnerReport(
        totalRevenue=float(total_revenue),
        totalPayments=len(all_payments),
        paidCount=paid_count,
        pendingCount=pending_count,
        failedCount=failed_count,
        dailyBreakdown=daily_breakdown,
        monthlyBreakdown=monthly_breakdown,
        yearlyBreakdown=yearly_breakdown,
        byVenue=by_venue,
        byTariff=by_tariff,
    )

