"""Router: Products"""
from __future__ import annotations
from decimal import Decimal


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import case, delete, func, select
from sqlalchemy.orm import Session

from .. import auth, batches, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import exact, require_venue_access, require_admin_or_owner, product_to_schema

router = APIRouter(tags=["Products"])


@router.get(
    "/api/venues/{venueId}/products",
    response_model=list[schemas.Product],
    tags=["products"],
    summary="Mahsulotlar ro'yxati",
    description="Korxonadagi barcha mahsulotlarni qaytaradi: nomi, narxi, kategoriya, rasm, shtrix-kod, mavjudlik holati. Kategoriya bo'yicha filtrlash mumkin.",
)
async def list_products(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Product]:
    require_venue_access(current_user, venueId)
    products = db.scalars(select(models.Product).where(models.Product.venue_id == venueId)).all()
    result = [product_to_schema(p) for p in products]
    batch = models.ProductBatch
    # 1 dona narxi 7 xonada kesiladi (3 250 000 / 300): partiya summasi tiyingacha butun chiqsa, qoldiq o'sha summadan olinadi
    paid = func.round(batch.quantity * batch.unit_cost, 2)
    left_cost = case((func.abs(batch.quantity * batch.unit_cost - paid) <= batch.quantity * Decimal("0.00000005"),
                      batch.remaining * paid / batch.quantity), else_=batch.remaining * batch.unit_cost)
    open_ones = {row.product_id: row for row in db.execute(
        select(batch.product_id, func.count().label("count"), func.sum(left_cost).label("cost"))
        .where(batch.venue_id == venueId, batch.remaining > 0).group_by(batch.product_id)
    )}
    last_cost = dict(db.execute(
        select(batch.product_id, batch.unit_cost).distinct(batch.product_id)
        .where(batch.venue_id == venueId, batch.unit_cost.is_not(None))
        .order_by(batch.product_id, batch.id.desc())
    ).tuples().all())
    for p in result:
        if row := open_ones.get(p.id):
            p.batchCount = row.count
            if row.cost is not None:
                p.stockCost, p.stockCostExact = float(row.cost), exact(row.cost)
        if p.id in last_cost:
            p.lastCostPrice = float(last_cost[p.id])
    return result


