"""Router: do'kon mijozlarining onlayn buyurtmalari.

Mijoz ochiq sahifada (/shop/<do'kon>) kirmasdan buyurtma beradi, do'kon uni qabul qilib yetkazadi.
Telefonda aytilgan buyurtmani admin yoki kassir o'zi yozib oladi. Tayyor bo'lgani dastavkachiga ko'rinadi.
Qoldiq va tushum buyurtma topshirilganda, oddiy kassa savdosi sifatida yoziladi.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import Depends, HTTPException, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from .. import auth, batches, models, schemas
from ..db import get_db
from ..helpers import clean_phone, local_day_range
from ..routing import APIRouter
from .retail import RETAIL_ADMIN_ROLES, RETAIL_KASSIR_ROLES, _round_tiyin, record_sale, require_retail_role
from .settings import get_or_create_settings

router = APIRouter(tags=["Customer Orders"])

ROLES = tuple(r for r in RETAIL_ADMIN_ROLES + RETAIL_KASSIR_ROLES if r != "owner")
COURIER = "warehouse_delivery"
OPEN = ("new", "accepted", "ready", "delivering")
# Joriy holat -> o'tish mumkin bo'lgan holatlar
NEXT = {"new": ("accepted", "cancelled"), "accepted": ("ready", "cancelled"),
        "ready": ("delivering", "delivered", "cancelled"), "delivering": ("delivered", "cancelled")}
MAX_OPEN_PER_PHONE = 5
MAX_NEW_PER_SHOP = 300


def _shop(db: Session, venue_id: int, lock: bool = False) -> models.Venue:
    venue = db.get(models.Venue, venue_id, with_for_update=True if lock else None)
    if not venue or venue.vertical != "retail":
        raise HTTPException(404, "Do'kon topilmadi")
    if not get_or_create_settings(db, venue_id).online_orders_enabled:
        raise HTTPException(403, "Do'kon hozir onlayn buyurtma qabul qilmayapti")
    return venue


def _has_pack(p: models.Product) -> bool:
    return bool(p.pack_unit and p.pack_unit != p.unit and (p.pack_size or 1) > 1 and not p.is_scale)


def _pack_price(p: models.Product) -> float:
    return float(p.pack_price) if p.pack_price else _round_tiyin(float(p.price) * float(p.pack_size))


def _lines(db: Session, venue_id: int, items: list[schemas.PublicShopOrderItem]) -> tuple[list[dict], float]:
    """Buyurtma qatorlari va jami. Narx mahsulotnikidan olinadi, faqat xodim yozganda boshqacha bo'lishi mumkin."""
    lines, need = [], {}
    for i in items:
        p = db.get(models.Product, i.productId)
        if not p or p.venue_id != venue_id or not p.is_available:
            raise HTTPException(400, "Tanlangan mahsulotlardan biri sotuvda yo'q. Sahifani yangilang")
        if i.byPack and not _has_pack(p):
            raise HTTPException(400, f"\"{p.name}\" qadoqda sotilmaydi. Sahifani yangilang")
        unit, size, price = (p.pack_unit, float(p.pack_size), _pack_price(p)) if i.byPack else (p.unit or "dona", 1, float(p.price))
        staff = isinstance(i, schemas.StaffOrderItem)
        if staff:
            price = _round_tiyin(i.unitPrice)
        qty = batches.exact(i.quantity)
        if qty <= 0 or (not p.is_scale and qty % 1):
            raise HTTPException(400, f"\"{p.name}\" miqdorini tekshiring")
        need[p.id] = need.get(p.id, Decimal(0)) + qty * batches.exact(size)
        if p.stock is not None and need[p.id] > batches.exact(p.stock):
            # Mijozga aniq qoldiq aytilmaydi
            raise HTTPException(400, f"\"{p.name}\" omborda {float(p.stock):g} {p.unit or 'dona'} qolgan" if staff
                                else f"\"{p.name}\" omborda buncha yo'q. Miqdorini kamaytiring")
        lines.append({"productId": p.id, "name": p.name, "quantity": float(qty), "unit": unit, "size": size,
                      "price": price, "total": _round_tiyin(float(qty) * price)})
    total = _round_tiyin(sum(x["total"] for x in lines))
    if total >= 1e10:
        raise HTTPException(400, "Summa juda katta: miqdorlarni tekshiring")
    return lines, total


@router.get("/api/public/shops/{shop_id}", response_model=schemas.PublicShop, summary="Do'konning ochiq sahifasi",
            description="Mijoz buyurtma beradigan mahsulotlar. Tan narx va qoldiq soni berilmaydi, faqat bor-yo'qligi.")
