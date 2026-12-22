"""Shared utilities for the mobile REST API (v1)."""
from __future__ import annotations

from typing import Any, Generic, TypeVar, Sequence

from fastapi import Query
from pydantic import BaseModel

T = TypeVar("T")


class ApiResponse(BaseModel, Generic[T]):
    success: bool = True
    data: T
    message: str | None = None


class PaginatedResponse(BaseModel, Generic[T]):
    success: bool = True
    data: list[T]
    total: int
    page: int
    pageSize: int
    totalPages: int


class ErrorResponse(BaseModel):
    success: bool = False
    error: str
    code: str | None = None
    details: Any = None


class PaginationParams:
    def __init__(
        self,
        page: int = Query(1, ge=1, description="Sahifa raqami"),
        pageSize: int = Query(20, ge=1, le=100, description="Sahifadagi elementlar soni"),
    ):
        self.page = page
        self.page_size = pageSize
        self.offset = (page - 1) * pageSize


def paginated_response(
    items: Sequence[Any],
    total: int,
    page: int,
    page_size: int,
) -> dict:
    return {
        "success": True,
        "data": items,
        "total": total,
        "page": page,
        "pageSize": page_size,
        "totalPages": (total + page_size - 1) // page_size if page_size > 0 else 0,
    }


def success_response(data: Any = None, message: str | None = None) -> dict:
    return {"success": True, "data": data, "message": message}


def error_response(error: str, code: str | None = None, details: Any = None) -> dict:
    return {"success": False, "error": error, "code": code, "details": details}
