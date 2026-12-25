"""Router: Telegram"""
from __future__ import annotations


from fastapi import BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, outbox, schemas
from ..routing import APIRouter
from ..db import get_db
from ..settings import settings
from ..helpers import require_venue_access, tg_post, tg_send
from ..db import SessionLocal

router = APIRouter(tags=["Telegram"])


@router.post("/api/user/telegram/link", tags=["telegram"],
    summary="Telegram hisobni ulash",
    description="Foydalanuvchi hisobini Telegram chat IDsi bilan ulash. Telegram bot orqali xabarnomalar olish uchun.",
)
async def link_telegram_chat(
    input: schemas.TelegramLinkInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    """Joriy foydalanuvchiga Telegram chat ID ni bog'lash."""
    existing = db.scalar(
        select(models.UserTelegram).where(models.UserTelegram.user_id == current_user.id)
    )
    if existing:
        existing.chat_id = input.chatId
    else:
        db.add(models.UserTelegram(user_id=current_user.id, chat_id=input.chatId))
    db.flush()
    return {"ok": True}


# ============================================================================
# PRODUCT ANALYTICS — Top/Bottom 5 by profit, sales count
# ============================================================================


@router.post("/api/telegram/webhook/{venue_id}", tags=["telegram"],
    summary="Telegram webhook",
    description="Telegram botdan kelgan xabarlarni qabul qilish. Telegram serveri tomonidan chaqiriladi.",
)
async def telegram_webhook(
    venue_id: int,
    update: dict,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Telegram Bot webhook — to'liq ro'yxatdan o'tish flow."""
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        return {"ok": False}

    bot_token = venue.telegram_bot_token

    message = update.get("message")
    callback = update.get("callback_query")

    if message:
        chat_id = message["chat"]["id"]
        user = message.get("from", {})
        user_id = str(user.get("id", ""))
        text = message.get("text", "")
        contact = message.get("contact")

        # Mavjud customer
        customer = db.scalar(
            select(models.TelegramCustomer).where(
                models.TelegramCustomer.venue_id == venue_id,
                models.TelegramCustomer.telegram_user_id == user_id,
            )
        )

        if text.startswith("/start"):
            # Yangi yoki mavjud
            if customer is None:
                customer = models.TelegramCustomer(
                    venue_id=venue_id,
                    telegram_user_id=user_id,
                    telegram_username=user.get("username"),
                    first_name=user.get("first_name"),
                    last_name=user.get("last_name"),
                    chat_id=str(chat_id),
                    language="uz",
                    is_registered=False,
                )
                db.add(customer)
                db.flush()
                db.refresh(customer)
                # Profil rasmi javob yuborilgach olinadi
                background.add_task(outbox.submit, customer.id, save_tg_photo, bot_token, customer.id, user.get("id"))

            if not customer.is_registered:
                # Til tanlash
                tg_post(bot_token, {
                    "chat_id": chat_id,
                    "text": "🌐 Tilni tanlang / Выберите язык",
                    "reply_markup": {
                        "inline_keyboard": [[
                            {"text": "🇺🇿 O'zbekcha", "callback_data": "lang_uz"},
                            {"text": "🇷🇺 Русский", "callback_data": "lang_ru"},
                        ]]
                    },
                })
            else:
                # Allaqachon ro'yxatdan o'tgan
                send_main_menu(bot_token, chat_id, venue, customer.language)

        elif contact:
            # Telefon raqam yuborildi
            if customer:
                customer.phone = contact.get("phone_number")
                customer.is_registered = True
                db.flush()
                # Admin/owner hisobiga telegram chat_id ni bog'lash
                phone_raw = contact.get("phone_number", "")
                phone_digits = "".join(c for c in phone_raw if c.isdigit())
                if phone_digits:
                    admins = db.scalars(
                        select(models.User).where(
                            models.User.venue_id == venue_id,
                            models.User.role.in_(["admin", "owner"]),
                            models.User.phone != None,
                        )
                    ).all()
                    for admin_user in admins:
                        admin_digits = "".join(c for c in admin_user.phone if c.isdigit())
                        if admin_digits and admin_digits[-9:] == phone_digits[-9:]:
                            existing = db.scalar(
                                select(models.UserTelegram).where(models.UserTelegram.user_id == admin_user.id)
                            )
                            if existing:
                                existing.chat_id = chat_id
                            else:
                                db.add(models.UserTelegram(user_id=admin_user.id, chat_id=chat_id))
                            db.flush()
                            break
                tg_post(bot_token, {
                    "chat_id": chat_id,
                    "text": (
                        "✅ Ro'yxatdan muvaffaqiyatli o'tdingiz!"
                        if customer.language == "uz"
                        else "✅ Регистрация прошла успешно!"
                    ),
                    "reply_markup": {"remove_keyboard": True},
                })
                send_main_menu(bot_token, chat_id, venue, customer.language)

        elif text in ("📋 Menyuni ochish", "📋 Открыть меню", "/menu", "/menyu"):
            if customer and customer.is_registered:
                send_main_menu(bot_token, chat_id, venue, customer.language)
            else:
                # Avval ro'yxat
                tg_post(bot_token, {
                    "chat_id": chat_id,
                    "text": "Avval /start buyrug'ini bosing" if (customer and customer.language == "uz") else "Сначала отправьте /start",
                })

        elif text in ("🌐 Tilni o'zgartirish", "🌐 Сменить язык"):
            tg_post(bot_token, {
                "chat_id": chat_id,
                "text": "🌐 Tilni tanlang / Выберите язык",
                "reply_markup": {
                    "inline_keyboard": [[
                        {"text": "🇺🇿 O'zbekcha", "callback_data": "lang_uz"},
                        {"text": "🇷🇺 Русский", "callback_data": "lang_ru"},
                    ]]
                },
            })

        elif text in ("📞 Aloqa", "📞 Контакты"):
            lang = customer.language if customer else "uz"
            phone_text = venue.phone or "—"
            address_text = venue.address or "—"
            if lang == "uz":
                contact_text = (
                    f"📞 *{venue.name}*\n\n"
                    f"📱 Telefon: {phone_text}\n"
                    f"📍 Manzil: {address_text}"
                )
            else:
                contact_text = (
                    f"📞 *{venue.name}*\n\n"
                    f"📱 Телефон: {phone_text}\n"
                    f"📍 Адрес: {address_text}"
                )
            if venue.latitude and venue.longitude:
                contact_text += (
                    f"\n\n📍 [Google Maps](https://www.google.com/maps?q={venue.latitude},{venue.longitude})"
                )
            tg_post(bot_token, {
                "chat_id": chat_id,
                "text": contact_text,
                "parse_mode": "Markdown",
            })

        elif text in ("🆔 Mening ID", "/myid", "/id"):
            tg_post(bot_token, {
                "chat_id": chat_id,
                "text": f"🆔 Sizning Telegram chattingiz ID: `{chat_id}`\n\nBu ID ni CRM dagi sozlamalarga kiritishingiz mumkin.",
                "parse_mode": "Markdown",
            })

    elif callback:
        chat_id = callback["message"]["chat"]["id"]
        user = callback.get("from", {})
        user_id = str(user.get("id", ""))
        data = callback.get("data", "")
        callback_id = callback["id"]

        tg_post(bot_token, {"callback_query_id": callback_id}, "answerCallbackQuery")

        customer = db.scalar(
            select(models.TelegramCustomer).where(
                models.TelegramCustomer.venue_id == venue_id,
                models.TelegramCustomer.telegram_user_id == user_id,
            )
        )

        if data in ("lang_uz", "lang_ru") and customer:
            customer.language = "uz" if data == "lang_uz" else "ru"
            db.flush()

            if customer.is_registered:
                send_main_menu(bot_token, chat_id, venue, customer.language)
            else:
                # Telefon raqam so'rash
                if customer.language == "uz":
                    text = (
                        f"👋 Assalomu alaykum, {customer.first_name or ''}!\n\n"
                        f"*{venue.name}* botiga xush kelibsiz.\n\n"
                        f"📱 Buyurtma berish uchun telefon raqamingizni yuboring."
                    )
                    btn_text = "📱 Telefon raqamni yuborish"
                else:
                    text = (
                        f"👋 Здравствуйте, {customer.first_name or ''}!\n\n"
                        f"Добро пожаловать в *{venue.name}*.\n\n"
                        f"📱 Отправьте свой номер телефона для оформления заказов."
                    )
                    btn_text = "📱 Отправить номер"

                tg_post(bot_token, {
                    "chat_id": chat_id,
                    "text": text,
                    "parse_mode": "Markdown",
                    "reply_markup": {
                        "keyboard": [[{"text": btn_text, "request_contact": True}]],
                        "resize_keyboard": True,
                        "one_time_keyboard": True,
                    },
                })

    return {"ok": True}


@router.post("/api/venues/{venue_id}/telegram/setup-webhook", tags=["telegram"],
    summary="Telegram webhookni sozlash",
    description="Korxona Telegram boti uchun webhook URLni Telegram serverida ro'yxatdan o'tkazish.",
)
def setup_telegram_webhook(
    venue_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.require_role("owner", "admin")),
):
    """Botga webhook URLni o'rnatish. Owner yoki admin ishlatadi."""
    require_venue_access(current_user, venue_id)
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        raise HTTPException(status_code=400, detail="Bot token sozlanmagan")

    # Public URL (deploy paytida .env'da PUBLIC_URL sozlanadi)
    base = settings.PUBLIC_URL.rstrip("/")
    if base == "*" or not base.startswith("http"):
        raise HTTPException(
            status_code=400,
            detail="Public URL aniqlanmadi. .env'da PUBLIC_URL ni HTTPS URL'ga sozlang (masalan: https://resca.uz)",
        )
    if not base.startswith("https://"):
        raise HTTPException(
            status_code=400,
            detail="Telegram webhook uchun PUBLIC_URL HTTPS bo'lishi kerak (masalan: https://resca.uz)",
        )

    webhook_url = f"{base}/api/telegram/webhook/{venue_id}"
    db.commit()  # Telegram javobini kutayotganda baza ulanishi band turmasin

    result = tg_send(venue.telegram_bot_token, "setWebhook", {
        "url": webhook_url,
        "allowed_updates": ["message", "callback_query"],
    })
    if not result.get("ok"):
        detail = result.get("description", str(result))
        err_code = result.get("error_code", 0)
        if err_code == 404:
            hint = " Bot token noto'g'ri yoki bot mavjud emas. @BotFather dan tokenni tekshiring."
        elif "HTTPS" in detail:
            hint = " PUBLIC_URL HTTPS bo'lishi kerak (masalan: https://resca.uz)"
        else:
            hint = ""
        raise HTTPException(status_code=400, detail=f"Telegram: {detail}.{hint}")
    return {"ok": True, "webhookUrl": webhook_url, "telegramResponse": result}


@router.get("/api/venues/{venue_id}/telegram/webhook-info", tags=["telegram"],
    summary="Telegram webhook ma'lumotlari",
    description="Korxona botining webhook holati va ma'lumotlarini qaytaradi.",
)
def get_telegram_webhook_info(
    venue_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    """Bot webhook holatini tekshirish."""
    require_venue_access(current_user, venue_id)
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        return {"configured": False}
    db.commit()  # Telegram javobini kutayotganda baza ulanishi band turmasin
    info = tg_send(venue.telegram_bot_token, "getWebhookInfo", {})
    me = tg_send(venue.telegram_bot_token, "getMe", {})
    return {
        "configured": True,
        "webhookInfo": info.get("result", {}),
        "botInfo": me.get("result", {}),
    }


@router.get(
    "/api/venues/{venueId}/telegram/customers",
    response_model=list[schemas.TelegramCustomer],
    tags=["telegram"],
    summary="Telegram mijozlar",
    description="Korxona Telegram boti orqali buyurtma bergan mijozlar ro'yxati.",
)
async def list_telegram_customers(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.TelegramCustomer]:
    require_venue_access(current_user, venueId)
    customers = db.scalars(
        select(models.TelegramCustomer)
        .where(models.TelegramCustomer.venue_id == venueId)
        .order_by(models.TelegramCustomer.id.desc())
    ).all()
    return [
        schemas.TelegramCustomer(
            id=c.id,
            venueId=c.venue_id,
            telegramUserId=c.telegram_user_id,
            telegramUsername=c.telegram_username,
            firstName=c.first_name,
            lastName=c.last_name,
            phone=c.phone,
            photoUrl=c.photo_url if current_user.role == "owner" else None,  # havola ichida bot tokeni bor
            language=c.language,
            chatId=c.chat_id,
            isRegistered=c.is_registered,
            createdAt=c.created_at,
        )
        for c in customers
    ]


# ===================================================================
# RETAIL API ENDPOINTS — Ta'minotchilar, Narx tarixi, Barcode qidirish
# ===================================================================



def get_tg_user_photo(bot_token: str, user_id) -> Optional[str]:
    """Telegram dan foydalanuvchi profil rasmi linkini olish."""
    try:
        photos = tg_send(bot_token, "getUserProfilePhotos", {"user_id": user_id, "limit": 1})
        if not photos.get("ok") or photos["result"]["total_count"] == 0:
            return None
        # Eng katta o'lcham
        photo_sizes = photos["result"]["photos"][0]
        file_id = photo_sizes[-1]["file_id"]
        file_info = tg_send(bot_token, "getFile", {"file_id": file_id})
        if not file_info.get("ok"):
            return None
        file_path = file_info["result"]["file_path"]
        return f"https://api.telegram.org/file/bot{bot_token}/{file_path}"
    except Exception:
        return None


def save_tg_photo(bot_token: str, customer_id: int, user_id) -> None:
    photo_url = get_tg_user_photo(bot_token, user_id)
    if not photo_url:
        return
    with SessionLocal() as db:
        customer = db.get(models.TelegramCustomer, customer_id)
        if customer:
            customer.photo_url = photo_url
            db.commit()


def send_main_menu(bot_token: str, chat_id: int, venue: models.Venue, lang: str) -> None:
    """Ro'yxatdan o'tilgan foydalanuvchiga asosiy menyu."""
    if lang == "uz":
        text = f"🍽 *{venue.name}*\n\nMenyumizni ko'rish uchun pastdagi tugmani bosing."
        menu_btn = "📋 Menyuni ochish"
        contact_btn = "📞 Aloqa"
        lang_btn = "🌐 Tilni o'zgartirish"
    else:
        text = f"🍽 *{venue.name}*\n\nНажмите кнопку ниже, чтобы открыть меню."
        menu_btn = "📋 Открыть меню"
        contact_btn = "📞 Контакты"
        lang_btn = "🌐 Сменить язык"

    base_url = settings.FRONTEND_PUBLIC_URL
    webapp_url = f"{base_url}/{'shop' if venue.vertical == 'retail' else 'tg-menu'}/{venue.id}"

    tg_post(bot_token, {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "Markdown",
        "reply_markup": {
            "keyboard": [
                [{"text": menu_btn, "web_app": {"url": webapp_url}}],
                [{"text": contact_btn}, {"text": lang_btn}],
            ],
            "resize_keyboard": True,
        },
    })


