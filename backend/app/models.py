from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    inspect,
    UniqueConstraint,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    event,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    password_hash: Mapped[str] = mapped_column("password_hash", Text, nullable=False)
    name: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(String, nullable=False, default="admin")  # owner|admin|kassir|waiter|oshpaz|dastavkachi|shop_admin|shop_kassir|warehouse_manager|warehouse_delivery|shop_worker|supplier
    phone: Mapped[str | None] = mapped_column("phone", Text, nullable=True)
    venue_id: Mapped[int | None] = mapped_column("venue_id", Integer, nullable=True)
    salary: Mapped[float | None] = mapped_column("salary", Float, nullable=True)
    # Token ichida ham shu raqam bor: parol almashsa raqam oshadi va eski kirishlar ishlamay qoladi
    token_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    # Hodim tanlagan til: bildirishnoma va Telegram xabarlari shu tilda boradi (uz | uz-new | ru | en)
    language: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


@event.listens_for(User.password_hash, "set")
def _end_old_sessions(user: User, _value, _old, _initiator) -> None:
    user.token_version = (user.token_version or 0) + 1


@event.listens_for(User, "after_update")
def _forget_phones(_mapper, connection, user: User) -> None:
    """Parol almashsa, eski telefonlar chiqarib yuboriladi: ularga xabar ham bormasin. Ilova qayta kirganda o'zi yoziladi."""
    if inspect(user).attrs.password_hash.history.has_changes():
        t = PushSubscription.__table__
        connection.execute(t.delete().where(t.c.user_id == user.id, t.c.endpoint.startswith("fcm:")))


