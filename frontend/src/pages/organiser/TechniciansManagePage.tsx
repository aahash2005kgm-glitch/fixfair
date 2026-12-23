import { useState } from "react";
import { UserPlus, Trash2 } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";

export function TechniciansManagePage() {
  const { selectedEvent, technicians, refreshAll } = useOrganiserEvent();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      const user = await api.createTechnician({
        name: name.trim(),
        email: email.trim(),
        password,
        event_id: selectedEvent.id,
      });
      setName("");
      setEmail("");
      setPassword("");
      setMessage(`Technician "${user.name}" added to ${selectedEvent.name}.`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add technician.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (techId: number, techName: string) => {
    if (!selectedEvent) return;
    if (!window.confirm(`Remove ${techName} from this event?`)) return;
    setError("");
    setMessage("");
    try {
      await api.removeTechnician(selectedEvent.id, techId);
      setMessage(`Removed ${techName} from event.`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot remove technician.");
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Technician Management</h1>
          <p>
            Assign volunteer technicians to{" "}
            <strong>{selectedEvent?.name || "this event"}</strong> (max 30 per event).
          </p>
        </div>
        <span className="mono muted" style={{ fontWeight: 700 }}>
          {technicians.length}/30 assigned
        </span>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="dashboard-split">
        <div className="table-wrap" style={{ alignSelf: "start" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Technician</th>
                <th>Current Assignment</th>
                <th>Completed</th>
                <th>Unrepairable</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {technicians.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                    <div className="muted" style={{ fontSize: "0.78rem" }}>{t.email}</div>
                  </td>
                  <td>
                    {t.active_device_name ? (
                      <span className="badge badge-repairing">
                        #{t.active_repair_id} {t.active_device_name}
                      </span>
                    ) : (
                      <span className="badge badge-completed">Available</span>
                    )}
                  </td>
                  <td className="mono" style={{ fontWeight: 700, color: "var(--success)" }}>
                    {t.completed_count}
                  </td>
                  <td className="mono" style={{ color: "var(--error)" }}>
                    {t.unrepairable_count}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={Boolean(t.active_repair_id)}
                      onClick={() => void handleRemove(t.id, t.name)}
                    >
                      <Trash2 size={13} aria-hidden="true" /> Remove
                    </button>
                  </td>
                </tr>
              ))}
              {technicians.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted" style={{ textAlign: "center", padding: 24 }}>
                    No technicians assigned yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAdd} className="panel panel-strong form-grid">
          <h2 style={{ fontSize: "1.12rem" }}>Add Technician Account</h2>
          <div className="field">
            <label htmlFor="tech-name">Full Name *</label>
            <input
              id="tech-name"
              type="text"
              className="input"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Karthik Subramanian"
            />
          </div>
          <div className="field">
            <label htmlFor="tech-email">Email *</label>
            <input
              id="tech-email"
              type="email"
              className="input"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tech@example.org"
            />
          </div>
          <div className="field">
            <label htmlFor="tech-password">Initial Password (min 8 chars) *</label>
            <input
              id="tech-password"
              type="password"
              className="input"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !selectedEvent || selectedEvent.status === "CLOSED"}
          >
            <UserPlus size={16} aria-hidden="true" />
            {submitting ? "Adding..." : "Add Technician"}
          </button>
        </form>
      </div>
    </div>
  );
}