def public_shop(shop_id: int, db: Session = Depends(get_db)):
    v = _shop(db, shop_id)
    p = models.Product
    return schemas.PublicShop(
        id=v.id, name=v.name, logoUrl=v.logo_url, address=v.address, phone=v.phone,
        products=[schemas.PublicShopProduct(
            id=x.id, name=x.name, category=x.category, imageUrl=x.image_url, price=float(x.price), unit=x.unit or "dona",
            isScale=bool(x.is_scale), inStock=x.stock is None or x.stock > 0,
            **({"packUnit": x.pack_unit, "packSize": float(x.pack_size), "packPrice": _pack_price(x)} if _has_pack(x) else {}),
        ) for x in db.scalars(select(p).where(p.venue_id == v.id, p.is_available.is_(True), p.price > 0).order_by(p.category, p.name))],
    )


@router.post("/api/public/shops/{shop_id}/orders", response_model=schemas.PublicShopOrderDone, status_code=201,
             summary="Mijoz buyurtmasi", description="Narxlar serverda hisoblanadi. Do'kon qabul qilmaguncha hech narsaga ta'sir qilmaydi.")
def create_order(shop_id: int, payload: schemas.PublicShopOrderInput, db: Session = Depends(get_db)):
    # Qulf: bir vaqtda kelgan so'rovlar quyidagi cheklovlardan o'tib ketmasin
    venue = _shop(db, shop_id, lock=True)
    name, phone, address = payload.name.strip(), clean_phone(payload.phone), (payload.address or "").strip() or None
    if not name:
        raise HTTPException(400, "Ismingizni yozing")
    if not phone:
        raise HTTPException(400, "Telefon raqamingizni yozing")
    located = payload.latitude is not None and payload.longitude is not None
    if payload.deliveryType == "delivery" and not address and not located:
        raise HTTPException(400, "Yetkazish uchun manzilni yozing yoki lokatsiyani belgilang")
    order = models.OnlineOrder
    waiting = lambda *where: db.scalar(select(func.count()).select_from(order).where(order.venue_id == venue.id, *where)) or 0
    if waiting(order.customer_phone == phone, order.status.in_(OPEN)) >= MAX_OPEN_PER_PHONE:
        raise HTTPException(429, "Bu raqamdan bir nechta buyurtma kutilmoqda. Do'kon javobini kuting yoki qo'ng'iroq qiling")
    if waiting(order.status == "new") >= MAX_NEW_PER_SHOP:
        raise HTTPException(429, "Do'konda kutayotgan buyurtmalar juda ko'p. Birozdan keyin urinib ko'ring")

    lines, total = _lines(db, venue.id, payload.items)
    o = models.OnlineOrder(
        venue_id=venue.id, customer_name=name, customer_phone=phone, customer_address=address,
        items_json=json.dumps(lines, ensure_ascii=False), total_amount=total, status="new",
        notes=(payload.notes or "").strip() or None, delivery_type=payload.deliveryType,
        latitude=payload.latitude if located else None, longitude=payload.longitude if located else None,
    )
    db.add(o)
    db.flush()
    return schemas.PublicShopOrderDone(id=o.id, totalAmount=total)


def _digits(phone: str | None) -> str:
    return "".join(c for c in phone or "" if c.isdigit())[-9:]


def _known_since(db: Session, venue_id: int) -> dict[str, datetime]:
    """Har bir telefon raqami do'konga qachondan beri tanish: mijozlar ro'yxati va bekor qilinmagan buyurtmalar bo'yicha."""
    since: dict[str, datetime] = {}
    o, c = models.OnlineOrder, models.Customer
    for phone, at in [
        *db.execute(select(c.phone, c.created_at).where(c.venue_id == venue_id)),
        *db.execute(select(o.customer_phone, func.min(o.created_at)).where(
            o.venue_id == venue_id, o.status != "cancelled").group_by(o.customer_phone)),
    ]:
        key = _digits(phone)
        if key and (key not in since or at < since[key]):
            since[key] = at
    return since


def _out(o: models.OnlineOrder, since: dict[str, datetime], couriers: dict[int, str]) -> schemas.CustomerOrder:
    first = since.get(_digits(o.customer_phone))
    return schemas.CustomerOrder(
        id=o.id, name=o.customer_name, phone=o.customer_phone, address=o.customer_address,
        latitude=o.latitude, longitude=o.longitude, isNew=first is None or first >= o.created_at,
        deliveryType=o.delivery_type, notes=o.notes, status=o.status,
        source=o.source, courierName=couriers.get(o.courier_id), totalAmount=float(o.total_amount), createdAt=o.created_at,
        items=[schemas.CustomerOrderItem(
            name=i["name"], quantity=i["quantity"], unit=i.get("unit") or "dona", price=i["price"],
            total=i.get("total", _round_tiyin(i["quantity"] * i["price"])),
        ) for i in json.loads(o.items_json or "[]")],
    )


