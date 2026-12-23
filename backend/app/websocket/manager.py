"""WebSocket connection manager for FIXFAIR.

NOTE: This single-process manager holds active sockets in memory. For multi-worker
or multi-instance deployments, replace the local broadcast fan-out with a shared
pub/sub layer (such as PostgreSQL LISTEN/NOTIFY or Redis Pub/Sub).
"""

import asyncio
import logging
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set

from fastapi import WebSocket

logger = logging.getLogger("fixfair.ws")


class ConnectionEntry:
    def __init__(self, websocket: WebSocket, account_key: str):
        self.websocket = websocket
        self.account_key = account_key


class ConnectionManager:
    def __init__(self) -> None:
        self._event_rooms: Dict[int, List[ConnectionEntry]] = defaultdict(list)
        self._repair_rooms: Dict[int, List[ConnectionEntry]] = defaultdict(list)
        self._account_counts: Dict[str, int] = defaultdict(int)
        self._lock = asyncio.Lock()

    async def connect_event(
        self,
        websocket: WebSocket,
        event_id: int,
        account_key: str,
        max_per_account: int = 5,
    ) -> bool:
        async with self._lock:
            if self._account_counts[account_key] >= max_per_account:
                await websocket.close(code=1008, reason="Too many concurrent WebSocket connections.")
                return False
            await websocket.accept()
            self._event_rooms[event_id].append(ConnectionEntry(websocket, account_key))
            self._account_counts[account_key] += 1
        return True

    async def connect_repair(
        self,
        websocket: WebSocket,
        repair_id: int,
        account_key: Optional[str],
        max_per_account: int = 5,
    ) -> bool:
        async with self._lock:
            if account_key and self._account_counts[account_key] >= max_per_account:
                await websocket.close(code=1008, reason="Too many concurrent WebSocket connections.")
                return False
            await websocket.accept()
            key = account_key or f"anon:{id(websocket)}"
            self._repair_rooms[repair_id].append(ConnectionEntry(websocket, key))
            if account_key:
                self._account_counts[account_key] += 1
        return True

    async def disconnect_event(self, websocket: WebSocket, event_id: int) -> None:
        async with self._lock:
            entries = self._event_rooms.get(event_id, [])
            remaining = []
            for entry in entries:
                if entry.websocket is websocket:
                    self._account_counts[entry.account_key] = max(
                        0, self._account_counts[entry.account_key] - 1
                    )
                    if self._account_counts[entry.account_key] == 0:
                        self._account_counts.pop(entry.account_key, None)
                else:
                    remaining.append(entry)
            if remaining:
                self._event_rooms[event_id] = remaining
            else:
                self._event_rooms.pop(event_id, None)

    async def disconnect_repair(self, websocket: WebSocket, repair_id: int) -> None:
        async with self._lock:
            entries = self._repair_rooms.get(repair_id, [])
            remaining = []
            for entry in entries:
                if entry.websocket is websocket:
                    if not entry.account_key.startswith("anon:"):
                        self._account_counts[entry.account_key] = max(
                            0, self._account_counts[entry.account_key] - 1
                        )
                        if self._account_counts[entry.account_key] == 0:
                            self._account_counts.pop(entry.account_key, None)
                else:
                    remaining.append(entry)
            if remaining:
                self._repair_rooms[repair_id] = remaining
            else:
                self._repair_rooms.pop(repair_id, None)

    async def _send_to_entries(self, entries: List[ConnectionEntry], message: Dict[str, Any]) -> Set[WebSocket]:
        dead: Set[WebSocket] = set()
        for entry in list(entries):
            try:
                await entry.websocket.send_json(message)
            except Exception:
                dead.add(entry.websocket)
        return dead

    async def broadcast_event(
        self,
        event_id: int,
        event_type: str,
        payload: Dict[str, Any],
    ) -> None:
        message = {
            "type": event_type,
            "event_id": event_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        entries = list(self._event_rooms.get(event_id, []))
        if not entries:
            return
        dead = await self._send_to_entries(entries, message)
        for ws in dead:
            await self.disconnect_event(ws, event_id)

    async def broadcast_repair(
        self,
        repair_id: int,
        event_type: str,
        payload: Dict[str, Any],
    ) -> None:
        message = {
            "type": event_type,
            "repair_id": repair_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        entries = list(self._repair_rooms.get(repair_id, []))
        if not entries:
            return
        dead = await self._send_to_entries(entries, message)
        for ws in dead:
            await self.disconnect_repair(ws, repair_id)


manager = ConnectionManager()
