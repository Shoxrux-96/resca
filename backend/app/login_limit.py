"""Parolni taxmin qilib topishga to'siq: urinishlar soni 15 daqiqaga cheklangan.

Hisob Redis'da: hamma jarayon uchun bitta. Redis bo'lmasa, har jarayon o'zi hisoblaydi.
Bitta telefonga chegara manzil (IP) bilan birga qo'yilgan: begona odam noto'g'ri parol yozib,
hodimni o'z telefonidan kira olmaydigan qilib qo'ymasin.
"""
from __future__ import annotations

import time

from fastapi import HTTPException, Request

from .i18n import tr
from . import cache

WINDOW = 15 * 60
_local: dict[str, tuple[int, float]] = {}  # kalit: (soni, tugash vaqti)


def client_ip(request: Request) -> str:
    return request.headers.get("x-real-ip") or (request.client.host if request.client else "?")


def _add(key: str, step: int) -> tuple[int, int]:
    """(urinishlar soni, necha soniyadan keyin ochiladi)."""
    if cache._up():
        try:
            with cache._sync.pipeline() as p:
                p.set(key, 0, ex=WINDOW, nx=True)
                p.incrby(key, step)
                p.ttl(key)
                _, count, ttl = p.execute()
            return count, max(ttl, 1)
        except cache.redis.RedisError as e:
            cache._failed(e)
    now = time.monotonic()
    if len(_local) > 10_000:
        for k in [k for k, (_, until) in list(_local.items()) if until < now]:
            _local.pop(k, None)
    count, until = _local.get(key, (0, 0.0))
    if until < now:
        count, until = 0, now + WINDOW
    _local[key] = (count + step, until)
    return count + step, int(until - now) + 1


class Attempts:
    """Urinish parol tekshirilishidan OLDIN yoziladi: birdan yuborilgan yuzta so'rov ham sanaladi."""

    def __init__(self, limits: dict[str, int]) -> None:
        self.keys = [f"login:{k}" for k in limits]
        waits = []
        for key, most in zip(self.keys, limits.values()):
            count, ttl = _add(key, 1)
            if count > most:
                waits.append(ttl)
        if waits:
            wait = max(waits)
            raise HTTPException(429, tr("Urinishlar ko'payib ketdi. {0} daqiqadan keyin qayta urinib ko'ring", wait // 60 + 1),
                                headers={"Retry-After": str(wait)})

    def succeeded(self) -> None:
        for key in self.keys:
            _add(key, -1)


def login_attempts(request: Request, phone: str) -> Attempts:
    ip = client_ip(request)
    return Attempts({f"{phone}:{ip}": 10, phone: 50, ip: 100})
