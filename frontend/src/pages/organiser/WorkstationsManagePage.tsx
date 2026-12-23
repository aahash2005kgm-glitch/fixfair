import { useState } from "react";
import { MonitorCheck, Plus } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";

export function WorkstationsManagePage() {
  const { selectedEvent, workstations, refreshAll } = useOrganiserEvent();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const ws = await api.createWorkstation(selectedEvent.id, name.trim());
      setName("");
      setMessage(`Workstation "${ws.name}" added.`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workstation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForceFree = async (wsId: number) => {
    setError("");
    setMessage("");
    try {
      await api.updateWorkstation(wsId, { is_occupied: false });
      setMessage("Workstation marked available.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update workstation.");
    }
  };

  const availableCount = workstations.filter((w) => !w.is_occupied).length;
  const occupiedCount = workstations.filter((w) => w.is_occupied).length;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Workstation Management</h1>
          <p>
            Each workstation holds at most one active repair, enforced atomically in the database.
          </p>
        </div>
        <div className="row-wrap">
          <span className="badge badge-completed">{availableCount} Available</span>
          <span className="badge badge-inspecting">{occupiedCount} Occupied</span>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="dashboard-split">
        <div className="bench-list">
          {workstations.map((ws) => (
            <div key={ws.id} className={`bench-row ${ws.is_occupied ? "occupied" : "free"}`}>
              <div className="stack-sm" style={{ gap: 4 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <MonitorCheck size={18} aria-hidden="true" />
                  <strong style={{ fontFamily: "var(--font-display)", fontSize: "1.02rem" }}>
                    {ws.name}
                  </strong>
                </div>
                {ws.is_occupied ? (
                  <div style={{ fontSize: "0.86rem" }}>
                    Assigned to <strong>{ws.current_device_name || "Active repair"}</strong>
                    {ws.current_technician_name ? ` · ${ws.current_technician_name}` : ""}
                    {ws.current_repair_id ? ` (#${ws.current_repair_id})` : ""}
                  </div>
                ) : (
                  <div className="muted" style={{ fontSize: "0.84rem" }}>
                    Unoccupied — ready to be reserved by the next technician claim.
                  </div>
                )}
              </div>
              <div className="row-wrap">
                <span className={`badge ${ws.is_occupied ? "badge-inspecting" : "badge-completed"}`}>
                  {ws.is_occupied ? "Occupied" : "Available"}
                </span>
                {ws.is_occupied && !ws.current_repair_id && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleForceFree(ws.id)}
                  >
                    Mark Free
                  </button>
                )}
              </div>
            </div>
          ))}
          {workstations.length === 0 && (
            <div className="panel muted" style={{ textAlign: "center" }}>
              No workstations configured yet. Add one on the right.
            </div>
          )}
        </div>

        <form onSubmit={handleAdd} className="panel panel-strong form-grid" style={{ alignSelf: "start" }}>
          <h2 style={{ fontSize: "1.12rem" }}>Add Workstation Bench</h2>
          <div className="field">
            <label htmlFor="ws-name">Workstation Name *</label>
            <input
              id="ws-name"
              type="text"
              className="input"
              required
              minLength={2}
              maxLength={80}
              placeholder="e.g. Bench D — Soldering"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !selectedEvent || selectedEvent.status === "CLOSED"}
          >
            <Plus size={16} aria-hidden="true" />
            {submitting ? "Adding..." : "Add Workstation"}
          </button>
        </form>
      </div>
    </div>
  );
}
