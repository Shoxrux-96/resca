from __future__ import annotations

import logging
import secrets

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str = "sqlite:///./dev.db"
    # Kesh va jarayonlar orasidagi jonli signal. Bo'sh bo'lsa, server bitta jarayonda keshsiz ishlaydi
    REDIS_URL: str = ""
    WEB_CONCURRENCY: int = 1  # server jarayonlari soni
    DB_CONNECTIONS: int = 80  # hamma jarayonlar uchun jami (Postgres standart chegarasi 100)
    JWT_SECRET: str = "change-me"
    # Faqat birinchi ishga tushishda, owner hali yo'q bo'lsa ishlatiladi
    OWNER_PASSWORD: str = ""
    JWT_ALG: str = "HS256"
    JWT_EXPIRES_MINUTES: int = 60 * 24 * 7
    CORS_ORIGINS: str = "*"

    # Telegram bot webhook uchun public URL (masalan: https://resca.uz)
    # Telegram webhook public HTTPS URL talab qiladi.
    # Local test uchun ngrok yoki tunnel ishlating.
    PUBLIC_URL: str = "http://localhost:8000"
    FRONTEND_PUBLIC_URL: str = "http://localhost:3002"
    TELEGRAM_API_URL: str = "https://api.telegram.org"

    # Web Push (VAPID)
    VAPID_PRIVATE_KEY: str = ""
    VAPID_PUBLIC_KEY: str = ""
    VAPID_EMAIL: str = "admin@resca.uz"

    # Mobil ilovaga xabar (app/fcm.py). Bo'sh bo'lsa backend/firebase-key.json olinadi
    FCM_KEY_FILE: str = ""
    FCM_API_URL: str = "https://fcm.googleapis.com"


settings = Settings()

# Standart kalit kodda ochiq turadi: u bilan istalgan odam owner tokenini yasay oladi.
# Kalit berilmagan bo'lsa vaqtinchalik tasodifiy kalit ishlatiladi (har restartda qayta login kerak bo'ladi).
# "$(openssl ...)" bajarilmasdan so'zma-so'z yozilib qolgan bo'lsa, u ham hammaga ma'lum matn.
if settings.JWT_SECRET in ("", "change-me") or settings.JWT_SECRET.startswith("$("):
    logging.getLogger("uvicorn.error").warning(
        "JWT_SECRET sozlanmagan: vaqtinchalik kalit ishlatilmoqda. backend/.env ga JWT_SECRET yozing."
    )
    settings.JWT_SECRET = secrets.token_urlsafe(48)

