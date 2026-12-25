"""Shared helper functions used across routers."""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, outbox, schemas
from .db import SessionLocal
from .settings import settings

logger = logging.getLogger(__name__)


def now_utc() -> datetime:
    return datetime.now(tz=timezone.utc)


def start_of_today_utc() -> datetime:
    now = now_utc()
    return datetime(year=now.year, month=now.month, day=now.day, tzinfo=timezone.utc)


LOCAL_TZ = timezone(timedelta(hours=5))  # O'zbekiston: UTC+5, yozgi vaqt yo'q


def local_day_range(start: date, end: date | None = None) -> tuple[datetime, datetime]:
    """Mahalliy sana(lar)ni [boshlanish, tugash) vaqt oralig'iga aylantiradi."""
    begin = datetime(start.year, start.month, start.day, tzinfo=LOCAL_TZ)
    last = end or start
    return begin, datetime(last.year, last.month, last.day, tzinfo=LOCAL_TZ) + timedelta(days=1)


def normalize_phone(raw: str) -> str:
    digits = raw.replace("+", "").replace(" ", "").replace("-", "")
    if digits.startswith("998") and len(digits) == 12:
        return "+" + digits
    if len(digits) == 9:
        return "+998" + digits
    return "+998" + digits[-9:]


def clean_phone(raw: str | None) -> str | None:
    """Foydalanuvchi kiritgan raqam: +998 va 9 ta raqam, bo'sh bo'lsa None."""
    digits = "".join(c for c in raw or "" if c.isdigit())
    if digits in ("", "998"):
        return None
    if len(digits) != 9 and not (len(digits) == 12 and digits.startswith("998")):
        raise HTTPException(status_code=400, detail="Telefon raqamda +998 dan keyin 9 ta raqam bo'lishi kerak")
    return "+998" + digits[-9:]


def phone_owner(db: Session, phone: str, except_id: int | None = None) -> models.User | None:
    """Shu raqam bilan kiradigan foydalanuvchi (eski yozuvlarda +998 yo'q)."""
    return db.scalar(select(models.User).where(
        models.User.phone.in_([phone, phone.removeprefix("+998")]), models.User.id != (except_id or 0),
    ).order_by(models.User.id))


def require_venue_access(user: schemas.User, venue_id: int) -> None:
    if user.role == "owner":
        return
    if user.venueId != venue_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden for this venue")