def _couriers(db: Session, venue_id: int) -> dict[int, str]:
    u = models.User
    return dict(db.execute(select(u.id, u.name).where(u.venue_id == venue_id)).all())


def _venue_id(user: schemas.User, roles: tuple[str, ...] = ROLES) -> int:
    require_retail_role(user, roles)
    if not user.venueId:
        raise HTTPException(400, "Venue topilmadi")
    return user.venueId


def _visible(user: schemas.User):
    """Dastavkachi faqat olib ketishga tayyor yetkazishlarni va o'zi olganlarini ko'radi."""
    o = models.OnlineOrder
    if user.role != COURIER:
        return o.venue_id == user.venueId
    return and_(o.venue_id == user.venueId, o.delivery_type == "delivery",
                or_(and_(o.status == "ready", o.courier_id.is_(None)), o.courier_id == user.id))


def _customer(db: Session, o: models.OnlineOrder) -> models.Customer | None:
    """Buyurtma egasini telefoni bo'yicha topadi, bo'lmasa ro'yxatga qo'shadi."""
    if not o.customer_phone:
        return None
    c = models.Customer
    customer = db.scalar(select(c).where(c.venue_id == o.venue_id, func.right(func.regexp_replace(c.phone, r"\D", "", "g"), 9) == _digits(o.customer_phone)).order_by(c.id).limit(1))
    if not customer:
        customer = c(venue_id=o.venue_id, name=o.customer_name, phone=o.customer_phone, address=o.customer_address)
        db.add(customer)
    elif not customer.address:
        customer.address = o.customer_address
    db.flush()
    return customer


@router.get("/api/retail/customer-orders", response_model=list[schemas.CustomerOrder], summary="Mijoz buyurtmalari")
def list_orders(db: Session = Depends(get_db), user: schemas.User = Depends(auth.get_current_user)):
    venue_id, o = _venue_id(user, ROLES + (COURIER, "shop_worker")), models.OnlineOrder
    since, couriers = _known_since(db, venue_id), _couriers(db, venue_id)
    return [_out(x, since, couriers) for x in db.scalars(select(o).where(_visible(user)).order_by(o.id.desc()).limit(500))]


@router.get("/api/retail/customer-orders/incoming-count", summary="Javob kutayotgan mijoz buyurtmalari soni",
            description="Admin va kassirga — qabul qilinmaganlari, dastavkachiga — olib ketishga tayyorlari.")
def incoming_count(db: Session = Depends(get_db), user: schemas.User = Depends(auth.get_current_user)) -> dict[str, int]:
    _venue_id(user, ROLES + (COURIER,))
    waiting = models.OnlineOrder.status == ("ready" if user.role == COURIER else "new")
    return {"count": db.scalar(select(func.count()).select_from(models.OnlineOrder).where(_visible(user), waiting)) or 0}


@router.post("/api/retail/customer-orders", response_model=schemas.CustomerOrder, status_code=201, summary="Telefon buyurtmasini yozib olish",
             description="Admin yoki kassir yozadi. Onlayn buyurtma o'chiq bo'lsa ham ishlaydi.")
def create_staff_order(payload: schemas.StaffOrderInput, db: Session = Depends(get_db), user: schemas.User = Depends(auth.get_current_user)):
    venue_id = _venue_id(user)
    name, phone, address = payload.name.strip(), clean_phone(payload.phone), (payload.address or "").strip() or None
    if not name:
        raise HTTPException(400, "Mijoz ismini yozing")
    if not phone:
        raise HTTPException(400, "Mijoz telefon raqamini yozing")
    if payload.deliveryType == "delivery" and not address:
        raise HTTPException(400, "Yetkazish manzilini yozing")
    lines, total = _lines(db, venue_id, payload.items)
    o = models.OnlineOrder(
        venue_id=venue_id, customer_name=name, customer_phone=phone, customer_address=address, source="phone",
        items_json=json.dumps(lines, ensure_ascii=False), total_amount=total, status=payload.status,
        notes=(payload.notes or "").strip() or None, delivery_type=payload.deliveryType, accepted_by=user.id,
    )
    db.add(o)
    db.flush()  # avval buyurtma: mijoz undan keyin yaratilsa, "yangi mijoz" bo'lib ko'rinadi
    _customer(db, o)
    return _out(o, _known_since(db, venue_id), _couriers(db, venue_id))


@router.patch("/api/retail/customer-orders/{order_id}/status", response_model=schemas.CustomerOrder, summary="Mijoz buyurtmasi holati",
              description="Qabul qilinganda mijoz ro'yxatga qo'shiladi. Topshirilganda savdo yoziladi va qoldiq kamayadi.")
