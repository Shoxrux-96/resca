"""Vozvrat: do'kon savdosidan qaytarilgan tovar.

Vozvrat o'zi ham `orders` qatori, faqat miqdor va summalari manfiy va `return_of_id` asl savdoni ko'rsatadi.
Shuning uchun tushum, tannarx va foyda yig'indilari hamma hisobotda o'zi to'g'ri chiqadi (vozvrat qilingan kunga
yoziladi). Savdolar SONI sanaladigan joyda esa `helpers.IS_SALE` bilan chiqarib tashlanadi.
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .i18n import tr
from . import batches, models, schemas
from .helpers import exact, now_utc

ZERO = Decimal(0)
SOURCE = "retail_return"


def tiyin(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), ROUND_HALF_UP)


def returned_so_far(db: Session, item_ids) -> dict[int, tuple[Decimal, Decimal]]:
    """{savdo qatori: (qaytarilgan miqdor, qaytarilgan pul)}. `item_ids`: ro'yxat yoki so'rov."""
    line = models.OrderItem
    return {i: (batches.exact(-q), -t) for i, q, t in db.execute(
        select(line.return_of_id, func.sum(line.quantity), func.sum(line.total))
        .where(line.return_of_id.in_(item_ids)).group_by(line.return_of_id))}


def _sold_parts(db: Session, item: models.OrderItem) -> list[tuple[int, Decimal, Decimal | None]]:
    """Qator qaysi partiyadan qancha olgani, oldingi vozvratlar ayirilgan. Oxirgi olingani birinchi qaytadi."""
    sale, line = models.BatchSale, models.OrderItem
    rows = db.execute(
        select(sale.batch_id, func.sum(sale.quantity), func.sum(sale.cost), func.count(), func.count(sale.cost))
        .join(line, line.id == sale.order_item_id).where((line.id == item.id) | (line.return_of_id == item.id))
        .group_by(sale.batch_id).order_by(sale.batch_id.desc()))
    return [(b, q, c if known == n else None) for b, q, c, n, known in rows if q > 0]


def _take_back(db: Session, item: models.OrderItem, qty: Decimal) -> tuple[list, Decimal | None]:
    """Qaytgan miqdor tushadigan partiyalar [(partiya yoki None, miqdor, tan narx)] va ularning umumiy tan narxi."""
    parts, left = [], qty
    for batch_id, sold, cost in _sold_parts(db, item):
        if left <= 0:
            break
        part = min(sold, left)
        back = None if cost is None else cost if part == sold else batches.exact(cost * part / sold)
        parts.append((batch_id, part, back))
        left -= part
    if left > 0:  # partiyasi yozilmagan eski savdo, o'chirilgan partiya yoki qoldig'i yuritilmaydigan tovar
        unit = None if item.cost_total is None else Decimal(item.cost_total) / batches.exact(item.quantity)
        parts.append((None, left, None if unit is None else batches.exact(unit * left)))
    costs = [c for *_, c in parts]
    return parts, None if None in costs else sum(costs, ZERO)


def _restock(db: Session, product: models.Product, parts: list, qty: Decimal, user_id: int) -> None:
    """Tovar o'zi chiqqan partiyaga, o'sha tan narxi bilan qaytadi."""
    batches._reconcile(db, product)
    for batch_id, part, cost in parts:
        batch = db.get(models.ProductBatch, batch_id) if batch_id else None
        if batch:
            batch.remaining += part
        else:
            batches._add(db, product, part, None if cost is None else batches.exact(cost / part), "return", created_by=user_id)
    db.flush()
    product.stock = batches.exact(product.stock or 0) + qty
    batches._sync_cost(db, product)


def _reduce_debt(db: Session, sale: models.Order, amount: Decimal, user: schemas.User) -> Decimal:
    """Pul berishdan oldin shu savdoning to'lanmagan qarzi yopiladi. Yopilgan summani qaytaradi."""
    debt, closed = models.Debt, ZERO
    for d in db.scalars(select(debt).where(debt.order_id == sale.id, debt.venue_id == sale.venue_id, debt.paid_amount < debt.amount)
                        .order_by(debt.id).with_for_update().execution_options(populate_existing=True)):
        part = min(d.amount - d.paid_amount, amount - closed)
        if part <= 0:
            break
        d.paid_amount += part
        d.status, d.paid_at = ("paid", now_utc()) if d.paid_amount >= d.amount else ("partial", d.paid_at)
        closed += part
        customer = db.get(models.Customer, d.customer_id)
        # method bo'sh: pul kelmagan, shuning uchun "Qarz undiruvi"da ko'rinmaydi
        db.add(models.DebtPayment(venue_id=sale.venue_id, customer_id=d.customer_id, customer_name=customer.name if customer else None,
                                  amount=part, method=None, user_id=user.id, user_name=user.name or user.phone))
    return closed


