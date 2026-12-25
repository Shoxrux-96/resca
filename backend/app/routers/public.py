"""Router: Public API"""
from __future__ import annotations

import json

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import send_push_notification, send_telegram_notification
from .online_orders import online_order_to_schema
from .settings import require_setting_enabled

router = APIRouter(tags=["Public API"])


@router.get(
    "/api/public/venues/{venueId}",
    response_model=schemas.PublicVenue,
    tags=["public"],
    summary="Korxona ommaviy ma'lumotlari",
    description="Autentifikatsiyasiz korxona haqida ommaviy ma'lumotlar: nomi, manzil, telefon, ish vaqti.",
)
async def public_get_venue(
    venueId: int,
    db: Session = Depends(get_db),
) -> schemas.PublicVenue:
    v = db.get(models.Venue, venueId)
    if not v:
        raise HTTPException(status_code=404, detail="Venue not found")
    return schemas.PublicVenue(
        id=v.id,
        name=v.name,
        type=v.type,
        logoUrl=v.logo_url,
        address=v.address,
        phone=v.phone,
        instagram=v.instagram,
        telegram=v.telegram,
        facebook=v.facebook,
        latitude=float(v.latitude) if v.latitude is not None else None,
        longitude=float(v.longitude) if v.longitude is not None else None,
    )


@router.get(
    "/api/public/venues/{venueId}/menu",
    response_model=schemas.PublicMenu,
    tags=["public"],
    summary="Korxona menyusi (ommaviy)",
    description="Autentifikatsiyasiz korxonaning to'liq menyusini qaytaradi. Kategoriya bo'yicha guruhlangan.",
)
async def public_get_menu(
    venueId: int,
    db: Session = Depends(get_db),
) -> schemas.PublicMenu:
    v = db.get(models.Venue, venueId)
    if not v:
        raise HTTPException(status_code=404, detail="Venue not found")
    products = db.scalars(
        select(models.Product)
        .where(models.Product.venue_id == venueId, models.Product.is_available == True)
        .order_by(models.Product.category, models.Product.name)
    ).all()
    return schemas.PublicMenu(
        venue=schemas.PublicVenue(
            id=v.id,
            name=v.name,
            type=v.type,
            address=v.address,
            phone=v.phone,
            instagram=v.instagram,
            telegram=v.telegram,
            facebook=v.facebook,
        ),
        products=[
            schemas.PublicProduct(
                id=p.id,
                name=p.name,
                price=float(p.price),
                category=p.category,
                description=p.description,
                imageUrl=p.image_url,
            )
            for p in products
        ],
    )


@router.get(
    "/api/public/menu/by-name/{venueName}",
    response_model=schemas.PublicMenu,
    tags=["public"],
    summary="Menyu nomi bo'yicha",
    description="Korxona nomi (URL-friendly) bo'yicha menyuni qaytaradi.",
)
async def public_get_menu_by_name(
    venueName: str,
    db: Session = Depends(get_db),
) -> schemas.PublicMenu:
    v = db.scalar(select(models.Venue).where(models.Venue.name == venueName))
    if not v:
        raise HTTPException(status_code=404, detail="Venue not found")
    return await build_public_menu(db, v)


@router.get(
    "/api/public/menu/by-id/{venueId}",
    response_model=schemas.PublicMenu,
    tags=["public"],
    summary="Menyu ID bo'yicha",
    description="Korxona IDsi bo'yicha menyuni qaytaradi.",
)
async def public_get_menu_by_id(
    venueId: int,
    db: Session = Depends(get_db),
) -> schemas.PublicMenu:
    v = db.get(models.Venue, venueId)
    if not v:
        raise HTTPException(status_code=404, detail="Venue not found")
    return await build_public_menu(db, v)


