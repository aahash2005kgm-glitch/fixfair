from collections import Counter, defaultdict
from datetime import timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, or_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import (
    ALLOWED_STATUS_TRANSITIONS,
    Event,
    EventMember,
    EventStatus,
    EventSummary,
    InventoryItem,
    Notification,
    PartUsage,
    PartUsageStatus,
    RepairRequest,
    RepairStatus,
    RepairUpdate,
    User,
    UserRole,
    Workstation,
    utcnow,
)
from app.schemas.schemas import (
    EventOut,
    EventSummaryOut,
    InventoryOut,
    PartUsageOut,
    PublicRepairTimelineItem,
    PublicRepairTrackingOut,
    RepairOut,
    WorkstationOut,
)


def _as_utc(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def build_event_out(db: Session, event: Event) -> EventOut:
    tech_count = (
        db.query(func.count(EventMember.id))
        .join(User, User.id == EventMember.user_id)
        .filter(EventMember.event_id == event.id, User.role == UserRole.TECHNICIAN)
        .scalar()
        or 0
    )
    ws_count = db.query(func.count(Workstation.id)).filter(Workstation.event_id == event.id).scalar() or 0
    rep_count = db.query(func.count(RepairRequest.id)).filter(RepairRequest.event_id == event.id).scalar() or 0
    return EventOut(
        id=event.id,
        organiser_id=event.organiser_id,
        name=event.name,
        description=event.description,
        location=event.location,
        event_code=event.event_code,
        status=event.status,
        is_demo=event.is_demo,
        start_time=event.start_time,
        end_time=event.end_time,
        created_at=event.created_at,
        technician_count=tech_count,
        workstation_count=ws_count,
        repair_count=rep_count,
    )


def build_workstation_out(db: Session, ws: Workstation) -> WorkstationOut:
    active_repair = (
        db.query(RepairRequest)
        .options(joinedload(RepairRequest.technician))
        .filter(
            RepairRequest.workstation_id == ws.id,
            RepairRequest.status.in_(list(RepairStatus.ACTIVE_STATUSES)),
        )
        .first()
    )
    return WorkstationOut(
        id=ws.id,
        event_id=ws.event_id,
        name=ws.name,
        is_occupied=ws.is_occupied,
        created_at=ws.created_at,
        current_repair_id=active_repair.id if active_repair else None,
        current_device_name=active_repair.device_name if active_repair else None,
        current_technician_name=(
            active_repair.technician.name if active_repair and active_repair.technician else None
        ),
    )


def build_inventory_out(item: InventoryItem) -> InventoryOut:
    return InventoryOut(
        id=item.id,
        event_id=item.event_id,
        part_name=item.part_name,
        description=item.description,
        quantity=item.quantity,
        reserved_quantity=item.reserved_quantity,
        available_quantity=max(0, item.quantity - item.reserved_quantity),
        created_at=item.created_at,
    )


def build_part_usage_out(usage: PartUsage) -> PartUsageOut:
    return PartUsageOut(
        id=usage.id,
        repair_id=usage.repair_id,
        inventory_item_id=usage.inventory_item_id,
        part_name=usage.inventory_item.part_name if usage.inventory_item else f"Item #{usage.inventory_item_id}",
        technician_id=usage.technician_id,
        technician_name=usage.technician.name if usage.technician else None,
        quantity=usage.quantity,
        status=usage.status,
        notes=usage.notes,
        created_at=usage.created_at,
    )


def build_repair_out(repair: RepairRequest) -> RepairOut:
    return RepairOut(
        id=repair.id,
        event_id=repair.event_id,
        visitor_id=repair.visitor_id,
        device_name=repair.device_name,
        device_category=repair.device_category,
        brand=repair.brand,
        issue_description=repair.issue_description,
        photo_path=repair.photo_path,
        status=repair.status,
        technician_id=repair.technician_id,
        technician_name=repair.technician.name if repair.technician else None,
        workstation_id=repair.workstation_id,
        workstation_name=repair.workstation.name if repair.workstation else None,
        priority=repair.priority,
        visitor_notes=repair.visitor_notes,
        submitted_at=repair.submitted_at,
        claimed_at=repair.claimed_at,
        completed_at=repair.completed_at,
        version=repair.version,
        parts_used=[build_part_usage_out(u) for u in repair.part_usages],
    )


def build_public_repair_out(repair: RepairRequest) -> PublicRepairTrackingOut:
    timeline = [
        PublicRepairTimelineItem(
            old_status=u.old_status,
            new_status=u.new_status,
            notes=u.notes,
            created_at=u.created_at,
        )
        for u in repair.updates
        if u.visible_to_visitor
    ]
    return PublicRepairTrackingOut(
        repair_id=repair.id,
        event_name=repair.event.name,
        event_location=repair.event.location,
        event_status=repair.event.status,
        device_name=repair.device_name,
        device_category=repair.device_category,
        brand=repair.brand,
        issue_description=repair.issue_description,
        photo_path=repair.photo_path,
        status=repair.status,
        technician_name=repair.technician.name if repair.technician else None,
        workstation_name=repair.workstation.name if repair.workstation else None,
        visitor_notes=repair.visitor_notes,
        submitted_at=repair.submitted_at,
        claimed_at=repair.claimed_at,
        completed_at=repair.completed_at,
        timeline=timeline,
    )


def notify_event_organiser(db: Session, event: Event, repair_id: Optional[int], message: str) -> None:
    db.add(
        Notification(
            user_id=event.organiser_id,
            repair_id=repair_id,
            message=message[:500],
            is_read=False,
            created_at=utcnow(),
        )
    )


def assert_event_not_closed(event: Event) -> None:
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This event is closed. Modifications are disabled.",
        )


