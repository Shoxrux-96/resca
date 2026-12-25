"""Router: Auth"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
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
# Parol tekshiruvi ~0,25 s hisoblaydi: `def` bo'lgani uchun alohida oqimda ishlaydi, boshqalar kutmaydi
def login(payload: schemas.LoginInput, db: Session = Depends(get_db)) -> schemas.AuthResponse:
    phone = normalize_phone(payload.phone)
    # Ba'zi hodimlar telefoni bazada +998 siz (9 raqam) saqlangan
    candidates = db.scalars(
        select(models.User).where(models.User.phone.in_([phone, phone.removeprefix("+998")])).order_by(models.User.id)
    ).all()
    user = next((u for u in candidates if auth.verify_password(payload.password, u.password_hash)), None)
    if not user:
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


@router.post(
    "/api/auth/change-password",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    tags=["auth"],
    summary="Parolni almashtirish",
    description="Owner yoki ta'minotchi o'z parolini almashtiradi. Joriy parol talab qilinadi.",
)
def change_password(
    payload: schemas.ChangePasswordInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner", "supplier")),
) -> None:
    if len(payload.newPassword.encode()) > 72:
        raise HTTPException(400, "Parol juda uzun")
    user = db.get(models.User, current_user.id)
    if not auth.verify_password(payload.currentPassword, user.password_hash):
        raise HTTPException(400, "Joriy parol noto'g'ri")
    if payload.currentPassword == payload.newPassword:
        raise HTTPException(400, "Yangi parol joriy paroldan farq qilishi kerak")
    user.password_hash = auth.hash_password(payload.newPassword)
    db.commit()