def make(db: Session, venue_id: int, sale_id: int, payload: schemas.RetailReturnInput, user: schemas.User) -> models.Order:
    """Vozvratni yozadi. Savdo qulflanadi: ikki kassa bitta tovarni ikki marta qaytarib yubormaydi."""
    sale = db.get(models.Order, sale_id, with_for_update=True, populate_existing=True)
    if not sale or sale.venue_id != venue_id or sale.source not in ("retail_pos", SOURCE):
        raise HTTPException(404, tr("Sotuv topilmadi"))
    if sale.return_of_id:
        raise HTTPException(400, tr("Bu vozvrat cheki: uni qaytarib bo'lmaydi"))
    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(400, tr("Qaytarish sababini yozing"))
    wanted = {i.itemId: i for i in payload.items}
    lines = {i.id: i for i in db.scalars(select(models.OrderItem).where(models.OrderItem.order_id == sale.id))}
    if len(wanted) != len(payload.items) or not wanted.keys() <= lines.keys():
        raise HTTPException(400, tr("Qaytariladigan mahsulotlar shu chekdagi qatorlardan bir martadan tanlansin"))
    products = {i: batches.lock_product(db, i) for i in sorted({lines[i].product_id for i in wanted})}
    before = returned_so_far(db, list(wanted))

    refund_total, rows = ZERO, []
    for item_id, want in wanted.items():
        line, product = lines[item_id], products[lines[item_id].product_id]
        sold, qty = batches.exact(line.quantity), batches.exact(want.quantity)
        gone, paid_back = before.get(item_id, (ZERO, ZERO))
        left = sold - gone
        if qty > left:
            raise HTTPException(409, tr("\"{0}\": ko'pi bilan {1} qaytarish mumkin", line.product_name, exact(left)))
        if product and not product.is_scale and qty != left:
            batches.require_whole(line.product_name, product.unit, qty)
        # Yig'ilib boradigan ulushdan hisoblanadi: hammasi qaytsa, pul ham to'langan summaga tiyinigacha teng chiqadi
        refund = tiyin(Decimal(line.total) * (gone + qty) / sold) - paid_back
        parts, cost = _take_back(db, line, qty)
        if want.restock:
            if product and product.venue_id == venue_id and product.stock is not None:
                _restock(db, product, parts, qty, user.id)
        else:  # yaroqsiz tovar omborga qaytmaydi: tan narxi zarar bo'lib qoladi
            parts, cost = [(b, ZERO, ZERO) for b, *_ in parts], ZERO
        refund_total += refund
        rows.append((models.OrderItem(
            product_id=line.product_id, product_name=line.product_name, quantity=float(-qty), unit_price=line.unit_price,
            discount_pct=line.discount_pct, total=-refund, cost_price=line.cost_price,
            cost_total=None if cost is None else -cost, return_of_id=line.id,
        ), parts, qty, refund))

    from_debt = _reduce_debt(db, sale, refund_total, user)
    money = refund_total - from_debt
    order = models.Order(
        venue_id=venue_id, customer_id=sale.customer_id, cashier_id=user.id, cashier_name=user.name or user.phone,
        total_amount=-refund_total, discount_amount=0, payment_type=payload.method if money else "debt",
        debt_amount=-from_debt or None, debt_customer_name=sale.debt_customer_name, debt_customer_phone=sale.debt_customer_phone,
        status="completed", source=SOURCE, notes=reason, return_of_id=sale.id,
        **({f"{payload.method}_amount": -money} if money else {}),
    )
    db.add(order)
    db.flush()
    for row, parts, qty, refund in rows:
        row.order_id = order.id
        db.add(row)
        db.flush()
        known, share_left = [p for p in parts if p[0]], refund
        for i, (batch_id, part, cost) in enumerate(known):
            # Partiya foydasi ham kamayadi; oxirgi qism yaxlitlash qoldig'ini oladi
            share = share_left if i == len(parts) - 1 else batches.exact(refund * part / qty)
            share_left -= share
            db.add(models.BatchSale(batch_id=batch_id, order_item_id=row.id, quantity=-part, revenue=-share,
                                    cost=None if cost is None else -cost))
    db.flush()
    return order
