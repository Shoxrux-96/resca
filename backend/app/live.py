"""Jonli yangilanish: ma'lumot o'zgarsa, shu korxona ekranlariga "changed" signali yuboriladi.

Signalda ma'lumot yo'q: ekranlar o'z ruxsati bilan oddiy API'dan qayta yuklaydi.
Ulanishlar shu jarayon xotirasida. Jarayonlar bir nechta bo'lsa, signal Redis orqali hammasiga boradi.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from . import auth, cache, models
from .db import session_scope

router = APIRouter()

# {ulanish: korxonalar}; tizim egasi uchun None, u barcha signallarni oladi
_clients: dict[WebSocket, set[int] | None] = {}
# Ta'minotchilar {ulanish: foydalanuvchi}: faqat yuk xatlariga tegishli signal boradi, do'kondagi har bir savdo emas
_suppliers: dict[WebSocket, int] = {}
_tasks: set[asyncio.Task] = set()

_VENUE_IN_PATH = re.compile(r"/(?:venues|online-orders|webhook|shops)/(\d+)")
CHANNEL = "live"
_WRITE = {"POST", "PUT", "PATCH", "DELETE"}


def _supplier_venues(uid: int) -> set[int]:
    with session_scope() as db:
        return set(db.scalars(select(models.Supplier.venue_id).where(
            models.Supplier.user_id == uid, models.Supplier.is_active.is_(True))))


def _user_venue(token: str) -> tuple[bool, str | None, int | None]:
    """(token to'g'rimi, roli, korxonasi)."""
    try:
        uid = int(auth.decode_token(token)["uid"])
    except Exception:
        return False, None, None
    with session_scope() as db:
        user = db.get(models.User, uid)
        return (True, user.role, user.venue_id) if user else (False, None, None)


@router.websocket("/api/ws")
async def live_socket(ws: WebSocket) -> None:
    await ws.accept()
    try:
        # Token URL'da emas, birinchi xabarda: server jurnallariga yozilib qolmaydi
        first = await asyncio.wait_for(ws.receive_text(), timeout=10)
        token = str(json.loads(first).get("token", ""))
        ok, role, venue_id = _user_venue(token)
        if not ok or (role not in ("owner", "supplier") and venue_id is None):
            await ws.close(code=4001)
            return
        if role == "supplier":
            uid = int(auth.decode_token(token)["uid"])
            _suppliers[ws], _clients[ws] = uid, _supplier_venues(uid)
        else:
            _clients[ws] = None if role == "owner" else {venue_id}
        await ws.send_json({"type": "ready"})
        while True:
            await ws.receive_text()  # mijoz "ping" yuboradi: ulanish uzilib qolmasin
            await ws.send_json({"type": "pong"})
    except (WebSocketDisconnect, asyncio.TimeoutError, ValueError, AttributeError, RuntimeError):
        pass
    finally:
        _clients.pop(ws, None)
        _suppliers.pop(ws, None)


async def _send(ws: WebSocket) -> None:
    try:
        await asyncio.wait_for(ws.send_json({"type": "changed"}), timeout=5)
    except Exception:
        _clients.pop(ws, None)


async def publish(venue_ids: set[int], waybills: bool, links: bool) -> None:
    """Hamma jarayonlardagi ekranlarga. Redis bo'lmasa, faqat shu jarayondagilarga."""
    if cache._async is not None and cache._up():
        try:
            await cache._async.publish(CHANNEL, json.dumps({"venues": list(venue_ids), "waybills": waybills, "links": links}))
            return
        except cache.redis.RedisError as e:
            cache._failed(e)
    _deliver(venue_ids, waybills, links)


async def listen() -> None:
    """Boshqa jarayonlardan kelgan signallar. Redis uzilsa qayta ulanadi."""
    if cache._async is None:
        return
    while True:
        client = cache.aioredis.Redis.from_url(cache.settings.REDIS_URL, socket_connect_timeout=2, health_check_interval=15)
        try:
            async with client.pubsub() as channel:
                await channel.subscribe(CHANNEL)
                # Uzilish paytida o'tib ketgan o'zgarishlar bo'lishi mumkin: hamma ekran qayta yuklaydi
                for ws in list(_clients):
                    _spawn(_send(ws))
                async for message in channel.listen():
                    if message["type"] == "message":
                        data = json.loads(message["data"])
                        _deliver(set(data["venues"]), data["waybills"], data["links"])
        except asyncio.CancelledError:
            raise
        except Exception as e:
            logging.getLogger("uvicorn.error").warning("Jonli signal kanali uzildi: %s", type(e).__name__)
        finally:
            await client.aclose()
        await asyncio.sleep(1)


def _spawn(job) -> None:
    task = asyncio.create_task(job)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


def _deliver(venue_ids: set[int], waybills: bool, relink: bool) -> None:
    # Do'kon ta'minotchi qo'shsa yoki to'xtatsa, uning ochiq kabinetidagi do'konlar ro'yxati ham yangilansin:
    # signal eski va yangi bog'lanishlar bo'yicha boradi, keyin faqat yangisi qoladi
    links: dict[WebSocket, set[int]] = {}
    if relink:
        links = {ws: _supplier_venues(uid) for ws, uid in _suppliers.items()}
        for ws, now in links.items():
            _clients[ws] = (_clients.get(ws) or set()) | now
    _signal(venue_ids, waybills)
    _clients.update(links)


def _signal(venue_ids: set[int], waybills: bool) -> None:
    """Javobni kutdirmaydi: sekin ulanish boshqalarni ushlab turmasin."""
    for ws, venues in list(_clients.items()):
        if ws in _suppliers and not waybills:
            continue
        if venues is None or venues & venue_ids:
            _spawn(_send(ws))


class LiveUpdates:
    """Har bir muvaffaqiyatli yozish so'rovidan keyin signal (baza commit bo'lgach)."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope["method"] not in _WRITE or scope["path"].startswith("/api/auth/"):
            await self.app(scope, receive, send)
            return

        venues = {int(v) for v in _VENUE_IN_PATH.findall(scope["path"])}
        header = dict(scope["headers"]).get(b"authorization", b"").decode("latin-1")
        if header.lower().startswith("bearer "):
            try:
                venue_id = auth.decode_token(header[7:]).get("venueId")
            except Exception:
                venue_id = None
            if venue_id is not None:
                venues.add(venue_id)
        status = 500

        async def watch(message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                if status < 400:
                    # Javobdan oldin: yozgan odam qayta yuklasa, eskisini ko'rmasin (ORM'dan tashqari yozuvlar uchun ham)
                    cache.bump({cache.venue_key(v) for v in venues})
            await send(message)

        await self.app(scope, receive, watch)
        if status < 400:
            await publish(venues, "/supplier" in scope["path"], scope["path"].startswith("/api/retail/suppliers"))
