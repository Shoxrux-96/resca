"""Promo-kod: tekshirish, chegirmani hisoblash va savat qatorlariga taqsimlash."""
from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .i18n import tr
from . import models, schemas
from .helpers import exact, now_local
from .returns import tiyin

ZERO = Decimal(0)


def find(db: Session, venue_id: int, code: str, lock: bool = False) -> models.PromoCode:
    """Hozir ishlaydigan promo-kod, aks holda sababi bilan xato."""
    promo = models.PromoCode
    query = select(promo).where(promo.venue_id == venue_id, func.upper(promo.code) == code.strip().upper()).order_by(promo.id.desc()).limit(1)
    p = db.scalar(query.with_for_update().execution_options(populate_existing=True) if lock else query)
    today = now_local().date().isoformat()
    if not p:
        raise HTTPException(404, tr("Bunday promo-kod yo'q"))
    if not p.is_active:
        raise HTTPException(409, tr("Bu promo-kod o'chirib qo'yilgan"))
    if p.start_date and today < p.start_date[:10]:
        raise HTTPException(409, tr("Promo-kod {0} dan ishlaydi", f"{date.fromisoformat(p.start_date[:10]):%d.%m.%Y}"))
    if p.end_date and today > p.end_date[:10]:
        raise HTTPException(409, tr("Promo-kod muddati tugagan"))
    if p.max_uses and p.used_count >= p.max_uses:
        raise HTTPException(409, tr("Promo-kod ishlatib bo'lingan"))
    return p


def discount(p: models.PromoCode, total: Decimal) -> Decimal:
    if total < Decimal(str(p.min_order or 0)):
        raise HTTPException(409, tr("Promo-kod {0} so'mdan boshlab ishlaydi", exact(Decimal(str(p.min_order)))))
    return min(total, tiyin(total * Decimal(str(p.discount_percent or 0)) / 100) + tiyin(Decimal(str(p.discount_amount or 0))))


def spread(lines: list[Decimal], off: Decimal) -> list[Decimal]:
    """Chegirmani qatorlarga ulushiga qarab bo'ladi; yig'indisi tiyinigacha `off`ga teng."""
    total, running, given, result = sum(lines, ZERO), ZERO, ZERO, []
    for line in lines:
        running += line
        share = tiyin(off * running / total) - given if total else ZERO
        given += share
        result.append(line - share)
    return result


def fill(db: Session, p: models.PromoCode, payload: schemas.PromoCodeInput, code: str) -> None:
    """Admin yozgan qiymatlarni tekshirib saqlaydi."""
    if bool(payload.discountPercent) == bool(payload.discountAmount):
        raise HTTPException(400, tr("Chegirmani foizda yoki summada yozing: ikkalasidan bittasini"))
    if payload.startDate and payload.endDate and payload.startDate > payload.endDate:
        raise HTTPException(400, tr("Tugash sanasi boshlanish sanasidan oldin bo'lmasin"))
    db.get(models.Venue, p.venue_id, with_for_update=True)  # bir xil ikki kod birdan yaratilmasin
    promo = models.PromoCode
    if db.scalar(select(promo.id).where(promo.venue_id == p.venue_id, func.upper(promo.code) == code, promo.id != (p.id or 0)).limit(1)):
        raise HTTPException(409, tr("Bunday promo-kod allaqachon bor"))
    p.code = code
    p.discount_percent, p.discount_amount = payload.discountPercent, payload.discountAmount
    p.min_order, p.max_uses = payload.minOrder, payload.maxUses
    p.start_date = payload.startDate.isoformat() if payload.startDate else None
    p.end_date = payload.endDate.isoformat() if payload.endDate else None
    p.description = payload.description
