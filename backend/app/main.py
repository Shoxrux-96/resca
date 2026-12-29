from __future__ import annotations

import asyncio
import json
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select, func, inspect, text, or_
from sqlalchemy.orm import Session, joinedload

from . import i18n, auth, errors, models, schemas
from .db import engine, get_db, session_scope
from .settings import settings

OPENAPI_TAGS = [
    {"name": "auth", "description": "Autentifikatsiya — login, logout, joriy foydalanuvchi"},
    {"name": "venues", "description": "Korxonalar (restoran, kafe, supermarket) CRUD va statistika"},
    {"name": "staff", "description": "Hodimlar boshqaruvi — yaratish, yangilash, o'chirish, rollar"},
    {"name": "products", "description": "Mahsulotlar CRUD, retseptlar va kategoriyalar"},
    {"name": "orders", "description": "Buyurtmalar — ochish, elementlar qo'shish, oshxonaga yuborish, to'lash, yopish"},
    {"name": "customers", "description": "Doimiy mijozlar bazasi"},
    {"name": "debts", "description": "Qarzlar ro'yxati va to'lash"},
    {"name": "rooms", "description": "Xonalar, stollar va bron qilishlar"},
    {"name": "inventory", "description": "Ombor boshqaruvi — mahsulotlar, tranzaksiyalar, ogohlantirishlar"},
    {"name": "settings", "description": "Korxona sozlamalari"},
    {"name": "expenses", "description": "Xarajatlar va moliyaviy hisobotlar"},
    {"name": "reports", "description": "Dashboard, hisobotlar va analitika"},
    {"name": "owner", "description": "Owner paneli — barcha korxonalar bo'yicha umumiy statistika"},
    {"name": "tariffs", "description": "Tarif rejalar, obunalar va to'lovlar"},
    {"name": "push", "description": "Web Push xabarnomalar"},
    {"name": "telegram", "description": "Telegram bot integratsiya"},
    {"name": "online_orders", "description": "Online buyurtmalar (Telegram, website)"},
    {"name": "public", "description": "Ommaviy API — autentifikatsiyasiz (menyu, online buyurtma)"},
    {"name": "retail", "description": "Retail (supermarket) — ta'minotchilar, shtrix-kod, narx tarixi"},
    {"name": "users", "description": "Foydalanuvchilar boshqaruvi (owner level)"},
    {"name": "health", "description": "Server holati tekshirish"},
    {"name": "ai", "description": "AI Analytics — savdo prognozi, aqlli hisobotlar, talab tahlili, ombor AI, retsept AI"},
]

from .cache import ResponseCache, retry_missed
from .live import LiveUpdates, listen, router as live_router
from .load_limit import LimitConcurrency

app = FastAPI(
    title="resca.uz API",
    version="1.0.0",
    description=(
        "## resca.uz — POS/CRM tizimi REST API\n\n"
        "Restoran, kafe, supermarket va do'konlar uchun to'liq boshqaruv tizimi.\n\n"
        "### Yo'nalishlar\n"
        "- **HoReCa**: restoran, kafe, fastfood — stollar, oshxona, afitsiantlar\n"
        "- **Retail**: supermarket, oziq-ovqat do'konlari — shtrix-kod, ta'minotchilar, ombor\n\n"
        "### Autentifikatsiya\n"
        "Barcha himoyalangan endpointlar JWT Bearer token talab qiladi.\n"
        "`Authorization: Bearer <token>` headerida yuboriladi.\n"
        "Token `POST /api/auth/login` orqali olinadi.\n\n"
        "Muddati yaqinlashgan token `POST /api/auth/refresh` bilan yangilanadi. Parol almashsa eski tokenlar 401 qaytaradi.\n\n"
        "### Ro'yxatlar\n"
        "`?limit=50&offset=0` bilan bo'lib olinadi, jami soni `X-Total-Count` sarlavhasida. `limit` berilmasa to'liq ro'yxat keladi.\n\n"
        "### Qayta yuborish\n"
        "Yozadigan so'rovga `Idempotency-Key` (UUID) qo'shing. Javob kelmasa, so'rovni AYNAN shu kalit bilan qayta yuboring: "
        "amal ikki marta bajarilmaydi, birinchi javob qaytadi.\n\n"
        "### Xatolar\n"
        '`{"detail": "foydalanuvchiga matn", "code": "conflict", "errors": [{"field": "price", "message": "..."}]}`. '
        "`errors` faqat 422 da keladi.\n\n"
        "### Rollar\n"
        "- **owner** — tizim egasi, barcha korxonalarga kirish\n"
        "- **admin** — korxona administratori\n"
        "- **kassir** — kassa xodimi\n"
        "- **waiter** — afitsiant (faqat HoReCa)\n"
        "- **oshpaz** — oshpaz (faqat HoReCa)\n"
        "- **dastavkachi** — kuryer (faqat HoReCa)\n"
        "- **shop_admin** — do'kon admin (faqat Retail)\n"
        "- **shop_kassir** — do'kon kassir (faqat Retail)\n"
        "- **warehouse_manager** — ombor mudiri (faqat Retail)\n"
        "- **warehouse_delivery** — kuryer (faqat Retail)\n"
        "- **shop_worker** — do'kon ishchisi (faqat Retail)\n\n"
        "### Telefon raqam formati\n"
        "Telefon raqamlar quyidagi formatlarda qabul qilinadi:\n"
        "- `900000000` (9 raqamli)\n"
        "- `998900000000` (12 raqamli)\n"
        "- `+998900000000` (to'liq format)\n\n"
        "Ichki formatda doimo `+998XXXXXXXXX` saqlanadi."
    ),
    openapi_url="/openapi.json",
    openapi_tags=OPENAPI_TAGS,
    contact={
        "name": "resca.uz",
        "url": "https://resca.uz/",
        "email": "webtexnogroup@gmail.com",
    },
    license_info={
        "name": "Proprietary",
    },
)

