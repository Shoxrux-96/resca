"""Router: Push Notifications"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..settings import settings
from ..helpers import send_push_notification

router = APIRouter(tags=["Push Notifications"])


@router.get("/api/push/vapid-key", response_model=schemas.VapidPublicKeyResponse, tags=["push"],
    summary="VAPID kalit olish",
    description="Web Push xabarnomalar uchun VAPID public kalitni qaytaradi. Mobil ilovada push obuna qilish uchun kerak.",
)
async def get_vapid_public_key() -> schemas.VapidPublicKeyResponse:
    return schemas.VapidPublicKeyResponse(publicKey=settings.VAPID_PUBLIC_KEY)


@router.post("/api/push/subscribe", tags=["push"],
    summary="Push obuna qilish",
    description="Qurilmani push xabarnomalar uchun obuna qilish. endpoint, p256dh va auth kalitlari kerak.",
)
async def push_subscribe(
    payload: schemas.PushSubscriptionInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    p256dh = payload.keys.get("p256dh", "")
    auth_key = payload.keys.get("auth", "")
    if not p256dh or not auth_key:
        raise HTTPException(status_code=422, detail="Missing keys")
    # Mavjud bo'lsa yangilash, bo'lmasa yaratish
    existing = db.scalar(
        select(models.PushSubscription).where(models.PushSubscription.endpoint == payload.endpoint)
    )
    if existing:
        existing.user_id = current_user.id
        existing.venue_id = current_user.venueId
        existing.p256dh = p256dh
        existing.auth = auth_key
        existing.user_agent = payload.userAgent
    else:
        db.add(models.PushSubscription(
            user_id=current_user.id,
            venue_id=current_user.venueId,
            endpoint=payload.endpoint,
            p256dh=p256dh,
            auth=auth_key,
            user_agent=payload.userAgent,
        ))
    db.flush()
    return {"detail": "subscribed"}


@router.post("/api/push/unsubscribe", tags=["push"],
    summary="Push obunani bekor qilish",
    description="Qurilmani push xabarnomalari obunasidan chiqarish.",
)
async def push_unsubscribe(
    endpoint: str,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    sub = db.scalar(select(models.PushSubscription).where(models.PushSubscription.endpoint == endpoint))
    if sub:
        db.delete(sub)
    return {"detail": "unsubscribed"}


@router.post("/api/push/test", tags=["push"],
    summary="Test push xabar yuborish",
    description="O'zingizga test push xabar yuborish.",
)
async def push_test(
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    """Test xabar yuborish (debug uchun)."""
    if current_user.venueId:
        send_push_notification(
            db, current_user.venueId,
            title="Test bildirishnoma",
            body=f"Salom, {current_user.name or current_user.username}! Push ishlayapti.",
            url="/admin/dashboard",
        )
    return {"detail": "sent"}

