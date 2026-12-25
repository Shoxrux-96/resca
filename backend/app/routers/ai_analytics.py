"""AI bo'limlari: ML prognoz va hisob-kitob (ai_data.py), do'kon va restoran uchun bir xil."""
from __future__ import annotations

import json
from datetime import date

from fastapi import Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import ai_data, auth, models, schemas
from ..db import get_db
from ..helpers import now_utc, require_venue_access
from ..routing import APIRouter
from ..utils import success_response

router = APIRouter()

AI_ROLES = ("owner", "admin", "shop_admin")
AI_FEATURES = ("ai tahlil", "ai analytics", "savdo prognozi", "ombor ai", "retsept ai")


def require_ai(venue_id: int, db: Session, user: schemas.User) -> None:
    """Faqat admin/egasi va AI bor tarif (yoki sinov davri)."""
    require_venue_access(user, venue_id)
    if user.role not in AI_ROLES:
        raise HTTPException(403, "Ruxsat yo'q")
    sub = db.scalar(
        select(models.VenueSubscription)
        .where(models.VenueSubscription.venue_id == venue_id, models.VenueSubscription.status != "cancelled")
        .order_by(models.VenueSubscription.end_date.desc()).limit(1)
    )
    if not sub:
        raise HTTPException(403, "Obuna topilmadi. AI funksiyalardan foydalanish uchun tarif rejaga obuna bo'ling.")
    if sub.end_date < now_utc():
        raise HTTPException(403, "Obuna muddati tugagan. AI funksiyalardan foydalanish uchun tarif rejani yangilang.")
    plan = db.get(models.TariffPlan, sub.tariff_plan_id)
    if not plan:
        raise HTTPException(404, "Tarif reja topilmadi")
    try:
        features = json.loads(plan.features_json or "[]")
    except json.JSONDecodeError:
        features = []
    if not (any(str(f).lower() in AI_FEATURES for f in features) or plan.monthly_price >= 599000 or plan.trial_days):
        raise HTTPException(403, "AI funksiyalari sizning tarif rejangizda mavjud emas. Premium rejaga o'ting.")


def check_day(on: date | None) -> None:
    if on and not date(2000, 1, 1) <= on <= ai_data.today():
        raise HTTPException(400, "Sana kelajakda yoki juda eski")


# Oddiy def: model o'rgatish server oqimini to'xtatmasin (threadpool'da ishlaydi)
def _route(path: str, summary: str, compute):
    def endpoint(venueId: int, db: Session = Depends(get_db), user: schemas.User = Depends(auth.get_current_user)):
        require_ai(venueId, db, user)
        return success_response(data=compute(db, venueId))

    endpoint.__name__ = compute.__name__
    router.get(f"/api/venues/{{venueId}}/ai/{path}", tags=["ai"], summary=summary, response_model=None)(endpoint)


_route("dashboard", "Umumiy ko'rsatkichlar", ai_data.dashboard)
_route("sales-forecast", "7 kunlik tushum prognozi (ML)", ai_data.sales_forecast)
_route("demand-prediction", "Mahsulotlar talabi (ML)", ai_data.demand_prediction)
_route("inventory-ai", "Ombor va xarid ro'yxati", ai_data.inventory_ai)
_route("recipe-suggestions", "Retseptlar: porsiya, tannarx, talab", ai_data.recipe_suggestions)


@router.get("/api/venues/{venueId}/ai/smart-report", tags=["ai"], summary="Davr hisoboti raqamlari", response_model=None)
def smart_report(
    venueId: int,
    period: str = Query("daily", pattern="^(daily|weekly|monthly|yearly)$"),
    on: date | None = Query(None, description="Davr ichidagi istalgan kun; berilmasa joriy davr"),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_ai(venueId, db, user)
    check_day(on)
    return success_response(data=ai_data.smart_report(db, venueId, period, on))
