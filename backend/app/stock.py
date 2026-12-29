"""Restoran ombori: savdoda sarflash, bekor bo'lsa qaytarish va kirim narxi.

Ombor qatorlari doim id tartibida qulflanadi: ikki kassa birdan sotsa, biri ikkinchisining
hisobini o'chirib yubormaydi va ular bir-birini kutib qolmaydi.
"""
from __future__ import annotations

from collections.abc import Iterable
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from . import models
from .i18n import tr

INITIAL = "Boshlang'ich kirim"
SCALE = Decimal("0.0000001")


def lock_items(db: Session, ids: Iterable[int]) -> list[models.InventoryItem]:
    item = models.InventoryItem
    return list(db.scalars(select(item).where(item.id.in_(set(ids))).order_by(item.id)
                           .with_for_update().execution_options(populate_existing=True)))


def direct_product(db: Session, venue_id: int, name: str) -> models.Product | None:
    """Ombordan to'g'ridan-to'g'ri sotiladigan tovarning menyudagi yozuvi (nomi bilan bog'langan)."""
    return db.scalar(select(models.Product).where(models.Product.venue_id == venue_id, models.Product.name == name)
                     .order_by(models.Product.id).limit(1))


def _set_quantity(db: Session, item: models.InventoryItem, quantity: Decimal) -> None:
    item.quantity = quantity
    if item.item_type == "direct" and (product := direct_product(db, item.venue_id, item.name)):
        product.stock = quantity


def parts_of(db: Session, venue_id: int, product_id: int) -> list[tuple[int, Decimal]]:
    """1 birlik sotilganda ombordan nima ketadi: tovarning o'zi yoki retseptidagi masalliqlar."""
    item, recipe, product = models.InventoryItem, models.ProductRecipe, db.get(models.Product, product_id)
    if not product or product.venue_id != venue_id:
        return []
    direct = db.scalar(select(item.id).where(
        item.venue_id == venue_id, item.item_type == "direct", item.name == product.name).order_by(item.id).limit(1))
    if direct:
        return [(direct, Decimal(1))]
    return [(i, Decimal(q)) for i, q in db.execute(select(recipe.inventory_item_id, recipe.quantity).where(recipe.product_id == product_id))]


def usage_of(db: Session, venue_id: int, order_items: Iterable[models.OrderItem]) -> dict[int, Decimal]:
    """{ombor mahsuloti: sarfi} butun buyurtma bo'yicha."""
    usage: dict[int, Decimal] = {}
    for line in order_items:
        for item_id, each in parts_of(db, venue_id, line.product_id):
            usage[item_id] = usage.get(item_id, Decimal(0)) + each * Decimal(str(line.quantity))
    return usage


def unit_cost(db: Session, venue_id: int, product_id: int) -> Decimal:
    """1 birlikning hozirgi tannarxi: ombordagi narxlardan, omborda bo'lmasa mahsulotning o'ziga yozilgani."""
    parts = parts_of(db, venue_id, product_id)
    if parts:
        return sum((each * Decimal(db.get(models.InventoryItem, i).cost_price or 0) for i, each in parts), Decimal(0))
    product = db.get(models.Product, product_id)
    return Decimal(product.cost_price or 0) if product else Decimal(0)


def deduct_on_sale(db: Session, venue_id: int, order_id: int, order_items: Iterable[models.OrderItem]) -> None:
    """Savdo sarfini ombordan ayiradi. Yetmasa, bori olinadi: bekor bo'lganda aynan shuncha qaytadi.

    Har qatorga shu paytdagi tannarx muhrlanadi: keyin masalliq qimmatlasa, o'tgan kunlarning foydasi o'zgarmaydi."""
    order_items = list(order_items)
    for line in order_items:
        line.cost_total = unit_cost(db, venue_id, line.product_id) * Decimal(str(line.quantity)) or None
    usage = {i: q.quantize(SCALE) for i, q in usage_of(db, venue_id, order_items).items()}
    for item in lock_items(db, usage):
        need = usage[item.id]
        taken = min(need, max(Decimal(item.quantity), Decimal(0)))
        _set_quantity(db, item, Decimal(item.quantity) - taken)
        short = f", yetmadi: {need - taken:.3f}" if taken < need else ""
        db.add(models.InventoryTransaction(
            venue_id=venue_id, item_id=item.id, order_id=order_id, type="out", quantity=taken,
            note=f"Buyurtma #{order_id} uchun sarflandi. Qoldiq: {item.quantity:.3f} {item.unit}{short}",
        ))
    db.flush()


