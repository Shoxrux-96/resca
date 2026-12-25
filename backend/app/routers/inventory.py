"""Router: Inventory"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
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
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryItem]:
    require_venue_access(current_user, venueId)
    items = db.scalars(
        select(models.InventoryItem)
        .where(models.InventoryItem.venue_id == venueId)
        .order_by(models.InventoryItem.name.asc())
    ).all()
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
        quantity=payload.quantity,
        min_quantity=payload.minQuantity,
        cost_price=payload.costPrice,
        sell_price=payload.sellPrice,
    )
    db.add(item)
    db.flush()
    db.refresh(item)

    # Agar mahsulot turi "direct" bo'lsa, mos Product ham yaratamiz (kassada/menyuda sotish uchun)
    if item.item_type == "direct":
        existing_product = db.scalar(
            select(models.Product).where(
                models.Product.venue_id == venueId,
                models.Product.name == item.name,
            )
        )
        if not existing_product:
            db.add(models.Product(
                venue_id=venueId,
                name=item.name,
                price=float(item.sell_price),
                category=item.category or "Tayyor mahsulot",
                image_url=item.image_url,
                stock=int(float(item.quantity)) if float(item.quantity) > 0 else None,
                is_available=True,
            ))
            db.flush()

    # Boshlang'ich miqdor > 0 bo'lsa, avtomatik kirim tranzaksiyasi yaratish (xarajatga qo'shilishi uchun)
    if float(item.quantity) > 0 and float(item.cost_price) > 0:
        pack_size = float(item.pack_size) if item.pack_size and float(item.pack_size) > 0 else 1
        tx_qty = float(item.quantity) / pack_size  # paket birligiga o'tkazamiz
        db.add(models.InventoryTransaction(
            venue_id=venueId,
            item_id=item.id,
            type="in",
            quantity=tx_qty,
            note=f"Boshlang'ich kirim: {item.name}",
            created_by=current_user.id,
        ))
        db.flush()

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
    item = db.get(models.InventoryItem, itemId)
    if not item or item.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    patch = payload.model_dump(exclude_unset=True)
    field_map = {"minQuantity": "min_quantity", "costPrice": "cost_price", "sellPrice": "sell_price", "itemType": "item_type", "packUnit": "pack_unit", "packSize": "pack_size", "imageUrl": "image_url"}
    old_qty = float(item.quantity)
    for k, val in patch.items():
        if k == "quantity":
            continue  # quantity ni keyin alohida ishlaymiz
        setattr(item, field_map.get(k, k), val)
    # Quantity o'zgargan bo'lsa, farqni tranzaksiya sifatida yozamiz
    if "quantity" in patch:
        new_qty = float(patch["quantity"])
        diff = new_qty - old_qty
        if diff != 0:
            if diff < 0 and float(item.quantity) < abs(diff):
                raise HTTPException(status_code=422, detail="Yetarli miqdor yo'q")
            item.quantity = new_qty
            tx_type = "in" if diff > 0 else "out"
            pack_size = float(item.pack_size) if item.pack_size and float(item.pack_size) > 0 else 1
            if tx_type == "in":
                tx_qty = diff / pack_size  # paket birligida
            else:
                tx_qty = abs(diff)  # sotuv birligida
            db.add(models.InventoryTransaction(
                venue_id=venueId,
                item_id=item.id,
                type=tx_type,
                quantity=tx_qty,
                note=f"Tahrirlash: miqdor {old_qty:.0f} → {new_qty:.0f} {item.unit}",
                created_by=current_user.id,
            ))
            # Boshlang'ich kirim tranzaksiyasini (xarajat hisobi uchun) yangi miqdorga moslaymiz
            if float(item.cost_price) > 0 and pack_size > 0:
                init_tx = db.scalar(
                    select(models.InventoryTransaction).where(
                        models.InventoryTransaction.item_id == item.id,
                        models.InventoryTransaction.type == "in",
                        models.InventoryTransaction.note.like("Boshlang'ich kirim:%"),
                    ).order_by(models.InventoryTransaction.id).limit(1)
                )
                if init_tx:
                    init_tx.quantity = float(item.quantity) / pack_size
    # Direct mahsulot bo'lsa, Product yozuvini ham yangilaymiz
    if item.item_type == "direct":
        # Product ni eski nom bilan topamiz (agar nom o'zgargan bo'lsa ham)
        old_name = patch.get("name", item.name)
        existing_product = db.scalar(
            select(models.Product).where(
                models.Product.venue_id == venueId,
                models.Product.name == old_name,
            )
        )
        if existing_product:
            if "name" in patch:
                existing_product.name = item.name
            if "category" in patch:
                existing_product.category = item.category or "Tayyor mahsulot"
            if "sellPrice" in patch:
                existing_product.price = float(item.sell_price)
            if "quantity" in patch:
                existing_product.stock = int(float(item.quantity)) if float(item.quantity) > 0 else None
            if "imageUrl" in patch:
                existing_product.image_url = item.image_url
        elif float(item.sell_price) > 0:
            # Product hali yaratilmagan bo'lsa, yangidan yaratamiz
            db.add(models.Product(
                venue_id=venueId,
                name=item.name,
                price=float(item.sell_price),
                category=item.category or "Tayyor mahsulot",
                image_url=item.image_url,
                stock=int(float(item.quantity)) if float(item.quantity) > 0 else None,
                is_available=True,
            ))
    db.flush()
    db.refresh(item)
    return inv_item_to_schema(item)


@router.delete(
    "/api/venues/{venueId}/inventory/{itemId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["inventory"],
    summary="Ombor mahsulotini o'chirish",
    description="Ombor mahsulotini va uning barcha tranzaksiyalarini o'chirish.",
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
    # Bog'liq tranzaksiyalarni o'chirish
    txs = db.scalars(
        select(models.InventoryTransaction).where(
            models.InventoryTransaction.item_id == itemId
        )
    ).all()
    for tx in txs:
        db.delete(tx)
    # Bog'liq retseptlarni o'chirish
    recipes = db.scalars(
        select(models.ProductRecipe).where(
            models.ProductRecipe.inventory_item_id == itemId
        )
    ).all()
    for r in recipes:
        db.delete(r)
    # Direct mahsulot bo'lsa, Product ni ham o'chirish
    if item.item_type == "direct":
        product = db.scalar(
            select(models.Product).where(
                models.Product.venue_id == venueId,
                models.Product.name == item.name,
            )
        )
        if product:
            db.delete(product)
    db.delete(item)
    db.flush()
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
    item = db.get(models.InventoryItem, payload.itemId)
    if not item or item.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    # Update quantity (kirimda pack_size hisobga olinadi)
    if payload.type == "in":
        actual_qty = payload.quantity * float(item.pack_size)
        item.quantity = float(item.quantity) + actual_qty
    else:
        if float(item.quantity) < payload.quantity:
            raise HTTPException(status_code=422, detail="Yetarli miqdor yo'q")
        item.quantity = float(item.quantity) - payload.quantity
    tx = models.InventoryTransaction(
        venue_id=venueId,
        item_id=payload.itemId,
        type=payload.type,
        quantity=payload.quantity,
        note=payload.note,
        created_by=current_user.id,
    )
    db.add(tx)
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
        note=tx.note,
        createdBy=tx.created_by,
        createdByName=current_user.name or current_user.username,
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
    description="Ombor mahsulotlari bo'yicha barcha kirim-chiqim tranzaksiyalari. item_id bo'yicha filtrlash mumkin.",
)
async def list_inventory_transactions(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.InventoryTransaction]:
    require_venue_access(current_user, venueId)
    txs = db.scalars(
        select(models.InventoryTransaction)
        .where(models.InventoryTransaction.venue_id == venueId)
        .order_by(models.InventoryTransaction.id.desc())
        .limit(500)
    ).all()
    result: list[schemas.InventoryTransaction] = []
    for tx in txs:
        item = db.get(models.InventoryItem, tx.item_id)
        creator_name = None
        if tx.created_by:
            creator = db.get(models.User, tx.created_by)
            creator_name = (creator.name or creator.username) if creator else None
        result.append(schemas.InventoryTransaction(
            id=tx.id,
            venueId=tx.venue_id,
            itemId=tx.item_id,
            itemName=item.name if item else None,
            type=tx.type,  # type: ignore[arg-type]
            quantity=float(tx.quantity),
            note=tx.note,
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
        createdAt=item.created_at,
    )