def require_admin_or_owner(user: schemas.User) -> None:
    if user.role not in ("owner", "admin", "kassir", "shop_admin", "shop_kassir", "warehouse_manager"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")


def venue_to_schema(db: Session, v: models.Venue, viewer: schemas.User) -> schemas.Venue:
    """Bot tokeni maxfiy: faqat owner'ga qaytariladi."""
    admin_name = None
    if v.admin_id:
        admin = db.get(models.User, v.admin_id)
        admin_name = (admin.name or admin.username) if admin else None
    return schemas.Venue(
        id=v.id,
        name=v.name,
        vertical=getattr(v, "vertical", "horeca"),
        type=v.type,
        logoUrl=v.logo_url,
        address=v.address,
        phone=v.phone,
        email=v.email,
        inn=getattr(v, "inn", None),
        region=getattr(v, "region", None),
        district=getattr(v, "district", None),
        mahalla=getattr(v, "mahalla", None),
        instagram=v.instagram,
        telegram=v.telegram,
        facebook=v.facebook,
        telegramBotToken=v.telegram_bot_token if viewer.role == "owner" else None,
        latitude=float(v.latitude) if v.latitude is not None else None,
        longitude=float(v.longitude) if v.longitude is not None else None,
        adminId=v.admin_id,
        adminName=admin_name,
        createdAt=v.created_at,
    )


def user_to_schema(db: Session, u: models.User) -> schemas.User:
    venue_name = None
    if u.venue_id:
        venue = db.get(models.Venue, u.venue_id)
        venue_name = venue.name if venue else None
    return schemas.User(
        id=u.id,
        username=u.username,
        name=u.name,
        phone=u.phone,
        role=u.role,  # type: ignore[arg-type]
        venueId=u.venue_id,
        venueName=venue_name,
        createdAt=u.created_at,
    )


def product_to_schema(p: models.Product) -> schemas.Product:
    return schemas.Product(
        id=p.id,
        venueId=p.venue_id,
        name=p.name,
        price=float(p.price),
        costPrice=float(p.cost_price) if p.cost_price else 0,
        category=p.category,
        description=p.description,
        imageUrl=p.image_url,
        barcode=p.barcode,
        stock=float(p.stock) if p.stock is not None else None,
        unit=p.unit or "dona",
        packUnit=p.pack_unit,
        packSize=float(p.pack_size) if p.pack_size else 1,
        packPrice=float(p.pack_price) if p.pack_price else None,
        expiryDate=str(p.expiry_date) if p.expiry_date else None,
        isScale=getattr(p, "is_scale", False) or False,
        manufacturer=p.manufacturer,
        country=p.country,
        productionDate=str(p.production_date) if p.production_date else None,
        lotNumber=p.lot_number,
        isAvailable=p.is_available,
        createdAt=p.created_at,
    )


def room_to_schema(r: models.Room) -> schemas.Room:
    return schemas.Room(
        id=r.id,
        venueId=r.venue_id,
        name=r.name,
        description=r.description,
        isActive=r.is_active,
        createdAt=r.created_at,
    )


def table_to_schema(t: models.Table) -> schemas.Table:
    return schemas.Table(
        id=t.id,
        venueId=t.venue_id,
        roomId=t.room_id,
        number=t.number,
        name=t.name,
        capacity=t.capacity,
        isActive=t.is_active,
        createdAt=t.created_at,
    )


def booking_to_schema(b: models.RoomBooking) -> schemas.RoomBooking:
    return schemas.RoomBooking(
        id=b.id,
        venueId=b.venue_id,
        roomId=b.room_id,
        tableId=b.table_id,
        customerName=b.customer_name,
        customerPhone=b.customer_phone,
        startAt=b.start_at,
        endAt=b.end_at,
        notes=b.notes,
        status=b.status,  # type: ignore[arg-type]
        createdAt=b.created_at,
    )


def order_item_to_open_item(i: models.OrderItem) -> schemas.OpenOrderItem:
    return schemas.OpenOrderItem(
        id=i.id,
        productId=i.product_id,
        productName=i.product_name,
        quantity=i.quantity,
        unitPrice=float(i.unit_price),
        discountPct=float(i.discount_pct),
        total=float(i.total),
        batchNumber=i.batch_number,
        itemStatus=i.item_status,
    )


def tg_send(bot_token: str, method: str, payload: dict) -> dict:
    """Telegram Bot API'ga so'rov yuborish."""
    import requests
    try:
        r = requests.post(
            f"https://api.telegram.org/bot{bot_token}/{method}",
            json=payload,
            timeout=10,
        )
        return r.json()
    except Exception as e:
        # Xato matnidagi URL ichida token bo'ladi
        return {"ok": False, "error": str(e).replace(bot_token, "***")}


def tg_post(bot_token: str, payload: dict, method: str = "sendMessage") -> None:
    """Javobi kerak bo'lmagan Telegram so'rovi: orqa fonda yuboriladi, chaqiruvchi kutmaydi."""
    outbox.submit((bot_token, payload.get("chat_id")), _tg_deliver, bot_token, method, payload)


def _tg_deliver(bot_token: str, method: str, payload: dict) -> None:
    result = tg_send(bot_token, method, payload)
    if not result.get("ok"):
        logger.warning("Telegram %s yuborilmadi: %s", method, result.get("description") or result.get("error"))


def send_push_notification(db: Session, venue_id: int, title: str, body: str, url: str = "/") -> None:
    """Berilgan venue uchun barcha obuna bo'lgan adminlarga push xabar yuborish."""
    if not settings.VAPID_PUBLIC_KEY:
        return  # VAPID kalitlar sozlanmagan
    try:
        import pywebpush  # noqa: F401 — o'rnatilmagan bo'lsa jim qaytiladi
        import json as _json
        import os as _os
    except ImportError:
        return

    # PEM faylga yo'l (pywebpush fayl yo'lini kutadi)
    pem_file = _os.path.join(_os.path.dirname(_os.path.dirname(__file__)), "vapid_private.pem")
    if not _os.path.exists(pem_file):
        return

    # Venue admin/owner foydalanuvchilari
    user_ids = [u.id for u in db.scalars(
        select(models.User).where(
            models.User.venue_id == venue_id,
            models.User.role.in_(["admin", "owner"]),
        )
    ).all()]
    if not user_ids:
        return
    subscriptions = db.scalars(
        select(models.PushSubscription).where(models.PushSubscription.user_id.in_(user_ids))
    ).all()

    payload = _json.dumps({"title": title, "body": body, "url": url, "icon": "/favicon.png"})
    for sub in subscriptions:
        info = {"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}}
        outbox.submit(sub.endpoint, _push_deliver, sub.id, info, payload, pem_file)


def _push_deliver(sub_id: int, subscription: dict, payload: str, pem_file: str) -> None:
    from pywebpush import webpush, WebPushException

    try:
        webpush(
            subscription_info=subscription,
            data=payload,
            vapid_private_key=pem_file,
            vapid_claims={"sub": f"mailto:{settings.VAPID_EMAIL}"},
            timeout=10,
        )
    except WebPushException as e:
        # 410 — obuna eskirgan, o'chirish kerak
        if e.response is None or e.response.status_code not in (404, 410):
            return
        with SessionLocal() as db:
            sub = db.get(models.PushSubscription, sub_id)
            if sub:
                db.delete(sub)
                db.commit()


def send_telegram_notification(db: Session, venue_id: int, title: str, body: str) -> None:
    """Admin/owner foydalanuvchilarga Telegram orqali xabar yuborish."""
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        return
    admins = db.scalars(
        select(models.User).where(
            models.User.venue_id == venue_id,
            models.User.role.in_(["admin", "owner"]),
        )
    ).all()
    for admin in admins:
        link = db.scalar(
            select(models.UserTelegram).where(models.UserTelegram.user_id == admin.id)
        )
        if link:
            tg_post(venue.telegram_bot_token, {
                "chat_id": link.chat_id,
                "text": f"🏪 *{venue.name}*\n\n💰 *{title}*\n{body}",
                "parse_mode": "Markdown",
            })


# ---------------------------------------------------------------------------
# WebSocket broadcast helpers
# ---------------------------------------------------------------------------

async def ws_broadcast(venue_id: int, room: str, event: str, data: dict[str, Any] | None = None) -> None:
    """WebSocket xabar yuborish (xavfsiz — ulanish bo'lmasa xato bermaydi)."""
    try:
        from .websocket_manager import manager
        await manager.broadcast(venue_id, room, {"event": event, "data": data or {}})
    except Exception as e:
        logger.debug("WS broadcast failed: %s", e)


async def ws_broadcast_all(venue_id: int, event: str, data: dict[str, Any] | None = None) -> None:
    """Barcha xonalarga WebSocket xabar yuborish."""
    try:
        from .websocket_manager import manager
        await manager.broadcast_all(venue_id, {"event": event, "data": data or {}})
    except Exception as e:
        logger.debug("WS broadcast_all failed: %s", e)


async def ws_notify_role(venue_id: int, role: str, event: str, data: dict[str, Any] | None = None) -> None:
    """Ma'lum roldagi foydalanuvchilarga xabar yuborish."""
    try:
        from .websocket_manager import manager
        await manager.send_to_role(venue_id, role, {"event": event, "data": data or {}})
    except Exception as e:
        logger.debug("WS notify_role failed: %s", e)


def exact(value) -> str:
    """Yig'indining to'liq o'nlik yozuvi: float 15-16 raqamdan keyingisini yo'qotadi, bu yo'qotmaydi."""
    text = format(Decimal(value).quantize(Decimal("0.0000001"), ROUND_HALF_UP), "f")
    return text.rstrip("0").rstrip(".") if "." in text else text
