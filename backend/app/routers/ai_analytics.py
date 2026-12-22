"""Router: AI Analytics — savdo prognozi, aqlli hisobotlar, talab tahlili, ombor AI, retsept AI.

Barcha endpointlar tarif reja asosida cheklangan.
Premium tarif yoki trial davridagi korxonalar foydalanishi mumkin.
"""
from __future__ import annotations

import json
import math
from collections import defaultdict
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..db import get_db
from ..helpers import now_utc, require_venue_access
from ..utils import success_response, error_response

router = APIRouter(tags=["AI Analytics", "ai"])


# ---------------------------------------------------------------------------
# Tarif reja asosida AI funksiyalarini tekshirish
# ---------------------------------------------------------------------------

async def require_ai_access(venue_id: int, db: Session) -> dict:
    """Korxona AI funksiyalariga ruxsat borligini tekshiradi.
    Premium tarif yoki trial davrida ruxsat beriladi.
    Returns: {"allowed": True, "plan": ..., "features": [...]}
    """
    sub = db.scalar(
        select(models.VenueSubscription)
        .where(models.VenueSubscription.venue_id == venue_id)
        .order_by(models.VenueSubscription.end_date.desc())
        .limit(1)
    )
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Obuna topilmadi. AI funksiyalardan foydalanish uchun tarif rejaga obuna bo'ling.",
        )
    if sub.end_date < now_utc():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Obuna muddati tugagan. AI funksiyalardan foydalanish uchun tarif rejani yangilang.",
        )
    plan = db.get(models.TariffPlan, sub.tariff_plan_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Tarif reja topilmadi")

    features: list[str] = []
    if plan.features_json:
        try:
            features = json.loads(plan.features_json)
        except (json.JSONDecodeError, TypeError):
            features = []

    has_ai = any(
        f.lower() in ("ai tahlil", "ai analytics", "savdo prognozi", "ombor ai", "retsept ai")
        for f in features
    )
    if plan.monthly_price >= 599000:
        has_ai = True
    if plan.trial_days and plan.trial_days > 0:
        has_ai = True

    if not has_ai:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="AI funksiyalari sizning tarif rejangizda mavjud emas. Premium rejaga o'ting.",
        )

    return {"plan": plan.name, "features": features}


# ---------------------------------------------------------------------------
# Ichki yordamchi funksiyalar
# ---------------------------------------------------------------------------

def _get_daily_sales(db: Session, venue_id: int, days: int = 30) -> list[dict]:
    """Oxirgi N kunlik kunlik savdo statistikasi."""
    cutoff = now_utc() - timedelta(days=days)
    rows = db.execute(
        select(
            func.date(models.Order.created_at).label("day"),
            func.count(models.Order.id).label("count"),
            func.coalesce(func.sum(models.Order.total_amount), 0).label("total"),
        )
        .where(
            models.Order.venue_id == venue_id,
            models.Order.status.in_(["completed", "debt"]),
            models.Order.created_at >= cutoff,
        )
        .group_by(func.date(models.Order.created_at))
        .order_by(func.date(models.Order.created_at))
    ).all()
    return [{"date": str(r.day), "count": int(r.count), "total": float(r.total)} for r in rows]


def _linear_regression(values: list[float]) -> tuple[float, float]:
    """Oddiy linear regression — intercept va slope."""
    n = len(values)
    if n < 2:
        return (values[0] if values else 0.0, 0.0)
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    num = sum((i - x_mean) * (v - y_mean) for i, v in enumerate(values))
    den = sum((i - x_mean) ** 2 for i in range(n))
    slope = num / den if den else 0
    intercept = y_mean - slope * x_mean
    return intercept, slope


