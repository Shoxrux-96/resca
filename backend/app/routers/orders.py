"""Router: Orders"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional

from fastapi import Depends, HTTPException, status, Response, Query
from sqlalchemy import func, select, or_, text
from sqlalchemy.orm import Session, joinedload

from ..i18n import tr, trn
from .. import auth, batches, models, schemas, stock
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import (
    SOLD, customer_names, exact,
    local_day_range, money_text,
    require_venue_access, order_item_to_open_item,
    send_push_notification, send_telegram_notification,
    ws_broadcast, ws_notify_role,
)
from .settings import get_or_create_settings, require_setting_enabled

router = APIRouter(tags=["Orders"])

ACTIVE = ("open", "preparing", "ready")


def lock_order(db: Session, venue_id: int, order_id: int) -> models.Order | None:
    """Buyurtmani o'zgartirishdan oldin qulflaydi: ikki marta bosilgan to'lov yoki birdan qo'shilgan taom hisobni buzmasin."""
    return db.scalar(select(models.Order).where(models.Order.id == order_id, models.Order.venue_id == venue_id)
                     .with_for_update().execution_options(populate_existing=True))


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), ROUND_HALF_UP)


def order_total(items) -> Decimal:
    return sum((money(i.total) for i in items), Decimal(0))


def set_total(order: models.Order, lines) -> None:
    """Buyurtma summasi: taomlar va stolga yozilgan bo'lsa xizmat haqi."""
    dishes = order_total(lines)
    order.service_amount = money(dishes * Decimal(str(order.service_pct or 0)) / 100)
    order.total_amount = dishes + order.service_amount


def service_pct(db: Session, venue_id: int, table_id: int | None) -> Decimal:
    return Decimal(get_or_create_settings(db, venue_id).service_percent) if table_id else Decimal(0)


def active_order(db: Session, order: models.Order, items: list[models.OrderItem] | None = None) -> schemas.ActiveOrder:
    waiter = db.get(models.User, order.waiter_id) if order.waiter_id else None
    return schemas.ActiveOrder(
        id=order.id, venueId=order.venue_id, tableId=order.table_id, tableNumber=order.table_number, roomId=order.room_id, roomName=order.room_name,
        waiterId=order.waiter_id, waiterName=(waiter.name or waiter.phone) if waiter else None, totalAmount=float(order.total_amount),
        servicePct=float(order.service_pct), serviceAmount=float(order.service_amount), source=order.source, status=order.status,
        waiterClosed=bool(order.waiter_closed), notes=trn(order.notes), createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in (order.items if items is None else items)])


def check_customer(db: Session, venue_id: int, customer_id: int | None, payment_type: str) -> None:
    if payment_type == "debt" and not customer_id:
        raise HTTPException(status_code=422, detail=tr("Qarzga sotish uchun mijozni tanlang"))
    if customer_id:
        customer = db.get(models.Customer, customer_id)
        if not customer or customer.venue_id != venue_id:
            raise HTTPException(status_code=404, detail=tr("Mijoz topilmadi"))


def split_payment(payment_type: str, split: schemas.PaymentSplit | None, total: Decimal) -> dict[str, Decimal]:
    """To'lov qismlari. Yig'indisi buyurtma summasiga teng bo'lishi shart."""
    if split is None:
        parts = {payment_type: total}
    else:
        parts = {k: money(v) for k, v in split.model_dump().items() if v}
        if sum(parts.values(), Decimal(0)) != total:
            raise HTTPException(status_code=422, detail=tr("To'lovlar yig'indisi {0} so'm, buyurtma esa {1} so'm", sum(parts.values(), Decimal(0)), total))
        if (payment_type == "debt") != ("debt" in parts):
            raise HTTPException(status_code=422, detail=tr("To'lov turi va qarz summasi bir-biriga mos emas"))
    if payment_type == "debt" and parts["debt"] <= 0:
        raise HTTPException(status_code=422, detail=tr("Qarz summasi 0 dan katta bo'lishi kerak"))
    return parts


def split_json(parts: dict[str, Decimal]) -> str | None:
    """Pul bir turda to'langan bo'lsa, bo'linma yozilmaydi: to'lov turining o'zi yetadi."""
    if len(parts) < 2:
        return None
    return json.dumps({k: float(v) for k, v in parts.items()})


def place_text(order: models.Order) -> str:
    if not order.table_number:
        return order.room_name or tr("Buyurtma № {0}", order.id)
    table = tr("Stol {0}", order.table_number)
    return tr("{0} · {1}", order.room_name, table) if order.room_name else table


def to_kitchen(db: Session, order: models.Order) -> tuple[int, str] | None:
    """Yuborilmagan taomlarni bitta tur qilib oshxonaga beradi va oshpazlarga xabar qiladi."""
    drafts = [i for i in order.items if i.item_status == "draft" and i.batch_number is None]
    if not drafts:
        return None
    batch = max((i.batch_number for i in order.items if i.batch_number is not None), default=0) + 1
    for item in drafts:
        item.batch_number, item.item_status, item.sent_at = batch, "sent", datetime.now(timezone.utc)
    names = ", ".join(f"{i.product_name} x{i.quantity:g}" for i in drafts)
    send_push_notification(db, order.venue_id, title=tr("Yangi buyurtma: {0}", place_text(order)), body=names, url="/oshpaz/orders", roles=("oshpaz",))
    return batch, names


async def tell_kitchen(order: models.Order, sent: tuple[int, str]) -> None:
    await ws_broadcast(order.venue_id, "kitchen", "new_batch", {
        "orderId": order.id, "batchNumber": sent[0], "tableNumber": order.table_number, "items": sent[1]})
    await ws_broadcast(order.venue_id, "orders", "batch_sent", {"orderId": order.id, "batchNumber": sent[0]})


def taken_by(order: models.Order, user: schemas.User) -> None:
    """Pulni kim olgani: kassir va kuryerning kunlik hisobi shundan chiqadi."""
    order.cashier_id, order.cashier_name = user.id, user.name or user.phone


def add_debt(db: Session, order: models.Order, customer_id: int, amount: Decimal) -> None:
    db.add(models.Debt(venue_id=order.venue_id, customer_id=customer_id, order_id=order.id,
                       amount=amount, paid_amount=0, status="unpaid", paid_at=None))


