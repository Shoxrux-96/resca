"""Router: Venue Settings"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import require_venue_access

router = APIRouter(tags=["Venue Settings"])

# API kaliti (camelCase) -> venue_settings ustuni
SETTINGS_FIELD_MAP = {
    "receiptQrEnabled": "receipt_qr_enabled",
    "receiptLogoEnabled": "receipt_logo_enabled",
    "onlineOrdersEnabled": "online_orders_enabled",
    "kassirCancelReceipt": "kassir_cancel_receipt",
    "kassirGiveDiscount": "kassir_give_discount",
    "roomBookingEnabled": "room_booking_enabled",
    "waiterCancelOrder": "waiter_cancel_order",
    "waiterGiveDiscount": "waiter_give_discount",
    "kitchenAutoAccept": "kitchen_auto_accept",
    "servicePercent": "service_percent",
    "inventoryLowAlert": "inventory_low_alert",
    "barcodeRequired": "barcode_required",
    "expiryTracking": "expiry_tracking",
    "supplierManagement": "supplier_management",
    "priceHistoryEnabled": "price_history_enabled",
}


@router.get(
    "/api/venues/{venueId}/settings",
    response_model=schemas.VenueSettingsSchema,
    tags=["settings"],
    summary="Korxona sozlamalari",
    description="Korxonaning barcha sozlamalarini qaytaradi: online buyurtma, chegirma ruxsatlari, valyuta, chek formati va boshqalar.",
)
async def get_venue_settings(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.VenueSettingsSchema:
    require_venue_access(current_user, venueId)
    s = get_or_create_settings(db, venueId)
    return settings_to_schema(s)


@router.patch(
    "/api/venues/{venueId}/settings",
    response_model=schemas.VenueSettingsSchema,
    tags=["settings"],
    summary="Sozlamalarni yangilash",
    description="Korxona sozlamalarini qisman yangilash. Faqat yuborilgan maydonlar o'zgartiriladi.",
)
async def update_venue_settings(
    venueId: int,
    payload: schemas.VenueSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.VenueSettingsSchema:
    require_venue_access(current_user, venueId)
    # Kassir o'ziga chegirma/bekor qilish huquqini yoqib olmasligi kerak
    if current_user.role not in ("owner", "admin", "shop_admin"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, tr("Sozlamalarni faqat admin o'zgartira oladi"))
    s = get_or_create_settings(db, venueId)
    patch = payload.model_dump(exclude_none=True)
    for schema_key, val in patch.items():
        setattr(s, SETTINGS_FIELD_MAP[schema_key], val)
    db.flush()
    db.refresh(s)
    return settings_to_schema(s)


# ============================================================================
# EXPENSES (Xarajatlar) & FINANCE ENDPOINTS
# ============================================================================



def get_or_create_settings(db: Session, venue_id: int) -> models.VenueSettings:
    s = db.scalar(select(models.VenueSettings).where(models.VenueSettings.venue_id == venue_id))
    if s is None:
        s = models.VenueSettings(venue_id=venue_id)
        db.add(s)
        db.flush()
        db.refresh(s)
    return s


def require_setting_enabled(db: Session, venue_id: int, schema_key: str) -> None:
    """Berilgan funksiya sozlamada yoqilganligini tekshirish.
    Agar o'chirilgan bo'lsa HTTP 403 qaytaradi.
    schema_key — camelCase kalit (masalan 'onlineOrdersEnabled').
    """
    s = get_or_create_settings(db, venue_id)
    db_key = SETTINGS_FIELD_MAP.get(schema_key)
    if db_key is None:
        return
    enabled = getattr(s, db_key, None)
    if enabled is False:
        raise HTTPException(status_code=403, detail=tr("Bu amalga admin ruxsat bermagan (Sozlamalar bo'limida yoqiladi)"))


def settings_to_schema(s: models.VenueSettings) -> schemas.VenueSettingsSchema:
    return schemas.VenueSettingsSchema(
        receiptQrEnabled=s.receipt_qr_enabled,
        receiptLogoEnabled=s.receipt_logo_enabled,
        onlineOrdersEnabled=s.online_orders_enabled,
        kassirCancelReceipt=s.kassir_cancel_receipt,
        kassirGiveDiscount=s.kassir_give_discount,
        roomBookingEnabled=s.room_booking_enabled,
        waiterCancelOrder=s.waiter_cancel_order,
        waiterGiveDiscount=s.waiter_give_discount,
        kitchenAutoAccept=s.kitchen_auto_accept,
        servicePercent=float(s.service_percent),
        inventoryLowAlert=s.inventory_low_alert,
        barcodeRequired=s.barcode_required,
        expiryTracking=s.expiry_tracking,
        supplierManagement=s.supplier_management,
        priceHistoryEnabled=s.price_history_enabled,
    )


