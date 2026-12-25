"""Router: Expenses & Finance"""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import exact, now_utc, require_venue_access, require_admin_or_owner, ws_broadcast

router = APIRouter(tags=["Expenses & Finance"])


@router.get(
    "/api/venues/{venueId}/expenses",
    response_model=list[schemas.ExpenseSchema],
    tags=["finance"],
    summary="Xarajatlar ro'yxati",
    description="Korxonadagi barcha xarajatlar: sana, kategoriya, summa, tavsif. Sana bo'yicha filtrlash: start_date, end_date.",
)
async def list_expenses(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.ExpenseSchema]:
    require_venue_access(current_user, venueId)
    expenses = db.scalars(
        select(models.Expense)
        .where(models.Expense.venue_id == venueId)
        .order_by(models.Expense.date.desc())
        .limit(500)
    ).all()
    return [
        schemas.ExpenseSchema(
            id=e.id, venueId=e.venue_id, category=e.category,
            amount=float(e.amount), description=e.description,
            date=e.date, createdBy=e.created_by, createdAt=e.created_at,
        )
        for e in expenses
    ]


@router.post(
    "/api/venues/{venueId}/expenses",
    response_model=schemas.ExpenseSchema,
    status_code=status.HTTP_201_CREATED,
    tags=["finance"],
    summary="Yangi xarajat qo'shish",
    description="Korxona xarajatini ro'yxatga olish: kategoriya, summa, tavsif.",
)
async def create_expense(
    venueId: int,
    payload: schemas.ExpenseInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ExpenseSchema:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    expense_date = datetime.fromisoformat(payload.date) if payload.date else now_utc()
    e = models.Expense(
        venue_id=venueId,
        category=payload.category,
        amount=payload.amount,
        description=payload.description,
        date=expense_date,
        created_by=current_user.id,
    )
    db.add(e)
    db.flush()
    db.refresh(e)
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "reports", "new_expense", {
        "id": e.id, "category": e.category, "amount": float(e.amount),
    })
    return schemas.ExpenseSchema(
        id=e.id, venueId=e.venue_id, category=e.category,
        amount=float(e.amount), description=e.description,
        date=e.date, createdBy=e.created_by, createdAt=e.created_at,
    )


@router.delete(
    "/api/venues/{venueId}/expenses/{expenseId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["finance"],
    summary="Xarajatni o'chirish",
    description="Xarajatni bazadan o'chirish.",
)
async def delete_expense(
    venueId: int,
    expenseId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    e = db.get(models.Expense, expenseId)
    if not e or e.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(e)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/api/venues/{venueId}/finance/summary",
    response_model=schemas.FinanceSummary,
    tags=["finance"],
    summary="Moliyaviy xulosa",
    description="Korxonaning tanlangan davr uchun moliyaviy xulosasi: jami sotuv, xarajatlar, sof foyda, mahsulot tannarxi. start_date, end_date parametrlari.",
)
async def get_finance_summary(
    venueId: int,
    period: str = "month",  # day|month|year|all
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.FinanceSummary:
    require_venue_access(current_user, venueId)
    now = now_utc()
    start = None
    if period == "day":
        start = datetime(now.year, now.month, now.day, tzinfo=now.tzinfo)
        label = now.strftime("%d.%m.%Y")
    elif period == "year":
        start = datetime(now.year, 1, 1, tzinfo=now.tzinfo)
        label = str(now.year)
    elif period == "all":
        label = "Barcha vaqt"
    else:
        start = datetime(now.year, now.month, 1, tzinfo=now.tzinfo)
        label = now.strftime("%m/%Y")

    rev_q = select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
        models.Order.venue_id == venueId, models.Order.status.in_(["completed", "debt"]))
    exp_q = select(func.coalesce(func.sum(models.Expense.amount), 0)).where(
        models.Expense.venue_id == venueId)
    inv_q = select(models.InventoryTransaction).where(
        models.InventoryTransaction.venue_id == venueId, models.InventoryTransaction.type == "in")
    if start:
        rev_q = rev_q.where(models.Order.created_at >= start)
        exp_q = exp_q.where(models.Expense.date >= start)
        inv_q = inv_q.where(models.InventoryTransaction.created_at >= start)

    revenue = Decimal(db.scalar(rev_q) or 0)
    manual_expenses = Decimal(db.scalar(exp_q) or 0)
    # Mahsulot xaridlari (ombor kirimi * tan narx)
    inv_txs = db.scalars(inv_q).all()
    product_expenses = Decimal(0)
    for tx in inv_txs:
        item = db.get(models.InventoryItem, tx.item_id)
        if item:
            pack_size = Decimal(item.pack_size) if item.pack_size and item.pack_size > 0 else 1
            product_expenses += Decimal(tx.quantity) * pack_size * Decimal(item.cost_price)
    expenses = manual_expenses + product_expenses
    return schemas.FinanceSummary(
        totalRevenue=float(revenue), totalExpenses=float(expenses), netProfit=float(revenue - expenses),
        totalRevenueExact=exact(revenue), totalExpensesExact=exact(expenses), netProfitExact=exact(revenue - expenses),
        periodLabel=label,
    )


