"""Do'kon mahsulotlari partiyalari (FIFO).

Har bir kirim o'z tan narxi bilan alohida partiya bo'lib turadi, sotuvda avval eng eskisi
sarflanadi. `products.stock` = ochiq partiyalar qoldig'i yig'indisi, `products.cost_price` =
hozir sotilayotgan (eng eski ochiq) partiyaning tan narxi.

Bu yerdagi funksiyalar mahsulot qatori `lock_product` bilan qulflangan holda chaqiriladi.
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .i18n import tr, trv
from . import models

SCALE = Decimal("0.0000001")
ZERO = Decimal(0)
# Faqat butun sonda bo'ladigan birliklar. Saytdagi lib/stock.ts bilan bir xil bo'lsin.
COUNT_UNITS = {"dona", "quti", "blok", "pachka", "paket", "qop", "dasta", "o'ram", "komplekt"}


def require_whole(name: str, unit: str | None, *quantities) -> None:
    """Donalab sanaladigan tovar kasr bo'lmaydi (tarozida sotiladiganiga chaqirilmaydi)."""
    if (unit or "").strip().lower() in COUNT_UNITS and any(q is not None and exact(q) % 1 for q in quantities):
        raise HTTPException(400, tr("\"{0}\": {1} butun son bo'lishi kerak", name, trv(unit)))


def exact(value) -> Decimal:
    """Bazadagi NUMERIC(…,7) aniqligidagi son."""
    return Decimal(str(value)).quantize(SCALE, ROUND_HALF_UP)


def lock_product(db: Session, product_id: int) -> models.Product | None:
    """Bir nechta mahsulot qulflansa, doim id tartibida: aks holda ikki so'rov bir-birini kutib qoladi."""
    return db.get(models.Product, product_id, with_for_update=True, populate_existing=True)


def is_retail(db: Session, venue_id: int) -> bool:
    venue = db.get(models.Venue, venue_id)
    return bool(venue) and venue.vertical == "retail"


def open_batches(db: Session, product: models.Product) -> list[models.ProductBatch]:
    return list(db.scalars(
        select(models.ProductBatch)
        .where(models.ProductBatch.product_id == product.id, models.ProductBatch.remaining > 0)
        .order_by(models.ProductBatch.id)
    ))


def lot_label(batch: models.ProductBatch) -> str:
    """Partiya raqami; kiritilmagan bo'lsa sana va tartib raqamidan yasaladi."""
    return batch.lot_number or f"P-{batch.created_at:%d%m%y}-{batch.id}"


def _add(db: Session, product: models.Product, qty: Decimal, unit_cost: Decimal | None, source: str,
         supplier_order_id: int | None = None, **extra) -> models.ProductBatch:
    batch = models.ProductBatch(
        venue_id=product.venue_id, product_id=product.id, supplier_order_id=supplier_order_id,
        source=source, quantity=qty, remaining=qty, unit_cost=unit_cost, **extra,
    )
    db.add(batch)
    db.flush()
    return batch


def _take(db: Session, product: models.Product, qty: Decimal,
          parts: list | None = None) -> tuple[Decimal | None, Decimal]:
    """Eng eski partiyalardan oladi. (sarflangan tovar tan narxi, yetmay qolgan miqdor); narxi noma'lum bo'lsa None."""
    cost: Decimal | None = ZERO
    for batch in open_batches(db, product):
        if qty <= 0:
            break
        part = min(batch.remaining, qty)
        batch.remaining -= part
        qty -= part
        if parts is not None:
            parts.append((batch.id, part, None if batch.unit_cost is None else part * batch.unit_cost))
        cost = None if cost is None or batch.unit_cost is None else cost + part * batch.unit_cost
    db.flush()
    return cost, qty


def _reconcile(db: Session, product: models.Product) -> None:
    """Partiyalar qoldiqqa mos kelmasa (partiyalardan oldingi tovar) ularni tenglashtiradi."""
    diff = exact(product.stock or 0) - sum((b.remaining for b in open_batches(db, product)), ZERO)
    if diff > 0:
        _add(db, product, diff, exact(product.cost_price) if product.cost_price else None, "opening")
    elif diff < 0:
        _take(db, product, -diff)


