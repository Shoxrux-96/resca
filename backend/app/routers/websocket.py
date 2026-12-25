"""Router: WebSocket — real-time ulanishlar.

Barcha WebSocket endpointlar JWT token orqali autentifikatsiya qilinadi.
Token query parametr sifatida yuboriladi: ws://host/ws/venue/1/orders?token=eyJ...

Xonalar (rooms):
- orders        — buyurtmalar oqimi (kassir, afitsiant, admin)
- kitchen       — oshxona paneli (oshpaz, admin)
- notifications — bildirishnomalar (barcha rollar)
- reports       — hisobotlar va dashboard (admin, owner)
- tables        — stol holatlari (afitsiant, admin)
- inventory     — ombor o'zgarishlari (admin, warehouse_manager)
- ai            — AI tahlil yangilanishlari (admin, owner)
- pos           — kassa real-time (kassir, shop_kassir)

Event formatlar:
{
    "event": "new_order",         // event nomi
    "data": {...},                // ma'lumotlar
    "room": "orders",             // xona
    "venueId": 1,                 // korxona
    "timestamp": "2026-..."       // vaqt (avtomatik)
}
"""
from __future__ import annotations

import json
import logging

from fastapi import Depends, Query, WebSocket, WebSocketDisconnect
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models, schemas
from ..routing import APIRouter
from ..db import get_db, session_scope
from ..settings import settings
from ..websocket_manager import manager

logger = logging.getLogger(__name__)

router = APIRouter(tags=["WebSocket"])

VALID_ROOMS = {
    "orders", "kitchen", "notifications", "reports",
    "tables", "inventory", "ai", "pos",
}

ROOM_ROLES = {
    "orders": {"owner", "admin", "kassir", "waiter", "shop_admin", "shop_kassir"},
    "kitchen": {"owner", "admin", "oshpaz"},
    "notifications": None,  # barcha rollar
    "reports": {"owner", "admin", "shop_admin"},
    "tables": {"owner", "admin", "waiter", "kassir"},
    "inventory": {"owner", "admin", "warehouse_manager", "shop_admin"},
    "ai": {"owner", "admin", "shop_admin"},
    "pos": {"owner", "admin", "kassir", "shop_kassir"},
}


def _authenticate_ws(token: str | None, db: Session) -> schemas.User | None:
    """JWT token dan foydalanuvchini olish."""
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        user_id = payload.get("sub")
        if not user_id:
            return None
        user = db.get(models.User, int(user_id))
        if not user:
            return None
        venue = None
        if user.venue_id:
            venue = db.get(models.Venue, user.venue_id)
        return schemas.User(
            id=user.id,
            username=user.username,
            role=user.role,
            name=user.name,
            phone=user.phone,
            venueId=user.venue_id,
            venueName=venue.name if venue else None,
            createdAt=user.created_at,
        )
    except (JWTError, ValueError, TypeError):
        return None


def _check_venue_access(user: schemas.User, venue_id: int) -> bool:
    """Foydalanuvchi korxonaga kirish huquqiga ega ekanini tekshirish."""
    if user.role == "owner":
        return True
    return user.venueId == venue_id


# ============================================================================
# Umumiy WebSocket endpoint
# ============================================================================

@router.websocket("/ws/venue/{venue_id}/{room}")
async def websocket_venue_room(
    websocket: WebSocket,
    venue_id: int,
    room: str,
    token: str = Query(None),
):
    """Korxona xonasiga WebSocket ulanish.

    URL format: ws://host/ws/venue/{venue_id}/{room}?token={jwt_token}

    Ulanishdan so'ng server "connected" eventi yuboradi.
    Klient ping/pong yoki boshqa xabarlar yuborishi mumkin.
    Server tomondan real-time eventlar keladi.
    """
    if room not in VALID_ROOMS:
        await websocket.close(code=4001, reason=f"Noto'g'ri xona: {room}")
        return

    with session_scope() as db:
        user = _authenticate_ws(token, db)

    if not user:
        await websocket.close(code=4002, reason="Autentifikatsiya xatosi")
        return

    if not _check_venue_access(user, venue_id):
        await websocket.close(code=4003, reason="Korxonaga kirish ruxsati yo'q")
        return

    allowed_roles = ROOM_ROLES.get(room)
    if allowed_roles and user.role not in allowed_roles:
        await websocket.close(code=4004, reason=f"'{room}' xonasiga '{user.role}' roli kira olmaydi")
        return

    await manager.connect(
        websocket, venue_id, room,
        user_id=user.id, role=user.role,
    )

    try:
        while True:
            data = await websocket.receive_text()
            try:
                msg = json.loads(data)
            except json.JSONDecodeError:
                await websocket.send_json({"event": "error", "message": "Noto'g'ri JSON format"})
                continue

            event = msg.get("event", "")

            if event == "ping":
                await websocket.send_json({"event": "pong"})

            elif event == "subscribe_room":
                # Qo'shimcha xonaga obuna (bitta ulanishda)
                extra_room = msg.get("room")
                if extra_room in VALID_ROOMS:
                    extra_allowed = ROOM_ROLES.get(extra_room)
                    if not extra_allowed or user.role in extra_allowed:
                        await manager.connect(
                            websocket, venue_id, extra_room,
                            user_id=user.id, role=user.role,
                        )

            elif event == "get_stats":
                stats = manager.get_stats(venue_id)
                await websocket.send_json({"event": "stats", "data": stats})

    except WebSocketDisconnect:
        await manager.disconnect(websocket)
    except Exception as e:
        logger.error("WebSocket error: %s", e)
        await manager.disconnect(websocket)


# ============================================================================
# WebSocket status endpoint (REST)
# ============================================================================

@router.get(
    "/api/ws/status",
    summary="WebSocket ulanishlar holati",
    description=(
        "Barcha faol WebSocket ulanishlar statistikasi: "
        "korxonalar bo'yicha, xonalar bo'yicha ulanishlar soni."
    ),
    tags=["websocket"],
)
async def ws_status():
    return {"success": True, "data": manager.get_stats()}


@router.get(
    "/api/ws/venue/{venue_id}/status",
    summary="Korxona WebSocket holati",
    description="Ma'lum korxonaning WebSocket ulanishlari: xonalar va ulanishlar soni.",
    tags=["websocket"],
)
async def ws_venue_status(venue_id: int):
    return {"success": True, "data": manager.get_stats(venue_id)}