# Oxirgi qo'shilgani birinchi ishlaydi: kesh bazaga navbatdan oldin javob beradi
app.add_middleware(LimitConcurrency)
app.add_middleware(LiveUpdates)
app.add_middleware(ResponseCache)
app.add_middleware(i18n.Language)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")] if settings.CORS_ORIGINS else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Total-Count", "Idempotency-Status", "Retry-After"],
)
errors.install(app)


@app.on_event("startup")
def _startup() -> None:
    if not os.environ.get("RESCA_PREPARED"):  # serve.py jarayonlarni ochishdan oldin bir marta bajaradi
        prepare_database()


@app.on_event("startup")
async def _start_live() -> None:
    app.state.live = [asyncio.create_task(listen()), asyncio.create_task(retry_missed())]


@app.on_event("shutdown")
async def _stop_live() -> None:
    for task in app.state.live:
        task.cancel()


def prepare_database() -> None:
    # Hozircha minimal: jadval yo‘q bo‘lsa yaratadi.
    # Keyinchalik Alembic migratsiyaga o‘tkazamiz.
    models.Base.metadata.create_all(bind=engine)
    # room_bookings keyin qo‘shilgan bo‘lsa, mavjud DB’da jadval bo‘lmasligi mumkin
    models.RoomBooking.__table__.create(bind=engine, checkfirst=True)
    _ensure_schema_migrations()
    _ensure_default_owner()
    _ensure_users_have_phones()


