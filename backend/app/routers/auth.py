"""Router: Auth"""
from __future__ import annotations


from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import normalize_phone
from ..login_limit import Attempts, login_attempts

router = APIRouter(tags=["auth"])


@router.post(
    "/api/auth/login",
    response_model=schemas.AuthResponse,
    summary="Tizimga kirish",
    description="Telefon raqam va parol bilan autentifikatsiya. Muvaffaqiyatli kirishda JWT token va foydalanuvchi ma'lumotlari qaytariladi. Telefon raqam +998XXXXXXXXX formatida yoki 9 raqamli qisqa formatda qabul qilinadi.",
)
# Parol tekshiruvi ~0,25 s hisoblaydi: `def` bo'lgani uchun alohida oqimda ishlaydi, boshqalar kutmaydi
def login(payload: schemas.LoginInput, request: Request, db: Session = Depends(get_db)) -> schemas.AuthResponse:
    phone = normalize_phone(payload.phone)
    attempts = login_attempts(request, phone)
    # Ba'zi hodimlar telefoni bazada +998 siz (9 raqam) saqlangan
    candidates = db.scalars(
        select(models.User).where(models.User.phone.in_([phone, phone.removeprefix("+998")])).order_by(models.User.id)
    ).all()
    user = next((u for u in candidates if auth.verify_password(payload.password, u.password_hash)), None)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=tr("Telefon raqam yoki parol noto'g'ri"))
    attempts.succeeded()
    return auth.session_for(db, user)


@router.post(
    "/api/auth/refresh",
    response_model=schemas.AuthResponse,
    summary="Kirish muddatini uzaytirish",
    description="Amaldagi token bilan yangisini beradi. Mobil ilova har ochilganda chaqirsa, hodim qayta parol termaydi.",
)
def refresh(db: Session = Depends(get_db), current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.AuthResponse:
    return auth.session_for(db, db.get(models.User, current_user.id))


@router.get(
    "/api/auth/me",
    response_model=schemas.User,
    summary="Joriy foydalanuvchi ma'lumotlari",
    description="JWT token orqali autentifikatsiya qilingan foydalanuvchining to'liq ma'lumotlarini qaytaradi: id, ism, telefon, rol, korxona (venue) IDsi va nomi.",
)
async def get_me(current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.User:
    return current_user


@router.post(
    "/api/auth/logout",
    response_model=schemas.Message,
    summary="Tizimdan chiqish",
    description="Token qurilmadan o'chiriladi. Hamma qurilmadan birdan chiqish uchun parolni almashtiring.",
)
async def logout() -> schemas.Message:
    return schemas.Message(detail="logged out")


@router.post(
    "/api/auth/change-password",
    response_model=schemas.AuthResponse,
    summary="Parolni almashtirish",
    description="Har kim o'z parolini almashtiradi, joriy parol talab qilinadi. Boshqa qurilmalardagi kirishlar bekor bo'ladi; shu qurilma javobdagi yangi token bilan davom etadi.",
)
def change_password(
    payload: schemas.ChangePasswordInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.AuthResponse:
    if len(payload.newPassword.encode()) > 72:
        raise HTTPException(400, tr("Parol juda uzun"))
    attempts = Attempts({f"change:{current_user.id}": 10})
    user = db.get(models.User, current_user.id)
    if not auth.verify_password(payload.currentPassword, user.password_hash):
        raise HTTPException(400, tr("Joriy parol noto'g'ri"))
    if payload.currentPassword == payload.newPassword:
        raise HTTPException(400, tr("Yangi parol joriy paroldan farq qilishi kerak"))
    attempts.succeeded()
    user.password_hash = auth.hash_password(payload.newPassword)
    db.commit()
    return auth.session_for(db, user)


@router.put(
    "/api/auth/language",
    response_model=schemas.User,
    summary="Tilni saqlash",
    description="Hodim tanlagan til (uz, uz-new, ru, en). Bildirishnoma va Telegram xabarlari shu tilda yuboriladi.",
)
def save_language(
    payload: schemas.LanguageInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.User:
    user = db.get(models.User, current_user.id)
    user.language = payload.language
    db.flush()
    return auth.user_schema(db, user)
