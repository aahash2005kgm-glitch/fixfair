import type {
  AuthResponse,
  DemoLoadResponse,
  DemoStatus,
  EventAnalytics,
  EventItem,
  EventSummaryRecord,
  InventoryItem,
  NotificationItem,
  PartUsage,
  PublicEvent,
  PublicRepairSubmitResponse,
  PublicRepairTracking,
  RepairRequest,
  RepairUpdateItem,
  TechnicianMember,
  User,
  Workstation,
} from "../types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let inMemoryCsrfToken = "";

export function setCsrfToken(token: string) {
  inMemoryCsrfToken = token;
}

function readCookie(name: string): string {
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : "";
}

function getCsrfToken(): string {
  return readCookie("fixfair_csrf") || inMemoryCsrfToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (["POST", "PATCH", "PUT", "DELETE"].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf && !headers.has("X-CSRF-Token")) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError("Network unavailable. Check that the backend server is running.", 0);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        message = data.detail.map((d: { msg?: string }) => d.msg || "Invalid input").join("; ");
      }
    } catch {
      // keep fallback message
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  me: () => request<AuthResponse>("/api/auth/me"),
  login: (email: string, password: string) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  registerOrganiser: (name: string, email: string, password: string) =>
    request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    }),
  logout: () => request<{ message: string }>("/api/auth/logout", { method: "POST" }),
  createTechnician: (data: { name: string; email: string; password: string; event_id: number }) =>
    request<User>("/api/auth/technicians", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Events
  listEvents: () => request<EventItem[]>("/api/events"),
  getEvent: (eventId: number) => request<EventItem>(`/api/events/${eventId}`),
  createEvent: (data: {
    name: string;
    description: string;
    location: string;
    event_code?: string;
    start_time?: string | null;
    end_time?: string | null;
  }) =>
    request<EventItem>("/api/events", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateEvent: (
    eventId: number,
    data: Partial<{ name: string; description: string; location: string }>
  ) =>
    request<EventItem>(`/api/events/${eventId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  startEvent: (eventId: number) =>
    request<EventItem>(`/api/events/${eventId}/start`, { method: "POST" }),
  closeEvent: (eventId: number) =>
    request<EventItem>(`/api/events/${eventId}/close`, { method: "POST" }),
  listEventTechnicians: (eventId: number) =>
    request<TechnicianMember[]>(`/api/events/${eventId}/technicians`),
  removeTechnician: (eventId: number, techId: number) =>
    request<{ removed: boolean }>(`/api/events/${eventId}/technicians/${techId}`, {
      method: "DELETE",
    }),

  // Public visitor
  getPublicEvent: (eventCode: string) =>
    request<PublicEvent>(`/api/public/events/${encodeURIComponent(eventCode.trim().toUpperCase())}`),
  submitVisitorRepair: (eventCode: string, formData: FormData) =>
    request<PublicRepairSubmitResponse>(
      `/api/public/events/${encodeURIComponent(eventCode.trim().toUpperCase())}/repairs`,
      { method: "POST", body: formData }
    ),
  trackRepair: (trackingCode: string) =>
    request<PublicRepairTracking>(
      `/api/public/repairs/${encodeURIComponent(trackingCode.trim().toUpperCase())}`
    ),

  // Repairs
  listRepairs: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<RepairRequest[]>(`/api/repairs${suffix}`);
  },
  getRepair: (repairId: number) => request<RepairRequest>(`/api/repairs/${repairId}`),
  claimRepair: (repairId: number, workstationId: number) =>
    request<RepairRequest>(`/api/repairs/${repairId}/claim`, {
      method: "POST",
      body: JSON.stringify({ workstation_id: workstationId }),
    }),
  updateRepairStatus: (
    repairId: number,
    data: { status: string; notes: string; visible_to_visitor: boolean }
  ) =>
    request<RepairRequest>(`/api/repairs/${repairId}/status`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  releaseRepair: (repairId: number, notes: string) =>
    request<RepairRequest>(`/api/repairs/${repairId}/release`, {
      method: "POST",
      body: JSON.stringify({ notes }),
    }),
  getRepairHistory: (repairId: number) =>
    request<RepairUpdateItem[]>(`/api/repairs/${repairId}/history`),

  // Workstations
  listWorkstations: (eventId?: number) =>
    request<Workstation[]>(eventId ? `/api/workstations?event_id=${eventId}` : "/api/workstations"),
  createWorkstation: (eventId: number, name: string) =>
    request<Workstation>("/api/workstations", {
      method: "POST",
      body: JSON.stringify({ event_id: eventId, name }),
    }),
  updateWorkstation: (wsId: number, data: { name?: string; is_occupied?: boolean }) =>
    request<Workstation>(`/api/workstations/${wsId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // Inventory & Parts
  listInventory: (eventId?: number) =>
    request<InventoryItem[]>(eventId ? `/api/inventory?event_id=${eventId}` : "/api/inventory"),
  createInventoryItem: (data: {
    event_id: number;
    part_name: string;
    description: string;
    quantity: number;
  }) =>
    request<InventoryItem>("/api/inventory", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateInventoryItem: (
    itemId: number,
    data: Partial<{ part_name: string; description: string; quantity: number; reserved_quantity: number }>
  ) =>
    request<InventoryItem>(`/api/inventory/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  addPartToRepair: (
    repairId: number,
    data: {
      inventory_item_id: number;
      quantity: number;
      action: "REQUEST" | "CONSUME";
      notes: string;
      idempotency_key?: string;
    }
  ) =>
    request<PartUsage>(`/api/repairs/${repairId}/parts`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  listPartRequests: (eventId?: number, status?: string) => {
    const qs = new URLSearchParams();
    if (eventId) qs.set("event_id", String(eventId));
    if (status) qs.set("status", status);
    return request<PartUsage[]>(`/api/part-requests${qs.toString() ? `?${qs}` : ""}`);
  },
  decidePartRequest: (usageId: number, status: "APPROVED" | "CONSUMED" | "REJECTED") =>
    request<PartUsage>(`/api/part-requests/${usageId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // Reports
  getEventSummary: (eventId: number) => request<EventAnalytics>(`/api/events/${eventId}/summary`),
  generateSummary: (eventId: number) =>
    request<EventSummaryRecord>(`/api/events/${eventId}/summary/generate`, { method: "POST" }),
  exportCsvUrl: (eventId: number) => `/api/events/${eventId}/export`,

  // Notifications
  listNotifications: () => request<NotificationItem[]>("/api/notifications"),
  markNotificationRead: (id: number) =>
    request<NotificationItem>(`/api/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean }>("/api/notifications/read-all", { method: "POST" }),

  // Demo
  demoStatus: () => request<DemoStatus>("/api/demo/status"),
  loadDemo: () => request<DemoLoadResponse>("/api/demo/load", { method: "POST" }),
  resetDemo: (confirm: string) =>
    request<{ reset: boolean; message: string }>("/api/demo/reset", {
      method: "POST",
      body: JSON.stringify({ confirm }),
    }),
};
