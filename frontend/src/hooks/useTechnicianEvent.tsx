import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import { useWebSocket, type ConnectionState } from "./useWebSocket";
import type { EventItem, InventoryItem, RepairRequest, Workstation, WsMessage } from "../types";

interface TechnicianContextValue {
  event: EventItem | null;
  availableRepairs: RepairRequest[];
  myRepairs: RepairRequest[];
  activeRepair: RepairRequest | null;
  workstations: Workstation[];
  inventory: InventoryItem[];
  loading: boolean;
  error: string;
  connectionState: ConnectionState;
  refresh: () => Promise<void>;
}

const TechnicianContext = createContext<TechnicianContextValue | undefined>(undefined);

export function TechnicianProvider({ children }: { children: React.ReactNode }) {
  const [event, setEvent] = useState<EventItem | null>(null);
  const [availableRepairs, setAvailableRepairs] = useState<RepairRequest[]>([]);
  const [myRepairs, setMyRepairs] = useState<RepairRequest[]>([]);
  const [workstations, setWorkstations] = useState<Workstation[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const evList = await api.listEvents();
      const assigned = evList[0] || null;
      setEvent(assigned);
      if (!assigned) {
        setAvailableRepairs([]);
        setMyRepairs([]);
        setWorkstations([]);
        setInventory([]);
        setLoading(false);
        return;
      }
      const [avail, mine, ws, inv] = await Promise.all([
        api.listRepairs({ event_id: assigned.id, available: true }),
        api.listRepairs({ event_id: assigned.id, mine: true }),
        api.listWorkstations(assigned.id),
        api.listInventory(assigned.id),
      ]);
      setAvailableRepairs(avail);
      setMyRepairs(mine);
      setWorkstations(ws);
      setInventory(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load technician workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleWsMessage = useCallback(
    (msg: WsMessage) => {
      if (msg.type === "CONNECTED") return;
      void refresh();
    },
    [refresh]
  );

  const connectionState = useWebSocket({
    path: event ? `/ws/events/${event.id}` : null,
    onMessage: handleWsMessage,
    onReconnect: refresh,
  });

  const activeRepair =
    myRepairs.find((r) => ["CLAIMED", "INSPECTING", "REPAIRING"].includes(r.status)) || null;

  return (
    <TechnicianContext.Provider
      value={{
        event,
        availableRepairs,
        myRepairs,
        activeRepair,
        workstations,
        inventory,
        loading,
        error,
        connectionState,
        refresh,
      }}
    >
      {children}
    </TechnicianContext.Provider>
  );
}

export function useTechnicianEvent() {
  const ctx = useContext(TechnicianContext);
  if (!ctx) throw new Error("useTechnicianEvent must be used inside TechnicianProvider");
  return ctx;
}
