import { useState } from "react";
import { Lock, Pencil, Play, Plus } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { EventStatusBadge, formatDateTime } from "../../components/StatusBadge";
import type { EventItem } from "../../types";

export function EventsManagePage() {
  const { events, selectedEventId, setSelectedEventId, refreshAll } = useOrganiserEvent();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [eventCode, setEventCode] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Edit event modal state
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const openEdit = (ev: EventItem) => {
    setEditing(ev);
    setEditName(ev.name);
    setEditLocation(ev.location);
    setEditDesc(ev.description);
    setError("");
    setMessage("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    setError("");
    setMessage("");
    try {
      const updated = await api.updateEvent(editing.id, {
        name: editName.trim(),
        location: editLocation.trim(),
        description: editDesc.trim(),
      });
      setEditing(null);
      setMessage(`Updated event "${updated.name}".`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update event.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const ev = await api.createEvent({
        name: name.trim(),
        location: location.trim(),
        description: description.trim(),
        event_code: eventCode.trim() ? eventCode.trim().toUpperCase() : undefined,
      });
      setName("");
      setLocation("");
      setEventCode("");
      setDescription("");
      setSelectedEventId(ev.id);
      setMessage(`Event "${ev.name}" created with code ${ev.event_code}.`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create event.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStart = async (eventId: number) => {
    setError("");
    setMessage("");
    try {
      await api.startEvent(eventId);
      setMessage("Event started. Visitors can now submit devices.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start event.");
    }
  };

  const handleClose = async (eventId: number) => {
    if (
      !window.confirm(
        "Close this event? New visitor submissions, repair claims, and inventory changes will be disabled."
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    try {
      await api.closeEvent(eventId);
      setMessage("Event closed. Records remain available for final reporting and CSV export.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not close event.");
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Event Management</h1>
          <p>Create, start, edit, and close community repair events.</p>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="dashboard-split">
        <div className="table-wrap" style={{ alignSelf: "start" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Code</th>
                <th>Status</th>
                <th>Counts</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr
                  key={ev.id}
                  style={
                    ev.id === selectedEventId ? { background: "var(--blue-tint)" } : undefined
                  }
                >
                  <td>
                    <strong>{ev.name}</strong>
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {ev.location || "No location"}
                    </div>
                    <div className="muted" style={{ fontSize: "0.74rem" }}>
                      Created {formatDateTime(ev.created_at)}
                    </div>
                  </td>
                  <td>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {ev.event_code}
                    </span>
                  </td>
                  <td>
                    <EventStatusBadge status={ev.status} />
                    {ev.is_demo && (
                      <div className="muted" style={{ fontSize: "0.72rem", marginTop: 3 }}>
                        Demo Event
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: "0.82rem" }}>
                    <div>{ev.repair_count} repairs</div>
                    <div>{ev.technician_count} techs</div>
                    <div>{ev.workstation_count} benches</div>
                  </td>
                  <td>
                    <div className="stack-sm">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedEventId(ev.id)}
                      >
                        {ev.id === selectedEventId ? "Selected" : "Select"}
                      </button>
                      {ev.status !== "CLOSED" && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEdit(ev)}
                        >
                          <Pencil size={13} aria-hidden="true" /> Edit
                        </button>
                      )}
                      {ev.status === "DRAFT" && (
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => void handleStart(ev.id)}
                        >
                          <Play size={13} aria-hidden="true" /> Start
                        </button>
                      )}
                      {ev.status === "ACTIVE" && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleClose(ev.id)}
                        >
                          <Lock size={13} aria-hidden="true" /> Close
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted" style={{ textAlign: "center" }}>
                    No events created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleCreate} className="panel panel-strong form-grid">
          <h2 style={{ fontSize: "1.15rem" }}>Create New Event</h2>
          <div className="field">
            <label htmlFor="ev-name">Event Name *</label>
            <input
              id="ev-name"
              type="text"
              className="input"
              required
              minLength={3}
              maxLength={160}
              placeholder="e.g. Peelamedu Repair Saturday"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ev-location">Location</label>
            <input
              id="ev-location"
              type="text"
              className="input"
              maxLength={200}
              placeholder="e.g. Community Library Hall, Coimbatore"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ev-code">Custom Event Code (Optional)</label>
            <input
              id="ev-code"
              type="text"
              className="input mono"
              maxLength={32}
              placeholder="Leave blank to auto-generate"
              value={eventCode}
              onChange={(e) => setEventCode(e.target.value.toUpperCase())}
            />
          </div>
          <div className="field">
            <label htmlFor="ev-desc">Description</label>
            <textarea
              id="ev-desc"
              className="textarea"
              maxLength={1000}
              placeholder="Accepted device types, safety notes, arrival guidance..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Plus size={16} aria-hidden="true" />
            {submitting ? "Creating..." : "Create Event (Draft)"}
          </button>
        </form>
      </div>

      {editing && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-event-title"
          onClick={() => setEditing(null)}
        >
          <form
            className="modal-card form-grid"
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <h2 id="edit-event-title">Edit Event</h2>
              <span className="mono muted">{editing.event_code}</span>
            </div>
            <div className="field">
              <label htmlFor="edit-ev-name">Event Name *</label>
              <input
                id="edit-ev-name"
                type="text"
                className="input"
                required
                minLength={3}
                maxLength={160}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-ev-location">Location</label>
              <input
                id="edit-ev-location"
                type="text"
                className="input"
                maxLength={200}
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-ev-desc">Description</label>
              <textarea
                id="edit-ev-desc"
                className="textarea"
                maxLength={1000}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>
            <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
