"""Redis kesh: tayyor javoblar va kirgan foydalanuvchi.

Eskirgan ma'lumot chiqmasligi uchun kalitlar o'chirilmaydi, ularning versiyasi almashadi.
Har bir korxonaning versiyasi bor; baza commit bo'lishi bilan u yangilanadi va eski javoblar
boshqa topilmaydi. Versiya bazadan o'qishdan OLDIN olinadi: o'qish paytida ma'lumot o'zgarsa,
javob eski versiya ostida saqlanadi va hech kimga berilmaydi.

Redis bo'lmasa yoki o'chib qolsa, hamma so'rov bazadan bajariladi. Redis uzilgan paytda
versiya yangilanmay qolishi mumkin, shuning uchun javoblar qisqa muddat (TTL) saqlanadi.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import secrets
import time
from typing import Any

from sqlalchemy import event

from . import i18n, models
from .db import SessionLocal
from .settings import settings

try:
    import redis
    import redis.asyncio as aioredis
except ImportError:  # eski konteyner: kutubxona o'rnatilmagan bo'lsa ham server keshsiz ishlaydi
    redis = aioredis = None

logger = logging.getLogger("uvicorn.error")

TTL = 30  # soniya
MAX_BODY = 2_000_000
PEOPLE = "v:people"  # foydalanuvchi, korxona yoki sozlama o'zgarganda almashadi
RETRY_AFTER = 3  # Redis uzilsa, shuncha soniya unga murojaat qilinmaydi

_options: dict[str, Any] = {"socket_timeout": 1, "socket_connect_timeout": 1}
_sync = redis.Redis.from_url(settings.REDIS_URL, **_options) if redis and settings.REDIS_URL else None
_async = aioredis.Redis.from_url(settings.REDIS_URL, **_options) if redis and settings.REDIS_URL else None
_down_until = 0.0
_missed: set[str] = set()  # Redis uzilganda yangilanmay qolgan versiyalar


def _up() -> bool:
    return _sync is not None and time.monotonic() >= _down_until


def _failed(e: Exception) -> None:
    global _down_until
    _down_until = time.monotonic() + RETRY_AFTER
    logger.warning("Redis javob bermadi, so'rovlar bazadan bajariladi: %s", type(e).__name__)


def venue_key(venue_id: int) -> str:
    return f"v:{venue_id}"


def bump(keys: set[str]) -> None:
    """Versiyalarni almashtiradi. Tasodifiy qiymat: Redis tozalansa ham eskisi takrorlanmaydi."""
    keys = keys | _missed
    if _sync is None or not keys:
        return
    if not _up():
        _missed.update(keys)
        return
    try:
        _sync.mset({k: secrets.token_hex(8) for k in keys})
        _missed.difference_update(keys)
    except redis.RedisError as e:
        _missed.update(keys)
        _failed(e)


async def retry_missed() -> None:
    """Redis uzilganda qolib ketgan versiyalar u qaytishi bilan almashadi, keyingi yozuvni kutmaydi."""
    while _sync is not None:
        await asyncio.sleep(1)
        if _missed and _up():
            await asyncio.to_thread(bump, set())


# --- Har qanday joydagi yozuv (so'rov, orqa fon) commit bo'lganda versiya almashadi ---

@event.listens_for(SessionLocal, "after_flush")
def _collect(session, _context) -> None:
    keys = session.info.setdefault("bump", set())
    for obj in (*session.new, *session.dirty, *session.deleted):
        if isinstance(obj, (models.User, models.Venue, models.VenueSettings)):
            keys.add(PEOPLE)
        venue_id = obj.id if isinstance(obj, models.Venue) else getattr(obj, "venue_id", None)
        if venue_id is not None:
            keys.add(venue_key(venue_id))


@event.listens_for(SessionLocal, "after_commit")
def _publish(session) -> None:
    bump(session.info.pop("bump", set()))


@event.listens_for(SessionLocal, "after_rollback")
def _forget(session) -> None:
    session.info.pop("bump", None)


# --- Kirgan foydalanuvchi: har so'rovda bazadan o'qilmasin ---

def _new_version(key: str) -> str:
    _sync.set(key, secrets.token_hex(8), nx=True)
    return _sync.get(key).decode()


def get_user(uid: int) -> tuple[str | None, bytes | None]:
    """(saqlash uchun kalit, saqlangan foydalanuvchi)."""
    if not _up() or _missed:
        return None, None
    try:
        version = _sync.get(PEOPLE)
        key = f"u:{uid}:{version.decode() if version else _new_version(PEOPLE)}"
        return key, _sync.get(key)
    except redis.RedisError as e:
        _failed(e)
        return None, None


def put_user(key: str | None, body: str) -> None:
    if key and _up():
        try:
            _sync.set(key, body, ex=300)
        except redis.RedisError as e:
            _failed(e)


# --- Tayyor javoblar ---

_PUBLIC = re.compile(r"^/api/public/(?:shops/(\d+)|venues/(\d+)|venues/(\d+)/menu|menu/by-id/(\d+))$")
# Javobi faqat korxonaga va rolga bog'liq ro'yxatlar; korxona yo'lda bo'lsa, o'ziniki ekani tekshiriladi
_STAFF = re.compile(
    r"^/api/(?:venues/(\d+)/(?:products|settings|customers|debts|debt-payments|retail/sales)"
    r"|retail/(?:customer-orders|supplier-orders)(?:/incoming-count)?|retail/suppliers|retail/inventory/alerts)$"
)
_SHARED_ROLES = {"shop_admin", "shop_kassir", "shop_worker", "warehouse_manager"}


class ResponseCache:
    def __init__(self, app) -> None:
        self.app = app
        self.running: dict[str, asyncio.Future] = {}

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or scope["method"] != "GET" or not _up() or _missed:
            await self.app(scope, receive, send)
            return
        try:
            key = await self._key(scope)
            body = await _async.get(key) if key else None
        except redis.RedisError as e:
            _failed(e)
            key = body = None
        if key is None:
            await self.app(scope, receive, send)
            return
        # Bir xil so'rov birdan ko'p kelsa, bazaga bittasi boradi, qolganlari uning javobini oladi
        if body is None and (same := self.running.get(key)):
            body = await asyncio.shield(same)
        if body is not None:
            total, _, body = body.partition(b"\n")  # birinchi qatorda ro'yxatning jami soni
            headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()), (b"x-cache", b"hit")]
            if total:
                headers.append((b"x-total-count", total))
            await send({"type": "http.response.start", "status": 200, "headers": headers})
            await send({"type": "http.response.body", "body": body})
            return
        await self._fill(key, scope, receive, send)

    async def _fill(self, key: str, scope, receive, send) -> None:
        # Shu orada boshqasi boshlagan bo'lsa, uning o'rniga yozilmaydi
        mine = key not in self.running
        done: asyncio.Future = asyncio.get_running_loop().create_future()
        if mine:
            self.running[key] = done
        ok, parts, size, body, total = False, [], 0, None, b""

        async def watch(message) -> None:
            nonlocal ok, size, body, total
            if message["type"] == "http.response.start":
                headers = dict(message["headers"])
                total = headers.get(b"x-total-count", b"")
                ok = message["status"] == 200 and headers.get(b"content-type", b"").startswith(b"application/json")
            elif message["type"] == "http.response.body" and ok:
                parts.append(message.get("body", b""))
                size += len(parts[-1])
                ok = size <= MAX_BODY
                if ok and not message.get("more_body"):
                    body = total + b"\n" + b"".join(parts)
                    if not done.done():
                        done.set_result(body)
            await send(message)

        try:
            await self.app(scope, receive, watch)
        finally:
            if not done.done():
                done.set_result(None)
            if mine:
                self.running.pop(key, None)
        if body is not None and mine and _up():
            try:
                await _async.set(key, body, ex=TTL)
            except redis.RedisError as e:
                _failed(e)

    async def _key(self, scope) -> str | None:
        from . import auth

        path, query = scope["path"], scope["query_string"].decode("latin-1")
        if found := _PUBLIC.match(path):
            venue_id, uid = int(next(filter(None, found.groups()))), None
        elif found := _STAFF.match(path):
            header = dict(scope["headers"]).get(b"authorization", b"").decode("latin-1")
            try:
                token = auth.decode_token(header[7:])
                uid, venue_id, token_version = int(token["uid"]), int(token["venueId"]), auth.token_version(token)
            except Exception:
                return None  # javobni odatdagi tekshiruv beradi
            if found.group(1) and int(found.group(1)) != venue_id:
                return None
        else:
            return None

        people, version = await _async.mget(PEOPLE, venue_key(venue_id))
        if not people or not version:
            # Birinchi so'rov versiyani yaratadi, keyingisi keshdan foydalanadi
            await _async.set(PEOPLE, secrets.token_hex(8), nx=True)
            await _async.set(venue_key(venue_id), secrets.token_hex(8), nx=True)
            return None
        who = "public"
        if uid is not None:
            # Foydalanuvchi bazada tekshirilgan bo'lsagina: o'chirilgan hodim tokeni bilan kira olmaydi
            raw = await _async.get(f"u:{uid}:{people.decode()}")
            user = json.loads(raw) if raw else None
            if not user or user["venueId"] != venue_id or user.get("tokenVersion", 0) != token_version:
                return None
            who = user["role"] if user["role"] in _SHARED_ROLES else f"{user['role']}:{uid}"
        return f"r2:{venue_id}:{version.decode()}:{people.decode()}:{who}:{i18n.current()}:{path}?{query}"
