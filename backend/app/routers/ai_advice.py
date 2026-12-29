"""LLM hisobot va xarid rejasi: kuniga korxona va davr bo'yicha bitta, saqlanadi."""
import json
from datetime import date, timedelta

from fastapi import Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..i18n import current, to_new_latin, tr
from .. import ai_data, ai_report, auth, batches, gemini, models, schemas
from ..db import get_db
from ..helpers import now_utc
from ..routing import APIRouter
from .ai_analytics import check_day, require_ai

router = APIRouter()

PERIODS = {"daily": "bugun (kun hali tugamagan)", "weekly": "shu hafta, dushanbadan hozirgacha", "monthly": "shu oy, oy boshidan hozirgacha",
           "yearly": "shu yil, 1-yanvardan hozirgacha"}
KINDS = "^(daily|weekly|monthly|yearly|inventory)$"  # inventory — ombor uchun xarid rejasi
# Shuncha vaqt o'tmaguncha qayta yozdirilmaydi: bepul limit tejaladi
REFRESH_AFTER = timedelta(hours=3)

REPORT_TASK = (
    "Siz O'zbekistondagi {kind} egasiga hisobot yozadigan tajribali biznes tahlilchisiz. Berilgan davr natijasini "
    "baholang: nima yaxshi, nima muammo, nima qilish kerak. Avval pulga ko'p ta'sir qiladiganini ayting. "
    "O'zgarish foizi null bo'lsa, solishtirish uchun ma'lumot yo'q. Prognoz taxmin ekanini va xatosini ayting, "
    "prognoz null bo'lsa u haqda yozmang. tan_narxi_yozilmagan ro'yxati bo'sh bo'lmasa, foyda haqiqatdan ko'p "
    "ko'rinayotganini ogohlantiring. oylar_kesimida berilgan bo'lsa, eng kuchli va eng sust oyni ayting; birinchi va oxirgi oy to'liq bo'lmasligi mumkin, buni hisobga oling."
)
PURCHASE_TASK = (
    "Siz {kind} uchun xarid rejasi tuzadigan ombor mutaxassisisiz. xarid_royxati tayyor hisoblangan: miqdor va "
    "summani o'zgartirmang. Xulosada bugun nima olinishini va bugungi_xarid_summasini, keyin butun ro'yxat summasini alohida ayting. Topilmalarda ombordagi xavflarni "
    "yozing: tugagan tovar, muddati o'tgan yoki sotilib ulgurmaydigan tovar. Maslahatlarda xarid ketma-ketligini yozing: "
    "qachon='bugun' bo'lganlar yuqori, 'shu hafta' orta, 'keyinroq' past. qachon='egasi hal qiladi' bo'lsa, sotuv "
    "tarixi yo'q: miqdorni egasi belgilaydi deng. Sababda qoldiq va necha kunga yetishini, miqdor va summani yozing."
)
WHEN = {"today": "bugun", "week": "shu hafta", "later": "keyinroq", "decide": "egasi hal qiladi"}


