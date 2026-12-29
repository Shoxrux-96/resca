"""Router: Rooms, Tables & Bookings"""
from __future__ import annotations

from datetime import date, datetime


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import (
    LOCAL_TZ,
    local_day_range,
    clean_phone,
    require_venue_access,
    room_to_schema,
    table_to_schema,
    booking_to_schema,
)

router = APIRouter(tags=["Rooms, Tables & Bookings"])


@router.get(
    "/api/venues/{venueId}/rooms",
    response_model=list[schemas.Room],
    tags=["rooms"],
    summary="Xonalar ro'yxati",
    description="Korxonadagi barcha xonalar (zal, veranda, VIP va h.k.) ro'yxati.",
)
async def list_rooms(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Room]:
    require_venue_access(current_user, venueId)
    rooms = db.scalars(select(models.Room).where(models.Room.venue_id == venueId)).all()
    return [room_to_schema(r) for r in rooms]


@router.post(
    "/api/venues/{venueId}/rooms",
    response_model=schemas.Room,
    status_code=status.HTTP_201_CREATED,
    tags=["rooms"],
    summary="Yangi xona yaratish",
    description="Korxonaga yangi xona (zal) qo'shish.",
)
async def create_room(
    venueId: int,
    payload: schemas.RoomInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Room:
    require_venue_access(current_user, venueId)
    r = models.Room(
        venue_id=venueId,
        name=payload.name,
        description=payload.description,
        is_active=True,
    )
    db.add(r)
    db.flush()
    db.refresh(r)
    return room_to_schema(r)


@router.patch(
    "/api/venues/{venueId}/rooms/{id}",
    response_model=schemas.Room,
    tags=["rooms"],
    summary="Xonani yangilash",
    description="Xona nomi, tavsifi yoki faollik holatini yangilash.",
)
async def update_room(
    venueId: int,
    id: int,
    payload: schemas.RoomUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Room:
    require_venue_access(current_user, venueId)
    r = db.get(models.Room, id)
    if not r or r.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Xona topilmadi"))
    patch = payload.model_dump(exclude_unset=True)
    if "isActive" in patch:
        patch["is_active"] = patch.pop("isActive")
    for k, val in patch.items():
        setattr(r, k, val)
    db.add(r)
    db.flush()
    db.refresh(r)
    return room_to_schema(r)


@router.delete(
    "/api/venues/{venueId}/rooms/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["rooms"],
    summary="Xonani o'chirish",
    description="Xonani bazadan o'chirish.",
)
async def delete_room(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    r = db.get(models.Room, id)
    if not r or r.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(r)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/api/venues/{venueId}/tables",
    response_model=list[schemas.Table],
    tags=["rooms"],
    summary="Stollar ro'yxati",
    description="Korxonadagi barcha stollar ro'yxati: raqam, nomi, sig'imi, xona, faollik holati.",
)
async def list_tables(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.Table]:
    require_venue_access(current_user, venueId)
    tables = db.scalars(select(models.Table).where(models.Table.venue_id == venueId)).all()
    return [table_to_schema(t) for t in tables]


@router.get(
    "/api/venues/{venueId}/occupied-tables",
    response_model=list[int],
    tags=["rooms"],
    summary="Band stollar",
    description="Hozirda band bo'lgan (ochiq buyurtma bor) stollar ro'yxati. `waiting=true`: kassada to'lov kutayotganlari ham.",
)
async def list_occupied_tables(
    venueId: int,
    waiting: bool = False,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[int]:
    """Band (egallangan) stollar IDlari ro'yxati: hali afitsiant yopmagan buyurtmalar bo'lgan stollar."""
    require_venue_access(current_user, venueId)
    rows = db.execute(
        select(models.Order.table_id).where(
            models.Order.venue_id == venueId,
            *([] if waiting else [models.Order.waiter_closed == False]),
            models.Order.status.in_(["open", "preparing", "ready"]),
            models.Order.table_id.isnot(None),
        ).distinct()
    ).all()
    return [r[0] for r in rows if r[0] is not None]


@router.post(
    "/api/venues/{venueId}/tables",
    response_model=schemas.Table,
    status_code=status.HTTP_201_CREATED,
    tags=["rooms"],
    summary="Yangi stol qo'shish",
    description="Korxonaga yangi stol qo'shish: raqam, nom, sig'im, xona.",
)
async def create_table(
    venueId: int,
    payload: schemas.TableInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Table:
    require_venue_access(current_user, venueId)
    t = models.Table(
        venue_id=venueId,
        room_id=payload.roomId,
        number=payload.number,
        name=payload.name,
        capacity=payload.capacity,
        is_active=True,
    )
    db.add(t)
    db.flush()
    db.refresh(t)
    return table_to_schema(t)


@router.patch(
    "/api/venues/{venueId}/tables/{id}",
    response_model=schemas.Table,
    tags=["rooms"],
    summary="Stolni yangilash",
    description="Stol nomi, sig'imi yoki faollik holatini yangilash.",
)
async def update_table(
    venueId: int,
    id: int,
    payload: schemas.TableUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.Table:
    require_venue_access(current_user, venueId)
    t = db.get(models.Table, id)
    if not t or t.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Stol topilmadi"))
    patch = payload.model_dump(exclude_unset=True)
    if "isActive" in patch:
        patch["is_active"] = patch.pop("isActive")
    for k, val in patch.items():
        setattr(t, k, val)
    db.add(t)
    db.flush()
    db.refresh(t)
    return table_to_schema(t)


@router.delete(
    "/api/venues/{venueId}/tables/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["rooms"],
    summary="Stolni o'chirish",
    description="Stolni bazadan o'chirish.",
)
async def delete_table(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    t = db.get(models.Table, id)
    if not t or t.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(t)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/api/venues/{venueId}/room-bookings",
    response_model=list[schemas.RoomBooking],
    tags=["rooms"],
    summary="Bron qilishlar ro'yxati",
    description="Korxonadagi barcha xona/stol bronlari. Sana bo'yicha filtrlash mumkin.",
)
async def list_room_bookings(
    venueId: int,
    dateFrom: date | None = None,
    dateTo: date | None = None,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.RoomBooking]:
    require_venue_access(current_user, venueId)
    q = (
        select(models.RoomBooking)
        .where(models.RoomBooking.venue_id == venueId)
        .order_by(models.RoomBooking.start_at.asc(), models.RoomBooking.id.desc())
    )
    if dateFrom:
        q = q.where(models.RoomBooking.start_at >= local_day_range(dateFrom)[0])
    if dateTo:
        q = q.where(models.RoomBooking.start_at < local_day_range(dateTo)[1])
    bookings = page.rows(db, q)
    return [booking_to_schema(b) for b in bookings]


def _require_free(db: Session, venue_id: int, room_id: int, table_id: int | None, start: datetime, end: datetime, booking_id: int = 0) -> None:
    """Stol broni shu stol va butun xona bronlariga, xona broni esa shu xonadagi hamma bronga to'qnash kelmasin."""
    b = models.RoomBooking
    db.get(models.Room, room_id, with_for_update=True)  # ikki kassir bir vaqtda bitta joyni band qilmasin
    where = [b.venue_id == venue_id, b.room_id == room_id, b.status == "active", b.start_at < end, b.end_at > start, b.id != booking_id]
    if table_id:
        where.append(or_(b.table_id == table_id, b.table_id.is_(None)))
    taken = db.scalar(select(b).where(*where).order_by(b.start_at).limit(1))
    if taken:
        when = [t.astimezone(LOCAL_TZ).strftime("%d.%m.%Y %H:%M") for t in (taken.start_at, taken.end_at)]
        raise HTTPException(409, tr("Bu vaqtda joy band: {0} dan {1} gacha ({2})", *when, taken.customer_name))


@router.post(
    "/api/venues/{venueId}/room-bookings",
    response_model=schemas.RoomBooking,
    status_code=status.HTTP_201_CREATED,
    tags=["rooms"],
    summary="Yangi bron yaratish",
    description="Xona yoki stolni ma'lum vaqtga bron qilish. Mijoz ismi, telefoni, boshlanish va tugash vaqti kiritiladi.",
)
async def create_room_booking(
    venueId: int,
    payload: schemas.RoomBookingInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.RoomBooking:
    require_venue_access(current_user, venueId)
    if payload.endAt <= payload.startAt:
        raise HTTPException(status_code=422, detail=tr("Tugash vaqti boshlanishidan keyin bo'lsin"))
    room = db.get(models.Room, payload.roomId)
    if not room or room.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Xona topilmadi"))
    if payload.tableId:
        table = db.get(models.Table, payload.tableId)
        if not table or table.venue_id != venueId:
            raise HTTPException(status_code=404, detail=tr("Stol topilmadi"))
        if table.room_id and table.room_id != payload.roomId:
            raise HTTPException(status_code=422, detail=tr("Stol tanlangan xonada emas"))

    _require_free(db, venueId, payload.roomId, payload.tableId, payload.startAt, payload.endAt)

    b = models.RoomBooking(
        venue_id=venueId,
        room_id=payload.roomId,
        table_id=payload.tableId,
        customer_name=payload.customerName.strip(),
        customer_phone=clean_phone(payload.customerPhone),
        start_at=payload.startAt,
        end_at=payload.endAt,
        notes=payload.notes,
        status="active",
    )
    db.add(b)
    db.flush()
    db.refresh(b)
    return booking_to_schema(b)


@router.patch(
    "/api/venues/{venueId}/room-bookings/{id}",
    response_model=schemas.RoomBooking,
    tags=["rooms"],
    summary="Bronni yangilash",
    description="Bron vaqtini, holatini yoki izohini yangilash.",
)
async def update_room_booking(
    venueId: int,
    id: int,
    payload: schemas.RoomBookingUpdate,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.RoomBooking:
    require_venue_access(current_user, venueId)
    b = db.get(models.RoomBooking, id)
    if not b or b.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Bron topilmadi"))

    patch = payload.model_dump(exclude_unset=True)
    if "customerName" in patch and patch["customerName"] is not None:
        patch["customer_name"] = patch.pop("customerName").strip()
    if "customerPhone" in patch:
        patch["customer_phone"] = clean_phone(patch.pop("customerPhone"))
    if "startAt" in patch:
        patch["start_at"] = patch.pop("startAt")
    if "endAt" in patch:
        patch["end_at"] = patch.pop("endAt")
    for k, val in patch.items():
        setattr(b, k, val)
    if b.end_at <= b.start_at:
        raise HTTPException(status_code=422, detail=tr("Tugash vaqti boshlanishidan keyin bo'lsin"))
    if b.status == "active" and {"start_at", "end_at", "status"} & patch.keys():
        _require_free(db, venueId, b.room_id, b.table_id, b.start_at, b.end_at, b.id)
    db.add(b)
    db.flush()
    db.refresh(b)
    return booking_to_schema(b)


@router.delete(
    "/api/venues/{venueId}/room-bookings/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["rooms"],
    summary="Bronni bekor qilish",
    description="Bronni o'chirish.",
)
async def delete_room_booking(
    venueId: int,
    id: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    b = db.get(models.RoomBooking, id)
    if not b or b.venue_id != venueId:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(b)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