@router.get(
    "/api/venues/{venueId}/open-orders",
    response_model=list[schemas.ActiveOrder],
    tags=["orders"],
    summary="Ochiq buyurtmalar ro'yxati",
    description="Korxonadagi hozirda ochiq (yopilmagan) buyurtmalarni qaytaradi. Stol, afitsiant, holat bo'yicha filtrlash mumkin. Har bir buyurtma o'z elementlari (items) bilan qaytariladi.",
)
async def list_open_orders(
    venueId: int,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.ActiveOrder]:
    require_venue_access(current_user, venueId)
    q = select(models.Order).options(joinedload(models.Order.items)).where(
        models.Order.venue_id == venueId,
        models.Order.source != "online",
    )

    # Afitsiant faqat o'zi yaratgan buyurtmalarni ko'radi
    if current_user.role == "waiter":
        q = q.where(models.Order.waiter_id == current_user.id)

    # Oshpaz faqat o'ziga biriktirilgan yoki biriktirilmagan buyurtmalarni ko'radi
    if current_user.role == "oshpaz":
        q = q.where(
            or_(
                models.Order.chef_id == current_user.id,
                models.Order.chef_id.is_(None),
            )
        )

    if status_filter and status_filter != "all":
        q = q.where(models.Order.status == status_filter)
    else:
        q = q.where(models.Order.status.in_(["open", "preparing", "ready"]))
    q = q.order_by(models.Order.id.desc())
    orders = db.scalars(q).unique().all()
    result: list[schemas.ActiveOrder] = []
    for o in orders:
        # Oshpaz faqat oshxonaga yuborilgan item'larni ko'radi (draft emas)
        items = o.items
        if current_user.role == "oshpaz":
            items = [i for i in items if i.item_status != "draft"]
        # Agar oshpaz uchun hech qanday item qolmasa, buyurtmani ko'rsatmaymiz
        if current_user.role == "oshpaz" and not items:
            continue
        result.append(active_order(db, o, items))
    return result


@router.post(
    "/api/venues/{venueId}/open-orders",
    response_model=schemas.ActiveOrder,
    status_code=status.HTTP_201_CREATED,
    tags=["orders"],
    summary="Yangi buyurtma ochish",
    description="Yangi buyurtma yaratish. Stol raqami, afitsiant, mahsulotlar ro'yxati kiritiladi. Mahsulot narxi avtomatik hisoblanadi.",
)
async def create_open_order(
    venueId: int,
    payload: schemas.CreateOpenOrderInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    require_venue_access(current_user, venueId)
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")
    if payload.tableId:
        check_table_not_booked(db, venueId, payload.tableId)
        if current_user.role == "waiter":
            check_table_waiter_exclusivity(db, venueId, payload.tableId, current_user.id)
    _, model_items = recalc_open_order_total(db, venueId, payload.items)
    order = models.Order(
        venue_id=venueId,
        customer_id=None,
        waiter_id=current_user.id if current_user.role == "waiter" else None,
        waiter_closed=(current_user.role != "waiter"),  # waiter creates → closed=false; kassir/admin → closed=true
        room_id=payload.roomId,
        table_id=payload.tableId,
        table_number=payload.tableNumber,
        room_name=payload.roomName,
        total_amount=0,
        service_pct=service_pct(db, venueId, payload.tableId),
        payment_type="cash",
        payment_split=None,
        status="open",
        notes=payload.notes,
    )
    set_total(order, model_items)
    db.add(order)
    db.flush()
    order.items.extend(model_items)
    db.flush()
    sent = to_kitchen(db, order) if payload.sendToKitchen else None
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    result = active_order(db, order)
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "orders", "new_order", result.model_dump(mode="json"))
    await ws_broadcast(venueId, "tables", "table_occupied", {"tableId": order.table_id, "orderId": order.id})
    if sent:
        await tell_kitchen(order, sent)
    return result


@router.get("/api/venues/{venueId}/orders/{orderId}", response_model=schemas.OrderDetail, tags=["orders"],
    summary="Buyurtma tafsilotlari",
    description="Bitta buyurtmaning to'liq ma'lumotlarini qaytaradi: elementlar, holat, stol, afitsiant, jami summa, to'lov holati.",
)
async def get_order_detail(
    venueId: int,
    orderId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.OrderDetail:
    require_venue_access(current_user, venueId)
    o = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId))
    if not o:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    customer_name = None
    if o.customer_id:
        c = db.get(models.Customer, o.customer_id)
        customer_name = c.name if c else None
    return schemas.OrderDetail(
        id=o.id,
        venueId=o.venue_id,
        customerId=o.customer_id,
        customerName=customer_name,
        cashierId=o.cashier_id,
        cashierName=o.cashier_name,
        totalAmount=float(o.total_amount),
        serviceAmount=float(o.service_amount),
        paymentType=o.payment_type,
        paymentSplit=schemas.PaymentSplit(**json.loads(o.payment_split)) if o.payment_split else None,
        status=o.status,
        source=o.source,
        notes=trn(o.notes),
        createdAt=o.created_at,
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
    )


@router.patch(
    "/api/venues/{venueId}/open-orders/{orderId}",
    response_model=schemas.ActiveOrder,
    tags=["orders"],
    summary="Ochiq buyurtmani yangilash",
    description="Buyurtmadagi elementlarni qo'shish, o'chirish yoki miqdorini o'zgartirish.",
)
async def update_open_order(
    venueId: int,
    orderId: int,
    payload: schemas.UpdateOpenOrderInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    require_venue_access(current_user, venueId)
    order = lock_order(db, venueId, orderId)
    if not order or order.status != "open":
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))
    if any(i.batch_number is not None for i in order.items):  # ro'yxat almashtirilsa, oshxonadagi taomlar yo'qoladi
        raise HTTPException(status_code=409, detail=tr("Oshxonaga yuborilgan buyurtmaga faqat yangi taom qo'shish mumkin"))
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))
    if current_user.role == "waiter" and order.waiter_closed:
        raise HTTPException(status_code=403, detail=tr("Buyurtma allaqachon yopilgan, kassirga topshirilgan"))
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")

    _, model_items = recalc_open_order_total(db, venueId, payload.items)
    set_total(order, model_items)
    order.notes = payload.notes
    # Afitsiant buyurtmani yopmoqchi bo'lsa
    if payload.waiterClosed and current_user.role == "waiter" and order.waiter_id == current_user.id:
        order.waiter_closed = True
    # replace items
    for old in list(order.items):
        db.delete(old)
    db.flush()
    for mi in model_items:
        mi.order_id = order.id
        db.add(mi)
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    return active_order(db, order)


