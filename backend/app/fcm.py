"""Mobil ilovaga xabar: Firebase Cloud Messaging (HTTP v1).

Kalit fayl (Firebase → Settings → Service accounts → Generate new private key) `backend/firebase-key.json` da turadi.
Fayl bo'lmasa, mobil xabarlar jim o'chiq. Google kutubxonasi o'rniga bitta token so'rovi yetarli.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from pathlib import Path

from .settings import settings

logger = logging.getLogger("uvicorn.error")
PREFIX = "fcm:"  # push_subscriptions.endpoint: brauzer obunasidan shu bilan farqlanadi
CHANNEL = "orders"  # ilovadagi bildirishnoma kanali (src/push.ts)
_lock = threading.Lock()
_access: tuple[str, float] = ("", 0.0)


def _key() -> dict | None:
    path = Path(settings.FCM_KEY_FILE or Path(__file__).resolve().parent.parent / "firebase-key.json")
    try:
        return json.loads(path.read_text())
    except FileNotFoundError:
        return None
    except (OSError, ValueError):
        logger.warning("Firebase kaliti o'qilmadi: %s", path.name)
        return None


def enabled() -> bool:
    return _key() is not None


def _token(key: dict) -> str:
    """Google bir soatlik ruxsat beradi: tugashiga 5 daqiqa qolguncha qayta ishlatiladi."""
    global _access
    import requests
    from jose import jwt

    with _lock:
        if _access[1] > time.time():
            return _access[0]
        now = int(time.time())
        claims = {"iss": key["client_email"], "scope": "https://www.googleapis.com/auth/firebase.messaging",
                  "aud": key["token_uri"], "iat": now, "exp": now + 3600}
        r = requests.post(key["token_uri"], timeout=10, data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": jwt.encode(claims, key["private_key"], algorithm="RS256")})
        r.raise_for_status()
        body = r.json()
        _access = (body["access_token"], now + int(body.get("expires_in", 3600)) - 300)
        return _access[0]


def send(device: str, title: str, body: str, url: str) -> bool:
    """False qaytsa, qurilmada ilova o'chirilgan: obunani ham o'chirish kerak."""
    global _access
    import requests

    key = _key()
    if not key:
        return True
    r = requests.post(
        f"{settings.FCM_API_URL}/v1/projects/{key['project_id']}/messages:send", timeout=10,
        headers={"Authorization": f"Bearer {_token(key)}"},
        json={"message": {"token": device, "notification": {"title": title, "body": body}, "data": {"url": url},
                          "android": {"priority": "HIGH", "notification": {"channel_id": CHANNEL, "sound": "default"}}}},
    )
    if r.ok:
        return True
    if r.status_code == 401:
        _access = ("", 0.0)
    gone = r.status_code == 404 or "UNREGISTERED" in r.text
    if not gone:
        logger.warning("Mobil xabar yuborilmadi: %s", r.status_code)
    return not gone
