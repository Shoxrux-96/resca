"""Do'kon va kafe hodimlarining ruxsatlari: har rol faqat o'z ishiga kerakli manzillarga kira oladi.

Ro'yxatda yo'q manzil YOPIQ, shuning uchun yangi endpoint hodimlarga o'zidan-o'zi ochilib qolmaydi.
Bu yerda yo'q rollar (owner, admin, shop_admin, supplier) endpointning o'zidagi tekshiruv bilan ishlaydi.
Saytdagi sahifalar ro'yxati: App.tsx va layout.tsx.
"""
from __future__ import annotations

import re

from fastapi import HTTPException

from .i18n import tr

_V = r"/api/venues/\d+"

_COMMON = [
    ("GET", r"/api/auth/me"),
    ("POST", r"/api/auth/(?:logout|refresh|change-password)"),
    ("PUT", r"/api/auth/language"),
    ("GET|POST", r"/api/push/[a-z-]+"),
    ("GET", _V),  # do'kon nomi va manzili: chek uchun
    ("GET", rf"{_V}/(?:settings|products|subscription/status)"),
]
_SHOP = [
    ("GET", r"/api/retail/products/barcode/[^/]+"),
    # Mahsulot qo'shish: yangisini kiritish va borining kirimi. Tahrirlash va o'chirish faqat adminda
    ("POST", rf"{_V}/products"),
    ("POST", r"/api/retail/products/\d+/receive"),
    ("PUT", rf"{_V}/products/\d+/image"),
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
    ("POST", rf"{_V}/retail/sales/\d+/returns"),
    ("GET", rf"{_V}/promo-codes/check"),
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

# --- Kafe va restoran ---
_TABLES = [
    ("GET", rf"{_V}/(?:rooms|tables|occupied-tables|room-bookings)"),
    ("PATCH", rf"{_V}/room-bookings/\d+"),
    ("GET|POST", rf"{_V}/open-orders"),
    ("PATCH|DELETE", rf"{_V}/open-orders/\d+"),
    ("POST", rf"{_V}/open-orders/\d+/(?:items|send-batch|move)"),
]
_MY_WORK = [("GET", rf"{_V}/my-work")]
_WAITER = [
    ("PATCH", rf"{_V}/open-orders/\d+/waiter-close"),
    ("PATCH", rf"{_V}/open-orders/\d+/batch/\d+/serve"),
]
_ONLINE = [
    ("GET", rf"{_V}/online-orders"),
    ("PATCH", rf"{_V}/online-orders/\d+/status"),
]
_CHEF = [
    ("GET", rf"{_V}/open-orders"),
    ("PATCH", rf"{_V}/open-orders/\d+/batch/\d+/status"),
    ("PATCH", rf"{_V}/orders/\d+/kitchen-status"),
]
# Kassir menyusidagi sahifalar. Hodimlar, sozlamalar va sotuvlar hisoboti faqat adminda
_CAFE_CASHIER = [
    ("POST", rf"{_V}/open-orders/\d+/pay"),
    ("DELETE", rf"{_V}/open-orders/\d+/items/\d+"),  # sozlamada ruxsat berilgan bo'lsa
    ("GET|POST", rf"{_V}/orders"),
    ("GET", rf"{_V}/orders/\d+"),
    ("GET", rf"{_V}/(?:summary|dashboard|analytics/products)"),
    ("GET|POST", rf"{_V}/customers"),
    ("GET|PUT", rf"{_V}/customers/\d+"),
    ("GET", rf"{_V}/(?:debts|debt-payments)"),
    ("PATCH", rf"{_V}/debts/\d+/pay"),
    ("POST", rf"{_V}/customers/\d+/pay-debt"),
    ("POST", rf"{_V}/(?:products|rooms|tables|room-bookings)"),
    ("PATCH|DELETE", rf"{_V}/(?:products|rooms|tables|room-bookings)/\d+"),
    ("PUT", rf"{_V}/products/\d+/image"),
    ("GET|PUT", rf"{_V}/products/\d+/recipe"),
    ("GET|POST", rf"{_V}/inventory"),
    ("PATCH|DELETE", rf"{_V}/inventory/\d+"),
    ("POST", rf"{_V}/inventory/transaction"),
    ("GET", rf"{_V}/inventory/(?:transactions|alerts)"),
    ("GET|POST", rf"{_V}/expenses"),
    ("DELETE", rf"{_V}/expenses/\d+"),
    ("GET", rf"{_V}/finance/(?:summary|chart|product-expenses)"),
]


def _compile(*groups: list[tuple[str, str]]) -> list[tuple[set[str], re.Pattern[str]]]:
    return [(set(methods.split("|")), re.compile(path)) for group in groups for methods, path in group]


STAFF = {
    "shop_kassir": _compile(_COMMON, _SHOP, _WAYBILLS, _CASHIER),
    "warehouse_manager": _compile(_COMMON, _SHOP, _WAYBILLS, _WAREHOUSE),
    "warehouse_delivery": _compile(_COMMON, _SHOP, _COURIER),
    "shop_worker": _compile(_COMMON, _SHOP, _WORKER),
    "kassir": _compile(_COMMON, _TABLES, _ONLINE, _CAFE_CASHIER),
    "waiter": _compile(_COMMON, _TABLES, _WAITER, _MY_WORK),
    "oshpaz": _compile(_COMMON, _CHEF, _ONLINE, _MY_WORK),
    "dastavkachi": _compile(_COMMON, _ONLINE, _MY_WORK),
}


def check(role: str, method: str, path: str) -> None:
    allowed = STAFF.get(role)
    if allowed is not None and not any(method in methods and rule.fullmatch(path) for methods, rule in allowed):
        raise HTTPException(status_code=403, detail=tr("Bu amal uchun sizda ruxsat yo'q"))
