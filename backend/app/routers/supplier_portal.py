"""Router: Ta'minotchi kabineti.

Ta'minotchi faqat o'zi bog'langan do'konlar nomini va o'zi yuborgan yuk xatlarini ko'radi.
Do'kon mahsulotlarining nomi, birligi va shtrix-kodi yuk xatida tanlash uchun beriladi;
do'konning narxlari va qoldiqlari bu yerdan chiqmaydi.
"""
from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from datetime import date
from decimal import Decimal

from fastapi import Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..db import get_db
from ..helpers import LOCAL_TZ, exact, money_text, now_utc, send_push_notification
from ..paging import Page
from ..routing import APIRouter
from .retail import _supplier_order_schema, attach_waybill, check_waybill_items

router = APIRouter(tags=["Supplier"])
supplier_user = auth.require_role("supplier")
WITHDRAWN = "Ta'minotchi qaytarib oldi"


def _links(db: Session, user: schemas.User) -> list[models.Supplier]:
    return list(db.scalars(select(models.Supplier).where(
        models.Supplier.user_id == user.id, models.Supplier.is_active.is_(True)).order_by(models.Supplier.id)))


def _link(db: Session, user: schemas.User, venue_id: int) -> models.Supplier:
    link = next((s for s in _links(db, user) if s.venue_id == venue_id), None)
    if not link:
        raise HTTPException(403, tr("Bu do'kon sizga ochilmagan"))
    return link


def _out(db: Session, order: models.SupplierOrder) -> schemas.SupplierOrderSchema:
    out = _supplier_order_schema(db, order)
    # Do'konning ichki ma'lumotlari: qaysi mahsulotga biriktirgani va izohi
    out.notes = out.createdBy = None
    for item in out.items:
        item.productId, item.unitSize = None, 1
    return out


@router.get("/api/supplier/shops", response_model=list[schemas.SupplierShop], summary="Ta'minotchining do'konlari")
def my_shops(db: Session = Depends(get_db), user: schemas.User = Depends(supplier_user)):
    links = [(s, db.get(models.Venue, s.venue_id)) for s in _links(db, user)]
    return [schemas.SupplierShop(
        venueId=v.id, name=v.name, supplierName=s.company_name or s.name, type=v.type, logoUrl=v.logo_url, address=v.address,
        area=", ".join(x for x in (v.region, v.district, v.mahalla) if x) or None, phone=v.phone,
        telegram=v.telegram, instagram=v.instagram, latitude=v.latitude, longitude=v.longitude,
    ) for s, v in links if v]


def _stats(rows: list) -> dict:
    count, total = defaultdict(int), defaultdict(Decimal)
    for r in rows:
        kind = {"received": "accepted", "pending": "pending"}.get(r.status) or ("withdrawn" if r.cancel_reason == WITHDRAWN else "rejected")
        count[kind] += 1
        total[kind] += r.total_amount
        if kind != "withdrawn":
            count["sent"] += 1
            total["sent"] += r.total_amount
    return {
        **{f"{k}Count": count[k] for k in ("sent", "accepted", "pending", "rejected", "withdrawn")},
        **{k: exact(total[k]) for k in ("sent", "accepted", "pending", "rejected")},
        "shops": len({r.venue_id for r in rows if not (r.status == "cancelled" and r.cancel_reason == WITHDRAWN)}),
    }


@router.get("/api/supplier/report", response_model=schemas.SupplierReport, summary="Yuk xatlari bo'yicha hisobot",
            description="month berilmasa yil oylar bo'yicha, berilsa oy kunlar bo'yicha. Davr yuk xatidagi sanadan olinadi.")
