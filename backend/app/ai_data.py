"""AI bo'limlari uchun ma'lumot: do'kon va restoran uchun bir xil shakl.

Barcha sonlar shu yerda hisoblanadi; LLM (routers/ai_advice.py) ularni faqat izohlaydi.
"""
import hashlib
import math
from collections import OrderedDict, defaultdict
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import numpy as np
from sqlalchemy import Date, case, cast, func, select
from sqlalchemy.orm import Session

from .i18n import tr
from . import batches, forecast, models
from .helpers import exact

TZ = ZoneInfo("Asia/Tashkent")
LOW_STOCK_LIMIT = 10
SOLD = ["completed", "debt"]
REVENUE_DAYS, DEMAND_DAYS = 400, 180
MIN_FORECAST_DAYS = 7    # shundan kam yopilgan kunda tushum prognozi ko'rsatilmaydi
ML_DAYS = 38             # shundan boshlab ML modellar ham tanlovda qatnashadi
COVER_DAYS = 14          # xarid necha kunga yetishi kerak

_cache: OrderedDict[str, forecast.Forecast] = OrderedDict()


def today() -> date:
    return datetime.now(TZ).date()


def _since(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=TZ)


def _day(column):
    return cast(func.timezone("Asia/Tashkent", column), Date)


def _forecast(y: np.ndarray, horizon: int, first: date, by_total: bool) -> forecast.Forecast:
    """Kun davomida ma'lumot o'zgarmaydi: bir xil qator uchun model qayta o'rgatilmaydi."""
    key = hashlib.sha256(f"{y.shape}{horizon}{first}{by_total}".encode() + y.tobytes()).hexdigest()
    if key not in _cache:
        _cache[key] = forecast.forecast(y, horizon, first.toordinal(), by_total)
        while len(_cache) > 64:
            _cache.popitem(last=False)
    return _cache[key]


# --- Tushum ---------------------------------------------------------------

def _revenue(db: Session, venue_id: int) -> dict[date, float]:
    day = _day(models.Order.created_at)
    return {d: float(v) for d, v in db.execute(
        select(day, func.sum(models.Order.total_amount)).where(
            models.Order.venue_id == venue_id, models.Order.status.in_(SOLD),
            models.Order.created_at >= _since(today() - timedelta(days=REVENUE_DAYS)),
        ).group_by(day)
    )}


def _closed(totals: dict[date, float]) -> list[float]:
    """Birinchi sotuvdan kechagacha; sotuvsiz kun 0. Bugun hali tugamagan, kirmaydi."""
    if not totals:
        return []
    first = min(totals)
    return [totals.get(first + timedelta(days=i), 0.0) for i in range((today() - first).days)]


def _growth(values: list[float]) -> float | None:
    last, prev = values[-7:], values[-14:-7]
    if len(prev) < 7 or not sum(prev):
        return None
    return (sum(last) - sum(prev)) / sum(prev) * 100


def sales_forecast(db: Session, venue_id: int) -> dict:
    totals = _revenue(db, venue_id)
    values = _closed(totals)
    n = len(values)
    base = {
        "forecast": [], "history": [], "historyDays": n, "minDays": MIN_FORECAST_DAYS, "mlDays": ML_DAYS,
        "summary": {"totalPredicted": 0, "avgDaily": sum(values[-28:]) / len(values[-28:]) if values else 0,
                    "trend": "stable", "growthPct": None},
        "model": None,
    }
    if n < MIN_FORECAST_DAYS or not sum(values[-28:]):
        return base
    first = today() - timedelta(days=n)
    result = _forecast(np.array([values]), 8, first, False)
    # 0-qadam bugun: u alohida, 7 kunlik prognoz ertadan boshlanadi
    pred, margin = result.pred[0], (result.band or 0) * float(result.level[0])
    days = [{
        "date": str(today() + timedelta(days=i)), "predicted": round(float(pred[i]), 2),
        "low": round(max(0.0, float(pred[i]) - margin), 2) if result.band is not None else None,
        "high": round(float(pred[i]) + margin, 2) if result.band is not None else None,
    } for i in range(1, 8)]
    total = sum(d["predicted"] for d in days)
    last_week = sum(values[-7:])
    change = (total - last_week) / last_week * 100 if last_week else None
    trend = "stable" if change is None or abs(change) < 5 else "up" if change > 0 else "down"
    base.update(
        forecast=days,
        history=[{"date": str(first + timedelta(days=i)), "actual": values[i]} for i in range(max(0, n - 14), n)],
        summary={**base["summary"], "totalPredicted": total, "trend": trend, "growthPct": change},
        model=_model(result),
    )
    return base


