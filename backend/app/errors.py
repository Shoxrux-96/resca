"""Hamma xato bitta ko'rinishda: {"detail": matn, "code": tur, "errors": [{"field", "message"}]}.

`detail` foydalanuvchiga ko'rsatiladi, `code` ilova qarori uchun. `errors` faqat maydon tekshiruvida keladi.
"""
from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from starlette.exceptions import HTTPException

from .i18n import tr

CODES = {
    400: "bad_request", 401: "unauthorized", 402: "subscription_expired", 403: "forbidden", 404: "not_found", 405: "method_not_allowed",
    409: "conflict", 422: "validation_error", 429: "too_many_requests", 503: "busy",
}
# Bunday manzil yoki usul yo'q bo'lsa, xabarni kutubxona inglizcha beradi
_STANDARD = {  # i18n
             "Not Found": "Bunday manzil yo'q", "Method Not Allowed": "Bu manzilda bunday amal yo'q",
             "There was an error parsing the body": "So'rov matnini o'qib bo'lmadi"}
CHECK = "Kiritilgan ma'lumotlarni tekshiring"  # i18n


class FieldError(BaseModel):
    field: str
    message: str


class ErrorOut(BaseModel):
    detail: str
    code: str
    errors: list[FieldError] | None = None


RESPONSES: dict[int | str, dict[str, Any]] = {
    400: {"model": ErrorOut, "description": "So'rov noto'g'ri"},
    401: {"model": ErrorOut, "description": "Token yo'q yoki muddati tugagan: qayta kirish kerak"},
    402: {"model": ErrorOut, "description": "Obuna muddati tugagan: faqat ko'rish mumkin"},
    403: {"model": ErrorOut, "description": "Rolga ruxsat yo'q"},
    404: {"model": ErrorOut, "description": "Topilmadi"},
    409: {"model": ErrorOut, "description": "Holat bilan to'qnashdi, masalan buyurtma allaqachon to'langan"},
    422: {"model": ErrorOut, "description": "Maydonlardagi xato"},
}


def body(status: int, detail: str, errors: list[dict[str, str]] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"detail": detail, "code": CODES.get(status, "server_error" if status >= 500 else "error")}
    if errors:
        out["errors"] = errors
    return out


def _message(e: dict[str, Any]) -> str:
    kind, ctx = e["type"], e.get("ctx") or {}
    if kind == "value_error":
        return str(ctx.get("error") or tr(CHECK))
    if kind == "missing":
        return tr("To'ldirilishi shart")
    if kind in ("greater_than", "greater_than_equal", "less_than", "less_than_equal"):
        limit = next(iter(ctx.values()), "")
        return {"greater_than": tr("{0} dan katta bo'lsin", limit), "greater_than_equal": tr("Kamida {0} bo'lsin", limit),
                "less_than": tr("{0} dan kichik bo'lsin", limit), "less_than_equal": tr("Ko'pi bilan {0} bo'lsin", limit)}[kind]
    if kind in ("string_too_short", "too_short"):
        return tr("Kamida {0} ta bo'lsin", ctx.get("min_length"))
    if kind in ("string_too_long", "too_long"):
        return tr("Ko'pi bilan {0} ta bo'lsin", ctx.get("max_length"))
    if kind.startswith(("int_", "float_", "decimal_", "finite_")):
        return tr("Raqam bo'lsin")
    if kind.startswith(("date_", "datetime_")):
        return tr("Sana noto'g'ri")
    return tr("Qiymat noto'g'ri")


def install(app: FastAPI) -> None:
    @app.exception_handler(HTTPException)
    async def _http(_: Request, e: HTTPException) -> Response:
        if e.status_code in (204, 304):
            return Response(status_code=e.status_code, headers=e.headers)
        detail = e.detail if isinstance(e.detail, str) else tr(CHECK)
        return JSONResponse(body(e.status_code, tr(_STANDARD[detail]) if detail in _STANDARD else detail), e.status_code, e.headers)

    @app.exception_handler(RequestValidationError)
    async def _fields(_: Request, e: RequestValidationError) -> Response:
        found = e.errors()
        errors = [{"field": ".".join(str(p) for p in x["loc"][1:]) or str(x["loc"][0]), "message": _message(x)} for x in found]
        # O'zimiz yozgan izoh (masalan parol uzunligi) to'g'ridan-to'g'ri ko'rsatiladi
        own = next((m["message"] for x, m in zip(found, errors) if x["type"] == "value_error"), None)
        return JSONResponse(body(422, own or tr(CHECK), errors), 422)

    # Asl xato jurnalga yozilaveradi, mijozga ichki tafsilot chiqmaydi
    @app.exception_handler(Exception)
    async def _crash(_: Request, __: Exception) -> Response:
        return JSONResponse(body(500, tr("Serverda xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring")), 500)
