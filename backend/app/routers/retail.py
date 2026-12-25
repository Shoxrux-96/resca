"""Router: Retail"""
from __future__ import annotations

import math
from datetime import datetime, timezone, date

from fastapi import Depends, HTTPException, Query, status, Response
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from ..ai_data import LOW_STOCK_LIMIT
from .. import auth, batches, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import clean_phone, local_day_range, phone_owner, product_to_schema, require_venue_access

router = APIRouter(tags=["Retail"])

RETAIL_ADMIN_ROLES = ("owner", "shop_admin")
RETAIL_KASSIR_ROLES = ("shop_kassir",)
RETAIL_WAREHOUSE_ROLES = ("warehouse_manager", "warehouse_delivery")
# Yuk xatini kassir ham yaratadi va ko'radi; qabul/bekor qilish admin va omborchida qoladi
WAYBILL_ROLES = RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + RETAIL_WAREHOUSE_ROLES


def _shared_login(db: Session, s: models.Supplier) -> bool:
    return bool(s.user_id and db.scalar(select(models.Supplier.id).where(
        models.Supplier.user_id == s.user_id, models.Supplier.id != s.id).limit(1)))


def _supplier_schema(db: Session, s: models.Supplier) -> schemas.SupplierSchema:
    return schemas.SupplierSchema(
        id=s.id, venueId=s.venue_id, name=s.name, companyName=s.company_name,
        phone=s.phone, address=s.address, notes=s.notes, isActive=s.is_active,
        hasLogin=s.user_id is not None, sharedLogin=_shared_login(db, s), createdAt=s.created_at,
    )


def _supplier_login(db: Session, s: models.Supplier, password: str | None) -> None:
    """Ta'minotchi akkaunti: login telefon raqami, parol 8 ta belgi. `s.phone` tozalangan bo'ladi.

    Akkaunt do'konga bog'lanmaydi (venue_id bo'sh): shuning uchun do'kon ma'lumotlarini ocholmaydi.
    """
    if password and (len(password) != 8 or len(password.encode()) > 72 or " " in password):
        raise HTTPException(400, "Parol 8 ta belgidan iborat bo'lsin, bo'sh joysiz")
    account = db.get(models.User, s.user_id) if s.user_id else None
    if not account and not password:
        return
    if not s.phone:
        raise HTTPException(400, "Telefon raqam ta'minotchining logini: uni yozing")
    same_phone = phone_owner(db, s.phone, account.id if account else None)
    if account:
        changes_phone = account.phone != s.phone
        if (changes_phone or password) and _shared_login(db, s):
            raise HTTPException(409, "Bu ta'minotchi boshqa do'kon bilan ham ishlaydi: login va parolini faqat o'zi almashtira oladi")
        if changes_phone:
            if same_phone:
                raise HTTPException(409, "Bu telefon raqam tizimda boshqa foydalanuvchiga tegishli")
            account.phone = s.phone
        if password:
            account.password_hash = auth.hash_password(password)
        return
    if same_phone:
        if same_phone.role != "supplier":
            raise HTTPException(409, "Bu telefon raqam tizimda boshqa foydalanuvchiga tegishli")
        if db.scalar(select(models.Supplier.id).where(
            models.Supplier.user_id == same_phone.id, models.Supplier.venue_id == s.venue_id, models.Supplier.id != (s.id or 0))):
            raise HTTPException(409, "Bu telefon raqamli ta'minotchi ro'yxatda bor")
        # Boshqa do'kon ochgan akkaunt: paroli o'zgarmaydi
        s.user_id = same_phone.id
        return
    account = models.User(
        username=f"supplier_{s.phone}", password_hash=auth.hash_password(password), name=s.name, phone=s.phone, role="supplier",
    )
    if db.scalar(select(models.User.id).where(models.User.username == account.username)):
        raise HTTPException(409, "Bu telefon raqam bilan akkaunt ochib bo'lmadi")
    db.add(account)
    db.flush()
    s.user_id = account.id


