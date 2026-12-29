"""Shared helper functions used across routers."""
from __future__ import annotations

import hashlib
import hmac
import html
import json
import logging
import time
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qsl

from fastapi import HTTPException, status
from sqlalchemy import event, select
from sqlalchemy.orm import Session

from .i18n import to, tr
from . import fcm, models, outbox, schemas
from .db import SessionLocal
from .settings import settings

logger = logging.getLogger(__name__)


def now_utc() -> datetime:
    return datetime.now(tz=timezone.utc)


LOCAL_TZ = timezone(timedelta(hours=5))  # O'zbekiston: UTC+5, yozgi vaqt yo'q
SOLD = ("completed", "debt")  # tushumga kiradigan savdolar: ochiq va bekor qilingani kirmaydi
IS_SALE = models.Order.return_of_id.is_(None)  # savdolar SONI uchun: vozvrat summani kamaytiradi, lekin savdo emas


def now_local() -> datetime:
    return datetime.now(LOCAL_TZ)


def start_of_today() -> datetime:
    """Mahalliy kun boshi: kechasi 00:00-05:00 dagi savdo ham o'z kuniga tushadi."""
    return now_local().replace(hour=0, minute=0, second=0, microsecond=0)


def period_start(period: str) -> datetime | None:
    """day|month|year boshlanishi (mahalliy vaqtda); boshqasi (all) uchun cheklov yo'q."""
    today = start_of_today()
    return {"day": today, "month": today.replace(day=1), "year": today.replace(month=1, day=1)}.get(period)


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
        raise HTTPException(status_code=400, detail=tr("Telefon raqamda +998 dan keyin 9 ta raqam bo'lishi kerak"))
    return "+998" + digits[-9:]


def phone_owner(db: Session, phone: str, except_id: int | None = None) -> models.User | None:
    """Shu raqam bilan kiradigan foydalanuvchi (eski yozuvlarda +998 yo'q)."""
    return db.scalar(select(models.User).where(
        models.User.phone.in_([phone, phone.removeprefix("+998")]), models.User.id != (except_id or 0),
    ).order_by(models.User.id))


def login_phone(db: Session, raw: str | None, except_id: int | None = None) -> str:
    """Hodimning logini: telefon raqami. Majburiy va tizimda takrorlanmaydi."""
    phone = clean_phone(raw)
    if not phone:
        raise HTTPException(status_code=422, detail=tr("Telefon raqamini yozing: u tizimga kirish logini"))
    if phone_owner(db, phone, except_id):
        raise HTTPException(status_code=409, detail=tr("Bu telefon raqam tizimda boshqa foydalanuvchiga tegishli"))
    return phone


def require_venue_access(user: schemas.User, venue_id: int) -> None:
    if user.role == "owner":
        return
    if user.venueId != venue_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=tr("Bu korxona ma'lumotlari sizga ochiq emas"))


def require_admin_or_owner(user: schemas.User) -> None:
    if user.role not in ("owner", "admin", "kassir", "shop_admin", "shop_kassir", "warehouse_manager"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=tr("Bu amal uchun sizda ruxsat yo'q"))


def require_manager(user: schemas.User) -> None:
    """Hodim akkauntlari: kassir va omborchi o'ziga yoki boshqaga admin huquqi bera olmasin."""
    if user.role not in ("owner", "admin", "shop_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=tr("Hodimlarni faqat admin boshqaradi"))


def venue_to_schema(db: Session, v: models.Venue, viewer: schemas.User) -> schemas.Venue:
    """Bot tokeni maxfiy: faqat owner'ga qaytariladi."""
    admin_name = None
    if v.admin_id:
        admin = db.get(models.User, v.admin_id)
        admin_name = (admin.name or admin.phone) if admin else None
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
        name=u.name,
        phone=u.phone,
        role=u.role,  # type: ignore[arg-type]
        venueId=u.venue_id,
        venueName=venue_name,
        createdAt=u.created_at,
        language=u.language,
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
        sentAt=i.sent_at,
    )


