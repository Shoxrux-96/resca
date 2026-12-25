"""Router: Online Orders"""
from __future__ import annotations

import json
from typing import Optional

from fastapi import Depends, HTTPException, status
from sqlalchemy import select, or_
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import require_venue_access
from .orders import deduct_inventory_on_sale
from .settings import require_setting_enabled

router = APIRouter(tags=["Online Orders"])


@router.get(
    "/api/venues/{venueId}/online-orders",
    response_model=list[schemas.OnlineOrder],
    tags=["online-orders"],
    summary="Online buyurtmalar ro'yxati",
    description="Korxonaga kelgan barcha online buyurtmalar: holat, mijoz, summa, mahsulotlar. status bo'yicha filtrlash.",
)
async def list_online_orders(
    venueId: int,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.OnlineOrder]:
    require_venue_access(current_user, venueId)
    if current_user.role != "public":
        require_setting_enabled(db, venueId, "onlineOrdersEnabled")
    q = select(models.OnlineOrder).where(models.OnlineOrder.venue_id == venueId)

    # Dastavkachi faqat o'zi qabul qilgan va yangi buyurtmalarni ko'radi
    if current_user.role == "dastavkachi":
        q = q.where(
            or_(
                models.OnlineOrder.status == "new",
                models.OnlineOrder.accepted_by == current_user.id,
            )
        )

    # Oshpaz faqat o'ziga biriktirilgan yoki biriktirilmagan buyurtmalarni ko'radi
    if current_user.role == "oshpaz":
        q = q.where(
            or_(
                models.OnlineOrder.chef_id == current_user.id,
                models.OnlineOrder.chef_id.is_(None),
            )
        )

    if status_filter and status_filter != "all":
        q = q.where(models.OnlineOrder.status == status_filter)
    q = q.order_by(models.OnlineOrder.id.desc()).limit(200)
    orders = db.scalars(q).all()
    return [online_order_to_schema(db, o) for o in orders]


@router.patch(
    "/api/venues/{venueId}/online-orders/{orderId}/status",
    response_model=schemas.OnlineOrder,
    tags=["online-orders"],
    summary="Online buyurtma holatini yangilash",
    description="Online buyurtma holatini yangilash: pending → confirmed → preparing → ready → delivered / cancelled.",
)
async def update_online_order_status(
    venueId: int,
    orderId: int,
    payload: schemas.OnlineOrderStatusUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.OnlineOrder:
    require_venue_access(current_user, venueId)
    if current_user.role != "public":
        require_setting_enabled(db, venueId, "onlineOrdersEnabled")
    o = db.get(models.OnlineOrder, orderId)
    if not o or o.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Online order not found")

    role = current_user.role
    new_status = payload.status
    current_status = o.status

    # Ruxsat etilgan status o'tishlarini tekshirish
    allowed = False

    # Dastavkachi/admin/owner: new → accepted, new → cancelled
    if current_status == "new" and new_status in ("accepted", "cancelled"):
        if role in ("dastavkachi", "admin", "owner"):
            allowed = True

    # Dastavkachi/admin/owner: accepted → preparing
    if current_status == "accepted" and new_status == "preparing":
        if role in ("dastavkachi", "admin", "owner"):
            allowed = True

    # Oshpaz/admin/owner: preparing → ready
    if current_status == "preparing" and new_status == "ready":
        if role in ("oshpaz", "admin", "owner"):
            allowed = True

    # Dastavkachi/admin/owner: ready → delivering (delivery), ready → delivered (pickup)
    if current_status == "ready" and new_status == "delivering" and o.delivery_type == "delivery":
        if role in ("dastavkachi", "admin", "owner"):
            allowed = True
    if current_status == "ready" and new_status == "delivered" and o.delivery_type == "pickup":
        if role in ("dastavkachi", "admin", "owner"):
            allowed = True

    # Dastavkachi/admin/owner: delivering → delivered
    if current_status == "delivering" and new_status == "delivered":
        if role in ("dastavkachi", "admin", "owner"):
            allowed = True

    if not allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Holatni '{current_status}' dan '{new_status}' ga o'zgartirish mumkin emas",
        )

    # Birinchi qabul qilganni belgilash
    if new_status == "accepted" and o.accepted_by is None:
        o.accepted_by = current_user.id
        if o.pos_order_id is None:
            pos_order_id = create_pos_order_from_online_order(db, venueId, o)
            if pos_order_id is not None:
                o.pos_order_id = pos_order_id

    # Oshpazni belgilash (preparing holatida)
    if new_status == "preparing" and o.chef_id is None:
        o.chef_id = current_user.id

    # Kuryerni belgilash
    if new_status == "delivering" and o.courier_id is None:
        o.courier_id = current_user.id

    o.status = new_status
    db.flush()
    db.refresh(o)
    return online_order_to_schema(db, o)


