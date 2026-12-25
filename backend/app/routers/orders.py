"""Router: Orders"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select, or_, text
from sqlalchemy.orm import Session, joinedload

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import (
    require_venue_access, order_item_to_open_item,
    send_push_notification, send_telegram_notification,
    ws_broadcast, ws_notify_role,
)
from .settings import require_setting_enabled

router = APIRouter(tags=["Orders"])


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
        waiter_name = None
        if o.waiter_id:
            w = db.get(models.User, o.waiter_id)
            waiter_name = (w.name or w.username) if w else None
        # Oshpaz faqat oshxonaga yuborilgan item'larni ko'radi (draft emas)
        items = o.items
        if current_user.role == "oshpaz":
            items = [i for i in items if i.item_status != "draft"]
        # Agar oshpaz uchun hech qanday item qolmasa, buyurtmani ko'rsatmaymiz
        if current_user.role == "oshpaz" and not items:
            continue
        result.append(
            schemas.ActiveOrder(
                id=o.id,
                venueId=o.venue_id,
                tableId=o.table_id,
                tableNumber=o.table_number,
                roomId=o.room_id,
                roomName=o.room_name,
                waiterId=o.waiter_id,
                waiterName=waiter_name,
                totalAmount=float(o.total_amount),
                source=o.source,
                status=o.status,
                waiterClosed=bool(o.waiter_closed) if o.waiter_closed is not None else False,
                notes=o.notes,
                createdAt=o.created_at,
                items=[order_item_to_open_item(i) for i in items],
            )
        )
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
    total_amount, model_items = recalc_open_order_total(db, venueId, payload.items)
    order = models.Order(
        venue_id=venueId,
        customer_id=None,
        waiter_id=current_user.id if current_user.role == "waiter" else None,
        waiter_closed=(current_user.role != "waiter"),  # waiter creates → closed=false; kassir/admin → closed=true
        room_id=payload.roomId,
        table_id=payload.tableId,
        table_number=payload.tableNumber,
        room_name=payload.roomName,
        total_amount=total_amount,
        payment_type="cash",
        payment_split=None,
        status="open",
        notes=payload.notes,
    )
    db.add(order)
    db.flush()
    for mi in model_items:
        mi.order_id = order.id
        db.add(mi)
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        wu = db.get(models.User, order.waiter_id)
        if wu:
            waiter_name = wu.name or wu.username
    result = schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "orders", "new_order", result.model_dump(mode="json"))
    await ws_broadcast(venueId, "tables", "table_occupied", {"tableId": order.table_id, "orderId": order.id})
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
        raise HTTPException(status_code=404, detail="Order not found")
    customer_name = None
    if o.customer_id:
        c = db.get(models.Customer, o.customer_id)
        customer_name = c.name if c else None
    return schemas.OrderDetail(
        id=o.id,
        venueId=o.venue_id,
        customerId=o.customer_id,
        customerName=customer_name,
        totalAmount=float(o.total_amount),
        paymentType=o.payment_type,
        status=o.status,
        source=o.source,
        notes=o.notes,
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
    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order or order.status != "open":
        raise HTTPException(status_code=404, detail="Open order not found")
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")
    if current_user.role == "waiter" and order.waiter_closed:
        raise HTTPException(status_code=403, detail="Buyurtma allaqachon yopilgan, kassirga topshirilgan")
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")

    total_amount, model_items = recalc_open_order_total(db, venueId, payload.items)
    order.total_amount = total_amount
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
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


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
    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail="Open order not found")
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")
    if order.waiter_closed:
        raise HTTPException(status_code=403, detail="Buyurtma allaqachon yopilgan, kassirga topshirilgan")
    # Chegirma ruxsatlarini tekshirish
    has_discount = any((it.discountPct or 0) > 0 for it in payload.items)
    if has_discount:
        if current_user.role == "waiter":
            require_setting_enabled(db, venueId, "waiterGiveDiscount")
        if current_user.role == "kassir":
            require_setting_enabled(db, venueId, "kassirGiveDiscount")

    # Yangi mahsulotlarni qo'shish (avvalgilarini o'chirmay)
    for it in payload.items:
        p = db.get(models.Product, it.productId)
        if not p or p.venue_id != venueId:
            raise HTTPException(status_code=404, detail=f"Product {it.productId} not found")
        unit_price = float(p.price)
        discount_pct = float(it.discountPct or 0)
        line_total = unit_price * it.quantity * (1.0 - discount_pct / 100.0)
        order.total_amount = float(order.total_amount) + line_total
        order.items.append(
            models.OrderItem(
                order_id=order.id,
                product_id=p.id,
                product_name=p.name,
                quantity=it.quantity,
                unit_price=unit_price,
                discount_pct=discount_pct,
                total=line_total,
                batch_number=None,
                item_status="draft",
            )
        )
    if payload.notes:
        order.notes = (order.notes or "") + ("; " + payload.notes if order.notes else payload.notes)
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        waiterClosed=bool(order.waiter_closed),
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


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
    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail="Open order not found")
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")
    if order.waiter_closed:
        raise HTTPException(status_code=403, detail="Buyurtma allaqachon yopilgan")

    draft_items = [i for i in order.items if i.item_status == "draft" and i.batch_number is None]
    if not draft_items:
        raise HTTPException(status_code=400, detail="Oshxonaga yuboriladigan mahsulotlar yo'q")

    next_batch = (max((i.batch_number for i in order.items if i.batch_number is not None), default=0)) + 1
    for item in draft_items:
        item.batch_number = next_batch
        item.item_status = "sent"

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    batch_items_text = ", ".join(f"{i.product_name} x{i.quantity:g}" for i in draft_items)
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "kitchen", "new_batch", {
        "orderId": order.id, "batchNumber": next_batch,
        "tableNumber": order.table_number, "items": batch_items_text,
    })
    await ws_broadcast(venueId, "orders", "batch_sent", {"orderId": order.id, "batchNumber": next_batch})
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        waiterClosed=bool(order.waiter_closed),
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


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
        raise HTTPException(status_code=403, detail="Faqat oshpaz va admin batch holatini o'zgartira oladi")

    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    batch_items = [i for i in order.items if i.batch_number == batchNumber]
    if not batch_items:
        raise HTTPException(status_code=404, detail="Batch not found")

    new_status = payload.status
    allowed = {"sent": ["preparing"], "preparing": ["ready"]}
    current_batch_status = batch_items[0].item_status
    if current_batch_status not in allowed or new_status not in allowed[current_batch_status]:
        raise HTTPException(status_code=400, detail=f"Holatni '{current_batch_status}' dan '{new_status}' ga o'zgartirish mumkin emas")

    for item in batch_items:
        item.item_status = new_status

    if order.chef_id is None and current_user.role == "oshpaz":
        order.chef_id = current_user.id

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    batch_status_result = schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        waiterClosed=bool(order.waiter_closed),
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )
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
        raise HTTPException(status_code=403, detail="Faqat afitsiant xizmat qilganini belgilay oladi")

    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")

    batch_items = [i for i in order.items if i.batch_number == batchNumber]
    if not batch_items:
        raise HTTPException(status_code=404, detail="Batch not found")
    if batch_items[0].item_status != "ready":
        raise HTTPException(status_code=400, detail="Batch hali tayyor emas")

    for item in batch_items:
        item.item_status = "served"

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        waiterClosed=bool(order.waiter_closed),
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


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
        raise HTTPException(status_code=403, detail="Faqat kassir va admin storno qila oladi")

    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    item = db.get(models.OrderItem, itemId)
    if not item or item.order_id != order.id:
        raise HTTPException(status_code=404, detail="Item not found")

    storno_qty = payload.quantity
    if storno_qty <= 0 or storno_qty > item.quantity:
        raise HTTPException(status_code=422, detail=f"Storno miqdori 1 dan {item.quantity:g} gacha bo'lishi kerak")

    if storno_qty == item.quantity:
        # Butunlay o'chirish
        order.total_amount = float(order.total_amount) - float(item.total)
        db.delete(item)
    else:
        # Qisman storno
        per_unit = float(item.total) / item.quantity
        storno_total = per_unit * storno_qty
        item.quantity -= storno_qty
        item.total = float(item.total) - storno_total
        order.total_amount = float(order.total_amount) - storno_total

    # Omborga qaytarish
    try:
        deduct_inventory_on_sale(db, venueId, [item], reverse=True)
    except Exception:
        pass

    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        waiterClosed=bool(order.waiter_closed),
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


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
        raise HTTPException(status_code=403, detail="Faqat oshpaz va admin buyurtma holatini o'zgartira oladi")
    
    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.source not in ("pos",):
        raise HTTPException(status_code=400, detail="Faqat oflayn buyurtmalar uchun")
    
    new_status = payload.status
    allowed_transitions = {
        "open": ["preparing"],
        "preparing": ["ready"],
        "ready": [],
    }
    if order.status not in allowed_transitions or new_status not in allowed_transitions[order.status]:
        raise HTTPException(status_code=400, detail=f"Holatni '{order.status}' dan '{new_status}' ga o'zgartirish mumkin emas")
    
    order.status = new_status
    # Oshpaz birinchi marta buyurtmani olganida chef_id ni belgilaymiz
    if order.chef_id is None and current_user.role in ("oshpaz",):
        order.chef_id = current_user.id
    db.flush()
    db.refresh(order)
    order = db.scalar(select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == order.id))
    assert order
    
    waiter_name = None
    if order.waiter_id:
        w = db.get(models.User, order.waiter_id)
        waiter_name = (w.name or w.username) if w else None
    return schemas.ActiveOrder(
        id=order.id,
        venueId=order.venue_id,
        tableId=order.table_id,
        tableNumber=order.table_number,
        roomId=order.room_id,
        roomName=order.room_name,
        waiterId=order.waiter_id,
        waiterName=waiter_name,
        totalAmount=float(order.total_amount),
        source=order.source,
        status=order.status,
        notes=order.notes,
        createdAt=order.created_at,
        items=[order_item_to_open_item(i) for i in order.items],
    )


@router.delete(
    "/api/venues/{venueId}/open-orders/{orderId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["orders"],
    summary="Buyurtmani bekor qilish",
    description="Ochiq buyurtmani to'liq bekor qilish. Barcha ingredientlar qaytariladi.",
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
    order = db.get(models.Order, orderId)
    if not order or order.venue_id != venueId or order.status != "open":
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")
    order.status = "cancelled"
    db.add(order)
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
        raise HTTPException(status_code=403, detail="Faqat afitsiantlar yopishi mumkin")
    order = db.get(models.Order, orderId)
    if not order or order.venue_id != venueId or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail="Order not found")
    if order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")

    # Shu stoldagi afitsiantning barcha ochiq buyurtmalarini yopish
    all_orders = db.scalars(
        select(models.Order)
        .options(joinedload(models.Order.items))
        .where(
            models.Order.venue_id == venueId,
            models.Order.table_id == order.table_id,
            models.Order.waiter_id == current_user.id,
            models.Order.waiter_closed == False,
            models.Order.status.in_(["open", "preparing", "ready"]),
        )
    ).unique().all()

    if not all_orders:
        raise HTTPException(status_code=404, detail="Open order not found")

    for o in all_orders:
        o.waiter_closed = True
    db.flush()

    # Birlashtirilgan ma'lumotlarni qaytarish
    primary = all_orders[0]
    all_items = []
    for o in all_orders:
        for i in o.items:
            all_items.append(i)
    total = sum(float(o.total_amount) for o in all_orders)
    waiter_name = (current_user.name or current_user.username) if current_user else None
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
        notes=f"{len(all_orders)} ta tur",
        createdAt=primary.created_at,
        items=[order_item_to_open_item(i) for i in all_items],
    )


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

    # Agar tableId berilgan bo'lsa, shu stoldagi barcha yopiq buyurtmalarni birlashtirib to'lash
    if payload.tableId:
        all_orders = db.scalars(
            select(models.Order)
            .options(joinedload(models.Order.items))
            .where(
                models.Order.venue_id == venueId,
                models.Order.table_id == payload.tableId,
                models.Order.waiter_closed == True,
                models.Order.status.in_(["open", "preparing", "ready"]),
            )
            .order_by(models.Order.id)
        ).unique().all()
        if not all_orders:
            raise HTTPException(status_code=404, detail="Bu stolda to'lanadigan buyurtmalar yo'q")
        if current_user.role == "waiter" and any(o.waiter_id != current_user.id for o in all_orders):
            raise HTTPException(status_code=403, detail="Bu buyurtmalar sizga tegishli emas")

        total_amount = sum(float(o.total_amount) for o in all_orders)
        for o in all_orders:
            o.payment_type = payload.paymentType
            o.payment_split = json.dumps(payload.paymentSplit) if payload.paymentSplit else None
            o.notes = payload.notes or o.notes
            o.customer_id = payload.customerId
            o.status = "debt" if payload.paymentType == "debt" else "completed"
        db.flush()

        if payload.paymentType == "debt":
            if not payload.customerId:
                raise HTTPException(status_code=422, detail="customerId is required for debt payments")
            debt_amount = total_amount
            if payload.paymentSplit:
                try:
                    debt_amount = float(payload.paymentSplit.get("debt") or 0)
                except Exception:
                    debt_amount = total_amount
            if debt_amount <= 0:
                debt_amount = total_amount
            for o in all_orders:
                debt = db.scalar(select(models.Debt).where(models.Debt.order_id == o.id))
                if debt is None:
                    db.add(
                        models.Debt(
                            venue_id=venueId,
                            customer_id=payload.customerId,
                            order_id=o.id,
                            amount=debt_amount / len(all_orders),
                            paid_amount=0,
                            status="unpaid",
                            paid_at=None,
                        )
                    )

        for o in all_orders:
            if o.source != "online":
                deduct_inventory_on_sale(db, venueId, list(o.items))

        try:
            location_parts = []
            if all_orders[0].room_name:
                location_parts.append(all_orders[0].room_name)
            if all_orders[0].table_number:
                location_parts.append(f"Stol #{all_orders[0].table_number}")
            location = " · ".join(location_parts)
            first_order = all_orders[0]
            order_ids = ", ".join(str(o.id) for o in all_orders)
            items_str = order_items_text(first_order.items) if first_order.items else ""
            tg_body = f"Buyurtma #{order_ids}"
            if location:
                tg_body += f"\nJoy: {location}"
            if items_str:
                tg_body += f"\n\n{items_str}"
            tg_body += f"\n\nJami: {total_amount:,.0f} so'm"
            send_push_notification(
                db, venueId,
                title=f"💰 Yangi sotuv (birlashtirilgan)",
                body=f"Summa: {total_amount:,.0f} so'm · {len(all_orders)} ta buyurtma",
                url="/admin/report",
            )
            send_telegram_notification(
                db, venueId,
                title="Yangi sotuv (birlashtirilgan)",
                body=tg_body,
            )
        except Exception:
            pass

        return schemas.PayOpenOrderResult(
            id=all_orders[0].id,
            status=all_orders[0].status,
            totalAmount=total_amount,
            orderCount=len(all_orders),
        )

    # Bitta buyurtmani to'lash (avvalgi holat)
    order = db.scalar(
        select(models.Order).options(joinedload(models.Order.items)).where(models.Order.id == orderId, models.Order.venue_id == venueId)
    )
    if not order or order.status not in ("open", "preparing", "ready"):
        raise HTTPException(status_code=404, detail="Open order not found")
    # Afitsiant buyurtmani yopmagan bo'lsa, kassir va admin to'lay olmaydi
    if order.waiter_id and not order.waiter_closed and current_user.role != "owner":
        if current_user.id != order.waiter_id:
            raise HTTPException(status_code=403, detail="Buyurtma hali afitsiant tomonidan yopilmagan")
    if current_user.role == "waiter" and order.waiter_id and order.waiter_id != current_user.id:
        raise HTTPException(status_code=403, detail="Bu buyurtma sizga tegishli emas")

    # optionally replace items before paying
    if payload.items is not None:
        total_amount, model_items = recalc_open_order_total(db, venueId, payload.items)
        order.total_amount = total_amount
        for old in list(order.items):
            db.delete(old)
        order.items.clear()
        db.flush()
        for mi in model_items:
            order.items.append(mi)

    order.payment_type = payload.paymentType
    order.payment_split = json.dumps(payload.paymentSplit) if payload.paymentSplit else None
    order.notes = payload.notes or order.notes
    order.customer_id = payload.customerId
    order.status = "debt" if payload.paymentType == "debt" else "completed"
    db.flush()
    db.refresh(order)

    if payload.paymentType == "debt":
        if not payload.customerId:
            raise HTTPException(status_code=422, detail="customerId is required for debt payments")
        debt_amount = float(order.total_amount)
        if payload.paymentSplit:
            try:
                debt_amount = float(payload.paymentSplit.get("debt") or 0)
            except Exception:
                debt_amount = float(order.total_amount)
        if debt_amount <= 0:
            debt_amount = float(order.total_amount)
        debt = db.scalar(select(models.Debt).where(models.Debt.order_id == order.id))
        if debt is None:
            db.add(
                models.Debt(
                    venue_id=venueId,
                    customer_id=payload.customerId,
                    order_id=order.id,
                    amount=debt_amount,
                    paid_amount=0,
                    status="unpaid",
                    paid_at=None,
                )
            )

    # Ombor mahsulotlarini kamaytirish (onlayn buyurtmalar uchun qabul qilishda kamaytirilgan)
    if order.source != "online":
        deduct_inventory_on_sale(db, venueId, list(order.items))

    # Push notification — to'lov bajarildi
    try:
        location_parts = []
        if order.room_name:
            location_parts.append(order.room_name)
        if order.table_number:
            location_parts.append(f"Stol #{order.table_number}")
        location = " · ".join(location_parts)
        items_str = order_items_text(order.items) if hasattr(order, 'items') and order.items else ""
        tg_body = f"Buyurtma #{order.id}"
        if location:
            tg_body += f"\nJoy: {location}"
        if items_str:
            tg_body += f"\n\n{items_str}"
        tg_body += f"\n\nJami: {float(order.total_amount):,.0f} so'm"
        send_push_notification(
            db, venueId,
            title=f"💰 Yangi sotuv #{order.id}",
            body=f"Summa: {float(order.total_amount):,.0f} so'm · {order.payment_type}",
            url="/admin/report",
        )
        send_telegram_notification(
            db, venueId,
            title="Yangi sotuv",
            body=tg_body,
        )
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
    description="Korxonadagi yopilgan buyurtmalar ro'yxati. Sana bo'yicha filtrlash: start_date, end_date (ISO format). Oxirgi 50 ta buyurtma qaytariladi.",
)
async def list_orders(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Order]:
    require_venue_access(current_user, venueId)
    orders = db.scalars(
        select(models.Order).where(models.Order.venue_id == venueId).order_by(models.Order.id.desc())
    ).all()
    result: list[schemas.Order] = []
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
        result.append(
            schemas.Order(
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
    items_out: list[schemas.OrderItem] = []
    total_amount = 0.0

    for item_in in payload.items:
        p = db.get(models.Product, item_in.productId)
        if not p or p.venue_id != venueId:
            raise HTTPException(status_code=404, detail=f"Product {item_in.productId} not found")
        unit_price = float(p.price)
        discount_pct = float(item_in.discountPct or 0)
        line_total = unit_price * item_in.quantity * (1.0 - discount_pct / 100.0)
        total_amount += line_total
        items_out.append(
            schemas.OrderItem(
                productId=p.id,
                productName=p.name,
                quantity=item_in.quantity,
                unitPrice=unit_price,
                discountPct=discount_pct,
                total=float(line_total),
            )
        )

    payment_split_str = None
    if payload.paymentSplit is not None:
        payment_split_str = json.dumps(payload.paymentSplit.model_dump())

    order = models.Order(
        venue_id=venueId,
        customer_id=payload.customerId,
        waiter_id=None if current_user.role == "owner" else current_user.id,
        room_id=payload.roomId,
        table_id=payload.tableId,
        table_number=payload.tableNumber,
        room_name=payload.roomName,
        total_amount=total_amount,
        payment_type=payload.paymentType,
        payment_split=payment_split_str,
        status="debt" if payload.paymentType == "debt" else "completed",
        notes=payload.notes,
    )
    db.add(order)
    db.flush()

    for item_in, item_out in zip(payload.items, items_out, strict=True):
        db.add(
            models.OrderItem(
                order_id=order.id,
                product_id=item_in.productId,
                product_name=item_out.productName,
                quantity=item_in.quantity,
                unit_price=item_out.unitPrice,
                discount_pct=float(item_out.discountPct or 0),
                total=float(item_out.total),
            )
        )

    # create debt row if needed
    if payload.paymentType == "debt":
        if not payload.customerId:
            raise HTTPException(status_code=422, detail="customerId is required for debt payments")
        debt_amount = total_amount
        if payload.paymentSplit is not None:
            try:
                debt_amount = float(payload.paymentSplit.debt or 0)
            except Exception:
                debt_amount = total_amount
        if debt_amount <= 0:
            debt_amount = total_amount
        db.add(
            models.Debt(
                venue_id=venueId,
                customer_id=payload.customerId,
                order_id=order.id,
                amount=debt_amount,
                paid_amount=0,
                status="unpaid",
                paid_at=None,
            )
        )

    db.flush()
    db.refresh(order)

    # Ombor mahsulotlarini kamaytirish
    order_items_for_deduction = db.scalars(
        select(models.OrderItem).where(models.OrderItem.order_id == order.id)
    ).all()
    deduct_inventory_on_sale(db, venueId, order_items_for_deduction)

    # Push notification — yangi sotuv
    try:
        location_parts = []
        if order.room_name:
            location_parts.append(order.room_name)
        if order.table_number:
            location_parts.append(f"Stol #{order.table_number}")
        location = " · ".join(location_parts)
        items_str = order_items_text(order_items_for_deduction) if order_items_for_deduction else ""
        tg_body = f"Buyurtma #{order.id}"
        if location:
            tg_body += f"\nJoy: {location}"
        if items_str:
            tg_body += f"\n\n{items_str}"
        tg_body += f"\n\nJami: {float(order.total_amount):,.0f} so'm"
        send_push_notification(
            db, venueId,
            title=f"💰 Yangi sotuv #{order.id}",
            body=f"Summa: {float(order.total_amount):,.0f} so'm · {order.payment_type}",
            url="/admin/report",
        )
        send_telegram_notification(
            db, venueId,
            title="Yangi sotuv",
            body=tg_body,
        )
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
        totalAmount=float(order.total_amount),
        paymentType=order.payment_type,  # type: ignore[arg-type]
        paymentSplit=payload.paymentSplit,
        status=order.status,  # type: ignore[arg-type]
        source=order.source,
        notes=order.notes,
        items=items_out,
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
        raise HTTPException(status_code=404, detail="Order not found")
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
        totalAmount=float(order.total_amount),
        paymentType=order.payment_type,  # type: ignore[arg-type]
        paymentSplit=payment_split,
        status=order.status,  # type: ignore[arg-type]
        source=order.source,
        notes=order.notes,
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
            detail=f"Bu stol #{booking.id} ga bron qilingan ({booking.customer_name})",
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
                detail=f"Bu xona (#{table.room_id}) ga bron qilingan ({room_booking.customer_name})",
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
        other_name = (other.name or other.username) if other else "boshqa afitsiant"
        raise HTTPException(
            status_code=409,
            detail=f"Bu stolga {other_name} xizmat ko'rsatmoqda",
        )


def recalc_open_order_total(db: Session, venue_id: int, items: list[schemas.CreateOpenOrderItemInput]) -> tuple[float, list[models.OrderItem]]:
    model_items: list[models.OrderItem] = []
    total_amount = 0.0
    for it in items:
        p = db.get(models.Product, it.productId)
        if not p or p.venue_id != venue_id:
            raise HTTPException(status_code=404, detail=f"Product {it.productId} not found")
        unit_price = float(p.price)
        discount_pct = float(it.discountPct or 0)
        line_total = unit_price * it.quantity * (1.0 - discount_pct / 100.0)
        total_amount += line_total
        model_items.append(
            models.OrderItem(
                order_id=0,  # placeholder
                product_id=p.id,
                product_name=p.name,
                quantity=it.quantity,
                unit_price=unit_price,
                discount_pct=discount_pct,
                total=line_total,
            )
        )
    return total_amount, model_items


def deduct_inventory_on_sale(db: Session, venue_id: int, order_items: list, reverse: bool = False) -> None:
    """Buyurtma yaratilganda/to'langanda ombordan mahsulotlarni avtomatik kamaytirish.
    - direct tipidagi ombor mahsuloti: to'g'ridan-to'g'ri quantity kamaytiladi
    - ingredient tipidagi: product_recipes orqali har bir ingredient kamaytiladi
    """
    now = datetime.now(timezone.utc)
    for oi in order_items:
        product_id = oi.product_id if hasattr(oi, "product_id") else oi.get("product_id")
        qty_sold = oi.quantity if hasattr(oi, "quantity") else oi.get("quantity", 0)
        if reverse:
            qty_sold = -qty_sold  # storno: omborga qaytarish

        product = db.get(models.Product, product_id)
        if not product:
            continue

        # 1) "direct" ombor mahsulotini tekshirish (product bilan bir xil nomli direct item)
        direct_item = db.scalar(
            select(models.InventoryItem).where(
                models.InventoryItem.venue_id == venue_id,
                models.InventoryItem.item_type == "direct",
                models.InventoryItem.name == product.name,
            )
        )
        if direct_item:
            old_qty = float(direct_item.quantity)
            new_qty = max(0, old_qty - qty_sold)
            direct_item.quantity = new_qty
            db.add(models.InventoryTransaction(
                venue_id=venue_id,
                item_id=direct_item.id,
                type="out",
                quantity=qty_sold,
                note=f"'{product.name}' sotildi ({qty_sold:g} dona). Qoldiq: {new_qty:.0f} {direct_item.unit}",
                created_at=now,
            ))
            continue

        # 2) Ingredient (retsept bo'yicha)
        recipes = db.scalars(
            select(models.ProductRecipe).where(models.ProductRecipe.product_id == product_id)
        ).all()
        for recipe in recipes:
            inv_item = db.get(models.InventoryItem, recipe.inventory_item_id)
            if inv_item:
                deduct = float(recipe.quantity) * qty_sold
                old_qty = float(inv_item.quantity)
                new_qty = max(0, old_qty - deduct)
                inv_item.quantity = new_qty
                db.add(models.InventoryTransaction(
                    venue_id=venue_id,
                    item_id=inv_item.id,
                    type="out",
                    quantity=deduct,
                    note=f"'{product.name}' ({qty_sold:g} dona) uchun sarflandi. Qoldiq: {new_qty:.3f} {inv_item.unit}",
                    created_at=now,
                ))


def order_items_text(items: list) -> str:
    """Max 5 ta mahsulot nomini qaytaradi."""
    lines = []
    for i, item in enumerate(items):
        if i >= 5:
            lines.append(f"  …va yana {len(items)-5} ta")
            break
        lines.append(f"  {i+1}. {item.product_name} × {item.quantity:g}")
    return "\n".join(lines)


