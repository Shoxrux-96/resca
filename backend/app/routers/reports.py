"""Router: Reports & Dashboard"""
from __future__ import annotations

import json
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal

from fastapi import Depends, HTTPException, Query, status
from sqlalchemy import select, func, text
from sqlalchemy.orm import Session, joinedload

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import LOCAL_TZ, exact, local_day_range, now_utc, start_of_today_utc, require_venue_access

router = APIRouter(tags=["Reports & Dashboard"])


@router.get(
    "/api/venues/{venueId}/summary",
    response_model=schemas.DashboardSummary,
    tags=["venues"],
    summary="Korxona qisqa xulosasi",
    description="Bugungi va jami statistika: buyurtmalar soni, sotuv summasi, o'rtacha chek.",
)
async def get_venue_summary(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.DashboardSummary:
    require_venue_access(current_user, venueId)
    start = start_of_today_utc()
    today_revenue = db.scalar(
        select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
            models.Order.venue_id == venueId, models.Order.created_at >= start
        )
    )
    today_order_count = db.scalar(
        select(func.count()).select_from(models.Order).where(models.Order.venue_id == venueId, models.Order.created_at >= start)
    )
    total_debt = db.scalar(
        select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(models.Debt.venue_id == venueId)
    )
    unpaid_debt_count = db.scalar(
        select(func.count()).select_from(models.Debt).where(models.Debt.venue_id == venueId, models.Debt.status != "paid")
    )
    recent = db.scalars(
        select(models.Order).where(models.Order.venue_id == venueId).order_by(models.Order.id.desc()).limit(10)
    ).all()
    recent_orders = [
        schemas.Order(
            id=o.id,
            venueId=o.venue_id,
            customerId=o.customer_id,
            customerName=(db.get(models.Customer, o.customer_id).name if o.customer_id and db.get(models.Customer, o.customer_id) else None),
            totalAmount=float(o.total_amount),
            paymentType=o.payment_type,  # type: ignore[arg-type]
            paymentSplit=(schemas.PaymentSplit(**json.loads(o.payment_split)) if o.payment_split else None),
            status=o.status,  # type: ignore[arg-type]
            notes=o.notes,
            createdAt=o.created_at,
        )
        for o in recent
    ]
    return schemas.DashboardSummary(
        todayRevenue=float(today_revenue or 0),
        todayOrderCount=int(today_order_count or 0),
        totalDebt=float(total_debt or 0),
        unpaidDebtCount=int(unpaid_debt_count or 0),
        topProducts=[],
        recentOrders=recent_orders,
    )


@router.get("/api/venues/{venueId}/dashboard", tags=["venues"],
    summary="Korxona dashboard",
    description="Korxonaning to'liq boshqaruv paneli: bugungi sotuv, buyurtmalar, top mahsulotlar, soatlik statistika, to'lov turlari.",
)
async def get_venue_dashboard(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venueId)
    now = now_utc()
    today_start = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)

    today_orders = db.scalars(
        select(models.Order).where(
            models.Order.venue_id == venueId,
            models.Order.created_at >= today_start,
            models.Order.status != "cancelled",
        )
    ).all()

    today_revenue = float(sum(o.total_amount for o in today_orders))
    today_order_count = len(today_orders)

    total_debt = float(db.scalar(
        select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(
            models.Debt.venue_id == venueId,
            models.Debt.status.in_(("unpaid", "partial")),
        )
    ) or 0)
    unpaid_debt_count = db.scalar(
        select(func.count()).select_from(models.Debt).where(
            models.Debt.venue_id == venueId,
            models.Debt.status.in_(("unpaid", "partial")),
        )
    ) or 0

    low_stock = db.scalar(
        select(func.count()).select_from(models.InventoryItem).where(
            models.InventoryItem.venue_id == venueId,
            models.InventoryItem.quantity <= models.InventoryItem.min_quantity,
        )
    ) or 0

    top_rows = db.execute(
        text("""
            SELECT oi.product_id, p.name, SUM(oi.quantity) as total_sold, SUM(oi.total) as revenue, p.unit
            FROM order_items oi
            JOIN products p ON p.id = oi.product_id
            JOIN orders o ON o.id = oi.order_id
            WHERE o.venue_id = :vid AND o.status != 'cancelled'
            GROUP BY oi.product_id, p.name, p.unit
            ORDER BY total_sold DESC
            LIMIT 5
        """),
        {"vid": venueId},
    ).all()
    top_products = [
        {"productId": r[0], "productName": r[1], "totalSold": float(r[2]), "revenue": float(r[3]), "unit": r[4]}
        for r in top_rows
    ]

    return {
        "todayRevenue": today_revenue,
        "todayOrderCount": today_order_count,
        "totalDebt": total_debt,
        "unpaidDebtCount": unpaid_debt_count,
        "lowStockCount": low_stock,
        "topProducts": top_products,
        "recentOrders": [],
    }