def _model(result: forecast.Forecast) -> dict:
    return {"name": tr(forecast.LABELS[result.model]), "isMl": result.is_ml, "tests": result.folds,
            "errorPct": None if result.error is None else round(result.error * 100, 1)}


# --- Talab va ombor -------------------------------------------------------

def _sales_rows(db: Session, venue_id: int):
    day = _day(models.Order.created_at)
    return db.execute(
        select(models.OrderItem.product_id, day, func.sum(models.OrderItem.quantity))
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .where(models.Order.venue_id == venue_id, models.Order.status.in_(SOLD),
               models.Order.created_at >= _since(today() - timedelta(days=DEMAND_DAYS)))
        .group_by(models.OrderItem.product_id, day)
    ).all()


def _usage_rows(db: Session, venue_id: int):
    """Restoran: ombordan sarf (retsept va to'g'ridan-to'g'ri sotuv shu yerga yoziladi)."""
    t = models.InventoryTransaction
    day = _day(t.created_at)
    return db.execute(
        select(t.item_id, day, func.sum(t.quantity))
        .where(t.venue_id == venue_id, t.type == "out", t.item_id.is_not(None), t.created_at >= _since(today() - timedelta(days=DEMAND_DAYS)))
        .group_by(t.item_id, day)
    ).all()


class Demand:
    """Har mahsulot uchun keyingi 14 kunlik talab."""

    def __init__(self, rows):
        self.model, self.index = None, {}
        sold = defaultdict(dict)
        for key, day, qty in rows:
            sold[key][day] = max(0.0, float(qty))
        if not sold:
            return
        first = min(min(days) for days in sold.values())
        # Yopilgan kun 3 tadan kam bo'lsa, bugungi sotuv ham hisobga olinadi
        end = today() if (today() - first).days >= 3 else today() + timedelta(days=1)
        width = (end - first).days
        y = np.full((len(sold), width), np.nan)
        for i, (key, days) in enumerate(sorted(sold.items())):
            self.index[key] = i
            start = (min(days) - first).days
            y[i, start:] = 0
            for day, qty in days.items():
                if day < end:
                    y[i, (day - first).days] = qty
        # Yangi mahsulotning bir kunlik sotuvi butun davrga cho'zilmasin
        young = np.sum(~np.isnan(y), axis=1) < min(7, width)
        for i in np.flatnonzero(young):
            y[i, max(0, width - 7):] = np.nan_to_num(y[i, max(0, width - 7):])
        self.result = _forecast(y, COVER_DAYS, first, True)
        self.model = _model(self.result)
        spread = np.nan_to_num(forecast._nanmean((y[:, -28:] - self.result.level[:, None]) ** 2, 1)) ** 0.5
        # Tasodifiy ko'p sotuvga zaxira (90%), lekin talabning yarmidan oshmaydi
        self.safety = np.minimum(1.28 * spread * COVER_DAYS ** 0.5, self.result.pred.sum(1) / 2) if width >= MIN_FORECAST_DAYS else np.zeros(len(y))

    def days(self, key) -> np.ndarray:
        i = self.index.get(key)
        return np.zeros(COVER_DAYS) if i is None else self.result.pred[i]

    def reserve(self, key) -> float:
        i = self.index.get(key)
        return 0.0 if i is None else float(self.safety[i])

    def lasts(self, key, stock: float) -> int | None:
        """Qoldiq necha to'liq kunga yetadi."""
        total = np.cumsum(self.days(key))
        if total[-1] <= 0:
            return None
        if stock < total[-1]:
            return int(np.argmax(total > stock + 1e-9))
        return min(999, int(COVER_DAYS + (stock - total[-1]) / (total[-1] / COVER_DAYS)))


def _products(db: Session, venue_id: int):
    return db.scalars(select(models.Product).where(models.Product.venue_id == venue_id)).all()


def _items(db: Session, venue_id: int):
    return db.scalars(select(models.InventoryItem).where(models.InventoryItem.venue_id == venue_id)).all()