def change_status(order_id: int, payload: schemas.CustomerOrderStatus, db: Session = Depends(get_db),
                  user: schemas.User = Depends(auth.get_current_user)):
    venue_id = _venue_id(user, ROLES + (COURIER,))
    # Qator qulflanadi: ikki marta bosilsa ham savdo bir marta yoziladi, bir buyurtmani ikki dastavkachi ololmaydi
    o = db.get(models.OnlineOrder, order_id, with_for_update=True)
    if not o or o.venue_id != venue_id:
        raise HTTPException(404, "Buyurtma topilmadi")
    courier = user.role == COURIER
    if courier and (o.delivery_type != "delivery" or o.courier_id not in (None, user.id)):
        raise HTTPException(403, "Bu buyurtmani boshqa xodim olgan")
    allowed = NEXT.get(o.status, ())
    if courier:
        allowed = {"ready": ("delivering",), "delivering": ("delivered",)}.get(o.status, ())
    if payload.status not in allowed or (payload.status == "delivering" and o.delivery_type != "delivery"):
        raise HTTPException(400, "Buyurtma holati o'zgargan. Sahifani yangilang")
    if payload.status == "accepted":
        o.accepted_by = user.id
    if courier:
        o.courier_id = user.id
    customer = _customer(db, o) if payload.status in ("accepted", "delivered") else None
    o.status, o.updated_at = payload.status, datetime.now(timezone.utc)
    if payload.status == "delivered":
        items = json.loads(o.items_json)
        need: dict[int, Decimal] = {}
        for i in items:
            need[i["productId"]] = need.get(i["productId"], Decimal(0)) + batches.exact(i["quantity"]) * batches.exact(i["size"])
        for pid in sorted(need):
            p = batches.lock_product(db, pid)
            if p and p.stock is not None and batches.exact(p.stock) < need[pid]:
                raise HTTPException(400, f"\"{p.name}\" omborda yetarli emas. Avval qoldig'ini tekshiring")
        paid = {"cash": "cashAmount", "card": "cardAmount", "transfer": "transferAmount"}[payload.paymentType]
        sale = record_sale(venue_id, schemas.RetailSaleInput(
            items=[schemas.RetailSaleItemInput(productId=i["productId"], productName=i["name"], quantity=i["quantity"] * i["size"],
                                               unitPrice=i["price"] / i["size"]) for i in items],
            customerId=customer.id if customer else None, paymentType=payload.paymentType, notes=f"Mijoz buyurtmasi №{o.id}",
            **{paid: float(o.total_amount)},
        ), db, user)
        o.pos_order_id = sale.id
    db.flush()
    return _out(o, _known_since(db, venue_id), _couriers(db, venue_id))


@router.get("/api/retail/my-work", response_model=schemas.MyWork, summary="Hodimning shaxsiy hisoboti",
            description="Tanlangan kunlarda o'zi topshirgan buyurtmalar va o'zi qo'shgan mahsulotlar.")
def my_work(start: date = Query(...), end: date = Query(...), db: Session = Depends(get_db),
            user: schemas.User = Depends(auth.get_current_user)):
    venue_id = _venue_id(user, (COURIER, "shop_worker"))
    if end < start or (end - start).days > 366:
        raise HTTPException(400, "Sanalar oralig'i noto'g'ri")
    begin, finish = local_day_range(start, end)
    o, sale, p, b = models.OnlineOrder, models.Order, models.Product, models.ProductBatch
    # Topshirilgan vaqti va to'lov turi o'sha paytda yozilgan savdoda
    deliveries = [schemas.MyDelivery(
        id=x.id, name=x.customer_name, address=x.customer_address, totalAmount=float(x.total_amount), paymentType=pay, at=at,
    ) for x, pay, at in db.execute(
        select(o, sale.payment_type, sale.created_at).join(sale, sale.id == o.pos_order_id)
        .where(o.venue_id == venue_id, o.courier_id == user.id, o.status == "delivered", sale.created_at >= begin, sale.created_at < finish)
        .order_by(sale.created_at.desc())
    )]
    first = select(b.quantity).where(b.product_id == p.id).order_by(b.id).limit(1).scalar_subquery()
    added = [schemas.MyIntake(productId=pid, name=name, unit=unit or "dona", quantity=float(qty or 0), isNew=True, at=at)
             for pid, name, unit, qty, at in db.execute(
                 select(p.id, p.name, p.unit, first, p.created_at)
                 .where(p.venue_id == venue_id, p.created_by == user.id, p.created_at >= begin, p.created_at < finish))]
    added += [schemas.MyIntake(productId=pid, name=name, unit=unit or "dona", quantity=float(qty), isNew=False, at=at)
              for pid, name, unit, qty, at in db.execute(
                  select(p.id, p.name, p.unit, b.quantity, b.created_at).join(p, p.id == b.product_id)
                  .where(b.venue_id == venue_id, b.created_by == user.id, b.created_at >= begin, b.created_at < finish))]
    return schemas.MyWork(deliveries=deliveries, added=sorted(added, key=lambda i: i.at, reverse=True))
