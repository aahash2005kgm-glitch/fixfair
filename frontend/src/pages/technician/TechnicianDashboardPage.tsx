import { Link } from "react-router-dom";
import { ArrowRight, ClipboardList, MonitorCheck, PackagePlus, Wrench } from "lucide-react";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { ConnectionBanner, ConnectionPill } from "../../components/ConnectionBanner";
import { EmptyState, ErrorState, LoadingState } from "../../components/StateViews";
import {
  EventStatusBadge,
  PriorityBadge,
  RepairStatusBadge,
  formatTime,
} from "../../components/StatusBadge";

export function TechnicianDashboardPage() {
  const {
    event,
    availableRepairs,
    myRepairs,
    activeRepair,
    workstations,
    loading,
    error,
    connectionState,
    refresh,
  } = useTechnicianEvent();

  if (loading) return <LoadingState message="Loading bench console..." />;
  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
  if (!event) {
    return (
      <EmptyState
        title="No Assigned Event"
        description="Ask your event organiser to assign your technician account to an active repair event."
      />
    );
  }

  const completedCount = myRepairs.filter((r) => r.status === "COMPLETED").length;
  const freeBenches = workstations.filter((w) => !w.is_occupied).length;
  const pendingPartsCount = activeRepair
    ? activeRepair.parts_used.filter((p) => p.status === "REQUESTED").length
    : 0;

  return (
    <div className="stack-lg">
      <ConnectionBanner state={connectionState} onRetry={() => void refresh()} />

      <div className="page-header">
        <div>
          <div className="row-wrap" style={{ gap: 8, marginBottom: 4 }}>
            <span className="mono muted" style={{ fontSize: "0.8rem" }}>
              {event.event_code}
            </span>
            <EventStatusBadge status={event.status} />
          </div>
          <h1>{event.name}</h1>
          <p>{event.location || "Volunteer repair bench"}</p>
        </div>
        <ConnectionPill state={connectionState} />
      </div>

      {/* Active Repair Spotlight */}
      {activeRepair ? (
        <div className="panel panel-strong" style={{ borderColor: "var(--orange)", borderLeftWidth: 8 }}>
          <div className="row-between">
            <div>
              <div className="mono" style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--warning)" }}>
                CURRENTLY ASSIGNED TO YOU · #{activeRepair.id}
              </div>
              <h2 style={{ fontSize: "1.4rem", marginTop: 4 }}>{activeRepair.device_name}</h2>
              <div className="muted" style={{ fontSize: "0.88rem" }}>
                {activeRepair.device_category}
                {activeRepair.brand ? ` · ${activeRepair.brand}` : ""} ·{" "}
                <strong>{activeRepair.workstation_name || "No bench"}</strong>
              </div>
            </div>
            <div className="row-wrap">
              <PriorityBadge priority={activeRepair.priority} />
              <RepairStatusBadge status={activeRepair.status} />
            </div>
          </div>
          <p style={{ margin: "12px 0", color: "var(--text)" }}>{activeRepair.issue_description}</p>
          <div className="row-wrap">
            <Link
              to={`/technician/repairs/${activeRepair.id}`}
              className="btn btn-primary"
            >
              <Wrench size={16} aria-hidden="true" /> Open Inspection Workspace
            </Link>
            <Link to="/technician/parts" className="btn btn-secondary">
              <PackagePlus size={16} aria-hidden="true" /> Spare Parts ({pendingPartsCount} pending)
            </Link>
          </div>
        </div>
      ) : (
        <div className="panel panel-blue row-between">
          <div className="stack-sm" style={{ gap: 4 }}>
            <h2>You are free to claim a device</h2>
            <p className="muted" style={{ margin: 0 }}>
              {availableRepairs.length} device{availableRepairs.length === 1 ? "" : "s"} waiting in
              the queue · {freeBenches} workstation{freeBenches === 1 ? "" : "s"} available.
            </p>
          </div>
          <Link to="/technician/available" className="btn btn-primary">
            <ClipboardList size={16} aria-hidden="true" /> View Available Queue
          </Link>
        </div>
      )}

      {/* Compact Stats Row */}
      <div className="metrics-rail" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <div className="metric-cell">
          <div className="metric-label">Queue Waiting</div>
          <div className="metric-value" style={{ color: "var(--blue)" }}>
            {availableRepairs.length}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">My Completed</div>
          <div className="metric-value" style={{ color: "var(--success)" }}>
            {completedCount}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">Open Benches</div>
          <div className="metric-value">
            {freeBenches}/{workstations.length}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">Pending Parts</div>
          <div className="metric-value" style={{ color: "var(--warning)" }}>
            {pendingPartsCount}
          </div>
        </div>
      </div>

      <div className="dashboard-split">
        <div className="panel">
          <div className="panel-header">
            <h3>Next in Queue</h3>
            <Link to="/technician/available" className="btn btn-ghost btn-sm">
              Claim <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div className="ticket-list">
            {availableRepairs.slice(0, 4).map((r) => (
              <div
                key={r.id}
                className={`ticket-row ${
                  r.priority === "URGENT" ? "urgent" : r.priority === "HIGH" ? "high" : ""
                }`}
              >
                <div className="ticket-top">
                  <div>
                    <strong>{r.device_name}</strong>
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {r.device_category} · Submitted {formatTime(r.submitted_at)}
                    </div>
                  </div>
                  <PriorityBadge priority={r.priority} />
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--muted)" }}>
                  {r.issue_description}
                </p>
              </div>
            ))}
            {availableRepairs.length === 0 && (
              <p className="muted" style={{ margin: 0 }}>
                Queue is empty right now.
              </p>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h3 className="row-wrap" style={{ gap: 6 }}>
              <MonitorCheck size={17} aria-hidden="true" /> Bench Status
            </h3>
          </div>
          <div className="bench-list">
            {workstations.map((ws) => (
              <div key={ws.id} className={`bench-row ${ws.is_occupied ? "occupied" : "free"}`}>
                <div>
                  <strong style={{ fontSize: "0.9rem" }}>{ws.name}</strong>
                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                    {ws.is_occupied
                      ? `${ws.current_device_name || "Occupied"} (${ws.current_technician_name || ""})`
                      : "Available"}
                  </div>
                </div>
                <span className={`badge ${ws.is_occupied ? "badge-inspecting" : "badge-completed"}`}>
                  {ws.is_occupied ? "Busy" : "Free"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