def demand_prediction(db: Session, venue_id: int) -> dict:
    demand = Demand(_sales_rows(db, venue_id))
    retail = batches.is_retail(db, venue_id)
    portions = {} if retail else _portions(db, venue_id)
    out = []
    for p in _products(db, venue_id):
        days = demand.days(p.id)
        week = float(days[:7].sum())
        if week < 0.005:
            continue
        stock = (None if p.stock is None else float(p.stock)) if retail else portions.get(p.id)
        out.append({
            "productName": p.name, "unit": p.unit or "dona", "currentStock": stock, "avgDaily": week / 7,
            "predictedDemand": week, "daysUntilStockout": None if stock is None else demand.lasts(p.id, max(stock, 0)),
        })
    out.sort(key=lambda x: (x["daysUntilStockout"] is None, x["daysUntilStockout"] or 0, -x["predictedDemand"]))
    return {"predictions": out, "model": demand.model}


def _last_supply(db: Session, venue_id: int) -> dict[int, tuple[str | None, float]]:
    """Mahsulot oxirgi marta kimdan va asosiy birligi qanchadan kelgan."""
    orders = db.scalars(
        select(models.SupplierOrder)
        .where(models.SupplierOrder.venue_id == venue_id, models.SupplierOrder.status == "received")
        .order_by(models.SupplierOrder.created_at, models.SupplierOrder.id)
    ).all()
    last = {}
    for order in orders:
        name = order.supplier.name if order.supplier else order.waybill.from_name if order.waybill else None
        for item in order.items:
            if item.product_id:
                last[item.product_id] = (name, float(item.unit_price) / float(item.unit_size or 1))
    return last


def _incoming(db: Session, venue_id: int) -> dict[int, float]:
    """Do'kon buyurtma qilgan, lekin hali qabul qilinmagan tovar (ta'minotchi taklifi kirmaydi)."""
    item, order = models.SupplierOrderItem, models.SupplierOrder
    return {pid: float(q) for pid, q in db.execute(
        select(item.product_id, func.sum(item.quantity * item.unit_size))
        .join(order, order.id == item.supplier_order_id)
        .where(order.venue_id == venue_id, order.status == "pending", item.product_id.is_not(None),
               order.from_supplier.is_(False))
        .group_by(item.product_id)
    )}


def _stock_rows(db: Session, venue_id: int) -> list[dict]:
    """Ombor qatorlari: do'konda mahsulotlar va partiyalar, restoranda ombor."""
    if not batches.is_retail(db, venue_id):
        suppliers = {s.id: s.name for s in db.scalars(select(models.Supplier).where(models.Supplier.venue_id == venue_id))}
        return [{
            "key": i.id, "name": i.name, "unit": i.unit, "stock": float(i.quantity), "min": float(i.min_quantity),
            "whole": i.unit not in ("kg", "litr", "l", "gr", "g", "ml", "metr"), "price": float(i.cost_price) or None,
            "supplier": suppliers.get(i.supplier_id), "incoming": 0.0,
            "lots": [(i.expiry_date, float(i.quantity))] if i.expiry_date and i.quantity > 0 else [],
        } for i in _items(db, venue_id)]
    supply, incoming = _last_supply(db, venue_id), _incoming(db, venue_id)
    lots = defaultdict(list)
    for b in db.scalars(select(models.ProductBatch).where(
        models.ProductBatch.venue_id == venue_id, models.ProductBatch.remaining > 0, models.ProductBatch.expiry_date.is_not(None),
    )):
        lots[b.product_id].append((b.expiry_date, float(b.remaining)))
    rows = []
    for p in _products(db, venue_id):
        if p.stock is None:
            continue
        supplier, last_price = supply.get(p.id, (None, None))
        stock = float(p.stock)
        rows.append({
            "key": p.id, "name": p.name, "unit": p.unit or "dona", "stock": stock, "min": LOW_STOCK_LIMIT,
            "whole": not p.is_scale, "price": float(p.cost_price) if p.cost_price else last_price,
            "supplier": supplier, "incoming": incoming.get(p.id, 0.0),
            "lots": lots.get(p.id) or ([(p.expiry_date, stock)] if p.expiry_date and stock > 0 else []),
        })
    return rows


def _urgency(stock: float, lasts: int | None) -> str:
    if lasts is None:
        return "decide"  # sotuv tarixi yo'q: egasi hal qiladi
    return "today" if stock <= 0 or lasts <= 1 else "week" if lasts <= 7 else "later"


URGENCY = {"today": 0, "week": 1, "later": 2, "decide": 3}


