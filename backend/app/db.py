from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session

from .settings import settings


# Qulf 10 soniyadan ortiq kutilmaydi: server qotib qolmasdan, faqat o'sha so'rov xato qaytaradi
_connect_args = {"options": "-c lock_timeout=10000"} if settings.DATABASE_URL.startswith("postgresql") else {}
# Bir vaqtdagi so'rovlar soni shundan kam ushlab turiladi: load_limit.py
POOL_SIZE = 8
POOL_EXTRA = max(4, min(24, settings.DB_CONNECTIONS // settings.WEB_CONCURRENCY - POOL_SIZE))
POOL_TOTAL = POOL_SIZE + POOL_EXTRA
engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True, pool_size=POOL_SIZE, max_overflow=POOL_EXTRA, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


@contextmanager
def session_scope() -> Iterator[Session]:
    db: Session = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def get_db() -> Iterator[Session]:
    with session_scope() as db:
        yield db