def _ensure_schema_migrations() -> None:
    """Mavjud DB'da yangi ustunlar yo'q bo'lsa qo'shadi (yengil migratsiya)."""
    if engine.dialect.name == "postgresql":
        # Eng birinchi: quyidagi amallar mahsulotlarni model orqali o'qiydi, ustun bo'lmasa xato beradi
        with engine.begin() as conn:
            for table in ("products", "product_batches"):
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS created_by INTEGER"))
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_created_by ON {table} (created_by)"))
            conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0"))
            conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS language VARCHAR"))
    inspector = inspect(engine)
    venue_columns = {col["name"] for col in inspector.get_columns("venues")}
    if "logo_url" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN logo_url TEXT"))
    if "vertical" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN vertical VARCHAR DEFAULT 'horeca'"))
    if "inn" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN inn VARCHAR"))
    if "region" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN region VARCHAR"))
    if "district" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN district VARCHAR"))
    if "mahalla" not in venue_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN mahalla VARCHAR"))
    # Products: barcode
    prod_columns = {col["name"] for col in inspector.get_columns("products")}
    if "barcode" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN barcode VARCHAR"))
    if "cost_price" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN cost_price NUMERIC(12,2) DEFAULT 0"))
    if "unit" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN unit VARCHAR DEFAULT 'dona'"))
    if "pack_unit" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN pack_unit VARCHAR"))
    if "pack_size" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN pack_size NUMERIC(12,3) DEFAULT 1"))
    if "expiry_date" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN expiry_date DATE"))
    if "is_scale" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN is_scale BOOLEAN DEFAULT FALSE"))
    if "pack_price" not in prod_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE products ADD COLUMN pack_price NUMERIC(14,2)"))
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE products ALTER COLUMN stock TYPE NUMERIC(18,7) USING stock::NUMERIC(18,7)"))
    customer_columns = {col["name"] for col in inspector.get_columns("customers")}
    for column in ("address", "notes"):
        if column not in customer_columns:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE customers ADD COLUMN {column} TEXT"))
    order_columns = {col["name"] for col in inspector.get_columns("orders")}
    if "cashier_id" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN cashier_id INTEGER"))
    if "cashier_name" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN cashier_name VARCHAR"))
    if "discount_amount" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN discount_amount NUMERIC(12,2) DEFAULT 0"))
    if "promo_code" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN promo_code VARCHAR"))
    for col in ["cash_amount", "card_amount", "transfer_amount", "debt_amount"]:
        if col not in order_columns:
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE orders ADD COLUMN {col} NUMERIC(12,2)"))
    if "debt_customer_name" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN debt_customer_name VARCHAR"))
    if "debt_customer_phone" not in order_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE orders ADD COLUMN debt_customer_phone VARCHAR"))
    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "phone" not in user_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN phone TEXT"))
    if "salary" not in user_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN salary DOUBLE PRECISION"))
    _phone_is_login(user_columns)
    # Inventory tables
    existing_tables = set(inspector.get_table_names())
    # Eng avval: quyidagi backfill'lar OrderItem'ni o'qiydi, model esa bu ustunni kutadi
    if "order_items" in existing_tables:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE order_items ADD COLUMN IF NOT EXISTS cost_total NUMERIC(24,7)"))
            conn.execute(text("ALTER TABLE order_items ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ"))
    if "products" in existing_tables:
        with engine.begin() as conn:
            for column in ("manufacturer VARCHAR", "country VARCHAR", "production_date DATE", "lot_number VARCHAR"):
                conn.execute(text(f"ALTER TABLE products ADD COLUMN IF NOT EXISTS {column}"))
    if "inventory_items" not in existing_tables:
        models.InventoryItem.__table__.create(bind=engine, checkfirst=True)
    if "inventory_transactions" not in existing_tables:
        models.InventoryTransaction.__table__.create(bind=engine, checkfirst=True)
    if "product_recipes" not in existing_tables:
        models.ProductRecipe.__table__.create(bind=engine, checkfirst=True)
    if "promo_codes" not in existing_tables:
        models.PromoCode.__table__.create(bind=engine, checkfirst=True)
    # item_type column migration
    if "inventory_items" in existing_tables:
        inv_cols = {col["name"] for col in inspector.get_columns("inventory_items")}
        if "item_type" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN item_type TEXT DEFAULT 'ingredient'"))
        if "pack_unit" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN pack_unit TEXT"))
        if "pack_size" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN pack_size NUMERIC(12,3) DEFAULT 1"))
        if "image_url" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN image_url TEXT"))
        if "barcode" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN barcode VARCHAR"))
        if "expiry_date" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN expiry_date DATE"))
        if "supplier_id" not in inv_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE inventory_items ADD COLUMN supplier_id INTEGER"))
        with engine.begin() as conn:
            for column in ("is_scale BOOLEAN NOT NULL DEFAULT FALSE", "manufacturer VARCHAR", "country VARCHAR", "production_date DATE", "lot_number VARCHAR"):
                conn.execute(text(f"ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS {column}"))
            # Tarozida sotilgan 0,0525 kg yaxlitlanib qolmasin
            conn.execute(text("ALTER TABLE inventory_items ALTER COLUMN quantity TYPE NUMERIC(18,7)"))
            conn.execute(text("ALTER TABLE inventory_transactions ALTER COLUMN quantity TYPE NUMERIC(18,7)"))
        # order_items jadvaliga batch_number va item_status ustunlarini backfill'dan oldin qo'shamiz
        if "order_items" in existing_tables:
            oi_cols = {col["name"] for col in inspector.get_columns("order_items")}
            if "batch_number" not in oi_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE order_items ADD COLUMN batch_number INTEGER"))
            if "item_status" not in oi_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE order_items ADD COLUMN item_status TEXT DEFAULT 'draft'"))
            if "cost_price" not in oi_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE order_items ADD COLUMN cost_price NUMERIC(12,2)"))
                    # Eski sotuvlarga mahsulotning hozirgi tannarxi yoziladi
                    conn.execute(text("""
                        UPDATE order_items oi SET cost_price = p.cost_price
                        FROM products p, orders o
                        WHERE p.id = oi.product_id AND o.id = oi.order_id
                          AND o.source = 'retail_pos' AND p.cost_price > 0
                    """))
            # quantity Integer -> Numeric(18,7) for decimal support
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE order_items ALTER COLUMN quantity TYPE NUMERIC(18,7) USING quantity::NUMERIC(18,7)"))
        # Eski mahsulotlar uchun boshlang'ich kirim tranzaksiyasi yaratish (xarajat hisobi uchun)
        if not _prepare_stock_history():
            _backfill_initial_transactions()
            _backfill_recipe_deductions()
            _price_old_income()
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS method VARCHAR"))
    if "venue_settings" not in existing_tables:
        models.VenueSettings.__table__.create(bind=engine, checkfirst=True)
    if "expenses" not in existing_tables:
        models.Expense.__table__.create(bind=engine, checkfirst=True)
    if "push_subscriptions" not in existing_tables:
        models.PushSubscription.__table__.create(bind=engine, checkfirst=True)
    if "online_orders" not in existing_tables:
        models.OnlineOrder.__table__.create(bind=engine, checkfirst=True)
    else:
        oo_cols = {col["name"] for col in inspector.get_columns("online_orders")}
        if "telegram_user_id" not in oo_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE online_orders ADD COLUMN telegram_user_id TEXT"))
        if "telegram_username" not in oo_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE online_orders ADD COLUMN telegram_username TEXT"))
        if "pos_order_id" not in oo_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE online_orders ADD COLUMN pos_order_id INTEGER"))
        if "chef_id" not in oo_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE online_orders ADD COLUMN chef_id INTEGER"))
    if "telegram_customers" not in existing_tables:
        models.TelegramCustomer.__table__.create(bind=engine, checkfirst=True)
    # Venue ga telegram_bot_token ustuni
    venue_cols = {col["name"] for col in inspector.get_columns("venues")}
    if "telegram_bot_token" not in venue_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE venues ADD COLUMN telegram_bot_token TEXT"))
    # orders jadvaliga source ustuni
    if "orders" in existing_tables:
        orders_cols = {col["name"] for col in inspector.get_columns("orders")}
        if "source" not in orders_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE orders ADD COLUMN source TEXT DEFAULT 'pos'"))
        if "chef_id" not in orders_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE orders ADD COLUMN chef_id INTEGER"))
        if "waiter_closed" not in orders_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE orders ADD COLUMN waiter_closed BOOLEAN DEFAULT FALSE"))
    # Tariff / Subscription / Payment tables
    if "tariff_plans" not in existing_tables:
        models.TariffPlan.__table__.create(bind=engine, checkfirst=True)
    else:
        tp_cols = {col["name"] for col in inspector.get_columns("tariff_plans")}
        if "trial_days" not in tp_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE tariff_plans ADD COLUMN trial_days INTEGER"))
    if "venue_subscriptions" not in existing_tables:
        models.VenueSubscription.__table__.create(bind=engine, checkfirst=True)
    if "payments" not in existing_tables:
        models.Payment.__table__.create(bind=engine, checkfirst=True)

    # --- Retail migrations ---
    # Venue vertical migration moved earlier (before _backfill_initial_transactions)

    # Product barcode migration moved earlier

    # TariffPlan: vertical column
    if "tariff_plans" in existing_tables:
        tp_cols2 = {col["name"] for col in inspector.get_columns("tariff_plans")}
        if "vertical" not in tp_cols2:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE tariff_plans ADD COLUMN vertical VARCHAR DEFAULT 'horeca'"))

    # InventoryItem barcode/expiry/supplier migrations moved earlier (before _backfill_initial_transactions)

    # VenueSettings: retail-specific columns
    if "venue_settings" in existing_tables:
        vs_cols = {col["name"] for col in inspector.get_columns("venue_settings")}
        for col_name in ["barcode_required", "expiry_tracking", "supplier_management", "price_history_enabled"]:
            if col_name not in vs_cols:
                with engine.begin() as conn:
                    conn.execute(text(f"ALTER TABLE venue_settings ADD COLUMN {col_name} BOOLEAN DEFAULT FALSE"))

    # New retail tables
    if "suppliers" not in existing_tables:
        models.Supplier.__table__.create(bind=engine, checkfirst=True)
    if "price_history" not in existing_tables:
        models.PriceHistory.__table__.create(bind=engine, checkfirst=True)
    if "supplier_orders" not in existing_tables:
        models.SupplierOrder.__table__.create(bind=engine, checkfirst=True)
    if "supplier_order_items" not in existing_tables:
        models.SupplierOrderItem.__table__.create(bind=engine, checkfirst=True)
    elif "product_id" not in {col["name"] for col in inspector.get_columns("supplier_order_items")}:
        # Do'kon buyurtmasi endi products jadvaliga bog'lanadi
        with engine.begin() as conn:
            conn.execute(text("""
                ALTER TABLE supplier_order_items
                    ADD COLUMN product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
                    ADD COLUMN product_name VARCHAR,
                    ALTER COLUMN inventory_item_id DROP NOT NULL,
                    ALTER COLUMN quantity TYPE NUMERIC(18,7)
            """))
    if "waybills" not in existing_tables:
        models.Waybill.__table__.create(bind=engine, checkfirst=True)
    # Yuk xati: qatorda o'lchov birligi, ta'minotchi qo'lda yozilishi mumkin
    if "supplier_order_items" in existing_tables and "unit_size" not in {
        col["name"] for col in inspector.get_columns("supplier_order_items")
    }:
        with engine.begin() as conn:
            conn.execute(text("""
                ALTER TABLE supplier_order_items
                    ADD COLUMN unit VARCHAR,
                    ADD COLUMN unit_size NUMERIC(12,3) NOT NULL DEFAULT 1
            """))
            conn.execute(text("ALTER TABLE supplier_orders ALTER COLUMN supplier_id DROP NOT NULL"))
    if "inventory_batches" not in existing_tables:
        models.InventoryBatch.__table__.create(bind=engine, checkfirst=True)

    # Ta'minotchi kabineti
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS user_id INTEGER"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_suppliers_user_id ON suppliers (user_id)"))
        conn.execute(text("ALTER TABLE supplier_orders ADD COLUMN IF NOT EXISTS from_supplier BOOLEAN NOT NULL DEFAULT FALSE"))
        conn.execute(text("ALTER TABLE supplier_orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT"))
        conn.execute(text("ALTER TABLE supplier_order_items ADD COLUMN IF NOT EXISTS barcode VARCHAR"))
        conn.execute(text("ALTER TABLE supplier_order_items ADD COLUMN IF NOT EXISTS expiry_date DATE"))
        conn.execute(text("ALTER TABLE online_orders ADD COLUMN IF NOT EXISTS source VARCHAR NOT NULL DEFAULT 'online'"))

    # Partiyalar (FIFO): app/batches.py
    models.ProductBatch.__table__.create(bind=engine, checkfirst=True)
    with engine.begin() as conn:
        for column in ("lot_number VARCHAR", "expiry_date DATE", "request_id VARCHAR"):
            conn.execute(text(f"ALTER TABLE product_batches ADD COLUMN IF NOT EXISTS {column}"))
    models.BatchSale.__table__.create(bind=engine, checkfirst=True)
    with engine.begin() as conn:
        # Omborda bor tovar hozirgi tan narxi bilan birinchi partiya bo'ladi
        conn.execute(text("""
            INSERT INTO product_batches (venue_id, product_id, source, quantity, remaining, unit_cost, created_at)
            SELECT p.venue_id, p.id, 'opening', p.stock, p.stock, NULLIF(p.cost_price, 0), now()
            FROM products p JOIN venues v ON v.id = p.venue_id
            WHERE v.vertical = 'retail' AND p.stock > 0
              AND NOT EXISTS (SELECT 1 FROM product_batches b WHERE b.product_id = p.id)
            ORDER BY p.id
        """))

    # Vozvrat: app/returns.py
    with engine.begin() as conn:
        for table in ("orders", "order_items"):
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS return_of_id INTEGER"))
            conn.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{table}_return_of_id ON {table} (return_of_id)"))

    # Kafe: stol hisobiga xizmat haqi
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE venue_settings ADD COLUMN IF NOT EXISTS service_percent NUMERIC(5,2) NOT NULL DEFAULT 0"))
        conn.execute(text("ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_pct NUMERIC(5,2) NOT NULL DEFAULT 0"))
        conn.execute(text("ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_amount NUMERIC(12,2) NOT NULL DEFAULT 0"))

    # Ko'p ishlatiladigan bog'lanishlar: indekssiz har bir so'rov butun jadvalni o'qiydi
    existing = set(inspect(engine).get_table_names())
    with engine.begin() as conn:
        for table, columns in (
            ("order_items", "order_id"), ("order_items", "product_id"),
            ("orders", "venue_id, created_at"), ("orders", "customer_id"),
            ("products", "venue_id"), ("product_batches", "venue_id"), ("product_recipes", "product_id"),
            ("customers", "venue_id"), ("debts", "venue_id"), ("debts", "customer_id"), ("debts", "order_id"),
            ("online_orders", "venue_id, status"), ("telegram_customers", "venue_id, telegram_user_id"),
            ("expenses", "venue_id"), ("price_history", "product_id"),
            ("supplier_orders", "venue_id"), ("supplier_orders", "supplier_id"), ("supplier_order_items", "supplier_order_id"),
            ("suppliers", "venue_id"), ("inventory_items", "venue_id"), ("inventory_transactions", "item_id"),
            ("users", "phone"), ("users", "venue_id"),
        ):
            if table in existing:
                name = f"ix_{table}_{columns.replace(', ', '_')}"
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS {name} ON {table} ({columns})"))

    _seed_tariff_plans()