def claim_repair_atomic(
    db: Session,
    repair_id: int,
    technician: User,
    workstation_id: int,
) -> Tuple[RepairRequest, Workstation]:
    """Atomically claim a QUEUED repair and reserve a free workstation.

    Guarantees:
    - Only one technician can claim a repair (conditional UPDATE + version bump).
    - A technician can hold at most one active repair.
    - A workstation can hold at most one active repair and must not be occupied.
    """
    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")

    event = db.query(Event).filter(Event.id == repair.event_id).first()
    if not event:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
    assert_event_not_closed(event)

    ws = db.query(Workstation).filter(
        Workstation.id == workstation_id,
        Workstation.event_id == repair.event_id,
    ).first()
    if not ws:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workstation not found for this event.",
        )

    try:
        # 1. Check technician does not already have an active repair
        existing_active = (
            db.query(RepairRequest.id)
            .filter(
                RepairRequest.technician_id == technician.id,
                RepairRequest.status.in_(list(RepairStatus.ACTIVE_STATUSES)),
            )
            .first()
        )
        if existing_active:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have an active repair assigned. Complete or release it first.",
            )

        # 2. Atomically reserve workstation only if currently unoccupied
        ws_result = db.execute(
            update(Workstation)
            .where(
                and_(
                    Workstation.id == workstation_id,
                    Workstation.event_id == repair.event_id,
                    Workstation.is_occupied.is_(False),
                )
            )
            .values(is_occupied=True)
        )
        if ws_result.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Workstation is already occupied. Please select another workstation.",
            )

        # 3. Atomically claim repair only if QUEUED and unassigned
        now = utcnow()
        rep_result = db.execute(
            update(RepairRequest)
            .where(
                and_(
                    RepairRequest.id == repair_id,
                    RepairRequest.status == RepairStatus.QUEUED,
                    RepairRequest.technician_id.is_(None),
                )
            )
            .values(
                status=RepairStatus.CLAIMED,
                technician_id=technician.id,
                workstation_id=workstation_id,
                claimed_at=now,
                version=RepairRequest.version + 1,
            )
        )
        if rep_result.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Repair request has already been claimed or is not available in the queue.",
            )

        db.add(
            RepairUpdate(
                repair_id=repair_id,
                user_id=technician.id,
                old_status=RepairStatus.QUEUED,
                new_status=RepairStatus.CLAIMED,
                notes=f"Claimed by {technician.name} at workstation {ws.name}.",
                visible_to_visitor=True,
                created_at=now,
            )
        )
        notify_event_organiser(
            db,
            event,
            repair_id,
            f"{technician.name} claimed '{repair.device_name}' at {ws.name}.",
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Conflict while claiming repair or reserving workstation. Please refresh and try again.",
        )

    refreshed_repair = (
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
    refreshed_ws = db.query(Workstation).filter(Workstation.id == workstation_id).first()
    return refreshed_repair, refreshed_ws


def transition_repair_status_atomic(
    db: Session,
    repair_id: int,
    actor: User,
    new_status: str,
    notes: str = "",
    visible_to_visitor: bool = True,
) -> Tuple[RepairRequest, Optional[int]]:
    """Enforce repair state machine and release workstation on terminal states."""
    new_status = new_status.strip().upper()
    if new_status not in RepairStatus.ALL:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid repair status.")
    if new_status == RepairStatus.CLAIMED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use POST /api/repairs/{id}/claim to claim a repair.",
        )
    if new_status == RepairStatus.RELEASED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use POST /api/repairs/{id}/release to release a repair.",
        )

    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    event = db.query(Event).filter(Event.id == repair.event_id).first()
    assert_event_not_closed(event)

    # Technicians can only update repairs assigned to them
    if actor.role == UserRole.TECHNICIAN and repair.technician_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update repairs assigned to you.",
        )

    old_status = repair.status
    allowed = ALLOWED_STATUS_TRANSITIONS.get(old_status, set())
    if new_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invalid status transition from {old_status} to {new_status}.",
        )

    now = utcnow()
    released_ws_id: Optional[int] = None
    values: Dict[str, Any] = {
        "status": new_status,
        "version": RepairRequest.version + 1,
    }
    if visible_to_visitor and notes.strip():
        values["visitor_notes"] = notes.strip()[:1000]
    if new_status in RepairStatus.TERMINAL_STATUSES:
        values["completed_at"] = now
        if repair.workstation_id is not None:
            released_ws_id = repair.workstation_id

    res = db.execute(
        update(RepairRequest)
        .where(
            and_(
                RepairRequest.id == repair_id,
                RepairRequest.status == old_status,
                RepairRequest.version == repair.version,
            )
        )
        .values(**values)
    )
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Repair was modified concurrently. Please refresh and try again.",
        )

    if released_ws_id is not None:
        db.execute(
            update(Workstation)
            .where(Workstation.id == released_ws_id)
            .values(is_occupied=False)
        )

    default_note = notes.strip() or f"Status updated from {old_status} to {new_status}."
    db.add(
        RepairUpdate(
            repair_id=repair_id,
            user_id=actor.id,
            old_status=old_status,
            new_status=new_status,
            notes=default_note[:1000],
            visible_to_visitor=visible_to_visitor,
            created_at=now,
        )
    )
    if new_status in RepairStatus.TERMINAL_STATUSES:
        notify_event_organiser(
            db,
            event,
            repair_id,
            f"Repair '{repair.device_name}' marked {new_status} by {actor.name}.",
        )
    db.commit()

    refreshed = (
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
    return refreshed, released_ws_id


def release_repair_atomic(
    db: Session,
    repair_id: int,
    actor: User,
    notes: str = "",
) -> Tuple[RepairRequest, Optional[int]]:
    """Atomically execute CLAIMED -> RELEASED -> QUEUED and free workstation."""
    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    event = db.query(Event).filter(Event.id == repair.event_id).first()
    assert_event_not_closed(event)

    if actor.role == UserRole.TECHNICIAN and repair.technician_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only release repairs assigned to you.",
        )

    if repair.status != RepairStatus.CLAIMED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only CLAIMED repairs can be released back to the queue (current status: {repair.status}).",
        )

    released_ws_id = repair.workstation_id
    now = utcnow()
    res = db.execute(
        update(RepairRequest)
        .where(
            and_(
                RepairRequest.id == repair_id,
                RepairRequest.status == RepairStatus.CLAIMED,
                RepairRequest.version == repair.version,
            )
        )
        .values(
            status=RepairStatus.QUEUED,
            technician_id=None,
            workstation_id=None,
            claimed_at=None,
            version=RepairRequest.version + 1,
        )
    )
    if res.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Repair was modified concurrently. Please refresh.",
        )

    if released_ws_id is not None:
        db.execute(
            update(Workstation)
            .where(Workstation.id == released_ws_id)
            .values(is_occupied=False)
        )

    reason = notes.strip() or f"Released by {actor.name} back to queue."
    db.add(
        RepairUpdate(
            repair_id=repair_id,
            user_id=actor.id,
            old_status=RepairStatus.CLAIMED,
            new_status=RepairStatus.RELEASED,
            notes=reason[:1000],
            visible_to_visitor=True,
            created_at=now,
        )
    )
    db.add(
        RepairUpdate(
            repair_id=repair_id,
            user_id=actor.id,
            old_status=RepairStatus.RELEASED,
            new_status=RepairStatus.QUEUED,
            notes="Returned to available repair queue.",
            visible_to_visitor=True,
            created_at=now,
        )
    )
    notify_event_organiser(
        db,
        event,
        repair_id,
        f"{actor.name} released '{repair.device_name}' back to the queue.",
    )
    db.commit()

    refreshed = (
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
    return refreshed, released_ws_id


def use_or_request_part_atomic(
    db: Session,
    repair_id: int,
    actor: User,
    inventory_item_id: int,
    quantity: int,
    action: str,
    notes: str = "",
    idempotency_key: Optional[str] = None,
) -> Tuple[PartUsage, InventoryItem]:
    """Atomically reserve or consume spare parts, preventing negative stock or double consumption."""
    if idempotency_key:
        existing = db.query(PartUsage).filter(PartUsage.idempotency_key == idempotency_key).first()
        if existing:
            item = db.query(InventoryItem).filter(InventoryItem.id == existing.inventory_item_id).first()
            return existing, item

    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    event = db.query(Event).filter(Event.id == repair.event_id).first()
    assert_event_not_closed(event)

    if actor.role == UserRole.TECHNICIAN and repair.technician_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only request or record parts for repairs assigned to you.",
        )

    item = (
        db.query(InventoryItem)
        .filter(
            InventoryItem.id == inventory_item_id,
            InventoryItem.event_id == repair.event_id,
        )
        .first()
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inventory item not found for this event.",
        )

    try:
        if action == "REQUEST":
            res = db.execute(
                update(InventoryItem)
                .where(
                    and_(
                        InventoryItem.id == inventory_item_id,
                        InventoryItem.quantity - InventoryItem.reserved_quantity >= quantity,
                    )
                )
                .values(reserved_quantity=InventoryItem.reserved_quantity + quantity)
            )
            usage_status = PartUsageStatus.REQUESTED
        else:
            res = db.execute(
                update(InventoryItem)
                .where(
                    and_(
                        InventoryItem.id == inventory_item_id,
                        InventoryItem.quantity - InventoryItem.reserved_quantity >= quantity,
                    )
                )
                .values(quantity=InventoryItem.quantity - quantity)
            )
            usage_status = PartUsageStatus.CONSUMED

        if res.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Insufficient available stock for '{item.part_name}'. Requested: {quantity}.",
            )

        usage = PartUsage(
            repair_id=repair_id,
            inventory_item_id=inventory_item_id,
            technician_id=actor.id,
            quantity=quantity,
            status=usage_status,
            idempotency_key=idempotency_key,
            notes=notes.strip()[:400],
            created_at=utcnow(),
        )
        db.add(usage)
        notify_event_organiser(
            db,
            event,
            repair_id,
            f"{actor.name} {'requested' if action == 'REQUEST' else 'used'} {quantity}x {item.part_name} for '{repair.device_name}'.",
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        if idempotency_key:
            existing = db.query(PartUsage).filter(PartUsage.idempotency_key == idempotency_key).first()
            if existing:
                item = db.query(InventoryItem).filter(InventoryItem.id == existing.inventory_item_id).first()
                return existing, item
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Inventory conflict detected. Please retry.",
        )

    db.refresh(usage)
    db.refresh(item)
    return usage, item


