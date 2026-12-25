"""Router: Rooms, Tables & Bookings"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import (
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
        raise HTTPException(status_code=404, detail="Room not found")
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
    description="Hozirda band bo'lgan (ochiq buyurtma bor) stollar ro'yxati.",
)
async def list_occupied_tables(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[int]:
    """Band (egallangan) stollar IDlari ro'yxati: hali afitsiant yopmagan buyurtmalar bo'lgan stollar."""
    require_venue_access(current_user, venueId)
    rows = db.execute(
        select(models.Order.table_id).where(
            models.Order.venue_id == venueId,
            models.Order.waiter_closed == False,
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
        raise HTTPException(status_code=404, detail="Table not found")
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
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.RoomBooking]:
    require_venue_access(current_user, venueId)
    bookings = db.scalars(
        select(models.RoomBooking)
        .where(models.RoomBooking.venue_id == venueId)
        .order_by(models.RoomBooking.start_at.asc(), models.RoomBooking.id.desc())
    ).all()
    return [booking_to_schema(b) for b in bookings]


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
        raise HTTPException(status_code=422, detail="endAt must be after startAt")
    room = db.get(models.Room, payload.roomId)
    if not room or room.venue_id != venueId:
        raise HTTPException(status_code=404, detail="Room not found")
    if payload.tableId:
        table = db.get(models.Table, payload.tableId)
        if not table or table.venue_id != venueId:
            raise HTTPException(status_code=404, detail="Table not found")
        if table.room_id and table.room_id != payload.roomId:
            raise HTTPException(status_code=422, detail="Table does not belong to selected room")

    # Check for overlapping active booking on same table/room
    overlap_conditions = [
        models.RoomBooking.venue_id == venueId,
        models.RoomBooking.status == "active",
        models.RoomBooking.start_at < payload.endAt,
        models.RoomBooking.end_at > payload.startAt,
    ]
    if payload.tableId:
        # Check table-level overlap
        overlap_conditions.append(models.RoomBooking.table_id == payload.tableId)
        overlap = db.scalar(select(models.RoomBooking).where(*overlap_conditions).limit(1))
        if overlap:
            raise HTTPException(
                status_code=409,
                detail=f"Bu stol/xona ga {overlap.start_at.isoformat()}-{overlap.end_at.isoformat()} oralig'ida bron mavjud ({overlap.customer_name})",
            )
        # Also check room-level booking on this table's room
        table = db.get(models.Table, payload.tableId)
        if table and table.room_id:
            room_overlap = db.scalar(
                select(models.RoomBooking)
                .where(
                    models.RoomBooking.venue_id == venueId,
                    models.RoomBooking.room_id == payload.roomId,
                    models.RoomBooking.table_id.is_(None),
                    models.RoomBooking.status == "active",
                    models.RoomBooking.start_at < payload.endAt,
                    models.RoomBooking.end_at > payload.startAt,
                )
                .limit(1)
            )
            if room_overlap:
                raise HTTPException(
                    status_code=409,
                    detail=f"Bu xona (#{payload.roomId}) ga bron qilingan ({room_overlap.customer_name})",
                )
    else:
        # Room-level booking: check any active booking in the room (table-level or room-level)
        overlap = db.scalar(select(models.RoomBooking).where(*overlap_conditions).limit(1))
        if overlap:
            raise HTTPException(
                status_code=409,
                detail=f"Bu xona (#{payload.roomId}) ga {overlap.start_at.isoformat()}-{overlap.end_at.isoformat()} oralig'ida bron mavjud ({overlap.customer_name})",
            )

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
        raise HTTPException(status_code=404, detail="Booking not found")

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
        raise HTTPException(status_code=422, detail="endAt must be after startAt")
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

