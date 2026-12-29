"""Server matnlari tili. O'zbekcha matnning o'zi kalit: tr("Kamida {0} bo'lsin", n).

So'rov tili `X-Lang` sarlavhasidan olinadi (web va mobil ilova yuboradi). Tarjimalar `lib/i18n/translations.tsv` da,
`node lib/i18n/build.mjs` ulardan `i18n.json` ni tuzadi. Bazaga tarjima emas, doim o'zbekcha asl matn yoziladi.
"""
from __future__ import annotations

import json
import re
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path
from typing import Any

LANGS = ("uz-new", "uz", "ru", "en")
DEFAULT = "uz-new"  # til tanlanmagan bo'lsa
_current: ContextVar[str] = ContextVar("lang", default="uz")
_data: dict[str, Any] = json.loads(Path(__file__).with_name("i18n.json").read_text("utf-8"))
_VALUES = frozenset(_data["values"])

_KEEP = re.compile(r"(https?://\S+|<[^>]*>|\{[^}]*\}|\b(?:Chrome|Machine|[Bb]atch|[Pp]ush|[Cc]ash|Dashboard|[Cc]hat ID|BotFather|HTTPS?)\b)")
_PAIRS = {"o": "ö", "O": "Ö", "g": "ğ", "G": "Ğ", "s": "ş", "S": "Ş", "c": "ç", "C": "Ç"}


def _latin(s: str) -> str:
    s = re.sub(r"([sS])['‘’ʻʼ`]([hH])", "\\1\0\\2", s)
    s = re.sub(r"([oOgG])['‘’ʻʼ`]", lambda m: _PAIRS[m[1]], s)
    return re.sub(r"([sScC])[hH]", lambda m: _PAIRS[m[1]], s).replace("\0", "")


def to_new_latin(s: str) -> str:
    """Yangi alifbo: o' → ö, g' → ğ, sh → ş, ch → ç. Havola, teg va inglizcha nomlar o'z holicha qoladi."""
    return "".join(p if i % 2 else _latin(p) for i, p in enumerate(_KEEP.split(s)))


@lru_cache(maxsize=8192)
def _template(s: str, lang: str) -> str:
    if lang == "uz":
        return s
    return to_new_latin(s) if lang == "uz-new" else _data[lang].get(s, s)


def _plural(value: Any, forms: list[str]) -> str:
    text = re.sub(r"[\s\u00a0\u202f−-]", "", str(value))
    n = int((re.match(r"\d+", text) or ["0"])[0])
    if re.search(r"[.,]\d", text):
        return forms[1]
    if len(forms) == 2:
        return forms[n != 1]
    if n % 10 == 1 and n % 100 != 11:
        return forms[0]
    return forms[1] if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14 else forms[2]


def _render(template: str, args: tuple, lang: str) -> str:
    def put(m: re.Match) -> str:
        value = args[int(m[1])] if int(m[1]) < len(args) else ""
        if m[2] is not None:
            return _plural(value, m[2].split("|"))
        return "" if value is None else value.to(lang) if isinstance(value, Text) else str(value)

    return re.sub(r"\{(\d+)(?:\|([^}]*))?\}", put, _template(template, lang))


class Text(str):
    """Joriy tildagi matn. `.to("ru")` uni boshqa tilda beradi: xabar har kimga o'z tilida boradi."""

    template: str
    args: tuple

    def __new__(cls, template: str, args: tuple = ()) -> "Text":
        self = super().__new__(cls, _render(template, args, _current.get()))
        self.template, self.args = template, args
        return self

    def to(self, lang: str | None) -> str:
        return _render(self.template, self.args, language(lang))


def tr(template: str, *args: Any) -> Text:
    return Text(template, args)


def trv(value: str | None) -> str | None:
    """Tayyor qiymat (birlik, toifa). Odam o'zi yozgan nom o'zgarmaydi."""
    return tr(value) if value in _VALUES else value


def to(value: Any, lang: str | None) -> str:
    return value.to(lang) if isinstance(value, Text) else str(value)


def language(code: str | None) -> str:
    return code if code in LANGS else DEFAULT


def current() -> str:
    return _current.get()


# --- Bazada o'zbekcha turgan tizim izohlari ("Buyurtma #12 uchun sarflandi ...") ko'rsatilayotganda tarjima qilinadi ---

@lru_cache(maxsize=1)
def _notes() -> list[tuple[re.Pattern, str]]:
    out = []
    for template in _data["notes"]:
        parts = re.split(r"\{\d+\}", template)
        out.append((re.compile("(.*?)".join(map(re.escape, parts)), re.S), template))
    return out


def trn(note: str | None) -> str | None:
    if not note or current() == "uz":
        return note
    for pattern, template in _notes():
        if found := pattern.fullmatch(note):
            return tr(template, *(trn(trv(v)) for v in found.groups()))
    return note


class Language:
    """So'rov tilini aniqlaydi: hamma ichki qatlamdan oldin turadi."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        token = _current.set(language(dict(scope["headers"]).get(b"x-lang", b"").decode("latin-1")))
        try:
            await self.app(scope, receive, send)
        finally:
            _current.reset(token)
