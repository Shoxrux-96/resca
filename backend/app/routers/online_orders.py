"""Router: Online Orders"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas, stock
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import money_text, require_venue_access, send_push_notification
from .customer_orders import tell_customer
from .settings import require_setting_enabled

router = APIRouter(tags=["Online Orders"])


MANAGERS = ("admin", "owner")
FRONT = ("kassir", "dastavkachi", *MANAGERS)  # mijoz bilan ishlaydiganlar
CHANGES = {
    ("new", "accepted"): FRONT,
    ("new", "cancelled"): FRONT,
    ("accepted", "preparing"): FRONT,
    ("preparing", "ready"): ("oshpaz", "kassir", *MANAGERS),
    ("ready", "delivering"): FRONT,
    ("ready", "delivered"): FRONT,  # olib ketish
    ("delivering", "delivered"): FRONT,
    # Qabul qilingani bekor bo'lsa, savdo yopiladi va masalliqlar omborga qaytadi
    ("accepted", "cancelled"): MANAGERS,
    ("preparing", "cancelled"): MANAGERS,
    ("ready", "cancelled"): MANAGERS,
    ("delivering", "cancelled"): MANAGERS,
}


def _courier_sees(user_id: int):
    """Yangi, o'zi qabul qilgan yoki olgan va egasiz tayyor yetkazishlar."""
    o = models.OnlineOrder
    return or_(o.status == "new", o.courier_id == user_id, and_(o.courier_id.is_(None), or_(
        o.accepted_by == user_id, and_(o.status == "ready", o.delivery_type == "delivery"))))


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
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.OnlineOrder]:
    require_venue_access(current_user, venueId)
    if current_user.role != "public":
        require_setting_enabled(db, venueId, "onlineOrdersEnabled")
    q = select(models.OnlineOrder).where(models.OnlineOrder.venue_id == venueId)

    if current_user.role == "dastavkachi":
        q = q.where(_courier_sees(current_user.id))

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
    orders = page.rows(db, q.order_by(models.OnlineOrder.id.desc()), most=200)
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
    # Qulf: ikki hodim bir vaqtda bossa, savdo ikki marta ochilmasin
    o = db.scalar(select(models.OnlineOrder).where(
        models.OnlineOrder.id == orderId, models.OnlineOrder.venue_id == venueId).with_for_update())
    if not o:
        raise HTTPException(status_code=404, detail=tr("Buyurtma topilmadi"))

    role, new_status = current_user.role, payload.status
    allowed = role in CHANGES.get((o.status, new_status), ())
    if o.status == "ready" and new_status in ("delivering", "delivered"):
        allowed = allowed and new_status == ("delivering" if o.delivery_type == "delivery" else "delivered")
    if not allowed:
        raise HTTPException(status_code=403, detail=tr("Holatni '{0}' dan '{1}' ga o'zgartirish mumkin emas", o.status, new_status))
    if role == "dastavkachi" and o.status != "new" and not db.scalar(
            select(models.OnlineOrder.id).where(models.OnlineOrder.id == o.id, _courier_sees(current_user.id))):
        raise HTTPException(status_code=403, detail=tr("Bu buyurtmani boshqa hodim olgan"))

    if new_status == "accepted":
        o.accepted_by = current_user.id
        if o.pos_order_id is None:
            o.pos_order_id = create_pos_order_from_online_order(db, venueId, o)
    # Oshpaz va kuryer faqat o'zi ishni olganda yoziladi, aks holda buyurtma ularning ro'yxatidan yo'qoladi
    if role == "oshpaz" and o.chef_id is None:
        o.chef_id = current_user.id
    if role == "dastavkachi" and new_status == "delivering":
        o.courier_id = current_user.id
    if new_status in ("delivered", "cancelled"):
        _close_sale(db, o, None if new_status == "cancelled" else payload.paymentType, current_user)

    o.status = new_status
    db.flush()
    db.refresh(o)
    result = online_order_to_schema(db, o)
    if new_status != "preparing":  # "qabul qilindi"dan keyin darrov keladi: mijozga ikki xabar bormasin
        tell_customer(db, o)
    if new_status == "preparing":
        send_push_notification(db, venueId, title=tr("Yangi onlayn buyurtma № {0}", o.id), url="/oshpaz/orders", roles=("oshpaz",),
                               body=", ".join(f"{i.name} x{i.quantity:g}" for i in result.items))
    if new_status == "ready":
        delivery = o.delivery_type == "delivery"
        send_push_notification(db, venueId, title=tr("Yetkazishga tayyor: № {0}" if delivery else "Olib ketishga tayyor: № {0}", o.id),
                               body=tr("{0}, {1} so'm", (o.customer_address or tr("Xaritadagi manzil")) if delivery else o.customer_name, money_text(o.total_amount)),
                               url="/dastavkachi/orders" if delivery else "/admin/online-orders", roles=("dastavkachi",) if delivery else ("kassir",))
    return result


def _close_sale(db: Session, o: models.OnlineOrder, payment_type: str | None, user: schemas.User) -> None:
    """Topshirilganda pul olingan hisoblanadi; payment_type yo'q bo'lsa, savdo bekor qilinadi."""
    sale = db.get(models.Order, o.pos_order_id, with_for_update=True) if o.pos_order_id else None
    if not sale or sale.status not in ("open", "preparing", "ready"):
        return  # kassada allaqachon yopilgan
    if payment_type:
        sale.payment_type = payment_type
        sale.cashier_id, sale.cashier_name = user.id, user.name or user.phone  # pulni kim olgani
        sale.status = "completed"
        sale.created_at = datetime.now(timezone.utc)  # tushum pul olingan kunga yoziladi
    else:
        sale.status = "cancelled"
        stock.return_to_stock(db, sale)


def online_order_to_schema(db: Session, o: models.OnlineOrder) -> schemas.OnlineOrder:
    items = []
    try:
        items = json.loads(o.items_json or "[]")
    except Exception:
        items = []
    accepted_name = None
    if o.accepted_by:
        u = db.get(models.User, o.accepted_by)
        accepted_name = (u.name or u.phone) if u else None
    courier_name = None
    if o.courier_id:
        u = db.get(models.User, o.courier_id)
        courier_name = (u.name or u.phone) if u else None
    return schemas.OnlineOrder(
        id=o.id,
        venueId=o.venue_id,
        customerName=o.customer_name,
        customerPhone=o.customer_phone,
        customerAddress=o.customer_address,
        # Brauzer mijozining UUID si uning tarixini ochadigan kalit: hodimlarga ko'rsatilmaydi
        telegramUserId=o.telegram_user_id if (o.telegram_user_id or "").isdigit() else None,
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
        waiter_closed=True,  # ofitsiant yopishini kutmaydi: to'lov topshirilganda yopiladi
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
            total=item.get("total", float(item.get("price", 0)) * float(item.get("quantity", 0))),
        ))

    db.flush()
    db.refresh(order)

    # Inventarni real-time kamaytirish (oshxona buyurtmani qabul qilganda)
    order_items = db.scalars(
        select(models.OrderItem).where(models.OrderItem.order_id == order.id)
    ).all()
    stock.deduct_on_sale(db, venue_id, order.id, order_items)

    return order.id


