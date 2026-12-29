"""Router: Public API"""
from __future__ import annotations

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import models, schemas
from ..routing import APIRouter
from ..db import get_db

router = APIRouter(tags=["Public API"])


@router.get(
    "/api/public/app-links",
    response_model=schemas.AppLinks,
    tags=["public"],
    summary="Mobil ilova havolalari",
    description="Mobil ilovaning Google Play va App Store havolalari. Kiritilmagani null bo'ladi.",
)
async def public_app_links(db: Session = Depends(get_db)) -> schemas.AppLinks:
    rows = db.scalars(select(models.SiteSetting).where(models.SiteSetting.key.in_(schemas.AppLinks.model_fields))).all()
    return schemas.AppLinks(**{r.key: r.value for r in rows})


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
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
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
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    return await build_public_menu(db, v)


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
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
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
        raise HTTPException(status_code=404, detail=tr("Korxona topilmadi"))
    return await build_public_menu(db, v)


async def build_public_menu(db: Session, v: models.Venue) -> schemas.PublicMenu:
    products = db.scalars(
        select(models.Product)
        .where(models.Product.venue_id == v.id, models.Product.is_available == True)
        .order_by(models.Product.category, models.Product.name)
    ).all()
    # Ombordagi tayyor mahsulot (ichimlik va h.k.) qo'shilganda taomlar ro'yxatiga ham yoziladi, alohida qo'shilmaydi
    public_products = [
        schemas.PublicProduct(
            id=p.id,
            name=p.name,
            price=float(p.price),
            category=p.category,
            description=p.description,
            imageUrl=p.image_url,
            weightUnit=p.unit if p.is_scale else None,
        )
        for p in products
    ]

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
