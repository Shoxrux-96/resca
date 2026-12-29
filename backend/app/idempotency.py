"""Takroriy so'rovdan himoya: bir xil `Idempotency-Key` bilan kelgan amal bir marta bajariladi.

Internet uzilsa, ilova savdo yozilgan-yozilmaganini bilmaydi va so'rovni qayta yuboradi. Kalit
amalning o'zi bilan BITTA tranzaksiyada saqlanadi: savdo yozilgan bo'lsa kalit ham bor, savdo
bekor bo'lsa kalit ham yo'q. Shuning uchun qayta yuborish hech qachon ikkinchi savdo ochmaydi.
Xato bilan tugagan amal kaliti saqlanmaydi: uni shu kalit bilan yana urinish mumkin.
"""
from __future__ import annotations

import hashlib
import logging
import random
import re
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session
from starlette.responses import Response

from .i18n import tr
from . import models, schemas
from .db import session_scope

KEEP = timedelta(days=2)
MAX_BODY = 1_000_000
_KEY = re.compile(r"[A-Za-z0-9_-]{16,100}")
_BUSY = {"Idempotency-Status": "pending", "Retry-After": "2"}


class Replay(Exception):
    def __init__(self, status: int, body: str) -> None:
        self.status, self.body = status, body


@dataclass
class Call:
    key: str
    fingerprint: str
    row_id: int | None = None


_current: ContextVar[Call | None] = ContextVar("idempotent_call", default=None)


async def begin(request: Request) -> Call | None:
    key = request.headers.get("idempotency-key")
    # Kirish javobida token bor: u bazaga yozilmaydi
    if not key or request.method in ("GET", "HEAD") or request.url.path.startswith("/api/auth/"):
        return None
    if not _KEY.fullmatch(key):
        raise HTTPException(400, tr("Idempotency-Key 16-100 ta harf, raqam, - yoki _ dan iborat bo'lsin"))
    mark = hashlib.sha256(f"{request.method} {request.url.path}?{request.url.query}\n".encode() + await request.body())
    return Call(key, mark.hexdigest())


def claim(kwargs: dict[str, Any]) -> None:
    """Endpoint ishlashidan oldin, uning o'z tranzaksiyasida."""
    call = _current.get()
    db = next((v for v in kwargs.values() if isinstance(v, Session)), None)
    if not call or db is None:
        return
    user = next((v for v in kwargs.values() if isinstance(v, schemas.User)), None)
    uid = user.id if user else 0
    if db.get_bind().dialect.name == "postgresql":
        # Kutilmaydi: `async` endpoint kutsa, butun jarayon to'xtaydi
        lock = int.from_bytes(hashlib.sha256(f"{uid}:{call.key}".encode()).digest()[:8], "big", signed=True)
        if not db.scalar(select(func.pg_try_advisory_xact_lock(lock))):
            raise HTTPException(409, tr("Bu amal hozir bajarilmoqda, biroz kuting"), headers=_BUSY)
    row = models.IdempotencyKey
    old = db.scalar(select(row).where(row.user_id == uid, row.key == call.key))
    if old:
        if old.fingerprint != call.fingerprint:
            raise HTTPException(422, tr("Bu Idempotency-Key boshqa so'rovda ishlatilgan"))
        if old.body is None:  # amal yozilgan, javobi esa hali (yoki server o'chib qolgani uchun umuman) saqlanmagan
            raise HTTPException(409, tr("Bu amal allaqachon bajarilgan. Sahifani yangilab, natijani tekshiring"), headers=_BUSY)
        raise Replay(old.status, old.body)
    new = row(user_id=uid, key=call.key, fingerprint=call.fingerprint)
    db.add(new)
    db.flush()
    call.row_id = new.id


def finish(call: Call, response: Response) -> None:
    if call.row_id is None:
        return
    row = models.IdempotencyKey
    body = bytes(getattr(response, "body", b""))
    try:
        with session_scope() as db:
            if len(body) <= MAX_BODY:
                db.execute(update(row).where(row.id == call.row_id).values(status=response.status_code, body=body.decode()))
            if random.random() < 0.005:
                db.execute(delete(row).where(row.created_at < datetime.now(timezone.utc) - KEEP))
    except Exception:  # amal bajarilgan: javobni saqlab bo'lmagani uni xato qilib ko'rsatmasin
        logging.getLogger("uvicorn.error").exception("Takroriy so'rov javobi saqlanmadi")


def replay(saved: Replay) -> Response:
    headers = {"Idempotency-Status": "replayed"}
    if not saved.body:
        return Response(status_code=saved.status, headers=headers)
    return Response(saved.body, saved.status, headers, "application/json")
