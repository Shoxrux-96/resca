"""WebSocket connection manager — real-time xabar almashish.

Har bir korxona (venue) uchun alohida xonalar (rooms):
- orders     — buyurtmalar oqimi (kassir, afitsiant)
- kitchen    — oshxona paneli (oshpaz)
- notifications — bildirishnomalar (barcha)
- reports    — hisobotlar va dashboard yangilanishlari
- tables     — stol holatlari
- inventory  — ombor o'zgarishlari
- ai         — AI tahlil yangilanishlari

Foydalanish:
    from app.websocket_manager import manager

    # Xabar yuborish
    await manager.broadcast(venue_id, "orders", {"event": "new_order", ...})

    # Barcha xonalarga
    await manager.broadcast_all(venue_id, {"event": "notification", ...})
"""
from __future__ import annotations

import json
import logging
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Venue-based WebSocket connection manager."""

    def __init__(self) -> None:
        # {venue_id: {room: set[WebSocket]}}
        self._connections: dict[int, dict[str, set[WebSocket]]] = defaultdict(
            lambda: defaultdict(set)
        )
        # {websocket: {"venue_id": int, "room": str, "user_id": int, "role": str}}
        self._metadata: dict[WebSocket, dict[str, Any]] = {}

    # ------------------------------------------------------------------
    # Connection lifecycle
    # ------------------------------------------------------------------

    async def connect(
        self,
        ws: WebSocket,
        venue_id: int,
        room: str,
        user_id: int | None = None,
        role: str | None = None,
    ) -> None:
        await ws.accept()
        self._connections[venue_id][room].add(ws)
        self._metadata[ws] = {
            "venue_id": venue_id,
            "room": room,
            "user_id": user_id,
            "role": role,
            "connected_at": datetime.now(timezone.utc).isoformat(),
        }
        logger.info(
            "WS connect: venue=%s room=%s user=%s role=%s (total=%d)",
            venue_id, room, user_id, role,
            len(self._connections[venue_id][room]),
        )
        await ws.send_json({
            "event": "connected",
            "room": room,
            "venueId": venue_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })

    async def disconnect(self, ws: WebSocket) -> None:
        meta = self._metadata.pop(ws, None)
        if meta:
            venue_id = meta["venue_id"]
            room = meta["room"]
            self._connections[venue_id][room].discard(ws)
            if not self._connections[venue_id][room]:
                del self._connections[venue_id][room]
            if not self._connections[venue_id]:
                del self._connections[venue_id]
            logger.info(
                "WS disconnect: venue=%s room=%s user=%s",
                venue_id, room, meta.get("user_id"),
            )

    # ------------------------------------------------------------------
    # Broadcasting
    # ------------------------------------------------------------------

    async def broadcast(
        self, venue_id: int, room: str, data: dict[str, Any]
    ) -> int:
        """Korxonaning ma'lum xonasiga xabar yuborish. Returns sent count."""
        data["timestamp"] = datetime.now(timezone.utc).isoformat()
        connections = list(self._connections.get(venue_id, {}).get(room, set()))
        sent = 0
        for ws in connections:
            try:
                await ws.send_json(data)
                sent += 1
            except Exception:
                await self.disconnect(ws)
        return sent

    async def broadcast_all(
        self, venue_id: int, data: dict[str, Any]
    ) -> int:
        """Korxonaning BARCHA xonalariga xabar yuborish."""
        data["timestamp"] = datetime.now(timezone.utc).isoformat()
        sent = 0
        rooms = dict(self._connections.get(venue_id, {}))
        for room, connections in rooms.items():
            for ws in list(connections):
                try:
                    await ws.send_json(data)
                    sent += 1
                except Exception:
                    await self.disconnect(ws)
        return sent

    async def send_to_user(
        self, venue_id: int, user_id: int, data: dict[str, Any]
    ) -> int:
        """Ma'lum foydalanuvchiga xabar yuborish (barcha ulanishlariga)."""
        data["timestamp"] = datetime.now(timezone.utc).isoformat()
        sent = 0
        for room, connections in self._connections.get(venue_id, {}).items():
            for ws in list(connections):
                meta = self._metadata.get(ws)
                if meta and meta.get("user_id") == user_id:
                    try:
                        await ws.send_json(data)
                        sent += 1
                    except Exception:
                        await self.disconnect(ws)
        return sent

    async def send_to_role(
        self, venue_id: int, role: str, data: dict[str, Any]
    ) -> int:
        """Ma'lum roldagi barcha foydalanuvchilarga xabar yuborish."""
        data["timestamp"] = datetime.now(timezone.utc).isoformat()
        sent = 0
        for room, connections in self._connections.get(venue_id, {}).items():
            for ws in list(connections):
                meta = self._metadata.get(ws)
                if meta and meta.get("role") == role:
                    try:
                        await ws.send_json(data)
                        sent += 1
                    except Exception:
                        await self.disconnect(ws)
        return sent

    # ------------------------------------------------------------------
    # Stats
    # ------------------------------------------------------------------

    def get_stats(self, venue_id: int | None = None) -> dict:
        if venue_id is not None:
            rooms = self._connections.get(venue_id, {})
            return {
                "venueId": venue_id,
                "rooms": {r: len(conns) for r, conns in rooms.items()},
                "totalConnections": sum(len(c) for c in rooms.values()),
            }
        total = 0
        venues = {}
        for vid, rooms in self._connections.items():
            count = sum(len(c) for c in rooms.values())
            venues[vid] = count
            total += count
        return {"totalConnections": total, "venues": venues}


# Singleton instance
manager = ConnectionManager()