def my_report(
    year: int | None = Query(None, ge=2000, le=2100), month: int | None = Query(None, ge=1, le=12), venueId: int | None = None,
    db: Session = Depends(get_db), user: schemas.User = Depends(supplier_user),
):
    order, waybill, item = models.SupplierOrder, models.Waybill, models.SupplierOrderItem
    links = _links(db, user) if venueId is None else [_link(db, user, venueId)]
    today = now_utc().astimezone(LOCAL_TZ).date()
    year = year or today.year
    start, end = date(year, month or 1, 1), date(year, month or 12, monthrange(year, month or 12)[1])
    mine = (order.supplier_id.in_([s.id for s in links]), order.from_supplier.is_(True))
    within = (*mine, waybill.doc_date.between(start, end))
    rows = db.execute(select(order.venue_id, order.status, order.cancel_reason, order.total_amount, waybill.doc_date)
                      .join(waybill, waybill.supplier_order_id == order.id).where(*within)).all()
    first = db.scalar(select(func.min(waybill.doc_date)).join(order, waybill.supplier_order_id == order.id).where(*mine))

    by_date, by_shop = defaultdict(list), defaultdict(list)
    for r in rows:
        by_date[r.doc_date.day if month else r.doc_date.month].append(r)
        by_shop[r.venue_id].append(r)
    shops = [schemas.SupplierShopStats(venueId=s.venue_id, name=db.get(models.Venue, s.venue_id).name, **_stats(by_shop[s.venue_id]))
             for s in links]
    name, total = func.lower(func.trim(item.product_name)), func.sum(item.total)
    products = db.execute(select(func.max(item.product_name).label("name"), item.unit, func.sum(item.quantity).label("quantity"), total.label("total"))
                          .join(order, order.id == item.supplier_order_id).join(waybill, waybill.supplier_order_id == order.id)
                          .where(*within, order.status == "received").group_by(name, item.unit).order_by(total.desc(), name).limit(500)).all()
    return schemas.SupplierReport(
        totals=schemas.SupplierStats(**_stats(rows)),
        points=[schemas.SupplierPoint(date=f"{year}-{month:02d}-{n:02d}" if month else f"{year}-{n:02d}", **_stats(by_date[n]))
                for n in range(1, (end.day if month else 12) + 1)],
        byShop=sorted(shops, key=lambda s: (-Decimal(s.accepted), -Decimal(s.sent), s.name.lower())),
        products=[schemas.SupplierProductStats(name=p.name, unit=p.unit, quantity=exact(p.quantity), total=exact(p.total)) for p in products],
        firstYear=min(first.year if first else today.year, today.year),
    )


@router.get("/api/supplier/goods", response_model=list[schemas.SupplierGoods],
            summary="Yuk xatiga yoziladigan mahsulotlar",
            description="venueId berilsa shu do'konning mahsulotlari (nomi, birligi, shtrix-kodi), keyin ta'minotchi avval yuborgan boshqa tovarlar. "
                        "Narxlar faqat ta'minotchining o'z yuk xatlaridan: do'konning sotuv va tan narxi, qoldig'i berilmaydi.")
def my_goods(venueId: int | None = None, db: Session = Depends(get_db), user: schemas.User = Depends(supplier_user)):
    item, order, product = models.SupplierOrderItem, models.SupplierOrder, models.Product
    goods: list[schemas.SupplierGoods] = []
    by_id: dict[int, schemas.SupplierGoods] = {}
    by_name: dict[str, schemas.SupplierGoods] = {}
    if venueId is not None:
        _link(db, user, venueId)
        for r in db.execute(select(
            product.id, product.name, product.unit, product.pack_unit, product.pack_size, product.barcode,
        ).where(product.venue_id == venueId).order_by(func.lower(product.name), product.id)):
            g = schemas.SupplierGoods(name=r.name, unit=r.unit, packUnit=r.pack_unit, packSize=float(r.pack_size or 1),
                                      barcode=r.barcode, inShop=True)
            goods.append(g)
            by_id[r.id] = g
            by_name.setdefault(r.name.strip().lower(), g)
    own: list[schemas.SupplierGoods] = []
    for i, o in db.execute(select(item, order).join(order, order.id == item.supplier_order_id).where(
        order.supplier_id.in_([s.id for s in _links(db, user)]), order.from_supplier.is_(True),
    ).order_by((order.venue_id == (venueId or 0)).desc(), item.id.desc()).limit(2000)):
        key = i.product_name.strip().lower()
        # Do'kon boshqa nomdagi mahsulotiga biriktirgan bo'lsa ham o'sha mahsulot topiladi
        g = by_id.get(i.product_id or 0) or by_name.get(key)
        if not g:
            g = by_name[key] = schemas.SupplierGoods(name=i.product_name, unit=i.unit, barcode=i.barcode)
            own.append(g)
        if len(g.sent) < 5:
            g.sent.append(schemas.SupplierSent(
                unit=i.unit, unitPrice=float(i.unit_price), quantity=float(i.quantity),
                docDate=o.waybill.doc_date if o.waybill else None))
    return goods + sorted(own, key=lambda g: g.name.lower())


