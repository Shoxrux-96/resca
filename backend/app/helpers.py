"""Shared helper functions used across routers."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .settings import settings

logger = logging.getLogger(__name__)


def now_utc() -> datetime:
    return datetime.now(tz=timezone.utc)


def start_of_today_utc() -> datetime:
    now = now_utc()
    return datetime(year=now.year, month=now.month, day=now.day, tzinfo=timezone.utc)


def normalize_phone(raw: str) -> str:
    digits = raw.replace("+", "").replace(" ", "").replace("-", "")
    if digits.startswith("998") and len(digits) == 12:
        return "+" + digits
    if len(digits) == 9:
        return "+998" + digits
    return "+998" + digits[-9:]


def require_venue_access(user: schemas.User, venue_id: int) -> None:
    if user.role == "owner":
        return
    if user.venueId != venue_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden for this venue")


def require_admin_or_owner(user: schemas.User) -> None:
    if user.role not in ("owner", "admin", "kassir", "shop_admin", "shop_kassir", "warehouse_manager"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")


def venue_to_schema(db: Session, v: models.Venue) -> schemas.Venue:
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
        telegramBotToken=v.telegram_bot_token,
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
        costPrice=float(getattr(p, "cost_price", 0) or 0),
        category=p.category,
        description=p.description,
        imageUrl=p.image_url,
        barcode=getattr(p, "barcode", None),
        stock=p.stock,
        unit=getattr(p, "unit", "dona") or "dona",
        packUnit=getattr(p, "pack_unit", None),
        packSize=float(getattr(p, "pack_size", 1) or 1),
        expiryDate=str(p.expiry_date) if getattr(p, "expiry_date", None) else None,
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
        return {"ok": False, "error": str(e)}


def send_push_notification(db: Session, venue_id: int, title: str, body: str, url: str = "/") -> None:
    """Berilgan venue uchun barcha obuna bo'lgan adminlarga push xabar yuborish."""
    if not settings.VAPID_PUBLIC_KEY:
        return  # VAPID kalitlar sozlanmagan
    try:
        from pywebpush import webpush, WebPushException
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
    failed_endpoints = []
    for sub in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=payload,
                vapid_private_key=pem_file,
                vapid_claims={"sub": f"mailto:{settings.VAPID_EMAIL}"},
            )
        except WebPushException as e:
            # 410 — obuna eskirgan, o'chirish kerak
            if e.response is not None and e.response.status_code in (404, 410):
                failed_endpoints.append(sub.id)
        except Exception:
            pass

    # Eskirgan obunalarni o'chirish
    for sub_id in failed_endpoints:
        s = db.get(models.PushSubscription, sub_id)
        if s:
            db.delete(s)
    if failed_endpoints:
        db.flush()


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
            tg_send(
                venue.telegram_bot_token,
                "sendMessage",
                {
                    "chat_id": link.chat_id,
                    "text": f"🏪 *{venue.name}*\n\n💰 *{title}*\n{body}",
                    "parse_mode": "Markdown",
                },
            )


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
