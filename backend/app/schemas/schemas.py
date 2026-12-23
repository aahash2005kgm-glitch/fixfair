import re
from datetime import datetime
from typing import Annotated, Any, Dict, List, Optional
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_local_friendly_email(v: str) -> str:
    cleaned = v.strip().lower()
    if len(cleaned) > 255 or not _EMAIL_RE.match(cleaned):
        raise ValueError("Enter a valid email address.")
    return cleaned


AppEmail = Annotated[str, AfterValidator(_validate_local_friendly_email)]


# --- Auth ---
class LoginRequest(BaseModel):
    email: AppEmail
    password: str = Field(..., min_length=1, max_length=128)


class RegisterOrganiserRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: AppEmail
    password: str = Field(..., min_length=8, max_length=128)


class CreateTechnicianRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: AppEmail
    password: str = Field(..., min_length=8, max_length=128)
    event_id: int


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserOut
    csrf_token: str
    event_ids: List[int] = Field(default_factory=list)


# --- Events ---
class EventCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=160)
    description: str = Field(default="", max_length=1000)
    location: str = Field(default="", max_length=200)
    event_code: Optional[str] = Field(default=None, min_length=4, max_length=32)
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None

    @field_validator("event_code")
    @classmethod
    def clean_code(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip().upper().replace(" ", "-")
        if not all(ch.isalnum() or ch == "-" for ch in cleaned):
            raise ValueError("Event code may contain only letters, numbers, and hyphens.")
        return cleaned


class EventUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=3, max_length=160)
    description: Optional[str] = Field(default=None, max_length=1000)
    location: Optional[str] = Field(default=None, max_length=200)
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    organiser_id: int
    name: str
    description: str
    location: str
    event_code: str
    status: str
    is_demo: bool
    start_time: Optional[datetime]
    end_time: Optional[datetime]
    created_at: datetime
    technician_count: int = 0
    workstation_count: int = 0
    repair_count: int = 0


class PublicEventOut(BaseModel):
    id: int
    name: str
    description: str
    location: str
    event_code: str
    status: str
    start_time: Optional[datetime]
    end_time: Optional[datetime]


class TechnicianMemberOut(BaseModel):
    id: int
    name: str
    email: str
    is_active: bool
    joined_at: datetime
    active_repair_id: Optional[int] = None
    active_device_name: Optional[str] = None
    completed_count: int = 0
    unrepairable_count: int = 0


# --- Workstations ---
class WorkstationCreate(BaseModel):
    event_id: int
    name: str = Field(..., min_length=2, max_length=80)


class WorkstationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    is_occupied: Optional[bool] = None


class WorkstationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_id: int
    name: str
    is_occupied: bool
    created_at: datetime
    current_repair_id: Optional[int] = None
    current_device_name: Optional[str] = None
    current_technician_name: Optional[str] = None


# --- Repairs ---
class RepairClaimRequest(BaseModel):
    workstation_id: int


class RepairStatusUpdateRequest(BaseModel):
    status: str
    notes: str = Field(default="", max_length=1000)
    visible_to_visitor: bool = True
    workstation_id: Optional[int] = None


class RepairReleaseRequest(BaseModel):
    notes: str = Field(default="", max_length=1000)


class RepairUpdateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    repair_id: int
    user_id: Optional[int]
    author_name: Optional[str] = None
    old_status: Optional[str]
    new_status: str
    notes: str
    visible_to_visitor: bool
    created_at: datetime


class PartUsageOut(BaseModel):
    id: int
    repair_id: int
    inventory_item_id: int
    part_name: str
    technician_id: Optional[int]
    technician_name: Optional[str] = None
    quantity: int
    status: str
    notes: str
    created_at: datetime


class RepairOut(BaseModel):
    id: int
    event_id: int
    visitor_id: int
    device_name: str
    device_category: str
    brand: str
    issue_description: str
    photo_path: Optional[str]
    status: str
    technician_id: Optional[int]
    technician_name: Optional[str] = None
    workstation_id: Optional[int]
    workstation_name: Optional[str] = None
    priority: str
    visitor_notes: str
    submitted_at: datetime
    claimed_at: Optional[datetime]
    completed_at: Optional[datetime]
    version: int
    parts_used: List[PartUsageOut] = Field(default_factory=list)


class PublicRepairSubmitResponse(BaseModel):
    repair_id: int
    tracking_code: str
    event_code: str
    event_name: str
    device_name: str
    status: str
    submitted_at: datetime


class PublicRepairTimelineItem(BaseModel):
    old_status: Optional[str]
    new_status: str
    notes: str
    created_at: datetime


class PublicRepairTrackingOut(BaseModel):
    repair_id: int
    event_name: str
    event_location: str
    event_status: str
    device_name: str
    device_category: str
    brand: str
    issue_description: str
    photo_path: Optional[str]
    status: str
    technician_name: Optional[str] = None
    workstation_name: Optional[str] = None
    visitor_notes: str
    submitted_at: datetime
    claimed_at: Optional[datetime]
    completed_at: Optional[datetime]
    timeline: List[PublicRepairTimelineItem] = Field(default_factory=list)


# --- Inventory ---
class InventoryCreate(BaseModel):
    event_id: int
    part_name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=400)
    quantity: int = Field(..., ge=0, le=100000)


class InventoryUpdate(BaseModel):
    part_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=400)
    quantity: Optional[int] = Field(default=None, ge=0, le=100000)
    reserved_quantity: Optional[int] = Field(default=None, ge=0, le=100000)


class InventoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_id: int
    part_name: str
    description: str
    quantity: int
    reserved_quantity: int
    available_quantity: int = 0
    created_at: datetime


class PartUsageCreate(BaseModel):
    inventory_item_id: int
    quantity: int = Field(..., ge=1, le=500)
    action: str = Field(default="CONSUME", pattern="^(REQUEST|CONSUME)$")
    notes: str = Field(default="", max_length=400)
    idempotency_key: Optional[str] = Field(default=None, max_length=100)


class PartUsageActionUpdate(BaseModel):
    status: str = Field(..., pattern="^(APPROVED|CONSUMED|REJECTED)$")


# --- Notifications ---
class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    repair_id: Optional[int]
    message: str
    is_read: bool
    created_at: datetime


# --- Reports / Analytics ---
class EventSummaryOut(BaseModel):
    id: int
    event_id: int
    total_repairs: int
    successful_repairs: int
    failed_repairs: int
    pending_repairs: int
    in_progress_repairs: int
    avg_repair_minutes: Optional[float]
    generated_at: datetime


class EventAnalyticsOut(BaseModel):
    event: EventOut
    totals: Dict[str, Any]
    status_distribution: List[Dict[str, Any]]
    completed_over_time: List[Dict[str, Any]]
    device_categories: List[Dict[str, Any]]
    technician_performance: List[Dict[str, Any]]
    parts_consumption: List[Dict[str, Any]]
    latest_summary: Optional[EventSummaryOut] = None


# --- Demo ---
class DemoResetRequest(BaseModel):
    confirm: str = Field(..., description="Must equal 'RESET DEMO'")