@router.post(
    "/api/public/online-orders/{venueId}",
    response_model=schemas.OnlineOrder,
    status_code=status.HTTP_201_CREATED,
    tags=["public"],
    summary="Online buyurtma yaratish",
    description="Mijoz tomonidan online buyurtma berish. Autentifikatsiya kerak emas. Telefon raqam va mahsulotlar ro'yxati kiritiladi.",
)
async def public_create_online_order(
    venueId: int,
    payload: schemas.OnlineOrderInput,
    db: Session = Depends(get_db),
) -> schemas.OnlineOrder:
    """Telegram WebApp orqali kelgan buyurtma."""
    venue = db.get(models.Venue, venueId)
    if not venue:
        raise HTTPException(status_code=404, detail="Venue not found")
    if venue.vertical == "retail":
        raise HTTPException(400, f"Bu do'konga buyurtma /shop/{venueId} sahifasida beriladi")
    require_setting_enabled(db, venueId, "onlineOrdersEnabled")

    # Mahsulotlarni va narxlarni tasdiqlash
    total = 0.0
    items_data = []
    for item in payload.items:
        product = db.get(models.Product, item.productId)
        if not product or product.venue_id != venueId:
            raise HTTPException(status_code=404, detail=f"Product {item.productId} not found")
        line_total = float(product.price) * item.quantity
        total += line_total
        items_data.append({
            "productId": product.id,
            "name": product.name,
            "quantity": item.quantity,
            "price": float(product.price),
            "imageUrl": product.image_url,
        })

    # TelegramCustomer dan telefon va username ni olish
    tg_username = payload.telegramUsername
    tg_phone = payload.customerPhone
    if payload.telegramUserId:
        tc = db.query(models.TelegramCustomer).filter(
            models.TelegramCustomer.venue_id == venueId,
            models.TelegramCustomer.telegram_user_id == payload.telegramUserId,
        ).first()
        if tc:
            if not tg_phone and tc.phone:
                tg_phone = tc.phone
            if not tg_username:
                tg_username = tc.telegram_username

    o = models.OnlineOrder(
        venue_id=venueId,
        customer_name=payload.customerName,
        customer_phone=tg_phone,
        customer_address=payload.customerAddress,
        telegram_user_id=payload.telegramUserId,
        telegram_username=tg_username,
        items_json=json.dumps(items_data),
        total_amount=total,
        status="new",
        notes=payload.notes,
        delivery_type=payload.deliveryType,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    db.add(o)
    db.flush()
    db.refresh(o)

    # Push notification — yangi onlayn buyurtma
    try:
        items_str = "\n".join(
            f"  {i+1}. {it.name} × {it.quantity}"
            for i, it in enumerate(payload.items[:5])
        ) if payload.items else ""
        if len(payload.items) > 5:
            items_str += f"\n  …va yana {len(payload.items)-5} ta"
        tg_body = f"Buyurtma #{o.id}"
        tg_body += f"\nMijoz: {payload.customerName or '—'}"
        tg_body += f"\nYetkazish: {payload.deliveryType}"
        if items_str:
            tg_body += f"\n\n{items_str}"
        tg_body += f"\n\nJami: {total:,.0f} so'm"
        send_push_notification(
            db, venueId,
            title=f"🛵 Yangi onlayn buyurtma #{o.id}",
            body=f"{payload.customerName} · {total:,.0f} so'm · {payload.deliveryType}",
            url="/admin/online-orders",
        )
        send_telegram_notification(
            db, venueId,
            title="Yangi onlayn buyurtma",
            body=tg_body,
        )
    except Exception:
        pass

    return online_order_to_schema(db, o)


@router.get(
    "/api/public/online-orders/{venueId}/history",
    response_model=list[schemas.OnlineOrder],
    tags=["public"],
    summary="Online buyurtmalar tarixi",
    description="Mijozning (telefon raqam bo'yicha) online buyurtmalari tarixi.",
)
async def public_online_order_history(
    venueId: int,
    telegram_user_id: str,
    db: Session = Depends(get_db),
):
    """Telegram foydalanuvchining buyurtma tarixi."""
    orders = db.scalars(
        select(models.OnlineOrder)
        .where(
            models.OnlineOrder.venue_id == venueId,
            # Egasi noma'lum buyurtmalar berilmaydi: ularda boshqa mijozning ismi, telefoni va manzili bor
            models.OnlineOrder.telegram_user_id == telegram_user_id,
            models.OnlineOrder.telegram_user_id != "",
        )
        .order_by(models.OnlineOrder.created_at.desc())
        .limit(50)
    ).all()
    return [online_order_to_schema(db, o) for o in orders]



async def build_public_menu(db: Session, v: models.Venue) -> schemas.PublicMenu:
    products = db.scalars(
        select(models.Product)
        .where(models.Product.venue_id == v.id, models.Product.is_available == True)
        .order_by(models.Product.category, models.Product.name)
    ).all()
    # Omborxonadagi tayyor mahsulotlar (direct items)
    direct_items = db.scalars(
        select(models.InventoryItem)
        .where(
            models.InventoryItem.venue_id == v.id,
            models.InventoryItem.item_type == "direct",
            models.InventoryItem.quantity > 0,
            models.InventoryItem.sell_price > 0,
        )
        .order_by(models.InventoryItem.category, models.InventoryItem.name)
    ).all()
    # Mahsulotlar va tayyor mahsulotlarni bir ro'yxatga jamlash
    existing_names = {p.name.lower() for p in products}
    public_products = [
        schemas.PublicProduct(
            id=p.id,
            name=p.name,
            price=float(p.price),
            category=p.category,
            description=p.description,
            imageUrl=p.image_url,
        )
        for p in products
    ]
    for d in direct_items:
        if d.name.lower() in existing_names:
            continue
        public_products.append(schemas.PublicProduct(
            id=d.id + 100000,  # ID to'qnashuvini oldini olish
            name=d.name,
            price=float(d.sell_price),
            category=d.category or "Tayyor mahsulot",
            description=None,
            imageUrl=d.image_url,
        ))

    return schemas.PublicMenu(
        venue=schemas.PublicVenue(
            id=v.id,
            name=v.name,
            type=v.type,
            logoUrl=v.logo_url,
            address=v.address,
            phone=v.phone,
            instagram=v.instagram,
            telegram=v.telegram,
            facebook=v.facebook,
            latitude=float(v.latitude) if v.latitude is not None else None,
            longitude=float(v.longitude) if v.longitude is not None else None,
        ),
        products=public_products,
    )


