from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole:
    ORGANISER = "organiser"
    TECHNICIAN = "technician"
    ALL = {ORGANISER, TECHNICIAN}


class EventStatus:
    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"
    CLOSED = "CLOSED"
    ALL = {DRAFT, ACTIVE, CLOSED}


class RepairStatus:
    SUBMITTED = "SUBMITTED"
    QUEUED = "QUEUED"
    CLAIMED = "CLAIMED"
    INSPECTING = "INSPECTING"
    REPAIRING = "REPAIRING"
    COMPLETED = "COMPLETED"
    UNREPAIRABLE = "UNREPAIRABLE"
    RELEASED = "RELEASED"

    ACTIVE_STATUSES = {CLAIMED, INSPECTING, REPAIRING}
    TERMINAL_STATUSES = {COMPLETED, UNREPAIRABLE}
    ALL = {
        SUBMITTED,
        QUEUED,
        CLAIMED,
        INSPECTING,
        REPAIRING,
        COMPLETED,
        UNREPAIRABLE,
        RELEASED,
    }


ALLOWED_STATUS_TRANSITIONS = {
    RepairStatus.SUBMITTED: {RepairStatus.QUEUED},
    RepairStatus.QUEUED: {RepairStatus.CLAIMED},
    RepairStatus.CLAIMED: {RepairStatus.INSPECTING, RepairStatus.RELEASED},
    RepairStatus.INSPECTING: {RepairStatus.REPAIRING, RepairStatus.UNREPAIRABLE},
    RepairStatus.REPAIRING: {RepairStatus.COMPLETED},
    RepairStatus.RELEASED: {RepairStatus.QUEUED},
    RepairStatus.COMPLETED: set(),
    RepairStatus.UNREPAIRABLE: set(),
}


class RepairPriority:
    LOW = "LOW"
    NORMAL = "NORMAL"
    HIGH = "HIGH"
    URGENT = "URGENT"
    ALL = {LOW, NORMAL, HIGH, URGENT}


class PartUsageStatus:
    REQUESTED = "REQUESTED"
    APPROVED = "APPROVED"
    CONSUMED = "CONSUMED"
    REJECTED = "REJECTED"
    ALL = {REQUESTED, APPROVED, CONSUMED, REJECTED}


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")
    organised_events = relationship("Event", back_populates="organiser")
    memberships = relationship("EventMember", back_populates="user", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint("role IN ('organiser', 'technician')", name="ck_users_role"),
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    csrf_token = Column(String(128), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="sessions")


class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    organiser_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    description = Column(Text, default="", nullable=False)
    location = Column(String(200), default="", nullable=False)
    event_code = Column(String(32), unique=True, nullable=False, index=True)
    status = Column(String(24), default=EventStatus.DRAFT, nullable=False, index=True)
    is_demo = Column(Boolean, default=False, nullable=False, index=True)
    start_time = Column(DateTime(timezone=True), nullable=True)
    end_time = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    organiser = relationship("User", back_populates="organised_events")
    members = relationship("EventMember", back_populates="event", cascade="all, delete-orphan")
    workstations = relationship("Workstation", back_populates="event", cascade="all, delete-orphan")
    visitors = relationship("Visitor", back_populates="event", cascade="all, delete-orphan")
    repairs = relationship("RepairRequest", back_populates="event", cascade="all, delete-orphan")
    inventory_items = relationship("InventoryItem", back_populates="event", cascade="all, delete-orphan")
    summaries = relationship("EventSummary", back_populates="event", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint("status IN ('DRAFT', 'ACTIVE', 'CLOSED')", name="ck_events_status"),
    )


class EventMember(Base):
    __tablename__ = "event_members"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    joined_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    event = relationship("Event", back_populates="members")
    user = relationship("User", back_populates="memberships")

    __table_args__ = (
        UniqueConstraint("event_id", "user_id", name="uq_event_member"),
    )


class Workstation(Base):
    __tablename__ = "workstations"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(80), nullable=False)
    is_occupied = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    event = relationship("Event", back_populates="workstations")
    repairs = relationship("RepairRequest", back_populates="workstation")

    __table_args__ = (
        UniqueConstraint("event_id", "name", name="uq_event_workstation_name"),
    )


