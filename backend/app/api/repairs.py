from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    PartUsage,
    RepairRequest,
    RepairStatus,
    RepairUpdate,
    User,
    UserRole,
    Workstation,
)
from app.schemas.schemas import (
    RepairClaimRequest,
    RepairOut,
    RepairReleaseRequest,
    RepairStatusUpdateRequest,
    RepairUpdateOut,
)
from app.security.auth import (
    get_current_user,
    get_event_for_user,
    get_user_event_ids,
    require_auth_csrf,
)
from app.services.repair_service import (
    build_repair_out,
    claim_repair_atomic,
    release_repair_atomic,
    transition_repair_status_atomic,
)
from app.websocket.manager import manager

router = APIRouter(prefix="/api/repairs", tags=["repairs"])


def _load_repair_with_relations(db: Session, repair_id: int) -> Optional[RepairRequest]:
    return (
        db.query(RepairRequest)
        .options(
            joinedload(RepairRequest.technician),
            joinedload(RepairRequest.workstation),
            joinedload(RepairRequest.part_usages).joinedload(PartUsage.inventory_item),
            joinedload(RepairRequest.part_usages).joinedload(PartUsage.technician),
        )
        .filter(RepairRequest.id == repair_id)
        .first()
    )


@router.get("", response_model=List[RepairOut])
def list_repairs(
    event_id: Optional[int] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    technician_id: Optional[int] = Query(default=None),
    mine: bool = Query(default=False),
    available: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_events = get_user_event_ids(db, user)
    if not allowed_events:
        return []
    if event_id is not None:
        get_event_for_user(db, user, event_id)
        target_events = [event_id]
    else:
        target_events = allowed_events

    q = (
        db.query(RepairRequest)
        .options(
            joinedload(RepairRequest.technician),
            joinedload(RepairRequest.workstation),
            joinedload(RepairRequest.part_usages).joinedload(PartUsage.inventory_item),
            joinedload(RepairRequest.part_usages).joinedload(PartUsage.technician),
        )
        .filter(RepairRequest.event_id.in_(target_events))
    )

    if available:
        q = q.filter(RepairRequest.status == RepairStatus.QUEUED, RepairRequest.technician_id.is_(None))
    if mine:
        q = q.filter(RepairRequest.technician_id == user.id)
    if status_filter:
        statuses = [s.strip().upper() for s in status_filter.split(",") if s.strip()]
        q = q.filter(RepairRequest.status.in_(statuses))
    if category:
        q = q.filter(RepairRequest.device_category == category.strip())
    if priority:
        q = q.filter(RepairRequest.priority == priority.strip().upper())
    if technician_id is not None:
        q = q.filter(RepairRequest.technician_id == technician_id)

    repairs = q.order_by(RepairRequest.submitted_at.desc()).all()
    return [build_repair_out(r) for r in repairs]


@router.get("/{repair_id}", response_model=RepairOut)
def get_repair(
    repair_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repair = _load_repair_with_relations(db, repair_id)
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, repair.event_id)
    return build_repair_out(repair)


@router.post("/{repair_id}/claim", response_model=RepairOut)
async def claim_repair(
    repair_id: int,
    payload: RepairClaimRequest,
    user: User = Depends(require_auth_csrf),
    db: Session = Depends(get_db),
):
    if user.role != UserRole.TECHNICIAN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only technicians can claim repairs.",
        )
    existing = db.query(RepairRequest.event_id).filter(RepairRequest.id == repair_id).first()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, existing[0])

    repair, ws = claim_repair_atomic(db, repair_id, user, payload.workstation_id)
    out = build_repair_out(repair)

    ws_payload = {
        "repair_id": repair.id,
        "device_name": repair.device_name,
        "status": repair.status,
        "technician_id": user.id,
        "technician_name": user.name,
        "workstation_id": ws.id,
        "workstation_name": ws.name,
    }
    await manager.broadcast_event(repair.event_id, "REPAIR_CLAIMED", ws_payload)
    await manager.broadcast_event(
        repair.event_id,
        "WORKSTATION_OCCUPIED",
        {"workstation_id": ws.id, "name": ws.name, "repair_id": repair.id, "technician_name": user.name},
    )
    await manager.broadcast_repair(repair.id, "REPAIR_CLAIMED", ws_payload)
    return out


