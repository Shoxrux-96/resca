"""Router: Users"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response, Query
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..paging import Page, matches
from ..routing import APIRouter
from ..db import get_db
from ..helpers import login_phone, user_to_schema
from .staff import HORECA_STAFF_ROLES, RETAIL_STAFF_ROLES

router = APIRouter(tags=["Users"])


def _check_role(db: Session, role: str, venue_id: int | None) -> None:
    """Admin, Kassir va Kuryer nomi ikkala yo'nalishda bir xil, kodi boshqa: kafega do'kon roli tushib qolmasin."""
    if venue_id is None:
        return
    venue = db.get(models.Venue, venue_id)
    if not venue:
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    wrong = HORECA_STAFF_ROLES if venue.vertical == "retail" else RETAIL_STAFF_ROLES
    if role in wrong:
        raise HTTPException(status_code=422, detail=tr("Bu lavozim tanlangan korxona yo'nalishiga mos emas"))


@router.get("/api/users", response_model=list[schemas.User], tags=["auth"],
    summary="Barcha foydalanuvchilar",
    description="Tizimdagi barcha foydalanuvchilar ro'yxati. Faqat owner roli.",
)
async def list_users(
    search: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> list[schemas.User]:
    q, found = select(models.User).order_by(models.User.id), matches(search, models.User.name, models.User.phone)
    users = page.rows(db, q if found is None else q.where(found))
    return [user_to_schema(db, u) for u in users]


@router.post(
    "/api/users",
    response_model=schemas.User,
    status_code=status.HTTP_201_CREATED,
    tags=["auth"],
    summary="Yangi foydalanuvchi yaratish",
    description="Tizimga yangi foydalanuvchi qo'shish. Faqat owner roli.",
)
async def create_user(
    payload: schemas.UserInput,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.User:
    _check_role(db, payload.role, payload.venueId)
    u = models.User(
        password_hash=auth.hash_password(payload.password),
        name=payload.name,
        phone=login_phone(db, payload.phone),
        role=payload.role,
        venue_id=payload.venueId,
    )
    db.add(u)
    db.flush()
    db.refresh(u)
    return user_to_schema(db, u)


@router.put(
    "/api/users/{userId}",
    response_model=schemas.User,
    tags=["auth"],
    summary="Foydalanuvchini yangilash",
    description="Foydalanuvchi ma'lumotlarini yangilash: ism, telefon, rol, korxona. Faqat owner roli.",
)
async def update_user(
    userId: int,
    payload: schemas.UserUpdate,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> schemas.User:
    u = db.get(models.User, userId)
    if not u:
        raise HTTPException(status_code=404, detail=tr("Foydalanuvchi topilmadi"))
    if payload.password is not None:
        u.password_hash = auth.hash_password(payload.password)
    if payload.name is not None:
        u.name = payload.name
    if payload.phone is not None:
        u.phone = login_phone(db, payload.phone, u.id)
    if payload.role is not None:
        u.role = payload.role
    if "venueId" in payload.model_fields_set:  # null: korxonadan ajratish
        u.venue_id = payload.venueId
    if payload.role is not None or payload.venueId is not None:
        _check_role(db, u.role, u.venue_id)
    db.flush()
    db.refresh(u)
    return user_to_schema(db, u)


@router.delete(
    "/api/users/{userId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["auth"],
    summary="Foydalanuvchini o'chirish",
    description="Foydalanuvchini tizimdan o'chirish. Faqat owner roli.",
)
async def delete_user(
    userId: int,
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> Response:
    u = db.get(models.User, userId)
    if not u:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    if u.role == "owner":
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.execute(update(models.Supplier).where(models.Supplier.user_id == u.id).values(user_id=None))
    db.delete(u)
    db.flush()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Public menu endpoints (no auth) ---

