import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Search,
  Undo2,
  Wrench,
  XCircle,
} from "lucide-react";
import type { EventStatus, RepairPriority, RepairStatus } from "../types";

export function RepairStatusBadge({ status }: { status: RepairStatus }) {
  switch (status) {
    case "SUBMITTED":
      return (
        <span className="badge badge-submitted">
          <Inbox size={12} aria-hidden="true" /> Submitted
        </span>
      );
    case "QUEUED":
      return (
        <span className="badge badge-queued">
          <Clock size={12} aria-hidden="true" /> Queued
        </span>
      );
    case "CLAIMED":
      return (
        <span className="badge badge-claimed">
          <CheckCircle2 size={12} aria-hidden="true" /> Claimed
        </span>
      );
    case "INSPECTING":
      return (
        <span className="badge badge-inspecting">
          <Search size={12} aria-hidden="true" /> Inspecting
        </span>
      );
    case "REPAIRING":
      return (
        <span className="badge badge-repairing">
          <Wrench size={12} aria-hidden="true" /> Repairing
        </span>
      );
    case "COMPLETED":
      return (
        <span className="badge badge-completed">
          <CheckCircle2 size={12} aria-hidden="true" /> Completed
        </span>
      );
    case "UNREPAIRABLE":
      return (
        <span className="badge badge-unrepairable">
          <XCircle size={12} aria-hidden="true" /> Unrepairable
        </span>
      );
    case "RELEASED":
      return (
        <span className="badge badge-released">
          <Undo2 size={12} aria-hidden="true" /> Released
        </span>
      );
    default:
      return <span className="badge badge-submitted">{status}</span>;
  }
}

export function PriorityBadge({ priority }: { priority: RepairPriority }) {
  const cls =
    priority === "URGENT"
      ? "badge-prio-urgent"
      : priority === "HIGH"
      ? "badge-prio-high"
      : priority === "LOW"
      ? "badge-prio-low"
      : "badge-prio-normal";
  return (
    <span className={`badge ${cls}`}>
      {(priority === "URGENT" || priority === "HIGH") && (
        <AlertTriangle size={11} aria-hidden="true" />
      )}
      {priority}
    </span>
  );
}

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const cls =
    status === "ACTIVE"
      ? "badge-active"
      : status === "CLOSED"
      ? "badge-closed"
      : "badge-draft";
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