@router.post(
    "/api/venues/{venueId}/products",
    response_model=schemas.Product,
    status_code=status.HTTP_201_CREATED,
    tags=["products"],
    summary="Yangi mahsulot qo'shish",
    description="Korxonaga yangi mahsulot qo'shish. Narx, kategoriya, tavsif, rasm URL, shtrix-kod kiritiladi.",
)
async def create_product(
    venueId: int,
    payload: schemas.ProductInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Product:
    require_venue_access(current_user, venueId)
    p = models.Product(
        venue_id=venueId,
        created_by=current_user.id,
        name=payload.name,
        price=payload.price,
        cost_price=payload.costPrice or 0,
        category=payload.category,
        description=payload.description,
        image_url=payload.imageUrl,
        barcode=payload.barcode,
        stock=payload.stock,
        unit=payload.unit or "dona",
        pack_unit=payload.packUnit,
        pack_size=payload.packSize or 1,
        pack_price=payload.packPrice,
        expiry_date=payload.expiryDate,
        manufacturer=payload.manufacturer,
        country=payload.country,
        production_date=payload.productionDate,
        lot_number=payload.lotNumber,
        is_scale=bool(payload.isScale) if payload.isScale is not None else False,
        is_available=bool(payload.isAvailable) if payload.isAvailable is not None else True,
    )
    retail = batches.is_retail(db, venueId)
    stock = p.stock
    if retail:
        p.stock = None if stock is None else 0
    db.add(p)
    db.flush()
    if retail and stock is not None:
        if not p.is_scale:
            batches.require_whole(p.name, p.unit, stock)
        batches.edit(db, p, {"stock": stock})
        for first in batches.open_batches(db, p):
            first.lot_number, first.expiry_date = p.lot_number, p.expiry_date
    db.refresh(p)
    return product_to_schema(p)


@router.patch(
    "/api/venues/{venueId}/products/{id}",
    response_model=schemas.Product,
    tags=["products"],
    summary="Mahsulotni yangilash",
    description="Mahsulot narxi, nomi, kategoriyasi, rasmi va boshqa ma'lumotlarini qisman yangilash.",
)
async def update_product(
    venueId: int,
    id: int,
    payload: schemas.ProductUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Product:
    require_venue_access(current_user, venueId)
    p = db.get(models.Product, id)
    if not p or p.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Product not found")
    patch = payload.model_dump(exclude_unset=True)
    if "imageUrl" in patch:
        patch["image_url"] = patch.pop("imageUrl")
    if "isAvailable" in patch:
        patch["is_available"] = patch.pop("isAvailable")
    if "costPrice" in patch:
        patch["cost_price"] = patch.pop("costPrice")
    if "packUnit" in patch:
        patch["pack_unit"] = patch.pop("packUnit")
    if "packSize" in patch:
        patch["pack_size"] = patch.pop("packSize")
    if "packPrice" in patch:
        patch["pack_price"] = patch.pop("packPrice")
    if "expiryDate" in patch:
        patch["expiry_date"] = patch.pop("expiryDate")
    if "productionDate" in patch:
        patch["production_date"] = patch.pop("productionDate")
    if "lotNumber" in patch:
        patch["lot_number"] = patch.pop("lotNumber")
    if "isScale" in patch:
        patch["is_scale"] = patch.pop("isScale")
    old_price = float(p.price)
    if {"stock", "cost_price"} & patch.keys() and batches.is_retail(db, venueId):
        batches.lock_product(db, p.id)
        if "stock" in patch and not patch.get("is_scale", p.is_scale):
            batches.require_whole(p.name, patch.get("unit") or p.unit, patch["stock"])
        batches.edit(db, p, {k: patch.pop(k) for k in ("stock", "cost_price") if k in patch})
    for k, val in patch.items():
        setattr(p, k, val)
    if "price" in patch and float(patch["price"]) != old_price:
        db.add(models.PriceHistory(
            product_id=p.id,
            old_price=old_price,
            new_price=float(patch["price"]),
            changed_by=current_user.id,
        ))
    db.add(p)
    db.flush()
    db.refresh(p)
    return product_to_schema(p)


@router.delete(
    "/api/venues/{venueId}/products/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["products"],
    summary="Mahsulotni o'chirish",
    description="Mahsulotni bazadan o'chirish. Bog'liq buyurtma elementlari saqlanib qoladi.",
)
async def delete_product(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    p = db.get(models.Product, id)
    if not p or p.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    # Mahsulotga bog'langan yozuvlar o'chirishga to'sqinlik qiladi; sotuvlar tarixi saqlanadi
    db.execute(delete(models.PriceHistory).where(models.PriceHistory.product_id == p.id))
    db.execute(delete(models.ProductRecipe).where(models.ProductRecipe.product_id == p.id))
    db.delete(p)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/api/venues/{venueId}/products/{productId}/recipe",
    response_model=list[schemas.RecipeItem],
    tags=["inventory"],
    summary="Mahsulot retsepti",
    description="Mahsulotning ombor ingredientlari bilan bog'liq retseptini qaytaradi. Har bir ingredient uchun sarflanadigan miqdor ko'rsatiladi.",
)
async def get_product_recipe(
    venueId: int,
    productId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.RecipeItem]:
    require_venue_access(current_user, venueId)
    recipes = db.scalars(
        select(models.ProductRecipe).where(models.ProductRecipe.product_id == productId)
    ).all()
    result = []
    for r in recipes:
        item = db.get(models.InventoryItem, r.inventory_item_id)
        result.append(schemas.RecipeItem(
            id=r.id,
            inventoryItemId=r.inventory_item_id,
            inventoryItemName=item.name if item else None,
            unit=item.unit if item else None,
            quantity=float(r.quantity),
        ))
    return result


@router.put(
    "/api/venues/{venueId}/products/{productId}/recipe",
    response_model=list[schemas.RecipeItem],
    tags=["inventory"],
    summary="Mahsulot retseptini belgilash",
    description="Mahsulotga ombor ingredientlari retseptini belgilash. Buyurtma yopilganda ingredientlar avtomatik hisobdan chiqariladi.",
)
async def set_product_recipe(
    venueId: int,
    productId: int,
    payload: list[schemas.RecipeItemInput],
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.RecipeItem]:
    """Mahsulot retseptini to'liq o'rnatish (eski retsept o'chiriladi)."""
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    # Mahsulot mavjudligini tekshirish
    product = db.get(models.Product, productId)
    if not product or product.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Product not found")
    # Eski retseptni o'chirish
    old = db.scalars(select(models.ProductRecipe).where(models.ProductRecipe.product_id == productId)).all()
    for o in old:
        db.delete(o)
    db.flush()
    # Yangi retseptni yaratish
    for item_input in payload:
        inv_item = db.get(models.InventoryItem, item_input.inventoryItemId)
        if not inv_item or inv_item.venue_id != venueId:
            raise HTTPException(status_code=404, detail=f"Inventory item {item_input.inventoryItemId} not found")
        db.add(models.ProductRecipe(
            product_id=productId,
            inventory_item_id=item_input.inventoryItemId,
            quantity=item_input.quantity,
        ))
    db.flush()
    # Qaytarish
    return await get_product_recipe(venueId, productId, db, current_user)

