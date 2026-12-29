"""Router: Retail"""
from __future__ import annotations

import math
from datetime import datetime, timezone, date
from decimal import Decimal

from fastapi import Depends, HTTPException, Query, status, Response
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from ..i18n import tr, trn, trv
from ..ai_data import LOW_STOCK_LIMIT
from .. import auth, batches, models, promo, returns, schemas, subscription
from ..paging import Page, matches
from ..routing import APIRouter
from ..db import get_db
from ..helpers import clean_phone, exact, local_day_range, phone_owner, product_to_schema, require_venue_access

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
        raise HTTPException(400, tr("Parol 8 ta belgidan iborat bo'lsin, bo'sh joysiz"))
    account = db.get(models.User, s.user_id) if s.user_id else None
    if not account and not password:
        return
    if not s.phone:
        raise HTTPException(400, tr("Telefon raqam ta'minotchining logini: uni yozing"))
    same_phone = phone_owner(db, s.phone, account.id if account else None)
    if account:
        changes_phone = account.phone != s.phone
        if (changes_phone or password) and _shared_login(db, s):
            raise HTTPException(409, tr("Bu ta'minotchi boshqa do'kon bilan ham ishlaydi: login va parolini faqat o'zi almashtira oladi"))
        if changes_phone:
            if same_phone:
                raise HTTPException(409, tr("Bu telefon raqam tizimda boshqa foydalanuvchiga tegishli"))
            account.phone = s.phone
        if password:
            account.password_hash = auth.hash_password(password)
        return
    if same_phone:
        if same_phone.role != "supplier":
            raise HTTPException(409, tr("Bu telefon raqam tizimda boshqa foydalanuvchiga tegishli"))
        if db.scalar(select(models.Supplier.id).where(
            models.Supplier.user_id == same_phone.id, models.Supplier.venue_id == s.venue_id, models.Supplier.id != (s.id or 0))):
            raise HTTPException(409, tr("Bu telefon raqamli ta'minotchi ro'yxatda bor"))
        # Boshqa do'kon ochgan akkaunt: paroli o'zgarmaydi
        s.user_id = same_phone.id
        return
    account = models.User(
        password_hash=auth.hash_password(password), name=s.name, phone=s.phone, role="supplier",
    )
    db.add(account)
    db.flush()
    s.user_id = account.id


