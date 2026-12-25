"""Do'kon hodimlarining ruxsatlari: har rol faqat o'z ishiga kerakli manzillarga kira oladi.

Ro'yxatda yo'q manzil YOPIQ, shuning uchun yangi endpoint hodimlarga o'zidan-o'zi ochilib qolmaydi.
Bu yerda yo'q rollar (owner, shop_admin, HoReCa rollari) endpointning o'zidagi tekshiruv bilan ishlaydi.
Saytdagi sahifalar ro'yxati: App.tsx va layout.tsx.
"""
from __future__ import annotations

import re

from fastapi import HTTPException

_V = r"/api/venues/\d+"

_COMMON = [
    ("GET", r"/api/auth/me"),
    ("POST", r"/api/auth/logout"),
    ("GET|POST", r"/api/push/[a-z-]+"),
    ("GET", _V),  # do'kon nomi va manzili: chek uchun
    ("GET", rf"{_V}/(?:settings|products)"),
    ("GET", r"/api/retail/products/barcode/[^/]+"),
    # Mahsulot qo'shish: yangisini kiritish va borining kirimi. Tahrirlash va o'chirish faqat adminda
    ("POST", rf"{_V}/products"),
    ("POST", r"/api/retail/products/\d+/receive"),
]
# Yuk xati yozish va ko'rish; qabul qilish faqat omborda
_WAYBILLS = [
    ("GET", r"/api/retail/suppliers"),
    ("GET", r"/api/retail/waybills/defaults"),
    ("POST", r"/api/retail/waybills"),
    ("GET", r"/api/retail/supplier-orders(?:/incoming-count)?"),
    ("DELETE", r"/api/retail/supplier-orders/\d+"),
]
_CASHIER = [
    ("GET|POST", rf"{_V}/retail/sales"),
    ("GET", rf"{_V}/retail/sales/\d+"),
    ("GET|POST", rf"{_V}/customers"),
    ("GET|PUT", rf"{_V}/customers/\d+"),
    ("GET", rf"{_V}/(?:debts|debt-payments)"),
    ("PATCH", rf"{_V}/debts/\d+/pay"),
    ("POST", rf"{_V}/customers/\d+/pay-debt"),
    ("GET|POST", r"/api/retail/customer-orders"),
    ("GET", r"/api/retail/customer-orders/incoming-count"),
    ("PATCH", r"/api/retail/customer-orders/\d+/status"),
]
_WAREHOUSE = [
    ("GET", r"/api/retail/inventory/alerts"),
    ("GET", r"/api/retail/products/\d+/batches"),
    ("POST", r"/api/retail/supplier-orders"),
    ("PATCH", r"/api/retail/supplier-orders/\d+/status"),
    ("POST", r"/api/retail/supplier-orders/\d+/accept"),
]
_COURIER = [
    ("GET", r"/api/retail/customer-orders(?:/incoming-count)?"),
    ("PATCH", r"/api/retail/customer-orders/\d+/status"),
    ("GET", r"/api/retail/my-work"),
]
_WORKER = [
    ("GET", r"/api/retail/customer-orders"),  # faqat ko'radi
    ("GET", r"/api/retail/my-work"),
]


def _compile(*groups: list[tuple[str, str]]) -> list[tuple[set[str], re.Pattern[str]]]:
    return [(set(methods.split("|")), re.compile(path)) for group in groups for methods, path in group]


STAFF = {
    "shop_kassir": _compile(_COMMON, _WAYBILLS, _CASHIER),
    "warehouse_manager": _compile(_COMMON, _WAYBILLS, _WAREHOUSE),
    "warehouse_delivery": _compile(_COMMON, _COURIER),
    "shop_worker": _compile(_COMMON, _WORKER),
}


def check(role: str, method: str, path: str) -> None:
    allowed = STAFF.get(role)
    if allowed is not None and not any(method in methods and rule.fullmatch(path) for methods, rule in allowed):
        raise HTTPException(status_code=403, detail="Bu amal uchun sizda ruxsat yo'q")