@router.get("/api/retail/suppliers", response_model=list[schemas.SupplierSchema], tags=["retail"],
    summary="Ta'minotchilar ro'yxati",
    description="Retail korxona ta'minotchilari (yetkazib beruvchilar) ro'yxati.",
)
async def list_suppliers(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierSchema]:
    require_retail_role(user, WAYBILL_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    suppliers = db.scalars(
        select(models.Supplier).where(models.Supplier.venue_id == venue_id).order_by(models.Supplier.name)
    ).all()
    return [
        _supplier_schema(db, s)
        for s in suppliers
    ]


@router.post("/api/retail/suppliers", response_model=schemas.SupplierSchema, status_code=201, tags=["retail"],
    summary="Yangi ta'minotchi qo'shish",
    description="Yangi ta'minotchi yaratish: kompaniya nomi, telefon, manzil.",
)
async def create_supplier(
    payload: schemas.SupplierInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    s = models.Supplier(
        venue_id=venue_id, name=payload.name.strip(), company_name=payload.companyName,
        phone=clean_phone(payload.phone), address=payload.address, notes=payload.notes,
    )
    if not s.name:
        raise HTTPException(400, "Ta'minotchi nomini yozing")
    if not s.phone or not payload.password:
        raise HTTPException(400, "Telefon raqam (login) va 8 xonali parolni yozing")
    _supplier_login(db, s, payload.password)
    db.add(s)
    db.flush()
    db.refresh(s)
    return _supplier_schema(db, s)


@router.patch("/api/retail/suppliers/{supplier_id}", response_model=schemas.SupplierSchema, tags=["retail"],
    summary="Ta'minotchini yangilash",
    description="Ta'minotchi ma'lumotlarini yangilash.",
)
async def update_supplier(
    supplier_id: int,
    payload: schemas.SupplierUpdate,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES)
    s = db.get(models.Supplier, supplier_id)
    if not s:
        raise HTTPException(404, "Ta'minotchi topilmadi")
    require_venue_access(user, s.venue_id)
    field_map = {"companyName": "company_name", "isActive": "is_active"}
    patch = payload.model_dump(exclude_unset=True)
    password = patch.pop("password", None)
    if "phone" in patch:
        patch["phone"] = clean_phone(patch["phone"])
    for k, v in patch.items():
        attr = field_map.get(k, k)
        setattr(s, attr, v)
    if password or "phone" in patch:
        _supplier_login(db, s, password)
    db.flush()
    db.refresh(s)
    return _supplier_schema(db, s)


@router.delete("/api/retail/suppliers/{supplier_id}", status_code=204, tags=["retail"], response_model=None,
    summary="Ta'minotchini o'chirish",
    description="Ta'minotchini bazadan o'chirish.",
)
async def delete_supplier(
    supplier_id: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_retail_role(user, RETAIL_ADMIN_ROLES)
    s = db.get(models.Supplier, supplier_id)
    if not s:
        raise HTTPException(404, "Ta'minotchi topilmadi")
    require_venue_access(user, s.venue_id)
    if db.scalar(select(models.SupplierOrder.id).where(models.SupplierOrder.supplier_id == s.id).limit(1)):
        raise HTTPException(409, "Bu ta'minotchiga berilgan buyurtmalar bor, shuning uchun uni o'chirib bo'lmaydi. Kirishini to'xtatib qo'yishingiz mumkin")
    if s.user_id and not _shared_login(db, s):
        account = db.get(models.User, s.user_id)
        if account and account.role == "supplier":
            db.delete(account)
    db.delete(s)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Price History (Narx tarixi) ---


@router.get("/api/retail/price-history/{product_id}", response_model=list[schemas.PriceHistorySchema], tags=["retail"],
    summary="Narx tarixi",
    description="Mahsulot narxining o'zgarish tarixi: eski narx, yangi narx, o'zgartirgan shaxs, sana.",
)
async def get_price_history(
    product_id: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.PriceHistorySchema]:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES)
    target = db.get(models.Product, product_id)
    if target:
        require_venue_access(user, target.venue_id)
    history = db.scalars(
        select(models.PriceHistory)
        .where(models.PriceHistory.product_id == product_id)
        .order_by(models.PriceHistory.changed_at.desc())
    ).all()
    result = []
    for h in history:
        changed_by_name = None
        if h.changed_by:
            u = db.get(models.User, h.changed_by)
            changed_by_name = (u.name or u.username) if u else None
        product = db.get(models.Product, h.product_id)
        result.append(schemas.PriceHistorySchema(
            id=h.id, productId=h.product_id,
            productName=product.name if product else None,
            oldPrice=float(h.old_price), newPrice=float(h.new_price),
            changedBy=h.changed_by, changedByName=changed_by_name,
            changedAt=h.changed_at,
        ))
    return result


# --- Barcode search ---


@router.get("/api/retail/products/barcode/{barcode}", tags=["retail"],
    summary="Shtrix-kod bo'yicha qidirish",
    description="Mahsulotni shtrix-kod (barcode) bo'yicha topish. POS kassada skaner uchun.",
)
async def search_by_barcode(
    barcode: str,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Product:
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    product = db.scalar(
        select(models.Product).where(
            (models.Product.venue_id == venue_id) &
            (models.Product.barcode == barcode)
        )
    )
    if not product:
        raise HTTPException(404, "Mahsulot topilmadi")
    return schemas.Product(
        id=product.id, venueId=product.venue_id, name=product.name,
        price=float(product.price), category=product.category,
        description=product.description, imageUrl=product.image_url,
        barcode=product.barcode, stock=product.stock,
        isAvailable=product.is_available, createdAt=product.created_at,
    )


# --- Supplier Orders (Ta'minotchidan buyurtma) ---


def _supplier_order_schema(db: Session, order: models.SupplierOrder) -> schemas.SupplierOrderSchema:
    supplier = db.get(models.Supplier, order.supplier_id) if order.supplier_id else None
    w = order.waybill
    items = []
    for item in order.items:
        product = db.get(models.Product, item.product_id) if item.product_id else None
        name = item.product_name or (item.inventory_item.name if item.inventory_item else None)
        items.append(schemas.SupplierOrderItemSchema(
            id=item.id, productId=item.product_id, productName=name,
            unit=item.unit or (product.unit if product else None),
            quantity=float(item.quantity), unitPrice=float(item.unit_price),
            total=float(item.total), unitSize=float(item.unit_size), barcode=item.barcode, expiryDate=item.expiry_date,
        ))
    return schemas.SupplierOrderSchema(
        id=order.id, venueId=order.venue_id, supplierId=order.supplier_id,
        supplierName=supplier.name if supplier else (w.from_name if w else None),
        status=order.status, totalAmount=float(order.total_amount),
        notes=order.notes, receivedAt=order.received_at,
        createdBy=order.created_by, createdAt=order.created_at,
        items=items, fromSupplier=order.from_supplier, cancelReason=order.cancel_reason,
        waybill=schemas.WaybillSchema(
            id=w.id, number=w.number, docDate=w.doc_date, fromName=w.from_name, toName=w.to_name,
            releasedBy=w.released_by, receivedBy=w.received_by,
        ) if w else None,
    )


def check_waybill_items(items: list) -> None:
    seen: list[tuple[int | None, str]] = []
    for i in items:
        key = (getattr(i, "productId", None), i.name.strip().lower())
        # Nomi bir xil ikki xil mahsulot bo'lishi mumkin: ikkalasi tanlangan bo'lsa id solishtiriladi
        if any(key[0] == o[0] if key[0] and o[0] else key[1] == o[1] for o in seen):
            raise HTTPException(400, f"\"{i.name.strip()}\" yuk xatida ikki marta yozilgan. Bitta qatorga birlashtiring")
        seen.append(key)
        batches.require_whole(i.name.strip(), i.unit, i.quantity)
    if sum(i.quantity * i.unitPrice for i in items) >= 1e10:
        raise HTTPException(400, "Summa juda katta: soni va narxini tekshiring")


def attach_waybill(db: Session, order: models.SupplierOrder, number: str | None, **fields) -> None:
    # Bir vaqtda ikki kishi saqlasa raqam takrorlanmasligi uchun do'kon qatori qulflanadi
    # (shuning uchun chaqiruvchi funksiya async emas: kutish butun serverni to'xtatmasligi kerak)
    db.get(models.Venue, order.venue_id, with_for_update=True)
    number = (number or "").strip() or str(_next_waybill_seq(db, order.venue_id))
    order.waybill = models.Waybill(
        venue_id=order.venue_id, number=number,
        seq=int(number) if number.isascii() and number.isdigit() and len(number) <= 9 else None, **fields,
    )
    db.add(order)
    db.flush()
    db.refresh(order)


def _next_waybill_seq(db: Session, venue_id: int) -> int:
    last = db.scalar(select(func.max(models.Waybill.seq)).where(models.Waybill.venue_id == venue_id))
    return (last or 0) + 1


@router.get("/api/retail/waybills/defaults", response_model=schemas.WaybillDefaults, tags=["retail"],
    summary="Yangi yuk xati uchun boshlang'ich qiymatlar",
    description="Navbatdagi raqam, do'kon nomi va qabul qiluvchi xodim.",
)
async def waybill_defaults(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.WaybillDefaults:
    require_retail_role(user, WAYBILL_ROLES)
    if not user.venueId:
        raise HTTPException(400, "Venue topilmadi")
    venue = db.get(models.Venue, user.venueId)
    return schemas.WaybillDefaults(
        number=str(_next_waybill_seq(db, user.venueId)),
        toName=venue.name if venue else "",
        receivedBy=user.name or user.username,
    )


@router.post("/api/retail/waybills", response_model=schemas.SupplierOrderSchema, status_code=201, tags=["retail"],
    summary="Yuk xati yaratish",
    description="Yuk xati (накладная) va unga bog'langan ta'minotchi buyurtmasini birga yaratadi. "
                "Ro'yxatda yo'q nomlar ham yoziladi, lekin ular qoldiqqa ta'sir qilmaydi.",
)
def create_waybill(
    payload: schemas.WaybillInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierOrderSchema:
    require_retail_role(user, WAYBILL_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    from_name, to_name = payload.fromName.strip(), payload.toName.strip()
    if not from_name or not to_name:
        raise HTTPException(400, "\"Kimdan\" va \"Kimga\" to'ldirilishi kerak")
    if payload.supplierId:
        supplier = db.get(models.Supplier, payload.supplierId)
        if not supplier or supplier.venue_id != venue_id:
            raise HTTPException(404, "Ta'minotchi topilmadi")
    check_waybill_items(payload.items)
    order = models.SupplierOrder(
        venue_id=venue_id, supplier_id=payload.supplierId,
        total_amount=sum(i.quantity * i.unitPrice for i in payload.items), created_by=user.id,
    )
    for i in payload.items:
        name, unit, unit_size = i.name.strip(), (i.unit or "").strip() or None, 1
        if not name:
            raise HTTPException(400, "Mahsulot nomi bo'sh")
        if i.productId:
            product = db.get(models.Product, i.productId)
            if not product or product.venue_id != venue_id:
                raise HTTPException(404, "Mahsulot topilmadi")
            name, unit = product.name, unit or product.unit
            if unit != product.unit:
                # Boshqa birlikni qoldiqqa qo'shib bo'lmaydi: faqat mahsulotning o'z qadog'i
                if unit != product.pack_unit or not product.pack_size:
                    raise HTTPException(400, f"\"{name}\" uchun \"{unit}\" birligi mos emas")
                unit_size = product.pack_size
        order.items.append(models.SupplierOrderItem(
            product_id=i.productId, product_name=name, unit=unit, unit_size=unit_size,
            quantity=i.quantity, unit_price=i.unitPrice, total=i.quantity * i.unitPrice,
        ))
    attach_waybill(
        db, order, payload.number, doc_date=payload.docDate, from_name=from_name, to_name=to_name,
        released_by=(payload.releasedBy or "").strip() or None,
        received_by=(payload.receivedBy or "").strip() or None,
    )
    return _supplier_order_schema(db, order)


@router.get("/api/retail/supplier-orders", response_model=list[schemas.SupplierOrderSchema], tags=["retail"],
    summary="Ta'minotchidan buyurtmalar",
    description="Ta'minotchilarga berilgan buyurtmalar ro'yxati: holat, summa, mahsulotlar.",
)
async def list_supplier_orders(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierOrderSchema]:
    require_retail_role(user, WAYBILL_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    orders = db.scalars(
        select(models.SupplierOrder)
        .where(models.SupplierOrder.venue_id == venue_id)
        .order_by(models.SupplierOrder.created_at.desc())
    ).all()
    return [_supplier_order_schema(db, o) for o in orders]


@router.post("/api/retail/supplier-orders", response_model=schemas.SupplierOrderSchema, status_code=201, tags=["retail"],
    summary="Ta'minotchiga buyurtma berish",
    description="Ta'minotchiga yangi buyurtma yaratish: mahsulotlar va miqdorlar ro'yxati.",
)
async def create_supplier_order(
    payload: schemas.SupplierOrderInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierOrderSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    supplier = db.get(models.Supplier, payload.supplierId)
    if not supplier or supplier.venue_id != venue_id:
        raise HTTPException(404, "Ta'minotchi topilmadi")
    order = models.SupplierOrder(
        venue_id=venue_id, supplier_id=supplier.id,
        total_amount=sum(i.quantity * i.unitPrice for i in payload.items),
        notes=payload.notes, created_by=user.id,
    )
    for i in payload.items:
        product = db.get(models.Product, i.productId)
        if not product or product.venue_id != venue_id:
            raise HTTPException(404, "Mahsulot topilmadi")
        order.items.append(models.SupplierOrderItem(
            product_id=product.id, product_name=product.name,
            quantity=i.quantity, unit_price=i.unitPrice, total=i.quantity * i.unitPrice,
        ))
    db.add(order)
    db.flush()
    db.refresh(order)
    return _supplier_order_schema(db, order)


@router.patch("/api/retail/supplier-orders/{order_id}/status", response_model=schemas.SupplierOrderSchema, tags=["retail"],
    summary="Buyurtma holatini yangilash",
    description="Ta'minotchi buyurtmasi holatini yangilash: pending → shipped → delivered / cancelled. Qabul qilinganda ombor avtomatik to'ldiriladi.",
)
def update_supplier_order_status(
    order_id: int,
    payload: schemas.SupplierOrderStatusUpdate,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierOrderSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    # Qator qulflanadi: ikki marta bosilsa ham qoldiq bir marta oshadi.
    # Funksiya ataylab async emas: qulfni kutish butun serverni to'xtatmasligi kerak.
    order = db.get(models.SupplierOrder, order_id, with_for_update=True)
    if not order:
        raise HTTPException(404, "Buyurtma topilmadi")
    require_venue_access(user, order.venue_id)
    if order.status != "pending":
        raise HTTPException(400, "Buyurtma allaqachon qabul qilingan yoki bekor qilingan")
    if order.from_supplier and payload.status == "received":
        raise HTTPException(400, "Ta'minotchi yuborgan yuk xati mahsulotlarini ko'rib chiqib qabul qilinadi")
    order.status = payload.status
    if payload.status == "cancelled":
        order.cancel_reason = (payload.reason or "").strip() or None
    if payload.status == "received":
        order.received_at = datetime.now(timezone.utc)
        # Auto-add inventory quantities
        items = db.scalars(
            select(models.SupplierOrderItem)
            .where(models.SupplierOrderItem.supplier_order_id == order.id)
            .order_by(models.SupplierOrderItem.product_id, models.SupplierOrderItem.id)
        ).all()
        products = {i: batches.lock_product(db, i) for i in sorted({i.product_id for i in items if i.product_id})}
        for item in items:
            product = products.get(item.product_id)
            if product:
                batches.receive(
                    db, product, batches.exact(item.quantity * item.unit_size),
                    batches.exact(item.unit_price / item.unit_size), order.id, created_by=user.id,
                )
                continue
            inv = item.inventory_item
            if inv:
                inv.quantity = float(inv.quantity) + float(item.quantity)
                inv.cost_price = float(item.unit_price)
                db.add(models.InventoryTransaction(
                    venue_id=order.venue_id, item_id=inv.id,
                    type="in", quantity=float(item.quantity),
                    note=f"Ta'minotchi buyurtmasi #{order.id}", created_by=user.id,
                ))
    db.commit()
    db.refresh(order)
    return _supplier_order_schema(db, order)


@router.get("/api/retail/supplier-orders/incoming-count", tags=["retail"],
    summary="Tasdiq kutayotgan yuk xatlari soni",
    description="Ta'minotchilar o'z kabinetidan yuborgan, hali ko'rib chiqilmagan yuk xatlari.",
)
def incoming_count(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> dict[str, int]:
    require_retail_role(user, WAYBILL_ROLES)
    return {"count": db.scalar(select(func.count()).select_from(models.SupplierOrder).where(
        models.SupplierOrder.venue_id == user.venueId, models.SupplierOrder.status == "pending",
        models.SupplierOrder.from_supplier.is_(True))) or 0}


@router.post("/api/retail/supplier-orders/{order_id}/accept", response_model=schemas.SupplierOrderSchema, tags=["retail"],
    summary="Ta'minotchi yuk xatini qabul qilish",
    description="Har bir qator do'kondagi mahsulotga biriktiriladi yoki yangi mahsulot ochiladi, so'ng hammasi omborga alohida partiya bo'lib kiradi.",
)
def accept_supplier_order(
    order_id: int,
    payload: schemas.AcceptWaybillInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierOrderSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    order = db.get(models.SupplierOrder, order_id, with_for_update=True)
    if not order:
        raise HTTPException(404, "Yuk xati topilmadi")
    require_venue_access(user, order.venue_id)
    if order.status != "pending" or not order.from_supplier:
        raise HTTPException(400, "Yuk xati allaqachon ko'rib chiqilgan yoki ta'minotchi uni qaytarib olgan")
    choices = {c.itemId: c for c in payload.items}
    if len(choices) != len(payload.items) or choices.keys() != {i.id for i in order.items}:
        raise HTTPException(400, "Yuk xatidagi har bir mahsulot bir martadan ko'rsatilishi kerak")
    products = {i: batches.lock_product(db, i) for i in sorted({c.productId for c in payload.items if c.productId})}
    if any(not p or p.venue_id != order.venue_id for p in products.values()):
        raise HTTPException(404, "Mahsulot topilmadi")
    for item in order.items:
        choice, price = choices[item.id], batches.exact(choices[item.id].price)
        product = products.get(choice.productId)
        if not product:
            if item.barcode and (taken := db.scalar(select(models.Product.name).where(
                models.Product.venue_id == order.venue_id, models.Product.barcode == item.barcode).limit(1))):
                raise HTTPException(400, f"\"{item.product_name}\" shtrix-kodi do'kondagi \"{taken}\" mahsulotida bor: yangi ochmasdan o'shani tanlang")
            product = models.Product(
                venue_id=order.venue_id, name=item.product_name, price=price, cost_price=0, stock=0,
                category=(choice.category or "").strip() or "Boshqa", unit=item.unit or "dona", barcode=item.barcode,
                pack_size=1, is_scale=item.unit == "kg", is_available=True,
            )
            db.add(product)
            db.flush()
        elif price != batches.exact(product.price):
            db.add(models.PriceHistory(product_id=product.id, old_price=product.price, new_price=price, changed_by=user.id))
            product.price = price
        # Ta'minotchi dona bilan qadoqni adashtirgan bo'lsa do'kon to'g'rilaydi; soni va narxi o'zgarmaydi
        own_units = (product.unit, product.pack_unit)
        if choice.unit and choice.unit in own_units and item.unit in own_units:
            item.unit = choice.unit
        if not item.unit or item.unit == product.unit:
            size = 1
        elif item.unit == product.pack_unit and product.pack_size:
            size = product.pack_size
        elif choice.unitSize:
            size = choice.unitSize
        else:
            raise HTTPException(400, f"\"{item.product_name}\": 1 {item.unit} nechta {product.unit} ekanini yozing")
        item.product_id, item.unit_size = product.id, round(float(size), 3)
        if item.unit_size <= 0:
            raise HTTPException(400, f"\"{item.product_name}\": birlik hajmi juda kichik")
        if not product.is_scale:
            batches.require_whole(item.product_name, product.unit, batches.exact(item.quantity) * batches.exact(item.unit_size))
        batches.receive(
            db, product, batches.exact(item.quantity) * batches.exact(item.unit_size),
            batches.exact(batches.exact(item.unit_price) / batches.exact(item.unit_size)), order.id,
            expiry_date=item.expiry_date, created_by=user.id,
        )
    order.status, order.received_at = "received", datetime.now(timezone.utc)
    if order.waybill and not order.waybill.received_by:
        order.waybill.received_by = user.name or user.username
    db.commit()
    db.refresh(order)
    return _supplier_order_schema(db, order)


@router.delete("/api/retail/supplier-orders/{order_id}", status_code=204, tags=["retail"], response_model=None,
    summary="Bekor qilingan buyurtmani o'chirish",
    description="Faqat bekor qilingan buyurtma yuk xati va qatorlari bilan butunlay o'chiriladi.",
)
def delete_supplier_order(
    order_id: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> None:
    require_retail_role(user, WAYBILL_ROLES)
    order = db.get(models.SupplierOrder, order_id, with_for_update=True)
    if not order:
        raise HTTPException(404, "Buyurtma topilmadi")
    require_venue_access(user, order.venue_id)
    # Qabul qilingan buyurtma qoldiq va partiyalarga bog'liq, kutilayotgani hali kuchda
    if order.status != "cancelled":
        raise HTTPException(400, "Faqat bekor qilingan buyurtmani o'chirish mumkin")
    db.delete(order)
    db.commit()


@router.get("/api/retail/products/{product_id}/batches", response_model=list[schemas.ProductBatchSchema], tags=["retail"],
    summary="Mahsulot partiyalari",
    description="Avval ochiq partiyalar sotilish tartibida (eskisi birinchi), keyin oxirgi 20 ta tugagani.",
)
async def list_product_batches(
    product_id: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.ProductBatchSchema]:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    product = db.get(models.Product, product_id)
    if not product:
        raise HTTPException(404, "Mahsulot topilmadi")
    require_venue_access(user, product.venue_id)
    finished = db.scalars(
        select(models.ProductBatch)
        .where(models.ProductBatch.product_id == product_id, models.ProductBatch.remaining <= 0)
        .order_by(models.ProductBatch.id.desc()).limit(20)
    ).all()
    sale = models.BatchSale
    sold = {row.batch_id: row for row in db.execute(
        select(
            sale.batch_id, func.sum(sale.quantity).label("quantity"), func.sum(sale.revenue).label("revenue"),
            func.sum(sale.cost).label("cost"), func.count().label("rows"), func.count(sale.cost).label("known"),
        ).join(models.ProductBatch, models.ProductBatch.id == sale.batch_id)
        .where(models.ProductBatch.product_id == product_id).group_by(sale.batch_id)
    )}
    result = []
    for b in batches.open_batches(db, product) + list(finished):
        s = sold.get(b.id)
        order = db.get(models.SupplierOrder, b.supplier_order_id) if b.supplier_order_id else None
        result.append(schemas.ProductBatchSchema(
            id=b.id, source=b.source, quantity=b.quantity, remaining=b.remaining,
            unitCost=b.unit_cost, createdAt=b.created_at,
            waybillNumber=order.waybill.number if order and order.waybill else None,
            supplierName=_supplier_order_schema(db, order).supplierName if order else None,
            lotNumber=batches.lot_label(b), expiryDate=str(b.expiry_date) if b.expiry_date else None,
            soldQuantity=float(s.quantity) if s else 0,
            revenue=float(s.revenue) if s else 0,
            # Tan narxi noma'lum sotuv bo'lsa, foyda ko'rsatilmaydi
            profit=float(s.revenue - s.cost) if s and s.known == s.rows else (None if s else 0),
        ))
    return result


@router.post("/api/retail/products/{product_id}/receive", response_model=schemas.Product, tags=["retail"],
    summary="Mahsulot kirimi",
    description="Kelgan tovarni alohida partiya qilib qoldiqqa qo'shadi; sotuv narxi berilsa yangilaydi.",
)
def receive_product(
    product_id: int,
    payload: schemas.ProductReceiveInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Product:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + RETAIL_WAREHOUSE_ROLES + ("shop_worker",))
    product = batches.lock_product(db, product_id)
    if not product:
        raise HTTPException(404, "Mahsulot topilmadi")
    require_venue_access(user, product.venue_id)
    changes_price = payload.price is not None and batches.exact(payload.price) != batches.exact(product.price)
    if changes_price and user.role not in RETAIL_ADMIN_ROLES + ("warehouse_manager",):
        raise HTTPException(403, "Sotuv narxini faqat admin yoki omborchi o'zgartira oladi")
    if not batches.is_retail(db, product.venue_id):
        raise HTTPException(400, "Kirim faqat do'kon mahsulotlari uchun")
    repeated = db.scalar(select(models.ProductBatch.id).where(
        models.ProductBatch.product_id == product.id, models.ProductBatch.request_id == payload.requestId,
    ).limit(1))
    if not repeated:
        if not product.is_scale:
            batches.require_whole(product.name, product.unit, payload.quantity)
        batches.receive(
            db, product, batches.exact(payload.quantity), batches.exact(payload.unitCost),
            source="receipt", request_id=payload.requestId,
            lot_number=(payload.lotNumber or "").strip() or None, expiry_date=payload.expiryDate, created_by=user.id,
        )
        if changes_price:
            db.add(models.PriceHistory(
                product_id=product.id, old_price=product.price, new_price=payload.price, changed_by=user.id,
            ))
            product.price = payload.price
    db.commit()
    db.refresh(product)
    return product_to_schema(product)


# --- Inventory Alerts (Kam qolgan mahsulotlar) ---


@router.get("/api/retail/inventory/alerts", response_model=list[schemas.InventoryAlert], tags=["retail"],
    summary="Retail ombor ogohlantirishlari",
    description="Do'konda qoldig'i 10 va undan kam (yoki tugagan) mahsulotlar.",
)
async def retail_inventory_alerts(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryAlert]:
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    # Do'kon qoldig'i products jadvalida yuritiladi; chegara Omborxona sahifasidagi bilan bir xil
    products = db.scalars(
        select(models.Product)
        .where(models.Product.venue_id == venue_id, func.coalesce(models.Product.stock, 0) <= LOW_STOCK_LIMIT)
        .order_by(func.coalesce(models.Product.stock, 0), models.Product.name)
    ).all()
    return [
        schemas.InventoryAlert(
            id=p.id, name=p.name, unit=p.unit,
            quantity=float(p.stock or 0), minQuantity=LOW_STOCK_LIMIT,
        )
        for p in products
    ]


def require_retail_role(user: schemas.User, allowed: tuple[str, ...]) -> None:
    if user.role not in allowed:
        raise HTTPException(status_code=403, detail="Ruxsat yo'q")


# ---------------------------------------------------------------------------
# Retail Sales
# ---------------------------------------------------------------------------

def _round_tiyin(value: float) -> float:
    """Half-up to 0.01, matching roundTiyin in the POS page."""
    return math.floor(round(value * 100, 4) + 0.5) / 100


@router.post("/api/venues/{venue_id}/retail/sales", response_model=schemas.RetailSale, status_code=201)
def create_retail_sale(
    venue_id: int,
    payload: schemas.RetailSaleInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + ("owner",))
    require_venue_access(user, venue_id)
    return record_sale(venue_id, payload, db, user)


def record_sale(venue_id: int, payload: schemas.RetailSaleInput, db: Session, user: schemas.User):
    """Savdoni yozadi va qoldiqni kamaytiradi. Ruxsatni chaqiruvchi tekshiradi."""
    items_total = 0
    model_items = []
    item_parts = []
    # Bir xil tartibda qulflanadi: qabul bilan o'zaro qulflanib qolmasin
    products = {i: batches.lock_product(db, i) for i in sorted({i.productId for i in payload.items})}
    for item in payload.items:
        item_total = _round_tiyin(item.quantity * item.unitPrice * (1 - item.discountPct / 100))
        items_total += item_total
        product = products.get(item.productId)
        qty = batches.exact(item.quantity)
        parts: list = []
        cost = batches.sell(db, product, qty, parts) if product and product.venue_id == venue_id else None
        item_parts.append((parts, qty, batches.exact(item_total)))
        model_items.append(models.OrderItem(
            product_id=item.productId,
            product_name=item.productName,
            quantity=item.quantity,
            unit_price=item.unitPrice,
            discount_pct=item.discountPct,
            total=item_total,
            cost_price=cost / qty if cost is not None and qty else None,
            cost_total=cost,
        ))
    # discountPct already includes every discount; discountAmount is informational.
    final_total = max(0, _round_tiyin(items_total))
    customer_id = payload.customerId
    customer_name = None
    # Qarzga sotuvda mijozni avtomatik topish/yaratish
    debt_amt = payload.debtAmount or 0
    if debt_amt > 0 and payload.debtCustomerName:
        phone = clean_phone(payload.debtCustomerPhone)
        name = payload.debtCustomerName.strip()
        existing = db.get(models.Customer, customer_id) if customer_id else None
        if existing and existing.venue_id != venue_id:
            existing = None
        if not existing and phone:
            existing = db.scalars(select(models.Customer).where(
                models.Customer.venue_id == venue_id,
                models.Customer.phone.in_([phone, phone.removeprefix("+998")]),
            )).first()
        if not existing and name:
            existing = db.scalars(select(models.Customer).where(
                models.Customer.venue_id == venue_id,
                models.Customer.name == name,
            )).first()
        if existing:
            customer_id = existing.id
            customer_name = existing.name
        else:
            new_cust = models.Customer(venue_id=venue_id, name=name, phone=phone)
            db.add(new_cust)
            db.flush()
            customer_id = new_cust.id
            customer_name = new_cust.name
    elif customer_id:
        cust = db.get(models.Customer, customer_id)
        if cust and cust.venue_id == venue_id:
            customer_name = cust.name
    order = models.Order(
        venue_id=venue_id,
        customer_id=customer_id,
        cashier_id=user.id,
        cashier_name=user.name or user.username,
        total_amount=final_total,
        discount_amount=payload.discountAmount or 0,
        promo_code=payload.promoCode,
        payment_type=payload.paymentType,
        cash_amount=payload.cashAmount or None,
        card_amount=payload.cardAmount or None,
        transfer_amount=payload.transferAmount or None,
        debt_amount=payload.debtAmount or None,
        debt_customer_name=payload.debtCustomerName,
        debt_customer_phone=clean_phone(payload.debtCustomerPhone),
        status="debt" if payload.debtAmount and payload.debtAmount > 0 else "completed",
        source="retail_pos",
        notes=payload.notes,
    )
    db.add(order)
    db.flush()
    for mi in model_items:
        mi.order_id = order.id
        db.add(mi)
    db.flush()
    # Tushum (chegirmadan keyingi) partiyalarga miqdoriga qarab bo'linadi
    for mi, (parts, qty, total) in zip(model_items, item_parts):
        for batch_id, part, part_cost in parts:
            db.add(models.BatchSale(
                batch_id=batch_id, order_item_id=mi.id, quantity=part,
                revenue=batches.exact(total * part / qty), cost=part_cost,
            ))
    # Qarz yozuvini yaratish
    if debt_amt > 0 and customer_id:
        debt = models.Debt(
            venue_id=venue_id,
            customer_id=customer_id,
            order_id=order.id,
            amount=debt_amt,
            paid_amount=0,
            status="unpaid",
        )
        db.add(debt)
    db.commit()
    db.refresh(order)
    return schemas.RetailSale(
        id=order.id,
        venueId=order.venue_id,
        cashierId=order.cashier_id,
        cashierName=order.cashier_name,
        customerId=order.customer_id,
        customerName=customer_name,
        totalAmount=float(order.total_amount),
        discountAmount=float(order.discount_amount or 0),
        promoCode=order.promo_code,
        paymentType=order.payment_type,
        status=order.status,
        cashAmount=float(order.cash_amount or 0),
        cardAmount=float(order.card_amount or 0),
        transferAmount=float(order.transfer_amount or 0),
        debtAmount=float(order.debt_amount or 0),
        debtCustomerName=order.debt_customer_name,
        debtCustomerPhone=order.debt_customer_phone,
        notes=order.notes,
        items=[schemas.RetailSaleItem(
            id=i.id, productId=i.product_id, productName=i.product_name,
            quantity=i.quantity, unitPrice=float(i.unit_price),
            discountPct=float(i.discount_pct), total=float(i.total),
        ) for i in db.scalars(select(models.OrderItem).where(models.OrderItem.order_id == order.id)).all()],
        createdAt=order.created_at,
    )


@router.get("/api/venues/{venue_id}/retail/sales", response_model=list[schemas.RetailSale])
async def list_retail_sales(
    venue_id: int,
    day: str = Query(None, description="YYYY-MM-DD format"),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + ("owner",))
    require_venue_access(user, venue_id)
    q = select(models.Order).where(
        models.Order.venue_id == venue_id,
        models.Order.source == "retail_pos",
    ).order_by(models.Order.created_at.desc())
    if day:
        target_date = date.fromisoformat(day)
        begin, finish = local_day_range(target_date)
        q = q.where(models.Order.created_at >= begin, models.Order.created_at < finish)
    orders = db.scalars(q).all()
    # Mahsulotlar va mijozlar har savdo uchun alohida emas, birdan olinadi
    lines: dict[int, list] = {}
    for line in db.scalars(select(models.OrderItem).where(
        models.OrderItem.order_id.in_(q.with_only_columns(models.Order.id).order_by(None))
    ).order_by(models.OrderItem.id)):
        lines.setdefault(line.order_id, []).append(line)
    names = dict(db.execute(select(models.Customer.id, models.Customer.name).where(
        models.Customer.venue_id == venue_id,
        models.Customer.id.in_(q.with_only_columns(models.Order.customer_id).order_by(None)),
    )).tuples().all())
    result = []
    for o in orders:
        items = lines.get(o.id, [])
        customer_name = names.get(o.customer_id)
        result.append(schemas.RetailSale(
            id=o.id,
            venueId=o.venue_id,
            cashierId=o.cashier_id,
            cashierName=o.cashier_name,
            customerId=o.customer_id,
            customerName=customer_name,
            totalAmount=float(o.total_amount),
            discountAmount=float(getattr(o, "discount_amount", 0) or 0),
            promoCode=getattr(o, "promo_code", None),
            paymentType=o.payment_type,
            status=o.status,
            cashAmount=float(getattr(o, "cash_amount", 0) or 0),
            cardAmount=float(getattr(o, "card_amount", 0) or 0),
            transferAmount=float(getattr(o, "transfer_amount", 0) or 0),
            debtAmount=float(getattr(o, "debt_amount", 0) or 0),
            debtCustomerName=getattr(o, "debt_customer_name", None),
            debtCustomerPhone=getattr(o, "debt_customer_phone", None),
            notes=o.notes,
            items=[schemas.RetailSaleItem(
                id=i.id, productId=i.product_id, productName=i.product_name,
                quantity=i.quantity, unitPrice=float(i.unit_price),
                discountPct=float(i.discount_pct), total=float(i.total),
            ) for i in items],
            createdAt=o.created_at,
        ))
    return result


@router.get("/api/venues/{venue_id}/retail/sales/{sale_id}", response_model=schemas.RetailSale)
async def get_retail_sale(
    venue_id: int,
    sale_id: int,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + ("owner",))
    require_venue_access(user, venue_id)
    order = db.get(models.Order, sale_id)
    if not order or order.venue_id != venue_id:
        raise HTTPException(404, "Sotuv topilmadi")
    items = db.scalars(select(models.OrderItem).where(models.OrderItem.order_id == order.id)).all()
    customer_name = None
    if order.customer_id:
        cust = db.get(models.Customer, order.customer_id)
        if cust:
            customer_name = cust.name
    return schemas.RetailSale(
        id=order.id,
        venueId=order.venue_id,
        cashierId=order.cashier_id,
        cashierName=order.cashier_name,
        customerId=order.customer_id,
        customerName=customer_name,
        totalAmount=float(order.total_amount),
        discountAmount=float(getattr(order, "discount_amount", 0) or 0),
        promoCode=getattr(order, "promo_code", None),
        paymentType=order.payment_type,
        status=order.status,
        cashAmount=float(getattr(order, "cash_amount", 0) or 0),
        cardAmount=float(getattr(order, "card_amount", 0) or 0),
        transferAmount=float(getattr(order, "transfer_amount", 0) or 0),
        debtAmount=float(getattr(order, "debt_amount", 0) or 0),
        debtCustomerName=getattr(order, "debt_customer_name", None),
        debtCustomerPhone=getattr(order, "debt_customer_phone", None),
        notes=order.notes,
        items=[schemas.RetailSaleItem(
            id=i.id, productId=i.product_id, productName=i.product_name,
            quantity=i.quantity, unitPrice=float(i.unit_price),
            discountPct=float(i.discount_pct), total=float(i.total),
        ) for i in items],
        createdAt=order.created_at,
    )


# ── Venue Detail ──
@router.get("/api/venues/{venue_id}/detail", response_model=schemas.VenueDetail)
async def get_venue_detail(
    venue_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    v = db.get(models.Venue, venue_id)
    if not v:
        raise HTTPException(404, "Venue not found")
    admins = db.scalars(
        select(models.User)
        .where(
            (models.User.id == v.admin_id)
            | ((models.User.venue_id == venue_id) & models.User.role.in_(["admin", "shop_admin"]))
        )
        .order_by(models.User.id)
    ).all()
    return schemas.VenueDetail(
        id=v.id, name=v.name, vertical=v.vertical, type=v.type,
        logoUrl=v.logo_url, address=v.address, phone=v.phone, email=v.email,
        instagram=v.instagram, telegram=v.telegram, facebook=v.facebook,
        inn=v.inn, region=v.region, district=v.district, mahalla=v.mahalla,
        latitude=float(v.latitude) if v.latitude is not None else None,
        longitude=float(v.longitude) if v.longitude is not None else None,
        telegramBotConnected=bool(v.telegram_bot_token),
        admins=[schemas.VenueAdminInfo(name=a.name or a.username, username=a.username, phone=a.phone) for a in admins],
        createdAt=v.created_at,
    )


# ── Promo Codes ──
import random, string

def _generate_code(length: int = 8) -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=length))

def _promo_out(p: models.PromoCode) -> schemas.PromoCodeOut:
    return schemas.PromoCodeOut(
        id=p.id, code=p.code, discountPercent=p.discount_percent,
        discountAmount=p.discount_amount, minOrder=p.min_order,
        maxUses=p.max_uses, usedCount=p.used_count, isActive=p.is_active,
        startDate=p.start_date, endDate=p.end_date,
        description=p.description, createdAt=p.created_at,
    )

@router.get("/api/venues/{venue_id}/promo-codes", response_model=list[schemas.PromoCodeOut])
async def list_promo_codes(
    venue_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    rows = db.scalars(
        select(models.PromoCode).where(models.PromoCode.venue_id == venue_id).order_by(models.PromoCode.id.desc())
    ).all()
    return [_promo_out(p) for p in rows]

@router.post("/api/venues/{venue_id}/promo-codes", response_model=schemas.PromoCodeOut, status_code=201)
async def create_promo_code(
    venue_id: int,
    payload: schemas.PromoCodeInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    code = payload.code or _generate_code()
    p = models.PromoCode(
        venue_id=venue_id, code=code,
        discount_percent=payload.discountPercent, discount_amount=payload.discountAmount,
        min_order=payload.minOrder, max_uses=payload.maxUses,
        start_date=payload.startDate, end_date=payload.endDate,
        description=payload.description,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return _promo_out(p)

@router.put("/api/venues/{venue_id}/promo-codes/{promo_id}", response_model=schemas.PromoCodeOut)
async def update_promo_code(
    venue_id: int, promo_id: int,
    payload: schemas.PromoCodeInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, "Promo code not found")
    p.code = payload.code or p.code
    p.discount_percent = payload.discountPercent
    p.discount_amount = payload.discountAmount
    p.min_order = payload.minOrder
    p.max_uses = payload.maxUses
    p.start_date = payload.startDate
    p.end_date = payload.endDate
    p.description = payload.description
    db.commit()
    db.refresh(p)
    return _promo_out(p)

@router.patch("/api/venues/{venue_id}/promo-codes/{promo_id}/toggle", response_model=schemas.PromoCodeOut)
async def toggle_promo_code(
    venue_id: int, promo_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, "Promo code not found")
    p.is_active = not p.is_active
    db.commit()
    db.refresh(p)
    return _promo_out(p)

@router.delete("/api/venues/{venue_id}/promo-codes/{promo_id}", status_code=204)
async def delete_promo_code(
    venue_id: int, promo_id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, "Promo code not found")
    db.delete(p)
    db.commit()