@router.get("/api/retail/suppliers", response_model=list[schemas.SupplierSchema], tags=["retail"],
    summary="Ta'minotchilar ro'yxati",
    description="Retail korxona ta'minotchilari (yetkazib beruvchilar) ro'yxati.",
)
async def list_suppliers(
    search: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierSchema]:
    require_retail_role(user, WAYBILL_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, tr("Korxona topilmadi"))
    q = select(models.Supplier).where(models.Supplier.venue_id == venue_id).order_by(models.Supplier.name, models.Supplier.id)
    found = matches(search, models.Supplier.name, models.Supplier.company_name, models.Supplier.phone)
    suppliers = page.rows(db, q if found is None else q.where(found))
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
        raise HTTPException(400, tr("Korxona topilmadi"))
    s = models.Supplier(
        venue_id=venue_id, name=payload.name.strip(), company_name=payload.companyName,
        phone=clean_phone(payload.phone), address=payload.address, notes=payload.notes,
    )
    if not s.name:
        raise HTTPException(400, tr("Ta'minotchi nomini yozing"))
    if not s.phone or not payload.password:
        raise HTTPException(400, tr("Telefon raqam (login) va 8 xonali parolni yozing"))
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
        raise HTTPException(404, tr("Ta'minotchi topilmadi"))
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
        raise HTTPException(404, tr("Ta'minotchi topilmadi"))
    require_venue_access(user, s.venue_id)
    if db.scalar(select(models.SupplierOrder.id).where(models.SupplierOrder.supplier_id == s.id).limit(1)):
        raise HTTPException(409, tr("Bu ta'minotchiga berilgan buyurtmalar bor, shuning uchun uni o'chirib bo'lmaydi. Kirishini to'xtatib qo'yishingiz mumkin"))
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
    page: Page = Depends(),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.PriceHistorySchema]:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES)
    target = db.get(models.Product, product_id)
    if target:
        require_venue_access(user, target.venue_id)
    history = page.rows(db,
        select(models.PriceHistory)
        .where(models.PriceHistory.product_id == product_id)
        .order_by(models.PriceHistory.changed_at.desc(), models.PriceHistory.id.desc())
    )
    result = []
    for h in history:
        changed_by_name = None
        if h.changed_by:
            u = db.get(models.User, h.changed_by)
            changed_by_name = (u.name or u.phone) if u else None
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
        raise HTTPException(400, tr("Korxona topilmadi"))
    product = db.scalar(
        select(models.Product).where(
            (models.Product.venue_id == venue_id) &
            (models.Product.barcode == barcode)
        ).order_by(models.Product.id).limit(1)
    )
    if not product:
        raise HTTPException(404, tr("Mahsulot topilmadi"))
    return product_to_schema(product)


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
            raise HTTPException(400, tr("\"{0}\" yuk xatida ikki marta yozilgan. Bitta qatorga birlashtiring", i.name.strip()))
        seen.append(key)
        batches.require_whole(i.name.strip(), i.unit, i.quantity)
    if sum(i.quantity * i.unitPrice for i in items) >= 1e10:
        raise HTTPException(400, tr("Summa juda katta: soni va narxini tekshiring"))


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
        raise HTTPException(400, tr("Korxona topilmadi"))
    venue = db.get(models.Venue, user.venueId)
    return schemas.WaybillDefaults(
        number=str(_next_waybill_seq(db, user.venueId)),
        toName=venue.name if venue else "",
        receivedBy=user.name or user.phone,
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
        raise HTTPException(400, tr("Korxona topilmadi"))
    from_name, to_name = payload.fromName.strip(), payload.toName.strip()
    if not from_name or not to_name:
        raise HTTPException(400, tr("\"Kimdan\" va \"Kimga\" to'ldirilishi kerak"))
    if payload.supplierId:
        supplier = db.get(models.Supplier, payload.supplierId)
        if not supplier or supplier.venue_id != venue_id:
            raise HTTPException(404, tr("Ta'minotchi topilmadi"))
    check_waybill_items(payload.items)
    order = models.SupplierOrder(
        venue_id=venue_id, supplier_id=payload.supplierId,
        total_amount=sum(i.quantity * i.unitPrice for i in payload.items), created_by=user.id,
    )
    for i in payload.items:
        name, unit, unit_size = i.name.strip(), (i.unit or "").strip() or None, 1
        if not name:
            raise HTTPException(400, tr("Mahsulot nomi bo'sh"))
        if i.productId:
            product = db.get(models.Product, i.productId)
            if not product or product.venue_id != venue_id:
                raise HTTPException(404, tr("Mahsulot topilmadi"))
            name, unit = product.name, unit or product.unit
            if unit != product.unit:
                # Boshqa birlikni qoldiqqa qo'shib bo'lmaydi: faqat mahsulotning o'z qadog'i
                if unit != product.pack_unit or not product.pack_size:
                    raise HTTPException(400, tr("\"{0}\" uchun \"{1}\" birligi mos emas", name, trv(unit)))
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
    page: Page = Depends(),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierOrderSchema]:
    require_retail_role(user, WAYBILL_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, tr("Korxona topilmadi"))
    orders = page.rows(db,
        select(models.SupplierOrder)
        .where(models.SupplierOrder.venue_id == venue_id)
        .order_by(models.SupplierOrder.created_at.desc(), models.SupplierOrder.id.desc())
    )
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
        raise HTTPException(400, tr("Korxona topilmadi"))
    supplier = db.get(models.Supplier, payload.supplierId)
    if not supplier or supplier.venue_id != venue_id:
        raise HTTPException(404, tr("Ta'minotchi topilmadi"))
    order = models.SupplierOrder(
        venue_id=venue_id, supplier_id=supplier.id,
        total_amount=sum(i.quantity * i.unitPrice for i in payload.items),
        notes=payload.notes, created_by=user.id,
    )
    for i in payload.items:
        product = db.get(models.Product, i.productId)
        if not product or product.venue_id != venue_id:
            raise HTTPException(404, tr("Mahsulot topilmadi"))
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
        raise HTTPException(404, tr("Buyurtma topilmadi"))
    require_venue_access(user, order.venue_id)
    if order.status != "pending":
        raise HTTPException(400, tr("Buyurtma allaqachon qabul qilingan yoki bekor qilingan"))
    if order.from_supplier and payload.status == "received":
        raise HTTPException(400, tr("Ta'minotchi yuborgan yuk xati mahsulotlarini ko'rib chiqib qabul qilinadi"))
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
                    type="in", quantity=float(item.quantity), total_cost=item.quantity * item.unit_price,
                    note=f"Ta'minotchi buyurtmasi #{order.id}", created_by=user.id,
                ))
    db.commit()
    db.refresh(order)
    return _supplier_order_schema(db, order)