def inventory_ai(db: Session, venue_id: int) -> dict:
    retail = batches.is_retail(db, venue_id)
    demand = Demand(_sales_rows(db, venue_id) if retail else _usage_rows(db, venue_id))
    now = today()
    alerts, suggestions, expiring = [], [], []
    for r in _stock_rows(db, venue_id):
        days = demand.days(r["key"])
        expired = sum(q for d, q in r["lots"] if d < now)
        usable = max(0.0, r["stock"] - expired)  # muddati o'tgan tovar zaxira emas
        low = usable <= r["min"]
        if low:
            alerts.append({"itemName": r["name"], "unit": r["unit"], "currentQty": r["stock"], "minQty": r["min"]})
        lasts = demand.lasts(r["key"], usable)
        need = float(days.sum()) + demand.reserve(r["key"]) - usable - r["incoming"]
        if lasts is None:
            qty = None
        else:
            qty = math.ceil(need - 1e-6) if r["whole"] else round(need, 3)
        if (qty or 0) > 0 or (qty is None and low and r["incoming"] <= 0):
            suggestions.append({
                "itemName": r["name"], "unit": r["unit"], "currentQty": r["stock"], "expiredQty": expired,
                "incomingQty": r["incoming"], "suggestedQty": qty, "dailySales": float(days.mean()), "daysLeft": lasts,
                "urgency": _urgency(usable, lasts), "supplier": r["supplier"], "price": r["price"],
                "estimatedCost": None if qty is None or r["price"] is None else qty * r["price"],
            })
        for day, qty_left in sorted(r["lots"]):
            left = (day - now).days
            if left <= 30:
                # Muddatigacha shu sur'atda sotilib ulgurmaydigan qismi
                risk = qty_left if left < 0 else max(0.0, qty_left - float(days.mean()) * left)
                expiring.append({"itemName": r["name"], "unit": r["unit"], "currentQty": qty_left, "expiryDate": str(day),
                                 "daysLeft": left, "atRiskQty": math.ceil(risk - 1e-6) if r["whole"] else round(risk, 3)})
    alerts.sort(key=lambda x: x["currentQty"])
    suggestions.sort(key=lambda x: (URGENCY[x["urgency"]], x["daysLeft"] or 0, x["itemName"]))
    expiring.sort(key=lambda x: x["daysLeft"])
    return {
        "alerts": alerts, "orderSuggestions": suggestions, "expiring": expiring, "coverDays": COVER_DAYS,
        "orderTotal": sum(x["estimatedCost"] or 0 for x in suggestions), "model": demand.model,
    }


# --- Hisobot --------------------------------------------------------------

def _cost():
    return func.coalesce(
        models.OrderItem.cost_total,
        models.OrderItem.quantity * func.coalesce(models.OrderItem.cost_price, models.Product.cost_price, 0),
    )


def _recipe_costs(db: Session, venue_id: int) -> dict[int, Decimal]:
    """Taomning tannarxi retseptdan; bitta masalliq narxi noma'lum bo'lsa, taom ham noma'lum."""
    prices = {i.id: Decimal(i.cost_price) for i in _items(db, venue_id)}
    return {pid: sum(prices[r.inventory_item_id] * Decimal(r.quantity) for r in parts)
            for pid, parts in _recipes(db, venue_id).items() if all(prices.get(r.inventory_item_id) for r in parts)}


def _metrics(db: Session, venue_id: int, begin: datetime, end: datetime, recipe_costs: dict[int, Decimal]) -> dict:
    """Foyda = cheklar summasi - tan narx (Hisobotlar sahifasidagi qoida). Tan narxi yozilmagan taomga retsept narxi olinadi."""
    where = (models.Order.venue_id == venue_id, models.Order.status.in_(SOLD),
             models.Order.created_at >= begin, models.Order.created_at < end)
    count, revenue = db.execute(select(func.count(models.Order.id).filter(models.Order.return_of_id.is_(None)), func.coalesce(func.sum(models.Order.total_amount), 0)).where(*where)).one()
    cost = db.scalar(
        select(func.coalesce(func.sum(_cost()), 0)).select_from(models.OrderItem)
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .outerjoin(models.Product, models.Product.id == models.OrderItem.product_id).where(*where)
    )
    revenue, cost = Decimal(revenue), Decimal(cost)
    if recipe_costs:
        cost += sum(Decimal(str(q)) * recipe_costs[pid] for pid, q in db.execute(
            select(models.OrderItem.product_id, func.sum(models.OrderItem.quantity))
            .join(models.Order, models.Order.id == models.OrderItem.order_id)
            .outerjoin(models.Product, models.Product.id == models.OrderItem.product_id)
            .where(*where, _cost() == 0, models.OrderItem.product_id.in_(recipe_costs)).group_by(models.OrderItem.product_id)
        ))
    amounts = {"totalRevenue": revenue, "avgCheck": revenue / count if count else Decimal(0), "profit": revenue - cost}
    return {**{k: float(v) for k, v in amounts.items()}, "exact": {k: exact(v) for k, v in amounts.items()},
            "totalOrders": count, "marginPct": float((revenue - cost) / revenue * 100) if revenue else None}


