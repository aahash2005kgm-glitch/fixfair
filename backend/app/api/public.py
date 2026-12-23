from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Event,
    EventStatus,
    RepairPriority,
    RepairRequest,
    RepairStatus,
    RepairUpdate,
    Visitor,
    utcnow,
)
from app.schemas.schemas import (
    PublicEventOut,
    PublicRepairSubmitResponse,
    PublicRepairTrackingOut,
)
from app.security.auth import (
    check_and_record_visitor_submission_limit,
    get_client_ip,
)
from app.security.crypto import (
    generate_tracking_code,
    hash_secret_value,
    normalize_tracking_code,
    validate_and_save_photo,
)
from app.services.repair_service import (
    build_public_repair_out,
    notify_event_organiser,
)
from app.websocket.manager import manager

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/events/{event_code}", response_model=PublicEventOut)
def get_public_event(event_code: str, db: Session = Depends(get_db)):
    code = event_code.strip().upper()
    event = db.query(Event).filter(Event.event_code == code).first()
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found. Please check the event code.",
        )
    return PublicEventOut(
        id=event.id,
        name=event.name,
        description=event.description,
        location=event.location,
        event_code=event.event_code,
        status=event.status,
        start_time=event.start_time,
        end_time=event.end_time,
    )


@router.post(
    "/events/{event_code}/repairs",
    response_model=PublicRepairSubmitResponse,
    status_code=status.HTTP_201_CREATED,
)
async def submit_visitor_repair(
    event_code: str,
    request: Request,
    device_name: str = Form(..., min_length=2, max_length=100),
    device_category: str = Form(..., min_length=2, max_length=64),
    brand: str = Form(default="", max_length=80),
    issue_description: str = Form(..., min_length=5, max_length=1000),
    priority: str = Form(default="NORMAL"),
    photo: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
):
    code = event_code.strip().upper()
    event = db.query(Event).filter(Event.event_code == code).first()
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found. Please verify your event code.",
        )
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This repair event is closed and no longer accepting submissions.",
        )
    if event.status != EventStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This repair event has not started yet. Please check with the organiser.",
        )

    prio = priority.strip().upper()
    if prio not in RepairPriority.ALL:
        prio = RepairPriority.NORMAL

    ip = get_client_ip(request)
    check_and_record_visitor_submission_limit(db, ip, event.id)

    photo_path: Optional[str] = None
    if photo is not None and photo.filename:
        photo_path = await validate_and_save_photo(photo)

    raw_tracking_code = generate_tracking_code()
    token_hash = hash_secret_value(raw_tracking_code)
    now = utcnow()

    visitor = Visitor(
        event_id=event.id,
        tracking_token_hash=token_hash,
        created_at=now,
    )
    db.add(visitor)
    db.flush()

    repair = RepairRequest(
        event_id=event.id,
        visitor_id=visitor.id,
        device_name=device_name.strip(),
        device_category=device_category.strip(),
        brand=brand.strip(),
        issue_description=issue_description.strip(),
        photo_path=photo_path,
        status=RepairStatus.QUEUED,
        priority=prio,
        submitted_at=now,
        version=1,
    )
    db.add(repair)
    db.flush()

    db.add(
        RepairUpdate(
            repair_id=repair.id,
            user_id=None,
            old_status=None,
            new_status=RepairStatus.SUBMITTED,
            notes="Device registered by visitor.",
            visible_to_visitor=True,
            created_at=now,
        )
    )
    db.add(
        RepairUpdate(
            repair_id=repair.id,
            user_id=None,
            old_status=RepairStatus.SUBMITTED,
            new_status=RepairStatus.QUEUED,
            notes="Added to repair queue for technician assignment.",
            visible_to_visitor=True,
            created_at=now,
        )
    )
    notify_event_organiser(
        db,
        event,
        repair.id,
        f"New repair submitted: {repair.device_name} ({repair.device_category}).",
    )
    db.commit()
    db.refresh(repair)

    # Broadcast sanitized event payload (never tracking code or visitor identifiers)
    await manager.broadcast_event(
        event.id,
        "REPAIR_CREATED",
        {
            "repair_id": repair.id,
            "device_name": repair.device_name,
            "device_category": repair.device_category,
            "priority": repair.priority,
            "status": repair.status,
        },
    )

    return PublicRepairSubmitResponse(
        repair_id=repair.id,
        tracking_code=raw_tracking_code,
        event_code=event.event_code,
        event_name=event.name,
        device_name=repair.device_name,
        status=repair.status,
        submitted_at=repair.submitted_at,
    )


@router.get("/repairs/{tracking_code}", response_model=PublicRepairTrackingOut)
def track_repair(tracking_code: str, db: Session = Depends(get_db)):
    norm = normalize_tracking_code(tracking_code)
    if len(norm) < 8:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tracking code not found or expired.",
        )
    token_hash = hash_secret_value(norm)
    visitor = db.query(Visitor).filter(Visitor.tracking_token_hash == token_hash).first()
    if not visitor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tracking code not found or expired.",
        )
    repair = (
        db.query(RepairRequest)
        .options(
            joinedload(RepairRequest.event),
            joinedload(RepairRequest.technician),
            joinedload(RepairRequest.workstation),
            joinedload(RepairRequest.updates),
        )
        .filter(RepairRequest.visitor_id == visitor.id)
        .first()
    )
    if not repair:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Repair record not found for this tracking code.",
        )
    return build_public_repair_out(repair)
