from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import (
    Event,
    EventMember,
    EventStatus,
    User,
    UserRole,
    UserSession,
    utcnow,
)
from app.schemas.schemas import (
    AuthResponse,
    CreateTechnicianRequest,
    LoginRequest,
    RegisterOrganiserRequest,
    UserOut,
)
from app.security.auth import (
    check_login_rate_limit,
    clear_auth_cookies,
    create_user_session,
    get_client_ip,
    get_current_session,
    get_event_for_user,
    get_user_event_ids,
    record_login_attempt,
    require_organiser_csrf,
    set_auth_cookies,
    verify_csrf,
)
from app.security.crypto import hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_organiser(
    payload: RegisterOrganiserRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    """Allow creating a new organiser account locally. Never trusts user-supplied roles."""
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    user = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=UserRole.ORGANISER,
        is_active=True,
        is_demo=False,
        created_at=utcnow(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    raw_token, csrf_token, _sess = create_user_session(db, user)
    set_auth_cookies(response, raw_token, csrf_token)
    return AuthResponse(
        user=UserOut.model_validate(user),
        csrf_token=csrf_token,
        event_ids=[],
    )


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    ip = get_client_ip(request)
    email = payload.email.strip().lower()
    check_login_rate_limit(db, email, ip)

    user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active or not verify_password(user.password_hash, payload.password):
        record_login_attempt(db, email, ip, success=False)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    record_login_attempt(db, email, ip, success=True)
    raw_token, csrf_token, _sess = create_user_session(db, user)
    set_auth_cookies(response, raw_token, csrf_token)
    return AuthResponse(
        user=UserOut.model_validate(user),
        csrf_token=csrf_token,
        event_ids=get_user_event_ids(db, user),
    )


@router.post("/logout")
def logout(
    response: Response,
    sess: UserSession = Depends(verify_csrf),
    db: Session = Depends(get_db),
):
    sess.revoked_at = utcnow()
    db.commit()
    clear_auth_cookies(response)
    return {"message": "Signed out successfully."}


@router.get("/me", response_model=AuthResponse)
def get_me(
    sess: UserSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    return AuthResponse(
        user=UserOut.model_validate(sess.user),
        csrf_token=sess.csrf_token,
        event_ids=get_user_event_ids(db, sess.user),
    )


@router.post("/technicians", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_technician(
    payload: CreateTechnicianRequest,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    event = get_event_for_user(db, organiser, payload.event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot add technicians to a closed event.",
        )

    current_count = (
        db.query(func.count(EventMember.id))
        .join(User, User.id == EventMember.user_id)
        .filter(EventMember.event_id == event.id, User.role == UserRole.TECHNICIAN)
        .scalar()
        or 0
    )
    if current_count >= settings.MAX_TECHNICIANS_PER_EVENT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum of {settings.MAX_TECHNICIANS_PER_EVENT} technicians per event reached.",
        )

    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        if existing.role != UserRole.TECHNICIAN:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email belongs to a non-technician account.",
            )
        already_member = (
            db.query(EventMember)
            .filter(EventMember.event_id == event.id, EventMember.user_id == existing.id)
            .first()
        )
        if already_member:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Technician is already assigned to this event.",
            )
        db.add(EventMember(event_id=event.id, user_id=existing.id, joined_at=utcnow()))
        db.commit()
        db.refresh(existing)
        return UserOut.model_validate(existing)

    tech = User(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=UserRole.TECHNICIAN,
        is_active=True,
        is_demo=event.is_demo,
        created_at=utcnow(),
    )
    db.add(tech)
    db.flush()
    db.add(EventMember(event_id=event.id, user_id=tech.id, joined_at=utcnow()))
    db.commit()
    db.refresh(tech)
    return UserOut.model_validate(tech)
