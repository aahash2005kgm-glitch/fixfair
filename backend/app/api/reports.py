import csv
import io

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import EventSummary, RepairRequest, User
from app.schemas.schemas import EventAnalyticsOut, EventSummaryOut
from app.security.auth import (
    get_current_user,
    get_event_for_user,
    require_organiser_csrf,
)
from app.services.repair_service import (
    compute_event_analytics,
    generate_event_summary_record,
)

router = APIRouter(prefix="/api/events", tags=["reports"])


@router.get("/{event_id}/summary", response_model=EventAnalyticsOut)
def get_event_summary(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, user, event_id)
    return compute_event_analytics(db, event)


@router.post("/{event_id}/summary/generate", response_model=EventSummaryOut, status_code=status.HTTP_201_CREATED)
def generate_summary(
    event_id: int,
    organiser: User = Depends(require_organiser_csrf),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, organiser, event_id, require_owner=True)
    summary = generate_event_summary_record(db, event.id)
    return EventSummaryOut.model_validate(summary, from_attributes=True)


@router.get("/{event_id}/export")
def export_event_csv(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_event_for_user(db, user, event_id, require_owner=True)
    repairs = (
        db.query(RepairRequest)
        .options(
            joinedload(RepairRequest.technician),
            joinedload(RepairRequest.workstation),
        )
        .filter(RepairRequest.event_id == event.id)
        .order_by(RepairRequest.submitted_at.asc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Repair ID",
        "Event Code",
        "Device Name",
        "Category",
        "Brand",
        "Priority",
        "Status",
        "Technician",
        "Workstation",
        "Issue Description",
        "Visitor Notes",
        "Submitted At",
        "Claimed At",
        "Completed At",
    ])
    for r in repairs:
        writer.writerow([
            r.id,
            event.event_code,
            r.device_name,
            r.device_category,
            r.brand,
            r.priority,
            r.status,
            r.technician.name if r.technician else "",
            r.workstation.name if r.workstation else "",
            r.issue_description,
            r.visitor_notes,
            r.submitted_at.isoformat() if r.submitted_at else "",
            r.claimed_at.isoformat() if r.claimed_at else "",
            r.completed_at.isoformat() if r.completed_at else "",
        ])

    output.seek(0)
    filename = f"fixfair-{event.event_code.lower()}-repairs.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