def _request(db: Session, venue_id: int, period: str, on: date | None) -> tuple[str, dict]:
    """AI ga beriladigan vazifa va ma'lumot. Mijoz va hodim ma'lumoti yuborilmaydi."""
    kind = "do'kon" if batches.is_retail(db, venue_id) else "restoran"
    current = _slot(period, on)[1]
    stock = ai_data.inventory_ai(db, venue_id)
    expiring = [{
        "mahsulot": x["itemName"], "birlik": x["unit"], "miqdor": x["currentQty"], "yaroqlilik_muddati": x["expiryDate"],
        "holat": "muddati o'tgan" if x["daysLeft"] < 0 else f"{x['daysLeft']} kun qoldi",
        "sotilib_ulgurmaydigan_miqdor": x["atRiskQty"],
    } for x in stock["expiring"][:15]]
    # Aniq nomlar: "daysLeft" ni AI yaroqlilik muddati deb o'qigan
    purchase = [{
        "mahsulot": x["itemName"], "birlik": x["unit"], "qoldiq": x["currentQty"], "olish_kerak": x["suggestedQty"],
        "qachon": WHEN[x["urgency"]], "qoldiq_necha_kunlik_sotuvga_yetadi": x["daysLeft"],
        "taminotchi": x["supplier"], "taxminiy_summa": x["estimatedCost"],
    } for x in stock["orderSuggestions"]]
    if period == "inventory":
        if not purchase and not expiring:
            raise HTTPException(400, tr("Hozircha sotib olish kerak bo'lgan mahsulot yo'q"))
        return PURCHASE_TASK.format(kind=kind), {
            "sana": str(ai_data.today()), "xarid_royxati": purchase[:40], "mahsulot_soni": len(purchase),
            "bugun_olinadigan_soni": sum(x["qachon"] == "bugun" for x in purchase),
            "xarid_necha_kunga_yetadi": stock["coverDays"], "butun_royxat_summasi": stock["orderTotal"],
            "bugungi_xarid_summasi": sum(x["taxminiy_summa"] or 0 for x in purchase if x["qachon"] == "bugun"),
            "narxi_nomalum_mahsulotlar": [x["mahsulot"] for x in purchase if x["taxminiy_summa"] is None],
            "malumot_kam": ai_data.sales_forecast(db, venue_id)["historyDays"] < 14,
            "muddati_yaqin_yoki_otgan": expiring,
        }

    report, sales = ai_data.smart_report(db, venue_id, period, on), ai_data.sales_forecast(db, venue_id)
    m, c = report["metrics"], report["change"]
    if not m["totalOrders"]:
        raise HTTPException(400, tr("Bu davrda sotuv yo'q, tahlil qilishga ma'lumot yetmaydi"))
    goods = lambda rows: [{
        "mahsulot": p["name"], "sotilgan": p["quantity"], "birlik": p["unit"], "tushum": p["revenue"],
        "foyda": p["profit"] if p["costKnown"] else None, "tushumdagi_ulushi_foiz": p["sharePct"],
    } for p in rows]
    model = sales["model"]
    data = {
        "sana": str(ai_data.today()), "davr": PERIODS[period] if current else f"{report['period']['from']} dan {report['period']['to']} gacha, tugagan davr",
        "tushum": m["totalRevenue"], "sotuvlar_soni": m["totalOrders"], "ortacha_chek": m["avgCheck"],
        "foyda": m["profit"], "foyda_ulushi_foiz": m["marginPct"],
        "ozgarish_foiz_oldingi_davrning_shu_vaqtiga_nisbatan" if current else "ozgarish_foiz_oldingi_davrga_nisbatan": {"tushum": c["revenuePct"], "foyda": c["profitPct"], "sotuvlar_soni": c["ordersPct"]},
        "oylar_kesimida": [{"oy": x["month"], "tushum": x["revenue"], "foyda": x["profit"], "sotuvlar_soni": x["orders"]} for x in report["months"]] or None,
        "eng_kop_sotilgan": goods(report["topProducts"]), "sust_sotilgan": goods(report["slowProducts"]),
        "zarariga_sotilgan": goods(report["lossProducts"]), "30_kunda_sotilmagan": report["unsoldProducts"],
        "tan_narxi_yozilmagan": report["unknownCost"][:15],
        "keyingi_7_kun_prognozi": {
            "tushum": sales["summary"]["totalPredicted"], "oxirgi_7_kunga_nisbatan_foiz": sales["summary"]["growthPct"],
            "sinovdagi_xato_foiz": model["errorPct"],
        } if model else None,
        "xarid_kerak": purchase[:10], "muddati_yaqin_yoki_otgan": expiring[:10],
        "savdo_tarixi_kun": sales["historyDays"], "malumot_kam": sales["historyDays"] < 14,
    }
    if not current:
        # Bular bugungi holat: o'tgan davr hisobotiga aralashmasin
        for key in ("30_kunda_sotilmagan", "keyingi_7_kun_prognozi", "xarid_kerak", "muddati_yaqin_yoki_otgan"):
            del data[key]
    return REPORT_TASK.format(kind=kind), data


