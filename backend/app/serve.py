"""Serverni ishga tushirish: baza bir marta tayyorlanadi, keyin bir nechta jarayon ochiladi.

    python -m app.serve
"""
from __future__ import annotations

import os

import uvicorn


def main() -> None:
    from .db import engine
    from .main import prepare_database
    from .settings import settings

    workers = settings.WEB_CONCURRENCY
    if workers > 1 and not settings.REDIS_URL:
        raise SystemExit("WEB_CONCURRENCY 1 dan katta bo'lsa, REDIS_URL kerak: aks holda jonli yangilanish chala ishlaydi")
    if workers > 1 and not os.environ.get("JWT_SECRET"):
        # Kalit berilmagan bo'lsa ham, hamma jarayon bitta kalit bilan ishlasin
        os.environ["JWT_SECRET"] = settings.JWT_SECRET
    prepare_database()
    engine.dispose()
    os.environ["RESCA_PREPARED"] = "1"
    # So'rovlar jurnalini nginx yuritadi
    uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8000")), workers=workers, access_log=False,
                timeout_graceful_shutdown=8)


if __name__ == "__main__":
    main()