def return_to_stock(db: Session, order: models.Order) -> None:
    """Bekor qilingan savdo: ombordan qancha olingan bo'lsa, shuncha qaytadi."""
    tx = models.InventoryTransaction
    taken = dict(db.execute(select(tx.item_id, func.sum(tx.quantity)).where(
        tx.order_id == order.id, tx.item_id.is_not(None)).group_by(tx.item_id)).tuples().all())
    if not taken:  # sarfi buyurtmaga bog'lanmagan eski savdo
        taken = usage_of(db, order.venue_id, order.items)
    for item in lock_items(db, taken):
        if not taken[item.id]:
            continue
        _set_quantity(db, item, Decimal(item.quantity) + taken[item.id])
        db.add(tx(
            venue_id=order.venue_id, item_id=item.id, order_id=order.id, type="out", quantity=-taken[item.id],
            note=f"Buyurtma #{order.id} bekor qilindi, omborga qaytdi. Qoldiq: {item.quantity:.3f} {item.unit}",
        ))
    db.flush()


def _pack(item: models.InventoryItem) -> Decimal:
    size = Decimal(str(item.pack_size or 1))
    return size if size > 0 else Decimal(1)


def change_quantity(db: Session, item: models.InventoryItem, diff: Decimal, note: str | None, user_id: int | None,
                    ) -> models.InventoryTransaction:
    """Kirim (+) yoki chiqim (−), sotuv birligida. Kirim xarajati shu paytdagi tan narxda muhrlanadi."""
    income = diff > 0
    _set_quantity(db, item, Decimal(str(item.quantity or 0)) + diff)
    tx = models.InventoryTransaction(
        venue_id=item.venue_id, item_id=item.id, type="in" if income else "out",
        quantity=diff / _pack(item) if income else -diff,  # kirim qadoqda, chiqim sotuv birligida
        total_cost=diff * Decimal(str(item.cost_price)) if income else None, note=note, created_by=user_id,
    )
    db.add(tx)
    db.flush()
    return tx


def untouched_income(db: Session, item_id: int) -> models.InventoryTransaction | None:
    """Mahsulotda boshlang'ich kirimdan boshqa harakat bo'lmasa, o'sha kirim: tahrir hali xatoni tuzatish hisoblanadi."""
    tx = models.InventoryTransaction
    rows = db.scalars(select(tx).where(tx.item_id == item_id).order_by(tx.id).limit(2)).all()
    return rows[0] if len(rows) == 1 and rows[0].type == "in" and (rows[0].note or "").startswith(INITIAL) else None


def correct_income(db: Session, item: models.InventoryItem, tx: models.InventoryTransaction, quantity: Decimal) -> None:
    _set_quantity(db, item, quantity)
    tx.quantity = quantity / _pack(item)
    tx.total_cost = quantity * Decimal(str(item.cost_price))


def set_target(db: Session, item: models.InventoryItem, quantity: float | None, user_id: int | None) -> None:
    """Tahrirdan keyin: qoldiq `quantity` ga keltiriladi (None = o'zgarmagan). Hali ishlatilmagan mahsulotda boshlang'ich xarajat tuzatiladi."""
    old = Decimal(str(item.quantity))
    target = old if quantity is None else Decimal(str(quantity)).quantize(SCALE)
    if first := untouched_income(db, item.id):
        correct_income(db, item, first, target)
    elif target != old:
        change_quantity(db, item, target - old, f"Tahrirlash: miqdor {old:g} → {target:g} {item.unit}", user_id)


