"""Router: Users"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import clean_phone, user_to_schema

router = APIRouter(tags=["Users"])


@router.get("/api/users", response_model=list[schemas.User], tags=["auth"],
    summary="Barcha foydalanuvchilar",
    description="Tizimdagi barcha foydalanuvchilar ro'yxati. Faqat owner roli.",
)
async def list_users(
    db: Session = Depends(get_db),
    _: schemas.User = Depends(auth.require_role("owner")),
) -> list[schemas.User]:
    users = db.scalars(select(models.User).order_by(models.User.id.asc())).all()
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
    existing = db.scalar(select(models.User).where(models.User.username == payload.username))
    if existing:
        raise HTTPException(status_code=409, detail="Username already exists")
    u = models.User(
        username=payload.username,
        password_hash=auth.hash_password(payload.password),
        name=payload.name,
        phone=clean_phone(payload.phone),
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
        raise HTTPException(status_code=404, detail="User not found")
    if payload.username is not None:
        existing = db.scalar(select(models.User).where(models.User.username == payload.username, models.User.id != userId))
        if existing:
            raise HTTPException(status_code=409, detail="Username already exists")
        u.username = payload.username
    if payload.password is not None:
        u.password_hash = auth.hash_password(payload.password)
    if payload.name is not None:
        u.name = payload.name
    if payload.phone is not None:
        u.phone = clean_phone(payload.phone)
    if payload.role is not None:
        u.role = payload.role
    if payload.venueId is not None:
        u.venue_id = payload.venueId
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

