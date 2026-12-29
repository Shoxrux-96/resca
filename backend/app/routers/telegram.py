"""Router: Telegram"""
from __future__ import annotations

import hashlib
import hmac
import html
import re

from fastapi import BackgroundTasks, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import LANGS, language, tr
from .. import auth, models, outbox, schemas
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..settings import settings
from ..helpers import LOCAL_TZ, NOTIFIED_ROLES, money_text, require_venue_access, tg_post, tg_send
from ..db import SessionLocal

router = APIRouter(tags=["Telegram"])


@router.post("/api/user/telegram/link", response_model=schemas.Ok, tags=["telegram"],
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


TEXT = {  # i18n
    "contact": "📞 Aloqa", "language": "🌐 Tilni o'zgartirish", "orders": "📦 Buyurtmalarim",
    "open": "📋 Menyuni ochish", "open_shop": "🛒 Mahsulotlar va buyurtma",
    "menu": "Menyumizni ko'rish va buyurtma berish uchun pastdagi tugmani bosing.",
    "menu_shop": "Mahsulotlarimizni ko'rish va buyurtma berish uchun pastdagi tugmani bosing.",
    "hello": "👋 Assalomu alaykum, {0}!\n\n<b>{1}</b> botiga xush kelibsiz.\n\n📱 Buyurtma berish uchun telefon raqamingizni yuboring.",
    "send_phone": "📱 Telefon raqamni yuborish", "registered": "✅ Ro'yxatdan muvaffaqiyatli o'tdingiz!",
    "own_phone": "Pastdagi tugma orqali o'zingizning raqamingizni yuboring.", "start": "Avval /start buyrug'ini bosing",
    "about": "📞 <b>{0}</b>\n\n📱 Telefon: {1}\n📍 Manzil: {2}", "no_orders": "Hali buyurtma bermagansiz.",
    "order": "<b>№ {0}</b>, {1}\n{2} so'm, {3}",
}
STATUS = {  # i18n
    "new": "kutilmoqda", "accepted": "qabul qilindi", "preparing": "tayyorlanmoqda", "ready": "tayyor",
    "delivering": "yo'lda", "delivered": "topshirildi", "cancelled": "bekor qilindi",
}
# Tugma: til kodi va nomi
BOT_LANGS = {"uz-new": "🇺🇿 Özbekça", "uz": "🇺🇿 O'zbekcha", "ru": "🇷🇺 Русский", "en": "🇬🇧 English"}


def _telegram_lang(user: dict) -> str:
    """Telegram o'zbekchani bitta "uz" deb yuboradi: u yangi alifboda boshlanadi."""
    code = user.get("language_code")
    return language(None if code == "uz" else code)


def _said(text: str, key: str) -> bool:
    """Klaviaturadagi eski tugma istalgan tilda yozilgan bo'lishi mumkin."""
    return any(text == tr(TEXT[key]).to(lang) for lang in LANGS)


def webhook_secret(bot_token: str) -> str:
    """Telegram har xabarda shu kalitni qaytaradi: begona odam mijoz yoki admin nomidan xabar yasay olmaydi."""
    return hmac.new(bot_token.encode(), b"resca-webhook", hashlib.sha256).hexdigest()


@router.post("/api/telegram/webhook/{venue_id}", tags=["telegram"],
    summary="Telegram webhook",
    description="Telegram botdan kelgan xabarlarni qabul qilish. Telegram serveri tomonidan chaqiriladi, maxfiy kalit tekshiriladi.",
)
async def telegram_webhook(
    venue_id: int,
    update: dict,
    background: BackgroundTasks,
    secret: str = Header("", alias="X-Telegram-Bot-Api-Secret-Token"),
    db: Session = Depends(get_db),
):
    """Mijoz ro'yxatdan o'tadi (til, telefon) va do'kon yoki menyu sahifasini ochadi."""
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        return {"ok": False}
    bot_token = venue.telegram_bot_token
    if not hmac.compare_digest(secret.encode(), webhook_secret(bot_token).encode()):
        raise HTTPException(403, tr("Webhook kaliti noto'g'ri"))

    callback = update.get("callback_query")
    message = (callback or {}).get("message") or update.get("message")
    user = (callback or message or {}).get("from") or {}
    if callback:
        tg_post(bot_token, {"callback_query_id": callback["id"]}, "answerCallbackQuery")
    if not message or not user.get("id") or message["chat"].get("type", "private") != "private":
        return {"ok": True}  # guruhda ro'yxatdan o'tkazilmaydi
    chat_id, user_id = message["chat"]["id"], str(user["id"])

    customer = db.scalar(
        select(models.TelegramCustomer).where(
            models.TelegramCustomer.venue_id == venue_id,
            models.TelegramCustomer.telegram_user_id == user_id,
        ).order_by(models.TelegramCustomer.id).limit(1)
    )
    text = "" if callback else message.get("text") or ""
    data = (callback or {}).get("data") or ""
    contact = None if callback else message.get("contact")

    if customer is None and text.startswith("/start"):
        customer = models.TelegramCustomer(
            venue_id=venue_id, telegram_user_id=user_id, telegram_username=user.get("username"),
            first_name=user.get("first_name"), last_name=user.get("last_name"),
            chat_id=str(chat_id), language=_telegram_lang(user), is_registered=False,
        )
        db.add(customer)
        db.flush()
        # Profil rasmi javob yuborilgach olinadi
        background.add_task(outbox.submit, customer.id, save_tg_photo, bot_token, customer.id, user["id"])

    def t(key: str, *args) -> str:
        return tr(TEXT[key], *args).to(customer.language if customer else _telegram_lang(user))

    def say(body: str, **extra) -> None:
        tg_post(bot_token, {"chat_id": chat_id, "text": body, "parse_mode": "HTML", **extra})

    if text in ("/myid", "/id", "🆔 Mening ID"):
        say(f"🆔 Sizning Telegram ID: <code>{chat_id}</code>\n\nResca sozlamalariga kiritishingiz mumkin.")
    elif customer is None:
        say(t("start"))
    elif contact:
        # Birovning kontaktini yuborib, uning nomidan ro'yxatdan o'tib bo'lmaydi
        if str(contact.get("user_id") or "") != user_id:
            say(t("own_phone"))
        else:
            customer.phone, customer.is_registered = contact.get("phone_number"), True
            db.flush()
            _link_staff(db, venue_id, contact.get("phone_number"), chat_id)
            say(t("registered"), reply_markup={"remove_keyboard": True})
            send_main_menu(bot_token, chat_id, venue, customer.language)
    elif data.removeprefix("lang_") in BOT_LANGS and data.startswith("lang_"):
        customer.language = data.removeprefix("lang_")
        db.flush()
        if customer.is_registered:
            send_main_menu(bot_token, chat_id, venue, customer.language)
        else:
            say(t("hello", html.escape(customer.first_name or "", quote=False), html.escape(venue.name, quote=False)), reply_markup={
                "keyboard": [[{"text": t("send_phone"), "request_contact": True}]], "resize_keyboard": True, "one_time_keyboard": True,
            })
    elif data == "language" or _said(text, "language") or (text.startswith("/start") and not customer.is_registered):
        buttons = [{"text": name, "callback_data": f"lang_{code}"} for code, name in BOT_LANGS.items()]
        say("🌐 Tilni tanlang / Выберите язык / Choose a language", reply_markup={"inline_keyboard": [buttons[:2], buttons[2:]]})
    elif data == "contact" or _said(text, "contact"):
        body = t("about", *(html.escape(v, quote=False) for v in (venue.name, venue.phone or "—", venue.address or "—")))
        if venue.latitude and venue.longitude:
            body += f'\n\n📍 <a href="https://www.google.com/maps?q={venue.latitude},{venue.longitude}">Google Maps</a>'
        say(body)
    elif data == "orders" or text == "/buyurtmalarim" or _said(text, "orders"):
        o = models.OnlineOrder
        found = db.scalars(select(o).where(o.venue_id == venue_id, o.telegram_user_id == user_id).order_by(o.id.desc()).limit(5)).all()
        say("\n\n".join(
            t("order", x.id, f"{x.created_at.astimezone(LOCAL_TZ):%d.%m.%Y %H:%M}", money_text(x.total_amount), tr(STATUS.get(x.status, x.status))) for x in found) or t("no_orders"))
    elif not callback:  # /start, /menu va boshqa har qanday yozuvga
        send_main_menu(bot_token, chat_id, venue, customer.language) if customer.is_registered else say(t("start"))
    return {"ok": True}


def _link_staff(db: Session, venue_id: int, phone: str | None, chat_id: int) -> None:
    """Botga o'z raqamini yuborgan admin yoki kassir yangi buyurtma xabarlarini shu chatda oladi."""
    digits = "".join(c for c in phone or "" if c.isdigit())[-9:]
    if len(digits) < 9:
        return
    for person in db.scalars(select(models.User).where(
        models.User.venue_id == venue_id, models.User.role.in_((*NOTIFIED_ROLES, "kassir")), models.User.phone.is_not(None),
    )):
        if "".join(c for c in person.phone if c.isdigit())[-9:] == digits:
            link = db.scalar(select(models.UserTelegram).where(models.UserTelegram.user_id == person.id))
            if link:
                link.chat_id = chat_id
            else:
                db.add(models.UserTelegram(user_id=person.id, chat_id=chat_id))
            db.flush()
            return


BOT_ADMINS = ("owner", "admin", "shop_admin")


def _page_url(venue_id: int) -> str:
    return f"{settings.FRONTEND_PUBLIC_URL.rstrip('/')}/shop/{venue_id}"


def _webhook_url(venue_id: int) -> str:
    return f"{settings.PUBLIC_URL.rstrip('/')}/api/telegram/webhook/{venue_id}"


def _install(bot_token: str, venue_id: int, vertical: str) -> dict:
    """Botni shu serverga ulaydi. Tarmoq so'rovi: undan oldin tranzaksiya yopilgan bo'lsin."""
    if not (settings.PUBLIC_URL.startswith("https://") and settings.FRONTEND_PUBLIC_URL.startswith("https://")):
        raise HTTPException(400, tr("Bot faqat saytning HTTPS manzilida ishlaydi. Serverda PUBLIC_URL va FRONTEND_PUBLIC_URL ni sozlang (masalan: https://resca.uz)"))
    result = tg_send(bot_token, "setWebhook", {
        "url": _webhook_url(venue_id), "allowed_updates": ["message", "callback_query"], "secret_token": webhook_secret(bot_token),
    })
    if not result.get("ok"):
        if result.get("error_code") in (401, 404):
            raise HTTPException(400, tr("Bot token noto'g'ri. @BotFather dagi tokenni tekshiring"))
        why = result.get("description") or tr("javob bermadi, birozdan keyin urinib ko'ring")
        raise HTTPException(400, tr("Telegram: {0}", why))
    # Pastki klaviatura tugmasi sahifaga mijozning kimligini bermaydi, menyu tugmasi va xabar ichidagi tugma esa beradi
    tg_send(bot_token, "setChatMenuButton", {"menu_button": {
        "type": "web_app", "text": tr("Do'kon" if vertical == "retail" else "Menyu").to(None), "web_app": {"url": _page_url(venue_id)}}})
    tg_send(bot_token, "setMyCommands", {"commands": [
        {"command": "start", "description": "Boşlaş / Начать / Start"}, {"command": "buyurtmalarim", "description": "Buyurtmalarim / Мои заказы / My orders"}]})
    return result


def _status(bot_token: str | None, venue_id: int) -> schemas.TelegramBotStatus:
    if not bot_token:
        return schemas.TelegramBotStatus(connected=False)
    me = tg_send(bot_token, "getMe", {})
    if not me.get("ok"):
        return schemas.TelegramBotStatus(connected=True, problem=tr("Telegram bu tokenni qabul qilmadi") if me.get("error_code") in (401, 404)
                                         else tr("Telegram javob bermadi"))
    hook = tg_send(bot_token, "getWebhookInfo", {}).get("result") or {}
    working = hook.get("url") == _webhook_url(venue_id)
    return schemas.TelegramBotStatus(
        connected=True, working=working, username=me["result"].get("username"),
        problem=hook.get("last_error_message") if working else tr("Bot bu serverga ulanmagan. Tokenni qayta saqlang"),
    )


@router.get("/api/venues/{venue_id}/telegram/bot", response_model=schemas.TelegramBotStatus, tags=["telegram"],
    summary="Telegram bot holati", description="Bot ulanganmi va xabarlar serverga kelyaptimi. Token qaytarilmaydi.",
)
def telegram_bot_status(venue_id: int, db: Session = Depends(get_db), current_user: schemas.User = Depends(auth.require_role(*BOT_ADMINS))):
    require_venue_access(current_user, venue_id)
    venue = db.get(models.Venue, venue_id)
    token = venue.telegram_bot_token if venue else None
    db.commit()  # Telegram javobini kutayotganda baza ulanishi band turmasin
    return _status(token, venue_id)


@router.put("/api/venues/{venue_id}/telegram/bot", response_model=schemas.TelegramBotStatus, tags=["telegram"],
    summary="Telegram botni ulash", description="@BotFather bergan token tekshiriladi, bot shu serverga ulanadi va saqlanadi.",
)
def connect_telegram_bot(venue_id: int, payload: schemas.TelegramBotInput, db: Session = Depends(get_db),
                         current_user: schemas.User = Depends(auth.require_role(*BOT_ADMINS))):
    require_venue_access(current_user, venue_id)
    venue, token = db.get(models.Venue, venue_id), payload.token.strip()
    if not venue:
        raise HTTPException(404, tr("Korxona topilmadi"))
    if not re.fullmatch(r"\d{5,15}:[A-Za-z0-9_-]{20,80}", token):
        raise HTTPException(400, tr("Bu bot tokeni emas. Token 123456789:AAE... ko'rinishida bo'ladi"))
    v = models.Venue
    if db.scalar(select(v.id).where(v.telegram_bot_token == token, v.id != venue_id).limit(1)):
        raise HTTPException(409, tr("Bu bot boshqa korxonaga ulangan. @BotFather da yangi bot oching"))
    old, vertical = venue.telegram_bot_token, venue.vertical
    db.commit()
    _install(token, venue_id, vertical)
    venue = db.get(models.Venue, venue_id)
    venue.telegram_bot_token = token
    db.commit()
    if old and old != token:
        tg_send(old, "deleteWebhook", {})
    return _status(token, venue_id)


@router.delete("/api/venues/{venue_id}/telegram/bot", response_model=schemas.TelegramBotStatus, tags=["telegram"],
    summary="Telegram botni uzish", description="Bot javob bermay qo'yadi. Mijozlar va buyurtmalar saqlanib qoladi.",
)
def disconnect_telegram_bot(venue_id: int, db: Session = Depends(get_db), current_user: schemas.User = Depends(auth.require_role(*BOT_ADMINS))):
    require_venue_access(current_user, venue_id)
    venue = db.get(models.Venue, venue_id)
    old = venue.telegram_bot_token if venue else None
    if old:
        venue.telegram_bot_token = None
        db.commit()
        tg_send(old, "deleteWebhook", {})
        tg_send(old, "setChatMenuButton", {"menu_button": {"type": "default"}})
    return schemas.TelegramBotStatus(connected=False)


@router.post("/api/venues/{venue_id}/telegram/setup-webhook", tags=["telegram"],
    summary="Telegram webhookni sozlash",
    description="Saqlangan token bilan botni shu serverga qayta ulash.",
)
def setup_telegram_webhook(venue_id: int, db: Session = Depends(get_db), current_user: schemas.User = Depends(auth.require_role(*BOT_ADMINS))):
    require_venue_access(current_user, venue_id)
    venue = db.get(models.Venue, venue_id)
    if not venue or not venue.telegram_bot_token:
        raise HTTPException(status_code=400, detail=tr("Bot token sozlanmagan"))
    token, vertical = venue.telegram_bot_token, venue.vertical
    db.commit()
    return {"ok": True, "webhookUrl": _webhook_url(venue_id), "telegramResponse": _install(token, venue_id, vertical)}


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
    token = venue.telegram_bot_token
    db.commit()  # Telegram javobini kutayotganda baza ulanishi band turmasin
    info = tg_send(token, "getWebhookInfo", {})
    me = tg_send(token, "getMe", {})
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
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.TelegramCustomer]:
    require_venue_access(current_user, venueId)
    customers = page.rows(db,
        select(models.TelegramCustomer)
        .where(models.TelegramCustomer.venue_id == venueId)
        .order_by(models.TelegramCustomer.id.desc())
    )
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



def get_tg_user_photo(bot_token: str, user_id) -> str | None:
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
        return f"{settings.TELEGRAM_API_URL}/file/bot{bot_token}/{file_path}"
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
    """Ro'yxatdan o'tgan mijozga asosiy menyu. Sahifa xabar ichidagi tugmadan ochiladi, shunda u mijozni taniydi."""
    shop = venue.vertical == "retail"

    def t(key: str) -> str:
        return tr(TEXT[key]).to(lang)

    tg_post(bot_token, {
        "chat_id": chat_id,
        "text": f"{'🛍' if shop else '🍽'} <b>{html.escape(venue.name, quote=False)}</b>\n\n{t('menu_shop' if shop else 'menu')}",
        "parse_mode": "HTML",
        "reply_markup": {"inline_keyboard": [
            [{"text": t("open_shop" if shop else "open"), "web_app": {"url": f"{_page_url(venue.id)}?lang={language(lang)}"}}],
            [{"text": t("orders"), "callback_data": "orders"}],
            [{"text": t("contact"), "callback_data": "contact"}, {"text": t("language"), "callback_data": "language"}],
        ]},
    })
