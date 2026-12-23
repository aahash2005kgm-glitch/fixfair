from datetime import timedelta
from typing import Dict, Any

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Event,
    EventMember,
    EventStatus,
    InventoryItem,
    Notification,
    PartUsage,
    PartUsageStatus,
    RepairPriority,
    RepairRequest,
    RepairStatus,
    RepairUpdate,
    User,
    UserRole,
    Visitor,
    Workstation,
    utcnow,
)
from app.security.crypto import hash_password, hash_secret_value
from app.services.repair_service import generate_event_summary_record

DEMO_EVENT_CODE = "CBE-2026"
DEMO_SAMPLE_TRACKING_CODE = "FX-DEMO-2026-FAN1"

DEMO_TECHNICIANS = [
    ("Karthik Subramanian", "technician1@fixfair.local"),
    ("Meenakshi Sundaram", "technician2@fixfair.local"),
    ("Arun Prakash", "technician3@fixfair.local"),
    ("Divya Krishnan", "technician4@fixfair.local"),
    ("Senthil Nathan", "technician5@fixfair.local"),
]

DEMO_WORKSTATIONS = [
    "Bench A — Electrical",
    "Bench B — Electronics",
    "Bench C — Small Appliances",
]

DEMO_INVENTORY = [
    ("2.5uF Ceiling Fan Capacitor", "MKP replacement run capacitor 440V AC", 12),
    ("Thermal Fuse 130C 10A", "Safety cutoff fuse for mixer grinders & irons", 15),
    ("3-Core Power Cord (1.8m)", "ISI certified braided appliance cord", 10),
    ("USB-C Charging Port Module", "Universal solder-on receptacle board", 8),
    ("DC Barrel Jack 5.5x2.1mm", "Panel-mount power jack for lamps/routers", 9),
    ("Rocker Switch 6A SPST", "Snap-in replacement power switch", 14),
    ("Mixer Coupler Gear", "Nylon drive coupler for 550W-750W mixers", 7),
    ("Fan Blade Bearing 6202Z", "Sealed ball bearing for pedestal/ceiling fans", 6),
    ("LED Driver Board 12W", "Constant current driver for table lamps", 5),
    ("SMD Electrolytic Capacitor Kit", "Assorted 10uF-1000uF 16V-50V caps", 18),
    ("Laptop Thermal Paste Syringe", "Non-conductive high-performance compound", 4),
    ("Micro-B Solder Connector", "Replacement charging connector", 10),
    ("Copper Winding Wire Roll", "32 AWG enameled magnet wire (small spool)", 3),
    ("Ceramic Fuse 5A 250V", "Slow-blow glass/ceramic fuse", 20),
    ("AA Rechargeable Cell Pair", "NiMH 2100mAh cells for small electronics", 8),
]

