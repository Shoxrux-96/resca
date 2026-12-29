"""Router: Expenses & Finance"""
from __future__ import annotations

import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas, stock
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import LOCAL_TZ, SOLD, exact, local_day_range, now_local, now_utc, period_start, require_venue_access, require_admin_or_owner, ws_broadcast

router = APIRouter(tags=["Expenses & Finance"])


@router.get(
    "/api/venues/{venueId}/expenses",
    response_model=list[schemas.ExpenseSchema],
    tags=["finance"],
    summary="Xarajatlar ro'yxati",
    description="Korxonadagi barcha xarajatlar: sana, kategoriya, summa, tavsif. Sana bo'yicha filtrlash: dateFrom, dateTo (YYYY-MM-DD).",
)
async def list_expenses(
    venueId: int,
    dateFrom: date | None = None,
    dateTo: date | None = None,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.ExpenseSchema]:
    require_venue_access(current_user, venueId)
    q = select(models.Expense).where(models.Expense.venue_id == venueId).order_by(models.Expense.date.desc(), models.Expense.id.desc())
    if dateFrom:
        q = q.where(models.Expense.date >= local_day_range(dateFrom)[0])
    if dateTo:
        q = q.where(models.Expense.date < local_day_range(dateTo)[1])
    expenses = page.rows(db, q)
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
    expense_date = payload.date or now_utc()
    if expense_date.tzinfo is None:
        if not (expense_date.hour or expense_date.minute):  # faqat sana yuborilgan: kun o'rtasi, boshqa kunga o'tib ketmaydi
            expense_date = expense_date.replace(hour=12)
        expense_date = expense_date.replace(tzinfo=LOCAL_TZ)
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
    description="Tanlangan davr: daromad, sotilganlar tannarxi, boshqa xarajatlar, isrof va sof foyda (daromad - tannarx - xarajatlar - isrof). Omborga olingan yuk alohida ko'rsatiladi.",
)
async def get_finance_summary(
    venueId: int,
    period: str = "month",  # day|month|year|all
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.FinanceSummary:
    require_venue_access(current_user, venueId)
    start, end, label = _period(period)
    rows = _money_rows(db, venueId, start, end)
    total = {k: sum((amount for _, amount in rows[k]), Decimal(0)) for k in rows}
    expenses = total["cost"] + total["other"] + total["loss"]
    profit = total["revenue"] - expenses
    return schemas.FinanceSummary(
        totalRevenue=float(total["revenue"]), totalExpenses=float(expenses), netProfit=float(profit),
        totalRevenueExact=exact(total["revenue"]), totalExpensesExact=exact(expenses), netProfitExact=exact(profit),
        costExact=exact(total["cost"]), otherExact=exact(total["other"]), lossExact=exact(total["loss"]), purchasesExact=exact(total["purchases"]),
        missingCost=_missing_cost(db, venueId, start, end), periodLabel=label,
    )


def _period(period: str) -> tuple[datetime | None, datetime | None, str]:
    """Davr boshi, oxiri (kirmaydi) va nomi. "all" da chegara yo'q."""
    now, start = now_local(), period_start(period)
    if not start:
        return None, None, tr("Barcha vaqt")
    if period == "day":
        return start, start + timedelta(days=1), now.strftime("%d.%m.%Y")
    if period == "year":
        return start, start.replace(year=start.year + 1), str(now.year)
    return start, start + timedelta(days=calendar.monthrange(now.year, now.month)[1]), now.strftime("%m/%Y")


def _between(column, start: datetime | None, end: datetime | None) -> list:
    return [column >= start, column < end] if start and end else []


def _money_rows(db: Session, venue_id: int, start: datetime | None, end: datetime | None) -> dict[str, list[tuple[datetime, Decimal]]]:
    """Soatlar bo'yicha yig'ilgan pullar. Xulosa ham, diagramma ham shundan olinadi, shuning uchun bir-biriga doim mos."""
    order, line, expense, tx = models.Order, models.OrderItem, models.Expense, models.InventoryTransaction
    sold = [order.venue_id == venue_id, order.status.in_(SOLD), *_between(order.created_at, start, end)]

    def hourly(at, amount, *where, join=None) -> list[tuple[datetime, Decimal]]:
        hour = func.date_trunc("hour", at)
        q = select(hour, func.sum(amount))
        q = q.join(join, join.id == line.order_id) if join else q
        return [(h, Decimal(v)) for h, v in db.execute(q.where(*where).group_by(hour)) if v is not None]

    rows = {
        "revenue": hourly(order.created_at, order.total_amount, *sold),
        "cost": [],
        # Do'konda yuk puli xarajatga ham yoziladi, lekin u sotilganda tannarx bo'lib ayiriladi
        "other": hourly(expense.date, expense.amount, expense.venue_id == venue_id, expense.category != "Tovar xaridi", *_between(expense.date, start, end)),
        # Isrof: qo'lda qilingan chiqim (savdo sarfi buyurtmaga bog'langan va unda summa yozilmaydi)
        "loss": hourly(tx.created_at, tx.total_cost, tx.venue_id == venue_id, tx.type == "out", *_between(tx.created_at, start, end)),
        # Har kirim o'z kunidagi narxda (keyin narx o'zgarsa ham o'tgan xarid o'zgarmaydi)
        "purchases": hourly(tx.created_at, tx.total_cost, tx.venue_id == venue_id, tx.type == "in", *_between(tx.created_at, start, end)),
    }
    hour = func.date_trunc("hour", order.created_at)
    now_cost: dict[int, Decimal] = {}
    for at, product_id, cost, uncosted in db.execute(
            select(hour, line.product_id, func.sum(line.cost_total), func.sum(line.quantity).filter(line.cost_total.is_(None)))
            .join(order, order.id == line.order_id).where(*sold).group_by(hour, line.product_id)):
        amount = Decimal(cost or 0)
        if uncosted:  # tannarx muhrlanmagan eski savdo: hozirgi narxda
            if product_id not in now_cost:
                now_cost[product_id] = stock.unit_cost(db, venue_id, product_id)
            amount += now_cost[product_id] * Decimal(str(uncosted))
        rows["cost"].append((at, amount))
    return rows


def _missing_cost(db: Session, venue_id: int, start: datetime | None, end: datetime | None) -> list[str]:
    order, line = models.Order, models.OrderItem
    names = db.execute(select(line.product_id, func.max(line.product_name)).join(order, order.id == line.order_id).where(
        order.venue_id == venue_id, order.status.in_(SOLD), line.cost_total.is_(None), *_between(order.created_at, start, end)).group_by(line.product_id)).all()
    return sorted(name for product_id, name in names if not stock.unit_cost(db, venue_id, product_id))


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
    start, end, _ = _period(period if period in ("day", "year") else "month")
    if period == "day":
        labels, slot = [f"{h:02d}:00" for h in range(24)], lambda at: at.hour
    elif period == "year":
        labels = [tr(m) for m in ("Yan", "Fev", "Mar", "Apr", "May", "Iyun", "Iyul", "Avg", "Sen", "Okt", "Noy", "Dek")]  # i18n
        slot = lambda at: at.month - 1
    else:
        labels, slot = [str(d + 1) for d in range((end - start).days)], lambda at: at.day - 1
    sums = {}
    for kind, rows in _money_rows(db, venueId, start, end).items():
        sums[kind] = [Decimal(0)] * len(labels)
        for at, amount in rows:
            sums[kind][slot(at.astimezone(LOCAL_TZ))] += amount
    points = []
    for i, label in enumerate(labels):
        expenses = sums["cost"][i] + sums["other"][i] + sums["loss"][i]
        points.append(schemas.FinanceChartPoint(label=label, revenue=float(sums["revenue"][i]), expenses=float(expenses), profit=float(sums["revenue"][i] - expenses),
                                                spent=float(sums["purchases"][i] + sums["other"][i])))
    return points


@router.get(
    "/api/venues/{venueId}/finance/product-expenses", response_model=schemas.ProductExpenses,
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
    start = period_start(period)

    tx, item = models.InventoryTransaction, models.InventoryItem
    name = func.coalesce(item.name, tx.item_name)  # o'chirilgan mahsulot nomi tranzaksiyada saqlangan
    query = (select(name, item.unit, func.sum(tx.quantity * func.coalesce(item.pack_size, 1)), func.sum(func.coalesce(tx.total_cost, 0)))
             .outerjoin(item, item.id == tx.item_id).where(tx.venue_id == venueId, tx.type == "in"))
    if start:
        query = query.where(tx.created_at >= start)
    total = Decimal(0)
    details = []
    for label, unit, quantity, cost in db.execute(query.group_by(tx.item_id, name, item.unit).order_by(name)):
        total += cost
        details.append({
            "itemName": label, "quantity": float(quantity), "unit": unit or "",
            "costPrice": float(cost / quantity) if quantity else 0, "totalCost": float(cost),
        })
    return {"total": float(total), "totalExact": exact(total), "details": details}


# ============================================================================
# PRODUCT RECIPES & INVENTORY DEDUCTION ON SALE
# ============================================================================

