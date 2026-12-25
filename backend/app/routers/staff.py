"""Router: Staff"""
from __future__ import annotations


from fastapi import Depends, HTTPException, status, Response
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .. import auth, models, schemas
from ..routing import APIRouter
from ..db import get_db
from ..helpers import clean_phone, phone_owner, require_venue_access, require_admin_or_owner

router = APIRouter(tags=["Staff"])

HORECA_STAFF_ROLES = ("admin", "kassir", "waiter", "oshpaz", "dastavkachi")
RETAIL_STAFF_ROLES = ("shop_admin", "shop_kassir", "warehouse_manager", "warehouse_delivery", "shop_worker")
STAFF_ROLES = HORECA_STAFF_ROLES + RETAIL_STAFF_ROLES

ROLE_LABELS = {
    "admin": "Administrator",
    "kassir": "Kassir",
    "waiter": "Afitsiant",
    "oshpaz": "Oshpaz",
    "dastavkachi": "Dastavkachi",
    "shop_admin": "Do\'kon Admin",
    "shop_kassir": "Kassir",
    "warehouse_manager": "Ombor mudiri",
    "warehouse_delivery": "Do\'kon dastavkachisi",
    "shop_worker": "Ishchi",
}


@router.get("/api/venues/{venueId}/roles", tags=["staff"],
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
    return [{"value": r, "label": ROLE_LABELS.get(r, r)} for r in roles]


@router.get("/api/venues/{venueId}/users", response_model=list[schemas.WaiterUser], tags=["staff"],
    summary="Korxona foydalanuvchilari",
    description="Berilgan korxonadagi barcha hodimlar ro'yxatini qaytaradi (owner bundan mustasno). Admin yoki owner roli kerak.",
)
async def list_venue_users(
    venueId: int,
    db: Session = Depends(get_db),
    current_user: schemas.User = Depends(auth.get_current_user),
) -> list[schemas.WaiterUser]:
    require_venue_access(current_user, venueId)
    require_admin_or_owner(current_user)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    users = db.scalars(
        select(models.User)
        .where(
            models.User.venue_id == venueId,
            models.User.role != "owner",
            models.User.role.in_(allowed_roles),
        )
        .order_by(models.User.id.asc())
    ).all()
    return [
        schemas.WaiterUser(
            id=u.id, username=u.username, name=u.name, phone=u.phone,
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
    require_admin_or_owner(current_user)
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    if payload.role and payload.role not in allowed_roles:
        raise HTTPException(status_code=422, detail=f"Bu yo'nalish uchun noto'g'ri rol: {payload.role}")
    phone = clean_phone(payload.phone)
    if phone:
        existing = phone_owner(db, phone)
        if existing:
            raise HTTPException(status_code=400, detail="Bu telefon raqam allaqachon ro'yxatdan o'tgan")
    role = payload.role or ("shop_kassir" if venue_vertical == "retail" else "waiter")
    username = payload.username if payload.username else (phone or f"user_{venueId}_{role}")
    existing_uname = db.scalar(select(models.User).where(models.User.username == username))
    if existing_uname:
        username = f"{username}_{db.scalar(select(func.count()).select_from(models.User)) + 1}"
    hashed = auth.hash_password(payload.password)
    u = models.User(
        username=username, password_hash=hashed,
        role=role, venue_id=venueId,
        name=payload.name, phone=phone,
        salary=getattr(payload, "salary", None),
    )
    db.add(u)
    db.flush()
    db.commit()
    db.refresh(u)
    return schemas.WaiterUser(
        id=u.id, username=u.username, name=u.name, phone=u.phone,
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
    require_admin_or_owner(current_user)
    u = db.get(models.User, userId)
    if not u or u.venue_id != venueId:
        raise HTTPException(status_code=404, detail="User not found")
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
    require_admin_or_owner(current_user)
    u = db.get(models.User, userId)
    if not u or u.venue_id != venueId:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.name is not None:
        u.name = payload.name
    if payload.phone is not None:
        phone = clean_phone(payload.phone)
        if phone and phone_owner(db, phone, u.id):
            raise HTTPException(status_code=400, detail="Bu telefon raqam allaqachon ro'yxatdan o'tgan")
        u.phone = phone
    if payload.role is not None:
        venue = db.get(models.Venue, venueId)
        venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
        allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
        if payload.role not in allowed_roles:
            raise HTTPException(status_code=422, detail=f"Bu yo'nalish uchun noto'g'ri rol: {payload.role}")
        u.role = payload.role
    if payload.password is not None:
        u.password_hash = auth.hash_password(payload.password)
    if payload.username is not None:
        existing = db.scalar(select(models.User).where(models.User.username == payload.username, models.User.id != userId))
        if existing:
            raise HTTPException(status_code=409, detail="Username already exists")
        u.username = payload.username
    if payload.salary is not None:
        u.salary = payload.salary
    db.flush()
    db.commit()
    db.refresh(u)
    return schemas.WaiterUser(
        id=u.id, username=u.username, name=u.name, phone=u.phone,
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
    require_admin_or_owner(current_user)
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
            username=w.username,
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
    require_admin_or_owner(current_user)
    phone = clean_phone(payload.phone)
    if phone:
        existing_phone = phone_owner(db, phone)
        if existing_phone:
            raise HTTPException(status_code=409, detail="Bu telefon raqam allaqachon ro'yxatdan o'tgan")
    username = payload.username if payload.username else (phone or f"staff_{venueId}")
    existing = db.scalar(select(models.User).where(models.User.username == username))
    if existing:
        username = f"{username}_{db.scalar(select(func.count()).select_from(models.User)) + 1}"
    venue = db.get(models.Venue, venueId)
    venue_vertical = getattr(venue, "vertical", "horeca") if venue else "horeca"
    allowed_roles = RETAIL_STAFF_ROLES if venue_vertical == "retail" else HORECA_STAFF_ROLES
    role = payload.role or ("shop_kassir" if venue_vertical == "retail" else "waiter")
    if role not in allowed_roles:
        raise HTTPException(status_code=422, detail=f"Bu yo'nalish uchun noto'g'ri rol: {role}. Ruxsat etilgan: {', '.join(allowed_roles)}")
    w = models.User(
        username=username,
        password_hash=auth.hash_password(payload.password),
        name=payload.name,
        phone=phone,
        role=role,
        venue_id=venueId,
    )
    db.add(w)
    db.flush()
    db.refresh(w)
    return schemas.WaiterUser(id=w.id, username=w.username, name=w.name, phone=w.phone, role=w.role, venueId=w.venue_id, createdAt=w.created_at)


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
    require_admin_or_owner(current_user)
    w = db.get(models.User, waiterId)
    if not w or w.venue_id != venueId or w.role not in STAFF_ROLES:
        raise HTTPException(status_code=404, detail="Staff not found")
    if payload.username is not None:
        existing = db.scalar(select(models.User).where(models.User.username == payload.username, models.User.id != waiterId))
        if existing:
            raise HTTPException(status_code=409, detail="Username already exists")
        w.username = payload.username
    if payload.password is not None:
        w.password_hash = auth.hash_password(payload.password)
    if payload.name is not None:
        w.name = payload.name
    if payload.phone is not None:
        phone = clean_phone(payload.phone)
        if phone and phone_owner(db, phone, w.id):
            raise HTTPException(status_code=400, detail="Bu telefon raqam allaqachon ro'yxatdan o'tgan")
        w.phone = phone
    if payload.role is not None:
        if payload.role not in STAFF_ROLES:
            raise HTTPException(status_code=422, detail=f"Invalid staff role: {payload.role}")
        w.role = payload.role
    db.flush()
    db.refresh(w)
    return schemas.WaiterUser(id=w.id, username=w.username, name=w.name, phone=w.phone, role=w.role, venueId=w.venue_id, createdAt=w.created_at)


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
    require_admin_or_owner(current_user)
    w = db.get(models.User, waiterId)
    if not w or w.venue_id != venueId or w.role not in STAFF_ROLES:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.delete(w)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Open Orders (waiter/admin/owner within venue) ---

