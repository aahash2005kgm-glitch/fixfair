from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.database import SessionLocal
from app.models import Event, RepairRequest, Visitor
from app.security.auth import can_access_event, lookup_active_session
from app.security.crypto import hash_secret_value, normalize_tracking_code
from app.websocket.manager import manager

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/events/{event_id}")
async def ws_event_stream(websocket: WebSocket, event_id: int):
    settings = get_settings()
    raw_token = websocket.cookies.get(settings.SESSION_COOKIE_NAME)

    db = SessionLocal()
    try:
        sess = lookup_active_session(db, raw_token)
        if not sess:
            await websocket.close(code=1008, reason="Authentication required.")
            return
        event = db.query(Event).filter(Event.id == event_id).first()
        if not event or not can_access_event(db, sess.user, event):
            await websocket.close(code=1008, reason="Forbidden for this event.")
            return
        account_key = f"user:{sess.user.id}"
    finally:
        db.close()

    accepted = await manager.connect_event(
        websocket,
        event_id=event_id,
        account_key=account_key,
        max_per_account=settings.MAX_WS_CONNECTIONS_PER_ACCOUNT,
    )
    if not accepted:
        return

    try:
        await websocket.send_json({"type": "CONNECTED", "event_id": event_id})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect_event(websocket, event_id)


@router.websocket("/ws/repairs/{repair_id}")
async def ws_repair_stream(
    websocket: WebSocket,
    repair_id: int,
    tracking_code: str = Query(default=""),
):
    settings = get_settings()
    raw_token = websocket.cookies.get(settings.SESSION_COOKIE_NAME)
    account_key = None

    db = SessionLocal()
    try:
        repair = db.query(RepairRequest).filter(RepairRequest.id == repair_id).first()
        if not repair:
            await websocket.close(code=1008, reason="Repair not found.")
            return

        authorized = False
        # Path 1: Authenticated organiser/technician with event access
        if raw_token:
            sess = lookup_active_session(db, raw_token)
            if sess:
                event = db.query(Event).filter(Event.id == repair.event_id).first()
                if event and can_access_event(db, sess.user, event):
                    authorized = True
                    account_key = f"user:{sess.user.id}"

        # Path 2: Visitor with matching private tracking token
        if not authorized and tracking_code:
            norm = normalize_tracking_code(tracking_code)
            token_hash = hash_secret_value(norm)
            visitor = db.query(Visitor).filter(Visitor.tracking_token_hash == token_hash).first()
            if visitor and visitor.id == repair.visitor_id:
                authorized = True

        if not authorized:
            await websocket.close(code=1008, reason="Unauthorized.")
            return
    finally:
        db.close()

    accepted = await manager.connect_repair(
        websocket,
        repair_id=repair_id,
        account_key=account_key,
        max_per_account=settings.MAX_WS_CONNECTIONS_PER_ACCOUNT,
    )
    if not accepted:
        return

    try:
        await websocket.send_json({"type": "CONNECTED", "repair_id": repair_id})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect_repair(websocket, repair_id)
