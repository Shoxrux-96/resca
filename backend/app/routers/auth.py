"""Router: Auth"""
from __future__ import annotations


from fastapi import APIRouter, Depends, HTTPException, status, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..db import get_db
from ..helpers import normalize_phone

router = APIRouter(tags=["Auth"])


@router.post(
    "/api/auth/login",
    response_model=schemas.AuthResponse,
    tags=["auth"],
    summary="Tizimga kirish",
    description="Telefon raqam va parol bilan autentifikatsiya. Muvaffaqiyatli kirishda JWT token va foydalanuvchi ma'lumotlari qaytariladi. Telefon raqam +998XXXXXXXXX formatida yoki 9 raqamli qisqa formatda qabul qilinadi.",
)
async def login(payload: schemas.LoginInput, db: Session = Depends(get_db)) -> schemas.AuthResponse:
    phone = normalize_phone(payload.phone)
    user: models.User | None = db.scalar(select(models.User).where(models.User.phone == phone))
    if not user or not auth.verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    token = auth.create_access_token(sub=user.username, user_id=user.id, role=user.role, venue_id=user.venue_id)
    venue_name = None
    if user.venue_id:
        venue = db.get(models.Venue, user.venue_id)
        venue_name = venue.name if venue else None
    return schemas.AuthResponse(
        user=schemas.User(
            id=user.id,
            username=user.username,
            name=user.name,
            phone=user.phone,
            role=user.role,  # type: ignore[arg-type]
            venueId=user.venue_id,
            venueName=venue_name,
            createdAt=user.created_at,
        ),
        token=token,
    )


@router.get(
    "/api/auth/me",
    response_model=schemas.User,
    tags=["auth"],
    summary="Joriy foydalanuvchi ma'lumotlari",
    description="JWT token orqali autentifikatsiya qilingan foydalanuvchining to'liq ma'lumotlarini qaytaradi: id, ism, telefon, rol, korxona (venue) IDsi va nomi.",
)
async def get_me(current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.User:
    return current_user


@router.post(
    "/api/auth/logout",
    tags=["auth"],
    summary="Tizimdan chiqish",
    description="Foydalanuvchi sessiyasini tugatish. Hozircha stateless JWT ishlatilgani uchun server tomonida sessiya o'chirilmaydi, lekin klientda tokenni o'chirish kerak.",
)
async def logout() -> JSONResponse:
    # Agar kelajakda cookie/session ishlatilsa, shu yerda tozalash mumkin.
    return JSONResponse(content={"detail": "logged out"}, status_code=status.HTTP_200_OK)