class UserTelegram(Base):
    __tablename__ = "user_telegram"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column("user_id", Integer, nullable=False, unique=True)
    chat_id: Mapped[int] = mapped_column("chat_id", BigInteger, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Venue(Base):
    __tablename__ = "venues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    vertical: Mapped[str] = mapped_column(String, nullable=False, default="horeca")  # horeca|retail
    type: Mapped[str] = mapped_column(String, nullable=False, default="cafe")  # horeca: cafe|restaurant|fastfood | retail: supermarket|grocery|minimarket
    logo_url: Mapped[str | None] = mapped_column("logo_url", Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    email: Mapped[str | None] = mapped_column(Text, nullable=True)
    instagram: Mapped[str | None] = mapped_column(Text, nullable=True)
    telegram: Mapped[str | None] = mapped_column(Text, nullable=True)
    facebook: Mapped[str | None] = mapped_column(Text, nullable=True)
    telegram_bot_token: Mapped[str | None] = mapped_column("telegram_bot_token", Text, nullable=True)
    inn: Mapped[str | None] = mapped_column("inn", String, nullable=True)
    region: Mapped[str | None] = mapped_column("region", String, nullable=True)
    district: Mapped[str | None] = mapped_column("district", String, nullable=True)
    mahalla: Mapped[str | None] = mapped_column("mahalla", String, nullable=True)
    latitude: Mapped[float | None] = mapped_column("latitude", Numeric(10, 7), nullable=True)
    longitude: Mapped[float | None] = mapped_column("longitude", Numeric(10, 7), nullable=True)
    admin_id: Mapped[int | None] = mapped_column("admin_id", Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class PromoCode(Base):
    __tablename__ = "promo_codes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    code: Mapped[str] = mapped_column(String, nullable=False)
    discount_percent: Mapped[float] = mapped_column("discount_percent", Float, nullable=False, default=0)
    discount_amount: Mapped[float] = mapped_column("discount_amount", Float, nullable=False, default=0)
    min_order: Mapped[float] = mapped_column("min_order", Float, nullable=False, default=0)
    max_uses: Mapped[int] = mapped_column("max_uses", Integer, nullable=False, default=0)
    used_count: Mapped[int] = mapped_column("used_count", Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    start_date: Mapped[str | None] = mapped_column(String, nullable=True)
    end_date: Mapped[str | None] = mapped_column(String, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at", DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc), server_default=func.now(),
    )


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    cost_price: Mapped[float] = mapped_column("cost_price", Numeric(12, 2), nullable=False, default=0)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_url: Mapped[str | None] = mapped_column("image_url", Text, nullable=True)
    barcode: Mapped[str | None] = mapped_column("barcode", String, nullable=True)
    stock: Mapped[float | None] = mapped_column("stock", Numeric(18, 7), nullable=True)
    unit: Mapped[str] = mapped_column("unit", String, nullable=False, default="dona")
    pack_unit: Mapped[str | None] = mapped_column("pack_unit", String, nullable=True)
    pack_size: Mapped[float] = mapped_column("pack_size", Numeric(12, 3), nullable=False, default=1)
    pack_price: Mapped[float | None] = mapped_column("pack_price", Numeric(14, 2), nullable=True)
    expiry_date: Mapped[datetime | None] = mapped_column("expiry_date", Date, nullable=True)
    is_scale: Mapped[bool] = mapped_column("is_scale", Boolean, nullable=False, default=False)
    # Kim qo'shgani: hodimning shaxsiy hisoboti uchun. NULL = bu ustundan oldin qo'shilgan
    created_by: Mapped[int | None] = mapped_column("created_by", Integer, nullable=True, index=True)
    manufacturer: Mapped[str | None] = mapped_column(String, nullable=True)
    country: Mapped[str | None] = mapped_column(String, nullable=True)
    production_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    lot_number: Mapped[str | None] = mapped_column(String, nullable=True)
    is_available: Mapped[bool] = mapped_column("is_available", Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class ProductImage(Base):
    """Mahsulot rasmi. Bazada turadi: zaxira nusxaga o'zi tushadi. Manzili products.image_url da."""
    __tablename__ = "product_images"

    product_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    version: Mapped[str] = mapped_column(String, nullable=False)  # rasm almashsa manzil ham almashadi, eskisi keshda qolmaydi
    mime: Mapped[str] = mapped_column(String, nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class Customer(Base):
    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column("is_active", Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Table(Base):
    __tablename__ = "tables"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    room_id: Mapped[int | None] = mapped_column("room_id", Integer, nullable=True)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str | None] = mapped_column(Text, nullable=True)
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True, default=4)
    is_active: Mapped[bool] = mapped_column("is_active", Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class RoomBooking(Base):
    __tablename__ = "room_bookings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    room_id: Mapped[int] = mapped_column("room_id", Integer, nullable=False)
    table_id: Mapped[int | None] = mapped_column("table_id", Integer, nullable=True)
    customer_name: Mapped[str] = mapped_column("customer_name", Text, nullable=False)
    customer_phone: Mapped[str | None] = mapped_column("customer_phone", Text, nullable=True)
    start_at: Mapped[datetime] = mapped_column("start_at", DateTime(timezone=True), nullable=False)
    end_at: Mapped[datetime] = mapped_column("end_at", DateTime(timezone=True), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False, default="active")  # active|completed|cancelled
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    customer_id: Mapped[int | None] = mapped_column("customer_id", Integer, nullable=True)
    waiter_id: Mapped[int | None] = mapped_column("waiter_id", Integer, nullable=True)
    chef_id: Mapped[int | None] = mapped_column("chef_id", Integer, nullable=True)
    room_id: Mapped[int | None] = mapped_column("room_id", Integer, nullable=True)
    table_id: Mapped[int | None] = mapped_column("table_id", Integer, nullable=True)
    table_number: Mapped[int | None] = mapped_column("table_number", Integer, nullable=True)
    room_name: Mapped[str | None] = mapped_column("room_name", Text, nullable=True)
    total_amount: Mapped[float] = mapped_column("total_amount", Numeric(12, 2), nullable=False)
    payment_type: Mapped[str] = mapped_column("payment_type", String, nullable=False, default="cash")
    payment_split: Mapped[str | None] = mapped_column("payment_split", Text, nullable=True)  # JSON string
    status: Mapped[str] = mapped_column(String, nullable=False, default="completed")  # open|preparing|ready|completed|debt|cancelled
    source: Mapped[str] = mapped_column(String, nullable=False, default="pos")  # pos|online
    waiter_closed: Mapped[bool] = mapped_column("waiter_closed", Boolean, nullable=False, default=False)
    cashier_id: Mapped[int | None] = mapped_column("cashier_id", Integer, nullable=True)
    cashier_name: Mapped[str | None] = mapped_column("cashier_name", String, nullable=True)
    discount_amount: Mapped[float] = mapped_column("discount_amount", Numeric(12, 2), nullable=False, default=0)
    promo_code: Mapped[str | None] = mapped_column("promo_code", String, nullable=True)
    cash_amount: Mapped[float | None] = mapped_column("cash_amount", Numeric(12, 2), nullable=True)
    card_amount: Mapped[float | None] = mapped_column("card_amount", Numeric(12, 2), nullable=True)
    transfer_amount: Mapped[float | None] = mapped_column("transfer_amount", Numeric(12, 2), nullable=True)
    debt_amount: Mapped[float | None] = mapped_column("debt_amount", Numeric(12, 2), nullable=True)
    debt_customer_name: Mapped[str | None] = mapped_column("debt_customer_name", String, nullable=True)
    debt_customer_phone: Mapped[str | None] = mapped_column("debt_customer_phone", String, nullable=True)
    # Vozvrat bo'lsa, asl savdo: summalari manfiy (app/returns.py)
    return_of_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    # Zaldagi xizmat haqi: foizi buyurtma ochilganda yoziladi, summasi total_amount ichida
    service_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0, server_default="0")
    service_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0, server_default="0")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        "updated_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
        onupdate=func.now(),
    )

    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
        primaryjoin="Order.id==foreign(OrderItem.order_id)",
    )


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column("order_id", ForeignKey("orders.id"), nullable=False)
    product_id: Mapped[int] = mapped_column("product_id", Integer, nullable=False)
    product_name: Mapped[str] = mapped_column("product_name", Text, nullable=False)
    quantity: Mapped[float] = mapped_column("quantity", Numeric(18, 7, asdecimal=False), nullable=False)
    unit_price: Mapped[float] = mapped_column("unit_price", Numeric(12, 2), nullable=False)
    discount_pct: Mapped[float] = mapped_column("discount_pct", Numeric(5, 2), nullable=False, default=0)
    total: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    # Sotuv paytidagi tannarx (1 birlik uchun); NULL = tannarx kiritilmagan
    cost_price: Mapped[float | None] = mapped_column("cost_price", Numeric(12, 2), nullable=True)
    # Qatorning umumiy tannarxi (partiyalar bo'yicha aniq); eski sotuvlarda NULL
    cost_total: Mapped[float | None] = mapped_column("cost_total", Numeric(24, 7), nullable=True)
    batch_number: Mapped[int | None] = mapped_column("batch_number", Integer, nullable=True, default=None)
    item_status: Mapped[str] = mapped_column("item_status", String, nullable=False, default="draft")
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # oshxonaga ketgan vaqt
    return_of_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)  # vozvrat: asl savdo qatori

    order: Mapped[Order] = relationship(back_populates="items")


class Debt(Base):
    __tablename__ = "debts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    customer_id: Mapped[int] = mapped_column("customer_id", Integer, nullable=False)
    order_id: Mapped[int] = mapped_column("order_id", Integer, nullable=False)
    amount: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    paid_amount: Mapped[float] = mapped_column("paid_amount", Numeric(12, 2), nullable=False, default=0)
    status: Mapped[str] = mapped_column(String, nullable=False, default="unpaid")  # unpaid|paid|partial
    paid_at: Mapped[datetime | None] = mapped_column("paid_at", DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class DebtPayment(Base):
    """Qarz to'lovi: kim (kassir), qachon, qaysi mijozdan, qancha undirgan."""
    __tablename__ = "debt_payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False, index=True)
    customer_id: Mapped[int] = mapped_column("customer_id", Integer, nullable=False)
    # Ismlar nusxasi: mijoz yoki hodim o'chirilsa ham tarix saqlanadi
    customer_name: Mapped[str | None] = mapped_column("customer_name", Text, nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    method: Mapped[str | None] = mapped_column(String, nullable=True)  # cash|card|transfer
    user_id: Mapped[int | None] = mapped_column("user_id", Integer, nullable=True)
    user_name: Mapped[str | None] = mapped_column("user_name", Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
        index=True,
    )


class InventoryItem(Base):
    """Omborxonadagi mahsulot (xomashyo, ingredientlar, tayyor mahsulotlar)."""
    __tablename__ = "inventory_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False, default="boshqa")
    item_type: Mapped[str] = mapped_column("item_type", String, nullable=False, default="ingredient")  # direct|ingredient
    image_url: Mapped[str | None] = mapped_column("image_url", Text, nullable=True)
    unit: Mapped[str] = mapped_column(String, nullable=False, default="dona")  # kg|litr|dona|pachka|quti — sotuv birligi
    pack_unit: Mapped[str | None] = mapped_column("pack_unit", String, nullable=True)  # blok|quti|meshok — kirim birligi
    pack_size: Mapped[float] = mapped_column("pack_size", Numeric(12, 3), nullable=False, default=1)  # 1 kirim birligida nechta sotuv birligi
    quantity: Mapped[float] = mapped_column("quantity", Numeric(18, 7), nullable=False, default=0)  # sotuv birligida
    min_quantity: Mapped[float] = mapped_column("min_quantity", Numeric(12, 3), nullable=False, default=0)
    cost_price: Mapped[float] = mapped_column("cost_price", Numeric(12, 2), nullable=False, default=0)
    sell_price: Mapped[float] = mapped_column("sell_price", Numeric(12, 2), nullable=False, default=0)
    barcode: Mapped[str | None] = mapped_column("barcode", String, nullable=True)
    expiry_date: Mapped[datetime | None] = mapped_column("expiry_date", Date, nullable=True)
    supplier_id: Mapped[int | None] = mapped_column("supplier_id", Integer, nullable=True)
    is_scale: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    manufacturer: Mapped[str | None] = mapped_column(String, nullable=True)
    country: Mapped[str | None] = mapped_column(String, nullable=True)
    production_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    lot_number: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class ProductRecipe(Base):
    """Mahsulot retsepti — har bir taom uchun qaysi ingredientdan qancha ketishi."""
    __tablename__ = "product_recipes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column("product_id", ForeignKey("products.id"), nullable=False)
    inventory_item_id: Mapped[int] = mapped_column("inventory_item_id", ForeignKey("inventory_items.id"), nullable=False)
    quantity: Mapped[float] = mapped_column("quantity", Numeric(12, 3), nullable=False)  # bitta taom uchun ketadigan miqdor

    product: Mapped["Product"] = relationship()
    inventory_item: Mapped[InventoryItem] = relationship()


class InventoryTransaction(Base):
    """Omborga kirim yoki chiqim operatsiyalari."""
    __tablename__ = "inventory_transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    # Mahsulot ombordan o'chirilsa bo'shaydi: o'tgan xarajat nomi bilan saqlanib qoladi
    item_id: Mapped[int | None] = mapped_column("item_id", ForeignKey("inventory_items.id"), nullable=True)
    item_name: Mapped[str | None] = mapped_column("item_name", Text, nullable=True)
    order_id: Mapped[int | None] = mapped_column("order_id", Integer, nullable=True, index=True)
    type: Mapped[str] = mapped_column(String, nullable=False)  # in|out
    quantity: Mapped[float] = mapped_column("quantity", Numeric(18, 7), nullable=False)
    total_cost: Mapped[Decimal | None] = mapped_column("total_cost", Numeric, nullable=True)  # kirim xarajati, o'sha kungi narxda
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[int | None] = mapped_column("created_by", Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    item: Mapped[InventoryItem | None] = relationship()



class VenueSettings(Base):
    """Venue (kafe/restoran) funksiyalari sozlamalari — admin tomonidan boshqariladi."""
    __tablename__ = "venue_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, unique=True, nullable=False)

    # Chek sozlamalari
    receipt_qr_enabled: Mapped[bool] = mapped_column("receipt_qr_enabled", Boolean, nullable=False, default=True)
    receipt_logo_enabled: Mapped[bool] = mapped_column("receipt_logo_enabled", Boolean, nullable=False, default=True)

    # Onlayn buyurtma
    online_orders_enabled: Mapped[bool] = mapped_column("online_orders_enabled", Boolean, nullable=False, default=False)

    # Kassir huquqlari
    kassir_cancel_receipt: Mapped[bool] = mapped_column("kassir_cancel_receipt", Boolean, nullable=False, default=False)
    kassir_give_discount: Mapped[bool] = mapped_column("kassir_give_discount", Boolean, nullable=False, default=False)

    # Bron
    room_booking_enabled: Mapped[bool] = mapped_column("room_booking_enabled", Boolean, nullable=False, default=True)

    # Afitsiant huquqlari
    waiter_cancel_order: Mapped[bool] = mapped_column("waiter_cancel_order", Boolean, nullable=False, default=False)
    waiter_give_discount: Mapped[bool] = mapped_column("waiter_give_discount", Boolean, nullable=False, default=False)

    # Oshxona
    kitchen_auto_accept: Mapped[bool] = mapped_column("kitchen_auto_accept", Boolean, nullable=False, default=False)

    # Stolga yozilgan hisobga qo'shiladigan xizmat haqi, foizda (0: olinmaydi)
    service_percent: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0, server_default="0")

    # Inventar
    inventory_low_alert: Mapped[bool] = mapped_column("inventory_low_alert", Boolean, nullable=False, default=True)

    # Retail-specific sozlamalar
    barcode_required: Mapped[bool] = mapped_column("barcode_required", Boolean, nullable=False, default=False)
    expiry_tracking: Mapped[bool] = mapped_column("expiry_tracking", Boolean, nullable=False, default=False)
    supplier_management: Mapped[bool] = mapped_column("supplier_management", Boolean, nullable=False, default=False)
    price_history_enabled: Mapped[bool] = mapped_column("price_history_enabled", Boolean, nullable=False, default=False)

    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Expense(Base):
    """Xarajatlar yozuvi (kirim-chiqim: ijara, ish haqi, xomashyo, transport va h.k.)."""
    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False)  # ijara|ish_haqi|xomashyo|transport|boshqa
    amount: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    date: Mapped[datetime] = mapped_column("date", DateTime(timezone=True), nullable=False,
                                           default=lambda: datetime.now(timezone.utc))
    created_by: Mapped[int | None] = mapped_column("created_by", Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class PushSubscription(Base):
    """Xabar oluvchi qurilmalar: brauzer (Web Push) yoki mobil ilova (endpoint = "fcm:<token>")."""
    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column("user_id", Integer, nullable=False)
    venue_id: Mapped[int | None] = mapped_column("venue_id", Integer, nullable=True)
    endpoint: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    p256dh: Mapped[str] = mapped_column(Text, nullable=False)
    auth: Mapped[str] = mapped_column(Text, nullable=False)
    user_agent: Mapped[str | None] = mapped_column("user_agent", Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class OnlineOrder(Base):
    """Telegram WebApp orqali kelgan onlayn buyurtmalar."""
    __tablename__ = "online_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    customer_name: Mapped[str] = mapped_column("customer_name", Text, nullable=False)
    customer_phone: Mapped[str | None] = mapped_column("customer_phone", Text, nullable=True)
    customer_address: Mapped[str | None] = mapped_column("customer_address", Text, nullable=True)
    telegram_user_id: Mapped[str | None] = mapped_column("telegram_user_id", Text, nullable=True)
    telegram_username: Mapped[str | None] = mapped_column("telegram_username", Text, nullable=True)
    items_json: Mapped[str] = mapped_column("items_json", Text, nullable=False)  # [{productId,name,quantity,price}]
    total_amount: Mapped[float] = mapped_column("total_amount", Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False, default="new")  # new|accepted|preparing|ready|delivering|delivered|cancelled
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    delivery_type: Mapped[str] = mapped_column(String, nullable=False, default="pickup")  # pickup|delivery
    latitude: Mapped[float | None] = mapped_column("latitude", Numeric(10, 7), nullable=True)
    longitude: Mapped[float | None] = mapped_column("longitude", Numeric(10, 7), nullable=True)
    accepted_by: Mapped[int | None] = mapped_column("accepted_by", Integer, nullable=True)  # dastavkachi user_id (who accepted)
    chef_id: Mapped[int | None] = mapped_column("chef_id", Integer, nullable=True)  # oshpaz user_id (who started preparing)
    courier_id: Mapped[int | None] = mapped_column("courier_id", Integer, nullable=True)
    pos_order_id: Mapped[int | None] = mapped_column("pos_order_id", Integer, nullable=True)
    source: Mapped[str] = mapped_column(String, nullable=False, default="online", server_default="online")  # online|phone (xodim yozgan)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        "updated_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=func.now(),
    )


class TelegramCustomer(Base):
    __tablename__ = "telegram_customers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    telegram_user_id: Mapped[str] = mapped_column("telegram_user_id", String, nullable=False)
    telegram_username: Mapped[str | None] = mapped_column("telegram_username", String, nullable=True)
    first_name: Mapped[str | None] = mapped_column("first_name", String, nullable=True)
    last_name: Mapped[str | None] = mapped_column("last_name", String, nullable=True)
    phone: Mapped[str | None] = mapped_column("phone", String, nullable=True)
    photo_url: Mapped[str | None] = mapped_column("photo_url", Text, nullable=True)
    language: Mapped[str | None] = mapped_column("language", String, nullable=True)
    chat_id: Mapped[str | None] = mapped_column("chat_id", String, nullable=True)
    is_registered: Mapped[bool] = mapped_column("is_registered", Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class TariffPlan(Base):
    __tablename__ = "tariff_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    monthly_price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    yearly_price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    max_products: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_staff: Mapped[int | None] = mapped_column(Integer, nullable=True)
    features_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    vertical: Mapped[str] = mapped_column("vertical", String, nullable=False, default="horeca")  # horeca|retail
    trial_days: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class VenueSubscription(Base):
    __tablename__ = "venue_subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column(Integer, nullable=False)
    tariff_plan_id: Mapped[int] = mapped_column(Integer, nullable=False)
    start_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="active")
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="monthly")
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        "updated_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column(Integer, nullable=False)
    subscription_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    amount: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(Text, nullable=False, default="UZS")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="paid")
    payment_method: Mapped[str | None] = mapped_column(Text, nullable=True)
    billing_cycle: Mapped[str] = mapped_column(Text, nullable=False, default="monthly")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


# --- Retail-specific models ---

class Supplier(Base):
    """Ta'minotchi (retail do'konlar uchun)."""
    __tablename__ = "suppliers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    company_name: Mapped[str | None] = mapped_column("company_name", Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Ta'minotchining kirish akkaunti (role=supplier). Bitta akkaunt bir nechta do'konga bog'lanishi mumkin
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class PriceHistory(Base):
    """Mahsulot narx o'zgarishi tarixi."""
    __tablename__ = "price_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[int] = mapped_column("product_id", ForeignKey("products.id"), nullable=False)
    old_price: Mapped[float] = mapped_column("old_price", Numeric(12, 2), nullable=False)
    new_price: Mapped[float] = mapped_column("new_price", Numeric(12, 2), nullable=False)
    changed_by: Mapped[int | None] = mapped_column("changed_by", Integer, nullable=True)
    changed_at: Mapped[datetime] = mapped_column(
        "changed_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    product: Mapped["Product"] = relationship()


class AiAdvice(Base):
    """AI yozgan maslahat: korxona, davr va kun bo'yicha bitta."""
    __tablename__ = "ai_advice"
    __table_args__ = (UniqueConstraint("venue_id", "period", "day"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column(Integer, nullable=False)
    period: Mapped[str] = mapped_column(String, nullable=False)
    day: Mapped[date] = mapped_column(Date, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class SupplierOrder(Base):
    """Ta'minotchidan buyurtma (kirim)."""
    __tablename__ = "supplier_orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    # Yuk xatida ta'minotchi ro'yxatdan tanlanmay, qo'lda yozilgan bo'lsa NULL
    supplier_id: Mapped[int | None] = mapped_column("supplier_id", ForeignKey("suppliers.id"), nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False, default="pending")  # pending|received|cancelled
    total_amount: Mapped[float] = mapped_column("total_amount", Numeric(12, 2), nullable=False, default=0)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    received_at: Mapped[datetime | None] = mapped_column("received_at", DateTime(timezone=True), nullable=True)
    created_by: Mapped[int | None] = mapped_column("created_by", Integer, nullable=True)
    # Ta'minotchi o'z kabinetidan yuborgan: do'kon tasdiqlamaguncha taklif, xolos
    from_supplier: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    cancel_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    supplier: Mapped["Supplier | None"] = relationship()
    items: Mapped[list["SupplierOrderItem"]] = relationship(
        back_populates="supplier_order",
        cascade="all, delete-orphan",
        order_by="SupplierOrderItem.id",
    )
    waybill: Mapped["Waybill | None"] = relationship(
        back_populates="supplier_order",
        cascade="all, delete-orphan",
        uselist=False,
    )


class Waybill(Base):
    """Yuk xati (накладная): ta'minotchi buyurtmasining hujjati."""
    __tablename__ = "waybills"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    supplier_order_id: Mapped[int] = mapped_column("supplier_order_id", ForeignKey("supplier_orders.id"), unique=True, nullable=False)
    number: Mapped[str] = mapped_column(String, nullable=False)
    # Raqam butun son bo'lsa shu yerda ham turadi: keyingi raqam shundan olinadi
    seq: Mapped[int | None] = mapped_column(Integer, nullable=True)
    doc_date: Mapped[date] = mapped_column("doc_date", Date, nullable=False)
    from_name: Mapped[str] = mapped_column("from_name", Text, nullable=False)
    to_name: Mapped[str] = mapped_column("to_name", Text, nullable=False)
    released_by: Mapped[str | None] = mapped_column("released_by", Text, nullable=True)
    received_by: Mapped[str | None] = mapped_column("received_by", Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    supplier_order: Mapped["SupplierOrder"] = relationship(back_populates="waybill")


class ProductBatch(Base):
    """Do'kon mahsulotining bitta kirimi (partiya): o'z tan narxi va qolgan miqdori bilan. app/batches.py"""
    __tablename__ = "product_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    product_id: Mapped[int] = mapped_column("product_id", ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    supplier_order_id: Mapped[int | None] = mapped_column("supplier_order_id", ForeignKey("supplier_orders.id", ondelete="SET NULL"), nullable=True)
    # opening = partiyalar joriy qilinganda bor edi, manual = qo'lda kiritilgan, supplier = buyurtma
    source: Mapped[str] = mapped_column(String, nullable=False)
    quantity: Mapped[float] = mapped_column("quantity", Numeric(18, 7), nullable=False)
    remaining: Mapped[float] = mapped_column("remaining", Numeric(18, 7), nullable=False)
    # NULL bo'lsa ko'rsatishda avtomatik raqam ishlatiladi (batches.lot_label)
    lot_number: Mapped[str | None] = mapped_column(String, nullable=True)
    expiry_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    # Telefondan kirim qayta yuborilsa, qoldiq ikki marta oshmasin
    request_id: Mapped[str | None] = mapped_column(String, nullable=True)
    # Asosiy birlik uchun; NULL = tan narxi kiritilmagan
    unit_cost: Mapped[float | None] = mapped_column("unit_cost", Numeric(20, 7), nullable=True)
    # Kim qo'shgani: hodimning shaxsiy hisoboti uchun. NULL = bu ustundan oldin qo'shilgan
    created_by: Mapped[int | None] = mapped_column("created_by", Integer, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )


class BatchSale(Base):
    """Bitta sotuv qatorining bitta partiyadan olgan qismi: partiya bo'yicha foyda shundan hisoblanadi."""
    __tablename__ = "batch_sales"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("product_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    order_item_id: Mapped[int] = mapped_column(ForeignKey("order_items.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity: Mapped[float] = mapped_column(Numeric(18, 7), nullable=False)
    revenue: Mapped[float] = mapped_column(Numeric(24, 7), nullable=False)
    cost: Mapped[float | None] = mapped_column(Numeric(24, 7), nullable=True)


class SupplierOrderItem(Base):
    """Ta'minotchi buyurtmasi tarkibi."""
    __tablename__ = "supplier_order_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    supplier_order_id: Mapped[int] = mapped_column("supplier_order_id", ForeignKey("supplier_orders.id"), nullable=False)
    # Do'kon qoldig'i products jadvalida yuritiladi; inventory_item_id eski ombor yozuvlari uchun
    product_id: Mapped[int | None] = mapped_column("product_id", ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str | None] = mapped_column("product_name", String, nullable=True)
    inventory_item_id: Mapped[int | None] = mapped_column("inventory_item_id", ForeignKey("inventory_items.id"), nullable=True)
    unit: Mapped[str | None] = mapped_column(String, nullable=True)
    # 1 hujjat birligida nechta asosiy birlik bor (qadoqda kelsa pack_size)
    unit_size: Mapped[float] = mapped_column("unit_size", Numeric(12, 3), nullable=False, default=1, server_default="1")
    quantity: Mapped[float] = mapped_column("quantity", Numeric(18, 7), nullable=False)
    unit_price: Mapped[float] = mapped_column("unit_price", Numeric(12, 2), nullable=False)
    total: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    barcode: Mapped[str | None] = mapped_column(String, nullable=True)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    supplier_order: Mapped["SupplierOrder"] = relationship(back_populates="items")
    inventory_item: Mapped["InventoryItem | None"] = relationship()


class InventoryBatch(Base):
    """Ombordagi mahsulot partiyasi (batch tracking)."""
    __tablename__ = "inventory_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    venue_id: Mapped[int] = mapped_column("venue_id", Integer, nullable=False)
    inventory_item_id: Mapped[int] = mapped_column("inventory_item_id", ForeignKey("inventory_items.id"), nullable=False)
    batch_number: Mapped[str | None] = mapped_column("batch_number", String, nullable=True)
    quantity: Mapped[float] = mapped_column("quantity", Numeric(12, 3), nullable=False, default=0)
    cost_price: Mapped[float] = mapped_column("cost_price", Numeric(12, 2), nullable=False, default=0)
    manufacture_date: Mapped[datetime | None] = mapped_column("manufacture_date", Date, nullable=True)
    expiry_date: Mapped[datetime | None] = mapped_column("expiry_date", Date, nullable=True)
    supplier_order_id: Mapped[int | None] = mapped_column("supplier_order_id", Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "created_at",
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    inventory_item: Mapped["InventoryItem"] = relationship()


class IdempotencyKey(Base):
    """Bajarilgan amal kaliti va javobi: idempotency.py."""
    __tablename__ = "idempotency_keys"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_idempotency_user_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False)  # 0: tizimga kirmagan mijoz
    key: Mapped[str] = mapped_column(String, nullable=False)
    fingerprint: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), server_default=func.now(), index=True,
    )


class SiteSetting(Base):
    """Butun saytga tegishli sozlama (korxonaga emas): owner kiritadi, masalan mobil ilova havolalari."""
    __tablename__ = "site_settings"

    key: Mapped[str] = mapped_column(String, primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
