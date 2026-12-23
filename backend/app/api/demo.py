from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Event
from app.schemas.schemas import DemoResetRequest
from app.services.demo_service import (
    DEMO_EVENT_CODE,
    DEMO_SAMPLE_TRACKING_CODE,
    load_demo_data,
    reset_demo_data,
)

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.get("/status")
def demo_status(db: Session = Depends(get_db)):
    settings = get_settings()
    demo_event = db.query(Event).filter(Event.event_code == DEMO_EVENT_CODE, Event.is_demo.is_(True)).first()
    return {
        "enabled": settings.ENABLE_DEMO_MODE,
        "loaded": demo_event is not None,
        "event_id": demo_event.id if demo_event else None,
        "event_code": demo_event.event_code if demo_event else None,
        "sample_tracking_code": DEMO_SAMPLE_TRACKING_CODE if demo_event else None,
    }


@router.post("/load")
def load_demo(db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.ENABLE_DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo mode is disabled.",
        )
    try:
        return load_demo_data(db)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.post("/reset")
def reset_demo(payload: DemoResetRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.ENABLE_DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo mode is disabled.",
        )
    if payload.confirm.strip().upper() != "RESET DEMO":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation text must equal 'RESET DEMO'.",
        )
    return reset_demo_data(db)