def period_range(period: str, on: date | None) -> tuple[date, date, date]:
    """(birinchi kun, keyingi davrning birinchi kuni, oldingi davrning birinchi kuni). on — davr ichidagi istalgan kun."""
    day = on or today()
    if period == "daily":
        return day, day + timedelta(days=1), day - timedelta(days=1)
    if period == "weekly":
        start = day - timedelta(days=day.weekday())
        return start, start + timedelta(days=7), start - timedelta(days=7)
    if period == "monthly":
        start = day.replace(day=1)
        return start, (start + timedelta(days=31)).replace(day=1), (start - timedelta(days=1)).replace(day=1)
    start = day.replace(month=1, day=1)
    return start, start.replace(year=start.year + 1), start.replace(year=start.year - 1)


def smart_report(db: Session, venue_id: int, period: str, on: date | None = None) -> dict:
    day = today()
    start, following, before = period_range(period, on)
    current = following > day
    begin, now = _since(start), datetime.now(TZ) if current else _since(following)
    recipe_costs = _recipe_costs(db, venue_id)
    metrics = _metrics(db, venue_id, begin, now, recipe_costs)
    # Tugamagan davr oldingisining xuddi shuncha vaqti bilan, tugagani to'liq oldingi davr bilan solishtiriladi
    until = min(_since(before) + (now - begin), begin) if current else begin
    previous = _metrics(db, venue_id, _since(before), until, recipe_costs)
    change = lambda k: (metrics[k] - previous[k]) / abs(previous[k]) * 100 if previous["totalOrders"] and previous[k] else None

    name = func.max(func.coalesce(models.Product.name, models.OrderItem.product_name))
    rows = db.execute(
        select(models.OrderItem.product_id, name, func.sum(models.OrderItem.quantity), func.sum(models.OrderItem.total),
               func.sum(models.OrderItem.total - _cost()), func.max(models.Product.unit), func.max(_cost()),
               func.sum(case((_cost() == 0, models.OrderItem.quantity), else_=0)))
        .join(models.Order, models.Order.id == models.OrderItem.order_id)
        .outerjoin(models.Product, models.Product.id == models.OrderItem.product_id)
        .where(models.Order.venue_id == venue_id, models.Order.status.in_(SOLD),
               models.Order.created_at >= begin, models.Order.created_at < now)
        .group_by(models.OrderItem.product_id)
    ).all()
    products = sorted(({
        "name": n, "quantity": float(q), "unit": u or "dona", "revenue": float(t), "profit": float(Decimal(p) - Decimal(str(q0)) * recipe_costs.get(pid, 0)),
        "sharePct": float(t) / metrics["totalRevenue"] * 100 if metrics["totalRevenue"] else 0, "costKnown": bool(c) or pid in recipe_costs,
    } for pid, n, q, t, p, u, c, q0 in rows), key=lambda x: x["revenue"], reverse=True)

    unsold = []
    if current and batches.is_retail(db, venue_id):
        month = _since(day - timedelta(days=30))
        # 30 kundan oldin kiritilgan, qoldig'i bor, shu vaqtda sotilmagan
        recent = select(models.OrderItem.product_id).join(models.Order).where(
            models.Order.venue_id == venue_id, models.Order.status.in_(SOLD), models.Order.created_at >= month)
        unsold = db.scalars(select(models.Product.name).where(
            models.Product.venue_id == venue_id, models.Product.stock > 0, models.Product.created_at < month,
            models.Product.id.not_in(recent)).order_by(models.Product.name).limit(15)).all()

    months = []
    if period == "yearly":
        for month in range(1, (day.month if current else 12) + 1):
            first = start.replace(month=month)
            end = _since((first + timedelta(days=31)).replace(day=1))
            m = _metrics(db, venue_id, _since(first), min(end, now), recipe_costs)
            if m["totalOrders"]:
                months.append({"month": str(first)[:7], "revenue": m["totalRevenue"], "profit": m["profit"], "orders": m["totalOrders"]})

    return {
        "metrics": metrics, "months": months,
        "change": {"revenuePct": change("totalRevenue"), "profitPct": change("profit"), "ordersPct": change("totalOrders")},
        "topProducts": products[:5], "slowProducts": products[5:][-5:], "unsoldProducts": list(unsold),
        "lossProducts": [p for p in products if p["costKnown"] and p["profit"] < 0][:10],
        "unknownCost": [p["name"] for p in products if not p["costKnown"]],
        "period": {"from": str(start), "to": str(day if current else following - timedelta(days=1)), "current": current},
    }