def update_part_usage_status_atomic(
    db: Session,
    usage_id: int,
    new_status: str,
) -> Tuple[PartUsage, InventoryItem]:
    usage = db.query(PartUsage).filter(PartUsage.id == usage_id).first()
    if not usage:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Part usage record not found.")

    if usage.status in (PartUsageStatus.CONSUMED, PartUsageStatus.REJECTED):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Part usage is already finalized as {usage.status}.",
        )

    if new_status == PartUsageStatus.CONSUMED:
        res = db.execute(
            update(InventoryItem)
            .where(
                and_(
                    InventoryItem.id == usage.inventory_item_id,
                    InventoryItem.reserved_quantity >= usage.quantity,
                    InventoryItem.quantity >= usage.quantity,
                )
            )
            .values(
                quantity=InventoryItem.quantity - usage.quantity,
                reserved_quantity=InventoryItem.reserved_quantity - usage.quantity,
            )
        )
        if res.rowcount != 1:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Stock state mismatch while consuming part.")
    elif new_status == PartUsageStatus.REJECTED:
        res = db.execute(
            update(InventoryItem)
            .where(
                and_(
                    InventoryItem.id == usage.inventory_item_id,
                    InventoryItem.reserved_quantity >= usage.quantity,
                )
            )
            .values(reserved_quantity=InventoryItem.reserved_quantity - usage.quantity)
        )
        if res.rowcount != 1:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Reserved stock mismatch while rejecting request.")

    u_res = db.execute(
        update(PartUsage)
        .where(and_(PartUsage.id == usage_id, PartUsage.status == usage.status))
        .values(status=new_status)
    )
    if u_res.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Part usage was updated concurrently.")

    db.commit()
    db.refresh(usage)
    item = db.query(InventoryItem).filter(InventoryItem.id == usage.inventory_item_id).first()
    return usage, item


