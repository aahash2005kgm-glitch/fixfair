import { Link } from "react-router-dom";
import { ArrowRight, Boxes, MonitorCheck, Plus, Wrench } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { EmptyState, ErrorState, LoadingState } from "../../components/StateViews";
import { PriorityBadge, RepairStatusBadge, formatTime } from "../../components/StatusBadge";

const STATUS_COLORS: Record<string, string> = {
  SUBMITTED: "#64748b",
  QUEUED: "#2457d6",
  CLAIMED: "#7c3aed",
  INSPECTING: "#c2410c",
  REPAIRING: "#d97706",
  COMPLETED: "#15803d",
  UNREPAIRABLE: "#dc2626",
};

export function OrganiserDashboardPage() {
  const {
    selectedEvent,
    repairs,
    workstations,
    inventory,
    partRequests,
    analytics,
    notifications,
    activityFeed,
    loading,
    error,
    refreshAll,
  } = useOrganiserEvent();

  if (loading) return <LoadingState message="Loading organiser dashboard..." />;
  if (error) return <ErrorState message={error} onRetry={() => void refreshAll()} />;

  if (!selectedEvent || !analytics) {
    return (
      <EmptyState
        title="No Repair Event Selected"
        description="Create your first community repair event or load the Coimbatore demo event from the landing page to start coordinating."
        action={
          <div className="row-wrap">
            <Link to="/organiser/events" className="btn btn-primary">
              <Plus size={16} aria-hidden="true" /> Create Event
            </Link>
            <Link to="/" className="btn btn-secondary">
              Go to Demo Loader
            </Link>
          </div>
        }
      />
    );
  }

  const t = analytics.totals;
  const pendingParts = partRequests.filter((p) => p.status === "REQUESTED");
  const lowStock = inventory.filter((i) => i.available_quantity <= 2);

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Command Dashboard</h1>
          <p>
            {selectedEvent.location || "Live community event"} · Real-time overview updated via
            WebSocket transactions
          </p>
        </div>
        <div className="row-wrap">
          <Link to="/organiser/repairs" className="btn btn-secondary btn-sm">
            Manage Repairs
          </Link>
          <Link to="/organiser/reports" className="btn btn-primary btn-sm">
            Reports & CSV
          </Link>
        </div>
      </div>

      {/* Connected Metrics Rail */}
      <div className="metrics-rail" role="region" aria-label="Key event metrics">
        <div className="metric-cell highlight-blue">
          <div className="metric-label">Total Devices</div>
          <div className="metric-value">{t.total_repairs}</div>
          <div className="metric-sub">{t.pending_repairs} queued</div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">Completed</div>
          <div className="metric-value" style={{ color: "var(--success)" }}>
            {t.successful_repairs}
          </div>
          <div className="metric-sub">{t.success_rate}% success rate</div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">In Progress</div>
          <div className="metric-value" style={{ color: "var(--warning)" }}>
            {t.in_progress_repairs}
          </div>
          <div className="metric-sub">{t.active_technicians} technicians</div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">Unrepairable</div>
          <div className="metric-value" style={{ color: "var(--error)" }}>
            {t.failed_repairs}
          </div>
          <div className="metric-sub">{t.pending_repairs} waiting</div>
        </div>
        <div className="metric-cell">
          <div className="metric-label">Workstations</div>
          <div className="metric-value">
            {t.available_workstations}/{t.available_workstations + t.occupied_workstations}
          </div>
          <div className="metric-sub">
            {t.occupied_workstations} occupied · {t.low_stock_items} low stock
          </div>
        </div>
      </div>

      {/* Asymmetric Split: Status chart + Workstation Strips */}
      <div className="dashboard-split">
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>Repair Status Distribution</h2>
            <Link to="/organiser/analytics" className="btn btn-ghost btn-sm">
              Full Analytics <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={analytics.status_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: "#20252b" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#20252b" }} />
                <Tooltip />
                <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                  {analytics.status_distribution.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={STATUS_COLORS[entry.status] || "#2457d6"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel panel-strong">
          <div className="panel-header">
            <h2 className="row-wrap" style={{ gap: 7 }}>
              <MonitorCheck size={18} aria-hidden="true" /> Workstations
            </h2>
            <Link to="/organiser/workstations" className="btn btn-ghost btn-sm">
              Manage
            </Link>
          </div>
          {workstations.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No workstations configured yet.
            </p>
          ) : (
            <div className="bench-list">
              {workstations.map((ws) => (
                <div key={ws.id} className={`bench-row ${ws.is_occupied ? "occupied" : "free"}`}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{ws.name}</div>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      {ws.is_occupied
                        ? `${ws.current_device_name || "In use"} · ${ws.current_technician_name || ""}`
                        : "Ready for next repair"}
                    </div>
                  </div>
                  <span className={`badge ${ws.is_occupied ? "badge-inspecting" : "badge-completed"}`}>
                    {ws.is_occupied ? "Occupied" : "Available"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Second Split: Recent Queue Table + Live Activity / Part Alerts */}
      <div className="dashboard-split">
        <div className="panel">
          <div className="panel-header">
            <h2 className="row-wrap" style={{ gap: 7 }}>
              <Wrench size={18} aria-hidden="true" /> Recent Repair Queue
            </h2>
            <Link to="/organiser/repairs" className="btn btn-ghost btn-sm">
              View All ({repairs.length})
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assigned To</th>
                </tr>
              </thead>
              <tbody>
                {repairs.slice(0, 7).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.device_name}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>
                        {r.device_category}
                        {r.brand ? ` · ${r.brand}` : ""}
                      </div>
                    </td>
                    <td>
                      <PriorityBadge priority={r.priority} />
                    </td>
                    <td>
                      <RepairStatusBadge status={r.status} />
                    </td>
                    <td>
                      {r.technician_name || <span className="muted">Unassigned</span>}
                      {r.workstation_name && (
                        <div className="muted" style={{ fontSize: "0.76rem" }}>
                          {r.workstation_name}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {repairs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted" style={{ textAlign: "center" }}>
                      No repair requests submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="stack-md">
          <div className="panel">
            <div className="panel-header">
              <h2>Live Activity</h2>
              <Link to="/organiser/activity" className="btn btn-ghost btn-sm">
                Full Feed
              </Link>
            </div>
            <ul className="activity-list">
              {activityFeed.slice(0, 5).map((entry) => (
                <li key={entry.id} className="activity-item">
                  <span className="activity-time">{formatTime(entry.timestamp)}</span>
                  <span>{entry.summary}</span>
                </li>
              ))}
              {activityFeed.length === 0 &&
                notifications.slice(0, 5).map((n) => (
                  <li key={n.id} className="activity-item">
                    <span className="activity-time">{formatTime(n.created_at)}</span>
                    <span>{n.message}</span>
                  </li>
                ))}
              {activityFeed.length === 0 && notifications.length === 0 && (
                <li className="muted" style={{ fontSize: "0.86rem" }}>
                  Listening for real-time repair events...
                </li>
              )}
            </ul>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3 className="row-wrap" style={{ gap: 6 }}>
                <Boxes size={16} aria-hidden="true" /> Inventory Alerts
              </h3>
              <Link to="/organiser/inventory" className="btn btn-ghost btn-sm">
                Open Stock
              </Link>
            </div>
            <div className="stack-sm" style={{ fontSize: "0.86rem" }}>
              <div className="row-between">
                <span>Pending part requests</span>
                <strong style={{ color: pendingParts.length ? "var(--warning)" : "var(--success)" }}>
                  {pendingParts.length}
                </strong>
              </div>
              <div className="row-between">
                <span>Low-stock items (≤ 2 avail.)</span>
                <strong style={{ color: lowStock.length ? "var(--error)" : "var(--success)" }}>
                  {lowStock.length}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