def dashboard(db: Session, venue_id: int) -> dict:
    totals = _revenue(db, venue_id)
    rows = _stock_rows(db, venue_id)
    retail = batches.is_retail(db, venue_id)
    return {
        "stats": {
            "todaySales": totals.get(today(), 0.0),
            "weeklyGrowth": _growth(_closed(totals)),
            "totalProducts": len(_products(db, venue_id)),
            "lowStockCount": sum(r["stock"] <= r["min"] for r in rows),
        },
        "historyDays": len(_closed(totals)), "minDays": MIN_FORECAST_DAYS, "mlDays": ML_DAYS,
        "features": {"salesForecast": True, "smartReport": True, "demandPrediction": True,
                     "inventoryAi": True, "recipeAi": not retail},
    }


# --- Retsept (faqat restoran) ---------------------------------------------

def _recipes(db: Session, venue_id: int) -> dict[int, list]:
    out = defaultdict(list)
    for r in db.scalars(select(models.ProductRecipe).join(models.Product, models.Product.id == models.ProductRecipe.product_id)
                        .where(models.Product.venue_id == venue_id)):
        out[r.product_id].append(r)
    return out


def _portions(db: Session, venue_id: int) -> dict[int, float]:
    """Hozirgi ombor bilan har taomdan nechta chiqadi. Bir xil nomli tayyor tovar bo'lsa, uning qoldig'i."""
    items = {i.id: i for i in _items(db, venue_id)}
    direct = {i.name: float(i.quantity) for i in items.values() if i.item_type == "direct"}
    out = {}
    recipes = _recipes(db, venue_id)
    for p in _products(db, venue_id):
        if p.name in direct:
            out[p.id] = direct[p.name]
        elif recipes.get(p.id):
            parts = [math.floor(float(items[r.inventory_item_id].quantity) / float(r.quantity) + 1e-9)
                     if r.inventory_item_id in items else 0 for r in recipes[p.id] if r.quantity > 0]
            if parts:
                out[p.id] = max(0, min(parts))
    return out


def recipe_suggestions(db: Session, venue_id: int) -> dict:
    items = {i.id: i for i in _items(db, venue_id)}
    portions, recipes = _portions(db, venue_id), _recipes(db, venue_id)
    demand = Demand(_sales_rows(db, venue_id))
    out = []
    for p in _products(db, venue_id):
        parts = recipes.get(p.id)
        if not parts or p.id not in portions:
            continue
        ingredients, cost = [], 0.0
        for r in parts:
            item = items.get(r.inventory_item_id)
            unit_cost = float(item.cost_price) if item else 0
            cost = None if cost is None or not unit_cost else cost + unit_cost * float(r.quantity)
            ingredients.append({
                "name": item.name if item else tr("O'chirilgan mahsulot"), "unit": item.unit if item else "",
                "quantity": float(r.quantity), "available": float(item.quantity) if item else 0.0,
                "sufficient": bool(item) and item.quantity >= r.quantity,
            })
        price = float(p.price)
        out.append({
            "name": p.name, "price": price, "maxPortions": portions[p.id], "canMake": portions[p.id] > 0,
            "costPerServing": cost, "profitMargin": (price - cost) / price * 100 if cost is not None and price else None,
            "weekDemand": float(demand.days(p.id)[:7].sum()), "ingredients": ingredients,
        })
    out.sort(key=lambda x: (x["maxPortions"] - x["weekDemand"], x["name"]))
    return {"suggestions": out, "model": demand.model}
