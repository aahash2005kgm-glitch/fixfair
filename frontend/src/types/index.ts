export type UserRole = "organiser" | "technician";

export type EventStatus = "DRAFT" | "ACTIVE" | "CLOSED";

export type RepairStatus =
  | "SUBMITTED"
  | "QUEUED"
  | "CLAIMED"
  | "INSPECTING"
  | "REPAIRING"
  | "COMPLETED"
  | "UNREPAIRABLE"
  | "RELEASED";

export type RepairPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type PartUsageStatus = "REQUESTED" | "APPROVED" | "CONSUMED" | "REJECTED";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: User;
  csrf_token: string;
  event_ids: number[];
}

export interface EventItem {
  id: number;
  organiser_id: number;
  name: string;
  description: string;
  location: string;
  event_code: string;
  status: EventStatus;
  is_demo: boolean;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  technician_count: number;
  workstation_count: number;
  repair_count: number;
}

export interface PublicEvent {
  id: number;
  name: string;
  description: string;
  location: string;
  event_code: string;
  status: EventStatus;
  start_time: string | null;
  end_time: string | null;
}

export interface TechnicianMember {
  id: number;
  name: string;
  email: string;
  is_active: boolean;
  joined_at: string;
  active_repair_id: number | null;
  active_device_name: string | null;
  completed_count: number;
  unrepairable_count: number;
}

export interface Workstation {
  id: number;
  event_id: number;
  name: string;
  is_occupied: boolean;
  created_at: string;
  current_repair_id: number | null;
  current_device_name: string | null;
  current_technician_name: string | null;
}

export interface InventoryItem {
  id: number;
  event_id: number;
  part_name: string;
  description: string;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  created_at: string;
}

export interface PartUsage {
  id: number;
  repair_id: number;
  inventory_item_id: number;
  part_name: string;
  technician_id: number | null;
  technician_name: string | null;
  quantity: number;
  status: PartUsageStatus;
  notes: string;
  created_at: string;
}

export interface RepairRequest {
  id: number;
  event_id: number;
  visitor_id: number;
  device_name: string;
  device_category: string;
  brand: string;
  issue_description: string;
  photo_path: string | null;
  status: RepairStatus;
  technician_id: number | null;
  technician_name: string | null;
  workstation_id: number | null;
  workstation_name: string | null;
  priority: RepairPriority;
  visitor_notes: string;
  submitted_at: string;
  claimed_at: string | null;
  completed_at: string | null;
  version: number;
  parts_used: PartUsage[];
}

export interface RepairUpdateItem {
  id: number;
  repair_id: number;
  user_id: number | null;
  author_name: string | null;
  old_status: RepairStatus | null;
  new_status: RepairStatus;
  notes: string;
  visible_to_visitor: boolean;
  created_at: string;
}

export interface PublicRepairSubmitResponse {
  repair_id: number;
  tracking_code: string;
  event_code: string;
  event_name: string;
  device_name: string;
  status: RepairStatus;
  submitted_at: string;
}

export interface PublicRepairTimelineItem {
  old_status: RepairStatus | null;
  new_status: RepairStatus;
  notes: string;
  created_at: string;
}

export interface PublicRepairTracking {
  repair_id: number;
  event_name: string;
  event_location: string;
  event_status: EventStatus;
  device_name: string;
  device_category: string;
  brand: string;
  issue_description: string;
  photo_path: string | null;
  status: RepairStatus;
  technician_name: string | null;
  workstation_name: string | null;
  visitor_notes: string;
  submitted_at: string;
  claimed_at: string | null;
  completed_at: string | null;
  timeline: PublicRepairTimelineItem[];
}

export interface NotificationItem {
  id: number;
  user_id: number;
  repair_id: number | null;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface EventSummaryRecord {
  id: number;
  event_id: number;
  total_repairs: number;
  successful_repairs: number;
  failed_repairs: number;
  pending_repairs: number;
  in_progress_repairs: number;
  avg_repair_minutes: number | null;
  generated_at: string;
}

export interface EventAnalytics {
  event: EventItem;
  totals: {
    total_repairs: number;
    successful_repairs: number;
    failed_repairs: number;
    pending_repairs: number;
    in_progress_repairs: number;
    avg_repair_minutes: number | null;
    success_rate: number;
    active_technicians: number;
    available_workstations: number;
    occupied_workstations: number;
    inventory_items: number;
    low_stock_items: number;
  };
  status_distribution: { status: string; count: number }[];
  completed_over_time: { time: string; completed: number }[];
  device_categories: { category: string; count: number }[];
  technician_performance: {
    technician: string;
    completed: number;
    unrepairable: number;
    active: number;
  }[];
  parts_consumption: { part: string; used: number }[];
  latest_summary: EventSummaryRecord | null;
}

export interface DemoStatus {
  enabled: boolean;
  loaded: boolean;
  event_id: number | null;
  event_code: string | null;
  sample_tracking_code: string | null;
}

export interface DemoLoadResponse {
  loaded: boolean;
  message: string;
  event_id: number;
  event_code: string;
  sample_tracking_code: string;
  credentials: {
    organiser: { email: string; password: string };
    technicians: { email: string; password: string }[];
  };
}

export interface WsMessage {
  type: string;
  event_id?: number;
  repair_id?: number;
  timestamp?: string;
  payload?: Record<string, unknown>;
}
