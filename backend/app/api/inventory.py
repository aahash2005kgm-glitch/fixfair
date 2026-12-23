from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    EventStatus,
    InventoryItem,
    PartUsage,
    RepairRequest,
    User,
    utcnow,
)
from app.schemas.schemas import (
    InventoryCreate,
    InventoryOut,
    InventoryUpdate,
    PartUsageActionUpdate,
    PartUsageCreate,
    PartUsageOut,
)
from app.security.auth import (
    get_current_user,
    get_event_for_user,
    get_user_event_ids,
    require_auth_csrf,
    require_organiser_csrf,
)
from app.services.repair_service import (
    build_inventory_out,
    build_part_usage_out,
    update_part_usage_status_atomic,
    use_or_request_part_atomic,
)
from app.websocket.manager import manager

router = APIRouter(prefix="/api", tags=["inventory"])


@router.post("/inventory", response_model=InventoryOut, status_code=status.HTTP_201_CREATED)
async def create_inventory_item(
    payload: InventoryCreate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, payload.event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Inventory changes are disabled for closed events.",
        )
    item = InventoryItem(
        event_id=event.id,
        part_name=payload.part_name.strip(),
        description=payload.description.strip(),
        quantity=payload.quantity,
        reserved_quantity=0,
        created_at=utcnow(),
    )
    db.add(item)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An inventory item with that name already exists in this event.",
        )
    db.refresh(item)
    out = build_inventory_out(item)
    await manager.broadcast_event(
        event.id,
        "INVENTORY_UPDATED",
        {
            "item_id": item.id,
            "part_name": item.part_name,
            "quantity": item.quantity,
            "reserved_quantity": item.reserved_quantity,
            "available_quantity": out.available_quantity,
        },
    )
    return out


@router.get("/inventory", response_model=List[InventoryOut])
def list_inventory(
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
    items = (
        db.query(InventoryItem)
        .filter(InventoryItem.event_id.in_(target))
        .order_by(InventoryItem.part_name.asc())
        .all()
    )
    return [build_inventory_out(i) for i in items]


@router.patch("/inventory/{item_id}", response_model=InventoryOut)
async def update_inventory_item(
    item_id: int,
    payload: InventoryUpdate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory item not found.")
    event = get_event_for_user(db, organiser, item.event_id, require_owner=True)
    if event.status == EventStatus.CLOSED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Inventory changes are disabled for closed events.",
        )

    new_qty = payload.quantity if payload.quantity is not None else item.quantity
    new_res = payload.reserved_quantity if payload.reserved_quantity is not None else item.reserved_quantity
    if new_qty < 0 or new_res < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Stock quantities cannot be negative.",
        )
    if new_res > new_qty:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Reserved quantity cannot exceed total stock quantity.",
        )

    if payload.part_name is not None:
        item.part_name = payload.part_name.strip()
    if payload.description is not None:
        item.description = payload.description.strip()
    item.quantity = new_qty
    item.reserved_quantity = new_res

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An inventory item with that name already exists in this event.",
        )
    db.refresh(item)
    out = build_inventory_out(item)
    await manager.broadcast_event(
        item.event_id,
        "INVENTORY_UPDATED",
        {
            "item_id": item.id,
            "part_name": item.part_name,
            "quantity": item.quantity,
            "reserved_quantity": item.reserved_quantity,
            "available_quantity": out.available_quantity,
        },
    )
    return out


@router.post("/repairs/{repair_id}/parts", response_model=PartUsageOut, status_code=status.HTTP_201_CREATED)
async def add_part_to_repair(
    repair_id: int,
    payload: PartUsageCreate,
    user: User = Depends(require_auth_csrf),
    db: Session = Depends(get_db),
):
    repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
    if not repair:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repair request not found.")
    get_event_for_user(db, user, repair.event_id)

    usage, item = use_or_request_part_atomic(
        db=db,
        repair_id=repair_id,
        actor=user,
        inventory_item_id=payload.inventory_item_id,
        quantity=payload.quantity,
        action=payload.action,
        notes=payload.notes,
        idempotency_key=payload.idempotency_key,
    )
    usage = (
        db.query(PartUsage)
        .options(joinedload(PartUsage.inventory_item), joinedload(PartUsage.technician))
        .filter(PartUsage.id == usage.id)
        .first()
    )
    out = build_part_usage_out(usage)
    ev_type = "PART_REQUESTED" if payload.action == "REQUEST" else "INVENTORY_UPDATED"
    await manager.broadcast_event(
        repair.event_id,
        ev_type,
        {
            "repair_id": repair.id,
            "item_id": item.id,
            "part_name": item.part_name,
            "quantity": payload.quantity,
            "usage_status": usage.status,
            "available_quantity": max(0, item.quantity - item.reserved_quantity),
            "technician_name": user.name,
        },
    )
    return out


@router.get("/part-requests", response_model=List[PartUsageOut])
def list_part_requests(
    event_id: Optional[int] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = get_user_event_ids(db, user)
    if not allowed:
        return []
    if event_id is not None:
        get_event_for_user(db, user, event_id)
        target = [event_id]
    else:
        target = allowed
    q = (
        db.query(PartUsage)
        .join(RepairRequest, RepairRequest.id == PartUsage.repair_id)
        .options(joinedload(PartUsage.inventory_item), joinedload(PartUsage.technician))
        .filter(RepairRequest.event_id.in_(target))
    )
    if status_filter:
        q = q.filter(PartUsage.status == status_filter.strip().upper())
    rows = q.order_by(PartUsage.created_at.desc()).all()
    return [build_part_usage_out(u) for u in rows]


@router.patch("/part-requests/{usage_id}", response_model=PartUsageOut)
async def decide_part_request(
    usage_id: int,
    payload: PartUsageActionUpdate,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    existing = (
        db.query(PartUsage)
        .join(RepairRequest, RepairRequest.id == PartUsage.repair_id)
        .filter(PartUsage.id == usage_id)
        .first()
    )
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Part request not found.")
    repair = db.query(RepairRequest).filter(RepairRequest.id == existing.repair_id).first()
    get_event_for_user(db, organiser, repair.event_id, require_owner=True)

    usage, item = update_part_usage_status_atomic(db, usage_id, payload.status)
    usage = (
        db.query(PartUsage)
        .options(joinedload(PartUsage.inventory_item), joinedload(PartUsage.technician))
        .filter(PartUsage.id == usage.id)
        .first()
    )
    await manager.broadcast_event(
        repair.event_id,
        "INVENTORY_UPDATED",
        {
            "item_id": item.id,
            "part_name": item.part_name,
            "quantity": item.quantity,
            "reserved_quantity": item.reserved_quantity,
            "available_quantity": max(0, item.quantity - item.reserved_quantity),
            "usage_status": usage.status,
        },
    )
    return build_part_usage_out(usage)
