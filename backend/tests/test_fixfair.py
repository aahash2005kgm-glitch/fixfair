import io
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from PIL import Image

from app.config import get_settings
from app.main import app
from app.models import Event, RepairRequest, User, UserRole, Workstation, InventoryItem, RepairStatus
from app.services.repair_service import (
    claim_repair_atomic,
    use_or_request_part_atomic,
)


def _csrf_headers(client: TestClient) -> dict:
    token = client.cookies.get("fixfair_csrf", "")
    return {"X-CSRF-Token": token} if token else {}


def _register_and_login_organiser(client: TestClient, email: str, name: str = "Org One", password: str = "StrongPass!123"):
    r = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()


def _create_started_event(client: TestClient, code: str = "TEST-01"):
    r = client.post(
        "/api/events",
        json={"name": "Coimbatore Test Fair", "description": "Community fix day", "location": "Hall A", "event_code": code},
        headers=_csrf_headers(client),
    )
    assert r.status_code == 201, r.text
    ev = r.json()
    rs = client.post(f"/api/events/{ev['id']}/start", headers=_csrf_headers(client))
    assert rs.status_code == 200, rs.text
    return rs.json()


def _add_technician(org_client: TestClient, event_id: int, email: str, name: str, password: str = "TechPass!123"):
    r = org_client.post(
        "/api/auth/technicians",
        json={"name": name, "email": email, "password": password, "event_id": event_id},
        headers=_csrf_headers(org_client),
    )
    assert r.status_code == 201, r.text
    return r.json()


def _add_workstation(org_client: TestClient, event_id: int, name: str):
    r = org_client.post(
        "/api/workstations",
        json={"event_id": event_id, "name": name},
        headers=_csrf_headers(org_client),
    )
    assert r.status_code == 201, r.text
    return r.json()


def _add_inventory(org_client: TestClient, event_id: int, part_name: str, quantity: int):
    r = org_client.post(
        "/api/inventory",
        json={"event_id": event_id, "part_name": part_name, "description": "Test part", "quantity": quantity},
        headers=_csrf_headers(org_client),
    )
    assert r.status_code == 201, r.text
    return r.json()


def _login_new_client(email: str, password: str) -> TestClient:
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return c


