"""Router: Products"""
from __future__ import annotations
import base64
import binascii
import secrets
from decimal import Decimal


from fastapi import Depends, HTTPException, status, Response, Query
from sqlalchemy import case, delete, func, select, update
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, batches, models, schemas, stock as cafe_stock, subscription
from ..paging import Page, matches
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
    search: str | None = Query(None, max_length=100),
    category: str | None = Query(None, max_length=100),
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Product]:
    require_venue_access(current_user, venueId)
    q = select(models.Product).where(models.Product.venue_id == venueId).order_by(models.Product.id)
    found = matches(search, models.Product.name, models.Product.barcode)
    if found is not None:
        q = q.where(found)
    if category:
        q = q.where(models.Product.category == category)
    products = page.rows(db, q)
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


def _shop_barcode(db: Session, venue_id: int, barcode: str | None, product_id: int = 0) -> str | None:
    """Do'konda bitta kod ikki mahsulotga yozilsa, skaner boshqasini sotib yuboradi."""
    code, p = (barcode or "").strip() or None, models.Product
    if code and (taken := db.scalar(select(p.name).where(p.venue_id == venue_id, p.barcode == code, p.id != product_id).limit(1))):
        raise HTTPException(409, tr("Bu kod \"{0}\" mahsulotiga yozilgan", taken))
    return code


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
    subscription.require_room(db, venueId, "products")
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
        p.barcode = _shop_barcode(db, venueId, p.barcode)
    else:
        p.stock, p.barcode = None, (p.barcode or "").strip() or None
        cafe_stock.check_barcode(db, venueId, p.barcode)
        if stock is not None:
            cafe_stock.check_name(db, venueId, p.name, None)
            if not p.is_scale:
                batches.require_whole(p.name, p.unit, stock)
    db.add(p)
    db.flush()
    if retail and stock is not None:
        if not p.is_scale:
            batches.require_whole(p.name, p.unit, stock)
        batches.edit(db, p, {"stock": stock})
        for first in batches.open_batches(db, p):
            first.lot_number, first.expiry_date = p.lot_number, p.expiry_date
    if not retail and stock is not None:
        cafe_stock.save_direct(db, p, cafe_stock.SHARED, stock, payload.minQuantity, current_user.id)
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
        raise HTTPException(status_code=404, detail=tr("Mahsulot topilmadi"))
    patch = payload.model_dump(exclude_unset=True)
    if "imageUrl" in patch:
        patch["image_url"] = patch.pop("imageUrl")
        if patch["image_url"] != p.image_url:
            db.execute(delete(models.ProductImage).where(models.ProductImage.product_id == p.id))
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
    minimum = patch.pop("minQuantity", None)
    retail = batches.is_retail(db, venueId)
    quantity = None if retail else patch.pop("stock", None)  # kafe qoldig'i ombor yozuvida yuritiladi
    if not retail:
        if "barcode" in patch:
            patch["barcode"] = (patch["barcode"] or "").strip() or None
            cafe_stock.check_barcode(db, venueId, patch["barcode"], product=p)
        if quantity is not None and not patch.get("is_scale", p.is_scale) and batches.exact(quantity) != batches.exact(p.stock or 0):
            batches.require_whole(p.name, patch.get("unit") or p.unit, quantity)
    elif "barcode" in patch and (patch["barcode"] or "").strip() != (p.barcode or ""):  # avvaldan takrorlangani boshqa tahrirga to'sqinlik qilmasin
        patch["barcode"] = _shop_barcode(db, venueId, patch["barcode"], p.id)
    old_price = float(p.price)
    if retail and {"stock", "cost_price"} & patch.keys():
        batches.lock_product(db, p.id)
        if "stock" in patch and not patch.get("is_scale", p.is_scale):
            batches.require_whole(p.name, patch.get("unit") or p.unit, patch["stock"])
        batches.edit(db, p, {k: patch.pop(k) for k in ("stock", "cost_price") if k in patch})
    tracked = not retail and cafe_stock.direct_item(db, venueId, p.name) is not None
    if not retail and (quantity is not None or tracked) and patch.get("name", p.name) != p.name:
        cafe_stock.check_name(db, venueId, patch["name"], p.id)
    if patch.get("name", p.name) != p.name and not retail:
        # Ombordagi ichimlik menyu bilan nomi orqali bog'langan: birga o'zgarmasa, savdoda ombordan ayirilmay qoladi
        item = models.InventoryItem
        db.execute(update(item).where(item.venue_id == venueId, item.item_type == "direct", item.name == p.name)
                   .values(name=patch["name"]))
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
    if not retail and (tracked or quantity is not None):
        cafe_stock.save_direct(db, p, patch, quantity, minimum, current_user.id)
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
    if not batches.is_retail(db, venueId) and (item := cafe_stock.direct_item(db, venueId, p.name)):
        cafe_stock.delete_item(db, item)
    # Mahsulotga bog'langan yozuvlar o'chirishga to'sqinlik qiladi; sotuvlar tarixi saqlanadi
    db.execute(delete(models.PriceHistory).where(models.PriceHistory.product_id == p.id))
    db.execute(delete(models.ProductRecipe).where(models.ProductRecipe.product_id == p.id))
    db.execute(delete(models.ProductImage).where(models.ProductImage.product_id == p.id))
    db.delete(p)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