@router.post(
    "/api/venues/{venueId}/open-orders/{orderId}/items",
    response_model=schemas.ActiveOrder,
    status_code=status.HTTP_200_OK,
    tags=["orders"],
    summary="Buyurtmaga element qo'shish",
    description="Mavjud ochiq buyurtmaga yangi mahsulotlar qo'shish.",
)
async def add_items_to_open_order(
    venueId: int,
    orderId: int,
    payload: schemas.UpdateOpenOrderInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Afitsiant mavjud buyurtmaga yangi mahsulotlar qo'shishi (avvalgilariga qo'shiladi, almashtirilmaydi)."""
    require_venue_access(current_user, venueId)
    order = lock_order(db, venueId, orderId)
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))
    if order.waiter_closed:
        raise HTTPException(status_code=403, detail=tr("Buyurtma allaqachon yopilgan, kassirga topshirilgan"))
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")

    # Yangi mahsulotlarni qo'shish (avvalgilarini o'chirmay)
    order.items.extend(recalc_open_order_total(db, venueId, payload.items)[1])
    set_total(order, order.items)
    if payload.notes:
        order.notes = (order.notes or "") + ("; " + payload.notes if order.notes else payload.notes)
    db.flush()
    sent = to_kitchen(db, order) if payload.sendToKitchen else None
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    result = active_order(db, order)
    if sent:
        db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
        await tell_kitchen(order, sent)
    return result


@router.post(
    "/api/venues/{venueId}/open-orders/{orderId}/send-batch",
    response_model=schemas.ActiveOrder,
    status_code=status.HTTP_200_OK,
    tags=["orders"],
    summary="Oshxonaga yuborish",
    description="Buyurtmadagi yangi elementlarni oshxonaga (oshpazga) yuborish. Batch raqami avtomatik beriladi.",
)
async def send_batch_to_kitchen(
    venueId: int,
    orderId: int,
    payload: schemas.SendBatchInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Afitsiant draft items'larni oshxonaga yuboradi (batch yaratadi)."""
    require_venue_access(current_user, venueId)
    order = lock_order(db, venueId, orderId)
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))
    if order.waiter_closed:
        raise HTTPException(status_code=403, detail=tr("Buyurtma allaqachon yopilgan"))

    sent = to_kitchen(db, order)
    if not sent:
        raise HTTPException(status_code=400, detail=tr("Oshxonaga yuboriladigan mahsulotlar yo'q"))

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await tell_kitchen(order, sent)
    return active_order(db, order)


@router.patch(
    "/api/venues/{venueId}/open-orders/{orderId}/batch/{batchNumber}/status",
    response_model=schemas.ActiveOrder,
    tags=["orders"],
    summary="Batch holatini yangilash",
    description="Oshxonadagi batch holatini yangilash: preparing → ready. Oshpaz roli uchun.",
)
async def update_batch_status(
    venueId: int,
    orderId: int,
    batchNumber: int,
    payload: schemas.UpdateBatchStatusInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Oshpaz batch statusini o'zgartiradi (sent→preparing→ready)."""
    require_venue_access(current_user, venueId)
    if current_user.role not in ("oshpaz", "admin", "owner"):
        raise HTTPException(status_code=403, detail=tr("Faqat oshpaz va admin batch holatini o'zgartira oladi"))

    order = lock_order(db, venueId, orderId)
    if not order or order.status not in ACTIVE:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))

    batch_items = [i for i in order.items if i.batch_number == batchNumber]
    if not batch_items:
        raise HTTPException(status_code=404, detail=tr("Buyurtmaning bu qismi topilmadi"))

    new_status = payload.status
    allowed = {"sent": ["preparing"], "preparing": ["ready"]}
    current_batch_status = batch_items[0].item_status
    if current_batch_status not in allowed or new_status not in allowed[current_batch_status]:
        raise HTTPException(status_code=400, detail=tr("Holatni '{0}' dan '{1}' ga o'zgartirish mumkin emas", current_batch_status, new_status))

    for item in batch_items:
        item.item_status = new_status

    if order.chef_id is None and current_user.role == "oshpaz":
        order.chef_id = current_user.id
    if new_status == "ready" and order.waiter_id:
        send_push_notification(db, venueId, title=tr("Tayyor: {0}", place_text(order)), url="/waiter/orders", user_id=order.waiter_id,
                               body=", ".join(f"{i.product_name} x{i.quantity:g}" for i in batch_items))

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    batch_status_result = active_order(db, order)
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "kitchen", "batch_status_changed", {
        "orderId": orderId, "batchNumber": batchNumber, "status": new_status,
    })
    if new_status == "ready":
        await ws_broadcast(venueId, "orders", "batch_ready", {
            "orderId": orderId, "batchNumber": batchNumber, "tableNumber": order.table_number,
        })
    return batch_status_result


@router.patch(
    "/api/venues/{venueId}/open-orders/{orderId}/batch/{batchNumber}/serve",
    response_model=schemas.ActiveOrder,
    tags=["orders"],
    summary="Batchni uzatish",
    description="Tayyor bo'lgan batchni mijozga uzatildi deb belgilash. Afitsiant roli uchun.",
)
async def serve_batch(
    venueId: int,
    orderId: int,
    batchNumber: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Afitsiant batch'dagi mahsulotlarni yetkazib berganini belgilaydi."""
    require_venue_access(current_user, venueId)
    if current_user.role != "waiter":
        raise HTTPException(status_code=403, detail=tr("Faqat afitsiant xizmat qilganini belgilay oladi"))

    order = lock_order(db, venueId, orderId)
    if not order:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    if order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))

    batch_items = [i for i in order.items if i.batch_number == batchNumber]
    if not batch_items:
        raise HTTPException(status_code=404, detail=tr("Buyurtmaning bu qismi topilmadi"))
    if batch_items[0].item_status != "ready":
        raise HTTPException(status_code=400, detail=tr("Buyurtmaning bu qismi hali tayyor emas"))

    for item in batch_items:
        item.item_status = "served"

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    return active_order(db, order)


