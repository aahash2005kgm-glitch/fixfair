import { useMemo, useState } from "react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { PriorityBadge, RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";
import type { RepairRequest, RepairUpdateItem } from "../../types";

export function RepairsManagePage() {
  const { repairs, technicians } = useOrganiserEvent();
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [techFilter, setTechFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<RepairRequest | null>(null);
  const [history, setHistory] = useState<RepairUpdateItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(repairs.map((r) => r.device_category))).sort(),
    [repairs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repairs.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (priorityFilter && r.priority !== priorityFilter) return false;
      if (categoryFilter && r.device_category !== categoryFilter) return false;
      if (techFilter === "UNASSIGNED" && r.technician_id !== null) return false;
      if (techFilter && techFilter !== "UNASSIGNED" && String(r.technician_id) !== techFilter) {
        return false;
      }
      if (
        q &&
        !`${r.device_name} ${r.brand} ${r.issue_description} ${r.device_category}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [repairs, statusFilter, priorityFilter, categoryFilter, techFilter, search]);

  const openDetails = async (repair: RepairRequest) => {
    setSelected(repair);
    setHistoryLoading(true);
    try {
      const h = await api.getRepairHistory(repair.id);
      setHistory(h);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Repair Management</h1>
          <p>Filter, inspect, and audit every repair request in this event.</p>
        </div>
        <span className="mono muted" style={{ fontWeight: 700 }}>
          Showing {filtered.length} of {repairs.length}
        </span>
      </div>

      <div className="filter-bar" role="search" aria-label="Filter repair requests">
        <input
          type="search"
          className="input"
          placeholder="Search device or issue..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="select"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="QUEUED">Queued</option>
          <option value="CLAIMED">Claimed</option>
          <option value="INSPECTING">Inspecting</option>
          <option value="REPAIRING">Repairing</option>
          <option value="COMPLETED">Completed</option>
          <option value="UNREPAIRABLE">Unrepairable</option>
        </select>
        <select
          className="select"
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="">All Priorities</option>
          <option value="URGENT">Urgent</option>
          <option value="HIGH">High</option>
          <option value="NORMAL">Normal</option>
          <option value="LOW">Low</option>
        </select>
        <select
          className="select"
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Filter by technician"
          value={techFilter}
          onChange={(e) => setTechFilter(e.target.value)}
        >
          <option value="">All Technicians</option>
          <option value="UNASSIGNED">Unassigned</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Device</th>
              <th>Category</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Technician / Bench</th>
              <th>Submitted</th>
              <th>Audit</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id}>
                <td className="mono">#{r.id}</td>
                <td>
                  <strong>{r.device_name}</strong>
                  {r.brand && <div className="muted" style={{ fontSize: "0.78rem" }}>{r.brand}</div>}
                </td>
                <td>{r.device_category}</td>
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
                <td style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                  {formatDateTime(r.submitted_at)}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void openDetails(r)}
                  >
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="muted" style={{ textAlign: "center", padding: 28 }}>
                  No repair requests match your current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="repair-detail-title"
          onClick={() => setSelected(null)}
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div>
                <div className="mono muted" style={{ fontSize: "0.78rem" }}>
                  REPAIR #{selected.id}
                </div>
                <h2 id="repair-detail-title">{selected.device_name}</h2>
              </div>
              <RepairStatusBadge status={selected.status} />
            </div>

            <div style={{ fontSize: "0.9rem" }}>
              <strong>Issue Description:</strong>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                {selected.issue_description}
              </p>
            </div>

            {selected.photo_path && (
              <img
                src={selected.photo_path}
                alt={selected.device_name}
                className="photo-thumb"
              />
            )}

            {selected.parts_used.length > 0 && (
              <div>
                <h3 style={{ fontSize: "0.92rem", marginBottom: 6 }}>Spare Parts Recorded</h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.86rem" }}>
                  {selected.parts_used.map((u) => (
                    <li key={u.id}>
                      {u.quantity}× {u.part_name} — <strong>{u.status}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h3 style={{ fontSize: "0.92rem", marginBottom: 10 }}>Audit History</h3>
              {historyLoading ? (
                <p className="muted">Loading history...</p>
              ) : (
                <ul className="timeline">
                  {history.map((h) => (
                    <li key={h.id} className="timeline-item">
                      <span className="timeline-dot" aria-hidden="true" />
                      <div className="row-between">
                        <strong style={{ fontSize: "0.84rem" }}>
                          {h.old_status ? `${h.old_status} → ` : ""}
                          {h.new_status}
                        </strong>
                        <span className="mono muted" style={{ fontSize: "0.74rem" }}>
                          {formatDateTime(h.created_at)}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: "0.8rem" }}>
                        {h.author_name || "System"}: {h.notes}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => setSelected(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
