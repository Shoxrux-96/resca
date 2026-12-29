"""Amal tugashi bilan tranzaksiyani yakunlaydigan route.

Endpointlar `async def`, lekin SQLAlchemy sessiyasi sinxron: barchasi bitta event loop'da
ishlaydi. Commit faqat `get_db` yopilganda bo'lsa, u event loop'ni kutadi. Shu orada kelgan
ikkinchi so'rov o'sha qatorni yangilamoqchi bo'lsa, loop'ni qulf kutib band qiladi va butun
server qotadi. Commit/rollback endpoint ichida, loop'ga qaytmasdan bajarilsa, qulf ochiq qolmaydi.

Endpoint `await` qilsa (masalan ws_broadcast), undan oldin o'zi `db.commit()` qilishi kerak.
"""
from __future__ import annotations

import asyncio
import functools
from typing import Any, Callable

from fastapi import APIRouter as _APIRouter
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import Response

from . import idempotency


def _finish_transaction(endpoint: Callable[..., Any]) -> Callable[..., Any]:
    def sessions(kwargs: dict[str, Any]) -> list[Session]:
        return [v for v in kwargs.values() if isinstance(v, Session)]

    if asyncio.iscoroutinefunction(endpoint):
        @functools.wraps(endpoint)
        async def wrapper(**kwargs: Any) -> Any:
            try:
                idempotency.claim(kwargs)
                result = await endpoint(**kwargs)
                for db in sessions(kwargs):
                    db.commit()
                return result
            except BaseException:
                for db in sessions(kwargs):
                    db.rollback()
                raise
    else:
        @functools.wraps(endpoint)
        def wrapper(**kwargs: Any) -> Any:
            try:
                idempotency.claim(kwargs)
                result = endpoint(**kwargs)
                for db in sessions(kwargs):
                    db.commit()
                return result
            except BaseException:
                for db in sessions(kwargs):
                    db.rollback()
                raise
    return wrapper


class CommitRoute(APIRoute):
    def get_route_handler(self) -> Callable[..., Any]:
        # self.endpoint asl holicha qoladi (include_router uni qayta ro'yxatdan o'tkazadi)
        self.dependant.call = _finish_transaction(self.endpoint)
        handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            call = await idempotency.begin(request)
            if call is None:
                return await handler(request)
            token = idempotency._current.set(call)
            try:
                response = await handler(request)
            except idempotency.Replay as saved:
                return idempotency.replay(saved)
            finally:
                idempotency._current.reset(token)
            await run_in_threadpool(idempotency.finish, call, response)
            return response

        return handle


class APIRouter(_APIRouter):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        kwargs.setdefault("route_class", CommitRoute)
        super().__init__(*args, **kwargs)