@router.get(
    "/api/venues/{venueId}/finance/chart",
    response_model=list[schemas.FinanceChartPoint],
    tags=["finance"],
    summary="Moliyaviy grafik ma'lumotlari",
    description="Kunlik sotuv va xarajat ma'lumotlari grafik uchun. start_date, end_date parametrlari. Har bir kun uchun: sana, sotuv, xarajat.",
)
async def get_finance_chart(
    venueId: int,
    period: str = "month",  # day|month|year
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.FinanceChartPoint]:
    require_venue_access(current_user, venueId)
    now = now_utc()
    points: list[schemas.FinanceChartPoint] = []

    if period == "day":
        # Oxirgi 24 soat — soatlik
        for h in range(24):
            hour_start = datetime(now.year, now.month, now.day, h, tzinfo=now.tzinfo)
            hour_end = datetime(now.year, now.month, now.day, h, 59, 59, tzinfo=now.tzinfo)
            rev = float(db.scalar(
                select(func.coalesce(func.sum(models.Order.total_amount), 0))
                .where(models.Order.venue_id == venueId, models.Order.status.in_(["completed", "debt"]),
                       models.Order.created_at >= hour_start, models.Order.created_at <= hour_end)
            ) or 0)
            exp = float(db.scalar(
                select(func.coalesce(func.sum(models.Expense.amount), 0))
                .where(models.Expense.venue_id == venueId,
                       models.Expense.date >= hour_start, models.Expense.date <= hour_end)
            ) or 0)
            points.append(schemas.FinanceChartPoint(
                label=f"{h:02d}:00", revenue=rev, expenses=exp, profit=rev - exp,
            ))
    elif period == "year":
        # 12 oy
        for m in range(1, 13):
            m_start = datetime(now.year, m, 1, tzinfo=now.tzinfo)
            if m < 12:
                m_end = datetime(now.year, m + 1, 1, tzinfo=now.tzinfo)
            else:
                m_end = datetime(now.year + 1, 1, 1, tzinfo=now.tzinfo)
            rev = float(db.scalar(
                select(func.coalesce(func.sum(models.Order.total_amount), 0))
                .where(models.Order.venue_id == venueId, models.Order.status.in_(["completed", "debt"]),
                       models.Order.created_at >= m_start, models.Order.created_at < m_end)
            ) or 0)
            exp = float(db.scalar(
                select(func.coalesce(func.sum(models.Expense.amount), 0))
                .where(models.Expense.venue_id == venueId,
                       models.Expense.date >= m_start, models.Expense.date < m_end)
            ) or 0)
            month_names = ["Yan", "Fev", "Mar", "Apr", "May", "Iyun", "Iyul", "Avg", "Sen", "Okt", "Noy", "Dek"]
            points.append(schemas.FinanceChartPoint(
                label=month_names[m - 1], revenue=rev, expenses=exp, profit=rev - exp,
            ))
    else:
        # Oylik — kunlik
        import calendar
        days_in_month = calendar.monthrange(now.year, now.month)[1]
        for d in range(1, days_in_month + 1):
            d_start = datetime(now.year, now.month, d, tzinfo=now.tzinfo)
            d_end = datetime(now.year, now.month, d, 23, 59, 59, tzinfo=now.tzinfo)
            rev = float(db.scalar(
                select(func.coalesce(func.sum(models.Order.total_amount), 0))
                .where(models.Order.venue_id == venueId, models.Order.status.in_(["completed", "debt"]),
                       models.Order.created_at >= d_start, models.Order.created_at <= d_end)
            ) or 0)
            exp = float(db.scalar(
                select(func.coalesce(func.sum(models.Expense.amount), 0))
                .where(models.Expense.venue_id == venueId,
                       models.Expense.date >= d_start, models.Expense.date <= d_end)
            ) or 0)
            points.append(schemas.FinanceChartPoint(
                label=str(d), revenue=rev, expenses=exp, profit=rev - exp,
            ))

    return points


@router.get(
    "/api/venues/{venueId}/finance/product-expenses",
    tags=["finance"],
    summary="Mahsulot tannarxi",
    description="Har bir mahsulotning sotuv narxi, tannarxi va foydasi. Retsept asosida hisoblanadi.",
)
async def get_product_expenses(
    venueId: int,
    period: str = "month",  # day|month|year|all
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    """Mahsulot xaridlari uchun sarflangan summa (ombor kirimlaridan: quantity * cost_price)."""
    require_venue_access(current_user, venueId)
    now = now_utc()
    if period == "all":
        start = None
    elif period == "day":
        start = datetime(now.year, now.month, now.day, tzinfo=now.tzinfo)
    elif period == "year":
        start = datetime(now.year, 1, 1, tzinfo=now.tzinfo)
    else:
        start = datetime(now.year, now.month, 1, tzinfo=now.tzinfo)

    # Kirim tranzaksiyalari (type='in') — mahsulot bo'yicha guruhlab yig'amiz
    query = select(
        models.InventoryTransaction.item_id,
        models.InventoryTransaction.item_id,
        func.sum(models.InventoryTransaction.quantity),
    ).where(
        models.InventoryTransaction.venue_id == venueId,
        models.InventoryTransaction.type == "in",
    )
    if start:
        query = query.where(models.InventoryTransaction.created_at >= start)
    query = query.group_by(models.InventoryTransaction.item_id)
    rows = db.execute(query).all()
    total = Decimal(0)
    details = []
    for row in rows:
        item_id = row[0]
        sum_qty_pack = Decimal(row[2])  # tranzaksiyalar yig'indisi (paket birligida)
        item = db.get(models.InventoryItem, item_id)
        if item:
            pack_size = Decimal(item.pack_size) if item.pack_size and item.pack_size > 0 else 1
            qty_in_sales_units = sum_qty_pack * pack_size
            cost = qty_in_sales_units * Decimal(item.cost_price)
            total += cost
            details.append({
                "itemName": item.name,
                "quantity": float(qty_in_sales_units),
                "unit": item.unit,
                "costPrice": float(item.cost_price),
                "totalCost": float(cost),
            })
    return {"total": float(total), "totalExact": exact(total), "details": details}


# ============================================================================
# PRODUCT RECIPES & INVENTORY DEDUCTION ON SALE
# ============================================================================