def compute_event_summary_metrics(db: Session, event_id: int) -> Dict[str, Any]:
    repairs = db.query(RepairRequest).filter(RepairRequest.event_id == event_id).all()
    total = len(repairs)
    successful = sum(1 for r in repairs if r.status == RepairStatus.COMPLETED)
    failed = sum(1 for r in repairs if r.status == RepairStatus.UNREPAIRABLE)
    pending = sum(1 for r in repairs if r.status in (RepairStatus.SUBMITTED, RepairStatus.QUEUED, RepairStatus.RELEASED))
    in_progress = sum(1 for r in repairs if r.status in RepairStatus.ACTIVE_STATUSES)

    durations = []
    for r in repairs:
        if r.claimed_at and r.completed_at:
            diff = (_as_utc(r.completed_at) - _as_utc(r.claimed_at)).total_seconds() / 60.0
            if diff >= 0:
                durations.append(diff)
    avg_minutes = round(sum(durations) / len(durations), 1) if durations else None

    success_rate = round((successful / (successful + failed)) * 100, 1) if (successful + failed) > 0 else 0.0

    return {
        "total_repairs": total,
        "successful_repairs": successful,
        "failed_repairs": failed,
        "pending_repairs": pending,
        "in_progress_repairs": in_progress,
        "avg_repair_minutes": avg_minutes,
        "success_rate": success_rate,
    }