MAX_IMAGE = 700_000  # baytda; ilova va sayt rasmni yuklashdan oldin kichraytiradi
IMAGE_EDITORS = ("owner", "admin", "shop_admin")


def _image_type(data: bytes) -> str | None:
    """Tur faylning o'zidan aniqlanadi, yuborganning so'ziga ishonilmaydi."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return "image/webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None


def _own_product(db: Session, venue_id: int, product_id: int) -> models.Product:
    p = db.get(models.Product, product_id, with_for_update=True)
    if not p or p.venue_id != venue_id:
        raise HTTPException(status_code=404, detail=tr("Mahsulot topilmadi"))
    return p


@router.put(
    "/api/venues/{venueId}/products/{id}/image", response_model=schemas.Product, tags=["products"],
    summary="Mahsulot rasmini yuklash",
    description="JPEG, PNG yoki WebP, 700 KB gacha. Hodim rasmsiz mahsulotga rasm qo'yadi, boridan boshqasiga almashtirish adminda (o'zi qo'shgan mahsulotdan tashqari).",
)
def upload_image(venueId: int, id: int, payload: schemas.ProductImageInput, db: Session = Depends(get_db),
                 current_user: schemas.User = Depends(auth.get_current_user)) -> schemas.Product:
    require_venue_access(current_user, venueId)
    p = _own_product(db, venueId, id)
    if p.image_url and current_user.role not in IMAGE_EDITORS and p.created_by != current_user.id:
        raise HTTPException(403, tr("Bu mahsulotda rasm bor. Uni admin almashtiradi"))
    try:
        data = base64.b64decode(payload.image.rpartition(",")[2], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, tr("Rasm buzilgan. Boshqasini tanlang")) from None
    mime = _image_type(data)
    if not mime:
        raise HTTPException(400, tr("Bu fayl rasm emas. JPEG, PNG yoki WebP yuklang"))
    if len(data) > MAX_IMAGE:
        raise HTTPException(400, tr("Rasm juda katta. Kichikrog'ini tanlang"))
    version = secrets.token_hex(8)
    db.merge(models.ProductImage(product_id=p.id, version=version, mime=mime, data=data))
    p.image_url = f"/api/public/images/{p.id}/{version}"
    db.flush()
    return product_to_schema(p)


@router.delete(
    "/api/venues/{venueId}/products/{id}/image", response_model=schemas.Product, tags=["products"],
    summary="Mahsulot rasmini o'chirish", description="Mahsulot rasmsiz qoladi.",
)
def delete_image(venueId: int, id: int, db: Session = Depends(get_db),
                 current_user: schemas.User = Depends(auth.require_role(*IMAGE_EDITORS))) -> schemas.Product:
    require_venue_access(current_user, venueId)
    p = _own_product(db, venueId, id)
    db.execute(delete(models.ProductImage).where(models.ProductImage.product_id == p.id))
    p.image_url = None
    db.flush()
    return product_to_schema(p)


@router.get("/api/public/images/{id}/{version}", tags=["products"], response_class=Response,
            summary="Mahsulot rasmi", description="Kirishsiz ochiladi. Rasm almashsa manzili ham almashadi, shuning uchun brauzerda uzoq saqlanadi.")
def product_image(id: int, version: str, db: Session = Depends(get_db)) -> Response:
    image = db.get(models.ProductImage, id)
    if not image or image.version != version:
        raise HTTPException(404, tr("Rasm topilmadi"))
    return Response(image.data, media_type=image.mime, headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})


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
    product = db.get(models.Product, productId)
    if not product or product.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Mahsulot topilmadi"))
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
        raise HTTPException(status_code=404, detail=tr("Mahsulot topilmadi"))
    # Eski retseptni o'chirish
    old = db.scalars(select(models.ProductRecipe).where(models.ProductRecipe.product_id == productId)).all()
    for o in old:
        db.delete(o)
    db.flush()
    # Yangi retseptni yaratish
    for item_input in payload:
        inv_item = db.get(models.InventoryItem, item_input.inventoryItemId)
        if not inv_item or inv_item.venue_id != venueId:
            raise HTTPException(status_code=404, detail=tr("Ombor mahsuloti topilmadi"))
        db.add(models.ProductRecipe(
            product_id=productId,
            inventory_item_id=item_input.inventoryItemId,
            quantity=item_input.quantity,
        ))
    db.flush()
    # Qaytarish
    return await get_product_recipe(venueId, productId, db, current_user)

