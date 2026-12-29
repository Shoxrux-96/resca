"""Ro'yxatlarni bo'lib berish: `?limit=50&offset=100`. Jami soni `X-Total-Count` sarlavhasida.

`limit` berilmasa ro'yxat avvalgidek to'liq keladi: sayt uni o'zi sahifalaydi.
"""
# `from __future__ import annotations` qo'yilmaydi: FastAPI klass parametrlarining turini matndan topa olmaydi
from fastapi import Query, Response
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

MAX = 200
TOTAL = "X-Total-Count"


class Page:
    def __init__(
        self,
        response: Response,
        limit: int | None = Query(None, ge=1, le=MAX, description="Nechta qator kerak (ko'pi bilan 200). Berilmasa hammasi"),
        offset: int = Query(0, ge=0, le=10_000_000, description="Boshidan nechta qatorni tashlab o'tish"),
    ) -> None:
        self.response, self.limit, self.offset = response, limit, offset

    def cut(self, db: Session, q: Select, most: int | None = None) -> Select:
        """Tartib takrorlanmas bo'lsin (oxirida id): aks holda qator ikki sahifada chiqadi yoki tushib qoladi."""
        if self.limit is None:
            return q.limit(most) if most else q
        self.response.headers[TOTAL] = str(db.scalar(select(func.count()).select_from(q.order_by(None).subquery())))
        return q.limit(self.limit).offset(self.offset)

    def rows(self, db: Session, q: Select, most: int | None = None) -> list:
        return list(db.scalars(self.cut(db, q, most)).all())


def matches(text: str | None, *columns):
    """Qidiruv sharti; matn bo'sh bo'lsa None. % va _ belgilari oddiy harf hisoblanadi."""
    if not (text := (text or "").strip()):
        return None
    return or_(*(c.icontains(text, autoescape=True) for c in columns))