@router.delete(
    "/api/venues/{venueId}/open-orders/{orderId}/items/{itemId}",
    response_model=schemas.ActiveOrder,
    tags=["orders"],
    summary="Elementni bekor qilish (storno)",
    description="Buyurtmadagi bitta elementni bekor qilish. Agar ombor hisobi yuritilsa, ingredientlar qaytariladi.",
)
async def storno_order_item(
    venueId: int,
    orderId: int,
    itemId: int,
    payload: schemas.StornoItemInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Kassir buyurtma item'ini storno qiladi (miqdorni kamaytiradi yoki butunlay o'chiradi)."""
    require_venue_access(current_user, venueId)
    if current_user.role not in ("kassir", "admin", "owner"):
        raise HTTPException(status_code=403, detail=tr("Faqat kassir va admin storno qila oladi"))

    if current_user.role == "kassir":
        require_setting_enabled(db, venueId, "kassirCancelReceipt")

    order = lock_order(db, venueId, orderId)
    if not order:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    if order.status not in ACTIVE or order.source == "online":
        raise HTTPException(status_code=409, detail=tr("Faqat to'lanmagan zal buyurtmasidan olib tashlash mumkin"))

    item = db.get(models.OrderItem, itemId)
    if not item or item.order_id != order.id:
        raise HTTPException(status_code=404, detail=tr("Mahsulot topilmadi"))

    storno_qty = payload.quantity
    if storno_qty <= 0 or storno_qty > item.quantity:
        raise HTTPException(status_code=422, detail=tr("Storno miqdori 1 dan {0} gacha bo'lishi kerak", f"{item.quantity:g}"))

    # Ombor bu yerda o'zgarmaydi: masalliqlar faqat to'lovda ayiriladi
    if storno_qty == item.quantity:
        order.items.remove(item)
        db.delete(item)
    else:
        left = Decimal(str(item.quantity)) - Decimal(str(storno_qty))
        if left % 1:  # tortilgan taom bo'linmaydi
            raise HTTPException(status_code=422, detail=tr("Tarozida tortilgan taom hisobdan butunligicha olib tashlanadi"))
        item.quantity = left
        item.total = money(Decimal(str(item.unit_price)) * left * (100 - Decimal(str(item.discount_pct))) / 100)
    set_total(order, order.items)

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    return active_order(db, order)


@router.patch("/api/venues/{venueId}/orders/{orderId}/kitchen-status", tags=["orders"],
    summary="Buyurtma oshxona holati",
    description="Butun buyurtmaning oshxona holatini yangilash.",
)
async def update_order_kitchen_status(
    venueId: int,
    orderId: int,
    payload: schemas.KitchenStatusUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    require_venue_access(current_user, venueId)
    if current_user.role not in ("oshpaz", "admin", "owner"):
        raise HTTPException(status_code=403, detail=tr("Faqat oshpaz va admin buyurtma holatini o'zgartira oladi"))
    
    order = lock_order(db, venueId, orderId)
    if not order:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    if order.source not in ("pos",):
        raise HTTPException(status_code=400, detail=tr("Faqat oflayn buyurtmalar uchun"))
    
    new_status = payload.status
    allowed_transitions = {
        "open": ["preparing"],
        "preparing": ["ready"],
        "ready": [],
    }
    if order.status not in allowed_transitions or new_status not in allowed_transitions[order.status]:
        raise HTTPException(status_code=400, detail=tr("Holatni '{0}' dan '{1}' ga o'zgartirish mumkin emas", order.status, new_status))
    
    order.status = new_status
    # Oshpaz birinchi marta buyurtmani olganida chef_id ni belgilaymiz
    if order.chef_id is None and current_user.role in ("oshpaz",):
        order.chef_id = current_user.id
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    
    return active_order(db, order)


@router.delete(
    "/api/venues/{venueId}/open-orders/{orderId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["orders"],
    summary="Buyurtmani bekor qilish",
    description="To'lanmagan buyurtmani bekor qilish. Oshxona boshlagan bo'lsa, faqat kassir yoki admin; to'langani uchun 409.",
)
async def cancel_open_order(
    venueId: int,
    orderId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    if current_user.role == "kassir":
        require_setting_enabled(db, venueId, "kassirCancelReceipt")
    if current_user.role == "waiter":
        require_setting_enabled(db, venueId, "waiterCancelOrder")
    order = lock_order(db, venueId, orderId)
    if not order:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))
    if order.status == "cancelled":
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    if order.status not in ACTIVE:
        raise HTTPException(status_code=409, detail=tr("To'langan buyurtmani bekor qilib bo'lmaydi"))
    if order.source == "online":
        raise HTTPException(status_code=409, detail=tr("Onlayn buyurtma \"Onlayn buyurtmalar\" sahifasida bekor qilinadi"))
    if current_user.role == "waiter" and (order.status != "open" or any(i.item_status not in ("draft", "sent") for i in order.items)):
        raise HTTPException(status_code=403, detail=tr("Oshxona boshlagan buyurtmani faqat kassir yoki admin bekor qiladi"))
    order.status = "cancelled"  # ombor hali ayirilmagan: u to'lovda ayiriladi
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/api/venues/{venueId}/open-orders/{orderId}/waiter-close",
    response_model=schemas.ActiveOrder,
    tags=["orders"],
    summary="Afitsiant tomonidan yopish",
    description="Afitsiant buyurtmani yopishga yuboradi. Kassir tasdiqlashi kerak.",
)
async def waiter_close_order(
    venueId: int,
    orderId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.ActiveOrder:
    """Afitsiant stoldagi barcha ochiq buyurtmalarini yopadi (davomiy turlar)."""
    require_venue_access(current_user, venueId)
    if current_user.role != "waiter":
        raise HTTPException(status_code=403, detail=tr("Faqat afitsiantlar yopishi mumkin"))
    order = db.get(models.Order, orderId)
    if not order or order.venue_id != venueId or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    if order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))

    # Shu stoldagi afitsiantning barcha ochiq buyurtmalarini yopish
    all_orders = db.scalars(
        select(models.Order)
        .where(
            models.Order.venue_id == venueId,
            # Stolsiz buyurtma yolg'iz yopiladi: aks holda hodimning hamma stolsiz buyurtmasi birga ketadi
            models.Order.table_id == order.table_id if order.table_id else models.Order.id == order.id,
            models.Order.waiter_id == current_user.id,
            models.Order.waiter_closed == False,
            models.Order.status.in_(["open", "preparing", "ready"]),
        )
        .order_by(models.Order.id)
        .with_for_update(of=models.Order).execution_options(populate_existing=True)
    ).all()

    if not all_orders:
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))

    for o in all_orders:
        o.waiter_closed = True
    send_push_notification(db, venueId, title=tr("Hisob: {0}", place_text(order)), url="/kassir/dashboard", roles=("kassir",),
                           body=tr("{0} so'm, {1}", money_text(sum((money(o.total_amount) for o in all_orders), Decimal(0))), current_user.name or current_user.phone))
    db.flush()

    # Birlashtirilgan ma'lumotlarni qaytarish
    primary = all_orders[0]
    all_items = []
    for o in all_orders:
        for i in o.items:
            all_items.append(i)
    total = sum(float(o.total_amount) for o in all_orders)
    waiter_name = (current_user.name or current_user.phone) if current_user else None
    return schemas.ActiveOrder(
        id=primary.id,
        venueId=primary.venue_id,
        tableId=primary.table_id,
        tableNumber=primary.table_number,
        roomId=primary.room_id,
        roomName=primary.room_name,
        waiterId=primary.waiter_id,
        waiterName=waiter_name,
        totalAmount=total,
        source=primary.source,
        status=primary.status,
        waiterClosed=True,
        notes=tr("{0} ta tur", len(all_orders)),
        createdAt=primary.created_at,
        items=[order_item_to_open_item(i) for i in all_items],
    )


@router.post("/api/venues/{venueId}/open-orders/{orderId}/move", response_model=schemas.ActiveOrder, tags=["orders"], summary="Boshqa stolga ko'chirish",
             description="Buyurtma turgan hisobni (shu stolda birga to'lanadigan hamma buyurtmalarni) boshqa stolga o'tkazadi. "
                         "U yerda ochiq hisob bo'lsa 409; `merge: true` bilan yuborilsa hisoblar birlashadi.")
async def move_order(venueId: int, orderId: int, payload: schemas.MoveOrderInput, db: Session = Depends(get_db),
                     current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.ActiveOrder:
    require_venue_access(current_user, venueId)
    if current_user.role not in ("waiter", "kassir", "admin", "owner"):
        raise HTTPException(status_code=403, detail=tr("Stolni faqat afitsiant, kassir yoki admin almashtira oladi"))
    o = models.Order
    order = lock_order(db, venueId, orderId)
    if not order or order.status not in ACTIVE or order.source == "online":
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))
    if current_user.role == "waiter" and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))
    if current_user.role == "waiter" and order.waiter_closed:
        raise HTTPException(status_code=403, detail=tr("Hisob kassaga topshirilgan, uni kassir ko'chiradi"))
    if not order.table_id:
        raise HTTPException(status_code=409, detail=tr("Bu buyurtma stolga yozilmagan"))
    table = db.get(models.Table, payload.tableId)
    if not table or table.venue_id != venueId or not table.is_active:
        raise HTTPException(status_code=404, detail=tr("Stol topilmadi"))
    if table.id == order.table_id:
        raise HTTPException(status_code=409, detail=tr("Buyurtma shu stolning o'zida turibdi"))
    check_table_not_booked(db, venueId, table.id)
    if order.waiter_id and not order.waiter_closed:
        check_table_waiter_exclusivity(db, venueId, table.id, order.waiter_id)
    if not payload.merge and db.scalar(select(o.id).where(o.venue_id == venueId, o.table_id == table.id, o.status.in_(ACTIVE)).limit(1)):
        raise HTTPException(status_code=409, detail=tr("Stol {0} da ochiq hisob bor", table.number))

    room = db.get(models.Room, table.room_id) if table.room_id else None
    was, old_table = place_text(order), order.table_id
    bill = db.scalars(select(o).where(o.venue_id == venueId, o.table_id == old_table, o.waiter_closed == order.waiter_closed, o.status.in_(ACTIVE), o.source != "online")
                      .order_by(o.id).with_for_update().execution_options(populate_existing=True)).all()
    for x in bill:
        x.table_id, x.table_number, x.room_id, x.room_name = table.id, table.number, table.room_id, room.name if room else None
    for waiter in {x.waiter_id for x in bill} - {None, current_user.id}:
        send_push_notification(db, venueId, title=tr("Stol almashdi"), body=tr("{0} → {1}", was, place_text(order)), url="/waiter/orders", user_id=waiter)
    db.flush()
    result = active_order(db, order)
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "orders", "order_moved", {"orderId": orderId, "tableId": table.id, "tableNumber": table.number})
    await ws_broadcast(venueId, "tables", "table_freed", {"tableId": old_table, "orderId": orderId})
    await ws_broadcast(venueId, "tables", "table_occupied", {"tableId": table.id, "orderId": orderId})
    return result


def take_parts(db: Session, venue_id: int, order_id: int, parts: list[schemas.BillPart]) -> list[models.Order]:
    """Hisobdan tanlangan taomlarni to'lash uchun ajratadi. To'liq olingan buyurtma o'zi to'lanadi, qisman olingani uchun yangisi ochiladi."""
    o, i = models.Order, models.OrderItem
    wanted: dict[int, float] = {}
    for part in parts:
        wanted[part.itemId] = wanted.get(part.itemId, 0) + part.quantity
    changed = HTTPException(status_code=409, detail=tr("Hisob o'zgargan. Uni qayta ochib, taomlarni boshqatdan tanlang"))
    main = db.scalar(select(o).where(o.id == order_id, o.venue_id == venue_id))
    ids = db.scalars(select(i.order_id).where(i.id.in_(wanted)).distinct()).all()
    orders = db.scalars(select(o).where(o.id.in_(ids), o.venue_id == venue_id, o.waiter_closed == True, o.status.in_(ACTIVE), o.source != "online")  # noqa: E712
                        .order_by(o.id).with_for_update().execution_options(populate_existing=True)).all()
    if not main or not orders or len(orders) != len(ids):
        raise changed
    if any(x.id != main.id and (not main.table_id or x.table_id != main.table_id) for x in orders):
        raise HTTPException(status_code=422, detail=tr("Taomlar bitta hisobdan bo'lishi kerak"))
    db.expire_all()  # qatorlar qulfdan keyin yangidan o'qilsin
    lines = {line.id: line for x in orders for line in x.items}
    # Tortilgan taom bo'linmaydi: kasr miqdor faqat butun qatorning o'zi bo'lishi mumkin
    if any(item not in lines or qty > lines[item].quantity or (qty % 1 and qty != lines[item].quantity) for item, qty in wanted.items()):
        raise changed

    out = []
    for order in orders:
        if all(wanted.get(line.id) == line.quantity for line in order.items):
            out.append(order)
            continue
        part = o(venue_id=venue_id, waiter_id=order.waiter_id, chef_id=order.chef_id, room_id=order.room_id, table_id=order.table_id, table_number=order.table_number,
                 room_name=order.room_name, service_pct=order.service_pct, total_amount=0, waiter_closed=True, status=order.status, notes=order.notes, created_at=order.created_at)
        db.add(part)
        db.flush()
        for line in list(order.items):
            qty = wanted.get(line.id)
            if not qty:
                continue
            if qty == line.quantity:
                order.items.remove(line)
                part.items.append(line)
                continue
            left, before = Decimal(str(line.quantity)) - Decimal(str(qty)), money(line.total)
            line.quantity, line.total = float(left), money(Decimal(str(line.unit_price)) * left * (100 - Decimal(str(line.discount_pct))) / 100)
            part.items.append(i(product_id=line.product_id, product_name=line.product_name, quantity=qty, unit_price=line.unit_price, discount_pct=line.discount_pct,
                                total=before - line.total, batch_number=line.batch_number, item_status=line.item_status, sent_at=line.sent_at))
        set_total(order, order.items)
        set_total(part, part.items)
        db.flush()
        out.append(part)
    return out


@router.post(
    "/api/venues/{venueId}/open-orders/{orderId}/pay",
    response_model=schemas.PayOpenOrderResult,
    tags=["orders"],
    summary="Buyurtmani to'lash va yopish",
    description="Buyurtmani to'lash va yopish. To'lov turi: naqd, karta, aralash. Chegirma qo'llash mumkin. Ombor ingredientlari avtomatik hisobdan chiqariladi.",
)
async def pay_open_order(
    venueId: int,
    orderId: int,
    payload: schemas.PayOpenOrderInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.PayOpenOrderResult:
    require_venue_access(current_user, venueId)
    # Chegirma ruxsatlarini tekshirish
    if payload.items:
        has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
        if has_discount:
            if current_user.role == "waiter":
                require_setting_enabled(db, venueId, "waiterGiveDiscount")
            if current_user.role == "kassir":
                require_setting_enabled(db, venueId, "kassirGiveDiscount")

    check_customer(db, venueId, payload.customerId, payload.paymentType)

    # Birlashtirib to'lash: stoldagi hamma topshirilgan buyurtmalar yoki hisobdan tanlangan taomlar
    if payload.tableId or payload.parts:
        if payload.items is not None:
            raise HTTPException(status_code=422, detail=tr("Stolni birlashtirib to'lashda taomlar ro'yxati yuborilmaydi"))
    if payload.parts:
        all_orders = take_parts(db, venueId, orderId, payload.parts)
    elif payload.tableId:
        all_orders = db.scalars(
            select(models.Order)
            .where(
                models.Order.venue_id == venueId,
                models.Order.table_id == payload.tableId,
                models.Order.waiter_closed == True,
                models.Order.status.in_(["open", "preparing", "ready"]),
            )
            .order_by(models.Order.id).with_for_update().execution_options(populate_existing=True)
        ).all()
        if not all_orders:
            raise HTTPException(status_code=404, detail=tr("Bu stolda to'lanadigan buyurtmalar yo'q"))
    if payload.tableId or payload.parts:
        if current_user.role == "waiter" and any(o.waiter_id != current_user.id for o in all_orders):
            raise HTTPException(status_code=403, detail=tr("Bu buyurtmalar sizga tegishli emas"))

        total_amount = sum((money(o.total_amount) for o in all_orders), Decimal(0))
        left = split_payment(payload.paymentType, payload.paymentSplit, total_amount)
        for o in all_orders:
            # To'lov qismlari buyurtmalarga navbat bilan bo'linadi: har biri o'z summasicha yopiladi
            need, own = money(o.total_amount), {}
            for kind in ("cash", "card", "transfer", "debt"):
                part = min(left.get(kind, Decimal(0)), need)
                if part > 0:
                    own[kind] = part
                    left[kind] -= part
                    need -= part
            debt = own.get("debt")
            o.payment_type = "debt" if debt else max(own, key=own.__getitem__, default=payload.paymentType)
            o.payment_split = split_json(own)
            taken_by(o, current_user)
            o.notes = payload.notes or o.notes
            o.customer_id = payload.customerId
            o.status = "debt" if debt else "completed"
            if debt:
                add_debt(db, o, payload.customerId, debt)
        db.flush()
        # Ombor qatorlari birdan, id tartibida qulflanadi
        stock.lock_items(db, stock.usage_of(db, venueId, [i for o in all_orders for i in o.items]))
        for o in all_orders:
            if o.source != "online":
                stock.deduct_on_sale(db, venueId, o.id, list(o.items))

        try:
            _tell_sale(db, venueId, all_orders[0], [i for o in all_orders for i in o.items], total_amount, [o.id for o in all_orders])
        except Exception:
            pass

        return schemas.PayOpenOrderResult(
            id=all_orders[0].id,
            status=all_orders[0].status,
            totalAmount=float(total_amount),
            orderCount=len(all_orders),
        )

    # Bitta buyurtmani to'lash (avvalgi holat)
    order = lock_order(db, venueId, orderId)
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail=tr("Ochiq buyurtma topilmadi"))
    # Afitsiant buyurtmani yopmagan bo'lsa, kassir va admin to'lay olmaydi
    if order.waiter_id and not order.waiter_closed and current_user.role != "owner":
        if current_user.id != order.waiter_id:
            raise HTTPException(status_code=403, detail=tr("Buyurtma hali afitsiant tomonidan yopilmagan"))
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail=tr("Bu buyurtma sizga tegishli emas"))

    # optionally replace items before paying
    if payload.items is not None:
        _, model_items = recalc_open_order_total(db, venueId, payload.items)
        set_total(order, model_items)
        for old in list(order.items):
            db.delete(old)
        order.items.clear()
        db.flush()
        for mi in model_items:
            order.items.append(mi)

    parts = split_payment(payload.paymentType, payload.paymentSplit, money(order.total_amount))
    order.payment_type = payload.paymentType
    order.payment_split = split_json(parts)
    taken_by(order, current_user)
    order.notes = payload.notes or order.notes
    order.customer_id = payload.customerId
    order.status = "debt" if payload.paymentType == "debt" else "completed"
    if payload.paymentType == "debt":
        add_debt(db, order, payload.customerId, parts["debt"])
    db.flush()

    # Ombor mahsulotlarini kamaytirish (onlayn buyurtmalar uchun qabul qilishda kamaytirilgan)
    if order.source != "online":
        stock.deduct_on_sale(db, venueId, order.id, list(order.items))

    # Push notification — to'lov bajarildi
    try:
        _tell_sale(db, venueId, order, order.items, order.total_amount)
    except Exception:
        pass

    pay_result = schemas.PayOpenOrderResult(id=order.id, status=order.status, totalAmount=float(order.total_amount))
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "orders", "order_paid", {
        "orderId": order.id, "totalAmount": float(order.total_amount),
        "paymentType": order.payment_type, "tableId": order.table_id,
    })
    await ws_broadcast(venueId, "tables", "table_freed", {"tableId": order.table_id, "orderId": order.id})
    await ws_broadcast(venueId, "reports", "sale_completed", {
        "orderId": order.id, "totalAmount": float(order.total_amount),
        "paymentType": order.payment_type,
    })
    return pay_result


@router.get(
    "/api/venues/{venueId}/orders",
    response_model=list[schemas.Order],
    tags=["orders"],
    summary="Yopilgan buyurtmalar tarixi",
    description="Korxonadagi yopilgan buyurtmalar ro'yxati. dateFrom, dateTo (YYYY-MM-DD) va status bo'yicha filtrlanadi, eng yangisi birinchi.",
)
async def list_orders(
    venueId: int,
    dateFrom: date | None = None,
    dateTo: date | None = None,
    state: str | None = Query(None, alias="status", max_length=20),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Order]:
    require_venue_access(current_user, venueId)
    q = select(models.Order).where(models.Order.venue_id == venueId).order_by(models.Order.id.desc())
    if dateFrom:
        q = q.where(models.Order.created_at >= local_day_range(dateFrom)[0])
    if dateTo:
        q = q.where(models.Order.created_at < local_day_range(dateTo)[1])
    if state:
        q = q.where(models.Order.status == state)
    orders = page.rows(db, q)
    names = customer_names(db, orders)
    result: list[schemas.Order] = []
    for o in orders:
        customer_name = names.get(o.customer_id)
        payment_split = None
        if o.payment_split:
            try:
                payment_split = schemas.PaymentSplit(**json.loads(o.payment_split))
            except Exception:
                payment_split = None
        result.append(
            schemas.Order(
                id=o.id,
                venueId=o.venue_id,
                customerId=o.customer_id,
                customerName=customer_name,
                cashierId=o.cashier_id,
                cashierName=o.cashier_name,
                totalAmount=float(o.total_amount),
                serviceAmount=float(o.service_amount),
                paymentType=o.payment_type,  # type: ignore[arg-type]
                paymentSplit=payment_split,
                status=o.status,  # type: ignore[arg-type]
                source=o.source,
                notes=trn(o.notes),
                createdAt=o.created_at,
            )
        )
    return result


@router.post(
    "/api/venues/{venueId}/orders",
    response_model=schemas.OrderDetail,
    status_code=status.HTTP_201_CREATED,
    tags=["orders"],
    summary="Tezkor buyurtma yaratish va yopish",
    description="Buyurtmani bir qadamda yaratish va yopish (kassada tezkor sotuv). To'lov turi va elementlar kiritiladi.",
)
async def create_order(
    venueId: int,
    payload: schemas.OrderInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.OrderDetail:
    require_venue_access(current_user, venueId)
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")
    if payload.tableId:
        check_table_not_booked(db, venueId, payload.tableId)
    check_customer(db, venueId, payload.customerId, payload.paymentType)
    _, lines = recalc_open_order_total(db, venueId, payload.items)

    order = models.Order(
        venue_id=venueId,
        customer_id=payload.customerId,
        waiter_id=None if current_user.role == "owner" else current_user.id,
        room_id=payload.roomId,
        table_id=payload.tableId,
        table_number=payload.tableNumber,
        room_name=payload.roomName,
        total_amount=0,
        service_pct=service_pct(db, venueId, payload.tableId),
        payment_type=payload.paymentType,
        cashier_id=current_user.id,
        cashier_name=current_user.name or current_user.phone,
        status="debt" if payload.paymentType == "debt" else "completed",
        notes=payload.notes,
    )
    set_total(order, lines)
    parts = split_payment(payload.paymentType, payload.paymentSplit, money(order.total_amount))
    order.payment_split = split_json(parts)
    db.add(order)
    db.flush()

    order.items.extend(lines)
    if payload.paymentType == "debt":
        add_debt(db, order, payload.customerId, parts["debt"])
    db.flush()
    db.refresh(order)
    stock.deduct_on_sale(db, venueId, order.id, lines)

    # Push notification — yangi sotuv
    try:
        _tell_sale(db, venueId, order, lines, order.total_amount)
    except Exception:
        pass

    customer_name = None
    if order.customer_id:
        c = db.get(models.Customer, order.customer_id)
        customer_name = c.name if c else None

    return schemas.OrderDetail(
        id=order.id,
        venueId=order.venue_id,
        customerId=order.customer_id,
        customerName=customer_name,
        cashierId=order.cashier_id,
        cashierName=order.cashier_name,
        totalAmount=float(order.total_amount),
        serviceAmount=float(order.service_amount),
        paymentType=order.payment_type,  # type: ignore[arg-type]
        paymentSplit=payload.paymentSplit,
        status=order.status,  # type: ignore[arg-type]
        source=order.source,
        notes=trn(order.notes),
        items=[schemas.OrderItem(productId=i.product_id, productName=i.product_name, quantity=i.quantity, unitPrice=float(i.unit_price),
                                 discountPct=float(i.discount_pct), total=float(i.total)) for i in lines],
        createdAt=order.created_at,
    )


@router.get(
    "/api/venues/{venueId}/orders/{id}",
    response_model=schemas.OrderDetail,
    tags=["orders"],
    summary="Yopilgan buyurtma tafsilotlari",
    description="Yopilgan buyurtmaning to'liq ma'lumotlarini qaytaradi.",
)
async def get_order(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.OrderDetail:
    require_venue_access(current_user, venueId)
    order = db.scalar(
        select(models.Order)
        .options(joinedload(models.Order.items))
        .where(models.Order.id == id, models.Order.venue_id == venueId)
    )
    if not order:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))
    customer_name = None
    if order.customer_id:
        c = db.get(models.Customer, order.customer_id)
        customer_name = c.name if c else None
    payment_split = None
    if order.payment_split:
        try:
            payment_split = schemas.PaymentSplit(**json.loads(order.payment_split))
        except Exception:
            payment_split = None
    items = [
        schemas.OrderItem(
            productId=i.product_id,
            productName=i.product_name,
            quantity=i.quantity,
            unitPrice=float(i.unit_price),
            discountPct=float(i.discount_pct),
            total=float(i.total),
        )
        for i in order.items
    ]
    return schemas.OrderDetail(
        id=order.id,
        venueId=order.venue_id,
        customerId=order.customer_id,
        customerName=customer_name,
        cashierId=order.cashier_id,
        cashierName=order.cashier_name,
        totalAmount=float(order.total_amount),
        serviceAmount=float(order.service_amount),
        paymentType=order.payment_type,  # type: ignore[arg-type]
        paymentSplit=payment_split,
        status=order.status,  # type: ignore[arg-type]
        source=order.source,
        notes=trn(order.notes),
        items=items,
        createdAt=order.created_at,
    )



def check_table_not_booked(db: Session, venue_id: int, table_id: int) -> None:
    now = datetime.now(timezone.utc)
    booking = db.scalar(
        select(models.RoomBooking)
        .where(
            models.RoomBooking.venue_id == venue_id,
            models.RoomBooking.table_id == table_id,
            models.RoomBooking.status == "active",
            models.RoomBooking.start_at <= now,
            models.RoomBooking.end_at >= now,
        )
        .limit(1)
    )
    if booking:
        raise HTTPException(
            status_code=409,
            detail=tr("Bu stol #{0} ga bron qilingan ({1})", booking.id, booking.customer_name),
        )
    # Also check room-level bookings for this table's room
    table = db.get(models.Table, table_id)
    if table and table.room_id:
        room_booking = db.scalar(
            select(models.RoomBooking)
            .where(
                models.RoomBooking.venue_id == venue_id,
                models.RoomBooking.room_id == table.room_id,
                models.RoomBooking.table_id.is_(None),
                models.RoomBooking.status == "active",
                models.RoomBooking.start_at <= now,
                models.RoomBooking.end_at >= now,
            )
            .limit(1)
        )
        if room_booking:
            raise HTTPException(
                status_code=409,
                detail=tr("Bu xona (#{0}) ga bron qilingan ({1})", table.room_id, room_booking.customer_name),
            )


def check_table_waiter_exclusivity(db: Session, venue_id: int, table_id: int, current_waiter_id: int, exclude_order_id: int | None = None) -> None:
    """Bir stolga faqat bitta afitsiant xizmat ko'rsatishi mumkin."""
    q = select(models.Order).where(
        models.Order.venue_id == venue_id,
        models.Order.table_id == table_id,
        models.Order.waiter_id.isnot(None),
        models.Order.waiter_closed == False,  # noqa: E712
        models.Order.status.in_(["open", "preparing", "ready"]),
    )
    if exclude_order_id:
        q = q.where(models.Order.id != exclude_order_id)
    existing = db.scalar(q.limit(1))
    if existing and existing.waiter_id != current_waiter_id:
        other = db.get(models.User, existing.waiter_id)
        other_name = (other.name or other.phone) if other else tr("boshqa afitsiant")
        raise HTTPException(
            status_code=409,
            detail=tr("Bu stolga {0} xizmat ko'rsatmoqda", other_name),
        )


