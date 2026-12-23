from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select, func, inspect, text, or_
from sqlalchemy.orm import Session, joinedload

from . import auth, models, schemas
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
        "### Rollar\n"
        "- **owner** — tizim egasi, barcha korxonalarga kirish\n"
        "- **admin** — korxona administratori\n"
        "- **kassir** — kassa xodimi\n"
        "- **waiter** — afitsiant (faqat HoReCa)\n"
        "- **oshpaz** — oshpaz (faqat HoReCa)\n"
        "- **dastavkachi** — dastavkachi (faqat HoReCa)\n"
        "- **shop_admin** — do'kon admin (faqat Retail)\n"
        "- **shop_kassir** — do'kon kassir (faqat Retail)\n"
        "- **warehouse_manager** — ombor mudiri (faqat Retail)\n"
        "- **warehouse_delivery** — do'kon dastavkachisi (faqat Retail)\n"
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",")] if settings.CORS_ORIGINS else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup() -> None:
    # Hozircha minimal: jadval yo‘q bo‘lsa yaratadi.
    # Keyinchalik Alembic migratsiyaga o‘tkazamiz.
    models.Base.metadata.create_all(bind=engine)
    # room_bookings keyin qo‘shilgan bo‘lsa, mavjud DB’da jadval bo‘lmasligi mumkin
    models.RoomBooking.__table__.create(bind=engine, checkfirst=True)
    _ensure_schema_migrations()
    _ensure_default_owner()
    _seed_sample_users()
    _ensure_users_have_phones()


def _ensure_schema_migrations() -> None:
    """Mavjud DB'da yangi ustunlar yo'q bo'lsa qo'shadi (yengil migratsiya)."""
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
    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "phone" not in user_columns:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN phone TEXT"))
    # Inventory tables
    existing_tables = set(inspector.get_table_names())
    if "inventory_items" not in existing_tables:
        models.InventoryItem.__table__.create(bind=engine, checkfirst=True)
    if "inventory_transactions" not in existing_tables:
        models.InventoryTransaction.__table__.create(bind=engine, checkfirst=True)
    if "product_recipes" not in existing_tables:
        models.ProductRecipe.__table__.create(bind=engine, checkfirst=True)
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
        # order_items jadvaliga batch_number va item_status ustunlarini backfill'dan oldin qo'shamiz
        if "order_items" in existing_tables:
            oi_cols = {col["name"] for col in inspector.get_columns("order_items")}
            if "batch_number" not in oi_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE order_items ADD COLUMN batch_number INTEGER"))
            if "item_status" not in oi_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE order_items ADD COLUMN item_status TEXT DEFAULT 'draft'"))
        # Eski mahsulotlar uchun boshlang'ich kirim tranzaksiyasi yaratish (xarajat hisobi uchun)
        _backfill_initial_transactions()
        _backfill_recipe_deductions()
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
    if "inventory_batches" not in existing_tables:
        models.InventoryBatch.__table__.create(bind=engine, checkfirst=True)

    _seed_tariff_plans()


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
                quantity=initial_qty,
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
        venues = db.scalars(select(models.Venue)).all()
        for venue in venues:
            orders = db.scalars(
                select(models.Order).where(
                    models.Order.venue_id == venue.id,
                    models.Order.status.in_(["completed", "debt"]),
                )
            ).all()
            if not orders:
                continue

            expected_usage = {}
            for order in orders:
                for oi in order.items:
                    product = db.get(models.Product, oi.product_id)
                    if not product:
                        continue
                    qty_sold = float(oi.quantity)
                    recipes = db.scalars(
                        select(models.ProductRecipe).where(
                            models.ProductRecipe.product_id == oi.product_id
                        )
                    ).all()
                    if not recipes:
                        continue
                    for recipe in recipes:
                        deduct = float(recipe.quantity) * qty_sold
                        expected_usage[recipe.inventory_item_id] = (
                            expected_usage.get(recipe.inventory_item_id, 0) + deduct
                        )

            if not expected_usage:
                continue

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