@router.get(
    "/api/venues/{venueId}/report",
    response_model=schemas.SalesReport,
    tags=["venues"],
    summary="Korxona hisoboti",
    description="Batafsil hisobot: sana bo'yicha sotuv, mahsulot bo'yicha statistika, hodim bo'yicha sotuv. start_date, end_date parametrlari.",
)
async def get_venue_report(
    venueId: int,
    year: int | None = None,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SalesReport:
    require_venue_access(current_user, venueId)
    yr = year or now_utc().year
    start = datetime(yr, 1, 1, tzinfo=timezone.utc)
    end = datetime(yr + 1, 1, 1, tzinfo=timezone.utc)
    orders = db.scalars(
        select(models.Order)
        .options(joinedload(models.Order.items))
        .where(models.Order.venue_id == venueId, models.Order.created_at >= start, models.Order.created_at < end)
        .order_by(models.Order.created_at.asc())
    ).unique().all()
    total_revenue = sum(o.total_amount for o in orders)
    total_orders = len(orders)

    # month -> (revenue, count)
    month_map: dict[int, dict[str, Decimal | int]] = {m: {"revenue": Decimal(0), "count": 0} for m in range(1, 13)}
    for o in orders:
        # Exclude cancelled orders from revenue stats
        if o.status == "cancelled":
            continue
        m = int(o.created_at.month)
        month_map[m]["revenue"] += o.total_amount
        month_map[m]["count"] = int(month_map[m]["count"]) + 1

    month_names = [
        "Yanvar",
        "Fevral",
        "Mart",
        "Aprel",
        "May",
        "Iyun",
        "Iyul",
        "Avgust",
        "Sentyabr",
        "Oktyabr",
        "Noyabr",
        "Dekabr",
    ]
    monthly_sales: list[schemas.SalesReportMonth] = [
        schemas.SalesReportMonth(
            month=m,
            monthName=month_names[m - 1],
            revenue=float(month_map[m]["revenue"]),
            orderCount=int(month_map[m]["count"]),
        )
        for m in range(1, 13)
    ]
    all_orders: list[schemas.OrderDetail] = []
    for o in orders:
        customer_name = None
        if o.customer_id:
            c = db.get(models.Customer, o.customer_id)
            customer_name = c.name if c else None
        payment_split = None
        if o.payment_split:
            try:
                payment_split = schemas.PaymentSplit(**json.loads(o.payment_split))
            except Exception:
                payment_split = None
        all_orders.append(
            schemas.OrderDetail(
                id=o.id,
                venueId=o.venue_id,
                customerId=o.customer_id,
                customerName=customer_name,
                totalAmount=float(o.total_amount),
                paymentType=o.payment_type,  # type: ignore[arg-type]
                paymentSplit=payment_split,
                status=o.status,  # type: ignore[arg-type]
                source=o.source,
                notes=o.notes,
                items=[
                    schemas.OrderItem(
                        productId=i.product_id,
                        productName=i.product_name,
                        quantity=i.quantity,
                        unitPrice=float(i.unit_price),
                        discountPct=float(i.discount_pct),
                        total=float(i.total),
                    )
                    for i in o.items
                ],
                createdAt=o.created_at,
            )
        )
    return schemas.SalesReport(
        year=yr,
        totalRevenue=float(total_revenue),
        totalOrders=total_orders,
        monthlySales=monthly_sales,
        allOrders=all_orders,
    )


@router.get(
    "/api/venues/{venueId}/analytics/products",
    tags=["analytics"],
    summary="Mahsulot analitikasi",
    description="Har bir mahsulotning sotuv statistikasi: soni, summasi, o'rtacha narx, trend. Sana bo'yicha filtrlash.",
)
async def get_product_analytics(
    venueId: int,
    period: str = "all",  # day|month|year|all
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    """Mahsulotlar bo'yicha analitik:
    - Eng ko'p foyda keltirgan top 5
    - Eng kam foyda / zarar keltirgan top 5
    - Eng ko'p sotilgan top 5
    - Eng kam sotilgan top 5
    """
    require_venue_access(current_user, venueId)
    now = now_utc()
    start = None
    if period == "day":
        start = datetime(now.year, now.month, now.day, tzinfo=now.tzinfo)
    elif period == "year":
        start = datetime(now.year, 1, 1, tzinfo=now.tzinfo)
    elif period == "month":
        start = datetime(now.year, now.month, 1, tzinfo=now.tzinfo)

    # OrderItem larni Order bilan join qilib olish
    q = (
        select(models.OrderItem, models.Order)
        .join(models.Order, models.OrderItem.order_id == models.Order.id)
        .where(
            models.Order.venue_id == venueId,
            models.Order.status.in_(["completed", "debt"]),
        )
    )
    if start:
        q = q.where(models.Order.created_at >= start)

    rows = db.execute(q).all()

    # Mahsulot bo'yicha agregat
    by_product: dict[int, dict] = {}
    for oi, _o in rows:
        pid = oi.product_id
        if pid not in by_product:
            by_product[pid] = {
                "productId": pid,
                "productName": oi.product_name,
                "quantitySold": 0,
                "revenue": Decimal(0),
                "costTotal": Decimal(0),
            }
        by_product[pid]["quantitySold"] += oi.quantity
        by_product[pid]["revenue"] += oi.total

    # Tan narxni hisoblash uchun har bir mahsulot uchun:
    # 1) Direct mahsulot bo'lsa — InventoryItem.cost_price * quantity
    # 2) Ingredient asosida bo'lsa — recipe orqali masalliq cost'lari yig'indisi
    for pid, data in by_product.items():
        product = db.get(models.Product, pid)
        if not product:
            continue
        qty = Decimal(str(data["quantitySold"]))
        # Direct match
        direct = db.scalar(
            select(models.InventoryItem).where(
                models.InventoryItem.venue_id == venueId,
                models.InventoryItem.item_type == "direct",
                models.InventoryItem.name == product.name,
            )
        )
        if direct:
            data["costTotal"] = direct.cost_price * qty
        else:
            # Recipe orqali
            recipes = db.scalars(
                select(models.ProductRecipe).where(models.ProductRecipe.product_id == pid)
            ).all()
            recipe_cost = Decimal(0)
            for r in recipes:
                inv = db.get(models.InventoryItem, r.inventory_item_id)
                if inv:
                    recipe_cost += r.quantity * inv.cost_price
            data["costTotal"] = recipe_cost * qty

        data["profit"] = data["revenue"] - data["costTotal"]
        data["profitMargin"] = (data["profit"] / data["revenue"] * 100) if data["revenue"] > 0 else 0

    items = [{k: float(v) if isinstance(v, Decimal) else v for k, v in d.items()} for d in by_product.values()]

    top_profit = sorted(items, key=lambda x: x["profit"], reverse=True)[:5]
    bottom_profit = sorted(items, key=lambda x: x["profit"])[:5]
    top_sold = sorted(items, key=lambda x: x["quantitySold"], reverse=True)[:5]
    bottom_sold = sorted(items, key=lambda x: x["quantitySold"])[:5]

    return {
        "topProfit": top_profit,
        "bottomProfit": bottom_profit,
        "topSold": top_sold,
        "bottomSold": bottom_sold,
    }


# ============================================================================
# DO'KON: DAROMAD VA SOF FOYDA
# ============================================================================

PROFIT_YEARS = 5


def _daily_finance(db: Session, venue_id: int, start: date, end: date) -> dict[date, dict[str, Decimal | int]]:
    """Har bir mahalliy (Toshkent) kun uchun daromad, tannarx, xarajat va sotuvlar soni."""
    begin, finish = local_day_range(start, end)
    params = {"vid": venue_id, "begin": begin, "finish": finish}
    days: dict[date, dict[str, Decimal | int]] = {}

    def add(rows, *keys: str) -> None:
        for day, *values in rows:
            row = days.setdefault(day, {"revenue": Decimal(0), "cost": Decimal(0), "expenses": Decimal(0), "count": 0})
            row.update(zip(keys, values))

    add(db.execute(text("""
        SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date, SUM(total_amount), COUNT(*)
        FROM orders
        WHERE venue_id = :vid AND status IN ('completed', 'debt') AND created_at >= :begin AND created_at < :finish
        GROUP BY 1
    """), params), "revenue", "count")
    add(db.execute(text("""
        SELECT (o.created_at AT TIME ZONE 'Asia/Tashkent')::date,
               SUM(COALESCE(oi.cost_total, oi.quantity * COALESCE(oi.cost_price, p.cost_price, 0)))
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        LEFT JOIN products p ON p.id = oi.product_id
        WHERE o.venue_id = :vid AND o.status IN ('completed', 'debt')
          AND o.created_at >= :begin AND o.created_at < :finish
        GROUP BY 1
    """), params), "cost")
    add(db.execute(text("""
        SELECT (date AT TIME ZONE 'Asia/Tashkent')::date, SUM(amount)
        FROM expenses
        WHERE venue_id = :vid AND date >= :begin AND date < :finish
          AND category <> 'Tovar xaridi'  -- tovar puli sotilganda tannarx bo'lib ayiriladi
        GROUP BY 1
    """), params), "expenses")
    return days


def _profit_series(days: dict, starts: list[date], key: Callable[[date], date]) -> schemas.ProfitSeries:
    """Kunlik qatorlarni davrlarga (kun/oy/yil) yig'adi. Kelajakdagi davrlar `starts`ga kirmaydi."""
    groups = {s: [] for s in starts}
    for day, row in days.items():
        if key(day) in groups:
            groups[key(day)].append(row)

    def totals(rows: list[dict]) -> dict:
        revenue, cost, expenses = (sum((r[k] for r in rows), Decimal(0)) for k in ("revenue", "cost", "expenses"))
        amounts = {"revenue": revenue, "cost": cost, "expenses": expenses, "profit": revenue - cost - expenses}
        return {
            **{k: float(v) for k, v in amounts.items()},
            "exact": {k: exact(v) for k, v in amounts.items()},
            "salesCount": sum(r["count"] for r in rows),
        }

    return schemas.ProfitSeries(
        totals=schemas.ProfitTotals(**totals([r for rows in groups.values() for r in rows])),
        points=[schemas.ProfitPoint(date=s.isoformat(), **totals(rows)) for s, rows in groups.items()],
    )


@router.get(
    "/api/venues/{venueId}/retail/profit-report",
    response_model=schemas.ProfitReport,
    tags=["analytics"],
    summary="Do'kon daromadi va sof foydasi",
    description="Kunlik, oylik va yillik daromad hamda sof foyda (daromad - tannarx - xarajatlar).",
)
async def get_profit_report(
    venueId: int,
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner", "shop_admin")),
) -> schemas.ProfitReport:
    require_venue_access(current_user, venueId)
    today = now_utc().astimezone(LOCAL_TZ).date()
    first_year = today.year - PROFIT_YEARS + 1
    begin = date(min(first_year, year), 1, 1)
    days = _daily_finance(db, venueId, begin, today) if begin <= today else {}

    month_start = date(year, month, 1)
    month_days = [d for i in range(31) if (d := month_start + timedelta(days=i)).month == month and d <= today]
    months = [d for m in range(1, 13) if (d := date(year, m, 1)) <= today]
    years = [date(y, 1, 1) for y in range(first_year, today.year + 1)]

    missing = db.scalars(text("""
        SELECT DISTINCT oi.product_name
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        LEFT JOIN products p ON p.id = oi.product_id
        WHERE o.venue_id = :vid AND o.status IN ('completed', 'debt') AND o.created_at >= :begin
          AND oi.cost_total IS NULL AND COALESCE(oi.cost_price, p.cost_price, 0) = 0
        ORDER BY 1
    """), {"vid": venueId, "begin": local_day_range(begin)[0]}).all()

    return schemas.ProfitReport(
        today=_profit_series(days, [today], lambda d: d).totals,
        daily=_profit_series(days, month_days, lambda d: d),
        monthly=_profit_series(days, months, lambda d: d.replace(day=1)),
        yearly=_profit_series(days, years, lambda d: d.replace(month=1, day=1)),
        missingCost=list(missing),
    )


def _top_items(rows, buckets: list[date], limit: int = 5) -> list[schemas.DashboardTopItem]:
    """(davr, id, nom, summa[, qo'shimchalar]) qatorlarini obyekt bo'yicha yig'ib, eng kattalarini qaytaradi."""
    index = {b: i for i, b in enumerate(buckets)}
    items: dict[int | None, dict] = {}
    for r in rows:
        it = items.setdefault(r.id, {
            "id": r.id, "name": r.name or "Noma'lum", "total": Decimal(0), "unit": r._mapping.get("unit"),
            "quantity": None, "count": None, "values": [Decimal(0)] * len(buckets),
        })
        it["total"] += r.amount
        it["values"][index[r.bucket]] += r.amount
        for key in ("quantity", "count"):
            value = r._mapping.get(key)
            if value is not None:
                it[key] = (it[key] or 0) + value
    ranked = sorted(items.values(), key=lambda x: -x["total"])[:limit]
    return [
        schemas.DashboardTopItem(**{
            **it,
            "total": float(it["total"]), "totalExact": exact(it["total"]),
            "values": [float(v) for v in it["values"]],
        })
        for it in ranked
    ]


@router.get(
    "/api/venues/{venueId}/retail/dashboard",
    response_model=schemas.RetailDashboardData,
    tags=["analytics"],
    summary="Do'kon dashboardi",
    description="Ko'rsatkichlar va top ro'yxatlar: oy kunlari (period=day) yoki yil oylari (period=month) bo'yicha.",
)
async def get_retail_dashboard(
    venueId: int,
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    period: Literal["day", "month"] = "day",
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.RetailDashboardData:
    require_venue_access(current_user, venueId)
    is_admin = current_user.role in ("owner", "shop_admin")
    today = now_utc().astimezone(LOCAL_TZ).date()
    if period == "day":
        first = date(year, month, 1)
        buckets = [d for i in range(31) if (d := first + timedelta(days=i)).month == month and d <= today]
        key = lambda d: d  # noqa: E731
    else:
        first = date(year, 1, 1)
        buckets = [d for m in range(1, 13) if (d := date(year, m, 1)) <= today]
        key = lambda d: d.replace(day=1)  # noqa: E731
    if buckets:
        last = (buckets[-1] if period == "day" else min(today, date(year, 12, 31)))
    else:
        last = first - timedelta(days=1)  # kelajakdagi davr: bo'sh oraliq
    begin, _ = local_day_range(first)
    finish = local_day_range(last)[1]
    params = {"vid": venueId, "unit": period, "begin": begin, "finish": finish}

    # --- Ko'rsatkichlar (kunlik qatorlardan) ---
    today_params = {"vid": venueId}
    today_params["begin"], today_params["finish"] = local_day_range(today)

    def daily_sum(sql: str) -> dict[date, Decimal]:
        query = text(sql)
        rows = [*db.execute(query, params), *db.execute(query, today_params)]
        return {day: amount for day, amount in rows}

    finance = {**_daily_finance(db, venueId, first, last), **_daily_finance(db, venueId, today, today)}
    given = daily_sum("""
        SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date, SUM(amount) FROM debts
        WHERE venue_id = :vid AND created_at >= :begin AND created_at < :finish GROUP BY 1
    """)
    collected = daily_sum("""
        SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date, SUM(amount) FROM debt_payments
        WHERE venue_id = :vid AND method IS NOT NULL AND created_at >= :begin AND created_at < :finish GROUP BY 1
    """)

    def metric(per_day: dict[date, Decimal | int]) -> schemas.DashboardMetric:
        sums = {b: Decimal(0) for b in buckets}
        for d, v in per_day.items():
            if key(d) in sums and first <= d <= last:
                sums[key(d)] += v
        total, now = sum(sums.values(), Decimal(0)), per_day.get(today, 0)
        return schemas.DashboardMetric(
            total=float(total), today=float(now), totalExact=exact(total), todayExact=exact(now),
            values=[float(v) for v in sums.values()],
        )

    revenue = metric({d: r["revenue"] for d, r in finance.items()})
    sales = metric({d: r["count"] for d, r in finance.items()})

    def average(total: str | float, count: float) -> str | None:
        return exact(Decimal(str(total)) / int(count)) if count else None

    average_total, average_today = average(revenue.totalExact, sales.total), average(revenue.todayExact, sales.today)

    metrics = {
        "revenue": revenue,
        "sales": sales,
        "averageCheck": schemas.DashboardMetric(
            total=average_total, today=average_today, totalExact=average_total, todayExact=average_today,
            values=[average(r, c) for r, c in zip(revenue.values, sales.values)],
        ),
        "debtGiven": metric(given),
        "debtCollected": metric(collected),
    }
    if is_admin:
        metrics["profit"] = metric({d: r["revenue"] - r["cost"] - r["expenses"] for d, r in finance.items()})
        metrics["expenses"] = metric({d: r["expenses"] for d, r in finance.items()})

    # --- Top ro'yxatlar ---
    items_sql = """
        SELECT date_trunc(:unit, o.created_at AT TIME ZONE 'Asia/Tashkent')::date AS bucket,
               oi.product_id AS id, MAX(COALESCE(p.name, oi.product_name)) AS name,
               {amount} AS amount, SUM(oi.quantity) AS quantity, MAX(p.unit) AS unit
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        LEFT JOIN products p ON p.id = oi.product_id
        WHERE o.venue_id = :vid AND o.status IN ('completed', 'debt')
          AND o.created_at >= :begin AND o.created_at < :finish
        GROUP BY 1, 2
    """
    top_products = _top_items(db.execute(text(items_sql.format(amount="SUM(oi.total)")), params), buckets)
    top_profit = None
    if is_admin:
        profit_sql = items_sql.format(amount="SUM(oi.total - COALESCE(oi.cost_total, oi.quantity * COALESCE(oi.cost_price, p.cost_price, 0)))")
        top_profit = [i for i in _top_items(db.execute(text(profit_sql), params), buckets) if i.total > 0]
    top_cashiers = _top_items(db.execute(text("""
        SELECT date_trunc(:unit, created_at AT TIME ZONE 'Asia/Tashkent')::date AS bucket,
               cashier_id AS id, MAX(cashier_name) AS name, SUM(total_amount) AS amount, COUNT(*) AS count
        FROM orders
        WHERE venue_id = :vid AND status IN ('completed', 'debt') AND created_at >= :begin AND created_at < :finish
        GROUP BY 1, 2
    """), params), buckets)

    # Qarzdorlar: avval hozir qarzi ko'plar, keyin shu davrda ko'p qarz olganlar
    taken = {i.id: i for i in _top_items(db.execute(text("""
        SELECT date_trunc(:unit, d.created_at AT TIME ZONE 'Asia/Tashkent')::date AS bucket,
               d.customer_id AS id, MAX(c.name) AS name, SUM(d.amount) AS amount
        FROM debts d LEFT JOIN customers c ON c.id = d.customer_id
        WHERE d.venue_id = :vid AND d.created_at >= :begin AND d.created_at < :finish
        GROUP BY 1, 2
    """), params), buckets, limit=100_000)}
    owing = db.execute(text("""
        SELECT d.customer_id AS id, MAX(c.name) AS name, SUM(d.amount - d.paid_amount) AS remaining
        FROM debts d LEFT JOIN customers c ON c.id = d.customer_id
        WHERE d.venue_id = :vid AND d.paid_amount < d.amount
        GROUP BY 1
    """), {"vid": venueId}).all()
    for r in owing:
        item = taken.setdefault(r.id, schemas.DashboardTopItem(
            id=r.id, name=r.name or "Noma'lum", total=0, values=[0] * len(buckets)))
        item.remaining = float(r.remaining)
    top_debtors = sorted(taken.values(), key=lambda i: (-(i.remaining or 0), -i.total))[:5]
    for item in top_debtors:
        item.remaining = item.remaining or 0

    return schemas.RetailDashboardData(
        buckets=[b.isoformat() for b in buckets],
        metrics=metrics,
        remainingDebt=round(float(sum((r.remaining for r in owing), Decimal(0))), 2),
        debtorsCount=len(owing),
        topProducts=top_products,
        topCashiers=top_cashiers,
        topDebtors=top_debtors,
        topProfit=top_profit,
    )


# ============================================================================
# ONLINE ORDERS (Telegram WebApp)
# ============================================================================