def generate_event_summary_record(db: Session, event_id: int) -> EventSummary:
    metrics = compute_event_summary_metrics(db, event_id)
    summary = EventSummary(
        event_id=event_id,
        total_repairs=metrics["total_repairs"],
        successful_repairs=metrics["successful_repairs"],
        failed_repairs=metrics["failed_repairs"],
        pending_repairs=metrics["pending_repairs"],
        in_progress_repairs=metrics["in_progress_repairs"],
        avg_repair_minutes=metrics["avg_repair_minutes"],
        generated_at=utcnow(),
    )
    db.add(summary)
    db.commit()
    db.refresh(summary)
    return summary


def compute_event_analytics(db: Session, event: Event) -> Dict[str, Any]:
    repairs = (
        db.query(RepairRequest)
        .options(joinedload(RepairRequest.technician))
        .filter(RepairRequest.event_id == event.id)
        .all()
    )
    workstations = db.query(Workstation).filter(Workstation.event_id == event.id).all()
    members = (
        db.query(User)
        .join(EventMember, EventMember.user_id == User.id)
        .filter(EventMember.event_id == event.id, User.role == UserRole.TECHNICIAN)
        .all()
    )
    inventory = db.query(InventoryItem).filter(InventoryItem.event_id == event.id).all()
    part_usages = (
        db.query(PartUsage)
        .join(RepairRequest, RepairRequest.id == PartUsage.repair_id)
        .options(joinedload(PartUsage.inventory_item))
        .filter(RepairRequest.event_id == event.id, PartUsage.status.in_([PartUsageStatus.CONSUMED, PartUsageStatus.APPROVED, PartUsageStatus.REQUESTED]))
        .all()
    )

    metrics = compute_event_summary_metrics(db, event.id)
    metrics["active_technicians"] = len([m for m in members if m.is_active])
    metrics["available_workstations"] = len([w for w in workstations if not w.is_occupied])
    metrics["occupied_workstations"] = len([w for w in workstations if w.is_occupied])
    metrics["inventory_items"] = len(inventory)
    metrics["low_stock_items"] = len([i for i in inventory if (i.quantity - i.reserved_quantity) <= 2])

    status_counts = Counter(r.status for r in repairs)
    ordered_statuses = [
        RepairStatus.SUBMITTED,
        RepairStatus.QUEUED,
        RepairStatus.CLAIMED,
        RepairStatus.INSPECTING,
        RepairStatus.REPAIRING,
        RepairStatus.COMPLETED,
        RepairStatus.UNREPAIRABLE,
    ]
    status_distribution = [
        {"status": st, "count": status_counts.get(st, 0)}
        for st in ordered_statuses
        if status_counts.get(st, 0) > 0 or st in (RepairStatus.QUEUED, RepairStatus.REPAIRING, RepairStatus.COMPLETED, RepairStatus.UNREPAIRABLE)
    ]

    # Completed over time (grouped by hour bucket)
    hour_buckets: Dict[str, int] = defaultdict(int)
    for r in repairs:
        if r.status == RepairStatus.COMPLETED and r.completed_at:
            dt = _as_utc(r.completed_at)
            label = dt.strftime("%H:00")
            hour_buckets[label] += 1
    completed_over_time = [
        {"time": k, "completed": hour_buckets[k]} for k in sorted(hour_buckets.keys())
    ]

    # Device categories
    cat_counts = Counter(r.device_category for r in repairs)
    device_categories = [
        {"category": cat, "count": cnt}
        for cat, cnt in cat_counts.most_common()
    ]

    # Technician performance
    tech_stats: Dict[int, Dict[str, Any]] = {
        m.id: {"technician": m.name, "completed": 0, "unrepairable": 0, "active": 0}
        for m in members
    }
    for r in repairs:
        if r.technician_id and r.technician_id in tech_stats:
            if r.status == RepairStatus.COMPLETED:
                tech_stats[r.technician_id]["completed"] += 1
            elif r.status == RepairStatus.UNREPAIRABLE:
                tech_stats[r.technician_id]["unrepairable"] += 1
            elif r.status in RepairStatus.ACTIVE_STATUSES:
                tech_stats[r.technician_id]["active"] += 1
    technician_performance = list(tech_stats.values())

    # Parts consumption
    parts_counter: Dict[str, int] = defaultdict(int)
    for u in part_usages:
        if u.status == PartUsageStatus.CONSUMED:
            parts_counter[u.inventory_item.part_name if u.inventory_item else f"Item #{u.inventory_item_id}"] += u.quantity
    parts_consumption = [
        {"part": name, "used": count}
        for name, count in sorted(parts_counter.items(), key=lambda x: x[1], reverse=True)[:10]
    ]

    latest = (
        db.query(EventSummary)
        .filter(EventSummary.event_id == event.id)
        .order_by(EventSummary.generated_at.desc())
        .first()
    )

    return {
        "event": build_event_out(db, event),
        "totals": metrics,
        "status_distribution": status_distribution,
        "completed_over_time": completed_over_time,
        "device_categories": device_categories,
        "technician_performance": technician_performance,
        "parts_consumption": parts_consumption,
        "latest_summary": EventSummaryOut.model_validate(latest, from_attributes=True) if latest else None,
    }
