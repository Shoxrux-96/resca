from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from .i18n import tr
from .db import get_db
from .settings import settings
from . import models, permissions, schemas, subscription


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return pwd_context.verify(password, password_hash)


def create_access_token(user: models.User) -> str:
    now = datetime.now(tz=timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(user.id),
        "uid": user.id,
        "role": user.role,
        "venueId": user.venue_id,
        "ver": user.token_version,
        "iat": int(now.timestamp()),
        "exp": now + timedelta(minutes=settings.JWT_EXPIRES_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALG)


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALG])


def token_version(payload: dict[str, Any]) -> int:
    return int(payload.get("ver", 0))  # bu qoida qo'shilishidan oldin berilgan tokenlarda yo'q


class CachedUser(schemas.User):
    tokenVersion: int = 0


def user_schema(db: Session, user: models.User) -> schemas.User:
    venue = db.get(models.Venue, user.venue_id) if user.venue_id else None
    return schemas.User(
        id=user.id,
        name=user.name,
        phone=user.phone,
        role=user.role,  # type: ignore[arg-type]
        venueId=user.venue_id,
        venueName=venue.name if venue else None,
        createdAt=user.created_at,
        language=user.language,
    )


def session_for(db: Session, user: models.User) -> schemas.AuthResponse:
    return schemas.AuthResponse(user=user_schema(db, user), token=create_access_token(user))


def user_by_token(token: str, db: Session) -> schemas.User | None:
    """Token egasi. Token noto'g'ri, eskirgan yoki egasi o'chirilgan bo'lsa None."""
    try:
        payload = decode_token(token)
        uid, version = int(payload["uid"]), token_version(payload)
    except (JWTError, KeyError, ValueError, TypeError):
        return None

    from . import cache  # cache modellarni, ular esa bazani yuklaydi

    key, saved = cache.get_user(uid)
    if saved:
        found = CachedUser.model_validate_json(saved)
    else:
        user = db.get(models.User, uid)
        if not user:
            return None
        found = CachedUser(**user_schema(db, user).model_dump(), tokenVersion=user.token_version)
        cache.put_user(key, found.model_dump_json())
    return schemas.User(**found.model_dump(exclude={"tokenVersion"})) if found.tokenVersion == version else None


def _load_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> schemas.User:
    if not creds:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=tr("Tizimga kiring"))
    user = user_by_token(creds.credentials, db)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=tr("Kirish muddati tugagan. Qaytadan kiring"))
    return user


def get_current_user(request: Request, user: schemas.User = Depends(_load_user), db: Session = Depends(get_db)) -> schemas.User:
    permissions.check(user.role, request.method, request.url.path)
    subscription.check(db, user, request.method, request.url.path)
    return user


def require_role(*roles: str):
    def _dep(current_user: schemas.User = Depends(get_current_user)) -> schemas.User:
        if current_user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=tr("Bu amal uchun sizda ruxsat yo'q"))
        return current_user

    return _dep