DEMO_REPAIRS = [
    # Completed (8)
    ("Pedestal Fan", "Fan", "Usha", "Slow spin speed and loud hum on setting 3.", RepairPriority.NORMAL, RepairStatus.COMPLETED, 0, "Replaced 2.5uF capacitor and lubricated shaft.", 0, 1, 210),
    ("Mixer Grinder", "Kitchen Appliance", "Preethi", "Trips immediately when switched to pulse mode.", RepairPriority.HIGH, RepairStatus.COMPLETED, 1, "Installed new thermal fuse and cleaned carbon brush housing.", 1, 1, 195),
    ("LED Desk Lamp", "Lighting", "Philips", "Flickers continuously then turns off.", RepairPriority.LOW, RepairStatus.COMPLETED, 2, "Swapped failing 12W LED driver board.", 8, 1, 180),
    ("Electric Kettle", "Kitchen Appliance", "Prestige", "Power indicator off, does not heat.", RepairPriority.NORMAL, RepairStatus.COMPLETED, 3, "Replaced damaged 3-core power cord and tightened base terminal.", 2, 1, 165),
    ("ThinkPad Laptop", "Laptop", "Lenovo", "Overheating and sudden thermal shutdown after 15 mins.", RepairPriority.HIGH, RepairStatus.COMPLETED, 4, "Cleared dust from heatsink and re-applied thermal paste.", 10, 1, 150),
    ("Table Lamp", "Lighting", "Wipro", "Switch sticks and will not stay clicked on.", RepairPriority.LOW, RepairStatus.COMPLETED, 0, "Fitted new 6A SPST rocker switch.", 5, 1, 135),
    ("Ceiling Fan", "Fan", "Crompton", "Rattling noise at medium speed.", RepairPriority.NORMAL, RepairStatus.COMPLETED, 1, "Replaced worn 6202Z bearing and balanced blades.", 7, 1, 120),
    ("Wall Adapter Charger", "Power", "Anker", "Loose DC barrel plug causing intermittent charging.", RepairPriority.NORMAL, RepairStatus.COMPLETED, 2, "Re-soldered new 5.5x2.1mm DC barrel jack.", 4, 1, 105),
    # Unrepairable (2)
    ("Cracked Smartphone Display", "Phone", "Redmi", "Touch completely dead after liquid immersion.", RepairPriority.NORMAL, RepairStatus.UNREPAIRABLE, 3, "Severe motherboard corrosion beyond community bench scope. Advised data backup & recycling.", None, 0, 140),
    ("Microwave Control Board", "Kitchen Appliance", "IFB", "Shorted high-voltage transformer and burnt PCB traces.", RepairPriority.HIGH, RepairStatus.UNREPAIRABLE, 4, "Unsafe HV fault & unavailable proprietary controller board.", None, 0, 115),
    # Active (3 occupying the 3 workstations, assigned to tech1, tech2, tech3)
    ("Table Fan", "Fan", "Bajaj", "Does not rotate on any speed button, light buzzing sound.", RepairPriority.HIGH, RepairStatus.REPAIRING, 0, "Inspecting run capacitor and motor winding resistance.", 0, 1, 55),
    ("Android Smartphone", "Phone", "Samsung", "Battery charges only when cable is bent upward.", RepairPriority.NORMAL, RepairStatus.INSPECTING, 1, "Checking USB-C port pins for cold solder joints.", None, 0, 42),
    ("Dry Electric Iron", "Kitchen Appliance", "Havells", "Indicator glows briefly then cuts power.", RepairPriority.NORMAL, RepairStatus.CLAIMED, 2, "Claimed and assigned to Bench C.", None, 0, 30),
    # Queued (7 available in queue)
    ("Steam Iron", "Kitchen Appliance", "Philips", "Water leaks from soleplate seam when heated.", RepairPriority.NORMAL, RepairStatus.QUEUED, None, "", None, 0, 26),
    ("Dell Latitude Laptop", "Laptop", "Dell", "No display output, fans spin at max speed.", RepairPriority.URGENT, RepairStatus.QUEUED, None, "", None, 0, 22),
    ("Mixer Jar Assembly", "Kitchen Appliance", "Butterfly", "Blade shaft jammed and coupler teeth stripped.", RepairPriority.NORMAL, RepairStatus.QUEUED, None, "", None, 0, 18),
    ("Rechargeable Emergency Light", "Lighting", "Eveready", "Holds charge for less than 5 minutes.", RepairPriority.LOW, RepairStatus.QUEUED, None, "", None, 0, 15),
    ("Portable Bluetooth Speaker", "Audio", "JBL", "Micro-USB port pushed inside chassis.", RepairPriority.NORMAL, RepairStatus.QUEUED, None, "", None, 0, 12),
    ("Tower Fan", "Fan", "Orient", "Oscillation motor clicks without turning.", RepairPriority.LOW, RepairStatus.QUEUED, None, "", None, 0, 9),
    ("Toaster", "Kitchen Appliance", "Morphy Richards", "Lever does not latch down when plugged in.", RepairPriority.NORMAL, RepairStatus.QUEUED, None, "", None, 0, 5),
]


