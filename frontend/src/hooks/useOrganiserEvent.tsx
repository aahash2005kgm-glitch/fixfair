import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import { useWebSocket, type ConnectionState } from "./useWebSocket";
import type {
  EventAnalytics,
  EventItem,
  InventoryItem,
  NotificationItem,
  PartUsage,
  RepairRequest,
  TechnicianMember,
  Workstation,
  WsMessage,
} from "../types";

export interface ActivityEntry {
  id: string;
  type: string;
  summary: string;
  timestamp: string;
}

interface OrganiserEventContextValue {
  events: EventItem[];
  selectedEventId: number | null;
  selectedEvent: EventItem | null;
  setSelectedEventId: (id: number | null) => void;
  repairs: RepairRequest[];
  workstations: Workstation[];
  inventory: InventoryItem[];
  technicians: TechnicianMember[];
  partRequests: PartUsage[];
  analytics: EventAnalytics | null;
  notifications: NotificationItem[];
  activityFeed: ActivityEntry[];
  loading: boolean;
  error: string;
  connectionState: ConnectionState;
  refreshEvents: () => Promise<void>;
  refreshAll: () => Promise<void>;
}

const OrganiserEventContext = createContext<OrganiserEventContextValue | undefined>(undefined);

function describeWsMessage(msg: WsMessage): string {
  const p = msg.payload || {};
  const device = typeof p.device_name === "string" ? p.device_name : "";
  const tech = typeof p.technician_name === "string" ? p.technician_name : "";
  const ws = typeof p.workstation_name === "string" ? p.workstation_name : typeof p.name === "string" ? p.name : "";
  const part = typeof p.part_name === "string" ? p.part_name : "";
  const status = typeof p.status === "string" ? p.status : "";

  switch (msg.type) {
    case "REPAIR_CREATED":
      return `New device registered: ${device || "Repair request"}`;
    case "REPAIR_CLAIMED":
      return `${tech || "Technician"} claimed ${device || "repair"} at ${ws || "bench"}`;
    case "REPAIR_STATUS_CHANGED":
      return `${device || "Repair"} status changed to ${status}`;
    case "REPAIR_COMPLETED":
      return `${device || "Repair"} marked ${status}`;
    case "WORKSTATION_OCCUPIED":
      return `Workstation occupied: ${ws}`;
    case "WORKSTATION_AVAILABLE":
      return `Workstation available: ${ws}`;
    case "INVENTORY_UPDATED":
      return `Inventory updated${part ? `: ${part}` : ""}`;
    case "PART_REQUESTED":
      return `${tech || "Technician"} requested ${p.quantity ?? ""}x ${part}`;
    case "EVENT_STARTED":
      return `Event started: ${ws || "Live"}`;
    case "EVENT_CLOSED":
      return `Event closed`;
    default:
      return msg.type;
  }
}

export function OrganiserEventProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEventId, setSelectedEventIdState] = useState<number | null>(() => {
    const saved = localStorage.getItem("fixfair_org_event_id");
    return saved ? Number(saved) : null;
  });
  const [repairs, setRepairs] = useState<RepairRequest[]>([]);
  const [workstations, setWorkstations] = useState<Workstation[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianMember[]>([]);
  const [partRequests, setPartRequests] = useState<PartUsage[]>([]);
  const [analytics, setAnalytics] = useState<EventAnalytics | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityFeed, setActivityFeed] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const setSelectedEventId = useCallback((id: number | null) => {
    setSelectedEventIdState(id);
    if (id !== null) {
      localStorage.setItem("fixfair_org_event_id", String(id));
    } else {
      localStorage.removeItem("fixfair_org_event_id");
    }
  }, []);

  const refreshEvents = useCallback(async () => {
    try {
      const list = await api.listEvents();
      setEvents(list);
      setSelectedEventIdState((prev) => {
        if (prev && list.some((e) => e.id === prev)) return prev;
        const first = list[0]?.id ?? null;
        if (first !== null) localStorage.setItem("fixfair_org_event_id", String(first));
        return first;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events.");
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setError("");
    try {
      const [evList, notifs] = await Promise.all([api.listEvents(), api.listNotifications()]);
      setEvents(evList);
      setNotifications(notifs);

      const targetId =
        selectedEventId && evList.some((e) => e.id === selectedEventId)
          ? selectedEventId
          : evList[0]?.id ?? null;

      if (targetId !== selectedEventId) {
        setSelectedEventId(targetId);
      }

      if (!targetId) {
        setRepairs([]);
        setWorkstations([]);
        setInventory([]);
        setTechnicians([]);
        setPartRequests([]);
        setAnalytics(null);
        setLoading(false);
        return;
      }

      const [reps, ws, inv, techs, parts, summary] = await Promise.all([
        api.listRepairs({ event_id: targetId }),
        api.listWorkstations(targetId),
        api.listInventory(targetId),
        api.listEventTechnicians(targetId),
        api.listPartRequests(targetId),
        api.getEventSummary(targetId),
      ]);

      setRepairs(reps);
      setWorkstations(ws);
      setInventory(inv);
      setTechnicians(techs);
      setPartRequests(parts);
      setAnalytics(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync event data.");
    } finally {
      setLoading(false);
    }
  }, [selectedEventId, setSelectedEventId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleWsMessage = useCallback(
    (msg: WsMessage) => {
      if (msg.type === "CONNECTED") return;
      const entry: ActivityEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: msg.type,
        summary: describeWsMessage(msg),
        timestamp: msg.timestamp || new Date().toISOString(),
      };
      setActivityFeed((prev) => [entry, ...prev].slice(0, 60));
      void refreshAll();
    },
    [refreshAll]
  );

  const connectionState = useWebSocket({
    path: selectedEventId ? `/ws/events/${selectedEventId}` : null,
    onMessage: handleWsMessage,
    onReconnect: refreshAll,
  });

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;

  return (
    <OrganiserEventContext.Provider
      value={{
        events,
        selectedEventId,
        selectedEvent,
        setSelectedEventId,
        repairs,
        workstations,
        inventory,
        technicians,
        partRequests,
        analytics,
        notifications,
        activityFeed,
        loading,
        error,
        connectionState,
        refreshEvents,
        refreshAll,
      }}
    >
      {children}
    </OrganiserEventContext.Provider>
  );
}

export function useOrganiserEvent() {
  const ctx = useContext(OrganiserEventContext);
  if (!ctx) throw new Error("useOrganiserEvent must be used inside OrganiserEventProvider");
  return ctx;
}