def recalc_open_order_total(db: Session, venue_id: int, items: list) -> tuple[Decimal, list[models.OrderItem]]:
    """Qatorlar bazadagi narxda. Buyurtma summasi doim qatorlar yig'indisiga teng."""
    lines: list[models.OrderItem] = []
    for it in items:
        p = db.get(models.Product, it.productId)
        if not p or p.venue_id != venue_id:
            raise HTTPException(status_code=404, detail=tr("Taom topilmadi: u menyudan o'chirilgan bo'lishi mumkin"))
        quantity = batches.exact(it.quantity)
        if quantity <= 0 or (not p.is_scale and quantity % 1):
            raise HTTPException(status_code=422, detail=tr("\"{0}\" tarozida sotilmaydi: soni butun bo'lsin", p.name))
        price, pct = money(p.price), money(it.discountPct or 0)
        lines.append(models.OrderItem(
            product_id=p.id, product_name=p.name, quantity=float(quantity), unit_price=price, discount_pct=pct,
            total=money(price * quantity * (100 - pct) / 100), item_status="draft",
        ))
    return order_total(lines), lines


PAYMENTS = {"cash": "Naqd", "card": "Karta", "transfer": "O'tkazma", "debt": "Qarz", "mixed": "Aralash"}  # i18n


def _tell_sale(db: Session, venue_id: int, order: models.Order, items: list, total, ids: list[int] | None = None) -> None:
    """To'langan savdo haqida adminga push va Telegram xabar. Bir necha buyurtma birga to'langan bo'lsa, `ids` beriladi."""
    ids = ids or [order.id]
    payment = tr(PAYMENTS.get(order.payment_type, "Aralash"))
    send_push_notification(
        db, venue_id, url="/admin/report", title=tr("💰 Yangi sotuv (birlashtirilgan)") if len(ids) > 1 else tr("💰 Yangi sotuv #{0}", ids[0]),
        body=tr("Summa: {0} so'm · {1} ta buyurtma", money_text(total), len(ids)) if len(ids) > 1 else tr("Summa: {0} so'm · {1}", money_text(total), payment),
    )
    head = tr("Buyurtma #{0}", ", ".join(map(str, ids)))
    if order.room_name or order.table_number:
        head = tr("{0}\nJoy: {1}", head, place_text(order))
    text = "\n".join(f"  {n}. {i.product_name} × {i.quantity:g}" for n, i in enumerate(items[:5], 1))
    if len(items) > 5:
        text = tr("{0}\n  …va yana {1} ta", text, len(items) - 5)
    send_telegram_notification(db, venue_id, title=tr("Yangi sotuv (birlashtirilgan)") if len(ids) > 1 else tr("Yangi sotuv"),
                               body=tr("{0}\n\n{1}\n\nJami: {2} so'm", head, text, money_text(total)))


