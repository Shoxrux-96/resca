"""Bir vaqtda bajariladigan so'rovlar soni baza ulanishlaridan oshmasin, ortig'i navbat kutadi.

Endpointlar `async def`, sessiya esa sinxron: ulanishlar tugab qolsa, bo'sh ulanishni kutgan
endpoint event loop'ni to'xtatadi. Ulanishni ushlab turganlar ham tugay olmaydi va server qotadi.
"""
from __future__ import annotations

import asyncio

from starlette.responses import JSONResponse

from .i18n import tr
from . import errors
from .db import POOL_TOTAL

# Qolgan ulanishlar jonli signal va orqa fondagi yozuvlar uchun
SPARE = POOL_TOTAL // 4
AI_SLOTS = POOL_TOTAL // 8
MAX_WAITING = 2000  # navbat bundan uzaysa, darhol rad etiladi: xotira to'lib server o'chmasin


class LimitConcurrency:
    def __init__(self, app) -> None:
        self.app = app
        self.main = asyncio.Semaphore(POOL_TOTAL - SPARE - AI_SLOTS)
        # AI javobi o'nlab soniya kutiladi: kassa so'rovlarining o'rnini egallamasin
        self.ai = asyncio.Semaphore(AI_SLOTS)
        self.waiting = 0

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":  # websocket doim ochiq turadi
            await self.app(scope, receive, send)
            return
        slow = scope["method"] == "POST" and "/ai/" in scope["path"]
        if self.waiting >= MAX_WAITING:
            await JSONResponse(errors.body(503, tr("Server hozir band. Birozdan keyin qayta urinib ko'ring")), 503, {"Retry-After": "5"})(scope, receive, send)
            return
        slot = self.ai if slow else self.main
        self.waiting += 1
        try:
            await slot.acquire()
        finally:
            self.waiting -= 1
        try:
            await self.app(scope, receive, send)
        finally:
            slot.release()