# Public — onlayn menyu (cafe nomi orqali) — Telegram WebApp dan ham olinadi
# Allaqachon mavjud /api/public/menu/by-name/{venueName} endpoint


# ============================================================================
# TELEGRAM BOT WEBHOOK
# ============================================================================



def online_order_to_schema(db: Session, o: models.OnlineOrder) -> schemas.OnlineOrder:
    items = []
    try:
        items = json.loads(o.items_json or "[]")
    except Exception:
        items = []
    accepted_name = None
    if o.accepted_by:
        u = db.get(models.User, o.accepted_by)
        accepted_name = (u.name or u.username) if u else None
    courier_name = None
    if o.courier_id:
        u = db.get(models.User, o.courier_id)
        courier_name = (u.name or u.username) if u else None
    return schemas.OnlineOrder(
        id=o.id,
        venueId=o.venue_id,
        customerName=o.customer_name,
        customerPhone=o.customer_phone,
        customerAddress=o.customer_address,
        telegramUserId=o.telegram_user_id,
        telegramUsername=o.telegram_username,
        items=[schemas.OnlineOrderItem(**it) for it in items],
        totalAmount=float(o.total_amount),
        status=o.status,  # type: ignore[arg-type]
        notes=o.notes,
        deliveryType=o.delivery_type,  # type: ignore[arg-type]
        latitude=float(o.latitude) if o.latitude is not None else None,
        longitude=float(o.longitude) if o.longitude is not None else None,
        acceptedBy=o.accepted_by,
        acceptedByName=accepted_name,
        courierId=o.courier_id,
        courierName=courier_name,
        posOrderId=o.pos_order_id,
        createdAt=o.created_at,
        updatedAt=o.updated_at,
    )


def create_pos_order_from_online_order(db: Session, venue_id: int, oo: models.OnlineOrder) -> int | None:
    """Onlayn buyurtma qabul qilinganda ochiq (kutuvchi) POS order yaratadi.
    Inventar kamaytirish kassir to'lovni amalga oshirganda `pay_open_order` da bajariladi."""
    try:
        items_data = json.loads(oo.items_json or "[]")
    except Exception:
        items_data = []
    if not items_data:
        return None

    total_amount = float(oo.total_amount)
    order = models.Order(
        venue_id=venue_id,
        customer_id=None,
        waiter_id=oo.accepted_by,
        total_amount=total_amount,
        payment_type="cash",
        status="open",
        source="online",
        notes=f"Onlayn buyurtma #{oo.id} — {oo.customer_name}",
        created_at=oo.created_at,
    )
    db.add(order)
    db.flush()

    for item in items_data:
        db.add(models.OrderItem(
            order_id=order.id,
            product_id=item.get("productId", 0),
            product_name=item.get("name", ""),
            quantity=item.get("quantity", 0),
            unit_price=item.get("price", 0),
            discount_pct=0,
            total=float(item.get("price", 0)) * int(item.get("quantity", 0)),
        ))

    db.flush()
    db.refresh(order)

    # Inventarni real-time kamaytirish (oshxona buyurtmani qabul qilganda)
    order_items = db.scalars(
        select(models.OrderItem).where(models.OrderItem.order_id == order.id)
    ).all()
    deduct_inventory_on_sale(db, venue_id, order_items)

    return order.id