def _ensure_default_owner() -> None:
    default_username = "OwnerCrm"
    default_password = "Owner@2026"
    default_phone = "+998900000000"

    with session_scope() as db:
        owner = db.scalar(select(models.User).where(models.User.username == default_username))
        password_hash = auth.hash_password(default_password)

        if owner is None:
            owner = models.User(
                username=default_username,
                password_hash=password_hash,
                name="Owner",
                phone=default_phone,
                role="owner",
                venue_id=None,
            )
            db.add(owner)
            return

        owner.password_hash = password_hash
        owner.role = "owner"
        if not owner.phone:
            owner.phone = default_phone
        if not owner.name:
            owner.name = "Owner"
        db.add(owner)


def _seed_sample_users() -> None:
    """Namuna foydalanuvchilarni yaratadi (faqat rivojlantirish uchun)."""
    HORECA_ROLES = ("admin", "kassir", "waiter", "oshpaz", "dastavkachi")
    with session_scope() as db:
        horeca_venue = db.scalar(
            select(models.Venue).where(models.Venue.vertical == "horeca").limit(1)
        )
        retail_venue = db.scalar(
            select(models.Venue).where(models.Venue.vertical == "retail").limit(1)
        )
        if not horeca_venue and not retail_venue:
            return
        sample_users = [
            ("Waiter1", "waiter123", "Afitsiant 1", "waiter", "+998901111001"),
            ("Waiter2", "waiter123", "Afitsiant 2", "waiter", "+998901111002"),
            ("Oshpaz1", "oshpaz123", "Oshpaz 1", "oshpaz", "+998901111003"),
            ("Oshpaz2", "oshpaz123", "Oshpaz 2", "oshpaz", "+998901111004"),
            ("Dastavkachi1", "dastavkachi123", "Dastavkachi 1", "dastavkachi", "+998901111005"),
            ("Dastavkachi2", "dastavkachi123", "Dastavkachi 2", "dastavkachi", "+998901111006"),
        ]
        for username, password, name, role, phone in sample_users:
            existing = db.scalar(select(models.User).where(models.User.username == username))
            if existing:
                if not existing.phone:
                    existing.phone = phone
                venue_target = horeca_venue if role in HORECA_ROLES else retail_venue
                if venue_target and existing.venue_id != venue_target.id:
                    existing.venue_id = venue_target.id
                continue
            venue_target = horeca_venue if role in HORECA_ROLES else retail_venue
            if not venue_target:
                continue
            db.add(models.User(
                username=username,
                password_hash=auth.hash_password(password),
                name=name,
                phone=phone,
                role=role,
                venue_id=venue_target.id,
            ))
        db.commit()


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
                description="15 ta hodim va 100 xil mahsulot bilan barcha funksiyalar",
                monthly_price=299000,
                yearly_price=2990000,
                max_products=100,
                max_staff=15,
                features_json='["Barcha funksiyalar ochiq", "15 ta hodim", "100 xil mahsulot", "Telegram bot", "Ombor hisobi", "To\'liq hisobotlar"]',
                vertical="horeca",
                trial_days=None,
                is_active=True,
            ),
            dict(
                name="Premium",
                description="Barcha funksiyalar ochiq va cheksiz",
                monthly_price=599000,
                yearly_price=5990000,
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
                description="15 ta hodim va 500 xil mahsulot — do'kon uchun to'liq tizim",
                monthly_price=299000,
                yearly_price=2990000,
                max_products=500,
                max_staff=15,
                features_json='["Barcode skanerlash", "15 ta hodim", "500 xil mahsulot", "Ombor boshqaruvi", "Ta\'minotchilar", "Narx tarixi", "To\'liq hisobotlar"]',
                vertical="retail",
                trial_days=None,
                is_active=True,
            ),
            dict(
                name="Retail Premium",
                description="Cheksiz — do'kon uchun barcha funksiyalar",
                monthly_price=599000,
                yearly_price=5990000,
                max_products=None,
                max_staff=None,
                features_json='["Barcode skanerlash", "Cheksiz hodimlar", "Cheksiz mahsulotlar", "Ombor boshqaruvi", "Ta\'minotchilar", "Batch tracking", "Narx tarixi", "VIP qo\'llab-quvvatlash", "To\'liq hisobotlar", "AI tahlil", "Savdo prognozi", "Ombor AI", "Retsept AI"]',
                vertical="retail",
                trial_days=None,
                is_active=True,
            ),
        ]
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
                for k, v in pd.items():
                    setattr(plan, k, v)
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
    app.include_router(_router)