def load_demo_data(db: Session) -> Dict[str, Any]:
    """Idempotently load Coimbatore Community Repair Day without overwriting real events."""
    settings = get_settings()
    if not settings.ENABLE_DEMO_MODE:
        raise ValueError("Demo mode is disabled in this environment.")

    existing_demo = db.query(Event).filter(Event.event_code == DEMO_EVENT_CODE, Event.is_demo.is_(True)).first()
    if existing_demo:
        return {
            "loaded": False,
            "message": "Demo data is already loaded.",
            "event_id": existing_demo.id,
            "event_code": existing_demo.event_code,
            "sample_tracking_code": DEMO_SAMPLE_TRACKING_CODE,
            "credentials": {
                "organiser": {"email": "organiser@fixfair.local", "password": settings.DEMO_ORGANISER_PASSWORD},
                "technicians": [
                    {"email": "technician1@fixfair.local", "password": settings.DEMO_TECHNICIAN_PASSWORD},
                    {"email": "technician2@fixfair.local", "password": settings.DEMO_TECHNICIAN_PASSWORD},
                ],
            },
        }

    now = utcnow()

    # Ensure organiser
    organiser = db.query(User).filter(User.email == "organiser@fixfair.local").first()
    if not organiser:
        organiser = User(
            name="Ananya Ramanathan",
            email="organiser@fixfair.local",
            password_hash=hash_password(settings.DEMO_ORGANISER_PASSWORD),
            role=UserRole.ORGANISER,
            is_active=True,
            is_demo=True,
            created_at=now - timedelta(hours=5),
        )
        db.add(organiser)
        db.flush()

    # Ensure 5 technicians
    techs = []
    for name, email in DEMO_TECHNICIANS:
        tech = db.query(User).filter(User.email == email).first()
        if not tech:
            tech = User(
                name=name,
                email=email,
                password_hash=hash_password(settings.DEMO_TECHNICIAN_PASSWORD),
                role=UserRole.TECHNICIAN,
                is_active=True,
                is_demo=True,
                created_at=now - timedelta(hours=5),
            )
            db.add(tech)
            db.flush()
        techs.append(tech)

    # Create demo event
    event = Event(
        organiser_id=organiser.id,
        name="Coimbatore Community Repair Day",
        description=(
            "Free community repair café hosted at RS Puram Community Hall. "
            "Bring fans, lamps, mixers, phones, and laptops to fix together with volunteer technicians."
        ),
        location="RS Puram Community Hall, Coimbatore",
        event_code=DEMO_EVENT_CODE,
        status=EventStatus.ACTIVE,
        is_demo=True,
        start_time=now - timedelta(hours=4),
        end_time=now + timedelta(hours=4),
        created_at=now - timedelta(hours=5),
    )
    db.add(event)
    db.flush()

    # Event members
    for tech in techs:
        db.add(EventMember(event_id=event.id, user_id=tech.id, joined_at=now - timedelta(hours=4)))

    # 3 Workstations (initially occupied by the 3 active repairs)
    workstations = []
    for idx, ws_name in enumerate(DEMO_WORKSTATIONS):
        ws = Workstation(
            event_id=event.id,
            name=ws_name,
            is_occupied=True,
            created_at=now - timedelta(hours=4),
        )
        db.add(ws)
        db.flush()
        workstations.append(ws)

    # 15 Inventory items
    inv_items = []
    for part_name, desc, qty in DEMO_INVENTORY:
        item = InventoryItem(
            event_id=event.id,
            part_name=part_name,
            description=desc,
            quantity=qty,
            reserved_quantity=0,
            created_at=now - timedelta(hours=4),
        )
        db.add(item)
        db.flush()
        inv_items.append(item)

    # 20 Repairs + histories + part usage
    active_ws_idx = 0
    for idx, (device_name, cat, brand, issue, prio, st, tech_idx, notes, inv_idx, used_qty, mins_ago) in enumerate(DEMO_REPAIRS):
        submitted = now - timedelta(minutes=mins_ago)
        # Use one known demo tracking token for the active Table Fan so anyone can test visitor tracking immediately
        raw_code = DEMO_SAMPLE_TRACKING_CODE if device_name == "Table Fan" else f"FX-DM{idx:02d}-{mins_ago:04d}-CB26"
        visitor = Visitor(
            event_id=event.id,
            tracking_token_hash=hash_secret_value(raw_code),
            created_at=submitted,
        )
        db.add(visitor)
        db.flush()

        tech = techs[tech_idx] if tech_idx is not None else None
        ws = None
        if st in RepairStatus.ACTIVE_STATUSES:
            ws = workstations[active_ws_idx]
            active_ws_idx += 1

        claimed_at = submitted + timedelta(minutes=6) if tech else None
        completed_at = submitted + timedelta(minutes=34) if st in RepairStatus.TERMINAL_STATUSES else None

        repair = RepairRequest(
            event_id=event.id,
            visitor_id=visitor.id,
            device_name=device_name,
            device_category=cat,
            brand=brand,
            issue_description=issue,
            photo_path=None,
            status=st,
            technician_id=tech.id if tech else None,
            workstation_id=ws.id if ws else None,
            priority=prio,
            visitor_notes=notes,
            submitted_at=submitted,
            claimed_at=claimed_at,
            completed_at=completed_at,
            version=1,
        )
        db.add(repair)
        db.flush()

        # Build realistic status timeline
        db.add(RepairUpdate(repair_id=repair.id, user_id=None, old_status=None, new_status=RepairStatus.SUBMITTED, notes="Device registered at front desk.", visible_to_visitor=True, created_at=submitted))
        db.add(RepairUpdate(repair_id=repair.id, user_id=None, old_status=RepairStatus.SUBMITTED, new_status=RepairStatus.QUEUED, notes="Added to community repair queue.", visible_to_visitor=True, created_at=submitted + timedelta(seconds=10)))
        if tech and st in (RepairStatus.CLAIMED, RepairStatus.INSPECTING, RepairStatus.REPAIRING, RepairStatus.COMPLETED, RepairStatus.UNREPAIRABLE):
            db.add(RepairUpdate(repair_id=repair.id, user_id=tech.id, old_status=RepairStatus.QUEUED, new_status=RepairStatus.CLAIMED, notes=f"Claimed by {tech.name}.", visible_to_visitor=True, created_at=claimed_at))
        if tech and st in (RepairStatus.INSPECTING, RepairStatus.REPAIRING, RepairStatus.COMPLETED, RepairStatus.UNREPAIRABLE):
            db.add(RepairUpdate(repair_id=repair.id, user_id=tech.id, old_status=RepairStatus.CLAIMED, new_status=RepairStatus.INSPECTING, notes="Bench inspection started.", visible_to_visitor=True, created_at=claimed_at + timedelta(minutes=5)))
        if tech and st in (RepairStatus.REPAIRING, RepairStatus.COMPLETED):
            db.add(RepairUpdate(repair_id=repair.id, user_id=tech.id, old_status=RepairStatus.INSPECTING, new_status=RepairStatus.REPAIRING, notes=notes or "Repair work in progress.", visible_to_visitor=True, created_at=claimed_at + timedelta(minutes=12)))
        if tech and st == RepairStatus.COMPLETED:
            db.add(RepairUpdate(repair_id=repair.id, user_id=tech.id, old_status=RepairStatus.REPAIRING, new_status=RepairStatus.COMPLETED, notes=notes or "Repair completed and safety-tested.", visible_to_visitor=True, created_at=completed_at))
        if tech and st == RepairStatus.UNREPAIRABLE:
            db.add(RepairUpdate(repair_id=repair.id, user_id=tech.id, old_status=RepairStatus.INSPECTING, new_status=RepairStatus.UNREPAIRABLE, notes=notes, visible_to_visitor=True, created_at=completed_at))

        if inv_idx is not None and used_qty > 0 and tech:
            item = inv_items[inv_idx]
            if st == RepairStatus.REPAIRING:
                # Pending request reserving stock
                item.reserved_quantity += used_qty
                db.add(
                    PartUsage(
                        repair_id=repair.id,
                        inventory_item_id=item.id,
                        technician_id=tech.id,
                        quantity=used_qty,
                        status=PartUsageStatus.REQUESTED,
                        notes="Requested for active motor/capacitor test.",
                        created_at=now - timedelta(minutes=15),
                    )
                )
            else:
                # Consumed part
                item.quantity = max(0, item.quantity - used_qty)
                db.add(
                    PartUsage(
                        repair_id=repair.id,
                        inventory_item_id=item.id,
                        technician_id=tech.id,
                        quantity=used_qty,
                        status=PartUsageStatus.CONSUMED,
                        notes=notes[:120],
                        created_at=completed_at or now,
                    )
                )

    # Sample notifications
    db.add(Notification(user_id=organiser.id, message="Coimbatore Community Repair Day is active with 20 devices registered.", is_read=False, created_at=now - timedelta(minutes=5)))
    db.add(Notification(user_id=organiser.id, message="Karthik Subramanian requested 1x 2.5uF Ceiling Fan Capacitor for Table Fan.", is_read=False, created_at=now - timedelta(minutes=15)))
    db.add(Notification(user_id=organiser.id, message="Repair 'Ceiling Fan' marked COMPLETED by Meenakshi Sundaram.", is_read=True, created_at=now - timedelta(minutes=86)))

    db.commit()
    generate_event_summary_record(db, event.id)

    return {
        "loaded": True,
        "message": "Demo data loaded successfully.",
        "event_id": event.id,
        "event_code": event.event_code,
        "sample_tracking_code": DEMO_SAMPLE_TRACKING_CODE,
        "credentials": {
            "organiser": {"email": "organiser@fixfair.local", "password": settings.DEMO_ORGANISER_PASSWORD},
            "technicians": [
                {"email": "technician1@fixfair.local", "password": settings.DEMO_TECHNICIAN_PASSWORD},
                {"email": "technician2@fixfair.local", "password": settings.DEMO_TECHNICIAN_PASSWORD},
            ],
        },
    }


def reset_demo_data(db: Session) -> Dict[str, Any]:
    """Safely delete ONLY demo events and demo users without touching real events."""
    demo_events = db.query(Event).filter(Event.is_demo.is_(True)).all()
    deleted_events = len(demo_events)
    for ev in demo_events:
        db.delete(ev)
    db.flush()

    # Delete demo users who do not own or belong to any real event
    demo_users = db.query(User).filter(User.is_demo.is_(True)).all()
    deleted_users = 0
    for u in demo_users:
        owns_real = db.query(Event.id).filter(Event.organiser_id == u.id, Event.is_demo.is_(False)).first()
        in_real = (
            db.query(EventMember.id)
            .join(Event, Event.id == EventMember.event_id)
            .filter(EventMember.user_id == u.id, Event.is_demo.is_(False))
            .first()
        )
        if not owns_real and not in_real:
            db.delete(u)
            deleted_users += 1

    db.commit()
    return {
        "reset": True,
        "deleted_demo_events": deleted_events,
        "deleted_demo_users": deleted_users,
        "message": "Demo data reset safely. Real events were untouched.",
    }
