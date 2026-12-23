from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Event,
    EventMember,
    EventStatus,
    RepairRequest,
    RepairStatus,
    User,
    UserRole,
    Workstation,
    utcnow,
)
from app.schemas.schemas import (
    EventCreate,
    EventOut,
    EventUpdate,
    TechnicianMemberOut,
)
from app.security.auth import (
    get_current_user,
    get_event_for_user,
    get_user_event_ids,
    require_organiser_csrf,
)
from app.security.crypto import generate_event_code
from app.services.repair_service import build_event_out
from app.websocket.manager import manager

router = APIRouter(prefix="/api/events", tags=["events"])


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    code = payload.event_code or generate_event_code(payload.name)
    # Ensure uniqueness
    for _ in range(5):
        if not db.query(Event.id).filter(Event.event_code == code).first():
            break
        if payload.event_code:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Event code is already in use. Choose a different code.",
            )
        code = generate_event_code(payload.name)

    event = Event(
        organiser_id=organiser.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        location=payload.location.strip(),
        event_code=code,
        status=EventStatus.DRAFT,
        is_demo=False,
        start_time=payload.start_time,
        end_time=payload.end_time,
        created_at=utcnow(),
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return build_event_out(db, event)


@router.get("", response_model=List[EventOut])
def list_events(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event_ids = get_user_event_ids(db, user)
    if not event_ids:
        return []
    events = (
        db.query(Event)
        .filter(Event.id.in_(event_ids))
        .order_by(Event.created_at.desc())
        .all()
    )
    return [build_event_out(db, ev) for ev in events]


@router.get("/{event_id}", response_model=EventOut)
def get_event(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, user, event_id)
    return build_event_out(db, event)


@router.patch("/{event_id}", response_model=EventOut)
def update_event(
    event_id: int,
    payload: EventUpdate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Closed events cannot be edited.",
        )
    if payload.name is not None:
        event.name = payload.name.strip()
    if payload.description is not None:
        event.description = payload.description.strip()
    if payload.location is not None:
        event.location = payload.location.strip()
    if payload.start_time is not None:
        event.start_time = payload.start_time
    if payload.end_time is not None:
        event.end_time = payload.end_time
    db.commit()
    db.refresh(event)
    return build_event_out(db, event)


@router.post("/{event_id}/start", response_model=EventOut)
async def start_event(
    event_id: int,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Closed events cannot be restarted.",
        )
    event.status = EventStatus.ACTIVE
    if not event.start_time:
        event.start_time = utcnow()
    db.commit()
    db.refresh(event)
    await manager.broadcast_event(
        event.id,
        "EVENT_STARTED",
        {"event_id": event.id, "status": event.status, "name": event.name},
    )
    return build_event_out(db, event)


@router.post("/{event_id}/close", response_model=EventOut)
async def close_event(
    event_id: int,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, event_id, require_owner=True)
    event.status = EventStatus.CLOSED
    event.end_time = utcnow()
    # Release any occupied workstation flags? No, preserve active record integrity until resolved,
    # while blocking new claims/submissions/inventory modifications.
    db.commit()
    db.refresh(event)
    await manager.broadcast_event(
        event.id,
        "EVENT_CLOSED",
        {"event_id": event.id, "status": event.status, "name": event.name},
    )
    return build_event_out(db, event)


@router.get("/{event_id}/technicians", response_model=List[TechnicianMemberOut])
def list_event_technicians(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, user, event_id)
    members = (
        db.query(EventMember, User)
        .join(User, User.id == EventMember.user_id)
        .filter(EventMember.event_id == event.id, User.role == UserRole.TECHNICIAN)
        .order_by(User.name.asc())
        .all()
    )
    repairs = db.query(RepairRequest).filter(RepairRequest.event_id == event.id).all()
    out: List[TechnicianMemberOut] = []
    for em, tech in members:
        active = next(
            (r for r in repairs if r.technician_id == tech.id and r.status in RepairStatus.ACTIVE_STATUSES),
            None,
        )
        completed = sum(1 for r in repairs if r.technician_id == tech.id and r.status == RepairStatus.COMPLETED)
        failed = sum(1 for r in repairs if r.technician_id == tech.id and r.status == RepairStatus.UNREPAIRABLE)
        out.append(
            TechnicianMemberOut(
                id=tech.id,
                name=tech.name,
                email=tech.email,
                is_active=tech.is_active,
                joined_at=em.joined_at,
                active_repair_id=active.id if active else None,
                active_device_name=active.device_name if active else None,
                completed_count=completed,
                unrepairable_count=failed,
            )
        )
    return out


@router.delete("/{event_id}/technicians/{tech_id}")
def remove_technician_from_event(
    event_id: int,
    tech_id: int,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, event_id, require_owner=True)
    active = (
        db.query(RepairRequest.id)
        .filter(
            RepairRequest.event_id == event.id,
            RepairRequest.technician_id == tech_id,
            RepairRequest.status.in_(list(RepairStatus.ACTIVE_STATUSES)),
        )
        .first()
    )
    if active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Technician currently has an active repair. Release or complete it first.",
        )
    em = (
        db.query(EventMember)
        .filter(EventMember.event_id == event.id, EventMember.user_id == tech_id)
        .first()
    )
    if not em:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Technician not found in this event.")
    db.delete(em)
    db.commit()
    return {"removed": True}