class Visitor(Base):
    __tablename__ = "visitors"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    tracking_token_hash = Column(String(128), unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    event = relationship("Event", back_populates="visitors")
    repair = relationship("RepairRequest", back_populates="visitor", uselist=False)


class RepairRequest(Base):
    __tablename__ = "repair_requests"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    visitor_id = Column(Integer, ForeignKey("visitors.id", ondelete="CASCADE"), unique=True, nullable=False)
    device_name = Column(String(100), nullable=False)
    device_category = Column(String(64), nullable=False, index=True)
    brand = Column(String(80), default="", nullable=False)
    issue_description = Column(String(1000), nullable=False)
    photo_path = Column(String(255), nullable=True)
    status = Column(String(24), default=RepairStatus.SUBMITTED, nullable=False, index=True)
    technician_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    workstation_id = Column(Integer, ForeignKey("workstations.id", ondelete="SET NULL"), nullable=True, index=True)
    priority = Column(String(16), default=RepairPriority.NORMAL, nullable=False, index=True)
    visitor_notes = Column(String(1000), default="", nullable=False)
    submitted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    claimed_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    version = Column(Integer, default=1, nullable=False)

    event = relationship("Event", back_populates="repairs")
    visitor = relationship("Visitor", back_populates="repair")
    technician = relationship("User", foreign_keys=[technician_id])
    workstation = relationship("Workstation", back_populates="repairs")
    updates = relationship("RepairUpdate", back_populates="repair", cascade="all, delete-orphan", order_by="RepairUpdate.created_at.asc()")
    part_usages = relationship("PartUsage", back_populates="repair", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint(
            "status IN ('SUBMITTED', 'QUEUED', 'CLAIMED', 'INSPECTING', 'REPAIRING', 'COMPLETED', 'UNREPAIRABLE', 'RELEASED')",
            name="ck_repair_status",
        ),
        CheckConstraint("priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')", name="ck_repair_priority"),
        Index(
            "uq_active_repair_per_technician",
            "technician_id",
            unique=True,
            sqlite_where=text("technician_id IS NOT NULL AND status IN ('CLAIMED', 'INSPECTING', 'REPAIRING')"),
            postgresql_where=text("technician_id IS NOT NULL AND status IN ('CLAIMED', 'INSPECTING', 'REPAIRING')"),
        ),
        Index(
            "uq_active_repair_per_workstation",
            "workstation_id",
            unique=True,
            sqlite_where=text("workstation_id IS NOT NULL AND status IN ('CLAIMED', 'INSPECTING', 'REPAIRING')"),
            postgresql_where=text("workstation_id IS NOT NULL AND status IN ('CLAIMED', 'INSPECTING', 'REPAIRING')"),
        ),
    )


class RepairUpdate(Base):
    __tablename__ = "repair_updates"

    id = Column(Integer, primary_key=True, index=True)
    repair_id = Column(Integer, ForeignKey("repair_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    old_status = Column(String(24), nullable=True)
    new_status = Column(String(24), nullable=False)
    notes = Column(String(1000), default="", nullable=False)
    visible_to_visitor = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    repair = relationship("RepairRequest", back_populates="updates")
    user = relationship("User")


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    part_name = Column(String(120), nullable=False)
    description = Column(String(400), default="", nullable=False)
    quantity = Column(Integer, default=0, nullable=False)
    reserved_quantity = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    event = relationship("Event", back_populates="inventory_items")
    usages = relationship("PartUsage", back_populates="inventory_item")

    __table_args__ = (
        UniqueConstraint("event_id", "part_name", name="uq_event_part_name"),
        CheckConstraint("quantity >= 0", name="ck_inventory_qty_non_negative"),
        CheckConstraint("reserved_quantity >= 0", name="ck_inventory_reserved_non_negative"),
        CheckConstraint("reserved_quantity <= quantity", name="ck_inventory_reserved_lte_qty"),
    )


class PartUsage(Base):
    __tablename__ = "part_usage"

    id = Column(Integer, primary_key=True, index=True)
    repair_id = Column(Integer, ForeignKey("repair_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    inventory_item_id = Column(Integer, ForeignKey("inventory_items.id", ondelete="RESTRICT"), nullable=False, index=True)
    technician_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    quantity = Column(Integer, nullable=False)
    status = Column(String(24), default=PartUsageStatus.CONSUMED, nullable=False)
    idempotency_key = Column(String(100), unique=True, nullable=True)
    notes = Column(String(400), default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    repair = relationship("RepairRequest", back_populates="part_usages")
    inventory_item = relationship("InventoryItem", back_populates="usages")
    technician = relationship("User")

    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_part_usage_qty_positive"),
        CheckConstraint("status IN ('REQUESTED', 'APPROVED', 'CONSUMED', 'REJECTED')", name="ck_part_usage_status"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    repair_id = Column(Integer, ForeignKey("repair_requests.id", ondelete="SET NULL"), nullable=True)
    message = Column(String(500), nullable=False)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    user = relationship("User", back_populates="notifications")


class EventSummary(Base):
    __tablename__ = "event_summaries"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    total_repairs = Column(Integer, default=0, nullable=False)
    successful_repairs = Column(Integer, default=0, nullable=False)
    failed_repairs = Column(Integer, default=0, nullable=False)
    pending_repairs = Column(Integer, default=0, nullable=False)
    in_progress_repairs = Column(Integer, default=0, nullable=False)
    avg_repair_minutes = Column(Float, nullable=True)
    generated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    event = relationship("Event", back_populates="summaries")


class LoginAttempt(Base):
    __tablename__ = "login_attempts"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False, index=True)
    ip_hash = Column(String(128), nullable=False, index=True)
    success = Column(Boolean, default=False, nullable=False)
    attempted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class VisitorSubmissionAttempt(Base):
    __tablename__ = "visitor_submission_attempts"

    id = Column(Integer, primary_key=True, index=True)
    ip_hash = Column(String(128), nullable=False, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    attempted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
