"""Gemini API (Interactions) orqali JSON yozdirish. Kalit: GEMINI_API_KEY yoki backend/gemini.key."""
import json
import logging
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
KEY_FILE = Path(__file__).resolve().parent.parent / "gemini.key"
log = logging.getLogger("uvicorn.error")


class AiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def api_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "")
    if not key and KEY_FILE.is_file():
        key = KEY_FILE.read_text()
    return key.strip()


# Afzallik tartibida: birinchisi band bo'lsa, keyingisi yozadi (hammasi bepul tarifda bor)
MODELS = ("gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite")
ATTEMPT = 20  # bitta urinishga soniya


def generate(system: str, prompt: str, schema: dict, deadline: float) -> tuple[dict, str]:
    """(javob, model). deadline — time.monotonic() bo'yicha so'nggi vaqt."""
    key = api_key()
    if not key:
        raise AiError(503, "AI hali ulanmagan: Gemini kaliti o'rnatilmagan.")
    preferred = os.environ.get("GEMINI_MODEL")
    models = [preferred, *MODELS] if preferred else list(MODELS)
    error = AiError(502, "AI xizmati vaqtida javob bermadi. Qayta urinib ko'ring.")
    limited = set()
    while len(limited) < len(models):
        for model in models:
            left = deadline - time.monotonic()
            if left < 4:
                raise error
            if model in limited:
                continue
            try:
                return _ask(key, model, system, prompt, schema, min(left, ATTEMPT)), model
            except AiError as e:
                if e.status == 401:  # kalit rad etilgan: boshqa model ham yordam bermaydi
                    raise AiError(502, e.message)
                if e.status == 429:
                    limited.add(model)  # limiti tugagan modelni qayta so'rash befoyda
                error = e
        time.sleep(2)
    raise error


def _ask(key: str, model: str, system: str, prompt: str, schema: dict, timeout: float) -> dict:
    body = {
        "model": model, "system_instruction": system, "input": prompt, "store": False,
        "response_format": {"type": "text", "mime_type": "application/json", "schema": schema},
    }
    request = urllib.request.Request(
        os.environ.get("GEMINI_URL", URL), data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.load(response)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        log.error("Gemini %s %s: %s", model, e.code, detail[:500])
        if e.code == 429:
            raise AiError(429, "Bepul AI limiti tugadi. Birozdan keyin yoki ertaga urinib ko'ring.")
        if e.code in (401, 403) or "API key" in detail:
            raise AiError(401, "Gemini so'rovni rad etdi. API kalitini tekshiring.")
        raise AiError(502, "Gemini hozir band. Bir necha daqiqadan keyin qayta urinib ko'ring.")
    except (OSError, ValueError) as e:
        log.error("Gemini %s bilan aloqa: %s", model, e)
        raise AiError(502, "AI xizmatiga ulanib bo'lmadi.")

    outputs = [s for s in data.get("steps", []) if s.get("type") == "model_output"]
    text = "".join(c.get("text", "") for c in (outputs[-1].get("content", []) if outputs else []) if c.get("type") == "text")
    try:
        result = json.loads(text)
        if not isinstance(result, dict):
            raise ValueError("obyekt emas")
        return result
    except ValueError:
        log.error("Gemini %s JSON qaytarmadi: %s", model, json.dumps(data)[:500])
        raise AiError(502, "AI tushunarsiz javob qaytardi. Qayta urinib ko'ring.")
