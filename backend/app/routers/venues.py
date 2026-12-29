"""Router: Venues"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response, Query
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas, subscription
from ..paging import Page, matches
from ..routing import APIRouter
from ..db import get_db
from ..helpers import (
    clean_phone,
    IS_SALE, SOLD, start_of_today,
    require_venue_access,
    venue_to_schema,
    user_to_schema,
)

router = APIRouter(tags=["Venues"])


@router.get("/api/venues", response_model=list[schemas.Venue], tags=["venues"],
    summary="Barcha korxonalar ro'yxati",
    description="Foydalanuvchi kirishga ruxsat etilgan barcha korxonalarni qaytaradi. Owner barcha korxonalarni ko'radi, boshqa rollar faqat o'z korxonasini.",
)
async def list_venues(
    search: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Venue]:
    q = select(models.Venue).order_by(models.Venue.id.asc())
    if current_user.role != "owner":
        q = q.where(models.Venue.id == current_user.venueId)
    found = matches(search, models.Venue.name, models.Venue.phone)
    venues = page.rows(db, q if found is None else q.where(found))
    return [venue_to_schema(db, v, current_user) for v in venues]

# --- Staff (admin/owner/kassir) ---


@router.post(
    "/api/venues",
    response_model=schemas.Venue,
    status_code=status.HTTP_201_CREATED,
    tags=["venues"],
    summary="Yangi korxona yaratish",
    description="Yangi korxona (restoran, kafe, supermarket va h.k.) yaratish. Sinov tarifi (10 kunlik demo) o'zi ochiladi. Faqat owner roli uchun. vertical: 'horeca' yoki 'retail', type: 'cafe', 'restaurant', 'fastfood', 'supermarket', 'grocery', 'minimarket'.",
)
async def create_venue(
    payload: schemas.VenueInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.Venue:
    v = models.Venue(
        name=payload.name,
        vertical=payload.vertical,
        type=payload.type,
        logo_url=payload.logoUrl,
        address=payload.address,
        phone=clean_phone(payload.phone),
        email=payload.email,
        inn=payload.inn,
        region=payload.region,
        district=payload.district,
        mahalla=getattr(payload, "mahalla", None),
        instagram=payload.instagram,
        telegram=payload.telegram,
        facebook=payload.facebook,
        telegram_bot_token=payload.telegramBotToken,
        latitude=payload.latitude,
        longitude=payload.longitude,
        admin_id=None,
    )
    db.add(v)
    db.flush()
    subscription.start_trial(db, v)
    db.refresh(v)
    return venue_to_schema(db, v, current_user)


@router.get("/api/venues/{id}", response_model=schemas.Venue, tags=["venues"],
    summary="Korxona ma'lumotlari",
    description="Berilgan ID bo'yicha korxonaning to'liq ma'lumotlarini qaytaradi: nomi, manzil, telefon, admin, joylashuv koordinatalari, ijtimoiy tarmoqlar.",
)
async def get_venue(
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Venue:
    require_venue_access(current_user, id)
    v = db.get(models.Venue, id)
    if not v:
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    return venue_to_schema(db, v, current_user)


@router.patch("/api/venues/{id}", response_model=schemas.Venue, tags=["venues"],
    summary="Korxona ma'lumotlarini yangilash",
    description="Korxona nomi, manzili, telefoni, logotipi va boshqa ma'lumotlarini qisman yangilash. Faqat owner yoki admin roli.",
)
async def update_venue(
    id: int,
    payload: schemas.VenueUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.Venue:
    v = db.get(models.Venue, id)
    if not v:
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    patch = payload.model_dump(exclude_unset=True)
    if "phone" in patch:
        patch["phone"] = clean_phone(patch["phone"])
    if "logoUrl" in patch:
        patch["logo_url"] = patch.pop("logoUrl")
    if "telegramBotToken" in patch:
        patch["telegram_bot_token"] = patch.pop("telegramBotToken")
    for k, val in patch.items():
        setattr(v, k, val)
    db.add(v)
    db.flush()
    db.refresh(v)
    return venue_to_schema(db, v, current_user)


@router.delete(
    "/api/venues/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["venues"],
    summary="Korxonani o'chirish",
    description="Korxonani bazadan o'chirish. Faqat owner roli. DIQQAT: barcha bog'liq ma'lumotlar (buyurtmalar, mahsulotlar va h.k.) ham o'chirilishi mumkin.",
)
async def delete_venue(
    id: int,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> Response:
    v = db.get(models.Venue, id)
    if not v:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(v)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/venues/{id}/assign-admin",
    response_model=schemas.User,
    tags=["venues"],
    summary="Korxonaga admin tayinlash",
    description="Mavjud foydalanuvchini korxona administratori sifatida tayinlash. Faqat owner roli.",
)
async def assign_venue_admin(
    id: int,
    payload: schemas.AdminAssignInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.User:
    v = db.get(models.Venue, id)
    if not v:
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    u = db.get(models.User, payload.userId)
    if not u:
        raise HTTPException(status_code=404, detail=tr("Foydalanuvchi topilmadi"))
    v.admin_id = u.id
    u.venue_id = v.id
    if u.role != "owner":
        u.role = "shop_admin" if v.vertical == "retail" else "admin"
    db.add_all([v, u])
    db.flush()
    db.refresh(u)
    return user_to_schema(db, u)


@router.get(
    "/api/venues/{id}/stats",
    response_model=schemas.VenueStats,
    tags=["venues"],
    summary="Korxona statistikasi",
    description="Korxonaning asosiy statistikasini qaytaradi: jami buyurtmalar soni, bugungi sotuv, mahsulotlar soni, hodimlar soni.",
)
async def get_venue_stats(
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.VenueStats:
    require_venue_access(current_user, id)
    start = start_of_today()
    today_sales = db.scalar(
        select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(
            models.Order.venue_id == id, models.Order.created_at >= start, models.Order.status.in_(SOLD)
        )
    )
    total_revenue = db.scalar(
        select(func.coalesce(func.sum(models.Order.total_amount), 0)).where(models.Order.venue_id == id, models.Order.status.in_(SOLD))
    )
    total_debts = db.scalar(
        select(func.coalesce(func.sum(models.Debt.amount - models.Debt.paid_amount), 0)).where(
            models.Debt.venue_id == id
        )
    )
    product_count = db.scalar(select(func.count()).select_from(models.Product).where(models.Product.venue_id == id))
    order_count = db.scalar(select(func.count()).select_from(models.Order).where(models.Order.venue_id == id, models.Order.status.in_(SOLD), IS_SALE))
    return schemas.VenueStats(
        todaySales=float(today_sales or 0),
        totalRevenue=float(total_revenue or 0),
        totalDebts=float(total_debts or 0),
        productCount=int(product_count or 0),
        orderCount=int(order_count or 0),
    )