@router.get("/api/venues/{venueId}/my-work", response_model=schemas.CafeWork, tags=["orders"], summary="Kafe hodimining o'z ishi",
            description="Ofitsiant: to'langan zal buyurtmalari va summasi. Oshpaz: pishirgan taomlari. Dastavkachi: topshirgan buyurtmalari va olgan puli. "
                        "Sanalar mahalliy vaqtda, ikkalasi ham kiradi.")
async def my_cafe_work(venueId: int, start: date, end: date, db: Session = Depends(get_db),
                       current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.CafeWork:
    require_venue_access(current_user, venueId)
    o, i, me, (begin, finish) = models.Order, models.OrderItem, current_user.id, local_day_range(start, end)
    chef = current_user.role == "oshpaz"
    mine = [o.venue_id == venueId, o.created_at >= begin, o.created_at < finish]
    if chef:
        mine += [o.source == "pos", o.chef_id == me, o.status != "cancelled"]
    elif current_user.role == "dastavkachi":
        mine += [o.source == "online", o.cashier_id == me, o.status.in_(SOLD)]
    else:
        mine += [o.source == "pos", o.waiter_id == me, o.status.in_(SOLD)]
    cooked = [i.item_status.in_(("ready", "served"))] if chef else []
    dishes = db.execute(select(i.product_id, func.max(i.product_name), func.sum(i.quantity), func.sum(i.total)).join(o, o.id == i.order_id)
                        .where(*mine, *cooked).group_by(i.product_id).order_by(func.sum(i.quantity).desc())).all()
    count = db.scalar(select(func.count(func.distinct(o.id))).join(i, o.id == i.order_id).where(*mine, *cooked)) or 0
    service = 0 if chef else db.scalar(select(func.sum(o.service_amount)).where(*mine)) or 0
    paid = {} if chef else dict(db.execute(select(o.payment_type, func.sum(o.total_amount)).where(*mine).group_by(o.payment_type)).tuples().all())
    return schemas.CafeWork(orders=count, total=exact(sum(paid.values(), Decimal(0))), service=exact(service), byPayment={k: exact(v) for k, v in paid.items()}, dishes=[
        schemas.TopProduct(productId=p, productName=name, totalSold=float(qty), revenue=0 if chef else float(money_sum)) for p, name, qty, money_sum in dishes])
