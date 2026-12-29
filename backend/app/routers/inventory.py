"""Router: Inventory"""
from __future__ import annotations

from decimal import Decimal

from fastapi import Depends, HTTPException, status, Response, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..i18n import tr, trn
from .. import auth, batches, models, schemas, stock, subscription
from ..paging import Page, matches
from ..routing import APIRouter
from ..db import get_db
from ..helpers import require_venue_access, require_admin_or_owner, ws_broadcast

router = APIRouter(tags=["Inventory"])


@router.get(
    "/api/venues/{venueId}/inventory",
    response_model=list[schemas.InventoryItem],
    tags=["inventory"],
    summary="Ombor mahsulotlari ro'yxati",
    description="Korxona omboridagi barcha mahsulotlar: nomi, miqdori, o'lchov birligi, minimum miqdor, turi (ingredient/tayyor). Kategoriya bo'yicha filtrlash.",
)
async def list_inventory(
    venueId: int,
    search: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryItem]:
    require_venue_access(current_user, venueId)
    q = select(models.InventoryItem).where(models.InventoryItem.venue_id == venueId).order_by(models.InventoryItem.name, models.InventoryItem.id)
    found = matches(search, models.InventoryItem.name)
    items = page.rows(db, q if found is None else q.where(found))
    return [inv_item_to_schema(i) for i in items]


