from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import (
    Event,
    EventMember,
    LoginAttempt,
    User,
    UserRole,
    UserSession,
    VisitorSubmissionAttempt,
    utcnow,
)
from app.security.crypto import (
    constant_time_compare,
    generate_csrf_token,
    generate_session_token,
    hash_ip,
    hash_secret_value,
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def create_user_session(db: Session, user: User) -> Tuple[str, str, UserSession]:
    settings = get_settings()
    raw_token = generate_session_token()
    csrf_token = generate_csrf_token()
    now = utcnow()
    expires_at = now + timedelta(hours=settings.SESSION_TTL_HOURS)
    sess = UserSession(
        user_id=user.id,
        token_hash=hash_secret_value(raw_token),
        csrf_token=csrf_token,
        created_at=now,
        expires_at=expires_at,
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return raw_token, csrf_token, sess


def set_auth_cookies(response: Response, raw_token: str, csrf_token: str) -> None:
    settings = get_settings()
    max_age = settings.SESSION_TTL_HOURS * 3600
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME, path="/")
    response.delete_cookie(key=settings.CSRF_COOKIE_NAME, path="/")


def lookup_active_session(db: Session, raw_token: Optional[str]) -> Optional[UserSession]:
    if not raw_token:
        return None
    token_hash = hash_secret_value(raw_token)
    sess = (
        db.query(UserSession)
        .filter(
            UserSession.token_hash == token_hash,
            UserSession.revoked_at.is_(None),
        )
        .first()
    )
    if not sess:
        return None
    if _as_utc(sess.expires_at) <= utcnow():
        return None
    if not sess.user or not sess.user.is_active:
        return None
    return sess


def get_current_session(request: Request, db: Session = Depends(get_db)) -> UserSession:
    settings = get_settings()
    raw_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    sess = lookup_active_session(db, raw_token)
    if not sess:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return sess


def get_current_user(
    sess: UserSession = Depends(get_current_session),
) -> User:
    return sess.user


def verify_csrf(
    request: Request,
    sess: UserSession = Depends(get_current_session),
) -> UserSession:
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return sess
    settings = get_settings()
    header_token = request.headers.get(settings.CSRF_HEADER_NAME, "")
    cookie_token = request.cookies.get(settings.CSRF_COOKIE_NAME, "")
    if not header_token or not cookie_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing CSRF token.",
        )
    if not (
        constant_time_compare(header_token, sess.csrf_token)
        and constant_time_compare(cookie_token, sess.csrf_token)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid CSRF token.",
        )
    return sess


def require_organiser(user: User = Depends(get_current_user)) -> User:
    if user.role != UserRole.ORGANISER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organiser role required.",
        )
    return user


def require_organiser_csrf(
    sess: UserSession = Depends(verify_csrf),
) -> User:
    if sess.user.role != UserRole.ORGANISER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organiser role required.",
        )
    return sess.user


def require_auth_csrf(
    sess: UserSession = Depends(verify_csrf),
) -> User:
    return sess.user


def require_technician_csrf(
    sess: UserSession = Depends(verify_csrf),
) -> User:
    if sess.user.role != UserRole.TECHNICIAN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Technician role required.",
        )
    return sess.user


def can_access_event(db: Session, user: User, event: Event, require_owner: bool = False) -> bool:
    if user.role == UserRole.ORGANISER:
        if event.organiser_id == user.id:
            return True
        if require_owner:
            return False
        return (
            db.query(EventMember.id)
            .filter(EventMember.event_id == event.id, EventMember.user_id == user.id)
            .first()
            is not None
        )
    if require_owner:
        return False
    return (
        db.query(EventMember.id)
        .filter(EventMember.event_id == event.id, EventMember.user_id == user.id)
        .first()
        is not None
    )


def get_event_for_user(
    db: Session, user: User, event_id: int, require_owner: bool = False
) -> Event:
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )
    if not can_access_event(db, user, event, require_owner=require_owner):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this event.",
        )
    return event


def get_user_event_ids(db: Session, user: User) -> list[int]:
    if user.role == UserRole.ORGANISER:
        owned = [row[0] for row in db.query(Event.id).filter(Event.organiser_id == user.id).all()]
        member = [
            row[0]
            for row in db.query(EventMember.event_id).filter(EventMember.user_id == user.id).all()
        ]
        return sorted(set(owned + member))
    return [
        row[0]
        for row in db.query(EventMember.event_id).filter(EventMember.user_id == user.id).all()
    ]


def check_login_rate_limit(db: Session, email: str, ip_address: str) -> None:
    settings = get_settings()
    window_start = utcnow() - timedelta(minutes=settings.LOGIN_WINDOW_MINUTES)
    ip_h = hash_ip(ip_address)
    norm_email = email.strip().lower()

    failed_by_email = (
        db.query(func.count(LoginAttempt.id))
        .filter(
            LoginAttempt.email == norm_email,
            LoginAttempt.success.is_(False),
            LoginAttempt.attempted_at >= window_start,
        )
        .scalar()
        or 0
    )
    failed_by_ip = (
        db.query(func.count(LoginAttempt.id))
        .filter(
            LoginAttempt.ip_hash == ip_h,
            LoginAttempt.success.is_(False),
            LoginAttempt.attempted_at >= window_start,
        )
        .scalar()
        or 0
    )
    if failed_by_email >= settings.LOGIN_MAX_ATTEMPTS or failed_by_ip >= settings.LOGIN_MAX_ATTEMPTS * 3:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed login attempts. Try again in {settings.LOGIN_WINDOW_MINUTES} minutes.",
        )


def record_login_attempt(db: Session, email: str, ip_address: str, success: bool) -> None:
    db.add(
        LoginAttempt(
            email=email.strip().lower(),
            ip_hash=hash_ip(ip_address),
            success=success,
            attempted_at=utcnow(),
        )
    )
    db.commit()


def check_and_record_visitor_submission_limit(db: Session, ip_address: str, event_id: int) -> None:
    settings = get_settings()
    window_start = utcnow() - timedelta(minutes=settings.VISITOR_SUBMISSION_WINDOW_MINUTES)
    ip_h = hash_ip(ip_address)
    recent_count = (
        db.query(func.count(VisitorSubmissionAttempt.id))
        .filter(
            VisitorSubmissionAttempt.ip_hash == ip_h,
            VisitorSubmissionAttempt.attempted_at >= window_start,
        )
        .scalar()
        or 0
    )
    if recent_count >= settings.VISITOR_SUBMISSION_MAX:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Rate limit reached: maximum {settings.VISITOR_SUBMISSION_MAX} device submissions "
                f"per {settings.VISITOR_SUBMISSION_WINDOW_MINUTES} minutes."
            ),
        )
    db.add(
        VisitorSubmissionAttempt(
            ip_hash=ip_h,
            event_id=event_id,
            attempted_at=utcnow(),
        )
    )
    db.flush()