# ============================================================================
# 1. AI DASHBOARD
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/dashboard",
    response_model=schemas.ApiResponse[schemas.AiDashboard] if hasattr(schemas, 'ApiResponse') else None,
    summary="AI dashboard — umumiy ko'rish",
    description=(
        "Barcha AI funksiyalarning qisqa xulosasi bir endpointda: savdo trendi, "
        "bugungi o'rtacha, ombor ogohlantirishlari soni, oxirgi 7 kunlik grafik. "
        "Mobil ilovada AI bo'limining bosh sahifasi sifatida ishlatiladi."
    ),
    responses={
        200: {"description": "AI dashboard ma'lumotlari"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def ai_dashboard(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    daily = _get_daily_sales(db, venueId, 14)
    totals = [d["total"] for d in daily]
    counts = [d["count"] for d in daily]

    avg_7 = sum(totals[-7:]) / max(1, len(totals[-7:])) if totals else 0
    avg_prev = sum(totals[:-7]) / max(1, len(totals[:-7])) if len(totals) > 7 else avg_7
    growth = ((avg_7 - avg_prev) / avg_prev * 100) if avg_prev > 0 else 0
    trend = "up" if growth > 5 else ("down" if growth < -5 else "stable")

    inv_critical = db.scalar(
        select(func.count(models.InventoryItem.id)).where(
            models.InventoryItem.venue_id == venueId,
            models.InventoryItem.quantity <= models.InventoryItem.min_quantity,
        )
    ) or 0

    return success_response(
        data={
            "salesTrend": trend,
            "weekGrowthPct": round(growth, 1),
            "avgDailySales": round(avg_7, 0),
            "avgDailyOrders": round(
                sum(counts[-7:]) / max(1, len(counts[-7:])) if counts else 0, 1
            ),
            "inventoryCritical": inv_critical,
            "last7Days": daily[-7:],
            "features": {
                "salesForecast": True,
                "smartReports": True,
                "demandPrediction": True,
                "inventoryAi": True,
                "recipeAi": True,
            },
        },
        message="AI dashboard muvaffaqiyatli yuklandi",
    )


# ============================================================================
# 2. SAVDO PROGNOZI (Sales Forecast)
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/sales-forecast",
    response_model=schemas.ApiResponse[schemas.AiSalesForecast] if hasattr(schemas, 'ApiResponse') else None,
    summary="Savdo prognozi (ML)",
    description=(
        "Oxirgi N kunlik savdo ma'lumotlari asosida kelgusi 7 kunlik savdo prognozini "
        "hisoblaydi. Linear regression algoritmi qo'llaniladi. Natijada:\n"
        "- **forecast**: kunlik bashorat (sana, prognoz summa, prognoz buyurtma soni)\n"
        "- **weekGrowthPct**: haftalik o'sish/pasayish foizi\n"
        "- **trend**: umumiy yo'nalish (up/down/stable)\n"
        "- **history**: oxirgi 14 kunlik real ma'lumotlar (grafik uchun)\n\n"
        "Mobil ilovada: sotuv grafigi va prognoz chizig'ini bitta chartda ko'rsating."
    ),
    responses={
        200: {"description": "Savdo prognozi"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def sales_forecast(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
    days: int = Query(
        30, ge=7, le=90,
        description="Necha kunlik ma'lumot asosida prognoz (7-90)",
    ),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    daily = _get_daily_sales(db, venueId, days)
    if len(daily) < 3:
        return success_response(
            data={
                "historicalDays": len(daily),
                "avgDailySales": 0,
                "avgDailyOrders": 0,
                "weekGrowthPct": 0,
                "trend": "stable",
                "nextWeekForecast": 0,
                "forecast": [],
                "history": daily,
            },
            message="Yetarli ma'lumot yo'q. Kamida 3 kunlik savdo tarixi kerak.",
        )

    totals = [d["total"] for d in daily]
    counts = [d["count"] for d in daily]

    intercept_t, slope_t = _linear_regression(totals)
    intercept_c, slope_c = _linear_regression(counts)

    n = len(totals)
    forecast_days = []
    today = now_utc().date()
    for i in range(1, 8):
        day_idx = n + i - 1
        pred_total = max(0, intercept_t + slope_t * day_idx)
        pred_count = max(0, intercept_c + slope_c * day_idx)
        forecast_days.append({
            "date": str(today + timedelta(days=i)),
            "predictedTotal": round(pred_total, 0),
            "predictedCount": round(pred_count),
        })

    avg_last7 = sum(totals[-7:]) / min(7, len(totals[-7:]))
    avg_prev7 = (
        sum(totals[-14:-7]) / max(1, len(totals[-14:-7]))
        if len(totals) >= 14
        else avg_last7
    )
    week_growth = ((avg_last7 - avg_prev7) / avg_prev7 * 100) if avg_prev7 > 0 else 0
    next_week_total = sum(d["predictedTotal"] for d in forecast_days)
    trend = "up" if slope_t > 0 else ("down" if slope_t < 0 else "stable")

    return success_response(
        data={
            "historicalDays": len(daily),
            "avgDailySales": round(sum(totals) / len(totals), 0),
            "avgDailyOrders": round(sum(counts) / len(counts), 1),
            "weekGrowthPct": round(week_growth, 1),
            "trend": trend,
            "nextWeekForecast": round(next_week_total, 0),
            "forecast": forecast_days,
            "history": daily[-14:],
        },
        message="Savdo prognozi muvaffaqiyatli hisoblandi",
    )


# ============================================================================
# 3. SMART HISOBOT (AI Reports)
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/smart-report",
    response_model=schemas.ApiResponse[schemas.AiSmartReport] if hasattr(schemas, 'ApiResponse') else None,
    summary="AI aqlli hisobot",
    description=(
        "Sun'iy intellekt avtomatik ravishda sotuv, foyda va trend hisobotini "
        "tayyorlaydi. Davrlar:\n"
        "- **daily**: bugungi kun\n"
        "- **weekly**: joriy hafta\n"
        "- **monthly**: joriy oy\n\n"
        "Natijada: jami sotuv, buyurtmalar soni, o'rtacha chek, to'lov turlari "
        "bo'yicha taqsimot, top 5 va eng kam sotilgan mahsulotlar, va AI tavsiyalari.\n\n"
        "Mobil ilovada: hisobot sahifasida period selectorni ko'rsating (Kunlik/Haftalik/Oylik)."
    ),
    responses={
        200: {"description": "AI hisobot"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def smart_report(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
    period: str = Query(
        "daily",
        description="Hisobot davri: daily (kunlik), weekly (haftalik), monthly (oylik)",
        pattern="^(daily|weekly|monthly)$",
    ),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    now = now_utc()
    if period == "daily":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        label = now.strftime("%Y-%m-%d")
    elif period == "weekly":
        start = (now - timedelta(days=now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        label = f"{start.strftime('%Y-%m-%d')} — {now.strftime('%Y-%m-%d')}"
    else:
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        label = now.strftime("%Y-%m")

    orders = db.scalars(
        select(models.Order).where(
            models.Order.venue_id == venueId,
            models.Order.status.in_(["completed", "debt"]),
            models.Order.created_at >= start,
        )
    ).all()

    total_revenue = sum(float(o.total_amount) for o in orders)
    order_count = len(orders)
    avg_check = total_revenue / order_count if order_count else 0

    payment_types: dict[str, float] = defaultdict(float)
    for o in orders:
        payment_types[o.payment_type] += float(o.total_amount)

    product_sales: dict[int, dict] = {}
    for o in orders:
        items = db.scalars(
            select(models.OrderItem).where(models.OrderItem.order_id == o.id)
        ).all()
        for item in items:
            pid = item.product_id
            if pid not in product_sales:
                product_sales[pid] = {"name": item.product_name, "qty": 0, "total": 0.0}
            product_sales[pid]["qty"] += item.quantity
            product_sales[pid]["total"] += float(item.line_total)

    sorted_products = sorted(product_sales.values(), key=lambda x: x["total"], reverse=True)
    top5 = sorted_products[:5]
    bottom5 = sorted_products[-5:] if len(sorted_products) > 5 else []

    recommendations = []
    if order_count == 0:
        recommendations.append("Bu davrda buyurtma yo'q. Marketing kampaniyalarini ko'rib chiqing.")
    else:
        if avg_check < 50000:
            recommendations.append(
                f"O'rtacha chek {avg_check:,.0f} so'm — combo takliflar bilan oshirishga harakat qiling."
            )
        if top5:
            recommendations.append(
                f"Eng ko'p sotilgan: {top5[0]['name']} — ombor zaxirasini tekshiring."
            )
        if bottom5 and bottom5[0]["qty"] <= 2:
            recommendations.append(
                f"Eng kam sotilgan: {bottom5[0]['name']} — menyudan olib tashlash yoki chegirma qilishni o'ylab ko'ring."
            )
        cash_pct = payment_types.get("cash", 0) / total_revenue * 100 if total_revenue else 0
        if cash_pct > 80:
            recommendations.append(
                "Naqd to'lovlar 80% dan yuqori — plastik karta qabul qilishni rag'batlantiring."
            )

    return success_response(
        data={
            "period": period,
            "label": label,
            "totalRevenue": round(total_revenue, 0),
            "orderCount": order_count,
            "avgCheck": round(avg_check, 0),
            "paymentBreakdown": dict(payment_types),
            "topProducts": top5,
            "bottomProducts": bottom5,
            "recommendations": recommendations,
        },
        message=f"{period.capitalize()} hisobot tayyor",
    )


# ============================================================================
# 4. TALAB VA TAKLIF PROGNOZI (Demand Prediction)
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/demand-prediction",
    response_model=schemas.ApiResponse[schemas.AiDemandPrediction] if hasattr(schemas, 'ApiResponse') else None,
    summary="Talab va taklif prognozi",
    description=(
        "Qaysi mahsulotga talab oshishi yoki pasayishini bashorat qiladi. "
        "Tahlil davri ikki qismga bo'linadi va har bir mahsulotning sotuv "
        "hajmi solishtiriladi.\n\n"
        "Kategoriyalar:\n"
        "- **talab_yuqori**: 20%+ o'sish — zaxira oshirish kerak\n"
        "- **talab_past**: 20%+ pasayish — ortiqcha zaxira xavfi\n"
        "- **stabil**: barqaror talab\n\n"
        "**alerts.highDemandLowStock** — eng xavfli holat: talab o'sib, zaxira tugayapti.\n\n"
        "Mobil ilovada: mahsulotlarni rangli kartochkalarda ko'rsating (yashil=yuqori, qizil=past)."
    ),
    responses={
        200: {"description": "Talab prognozi"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def demand_prediction(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
    days: int = Query(
        30, ge=7, le=90,
        description="Tahlil davri (kunlar soni, 7-90)",
    ),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    cutoff = now_utc() - timedelta(days=days)
    mid = now_utc() - timedelta(days=days // 2)

    items_first = db.execute(
        select(
            models.OrderItem.product_id,
            models.OrderItem.product_name,
            func.sum(models.OrderItem.quantity).label("qty"),
        )
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .where(
            models.Order.venue_id == venueId,
            models.Order.status.in_(["completed", "debt"]),
            models.Order.created_at >= cutoff,
            models.Order.created_at < mid,
        )
        .group_by(models.OrderItem.product_id, models.OrderItem.product_name)
    ).all()

    items_second = db.execute(
        select(
            models.OrderItem.product_id,
            models.OrderItem.product_name,
            func.sum(models.OrderItem.quantity).label("qty"),
        )
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .where(
            models.Order.venue_id == venueId,
            models.Order.status.in_(["completed", "debt"]),
            models.Order.created_at >= mid,
        )
        .group_by(models.OrderItem.product_id, models.OrderItem.product_name)
    ).all()

    first_map = {r.product_id: {"name": r.product_name, "qty": float(r.qty)} for r in items_first}
    second_map = {r.product_id: {"name": r.product_name, "qty": float(r.qty)} for r in items_second}
    all_pids = set(first_map) | set(second_map)

    inv_items = db.scalars(
        select(models.InventoryItem).where(models.InventoryItem.venue_id == venueId)
    ).all()
    inv_map = {i.name.lower(): i for i in inv_items}

    predictions = []
    for pid in all_pids:
        f = first_map.get(pid, {"name": second_map.get(pid, {}).get("name", ""), "qty": 0})
        s = second_map.get(pid, {"name": first_map.get(pid, {}).get("name", ""), "qty": 0})
        name = s["name"] or f["name"]
        q1, q2 = f["qty"], s["qty"]
        growth = ((q2 - q1) / q1 * 100) if q1 > 0 else (100 if q2 > 0 else 0)

        if growth > 20:
            category = "talab_yuqori"
            prediction_text = "Talab oshmoqda"
        elif growth < -20:
            category = "talab_past"
            prediction_text = "Talab pasaymoqda"
        else:
            category = "stabil"
            prediction_text = "Barqaror"

        stock_status = None
        inv = inv_map.get(name.lower())
        if inv:
            stock_status = "zaxira_kam" if float(inv.quantity) <= float(inv.min_quantity) else "yetarli"

        predictions.append({
            "productId": pid,
            "productName": name,
            "firstHalfQty": q1,
            "secondHalfQty": q2,
            "growthPct": round(growth, 1),
            "category": category,
            "prediction": prediction_text,
            "stockStatus": stock_status,
        })

    predictions.sort(key=lambda x: abs(x["growthPct"]), reverse=True)
    high_demand = [p for p in predictions if p["category"] == "talab_yuqori"]
    low_stock = [p for p in predictions if p["stockStatus"] == "zaxira_kam"]

    return success_response(
        data={
            "analyzedDays": days,
            "totalProducts": len(predictions),
            "highDemandCount": len(high_demand),
            "lowStockCount": len(low_stock),
            "predictions": predictions[:20],
            "alerts": {
                "highDemandLowStock": [
                    p for p in predictions
                    if p["category"] == "talab_yuqori" and p["stockStatus"] == "zaxira_kam"
                ],
            },
        },
        message=f"{len(predictions)} ta mahsulot tahlil qilindi",
    )


# ============================================================================
# 5. OMBOR AI (Smart Inventory)
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/inventory-ai",
    response_model=schemas.ApiResponse[schemas.AiInventoryAnalysis] if hasattr(schemas, 'ApiResponse') else None,
    summary="Ombor aqlli boshqaruvi",
    description=(
        "Ombordagi mahsulotlarni chuqur tahlil qiladi:\n"
        "- Oxirgi 30 kunlik sarfiyot asosida **kunlik o'rtacha iste'mol** hisoblanadi\n"
        "- **daysLeft**: joriy zaxira necha kunga yetishi\n"
        "- **optimalMinQty**: AI tomonidan tavsiya etilgan minimum miqdor (7 kunlik zaxira)\n"
        "- **suggestedOrderQty**: buyurtma berish kerak bo'lgan miqdor (14 kunlik zaxira)\n"
        "- **expiryAlert**: muddati 3 kun ichida tugaydigan mahsulotlar\n\n"
        "Statuslar: tugagan (0), kritik (min dan past), ogohlantirish (7 kun qoldi), yaxshi.\n\n"
        "Mobil ilovada: criticalAlerts ni yuqorida qizil kartochkalarda, orderSuggestions ni "
        "\"Buyurtma berish\" tugmasi bilan ko'rsating."
    ),
    responses={
        200: {"description": "Ombor tahlili"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def inventory_ai(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    inv_items = db.scalars(
        select(models.InventoryItem).where(models.InventoryItem.venue_id == venueId)
    ).all()

    cutoff_30 = now_utc() - timedelta(days=30)

    txns = db.execute(
        select(
            models.InventoryTransaction.inventory_item_id,
            models.InventoryTransaction.type,
            func.sum(models.InventoryTransaction.quantity).label("qty"),
        )
        .where(
            models.InventoryTransaction.venue_id == venueId,
            models.InventoryTransaction.created_at >= cutoff_30,
        )
        .group_by(
            models.InventoryTransaction.inventory_item_id,
            models.InventoryTransaction.type,
        )
    ).all()

    usage_map: dict[int, float] = defaultdict(float)
    for t in txns:
        if t.type == "out":
            usage_map[t.inventory_item_id] += float(t.qty)

    results = []
    critical_alerts = []
    order_suggestions = []

    for item in inv_items:
        qty = float(item.quantity)
        min_qty = float(item.min_quantity)
        monthly_usage = usage_map.get(item.id, 0)
        daily_usage = monthly_usage / 30 if monthly_usage > 0 else 0
        days_left = int(qty / daily_usage) if daily_usage > 0 else None

        if qty <= 0:
            status_label = "tugagan"
        elif qty <= min_qty:
            status_label = "kritik"
        elif days_left is not None and days_left <= 7:
            status_label = "ogohlantirish"
        else:
            status_label = "yaxshi"

        optimal_min = round(daily_usage * 7, 1) if daily_usage > 0 else min_qty
        suggested_order_qty = max(0, round(daily_usage * 14 - qty, 1)) if daily_usage > 0 else 0

        item_data: dict = {
            "id": item.id,
            "name": item.name,
            "category": item.category,
            "unit": item.unit,
            "currentQty": qty,
            "minQty": min_qty,
            "optimalMinQty": optimal_min,
            "monthlyUsage": round(monthly_usage, 1),
            "dailyUsage": round(daily_usage, 2),
            "daysLeft": days_left,
            "status": status_label,
            "suggestedOrderQty": suggested_order_qty,
        }

        if item.expiry_date:
            item_data["expiryDate"] = str(item.expiry_date)
            try:
                days_to_expiry = (item.expiry_date - now_utc().date()).days
                item_data["daysToExpiry"] = days_to_expiry
                if days_to_expiry <= 3:
                    item_data["expiryAlert"] = True
            except TypeError:
                pass

        results.append(item_data)

        if status_label in ("tugagan", "kritik"):
            critical_alerts.append(item_data)
        if suggested_order_qty > 0:
            order_suggestions.append({
                "itemId": item.id,
                "name": item.name,
                "unit": item.unit,
                "suggestedQty": suggested_order_qty,
                "reason": (
                    f"Kunlik sarfiyot {daily_usage:.1f} {item.unit}, {days_left} kun qoldi"
                    if days_left is not None
                    else "Zaxira kam"
                ),
            })

    results.sort(key=lambda x: (
        0 if x["status"] == "tugagan" else
        1 if x["status"] == "kritik" else
        2 if x["status"] == "ogohlantirish" else 3
    ))

    recommendations = []
    if critical_alerts:
        recommendations.append(
            f"{len(critical_alerts)} ta mahsulot zaxirasi kritik darajada — tezda buyurtma bering."
        )
    expiring = [r for r in results if r.get("expiryAlert")]
    if expiring:
        recommendations.append(f"{len(expiring)} ta mahsulotning muddati 3 kun ichida tugaydi.")
    if order_suggestions:
        recommendations.append(f"{len(order_suggestions)} ta mahsulotga buyurtma berish tavsiya etiladi.")

    return success_response(
        data={
            "totalItems": len(results),
            "criticalCount": len(critical_alerts),
            "orderSuggestionsCount": len(order_suggestions),
            "recommendations": recommendations,
            "items": results[:30],
            "criticalAlerts": critical_alerts,
            "orderSuggestions": order_suggestions,
        },
        message="Ombor tahlili tayyor",
    )


# ============================================================================
# 6. RETSEPT AI (Recipe Suggestions)
# ============================================================================

@router.get(
    "/api/venues/{venueId}/ai/recipe-suggestions",
    response_model=schemas.ApiResponse[schemas.AiRecipeAnalysis] if hasattr(schemas, 'ApiResponse') else None,
    summary="AI retsept takliflari",
    description=(
        "Ombordagi mavjud ingredientlar asosida qaysi taomlarni tayyorlash mumkinligini "
        "aniqlaydi. Har bir taom retseptidagi barcha ingredientlar tekshiriladi:\n"
        "- **canMake**: barcha ingredientlar yetarlimi\n"
        "- **maxPortions**: maksimum necha porsiya tayyorlash mumkin\n"
        "- **ingredients[].sufficient**: har bir ingredient alohida yetarlimi\n"
        "- **ingredients[].portionsAvailable**: shu ingredient bilan necha porsiya chiqadi\n\n"
        "Faqat retsepti belgilangan mahsulotlar tahlil qilinadi.\n\n"
        "Mobil ilovada: canMake=true bo'lganlarni yashil, false bo'lganlarni qizil kartochkada "
        "ko'rsating. maxPortions sonini ko'rsating."
    ),
    responses={
        200: {"description": "Retsept tahlili"},
        403: {"description": "Tarif reja ruxsat bermaydi"},
    },
)
async def recipe_suggestions(
    venueId: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(user, venueId)
    await require_ai_access(venueId, db)

    recipes = db.scalars(
        select(models.ProductRecipe).where(
            models.ProductRecipe.product_id.in_(
                select(models.Product.id).where(models.Product.venue_id == venueId)
            )
        )
    ).all()

    inv_items = db.scalars(
        select(models.InventoryItem).where(models.InventoryItem.venue_id == venueId)
    ).all()
    inv_map = {i.id: i for i in inv_items}

    products = db.scalars(
        select(models.Product).where(models.Product.venue_id == venueId)
    ).all()
    product_map = {p.id: p for p in products}

    product_recipes: dict[int, list] = defaultdict(list)
    for r in recipes:
        product_recipes[r.product_id].append(r)

    suggestions = []
    for pid, recipe_items in product_recipes.items():
        product = product_map.get(pid)
        if not product:
            continue

        ingredients = []
        max_portions = float("inf")
        all_available = True

        for ri in recipe_items:
            inv = inv_map.get(ri.inventory_item_id)
            if not inv:
                all_available = False
                ingredients.append({
                    "name": f"ID:{ri.inventory_item_id}",
                    "required": float(ri.quantity),
                    "available": 0,
                    "unit": "?",
                    "sufficient": False,
                })
                max_portions = 0
                continue

            available = float(inv.quantity)
            required = float(ri.quantity)
            sufficient = available >= required
            if not sufficient:
                all_available = False

            portions = math.floor(available / required) if required > 0 else 0
            max_portions = min(max_portions, portions)

            ingredients.append({
                "name": inv.name,
                "required": required,
                "available": round(available, 2),
                "unit": inv.unit,
                "sufficient": sufficient,
                "portionsAvailable": portions,
            })

        if max_portions == float("inf"):
            max_portions = 0

        suggestions.append({
            "productId": pid,
            "productName": product.name,
            "category": product.category,
            "price": float(product.price),
            "canMake": all_available,
            "maxPortions": int(max_portions),
            "ingredients": ingredients,
        })

    suggestions.sort(key=lambda x: (-1 if x["canMake"] else 0, -x["maxPortions"]))

    can_make = [s for s in suggestions if s["canMake"]]
    cannot_make = [s for s in suggestions if not s["canMake"]]

    recommendations = []
    if can_make:
        recommendations.append(f"{len(can_make)} ta taomni hozir tayyorlash mumkin.")
        top = max(can_make, key=lambda x: x["maxPortions"])
        recommendations.append(f"Eng ko'p: {top['productName']} — {top['maxPortions']} porsiya.")
    if cannot_make:
        for s in cannot_make[:3]:
            missing = [i["name"] for i in s["ingredients"] if not i["sufficient"]]
            if missing:
                recommendations.append(f"{s['productName']} uchun yetishmaydi: {', '.join(missing)}")

    return success_response(
        data={
            "totalRecipes": len(suggestions),
            "canMakeCount": len(can_make),
            "cannotMakeCount": len(cannot_make),
            "recommendations": recommendations,
            "suggestions": suggestions,
        },
        message=f"{len(suggestions)} ta retsept tahlil qilindi",
    )
