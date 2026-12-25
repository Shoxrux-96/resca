"""Router: Health"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db

router = APIRouter(tags=["Health"])


@router.get("/api/healthz", response_model=schemas.HealthStatus, tags=["health"],
    summary="Tizim holati tekshirish",
    description="Server ishlayotganini tekshirish uchun. Mobil ilova buni server mavjudligini aniqlash va offline rejimga o'tish uchun ishlatishi mumkin.",
)
async def health_check() -> schemas.HealthStatus:
    return schemas.HealthStatus(status="ok")

