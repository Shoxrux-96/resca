"""Tashqi xizmatlarga (Telegram, push) xabarlarni orqa fonda yuborish.

Endpointlar `async def`: javob kutiladigan so'rov ichida yuborilsa, sekin Telegram butun
serverni to'xtatib qo'yadi. Shuning uchun xabar navbatga qo'yiladi va endpoint davom etadi.
"""
from __future__ import annotations

import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Hashable

logger = logging.getLogger(__name__)

LANES = 8  # bir vaqtda yuboruvchi oqimlar
MAX_PENDING = 2000  # xizmat ishlamay qolsa, navbat xotirani to'ldirib yubormasin

# Har bir yo'lakda bitta oqim: bitta chatga xabarlar yozilgan tartibida boradi
_lanes = [ThreadPoolExecutor(max_workers=1, thread_name_prefix=f"outbox-{i}") for i in range(LANES)]
_free = threading.BoundedSemaphore(MAX_PENDING)


def submit(key: Hashable, job: Callable[..., Any], *args: Any) -> None:
    if not _free.acquire(blocking=False):
        logger.warning("Xabar navbati to'lgan, xabar tashlab yuborildi")
        return

    def run() -> None:
        try:
            job(*args)
        except Exception as e:  # xato matnida token bo'lishi mumkin: faqat turi yoziladi
            logger.warning("Orqa fonda yuborib bo'lmadi: %s", type(e).__name__)
        finally:
            _free.release()

    _lanes[hash(key) % LANES].submit(run)