def _prepare_stock_history() -> bool:
    """Ombor tarixiga xarajat va buyurtma ustunlarini qo'shadi. Oldin qo'shilgan bo'lsa True.

    Pastdagi to'ldirishlar shu bilan bir marta ishlaydi: har safar takrorlansa, o'zgargan retsept
    o'tgan savdolarga ham qo'llanib, ombor qoldig'i kamayib ketardi."""
    done = "total_cost" in {c["name"] for c in inspect(engine).get_columns("inventory_transactions")}
    with engine.begin() as conn:
        for column in ("item_name TEXT", "order_id INTEGER", "total_cost NUMERIC"):
            conn.execute(text(f"ALTER TABLE inventory_transactions ADD COLUMN IF NOT EXISTS {column}"))
        conn.execute(text("ALTER TABLE inventory_transactions ALTER COLUMN item_id DROP NOT NULL"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_inventory_transactions_order_id ON inventory_transactions (order_id)"))
    return done


def _price_old_income() -> None:
    """Eski kirimlar narxi saqlanmagan: hozirgi tan narx bilan muhrlanadi va boshqa o'zgarmaydi."""
    with engine.begin() as conn:
        conn.execute(text("""
            UPDATE inventory_transactions t SET total_cost = t.quantity * COALESCE(NULLIF(i.pack_size, 0), 1) * i.cost_price
            FROM inventory_items i WHERE i.id = t.item_id AND t.type = 'in' AND t.total_cost IS NULL
        """))


def _backfill_initial_transactions() -> None:
    """Eski ombor mahsulotlari uchun boshlang'ich kirim tranzaksiyasi yo'q bo'lsa yaratadi.
    Shuningdek, direct turidagi ombor mahsulotlari uchun mos Product yozuvi yaratadi."""
    from .db import session_scope as _ss
    with _ss() as db:
        items = db.scalars(select(models.InventoryItem)).all()
        for item in items:
            # Direct mahsulot uchun Product yaratish (yo'q bo'lsa)
            if item.item_type == "direct":
                existing_product = db.scalar(
                    select(models.Product).where(
                        models.Product.venue_id == item.venue_id,
                        models.Product.name == item.name,
                    )
                )
                if not existing_product and float(item.sell_price) > 0:
                    db.add(models.Product(
                        venue_id=item.venue_id,
                        name=item.name,
                        price=float(item.sell_price),
                        category=item.category or "Tayyor mahsulot",
                        image_url=item.image_url,
                        stock=int(float(item.quantity)) if float(item.quantity) > 0 else None,
                        is_available=True,
                    ))
            if float(item.cost_price) <= 0:
                continue
            # Bu item uchun allaqachon "Boshlang'ich kirim" tranzaksiyasi bormi?
            existing = db.scalar(
                select(models.InventoryTransaction).where(
                    models.InventoryTransaction.item_id == item.id,
                    models.InventoryTransaction.note.like("Boshlang'ich kirim%"),
                )
            )
            if existing:
                continue
            # Hech qanday "in" tranzaksiyasi yo'q bo'lsa ham yaratamiz
            any_in = db.scalar(
                select(models.InventoryTransaction).where(
                    models.InventoryTransaction.item_id == item.id,
                    models.InventoryTransaction.type == "in",
                ).limit(1)
            )
            if any_in:
                continue
            # Boshlang'ich miqdorni aniqlash (hozirgi quantity + sotilganlar)
            total_out = float(db.scalar(
                select(func.coalesce(func.sum(models.InventoryTransaction.quantity), 0)).where(
                    models.InventoryTransaction.item_id == item.id,
                    models.InventoryTransaction.type == "out",
                )
            ) or 0)
            initial_qty = float(item.quantity) + total_out
            if initial_qty <= 0:
                continue
            db.add(models.InventoryTransaction(
                venue_id=item.venue_id,
                item_id=item.id,
                type="in",
                quantity=initial_qty / (float(item.pack_size or 1) or 1),  # kirim qadoqda yoziladi
                note=f"Boshlang'ich kirim: {item.name}",
                created_by=None,
                created_at=item.created_at,
            ))
        # Direct mahsulotlar uchun Product kategoriyasini inventardagi bilan sinxronlash
        db.execute(
            text("""
                UPDATE products
                SET category = inventory_items.category
                FROM inventory_items
                WHERE inventory_items.name = products.name
                  AND inventory_items.item_type = 'direct'
                  AND inventory_items.venue_id = products.venue_id
                  AND products.category != inventory_items.category
            """)
        )
        db.commit()


def _backfill_recipe_deductions() -> None:
    """Avvalgi sotilgan buyurtmalar uchun retsept bo'yicha ombordan kamaytirish.
    Bir marta ishga tushadi va har bir ingredient uchun qancha kamaytirish
    kerakligini hisoblab, farqni amaldagi quantity'dan ayiradi.
    """
    from .db import session_scope as _ss
    with _ss() as db:
        # Yig'indini baza hisoblaydi: savdolar bittalab o'qilsa, server ishga tushishi soatlab cho'ziladi
        order, line, recipe = models.Order, models.OrderItem, models.ProductRecipe
        usage: dict[int, dict[int, float]] = {}
        for venue_id, inv_item_id, qty in db.execute(
            select(order.venue_id, recipe.inventory_item_id, func.sum(recipe.quantity * line.quantity))
            .join(line, line.order_id == order.id)
            .join(models.Product, models.Product.id == line.product_id)
            .join(recipe, recipe.product_id == line.product_id)
            .where(order.status.in_(["completed", "debt"]))
            .group_by(order.venue_id, recipe.inventory_item_id)
        ):
            # Ombor aniqligi 3 xona: oldin yaxlitlanmasa, qayta ishga tushganda 0,001 qayta yechilishi mumkin
            usage.setdefault(venue_id, {})[inv_item_id] = float(round(qty, 3))
        for venue in db.scalars(select(models.Venue).where(models.Venue.id.in_(usage))).all():
            expected_usage = usage[venue.id]

            now = datetime.now(timezone.utc)
            for inv_item_id, total_qty in expected_usage.items():
                already = float(db.scalar(
                    select(func.coalesce(func.sum(models.InventoryTransaction.quantity), 0)).where(
                        models.InventoryTransaction.item_id == inv_item_id,
                        models.InventoryTransaction.type == "out",
                    )
                ) or 0)

                missing = round(total_qty - already, 3)
                if missing <= 0:
                    continue

                inv_item = db.get(models.InventoryItem, inv_item_id)
                if not inv_item or inv_item.venue_id != venue.id:
                    continue

                old_qty = float(inv_item.quantity)
                new_qty = max(0, old_qty - missing)
                inv_item.quantity = new_qty
                db.add(models.InventoryTransaction(
                    venue_id=venue.id,
                    item_id=inv_item.id,
                    type="out",
                    quantity=missing,
                    note=f"Avvalgi sotuvlar: retsept bo'yicha {missing:.3f} {inv_item.unit} kamaytirildi",
                    created_at=now,
                ))

            db.commit()


def _phone_is_login(user_columns: set[str]) -> None:
    """Login endi telefon raqami. Eski `username` ustuni o'qilmaydi: ismi yo'q hodimga faqat ism bo'lib o'tadi."""
    with engine.begin() as conn:
        if "username" in user_columns:
            conn.execute(text("""
                UPDATE users SET name = username
                WHERE COALESCE(name, '') = '' AND username ~ '[A-Za-z]' AND username !~ '^(supplier|user|staff)_'"""))
            conn.execute(text("ALTER TABLE users ALTER COLUMN username DROP NOT NULL"))
        # Hamma raqam bir xil ko'rinishda: +998 va 9 ta raqam
        conn.execute(text("""
            UPDATE users u SET phone = '+998' || u.phone
            WHERE u.phone ~ '^[0-9]{9}$' AND NOT EXISTS (SELECT 1 FROM users o WHERE o.phone = '+998' || u.phone)"""))
        if not conn.scalar(text("SELECT 1 FROM users WHERE phone IS NOT NULL GROUP BY phone HAVING count(*) > 1 LIMIT 1")):
            conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS users_phone_key ON users (phone)"))


def _ensure_default_owner() -> None:
    """Owner bo'lmasa yaratadi. Mavjud owner paroliga hech qachon tegmaydi."""
    with session_scope() as db:
        if db.scalar(select(models.User.id).where(models.User.role == "owner").limit(1)):
            return
        password = settings.OWNER_PASSWORD
        if not password:
            password = secrets.token_urlsafe(12)
            logging.getLogger("uvicorn.error").warning(
                "Owner yaratildi. Telefon: +998900000000, bir martalik parol: %s (kirgach almashtiring)", password
            )
        db.add(models.User(
            password_hash=auth.hash_password(password),
            name="Owner",
            phone="+998900000000",
            role="owner",
            venue_id=None,
        ))


def _ensure_users_have_phones() -> None:
    """Phone bo'lmagan userlarga avtomatik phone generatsiya qilish."""
    with session_scope() as db:
        users_no_phone = db.scalars(
            select(models.User).where(models.User.phone.is_(None))
        ).all()
        counter = 0
        for u in users_no_phone:
            counter += 1
            u.phone = f"+998900{u.id:06d}"
        if counter:
            db.commit()


def _seed_tariff_plans() -> None:
    """Default tariff planlarni yaratadi yoki yangilaydi."""
    from .db import session_scope as _ss
    with _ss() as db:
        # Old plan nomlarini map qilish
        old_names = {
            "Boshlang'ich": "Free",
            "Standart": "Standart",
            "Premium": "Premium",
        }
        plans_data = [
            # --- HoReCa tarif rejalari ---
            dict(
                name="Free",
                description="10 kunlik bepul sinov muddati bilan barcha funksiyalar ochiq",
                monthly_price=0,
                yearly_price=0,
                max_products=0,
                max_staff=0,
                features_json='["Barcha funksiyalar ochiq", "10 kun bepul"]',
                vertical="horeca",
                trial_days=10,
                is_active=True,
            ),
            dict(
                name="Standart",
                description="10 ta hodim va 300 xil mahsulot bilan barcha funksiyalar",
                monthly_price=151000,
                yearly_price=1510000,
                max_products=300,
                max_staff=10,
                features_json='["Barcha funksiyalar ochiq", "10 ta hodim", "300 xil mahsulot", "Telegram bot", "Ombor hisobi", "To\'liq hisobotlar"]',
                vertical="horeca",
                trial_days=None,
                is_active=True,
            ),
            dict(
                name="Premium",
                description="Barcha funksiyalar ochiq va cheksiz",
                monthly_price=303000,
                yearly_price=3030000,
                max_products=None,
                max_staff=None,
                features_json='["Barcha funksiyalar ochiq", "Cheksiz hodimlar", "Cheksiz mahsulotlar", "Telegram bot", "Ombor hisobi", "VIP qo\'llab-quvvatlash", "To\'liq hisobotlar", "AI tahlil", "Savdo prognozi", "Ombor AI", "Retsept AI"]',
                vertical="horeca",
                trial_days=None,
                is_active=True,
            ),
            # --- Retail tarif rejalari ---
            dict(
                name="Retail Free",
                description="10 kunlik bepul sinov — do'kon uchun barcha funksiyalar ochiq",
                monthly_price=0,
                yearly_price=0,
                max_products=0,
                max_staff=0,
                features_json='["Barcha funksiyalar ochiq", "10 kun bepul", "Barcode skanerlash", "Ombor boshqaruvi"]',
                vertical="retail",
                trial_days=10,
                is_active=True,
            ),
            dict(
                name="Retail Standart",
                description="5 ta hodim va 300 xil mahsulot — do'kon uchun to'liq tizim",
                monthly_price=151000,
                yearly_price=1510000,
                max_products=300,
                max_staff=5,
                features_json='["Barcode skanerlash", "5 ta hodim", "300 xil mahsulot", "Ombor boshqaruvi", "Ta\'minotchilar", "Narx tarixi", "To\'liq hisobotlar"]',
                vertical="retail",
                trial_days=None,
                is_active=True,
            ),
            dict(
                name="Retail Premium",
                description="Cheksiz — do'kon uchun barcha funksiyalar",
                monthly_price=303000,
                yearly_price=3030000,
                max_products=None,
                max_staff=None,
                features_json='["Barcode skanerlash", "Cheksiz hodimlar", "Cheksiz mahsulotlar", "Ombor boshqaruvi", "Ta\'minotchilar", "Batch tracking", "Narx tarixi", "VIP qo\'llab-quvvatlash", "To\'liq hisobotlar", "AI tahlil", "Savdo prognozi", "Ombor AI", "Retsept AI"]',
                vertical="retail",
                trial_days=None,
                is_active=True,
            ),
        ]
        old_standart = {
            ("horeca", "15 ta hodim va 100 xil mahsulot bilan barcha funksiyalar", 100, 15),
            ("retail", "15 ta hodim va 500 xil mahsulot — do'kon uchun to'liq tizim", 500, 15),
        }
        # 2026-12-27: Standart va Premium arzonlashdi. Bir marta bajariladi, keyin narxni owner boshqaradi
        old_price = {299000: 2990000, 599000: 5990000}
        reprice = db.get(models.SiteSetting, "tariff_prices_2026_12") is None
        if reprice:
            db.add(models.SiteSetting(key="tariff_prices_2026_12", value="done"))
        for pd in plans_data:
            vertical = pd.get("vertical", "horeca")
            plan = db.scalar(select(models.TariffPlan).where(
                (models.TariffPlan.name == pd["name"]) &
                (models.TariffPlan.vertical == vertical)
            ).limit(1))
            if not plan:
                # Try old name mapping for horeca plans
                old_name = {v: k for k, v in old_names.items()}.get(pd["name"], "")
                if old_name:
                    plan = db.scalar(select(models.TariffPlan).where(
                        models.TariffPlan.name == old_name
                    ).limit(1))
            if plan:
                plan.name = pd["name"]  # narx, cheklov va demo kunlarini owner o'zgartirgan bo'lishi mumkin
                # 2026-12-27: Standart cheklovlari yangilandi. Eski holicha turgan tarif bir marta yangisiga o'tadi, owner tahrirlagani qoladi
                if (vertical, plan.description, plan.max_products, plan.max_staff) in old_standart:
                    for field in ("description", "max_products", "max_staff", "features_json"):
                        setattr(plan, field, pd[field])
                if reprice and old_price.get(int(plan.monthly_price)) == int(plan.yearly_price):
                    plan.monthly_price, plan.yearly_price = pd["monthly_price"], pd["yearly_price"]
            else:
                db.add(models.TariffPlan(**pd))
        # Delete any remaining old-named plans not in the new set
        new_names = {pd["name"] for pd in plans_data}
        old_extra = [n for n in old_names if n not in new_names]
        for on in old_extra:
            leftover = db.scalar(select(models.TariffPlan).where(models.TariffPlan.name == on).limit(1))
            if leftover and leftover.id not in [s.tariff_plan_id for s in db.scalars(select(models.VenueSubscription)).all()]:
                db.delete(leftover)
        db.commit()


# ---------- Router Registration ----------
from .routers import ALL_ROUTERS

for _router in ALL_ROUTERS:
    app.include_router(_router, responses=errors.RESPONSES)
app.include_router(live_router)