@router.patch("/{repair_id}/status", response_model=RepairOut)
async def update_repair_status(
    repair_id: int,
    payload: RepairStatusUpdateRequest,
    user: User = Depends(require_auth_csrf),
    db: Session = Depends(get_db),
):
    existing = db.query(RepairRequest.event_id).filter(RepairRequest.id == repair_id).first()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, existing[0])

    repair, released_ws_id = transition_repair_status_atomic(
        db,
        repair_id=repair_id,
        actor=user,
        new_status=payload.status,
        notes=payload.notes,
        visible_to_visitor=payload.visible_to_visitor,
    )
    out = build_repair_out(repair)

    ev_type = "REPAIR_COMPLETED" if repair.status in RepairStatus.TERMINAL_STATUSES else "REPAIR_STATUS_CHANGED"
    ws_payload = {
        "repair_id": repair.id,
        "device_name": repair.device_name,
        "status": repair.status,
        "technician_name": repair.technician.name if repair.technician else None,
        "workstation_name": repair.workstation.name if repair.workstation else None,
        "notes": payload.notes.strip() if payload.visible_to_visitor else "",
    }
    await manager.broadcast_event(repair.event_id, ev_type, ws_payload)
    await manager.broadcast_repair(repair.id, ev_type, ws_payload)

    if released_ws_id is not None:
        ws = db.query(Workstation).filter(Workstation.id == released_ws_id).first()
        await manager.broadcast_event(
            repair.event_id,
            "WORKSTATION_AVAILABLE",
            {"workstation_id": released_ws_id, "name": ws.name if ws else ""},
        )
    return out


@router.post("/{repair_id}/release", response_model=RepairOut)
async def release_repair(
    repair_id: int,
    payload: RepairReleaseRequest,
    user: User = Depends(require_auth_csrf),
    db: Session = Depends(get_db),
):
    existing = db.query(RepairRequest.event_id).filter(RepairRequest.id == repair_id).first()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, existing[0])

    repair, released_ws_id = release_repair_atomic(db, repair_id, user, payload.notes)
    out = build_repair_out(repair)

    ws_payload = {
        "repair_id": repair.id,
        "device_name": repair.device_name,
        "status": repair.status,
        "technician_name": None,
        "workstation_name": None,
    }
    await manager.broadcast_event(repair.event_id, "REPAIR_STATUS_CHANGED", ws_payload)
    await manager.broadcast_repair(repair.id, "REPAIR_STATUS_CHANGED", ws_payload)
    if released_ws_id is not None:
        ws = db.query(Workstation).filter(Workstation.id == released_ws_id).first()
        await manager.broadcast_event(
            repair.event_id,
            "WORKSTATION_AVAILABLE",
            {"workstation_id": released_ws_id, "name": ws.name if ws else ""},
        )
    return out


@router.get("/{repair_id}/history", response_model=List[RepairUpdateOut])
def get_repair_history(
    repair_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, repair.event_id)

    updates = (
        db.query(RepairUpdate)
        .options(joinedload(RepairUpdate.user))
        .filter(RepairUpdate.repair_id == repair_id)
        .order_by(RepairUpdate.created_at.asc())
        .all()
    )
    return [
        RepairUpdateOut(
            id=u.id,
            repair_id=u.repair_id,
            user_id=u.user_id,
            author_name=u.user.name if u.user else "System",
            old_status=u.old_status,
            new_status=u.new_status,
            notes=u.notes,
            visible_to_visitor=u.visible_to_visitor,
            created_at=u.created_at,
        )
        for u in updates
    ]