def tg_send(bot_token: str, method: str, payload: dict) -> dict:
    """Telegram Bot API'ga so'rov yuborish."""
    import requests
    try:
        r = requests.post(
            f"{settings.TELEGRAM_API_URL}/bot{bot_token}/{method}",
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


def tg_post_after_commit(db: Session, bot_token: str, payload: dict) -> None:
    """Xabar faqat o'zgarish bazaga yozilgach ketadi: amal bekor bo'lsa, mijozga yolg'on xabar bormaydi."""
    event.listen(db, "after_commit", lambda _session: tg_post(bot_token, payload), once=True)


def _tg_deliver(bot_token: str, method: str, payload: dict) -> None:
    result = tg_send(bot_token, method, payload)
    if not result.get("ok"):
        logger.warning("Telegram %s yuborilmadi: %s", method, result.get("description") or result.get("error"))


# Yangi buyurtma va savdo xabarini oladiganlar
NOTIFIED_ROLES = ("admin", "owner", "shop_admin", "shop_kassir")


def send_push_notification(db: Session, venue_id: int, title: str, body: str, url: str = "/", roles: tuple[str, ...] = NOTIFIED_ROLES,
                           user_id: int | None = None) -> None:
    """Shu korxonadagi berilgan rollarning (yoki bitta hodimning) brauzer va telefonlariga xabar. O'zgarish bazaga yozilgach ketadi."""
    pem = Path(__file__).resolve().parent.parent / "vapid_private.pem"  # pywebpush fayl yo'lini kutadi
    web, mobile = bool(settings.VAPID_PUBLIC_KEY) and pem.exists(), fcm.enabled()
    if not (web or mobile):
        return
    subscriptions = db.execute(
        select(models.PushSubscription, models.User.language).join(models.User, models.User.id == models.PushSubscription.user_id)
        .where(models.User.venue_id == venue_id, models.User.id == user_id if user_id else models.User.role.in_(roles))
    ).all()
    jobs: list[tuple] = []
    for sub, lang in subscriptions:  # har kimga o'z tilida
        head, main = to(title, lang), to(body, lang)
        if sub.endpoint.startswith(fcm.PREFIX):
            if mobile:
                jobs.append((sub.endpoint, _mobile_deliver, sub.id, sub.endpoint.removeprefix(fcm.PREFIX), head, main, url))
        elif web:
            info = {"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}}
            payload = json.dumps({"title": head, "body": main, "url": url, "icon": "/favicon.png"})
            jobs.append((sub.endpoint, _push_deliver, sub.id, info, payload, str(pem)))
    if jobs:
        event.listen(db, "after_commit", lambda _session: [outbox.submit(*job) for job in jobs], once=True)


def _drop_subscription(sub_id: int) -> None:
    with SessionLocal() as db:
        sub = db.get(models.PushSubscription, sub_id)
        if sub:
            db.delete(sub)
            db.commit()


def _mobile_deliver(sub_id: int, device: str, title: str, body: str, url: str) -> None:
    if not fcm.send(device, title, body, url):
        _drop_subscription(sub_id)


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
        _drop_subscription(sub_id)


def send_telegram_notification(db: Session, venue_id: int, title: str, body: str, roles: tuple[str, ...] = NOTIFIED_ROLES) -> None:
    """Berilgan rollarga (odatda admin va do'kon kassiriga) Telegram orqali xabar yuborish."""
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        return
    admins = db.scalars(
        select(models.User).where(
            models.User.venue_id == venue_id,
            models.User.role.in_(roles),
        )
    ).all()
    for admin in admins:
        link = db.scalar(
            select(models.UserTelegram).where(models.UserTelegram.user_id == admin.id)
        )
        if link:
            # Mijoz yozgan matnda _ yoki * bo'lsa, Markdown xabarni buzib, yuborilmay qolardi
            tg_post_after_commit(db, venue.telegram_bot_token, {
                "chat_id": link.chat_id,
                "text": f"🏪 <b>{html.escape(venue.name, quote=False)}</b>\n\n<b>{html.escape(to(title, admin.language), quote=False)}</b>\n{html.escape(to(body, admin.language), quote=False)}",
                "parse_mode": "HTML",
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


def money_text(value) -> str:
    return f"{float(value):,.2f}".removesuffix(".00").replace(",", " ")


def exact(value) -> str:
    """Yig'indining to'liq o'nlik yozuvi: float 15-16 raqamdan keyingisini yo'qotadi, bu yo'qotmaydi."""
    text = format(Decimal(value).quantize(Decimal("0.0000001"), ROUND_HALF_UP), "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def verified_telegram_user(init_data: str, bot_token: str | None) -> str | None:
    """Telegram WebApp yuborgan initData imzosini tekshiradi va foydalanuvchi ID sini qaytaradi.

    https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
    """
    if not init_data or not bot_token:
        return None
    try:
        fields = dict(parse_qsl(init_data, keep_blank_values=True, strict_parsing=True))
        signature = fields.pop("hash")
        secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
        expected = hmac.new(secret, "\n".join(f"{k}={fields[k]}" for k in sorted(fields)).encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature) or time.time() - int(fields["auth_date"]) > 86_400:
            return None
        return str(int(json.loads(fields["user"])["id"]))
    except (KeyError, TypeError, ValueError):
        return None


def customer_names(db: Session, orders: list[models.Order]) -> dict[int, str]:
    """Mijoz ismlari birdan: har buyurtma uchun alohida so'rov ketmaydi."""
    ids = {o.customer_id for o in orders if o.customer_id}
    if not ids:
        return {}
    c = models.Customer
    # Yillik hisobotda mijozlar o'n minglab bo'lishi mumkin, so'rovdagi qiymatlar soni esa cheklangan
    return {k: v for part in _chunks(sorted(ids), 10_000) for k, v in db.execute(select(c.id, c.name).where(c.id.in_(part))).tuples()}


def _chunks(items: list, size: int):
    return (items[i:i + size] for i in range(0, len(items), size))
