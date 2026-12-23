from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    EventStatus,
    RepairRequest,
    RepairStatus,
    User,
    Workstation,
    utcnow,
)
from app.schemas.schemas import WorkstationCreate, WorkstationOut, WorkstationUpdate
from app.security.auth import (
    get_current_user,
    get_event_for_user,
    get_user_event_ids,
    require_organiser_csrf,
)
from app.services.repair_service import build_workstation_out
from app.websocket.manager import manager

router = APIRouter(prefix="/api/workstations", tags=["workstations"])


@router.post("", response_model=WorkstationOut, status_code=status.HTTP_201_CREATED)
async def create_workstation(
    payload: WorkstationCreate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, payload.event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot add workstations to a closed event.",
        )
    ws = Workstation(
        event_id=event.id,
        name=payload.name.strip(),
        is_occupied=False,
        created_at=utcnow(),
    )
    db.add(ws)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A workstation with that name already exists in this event.",
        )
    db.refresh(ws)
    await manager.broadcast_event(
        event.id,
        "WORKSTATION_AVAILABLE",
        {"workstation_id": ws.id, "name": ws.name},
    )
    return build_workstation_out(db, ws)


@router.get("", response_model=List[WorkstationOut])
def list_workstations(
    event_id: Optional[int] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_events = get_user_event_ids(db, user)
    if not allowed_events:
        return []
    if event_id is not None:
        get_event_for_user(db, user, event_id)
        target = [event_id]
    else:
        target = allowed_events
    workstations = (
        db.query(Workstation)
        .filter(Workstation.event_id.in_(target))
        .order_by(Workstation.id.asc())
        .all()
    )
    return [build_workstation_out(db, ws) for ws in workstations]


@router.patch("/{workstation_id}", response_model=WorkstationOut)
async def update_workstation(
    workstation_id: int,
    payload: WorkstationUpdate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    ws = db.query(Workstation).filter(Workstation.id == workstation_id).first()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workstation not found.")
    event = get_event_for_user(db, organiser, ws.event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify workstations after event closure.",
        )

    if payload.name is not None:
        ws.name = payload.name.strip()
    if payload.is_occupied is not None:
        if payload.is_occupied is False:
            active = (
                db.query(RepairRequest.id)
                .filter(
                    RepairRequest.workstation_id == ws.id,
                    RepairRequest.status.in_(list(RepairStatus.ACTIVE_STATUSES)),
                )
                .first()
            )
            if active:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cannot free workstation while an active repair is assigned to it.",
                )
        ws.is_occupied = payload.is_occupied

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A workstation with that name already exists in this event.",
        )
    db.refresh(ws)
    ev_type = "WORKSTATION_OCCUPIED" if ws.is_occupied else "WORKSTATION_AVAILABLE"
    await manager.broadcast_event(
        ws.event_id,
        ev_type,
        {"workstation_id": ws.id, "name": ws.name},
    )
    return build_workstation_out(db, ws)
