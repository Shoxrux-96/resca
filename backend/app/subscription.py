"""Obuna muddati va tarif cheklovlari.

Muddat tugagach 3 kun to'liq ishlaydi, keyin korxona faqat ko'rish rejimiga o'tadi. Hech narsa o'chirilmaydi:
to'lov yozilib obuna uzaysa, hammasi o'sha zahoti qaytadan ochiladi. Obunasi umuman bo'lmagan korxona cheklanmaydi.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .i18n import tr
from . import models, schemas
from .helpers import now_utc

GRACE = timedelta(days=3)
WARN = timedelta(days=7)
MANAGERS = ("owner", "admin", "shop_admin")
CLOSED = "Obuna muddati tugagan, hozir faqat ko'rish mumkin. To'lov qilinsa, hammasi joyida qayta ochiladi"  # i18n


def latest(db: Session, venue_id: int) -> models.VenueSubscription | None:
    sub = models.VenueSubscription
    return db.scalar(select(sub).where(sub.venue_id == venue_id).order_by(sub.id.desc()).limit(1))


def state(sub: models.VenueSubscription | None, now: datetime | None = None) -> str:
    """none | active | expiring (7 kun qoldi) | grace (3 kunlik muhlat) | closed"""
    if not sub:
        return "none"
    now = now or now_utc()
    if now < sub.end_date:
        return "expiring" if sub.end_date - now <= WARN else "active"
    return "grace" if now < sub.end_date + GRACE else "closed"


def is_trial(db: Session, sub: models.VenueSubscription | None) -> bool:
    plan = db.get(models.TariffPlan, sub.tariff_plan_id) if sub else None
    return bool(plan and plan.trial_days)


def start_trial(db: Session, venue: models.Venue) -> models.VenueSubscription | None:
    """Yangi korxonaga yo'nalishidagi sinov tarifini ochadi. Owner uni nofaol qilgan bo'lsa, demo berilmaydi."""
    p = models.TariffPlan
    plan = db.scalar(select(p).where(p.vertical == venue.vertical, p.trial_days > 0, p.is_active.is_(True)).order_by(p.id).limit(1))
    if not plan:
        return None
    now = now_utc()
    sub = models.VenueSubscription(venue_id=venue.id, tariff_plan_id=plan.id, start_date=now, auto_renew=False,
                                   end_date=now + timedelta(days=plan.trial_days), status="active", billing_cycle="monthly")
    db.add(sub)
    db.flush()
    return sub


def shown_status(sub: models.VenueSubscription) -> str:
    return "expired" if sub.status == "active" and sub.end_date <= now_utc() else sub.status


def is_closed(db: Session, venue_id: int) -> bool:
    return state(latest(db, venue_id)) == "closed"


def check(db: Session, user: schemas.User, method: str, path: str) -> None:
    """Yopilgan korxonada faqat ko'rish, kirish-chiqish va bildirishnoma sozlamasi ishlaydi."""
    if method in ("GET", "HEAD", "OPTIONS") or user.role in ("owner", "supplier") or not user.venueId:
        return
    if path.startswith(("/api/auth/", "/api/push/")):
        return
    if is_closed(db, user.venueId):
        raise HTTPException(402, tr(CLOSED))


def require_room(db: Session, venue_id: int, what: str, adding: int = 1) -> None:
    """Tarifdagi mahsulot ("products") yoki hodim ("staff") soni. 0 va bo'sh qiymat cheksiz."""
    sub = latest(db, venue_id)
    plan = db.get(models.TariffPlan, sub.tariff_plan_id) if sub else None
    limit = getattr(plan, f"max_{what}", None)
    if not limit or adding <= 0:
        return
    if what == "products":
        query = select(func.count()).select_from(models.Product).where(models.Product.venue_id == venue_id)
    else:
        query = select(func.count()).select_from(models.User).where(
            models.User.venue_id == venue_id, models.User.role.not_in(MANAGERS))
    have = db.scalar(query) or 0
    if have + adding > limit:
        kind = tr("mahsulot") if what == "products" else tr("hodim")
        raise HTTPException(403, tr("\"{0}\" tarifida {1} tagacha {2} bo'ladi, hozir {3} ta. Ko'proq qo'shish uchun tarifni oshiring", plan.name, limit, kind, have))