@router.get("/api/supplier/waybills", response_model=list[schemas.SupplierOrderSchema], summary="Yuborgan yuk xatlarim")
def my_waybills(page: Page = Depends(), db: Session = Depends(get_db), user: schemas.User = Depends(supplier_user)):
    order = models.SupplierOrder
    return [_out(db, o) for o in page.rows(db, select(order).where(
        order.supplier_id.in_([s.id for s in _links(db, user)]), order.from_supplier.is_(True),
    ).order_by(order.id.desc()), most=500)]


@router.post("/api/supplier/venues/{venueId}/waybills", response_model=schemas.SupplierOrderSchema, status_code=201,
             summary="Do'konga yuk xati yuborish",
             description="Yuk xati do'kon tasdiqlamaguncha qoldiqqa ta'sir qilmaydi.")
def send_waybill(venueId: int, payload: schemas.SupplierWaybillInput, db: Session = Depends(get_db),
                 user: schemas.User = Depends(supplier_user)):
    link = _link(db, user, venueId)
    check_waybill_items(payload.items)
    codes = [c for i in payload.items if (c := (i.barcode or "").strip())]
    if len(codes) != len(set(codes)):
        raise HTTPException(400, tr("Bir xil shtrix-kod ikki qatorda yozilgan"))
    order = models.SupplierOrder(
        venue_id=venueId, supplier_id=link.id, created_by=user.id, from_supplier=True,
        total_amount=sum(i.quantity * i.unitPrice for i in payload.items),
    )
    for i in payload.items:
        name, unit = i.name.strip(), i.unit.strip()
        if not name or not unit:
            raise HTTPException(400, tr("Mahsulot nomi va birligini yozing"))
        order.items.append(models.SupplierOrderItem(
            product_name=name, unit=unit, quantity=i.quantity, unit_price=i.unitPrice, total=i.quantity * i.unitPrice,
            barcode=(i.barcode or "").strip() or None, expiry_date=i.expiryDate,
        ))
    venue = db.get(models.Venue, venueId)
    attach_waybill(
        db, order, None, doc_date=payload.docDate, from_name=link.company_name or link.name, to_name=venue.name,
        released_by=(payload.releasedBy or "").strip() or user.name or link.name,
    )
    send_push_notification(db, venueId, title=tr("Yangi yuk xati"),
                           body=tr("{0}: {1} xil mahsulot, {2} so'm", link.company_name or link.name, len(order.items), money_text(order.total_amount)),
                           url="/retail/supplier-orders", roles=("shop_admin", "warehouse_manager"))
    return _out(db, order)


@router.post("/api/supplier/waybills/{orderId}/cancel", response_model=schemas.SupplierOrderSchema,
             summary="Yuborgan yuk xatini qaytarib olish")
def withdraw_waybill(orderId: int, db: Session = Depends(get_db), user: schemas.User = Depends(supplier_user)):
    order = db.get(models.SupplierOrder, orderId, with_for_update=True)
    if not order or not order.from_supplier or order.supplier_id not in {s.id for s in _links(db, user)}:
        raise HTTPException(404, tr("Yuk xati topilmadi"))
    if order.status != "pending":
        raise HTTPException(400, tr("Do'kon bu yuk xatini ko'rib chiqib bo'lgan"))
    order.status, order.cancel_reason = "cancelled", WITHDRAWN
    db.commit()
    db.refresh(order)
    return _out(db, order)