@router.post(
    "/api/venues/{venueId}/inventory",
    response_model=schemas.InventoryItem,
    status_code=status.HTTP_201_CREATED,
    tags=["inventory"],
    summary="Ombor mahsuloti qo'shish",
    description="Omborga yangi mahsulot qo'shish. Boshlang'ich miqdor, narx, minimum miqdor, o'lchov birligi kiritiladi. Avtomatik kirim tranzaksiyasi yaratiladi.",
)
async def create_inventory_item(
    venueId: int,
    payload: schemas.InventoryItemInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.InventoryItem:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    item = models.InventoryItem(
        venue_id=venueId,
        name=payload.name,
        category=payload.category,
        item_type=payload.itemType,
        image_url=payload.imageUrl,
        unit=payload.unit,
        pack_unit=payload.packUnit,
        pack_size=payload.packSize,
        quantity=0,
        min_quantity=payload.minQuantity,
        cost_price=payload.costPrice,
        sell_price=payload.sellPrice,
        barcode=(payload.barcode or "").strip() or None,
        expiry_date=payload.expiryDate or None,
        supplier_id=payload.supplierId,
        is_scale=bool(payload.isScale),
        manufacturer=payload.manufacturer,
        country=payload.country,
        production_date=payload.productionDate or None,
        lot_number=payload.lotNumber,
    )
    stock.check_barcode(db, venueId, item.barcode, item=item)
    if not item.is_scale:
        batches.require_whole(item.name, item.unit, payload.quantity)
    db.add(item)
    db.flush()

    # Agar mahsulot turi "direct" bo'lsa, mos Product ham yaratamiz (kassada/menyuda sotish uchun)
    if item.item_type == "direct":
        existing_product = db.scalar(
            select(models.Product).where(
                models.Product.venue_id == venueId,
                models.Product.name == item.name,
            )
        )
        if not existing_product:
            subscription.require_room(db, venueId, "products")
            db.add(models.Product(
                venue_id=venueId,
                name=item.name,
                image_url=item.image_url,
                is_available=True,
                **{mine: getattr(item, theirs) for mine, theirs in stock.SHARED.items()},
            ))
            db.flush()

    # Boshlang'ich miqdor kirim (xarajat) bo'lib yoziladi
    if payload.quantity > 0:
        stock.change_quantity(db, item, Decimal(str(payload.quantity)), f"{stock.INITIAL}: {item.name}", current_user.id)
    db.refresh(item)

    return inv_item_to_schema(item)


@router.patch(
    "/api/venues/{venueId}/inventory/{itemId}",
    response_model=schemas.InventoryItem,
    tags=["inventory"],
    summary="Ombor mahsulotini yangilash",
    description="Ombor mahsuloti nomi, narxi, minimum miqdori va boshqa ma'lumotlarini yangilash. Miqdor o'zgarsa tranzaksiya yaratiladi.",
)
async def update_inventory_item(
    venueId: int,
    itemId: int,
    payload: schemas.InventoryItemUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.InventoryItem:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    item = next(iter(stock.lock_items(db, [itemId])), None)
    if not item or item.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Ombor mahsuloti topilmadi"))
    patch = payload.model_dump(exclude_unset=True)
    field_map = {"minQuantity": "min_quantity", "costPrice": "cost_price", "sellPrice": "sell_price", "itemType": "item_type", "packUnit": "pack_unit", "packSize": "pack_size", "imageUrl": "image_url",
                 "expiryDate": "expiry_date", "supplierId": "supplier_id", "isScale": "is_scale", "productionDate": "production_date", "lotNumber": "lot_number"}
    # Menyudagi yozuv eski nomi bilan topiladi: aks holda nom o'zgarganda ikkinchisi paydo bo'ladi
    product = stock.direct_product(db, venueId, item.name) if item.item_type == "direct" else None
    new_qty = patch.pop("quantity", None)
    if product and patch.get("name", item.name) != item.name:
        stock.check_name(db, venueId, patch["name"], product.id)
    if "barcode" in patch:
        patch["barcode"] = (patch["barcode"] or "").strip() or None
        stock.check_barcode(db, venueId, patch["barcode"], product, item)
    if patch.get("isScale", False) is None:
        del patch["isScale"]
    if new_qty is not None and not patch.get("isScale", item.is_scale) and Decimal(str(new_qty)) != Decimal(str(item.quantity)):
        batches.require_whole(item.name, patch.get("unit") or item.unit, new_qty)
    for k, val in patch.items():
        setattr(item, field_map.get(k, k), val)
    if item.item_type == "direct":
        if product:
            if "name" in patch:
                product.name = item.name
            if "category" in patch:
                product.category = item.category or "Tayyor mahsulot"
            if "sellPrice" in patch:
                product.price = float(item.sell_price)
            if "imageUrl" in patch:
                product.image_url = item.image_url
        elif float(item.sell_price) > 0 and not stock.direct_product(db, venueId, item.name):
            # Product hali yaratilmagan bo'lsa, yangidan yaratamiz
            subscription.require_room(db, venueId, "products")
            db.add(models.Product(
                venue_id=venueId,
                name=item.name,
                price=float(item.sell_price),
                category=item.category or "Tayyor mahsulot",
                image_url=item.image_url,
                stock=item.quantity,
                is_available=True,
            ))
    db.flush()
    stock.set_target(db, item, new_qty, current_user.id)
    db.flush()
    db.refresh(item)
    return inv_item_to_schema(item)


@router.delete(
    "/api/venues/{venueId}/inventory/{itemId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["inventory"],
    summary="Ombor mahsulotini o'chirish",
    description="Mahsulot o'chadi, o'tgan kirim-chiqim va xarajatlar tarixda qoladi.",
)
async def delete_inventory_item(
    venueId: int,
    itemId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    item = db.get(models.InventoryItem, itemId)
    if not item or item.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    # Direct mahsulot bo'lsa, menyudagi yozuvi ham o'chadi
    product = stock.direct_product(db, venueId, item.name) if item.item_type == "direct" else None
    if product:
        db.execute(delete(models.PriceHistory).where(models.PriceHistory.product_id == product.id))
        db.execute(delete(models.ProductRecipe).where(models.ProductRecipe.product_id == product.id))
        db.execute(delete(models.ProductImage).where(models.ProductImage.product_id == product.id))
        db.delete(product)
    stock.delete_item(db, item)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/api/venues/{venueId}/inventory/transaction",
    response_model=schemas.InventoryTransaction,
    status_code=status.HTTP_201_CREATED,
    tags=["inventory"],
    summary="Ombor tranzaksiyasi yaratish",
    description="Kirim (in) yoki chiqim (out) tranzaksiyasi yaratish. Mahsulot miqdori avtomatik yangilanadi.",
)
async def create_inventory_transaction(
    venueId: int,
    payload: schemas.InventoryTransactionInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.InventoryTransaction:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    item = next(iter(stock.lock_items(db, [payload.itemId])), None)
    if not item or item.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Ombor mahsuloti topilmadi"))
    amount = Decimal(str(payload.quantity))
    if payload.type == "in":  # kirim qadoqda yoziladi
        diff = amount * Decimal(item.pack_size)
    elif item.quantity < amount:
        raise HTTPException(status_code=422, detail=tr("Yetarli miqdor yo'q"))
    else:
        diff = -amount
    tx = stock.change_quantity(db, item, diff, payload.note, current_user.id)
    if payload.type == "out":  # isrof yoki yo'qotish: sof foydadan ayiriladi
        tx.total_cost = amount * Decimal(str(item.cost_price))
        db.flush()
    db.refresh(tx)
    db.refresh(item)
    tx_result = schemas.InventoryTransaction(
        id=tx.id,
        venueId=tx.venue_id,
        itemId=tx.item_id,
        itemName=item.name,
        type=tx.type,  # type: ignore[arg-type]
        quantity=float(tx.quantity),
        note=trn(tx.note),
        createdBy=tx.created_by,
        createdByName=current_user.name or current_user.phone,
        createdAt=tx.created_at,
    )
    db.commit()  # xabar tarqatilguncha qulf ushlab turilmasin
    await ws_broadcast(venueId, "inventory", "transaction", {
        "type": payload.type, "itemName": item.name,
        "quantity": payload.quantity, "currentQty": float(item.quantity),
        "unit": item.unit,
    })
    if float(item.quantity) <= float(item.min_quantity):
        await ws_broadcast(venueId, "inventory", "low_stock_alert", {
            "itemId": item.id, "itemName": item.name,
            "currentQty": float(item.quantity), "minQty": float(item.min_quantity),
        })
    return tx_result


@router.get(
    "/api/venues/{venueId}/inventory/transactions",
    response_model=list[schemas.InventoryTransaction],
    tags=["inventory"],
    summary="Tranzaksiyalar tarixi",
    description="Ombor mahsulotlari bo'yicha barcha kirim-chiqim tranzaksiyalari. itemId va type (in/out) bo'yicha filtrlash mumkin.",
)
async def list_inventory_transactions(
    venueId: int,
    itemId: int | None = None,
    kind: str | None = Query(None, alias="type", pattern="^(in|out)$"),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryTransaction]:
    require_venue_access(current_user, venueId)
    q = (
        select(models.InventoryTransaction)
        .where(models.InventoryTransaction.venue_id == venueId)
        .order_by(models.InventoryTransaction.id.desc())
    )
    if itemId is not None:
        q = q.where(models.InventoryTransaction.item_id == itemId)
    if kind:
        q = q.where(models.InventoryTransaction.type == kind)
    txs = page.rows(db, q, most=500)
    result: list[schemas.InventoryTransaction] = []
    for tx in txs:
        item = db.get(models.InventoryItem, tx.item_id) if tx.item_id else None
        creator_name = None
        if tx.created_by:
            creator = db.get(models.User, tx.created_by)
            creator_name = (creator.name or creator.phone) if creator else None
        result.append(schemas.InventoryTransaction(
            id=tx.id,
            venueId=tx.venue_id,
            itemId=tx.item_id,
            itemName=item.name if item else tx.item_name,
            type=tx.type,  # type: ignore[arg-type]
            quantity=float(tx.quantity),
            note=trn(tx.note),
            createdBy=tx.created_by,
            createdByName=creator_name,
            createdAt=tx.created_at,
        ))
    return result


@router.get(
    "/api/venues/{venueId}/inventory/alerts",
    response_model=list[schemas.InventoryAlert],
    tags=["inventory"],
    summary="Ombor ogohlantirishlari",
    description="Miqdori minimum darajadan past bo'lgan ombor mahsulotlari ro'yxati.",
)
async def list_inventory_alerts(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryAlert]:
    require_venue_access(current_user, venueId)
    items = db.scalars(
        select(models.InventoryItem)
        .where(
            models.InventoryItem.venue_id == venueId,
            models.InventoryItem.quantity <= models.InventoryItem.min_quantity,
            models.InventoryItem.min_quantity > 0,
        )
    ).all()
    return [
        schemas.InventoryAlert(
            id=i.id,
            name=i.name,
            unit=i.unit,
            quantity=float(i.quantity),
            minQuantity=float(i.min_quantity),
        )
        for i in items
    ]


# ============================================================================
# VENUE SETTINGS (Funksiyalar) ENDPOINTS
# ============================================================================



def inv_item_to_schema(item: models.InventoryItem) -> schemas.InventoryItem:
    return schemas.InventoryItem(
        id=item.id,
        venueId=item.venue_id,
        name=item.name,
        category=item.category,
        itemType=item.item_type,
        imageUrl=item.image_url,
        unit=item.unit,
        packUnit=item.pack_unit,
        packSize=float(item.pack_size),
        quantity=float(item.quantity),
        minQuantity=float(item.min_quantity),
        costPrice=float(item.cost_price),
        sellPrice=float(item.sell_price),
        barcode=item.barcode,
        expiryDate=str(item.expiry_date) if item.expiry_date else None,
        supplierId=item.supplier_id,
        isScale=item.is_scale,
        manufacturer=item.manufacturer,
        country=item.country,
        productionDate=str(item.production_date) if item.production_date else None,
        lotNumber=item.lot_number,
        createdAt=item.created_at,
    )