def _sync_cost(db: Session, product: models.Product) -> None:
    """Tovar tugagan bo'lsa oxirgi tan narx saqlanib turadi."""
    batches = open_batches(db, product)
    if batches and batches[0].unit_cost is not None:
        product.cost_price = batches[0].unit_cost
    # Muddat ogohlantirishi ombordagi eng yaqin muddatni ko'rsatadi
    dates = [b.expiry_date for b in batches if b.expiry_date]
    if dates:
        product.expiry_date = min(dates)
    db.flush()


def receive(db: Session, product: models.Product, qty: Decimal, unit_cost: Decimal,
            supplier_order_id: int | None = None, source: str = "supplier", **extra) -> None:
    """Kelgan tovar yangi partiya bo'ladi; eski partiyalar narxi o'zgarmaydi."""
    _reconcile(db, product)
    if extra.get("expiry_date") and product.expiry_date:
        # Eski qoldiqning muddati yangi partiyaniki bilan almashib ketmasin
        for batch in open_batches(db, product):
            batch.expiry_date = batch.expiry_date or product.expiry_date
    _add(db, product, qty, unit_cost, source, supplier_order_id, **extra)
    product.stock = exact(product.stock or 0) + qty
    _sync_cost(db, product)


def sell(db: Session, product: models.Product, qty: Decimal, parts: list | None = None) -> Decimal | None:
    """Sotilgan miqdorning umumiy tan narxi. Tan narxi kiritilmagan bo'lsa None.

    `parts` berilsa, unga (partiya id, miqdor, tan narx) qismlari yoziladi."""
    current = exact(product.cost_price) if product.cost_price else None
    if product.stock is None:  # qoldig'i yuritilmaydigan mahsulot
        return None if current is None else qty * current
    _reconcile(db, product)
    last = db.scalar(
        select(models.ProductBatch.unit_cost)
        .where(models.ProductBatch.product_id == product.id, models.ProductBatch.unit_cost.is_not(None))
        .order_by(models.ProductBatch.id.desc()).limit(1)
    )
    cost, missing = _take(db, product, qty, parts)
    if missing > 0:  # qoldiqdan ko'p sotildi: ortiqchasi oxirgi narxda
        unit = last if last is not None else current
        cost = None if cost is None or unit is None else cost + missing * unit
    product.stock = max(ZERO, exact(product.stock) - qty)
    _sync_cost(db, product)
    return cost


def edit(db: Session, product: models.Product, changes: dict) -> None:
    """Mahsulot formasidan qoldiq/tan narx o'zgarishi (`changes`: stock, cost_price — faqat yuborilganlari).

    Qoldiq oshirilsa, farqi yangi partiya; kamaytirilsa, eng eskisidan ayiriladi. Faqat tan narx
    o'zgartirilsa, hozir sotilayotgan partiyaning narxi tuzatiladi.
    """
    _reconcile(db, product)
    old_cost = exact(product.cost_price or 0)
    new_cost = exact(changes["cost_price"] or 0) if "cost_price" in changes else old_cost
    unit_cost = new_cost or None
    added = False
    if "stock" in changes:
        new_stock = changes["stock"]
        diff = exact(new_stock or 0) - exact(product.stock or 0)
        if diff > 0:
            _add(db, product, diff, unit_cost, "manual")
            added = True
        elif diff < 0:
            _take(db, product, -diff)
        product.stock = None if new_stock is None else exact(new_stock)
    if new_cost != old_cost:
        batches = open_batches(db, product)
        for i, batch in enumerate(batches):
            if batch.unit_cost is None or (i == 0 and not added):
                batch.unit_cost = unit_cost
        if not batches or unit_cost is None:
            product.cost_price = new_cost
    _sync_cost(db, product)
