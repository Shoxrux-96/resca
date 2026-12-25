from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from .db import get_db
from .settings import settings
from . import models, permissions, schemas


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return pwd_context.verify(password, password_hash)


def create_access_token(*, sub: str, user_id: int, role: str, venue_id: int | None) -> str:
    now = datetime.now(tz=timezone.utc)
    exp = now + timedelta(minutes=settings.JWT_EXPIRES_MINUTES)
    payload: dict[str, Any] = {
        "sub": sub,
        "uid": user_id,
        "role": role,
        "venueId": venue_id,
        "iat": int(now.timestamp()),
        "exp": exp,
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALG)


def decode_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALG])


def _load_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> schemas.User:
    if not creds:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    try:
        payload = decode_token(creds.credentials)
        uid = int(payload["uid"])
    except (JWTError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    from . import cache  # cache modellarni, ular esa bazani yuklaydi

    key, saved = cache.get_user(uid)
    if saved:
        return schemas.User.model_validate_json(saved)

    user = db.get(models.User, uid)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    venue_name: str | None = None
    if user.venue_id:
        venue = db.get(models.Venue, user.venue_id)
        venue_name = venue.name if venue else None

    result = schemas.User(
        id=user.id,
        username=user.username,
        name=user.name,
        phone=user.phone,
        role=user.role,  # type: ignore[arg-type]
        venueId=user.venue_id,
        venueName=venue_name,
        createdAt=user.created_at,
    )
    cache.put_user(key, result.model_dump_json())
    return result


def get_current_user(request: Request, user: schemas.User = Depends(_load_user)) -> schemas.User:
    permissions.check(user.role, request.method, request.url.path)
    return user


def require_role(*roles: str):
    def _dep(current_user: schemas.User = Depends(get_current_user)) -> schemas.User:
        if current_user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
        return current_user

    return _dep