def direct_item(db: Session, venue_id: int, name: str) -> models.InventoryItem | None:
    """Tayyor mahsulotning ombordagi yozuvi, qulflangan holda."""
    item = models.InventoryItem
    return db.scalar(select(item).where(item.venue_id == venue_id, item.item_type == "direct", item.name == name)
                     .order_by(item.id).limit(1).with_for_update().execution_options(populate_existing=True))


def check_name(db: Session, venue_id: int, name: str, product_id: int | None) -> None:
    """Ombori yuritiladigan tovar menyu bilan nomi orqali bog'langan: bir xil nomlisi bo'lsa, sotuv boshqasidan ayiriladi."""
    p = models.Product
    if db.scalar(select(p.id).where(p.venue_id == venue_id, p.name == name, p.id != (product_id or 0)).limit(1)):
        raise HTTPException(409, tr("\"{0}\" nomli mahsulot bor. Boshqacha nom yozing", name))


def check_barcode(db: Session, venue_id: int, barcode: str | None, product: models.Product | None = None, item: models.InventoryItem | None = None) -> None:
    """Kafeda bitta kod ikki mahsulotga (tayyoriga ham, masalliqqa ham) yozilmaydi."""
    if not barcode:
        return
    p, i = models.Product, models.InventoryItem
    if item is not None and item.item_type == "direct" and product is None:
        product = direct_product(db, venue_id, item.name)
    taken = db.scalar(select(p.name).where(p.venue_id == venue_id, p.barcode == barcode, p.id != (product.id if product else 0)).limit(1))
    if not taken:
        rows = db.execute(select(i.id, i.name, i.item_type).where(i.venue_id == venue_id, i.barcode == barcode)).all()
        taken = next((r.name for r in rows if r.id != (item.id if item else 0) and not (product and r.item_type == "direct" and r.name == product.name)), None)
    if taken:
        raise HTTPException(409, tr("Bu kod \"{0}\" mahsulotiga yozilgan", taken))


# Menyudagi tovar bilan ombordagi yozuvida bir xil turadigan maydonlar: {mahsulot: ombor}
SHARED = {"category": "category", "unit": "unit", "pack_unit": "pack_unit", "pack_size": "pack_size", "price": "sell_price", "cost_price": "cost_price",
          "barcode": "barcode", "expiry_date": "expiry_date", "is_scale": "is_scale", "manufacturer": "manufacturer", "country": "country",
          "production_date": "production_date", "lot_number": "lot_number"}


def save_direct(db: Session, product: models.Product, fields: Iterable[str], quantity: float | None, minimum: float | None, user_id: int) -> None:
    """Kafe tayyor mahsulotining ombor yozuvi. `quantity` berilsa va yozuvi bo'lmasa ochiladi, bo'lsa `fields` va qoldig'i yangilanadi."""
    item = direct_item(db, product.venue_id, product.name)
    if not item and quantity is None:
        return
    new = item is None
    if item is None:
        item = models.InventoryItem(venue_id=product.venue_id, name=product.name, item_type="direct", quantity=0, min_quantity=0)
    for name in SHARED if new else SHARED.keys() & set(fields):
        setattr(item, SHARED[name], getattr(product, name))
    if minimum is not None:
        item.min_quantity = minimum
    db.add(item)
    db.flush()
    db.refresh(item)
    if not new:
        set_target(db, item, quantity, user_id)
    elif quantity:
        change_quantity(db, item, Decimal(str(quantity)).quantize(SCALE), f"{INITIAL}: {item.name}", user_id)
    product.stock = item.quantity
    db.flush()


def delete_item(db: Session, item: models.InventoryItem) -> None:
    tx = models.InventoryTransaction
    if first := untouched_income(db, item.id):  # adashib qo'shilgan mahsulot: xarajati ham yo'qoladi
        db.delete(first)
        db.flush()
    # Ishlatilgan mahsulotning kirim-chiqimi va xarajati tarixda nomi bilan qoladi
    db.execute(update(tx).where(tx.item_id == item.id).values(item_id=None, item_name=item.name))
    db.execute(delete(models.ProductRecipe).where(models.ProductRecipe.inventory_item_id == item.id))
    db.delete(item)
    db.flush()