@router.get("/api/retail/supplier-orders/incoming-count", response_model=schemas.Count, tags=["retail"],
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
        raise HTTPException(404, tr("Yuk xati topilmadi"))
    require_venue_access(user, order.venue_id)
    if order.status != "pending" or not order.from_supplier:
        raise HTTPException(400, tr("Yuk xati allaqachon ko'rib chiqilgan yoki ta'minotchi uni qaytarib olgan"))
    choices = {c.itemId: c for c in payload.items}
    if len(choices) != len(payload.items) or choices.keys() != {i.id for i in order.items}:
        raise HTTPException(400, tr("Yuk xatidagi har bir mahsulot bir martadan ko'rsatilishi kerak"))
    products = {i: batches.lock_product(db, i) for i in sorted({c.productId for c in payload.items if c.productId})}
    if any(not p or p.venue_id != order.venue_id for p in products.values()):
        raise HTTPException(404, tr("Mahsulot topilmadi"))
    subscription.require_room(db, order.venue_id, "products", sum(c.productId not in products for c in payload.items))
    for item in order.items:
        choice, price = choices[item.id], batches.exact(choices[item.id].price)
        product = products.get(choice.productId)
        if not product:
            if item.barcode and (taken := db.scalar(select(models.Product.name).where(
                models.Product.venue_id == order.venue_id, models.Product.barcode == item.barcode).limit(1))):
                raise HTTPException(400, tr("\"{0}\" shtrix-kodi do'kondagi \"{1}\" mahsulotida bor: yangi ochmasdan o'shani tanlang", item.product_name, taken))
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
            raise HTTPException(400, tr("\"{0}\": 1 {1} nechta {2} ekanini yozing", item.product_name, trv(item.unit), trv(product.unit)))
        item.product_id, item.unit_size = product.id, round(float(size), 3)
        if item.unit_size <= 0:
            raise HTTPException(400, tr("\"{0}\": birlik hajmi juda kichik", item.product_name))
        if not product.is_scale:
            batches.require_whole(item.product_name, product.unit, batches.exact(item.quantity) * batches.exact(item.unit_size))
        batches.receive(
            db, product, batches.exact(item.quantity) * batches.exact(item.unit_size),
            batches.exact(batches.exact(item.unit_price) / batches.exact(item.unit_size)), order.id,
            expiry_date=item.expiry_date, created_by=user.id,
        )
    order.status, order.received_at = "received", datetime.now(timezone.utc)
    if order.waybill and not order.waybill.received_by:
        order.waybill.received_by = user.name or user.phone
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
        raise HTTPException(404, tr("Buyurtma topilmadi"))
    require_venue_access(user, order.venue_id)
    # Qabul qilingan buyurtma qoldiq va partiyalarga bog'liq, kutilayotgani hali kuchda
    if order.status != "cancelled":
        raise HTTPException(400, tr("Faqat bekor qilingan buyurtmani o'chirish mumkin"))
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
        raise HTTPException(404, tr("Mahsulot topilmadi"))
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
        raise HTTPException(404, tr("Mahsulot topilmadi"))
    require_venue_access(user, product.venue_id)
    changes_price = payload.price is not None and batches.exact(payload.price) != batches.exact(product.price)
    if changes_price and user.role not in RETAIL_ADMIN_ROLES + ("warehouse_manager",):
        raise HTTPException(403, tr("Sotuv narxini faqat admin yoki ombor mudiri o'zgartira oladi"))
    if not batches.is_retail(db, product.venue_id):
        raise HTTPException(400, tr("Kirim faqat do'kon mahsulotlari uchun"))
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
        raise HTTPException(400, tr("Korxona topilmadi"))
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
        raise HTTPException(status_code=403, detail=tr("Ruxsat yo'q"))


# ---------------------------------------------------------------------------
# Retail Sales
# ---------------------------------------------------------------------------

def _round_tiyin(value: float) -> float:
    """Half-up to 0.01, matching roundTiyin in the POS page."""
    return math.floor(round(value * 100, 4) + 0.5) / 100


def _sales_out(db: Session, orders: list[models.Order]) -> list[schemas.RetailSale]:
    """Savdo va vozvrat cheklari. Mahsulotlar va mijozlar har chek uchun alohida emas, birdan olinadi."""
    line, customer = models.OrderItem, models.Customer
    lines: dict[int, list[models.OrderItem]] = {}
    back: dict[int, tuple[Decimal, Decimal]] = {}
    names: dict[int, str] = {}
    for i in range(0, len(orders), 5000):  # bitta so'rovga sig'adigan bo'laklarda
        ids = [o.id for o in orders[i:i + 5000]]
        for x in db.scalars(select(line).where(line.order_id.in_(ids)).order_by(line.id)):
            lines.setdefault(x.order_id, []).append(x)
        back.update(returns.returned_so_far(db, select(line.id).where(line.order_id.in_(ids))))
        names.update(db.execute(select(customer.id, customer.name).where(
            customer.id.in_({o.customer_id for o in orders[i:i + 5000] if o.customer_id}))).tuples().all())
    zero = (Decimal(0), Decimal(0))
    return [schemas.RetailSale(
        id=o.id, venueId=o.venue_id, cashierId=o.cashier_id, cashierName=o.cashier_name,
        customerId=o.customer_id, customerName=names.get(o.customer_id),
        totalAmount=float(o.total_amount), discountAmount=float(o.discount_amount or 0), promoCode=o.promo_code,
        paymentType=o.payment_type, status=o.status,
        cashAmount=float(o.cash_amount or 0), cardAmount=float(o.card_amount or 0),
        transferAmount=float(o.transfer_amount or 0), debtAmount=float(o.debt_amount or 0),
        debtCustomerName=o.debt_customer_name, debtCustomerPhone=o.debt_customer_phone, notes=trn(o.notes),
        items=[schemas.RetailSaleItem(
            id=i.id, productId=i.product_id, productName=i.product_name, quantity=i.quantity,
            unitPrice=float(i.unit_price), discountPct=float(i.discount_pct), total=float(i.total),
            returnedQuantity=float(back.get(i.id, zero)[0]), returnedAmount=float(back.get(i.id, zero)[1]),
        ) for i in lines.get(o.id, [])],
        returnOf=o.return_of_id, createdAt=o.created_at,
    ) for o in orders]


@router.post("/api/venues/{venue_id}/retail/sales", response_model=schemas.RetailSale, status_code=201)
def create_retail_sale(
    venue_id: int,
    payload: schemas.RetailSaleInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + ("owner",))
    require_venue_access(user, venue_id)
    _check_sale(db, venue_id, payload)
    return record_sale(venue_id, payload, db, user)


@router.post("/api/venues/{venue_id}/retail/sales/{sale_id}/returns", response_model=schemas.RetailSale, status_code=201,
    summary="Vozvrat",
    description="Tovarni to'liq yoki qisman qaytarib oladi. Avval shu savdoning to'lanmagan qarzi yopiladi, qolgan pul mijozga beriladi. "
                "Javobda vozvrat cheki: summalari manfiy.",
)
def create_retail_return(
    venue_id: int,
    sale_id: int,
    payload: schemas.RetailReturnInput,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES)
    require_venue_access(user, venue_id)
    order = returns.make(db, venue_id, sale_id, payload, user)
    db.commit()
    return _sales_out(db, [order])[0]


def _check_sale(db: Session, venue_id: int, payload: schemas.RetailSaleInput) -> None:
    """Kassadan kelgan savatni bazaga solishtiradi: narx va qoldiqni ilova emas, server hal qiladi."""
    if payload.customerId:
        customer = db.get(models.Customer, payload.customerId)
        if not customer or customer.venue_id != venue_id:
            raise HTTPException(404, tr("Mijoz topilmadi"))
    products = {i: batches.lock_product(db, i) for i in sorted({i.productId for i in payload.items})}
    need: dict[int, Decimal] = {}
    for item in payload.items:
        p = products[item.productId]
        if not p or p.venue_id != venue_id:
            raise HTTPException(404, tr("\"{0}\" topilmadi: u o'chirilgan bo'lishi mumkin", item.productName))
        item.productName = p.name
        qty = batches.exact(item.quantity)
        if not p.is_scale:
            batches.require_whole(p.name, p.unit, qty)
        need[p.id] = need.get(p.id, Decimal(0)) + qty
        prices = [qty * Decimal(p.price)]
        if p.pack_price and p.pack_size and p.pack_size > 1:
            packs = qty / Decimal(p.pack_size)
            if abs(packs - round(packs)) < Decimal("0.00001"):
                prices.append(round(packs) * Decimal(p.pack_price))
        line = qty * Decimal(str(item.unitPrice))
        if all(abs(line - price) > Decimal("0.011") for price in prices):
            raise HTTPException(409, tr("\"{0}\" narxi o'zgargan: hozir {1} so'm. Savatni yangilang", p.name, f"{Decimal(p.price):f}"))
    for pid, qty in need.items():
        p = products[pid]
        if p.stock is not None and qty > p.stock:
            raise HTTPException(409, tr("\"{0}\" omborda yetarli emas: {1} {2} qoldi", p.name, exact(p.stock), trv(p.unit or "dona")))


def _payments(payload: schemas.RetailSaleInput, total: Decimal) -> dict[str, Decimal]:
    """Naqd, karta, o'tkazma va qarz: yig'indisi savdo summasiga teng qilib qaytariladi."""
    parts = {k: batches.exact(getattr(payload, f"{k}Amount")) for k in ("cash", "card", "transfer", "debt")}
    if not any(parts.values()) and payload.paymentType != "mixed":
        parts[payload.paymentType] = total
    extra = sum(parts.values()) - total
    if extra and abs(extra) <= Decimal("0.01") * len(payload.items):  # qatorlardagi tiyin farqi
        biggest = max(parts, key=parts.__getitem__)
        parts[biggest] -= extra
    elif 0 < extra <= parts["cash"] and not parts["debt"]:
        parts["cash"] -= extra  # mijozga qaytim berilgan
    elif extra:
        raise HTTPException(422, tr("To'lovlar yig'indisi savdo summasiga teng emas: savdo {0} so'm, to'lov {1} so'm", exact(total), exact(total + extra)))
    if parts["debt"] > 0 and not payload.customerId and not (payload.debtCustomerName or "").strip():
        raise HTTPException(422, tr("Qarzga sotish uchun mijozni tanlang"))
    return parts


def record_sale(venue_id: int, payload: schemas.RetailSaleInput, db: Session, user: schemas.User):
    """Savdoni yozadi va qoldiqni kamaytiradi. Ruxsatni chaqiruvchi tekshiradi."""
    model_items = []
    item_parts = []
    # Bir xil tartibda qulflanadi: qabul bilan o'zaro qulflanib qolmasin
    products = {i: batches.lock_product(db, i) for i in sorted({i.productId for i in payload.items})}
    totals = [batches.exact(_round_tiyin(i.quantity * i.unitPrice * (1 - i.discountPct / 100))) for i in payload.items]
    full = sum((batches.exact(_round_tiyin(i.quantity * i.unitPrice)) for i in payload.items), Decimal(0))
    code = None
    if (payload.promoCode or "").strip():
        p = promo.find(db, venue_id, payload.promoCode, lock=True)
        totals = promo.spread(totals, promo.discount(p, sum(totals)))
        p.used_count += 1
        code = p.code
    for item, item_total in zip(payload.items, totals):
        gross = batches.exact(_round_tiyin(item.quantity * item.unitPrice))
        product = products.get(item.productId)
        qty = batches.exact(item.quantity)
        parts: list = []
        cost = batches.sell(db, product, qty, parts) if product and product.venue_id == venue_id else None
        item_parts.append((parts, qty, item_total))
        model_items.append(models.OrderItem(
            product_id=item.productId,
            product_name=item.productName,
            quantity=item.quantity,
            unit_price=item.unitPrice,
            discount_pct=round(100 - item_total * 100 / gross, 2) if code and gross else item.discountPct,
            total=item_total,
            cost_price=cost / qty if cost is not None and qty else None,
            cost_total=cost,
        ))
    final_total = sum(totals, Decimal(0))
    paid = _payments(payload, final_total)
    customer_id = payload.customerId
    # Qarzga sotuvda mijozni avtomatik topish/yaratish
    debt_amt = paid["debt"]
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
        else:
            new_cust = models.Customer(venue_id=venue_id, name=name, phone=phone)
            db.add(new_cust)
            db.flush()
            customer_id = new_cust.id
    order = models.Order(
        venue_id=venue_id,
        customer_id=customer_id,
        cashier_id=user.id,
        cashier_name=user.name or user.phone,
        total_amount=final_total,
        discount_amount=max(full - final_total, Decimal(0)),
        promo_code=code,
        payment_type=payload.paymentType,
        cash_amount=paid["cash"] or None,
        card_amount=paid["card"] or None,
        transfer_amount=paid["transfer"] or None,
        debt_amount=paid["debt"] or None,
        debt_customer_name=payload.debtCustomerName,
        debt_customer_phone=clean_phone(payload.debtCustomerPhone),
        status="debt" if debt_amt > 0 else "completed",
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
    return _sales_out(db, [order])[0]


@router.get("/api/venues/{venue_id}/retail/sales", response_model=list[schemas.RetailSale])
async def list_retail_sales(
    venue_id: int,
    day: date | None = Query(None, description="YYYY-MM-DD format"),
    dateFrom: date | None = None,
    dateTo: date | None = None,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES + ("owner",))
    require_venue_access(user, venue_id)
    q = select(models.Order).where(
        models.Order.venue_id == venue_id,
        models.Order.source.in_(("retail_pos", returns.SOURCE)),
    ).order_by(models.Order.created_at.desc(), models.Order.id.desc())
    if day:
        begin, finish = local_day_range(day)
        q = q.where(models.Order.created_at >= begin, models.Order.created_at < finish)
    if dateFrom:
        q = q.where(models.Order.created_at >= local_day_range(dateFrom)[0])
    if dateTo:
        q = q.where(models.Order.created_at < local_day_range(dateTo)[1])
    q = page.cut(db, q)
    orders = db.scalars(q).all()
    return _sales_out(db, orders)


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
        raise HTTPException(404, tr("Sotuv topilmadi"))
    return _sales_out(db, [order])[0]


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
        raise HTTPException(404, tr("Korxona topilmadi"))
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
        admins=[schemas.VenueAdminInfo(name=a.name or a.phone, phone=a.phone) for a in admins],
        createdAt=v.created_at,
    )


# ── Promo Codes ──
import random, string

PROMO_ROLES = RETAIL_ADMIN_ROLES + ("admin",)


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
    require_retail_role(current_user, PROMO_ROLES)
    rows = db.scalars(
        select(models.PromoCode).where(models.PromoCode.venue_id == venue_id).order_by(models.PromoCode.id.desc())
    ).all()
    return [_promo_out(p) for p in rows]


@router.get("/api/venues/{venue_id}/promo-codes/check", response_model=schemas.PromoCheck,
    summary="Promo-kodni tekshirish",
    description="Kassa uchun: kod hozir ishlasa, chegirmasini qaytaradi. Yakuniy hisobni savdo paytida server qiladi.",
)
def check_promo_code(
    venue_id: int,
    code: str = Query(..., min_length=1, max_length=30),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    p = promo.find(db, venue_id, code)
    return schemas.PromoCheck(code=p.code, discountPercent=p.discount_percent, discountAmount=p.discount_amount, minOrder=p.min_order)


@router.post("/api/venues/{venue_id}/promo-codes", response_model=schemas.PromoCodeOut, status_code=201)
async def create_promo_code(
    venue_id: int,
    payload: schemas.PromoCodeInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venue_id)
    require_retail_role(current_user, PROMO_ROLES)
    p = models.PromoCode(venue_id=venue_id)
    promo.fill(db, p, payload, payload.code.strip().upper() or _generate_code())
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
    require_retail_role(current_user, PROMO_ROLES)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, tr("Promo-kod topilmadi"))
    promo.fill(db, p, payload, payload.code.strip().upper() or p.code)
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
    require_retail_role(current_user, PROMO_ROLES)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, tr("Promo-kod topilmadi"))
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
    require_retail_role(current_user, PROMO_ROLES)
    p = db.get(models.PromoCode, promo_id)
    if not p or p.venue_id != venue_id:
        raise HTTPException(404, tr("Promo-kod topilmadi"))
    db.delete(p)
    db.commit()

