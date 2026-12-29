"""Router: Staff"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..i18n import tr
from .. import auth, models, schemas, subscription
from ..paging import Page
from ..routing import APIRouter
from ..db import get_db
from ..helpers import login_phone, require_venue_access, require_manager

router = APIRouter(tags=["Staff"])

HORECA_STAFF_ROLES = ("admin", "kassir", "waiter", "oshpaz", "dastavkachi")
RETAIL_STAFF_ROLES = ("shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker")
STAFF_ROLES = HORECA_STAFF_ROLES + RETAIL_STAFF_ROLES

ROLE_LABELS = {  # i18n
    "admin": "Admin",
    "kassir": "Kassir",
    "waiter": "Afitsiant",
    "oshpaz": "Oshpaz",
    "dastavkachi": "Kuryer",
    "shop_admin": "Admin",
    "shop_kassir": "Kassir",
    "warehouse_manager": "Ombor mudiri",
    "warehouse_delivery": "Kuryer",
    "shop_worker": "Ishchi",
}


@router.get("/api/venues/{venueId}/roles", response_model=list[schemas.RoleOption], tags=["staff"],
    summary="Korxona rollari ro'yxati",
    description="Korxona yo'nalishiga (horeca/retail) mos keluvchi rollar ro'yxatini qaytaradi. HoReCa: admin, kassir, waiter, oshpaz, dastavkachi. Retail: shop_admin, shop_kassir, warehouse_manager, warehouse_delivery, shop_worker.",
)
async def get_venue_roles(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venueId)
    venue = db.get(models.Venue, venueId)
    vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    roles = RETAIL_STAFF_ROLES if vertical == "retail" else HORECA_STAFF_ROLES
    return [{"value": r, "label": tr(ROLE_LABELS.get(r, r))} for r in roles]


@router.get("/api/venues/{venueId}/users", response_model=list[schemas.WaiterUser], tags=["staff"],
    summary="Korxona foydalanuvchilari",
    description="Berilgan korxonadagi barcha hodimlar ro'yxatini qaytaradi (owner bundan mustasno). Admin yoki owner roli kerak.",
)
async def list_venue_users(
    venueId: int,
    page: Page = Depends(),
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.WaiterUser]:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    users = page.rows(db,
        select(models.User)
        .where(
            models.User.venue_id == venueId,
            models.User.role != "owner",
            models.User.role.in_(allowed_roles),
        )
        .order_by(models.User.id.asc())
    )
    return [
        schemas.WaiterUser(
            id=u.id, name=u.name, phone=u.phone,
            role=u.role, venueId=u.venue_id, salary=u.salary, createdAt=u.created_at,
        )
        for u in users
    ]


@router.post("/api/venues/{venueId}/users", response_model=schemas.WaiterUser, status_code=status.HTTP_201_CREATED, tags=["staff"],
    summary="Yangi hodim qo'shish",
    description="Korxonaga yangi hodim (waiter, kassir, oshpaz va h.k.) qo'shish. Telefon raqam va parol bilan hisob yaratiladi. Rol korxona yo'nalishiga mos bo'lishi kerak.",
)
async def create_venue_user(
    venueId: int,
    payload: schemas.UserInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.WaiterUser:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    if payload.role and payload.role not in allowed_roles:
        raise HTTPException(status_code=422, detail=tr("Bu yo'nalish uchun noto'g'ri rol: {0}", payload.role))
    phone = login_phone(db, payload.phone)
    role = payload.role or ("shop_kassir" if venue_vertical == "retail" else "waiter")
    if role not in subscription.MANAGERS:
        subscription.require_room(db, venueId, "staff")
    hashed = auth.hash_password(payload.password)
    u = models.User(
        password_hash=hashed,
        role=role, venue_id=venueId,
        name=payload.name, phone=phone,
        salary=getattr(payload, "salary", None),
    )
    db.add(u)
    db.flush()
    db.commit()
    db.refresh(u)
    return schemas.WaiterUser(
        id=u.id, name=u.name, phone=u.phone,
        role=u.role, venueId=u.venue_id, salary=u.salary, createdAt=u.created_at,
    )


@router.delete("/api/venues/{venueId}/users/{userId}", status_code=status.HTTP_204_NO_CONTENT, tags=["staff"],
    summary="Hodimni o'chirish",
    description="Korxonadan hodimni o'chirish. Admin yoki owner roli kerak.",
)
async def delete_venue_user(
    venueId: int,
    userId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
):
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    u = db.get(models.User, userId)
    if not u or u.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Foydalanuvchi topilmadi"))
    db.delete(u)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/api/venues/{venueId}/users/{userId}", response_model=schemas.WaiterUser, tags=["staff"],
    summary="Hodim ma'lumotlarini yangilash",
    description="Hodimning ismi, telefoni, roli yoki parolini yangilash. Admin yoki owner roli kerak.",
)
async def update_venue_user(
    venueId: int,
    userId: int,
    payload: schemas.UpdateWaiterInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.WaiterUser:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    u = db.get(models.User, userId)
    if not u or u.venue_id != venueId:
        raise HTTPException(status_code=404, detail=tr("Foydalanuvchi topilmadi"))
    if payload.name is not None:
        u.name = payload.name
    if payload.phone is not None:
        u.phone = login_phone(db, payload.phone, u.id)
    if payload.role is not None:
        venue = db.get(models.Venue, venueId)
        venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
        allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
        if payload.role not in allowed_roles:
            raise HTTPException(status_code=422, detail=tr("Bu yo'nalish uchun noto'g'ri rol: {0}", payload.role))
        u.role = payload.role
    if payload.password is not None:
        u.password_hash = auth.hash_password(payload.password)
    if payload.salary is not None:
        u.salary = payload.salary
    db.flush()
    db.commit()
    db.refresh(u)
    return schemas.WaiterUser(
        id=u.id, name=u.name, phone=u.phone,
        role=u.role, venueId=u.venue_id, salary=u.salary, createdAt=u.created_at,
    )


@router.get(
    "/api/venues/{venueId}/waiters",
    response_model=list[schemas.WaiterUser],
    tags=["staff"],
    summary="Hodimlar ro'yxati (eski endpoint)",
    description="Korxonadagi hodimlar ro'yxati. list_venue_users bilan bir xil funksionallik.",
)
async def list_staff(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.WaiterUser]:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    staff = db.scalars(
        select(models.User)
        .where(models.User.venue_id == venueId, models.User.role.in_(allowed_roles))
        .order_by(models.User.id.asc())
    ).all()
    return [
        schemas.WaiterUser(
            id=w.id,
            name=w.name,
            phone=w.phone,
            role=w.role,
            venueId=w.venue_id,
            createdAt=w.created_at,
        )
        for w in staff
    ]


@router.post(
    "/api/venues/{venueId}/waiters",
    response_model=schemas.WaiterUser,
    status_code=status.HTTP_201_CREATED,
    tags=["staff"],
    summary="Hodim yaratish (eski endpoint)",
    description="Yangi hodim qo'shish. create_venue_user bilan bir xil.",
)
async def create_staff(
    venueId: int,
    payload: schemas.CreateWaiterInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.WaiterUser:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    phone = login_phone(db, payload.phone)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    role = payload.role or ("shop_kassir" if venue_vertical == "retail" else "waiter")
    if role not in allowed_roles:
        raise HTTPException(status_code=422, detail=tr("Bu yo'nalish uchun noto'g'ri rol: {0}. Ruxsat etilgan: {1}", role, ', '.join(allowed_roles)))
    if role not in subscription.MANAGERS:
        subscription.require_room(db, venueId, "staff")
    w = models.User(
        password_hash=auth.hash_password(payload.password),
        name=payload.name,
        phone=phone,
        role=role,
        venue_id=venueId,
    )
    db.add(w)
    db.flush()
    db.refresh(w)
    return schemas.WaiterUser(id=w.id, name=w.name, phone=w.phone, role=w.role, venueId=w.venue_id, createdAt=w.created_at)


@router.put(
    "/api/venues/{venueId}/waiters/{waiterId}",
    response_model=schemas.WaiterUser,
    tags=["staff"],
    summary="Hodim ma'lumotlarini yangilash",
    description="Hodimning ismi, telefoni, roli yoki parolini yangilash. Admin yoki owner roli kerak.",
)
async def update_staff(
    venueId: int,
    waiterId: int,
    payload: schemas.UpdateWaiterInput,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> schemas.WaiterUser:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    w = db.get(models.User, waiterId)
    if not w or w.venue_id != venueId or w.role not in STAFF_ROLES:
        raise HTTPException(status_code=404, detail=tr("Hodim topilmadi"))
    if payload.password is not None:
        w.password_hash = auth.hash_password(payload.password)
    if payload.name is not None:
        w.name = payload.name
    if payload.phone is not None:
        w.phone = login_phone(db, payload.phone, w.id)
    if payload.role is not None:
        venue = db.get(models.Venue, venueId)
        if payload.role not in (RETAIL_STAFF_ROLES if venue and venue.vertical == "retail" else HORECA_STAFF_ROLES):
            raise HTTPException(status_code=422, detail=tr("Bunday rol yo'q"))
        w.role = payload.role
    db.flush()
    db.refresh(w)
    return schemas.WaiterUser(id=w.id, name=w.name, phone=w.phone, role=w.role, venueId=w.venue_id, createdAt=w.created_at)


@router.delete(
    "/api/venues/{venueId}/waiters/{waiterId}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["staff"],
    summary="Hodimni o'chirish (eski endpoint)",
    description="Hodimni korxonadan o'chirish.",
)
async def delete_staff(
    venueId: int,
    waiterId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> Response:
    require_venue_access(current_user, venueId)
    require_manager(current_user)
    w = db.get(models.User, waiterId)
    if not w or w.venue_id != venueId or w.role not in STAFF_ROLES:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(w)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Open Orders (waiter/admin/owner within venue) ---

