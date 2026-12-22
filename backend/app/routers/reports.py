"""Router: Reports & Dashboard"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func, text
from sqlalchemy.orm import Session, joinedload

from .. import auth, models, schemas
from ..db import get_db
from ..helpers import now_utc, start_of_today_utc, require_venue_access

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

    today_revenue = sum(float(o.total_amount) for o in today_orders)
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
            SELECT oi.product_id, p.name, SUM(oi.quantity) as total_sold, SUM(oi.quantity * oi.unit_price) as revenue
            FROM order_items oi
            JOIN products p ON p.id = oi.product_id
            JOIN orders o ON o.id = oi.order_id
            WHERE o.venue_id = :vid AND o.status != 'cancelled'
            GROUP BY oi.product_id, p.name
            ORDER BY total_sold DESC
            LIMIT 5
        """),
        {"vid": venueId},
    ).all()
    top_products = [
        {"productId": r[0], "productName": r[1], "totalSold": int(r[2]), "revenue": float(r[3])}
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
    total_revenue = sum(float(o.total_amount) for o in orders)
    total_orders = len(orders)

    # month -> (revenue, count)
    month_map: dict[int, dict[str, float | int]] = {m: {"revenue": 0.0, "count": 0} for m in range(1, 13)}
    for o in orders:
        # Exclude cancelled orders from revenue stats
        if o.status == "cancelled":
            continue
        m = int(o.created_at.month)
        month_map[m]["revenue"] = float(month_map[m]["revenue"]) + float(o.total_amount)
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
                "revenue": 0.0,
                "costTotal": 0.0,
            }
        line_total = float(oi.total)
        by_product[pid]["quantitySold"] += int(oi.quantity)
        by_product[pid]["revenue"] += line_total

    # Tan narxni hisoblash uchun har bir mahsulot uchun:
    # 1) Direct mahsulot bo'lsa — InventoryItem.cost_price * quantity
    # 2) Ingredient asosida bo'lsa — recipe orqali masalliq cost'lari yig'indisi
    for pid, data in by_product.items():
        product = db.get(models.Product, pid)
        if not product:
            continue
        qty = data["quantitySold"]
        # Direct match
        direct = db.scalar(
            select(models.InventoryItem).where(
                models.InventoryItem.venue_id == venueId,
                models.InventoryItem.item_type == "direct",
                models.InventoryItem.name == product.name,
            )
        )
        if direct:
            data["costTotal"] = float(direct.cost_price) * qty
        else:
            # Recipe orqali
            recipes = db.scalars(
                select(models.ProductRecipe).where(models.ProductRecipe.product_id == pid)
            ).all()
            recipe_cost = 0.0
            for r in recipes:
                inv = db.get(models.InventoryItem, r.inventory_item_id)
                if inv:
                    recipe_cost += float(r.quantity) * float(inv.cost_price)
            data["costTotal"] = recipe_cost * qty

        data["profit"] = data["revenue"] - data["costTotal"]
        data["profitMargin"] = (data["profit"] / data["revenue"] * 100) if data["revenue"] > 0 else 0

    items = list(by_product.values())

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
# ONLINE ORDERS (Telegram WebApp)
# ============================================================================

