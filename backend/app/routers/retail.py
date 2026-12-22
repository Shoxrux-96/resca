"""Router: Retail"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..db import get_db

router = APIRouter(tags=["Retail"])

RETAIL_ADMIN_ROLES = ("owner", "shop_admin")
RETAIL_KASSIR_ROLES = ("shop_kassir",)
RETAIL_WAREHOUSE_ROLES = ("warehouse_manager", "warehouse_delivery")


@router.get("/api/retail/suppliers", response_model=list[schemas.SupplierSchema], tags=["retail"],
    summary="Ta'minotchilar ro'yxati",
    description="Retail korxona ta'minotchilari (yetkazib beruvchilar) ro'yxati.",
)
async def list_suppliers(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierSchema]:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    suppliers = db.scalars(
        select(models.Supplier).where(models.Supplier.venue_id == venue_id).order_by(models.Supplier.name)
    ).all()
    return [
        schemas.SupplierSchema(
            id=s.id, venueId=s.venue_id, name=s.name, companyName=s.company_name,
            phone=s.phone, address=s.address, notes=s.notes, isActive=s.is_active,
            createdAt=s.created_at,
        )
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
        venue_id=venue_id, name=payload.name, company_name=payload.companyName,
        phone=payload.phone, address=payload.address, notes=payload.notes,
    )
    db.add(s)
    db.flush()
    db.refresh(s)
    return schemas.SupplierSchema(
        id=s.id, venueId=s.venue_id, name=s.name, companyName=s.company_name,
        phone=s.phone, address=s.address, notes=s.notes, isActive=s.is_active,
        createdAt=s.created_at,
    )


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
    field_map = {"companyName": "company_name", "isActive": "is_active"}
    for k, v in payload.model_dump(exclude_unset=True).items():
        attr = field_map.get(k, k)
        setattr(s, attr, v)
    db.flush()
    db.refresh(s)
    return schemas.SupplierSchema(
        id=s.id, venueId=s.venue_id, name=s.name, companyName=s.company_name,
        phone=s.phone, address=s.address, notes=s.notes, isActive=s.is_active,
        createdAt=s.created_at,
    )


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


@router.get("/api/retail/supplier-orders", response_model=list[schemas.SupplierOrderSchema], tags=["retail"],
    summary="Ta'minotchidan buyurtmalar",
    description="Ta'minotchilarga berilgan buyurtmalar ro'yxati: holat, summa, mahsulotlar.",
)
async def list_supplier_orders(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.SupplierOrderSchema]:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    orders = db.scalars(
        select(models.SupplierOrder)
        .where(models.SupplierOrder.venue_id == venue_id)
        .order_by(models.SupplierOrder.created_at.desc())
    ).all()
    result = []
    for o in orders:
        supplier = db.get(models.Supplier, o.supplier_id)
        items = db.scalars(
            select(models.SupplierOrderItem).where(models.SupplierOrderItem.supplier_order_id == o.id)
        ).all()
        item_schemas = []
        for item in items:
            inv = db.get(models.InventoryItem, item.inventory_item_id)
            item_schemas.append(schemas.SupplierOrderItemSchema(
                id=item.id, inventoryItemId=item.inventory_item_id,
                inventoryItemName=inv.name if inv else None,
                quantity=float(item.quantity), unitPrice=float(item.unit_price),
                total=float(item.total),
            ))
        result.append(schemas.SupplierOrderSchema(
            id=o.id, venueId=o.venue_id, supplierId=o.supplier_id,
            supplierName=supplier.name if supplier else None,
            status=o.status, totalAmount=float(o.total_amount),
            notes=o.notes, receivedAt=o.received_at,
            createdBy=o.created_by, createdAt=o.created_at,
            items=item_schemas,
        ))
    return result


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
    total = sum(i.quantity * i.unitPrice for i in payload.items)
    order = models.SupplierOrder(
        venue_id=venue_id, supplier_id=payload.supplierId,
        total_amount=total, notes=payload.notes, created_by=user.id,
    )
    db.add(order)
    db.flush()
    item_schemas = []
    for item_input in payload.items:
        item_total = item_input.quantity * item_input.unitPrice
        oi = models.SupplierOrderItem(
            supplier_order_id=order.id,
            inventory_item_id=item_input.inventoryItemId,
            quantity=item_input.quantity,
            unit_price=item_input.unitPrice,
            total=item_total,
        )
        db.add(oi)
        db.flush()
        inv = db.get(models.InventoryItem, item_input.inventoryItemId)
        item_schemas.append(schemas.SupplierOrderItemSchema(
            id=oi.id, inventoryItemId=oi.inventory_item_id,
            inventoryItemName=inv.name if inv else None,
            quantity=float(oi.quantity), unitPrice=float(oi.unit_price),
            total=float(oi.total),
        ))
    supplier = db.get(models.Supplier, order.supplier_id)
    return schemas.SupplierOrderSchema(
        id=order.id, venueId=order.venue_id, supplierId=order.supplier_id,
        supplierName=supplier.name if supplier else None,
        status=order.status, totalAmount=float(order.total_amount),
        notes=order.notes, receivedAt=order.received_at,
        createdBy=order.created_by, createdAt=order.created_at,
        items=item_schemas,
    )


@router.patch("/api/retail/supplier-orders/{order_id}/status", response_model=schemas.SupplierOrderSchema, tags=["retail"],
    summary="Buyurtma holatini yangilash",
    description="Ta'minotchi buyurtmasi holatini yangilash: pending → shipped → delivered / cancelled. Qabul qilinganda ombor avtomatik to'ldiriladi.",
)
async def update_supplier_order_status(
    order_id: int,
    payload: schemas.SupplierOrderStatusUpdate,
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> schemas.SupplierOrderSchema:
    require_retail_role(user, RETAIL_ADMIN_ROLES + RETAIL_WAREHOUSE_ROLES)
    order = db.get(models.SupplierOrder, order_id)
    if not order:
        raise HTTPException(404, "Buyurtma topilmadi")
    order.status = payload.status
    if payload.status == "received":
        order.received_at = datetime.now(timezone.utc)
        # Auto-add inventory quantities
        items = db.scalars(
            select(models.SupplierOrderItem).where(models.SupplierOrderItem.supplier_order_id == order.id)
        ).all()
        for item in items:
            inv = db.get(models.InventoryItem, item.inventory_item_id)
            if inv:
                inv.quantity = float(inv.quantity) + float(item.quantity)
                inv.cost_price = float(item.unit_price)
                db.add(models.InventoryTransaction(
                    venue_id=order.venue_id, item_id=inv.id,
                    type="in", quantity=float(item.quantity),
                    note=f"Ta'minotchi buyurtmasi #{order.id}", created_by=user.id,
                ))
    db.flush()
    db.refresh(order)
    supplier = db.get(models.Supplier, order.supplier_id)
    items_all = db.scalars(
        select(models.SupplierOrderItem).where(models.SupplierOrderItem.supplier_order_id == order.id)
    ).all()
    item_schemas = []
    for it in items_all:
        inv = db.get(models.InventoryItem, it.inventory_item_id)
        item_schemas.append(schemas.SupplierOrderItemSchema(
            id=it.id, inventoryItemId=it.inventory_item_id,
            inventoryItemName=inv.name if inv else None,
            quantity=float(it.quantity), unitPrice=float(it.unit_price),
            total=float(it.total),
        ))
    return schemas.SupplierOrderSchema(
        id=order.id, venueId=order.venue_id, supplierId=order.supplier_id,
        supplierName=supplier.name if supplier else None,
        status=order.status, totalAmount=float(order.total_amount),
        notes=order.notes, receivedAt=order.received_at,
        createdBy=order.created_by, createdAt=order.created_at,
        items=item_schemas,
    )


# --- Inventory Alerts (Kam qolgan mahsulotlar) ---


@router.get("/api/retail/inventory/alerts", response_model=list[schemas.InventoryAlert], tags=["retail"],
    summary="Retail ombor ogohlantirishlari",
    description="Retail korxona uchun omborda miqdori minimum darajadan past bo'lgan mahsulotlar.",
)
async def retail_inventory_alerts(
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryAlert]:
    venue_id = user.venueId
    if not venue_id:
        raise HTTPException(400, "Venue topilmadi")
    items = db.scalars(
        select(models.InventoryItem).where(
            (models.InventoryItem.venue_id == venue_id) &
            (models.InventoryItem.quantity <= models.InventoryItem.min_quantity) &
            (models.InventoryItem.min_quantity > 0)
        )
    ).all()
    return [
        schemas.InventoryAlert(
            id=i.id, name=i.name, unit=i.unit,
            quantity=float(i.quantity), minQuantity=float(i.min_quantity),
        )
        for i in items
    ]



def require_retail_role(user: schemas.User, allowed: tuple[str, ...]) -> None:
    if user.role not in allowed:
        raise HTTPException(status_code=403, detail="Ruxsat yo'q")