def _submit_visitor_device(client: TestClient, event_code: str, device_name: str = "Pedestal Fan", category: str = "Fan"):
    r = client.post(
        f"/api/public/events/{event_code}/repairs",
        data={
            "device_name": device_name,
            "device_category": category,
            "brand": "Usha",
            "issue_description": "Fan blades turn slowly and hum loudly.",
            "priority": "NORMAL",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_auth_csrf_and_invalid_credentials(client: TestClient):
    _register_and_login_organiser(client, "org@test.local")

    # Missing CSRF token on state-changing call is rejected
    r_no_csrf = client.post(
        "/api/events",
        json={"name": "Blocked Event", "description": "", "location": "Hall"},
    )
    assert r_no_csrf.status_code == 403

    # Logout revokes session
    r_out = client.post("/api/auth/logout", headers=_csrf_headers(client))
    assert r_out.status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    # Invalid credentials return 401
    r_bad = client.post("/api/auth/login", json={"email": "org@test.local", "password": "wrong"})
    assert r_bad.status_code == 401


def test_login_rate_limit(client: TestClient):
    _register_and_login_organiser(client, "limit@test.local")
    client.post("/api/auth/logout", headers=_csrf_headers(client))

    for _ in range(5):
        r = client.post("/api/auth/login", json={"email": "limit@test.local", "password": "bad"})
        assert r.status_code == 401

    # 6th attempt within 15 min must be rate-limited
    r6 = client.post("/api/auth/login", json={"email": "limit@test.local", "password": "StrongPass!123"})
    assert r6.status_code == 429


def test_role_permissions_and_event_ownership():
    org_a = TestClient(app)
    _register_and_login_organiser(org_a, "orga@test.local", "Org A")
    ev_a = _create_started_event(org_a, "EV-AAAA")
    _add_technician(org_a, ev_a["id"], "tech@test.local", "Tech One")

    org_b = TestClient(app)
    _register_and_login_organiser(org_b, "orgb@test.local", "Org B")
    # Org B must not access Org A's event
    assert org_b.get(f"/api/events/{ev_a['id']}").status_code == 403
    assert org_b.get(f"/api/events/{ev_a['id']}/summary").status_code == 403
    assert org_b.get(f"/api/events/{ev_a['id']}/export").status_code == 403

    # Technician must not access organiser-only actions
    tech = _login_new_client("tech@test.local", "TechPass!123")
    r_create_ev = tech.post(
        "/api/events",
        json={"name": "Rogue Event", "description": "", "location": ""},
        headers=_csrf_headers(tech),
    )
    assert r_create_ev.status_code == 403
    r_create_ws = tech.post(
        "/api/workstations",
        json={"event_id": ev_a["id"], "name": "Bench Rogue"},
        headers=_csrf_headers(tech),
    )
    assert r_create_ws.status_code == 403


def test_full_core_workflow_and_visitor_privacy():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@flow.local")
    ev = _create_started_event(org, "FLOW-01")
    ws = _add_workstation(org, ev["id"], "Bench A")
    _add_technician(org, ev["id"], "tech@flow.local", "Karthik")

    visitor = TestClient(app)
    sub1 = _submit_visitor_device(visitor, ev["event_code"], "Table Fan")
    sub2 = _submit_visitor_device(visitor, ev["event_code"], "Mixer Grinder", "Kitchen Appliance")
    assert sub1["tracking_code"] != sub2["tracking_code"]

    # Wrong tracking code returns 404
    assert visitor.get("/api/public/repairs/FX-NOPE-0000-0000").status_code == 404

    # Visitor sees only their own device
    t1 = visitor.get(f"/api/public/repairs/{sub1['tracking_code']}")
    assert t1.status_code == 200
    assert t1.json()["device_name"] == "Table Fan"
    assert t1.json()["status"] == "QUEUED"

    # Technician claims, inspects, repairs, completes
    tech = _login_new_client("tech@flow.local", "TechPass!123")
    avail = tech.get(f"/api/repairs?event_id={ev['id']}&available=true").json()
    assert len(avail) == 2

    # Invalid jump QUEUED -> COMPLETED must be rejected
    bad_jump = tech.patch(
        f"/api/repairs/{sub1['repair_id']}/status",
        json={"status": "COMPLETED", "notes": "skip", "visible_to_visitor": True},
        headers=_csrf_headers(tech),
    )
    assert bad_jump.status_code in (403, 409)

    # Claim
    r_claim = tech.post(
        f"/api/repairs/{sub1['repair_id']}/claim",
        json={"workstation_id": ws["id"]},
        headers=_csrf_headers(tech),
    )
    assert r_claim.status_code == 200
    assert r_claim.json()["status"] == "CLAIMED"

    # Workstation is now occupied
    ws_list = org.get(f"/api/workstations?event_id={ev['id']}").json()
    assert ws_list[0]["is_occupied"] is True

    # Progress through workflow
    for next_st, note in [
        ("INSPECTING", "Opened housing and tested capacitor."),
        ("REPAIRING", "Replacing 2.5uF run capacitor."),
        ("COMPLETED", "Tested all 3 speeds — running smoothly."),
    ]:
        rs = tech.patch(
            f"/api/repairs/{sub1['repair_id']}/status",
            json={"status": next_st, "notes": note, "visible_to_visitor": True},
            headers=_csrf_headers(tech),
        )
        assert rs.status_code == 200, rs.text
        assert rs.json()["status"] == next_st

    # Workstation automatically freed on completion
    ws_after = org.get(f"/api/workstations?event_id={ev['id']}").json()
    assert ws_after[0]["is_occupied"] is False

    # Visitor sees final outcome and full timeline
    t_final = visitor.get(f"/api/public/repairs/{sub1['tracking_code']}").json()
    assert t_final["status"] == "COMPLETED"
    assert t_final["technician_name"] == "Karthik"
    assert len(t_final["timeline"]) >= 5

    # Summary & CSV export work
    r_sum = org.post(f"/api/events/{ev['id']}/summary/generate", headers=_csrf_headers(org))
    assert r_sum.status_code == 201
    assert r_sum.json()["successful_repairs"] == 1

    r_csv = org.get(f"/api/events/{ev['id']}/export")
    assert r_csv.status_code == 200
    assert "text/csv" in r_csv.headers["content-type"]
    assert "Table Fan" in r_csv.text


def test_release_and_unrepairable_transitions():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@rel.local")
    ev = _create_started_event(org, "REL-01")
    ws = _add_workstation(org, ev["id"], "Bench 1")
    _add_technician(org, ev["id"], "tech@rel.local", "Arun")
    visitor = TestClient(app)
    sub = _submit_visitor_device(visitor, ev["event_code"], "Dead Phone", "Phone")
    tech = _login_new_client("tech@rel.local", "TechPass!123")

    # Claim -> Release -> Queued frees bench
    assert tech.post(
        f"/api/repairs/{sub['repair_id']}/claim",
        json={"workstation_id": ws["id"]},
        headers=_csrf_headers(tech),
    ).status_code == 200
    rel = tech.post(
        f"/api/repairs/{sub['repair_id']}/release",
        json={"notes": "Need soldering tech"},
        headers=_csrf_headers(tech),
    )
    assert rel.status_code == 200
    assert rel.json()["status"] == "QUEUED"
    assert org.get(f"/api/workstations?event_id={ev['id']}").json()[0]["is_occupied"] is False

    # Re-claim -> Inspecting -> Unrepairable frees bench
    assert tech.post(
        f"/api/repairs/{sub['repair_id']}/claim",
        json={"workstation_id": ws["id"]},
        headers=_csrf_headers(tech),
    ).status_code == 200
    assert tech.patch(
        f"/api/repairs/{sub['repair_id']}/status",
        json={"status": "INSPECTING", "notes": "Water damage check", "visible_to_visitor": True},
        headers=_csrf_headers(tech),
    ).status_code == 200
    assert tech.patch(
        f"/api/repairs/{sub['repair_id']}/status",
        json={"status": "UNREPAIRABLE", "notes": "Board corroded", "visible_to_visitor": True},
        headers=_csrf_headers(tech),
    ).status_code == 200
    assert org.get(f"/api/workstations?event_id={ev['id']}").json()[0]["is_occupied"] is False


def test_simultaneous_repair_claim_conflict(db_session_factory):
    org = TestClient(app)
    _register_and_login_organiser(org, "org@conc1.local")
    ev = _create_started_event(org, "CONC-01")
    ws1 = _add_workstation(org, ev["id"], "Bench 1")
    ws2 = _add_workstation(org, ev["id"], "Bench 2")
    t1 = _add_technician(org, ev["id"], "t1@conc1.local", "Tech 1")
    t2 = _add_technician(org, ev["id"], "t2@conc1.local", "Tech 2")
    sub = _submit_visitor_device(TestClient(app), ev["event_code"], "Laptop")

    def attempt_claim(tech_id: int, ws_id: int):
        db = db_session_factory()
        try:
            tech = db.query(User).filter(User.id == tech_id).first()
            claim_repair_atomic(db, sub["repair_id"], tech, ws_id)
            return 200
        except Exception as exc:
            return getattr(exc, "status_code", 500)
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as ex:
        f1 = ex.submit(attempt_claim, t1["id"], ws1["id"])
        f2 = ex.submit(attempt_claim, t2["id"], ws2["id"])
        codes = sorted([f1.result(), f2.result()])

    assert codes == [200, 409], f"Expected [200, 409], got {codes}"

    # Verify exactly 1 occupied workstation and 1 claimed repair
    db = db_session_factory()
    try:
        rep = db.query(RepairRequest).filter(RepairRequest.id == sub["repair_id"]).first()
        assert rep.status == RepairStatus.CLAIMED
        occupied = db.query(Workstation).filter(Workstation.event_id == ev["id"], Workstation.is_occupied.is_(True)).count()
        assert occupied == 1
    finally:
        db.close()


def test_simultaneous_workstation_conflict(db_session_factory):
    org = TestClient(app)
    _register_and_login_organiser(org, "org@conc2.local")
    ev = _create_started_event(org, "CONC-02")
    ws = _add_workstation(org, ev["id"], "Shared Bench")
    t1 = _add_technician(org, ev["id"], "t1@conc2.local", "Tech 1")
    t2 = _add_technician(org, ev["id"], "t2@conc2.local", "Tech 2")
    sub1 = _submit_visitor_device(TestClient(app), ev["event_code"], "Fan A")
    sub2 = _submit_visitor_device(TestClient(app), ev["event_code"], "Fan B")

    def attempt_claim(repair_id: int, tech_id: int):
        db = db_session_factory()
        try:
            tech = db.query(User).filter(User.id == tech_id).first()
            claim_repair_atomic(db, repair_id, tech, ws["id"])
            return 200
        except Exception as exc:
            return getattr(exc, "status_code", 500)
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as ex:
        codes = sorted([
            ex.submit(attempt_claim, sub1["repair_id"], t1["id"]).result(),
            ex.submit(attempt_claim, sub2["repair_id"], t2["id"]).result(),
        ])

    assert codes == [200, 409], f"Expected [200, 409], got {codes}"


def test_simultaneous_inventory_consumption_never_negative(db_session_factory):
    org = TestClient(app)
    _register_and_login_organiser(org, "org@inv.local")
    ev = _create_started_event(org, "INV-01")
    ws1 = _add_workstation(org, ev["id"], "Bench 1")
    ws2 = _add_workstation(org, ev["id"], "Bench 2")
    t1 = _add_technician(org, ev["id"], "t1@inv.local", "Tech 1")
    t2 = _add_technician(org, ev["id"], "t2@inv.local", "Tech 2")
    item = _add_inventory(org, ev["id"], "Fan Motor", 3)

    sub1 = _submit_visitor_device(TestClient(app), ev["event_code"], "Fan 1")
    sub2 = _submit_visitor_device(TestClient(app), ev["event_code"], "Fan 2")

    tc1 = _login_new_client("t1@inv.local", "TechPass!123")
    tc2 = _login_new_client("t2@inv.local", "TechPass!123")
    assert tc1.post(f"/api/repairs/{sub1['repair_id']}/claim", json={"workstation_id": ws1["id"]}, headers=_csrf_headers(tc1)).status_code == 200
    assert tc2.post(f"/api/repairs/{sub2['repair_id']}/claim", json={"workstation_id": ws2["id"]}, headers=_csrf_headers(tc2)).status_code == 200

    def take_two(repair_id: int, tech_id: int):
        db = db_session_factory()
        try:
            tech = db.query(User).filter(User.id == tech_id).first()
            use_or_request_part_atomic(db, repair_id, tech, item["id"], 2, "CONSUME")
            return 200
        except Exception as exc:
            return getattr(exc, "status_code", 500)
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as ex:
        codes = sorted([
            ex.submit(take_two, sub1["repair_id"], t1["id"]).result(),
            ex.submit(take_two, sub2["repair_id"], t2["id"]).result(),
        ])

    # Available = 3; two simultaneous requests of 2 -> exactly one succeeds
    assert codes == [200, 409], f"Expected [200, 409], got {codes}"

    db = db_session_factory()
    try:
        refreshed = db.query(InventoryItem).filter(InventoryItem.id == item["id"]).first()
        assert refreshed.quantity == 1
        assert refreshed.reserved_quantity == 0
    finally:
        db.close()


def test_idempotent_part_consumption():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@idem.local")
    ev = _create_started_event(org, "IDEM-01")
    ws = _add_workstation(org, ev["id"], "Bench 1")
    _add_technician(org, ev["id"], "t1@idem.local", "Tech 1")
    item = _add_inventory(org, ev["id"], "Fuse 5A", 5)
    sub = _submit_visitor_device(TestClient(app), ev["event_code"], "Iron")
    tc = _login_new_client("t1@idem.local", "TechPass!123")
    assert tc.post(f"/api/repairs/{sub['repair_id']}/claim", json={"workstation_id": ws["id"]}, headers=_csrf_headers(tc)).status_code == 200

    payload = {"inventory_item_id": item["id"], "quantity": 2, "action": "CONSUME", "notes": "blown", "idempotency_key": "unique-key-1"}
    r1 = tc.post(f"/api/repairs/{sub['repair_id']}/parts", json=payload, headers=_csrf_headers(tc))
    r2 = tc.post(f"/api/repairs/{sub['repair_id']}/parts", json=payload, headers=_csrf_headers(tc))
    assert r1.status_code == 201 and r2.status_code == 201
    assert r1.json()["id"] == r2.json()["id"]
    inv = org.get(f"/api/inventory?event_id={ev['id']}").json()[0]
    assert inv["quantity"] == 3  # deducted once, not twice


def test_event_closure_rules():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@close.local")
    ev = _create_started_event(org, "CLS-01")
    ws = _add_workstation(org, ev["id"], "Bench 1")
    _add_technician(org, ev["id"], "t1@close.local", "Tech 1")
    item = _add_inventory(org, ev["id"], "Cord", 4)
    sub = _submit_visitor_device(TestClient(app), ev["event_code"], "Lamp")

    # Close event
    assert org.post(f"/api/events/{ev['id']}/close", headers=_csrf_headers(org)).status_code == 200

    # New submission rejected
    r_sub = TestClient(app).post(
        f"/api/public/events/{ev['event_code']}/repairs",
        data={"device_name": "Fan", "device_category": "Fan", "issue_description": "Stopped spinning"},
    )
    assert r_sub.status_code == 409

    # New claim rejected
    tc = _login_new_client("t1@close.local", "TechPass!123")
    r_claim = tc.post(
        f"/api/repairs/{sub['repair_id']}/claim",
        json={"workstation_id": ws["id"]},
        headers=_csrf_headers(tc),
    )
    assert r_claim.status_code == 409

    # Inventory edit rejected
    r_inv = org.patch(f"/api/inventory/{item['id']}", json={"quantity": 10}, headers=_csrf_headers(org))
    assert r_inv.status_code == 409

    # Reports and CSV export still allowed
    assert org.post(f"/api/events/{ev['id']}/summary/generate", headers=_csrf_headers(org)).status_code == 201
    assert org.get(f"/api/events/{ev['id']}/export").status_code == 200


def test_websocket_auth_and_broadcast():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@ws.local")
    ev = _create_started_event(org, "WS-01")

    # Unauthenticated WS connection rejected
    anon = TestClient(app)
    try:
        with anon.websocket_connect(f"/ws/events/{ev['id']}") as ws_conn:
            ws_conn.receive_json()
            assert False, "Should have closed unauthenticated websocket"
    except Exception:
        pass

    # Authenticated organiser receives live REPAIR_CREATED event
    with org.websocket_connect(f"/ws/events/{ev['id']}") as ws_conn:
        conn_msg = ws_conn.receive_json()
        assert conn_msg["type"] == "CONNECTED"
        sub = _submit_visitor_device(TestClient(app), ev["event_code"], "Mixer")
        broadcast = ws_conn.receive_json()
        assert broadcast["type"] == "REPAIR_CREATED"
        assert broadcast["payload"]["repair_id"] == sub["repair_id"]
        assert "tracking_code" not in broadcast["payload"]

    # Visitor WS rejects wrong token, accepts valid token
    try:
        with anon.websocket_connect(f"/ws/repairs/{sub['repair_id']}?tracking_code=FX-WRONG-CODE-1234") as bad_ws:
            bad_ws.receive_json()
            assert False, "Should reject invalid tracking code"
    except Exception:
        pass

    with anon.websocket_connect(f"/ws/repairs/{sub['repair_id']}?tracking_code={sub['tracking_code']}") as vis_ws:
        assert vis_ws.receive_json()["type"] == "CONNECTED"


def test_upload_validation_and_valid_image():
    org = TestClient(app)
    _register_and_login_organiser(org, "org@up.local")
    ev = _create_started_event(org, "UP-01")

    visitor = TestClient(app)
    # Non-image file rejected
    r_bad = visitor.post(
        f"/api/public/events/{ev['event_code']}/repairs",
        data={"device_name": "Lamp", "device_category": "Lighting", "issue_description": "Broken switch"},
        files={"photo": ("evil.txt", b"not an image", "text/plain")},
    )
    assert r_bad.status_code == 400

    # Oversized (>5 MB) image rejected
    oversized = b"\x00" * (5 * 1024 * 1024 + 1024)
    r_big = visitor.post(
        f"/api/public/events/{ev['event_code']}/repairs",
        data={"device_name": "Lamp", "device_category": "Lighting", "issue_description": "Broken switch"},
        files={"photo": ("big.png", oversized, "image/png")},
    )
    assert r_big.status_code == 413

    # Valid PNG accepted and re-encoded
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(36, 87, 214)).save(buf, format="PNG")
    buf.seek(0)
    r_ok = visitor.post(
        f"/api/public/events/{ev['event_code']}/repairs",
        data={"device_name": "Lamp", "device_category": "Lighting", "issue_description": "Broken switch"},
        files={"photo": ("lamp.png", buf.getvalue(), "image/png")},
    )
    assert r_ok.status_code == 201, r_ok.text
    track = visitor.get(f"/api/public/repairs/{r_ok.json()['tracking_code']}").json()
    assert track["photo_path"].startswith("/uploads/")


def test_demo_mode_idempotent_and_safe_reset():
    # Create a real event first
    org = TestClient(app)
    _register_and_login_organiser(org, "real@fixfair.local")
    real_ev = _create_started_event(org, "REAL-01")

    # Load demo twice (idempotent)
    r1 = org.post("/api/demo/load")
    assert r1.status_code == 200 and r1.json()["loaded"] is True
    r2 = org.post("/api/demo/load")
    assert r2.status_code == 200 and r2.json()["loaded"] is False

    # Reset demo safely without touching REAL-01
    r_bad = org.post("/api/demo/reset", json={"confirm": "wrong"})
    assert r_bad.status_code == 400
    r_reset = org.post("/api/demo/reset", json={"confirm": "RESET DEMO"})
    assert r_reset.status_code == 200
    assert r_reset.json()["reset"] is True

    # Real event is still intact
    assert org.get(f"/api/events/{real_ev['id']}").status_code == 200
    assert org.get("/api/public/events/CBE-2026").status_code == 404


def test_demo_accounts_can_authenticate_and_track_sample_device():
    c = TestClient(app)
    r_load = c.post("/api/demo/load")
    assert r_load.status_code == 200
    data = r_load.json()

    org = _login_new_client("organiser@fixfair.local", data["credentials"]["organiser"]["password"])
    assert org.get("/api/auth/me").json()["user"]["role"] == "organiser"

    tech1 = _login_new_client("technician1@fixfair.local", data["credentials"]["technicians"][0]["password"])
    assert tech1.get("/api/auth/me").json()["user"]["role"] == "technician"

    track = TestClient(app).get(f"/api/public/repairs/{data['sample_tracking_code']}")
    assert track.status_code == 200
    assert track.json()["device_name"] == "Table Fan"


def test_visitor_submission_rate_limit(monkeypatch):
    monkeypatch.setenv("VISITOR_SUBMISSION_MAX", "3")
    get_settings.cache_clear()
    try:
        org = TestClient(app)
        _register_and_login_organiser(org, "org@vlim.local")
        ev = _create_started_event(org, "VLIM-01")

        visitor = TestClient(app)
        for i in range(3):
            r = visitor.post(
                f"/api/public/events/{ev['event_code']}/repairs",
                data={
                    "device_name": f"Device {i}",
                    "device_category": "Fan",
                    "issue_description": "Test issue description",
                },
            )
            assert r.status_code == 201, r.text

        r4 = visitor.post(
            f"/api/public/events/{ev['event_code']}/repairs",
            data={
                "device_name": "Device 4",
                "device_category": "Fan",
                "issue_description": "Should hit rate limit",
            },
        )
        assert r4.status_code == 429
    finally:
        monkeypatch.setenv("VISITOR_SUBMISSION_MAX", "100")
        get_settings.cache_clear()