def _slot(period: str, on: date | None) -> tuple[date, bool]:
    """Hisobot saqlanadigan kun va davr hali davom etyaptimi. Tugagan davr o'zining oxirgi kunida turadi."""
    if period == "inventory":
        return ai_data.today(), True
    following = ai_data.period_range(period, on)[1]
    current = following > ai_data.today()
    return ai_data.today() if current else following - timedelta(days=1), current


def _written_in() -> str:
    """Hisobot tili. Yangi alifbo uchun o'zbekchasi yozdiriladi va ko'rsatishda harflari almashadi."""
    return current() if current() in ("ru", "en") else "uz"


def _saved_as(period: str) -> str:
    """Har til uchun alohida hisobot saqlanadi; o'zbekchasi avvalgidek davr nomi bilan."""
    return period if _written_in() == "uz" else f"{period}:{_written_in()}"


def _find(db: Session, venue_id: int, period: str, on: date | None):
    return db.scalar(select(models.AiAdvice).where(
        models.AiAdvice.venue_id == venue_id, models.AiAdvice.period == _saved_as(period), models.AiAdvice.day == _slot(period, on)[0],
    ))


def _fresh(row, period: str, on: date | None):
    """Davr tugamasdan yozilgan hisobot tugagan davrning yakuni bo'la olmaydi."""
    day, current = _slot(period, on)
    return row if row and (current or row.created_at.astimezone(ai_data.TZ).date() > day) else None


def _new_latin(value):
    if isinstance(value, dict):
        return {k: v if k in ("kind", "priority", "model") else _new_latin(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_new_latin(v) for v in value]
    return to_new_latin(value) if isinstance(value, str) else value


def _out(row) -> dict:
    report = None
    if row:
        try:
            body = json.loads(row.text)
        except ValueError:  # oldingi versiya oddiy matn saqlagan
            body = {"summary": row.text, "findings": [], "actions": []}
        if current() == "uz-new":
            body = _new_latin(body)
        report = {**body, "createdAt": row.created_at.isoformat(), "canRefresh": not row.text.startswith("{") or now_utc() - row.created_at >= REFRESH_AFTER}
    return {"configured": bool(gemini.api_key()), "report": report}


@router.get("/api/venues/{venueId}/ai/advice", tags=["ai"], summary="Bugungi AI hisobot")
def get_advice(
    venueId: int,
    period: str = Query("daily", pattern=KINDS),
    on: date | None = Query(None, description="Davr ichidagi istalgan kun; berilmasa joriy davr"),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_ai(venueId, db, user)
    check_day(on)
    return _out(_fresh(_find(db, venueId, period, on), period, on))


@router.post("/api/venues/{venueId}/ai/advice", tags=["ai"], summary="AI hisobot yozdirish")
def create_advice(
    venueId: int,
    period: str = Query("daily", pattern=KINDS),
    on: date | None = Query(None, description="Davr ichidagi istalgan kun; berilmasa joriy davr"),
    db: Session = Depends(get_db),
    user: schemas.User = Depends(auth.get_current_user),
):
    require_ai(venueId, db, user)
    check_day(on)
    row = _fresh(_find(db, venueId, period, on), period, on)
    # Eski ko'rinishdagi (oddiy matn) hisobotni darhol yangilash mumkin
    if row and row.text.startswith("{") and now_utc() - row.created_at < REFRESH_AFTER:
        return _out(row)
    task, data = _request(db, venueId, period, on)
    db.commit()  # AI javobini kutish paytida tranzaksiya ochiq turmasin
    try:
        text = json.dumps(ai_report.write(task, data, _written_in()), ensure_ascii=False)
    except gemini.AiError as e:
        raise HTTPException(e.status, tr(e.message))

    row = _find(db, venueId, period, on)
    if not row:
        row = models.AiAdvice(venue_id=venueId, period=_saved_as(period), day=_slot(period, on)[0])
        db.add(row)
    row.text, row.created_at = text, now_utc()
    try:
        db.commit()
    except IntegrityError:  # ayni paytda ikkinchi so'rov yozib ulgurdi
        db.rollback()
        row = _find(db, venueId, period, on)
    return _out(row)
