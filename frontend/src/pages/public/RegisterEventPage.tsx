import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { api } from "../../services/api";
import { EventStatusBadge } from "../../components/StatusBadge";
import type { PublicEvent } from "../../types";

export function RegisterEventPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setError("");
    setEvent(null);
    try {
      const found = await api.getPublicEvent(cleaned);
      setEvent(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not find an event with that code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 640, padding: "40px 20px" }}>
      <div className="page-header">
        <div>
          <h1>Register a Device</h1>
          <p>Enter the event code displayed at the repair café check-in desk. No account required.</p>
        </div>
      </div>

      <form onSubmit={handleLookup} className="panel panel-strong stack-md">
        <div className="field">
          <label htmlFor="event-code-input">Event Code</label>
          <input
            id="event-code-input"
            type="text"
            className="input mono"
            placeholder="e.g. CBE-2026"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            required
          />
          <span className="field-hint">
            Ask the volunteer at reception if you do not see the code poster.
          </span>
        </div>
        <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
          {loading ? "Looking up event..." : "Find Repair Event"}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>

      {error && (
        <div className="alert alert-error" style={{ marginTop: 18 }} role="alert">
          {error}
        </div>
      )}

      {event && (
        <div className="panel panel-blue stack-md" style={{ marginTop: 22 }}>
          <div className="row-between">
            <div>
              <div className="mono muted" style={{ fontSize: "0.78rem" }}>
                EVENT CODE: {event.event_code}
              </div>
              <h2 style={{ marginTop: 4 }}>{event.name}</h2>
            </div>
            <EventStatusBadge status={event.status} />
          </div>
          {event.description && <p style={{ margin: 0 }}>{event.description}</p>}
          <div className="row-wrap muted" style={{ fontSize: "0.88rem" }}>
            {event.location && (
              <span className="row-wrap" style={{ gap: 5 }}>
                <MapPin size={15} aria-hidden="true" /> {event.location}
              </span>
            )}
            {event.start_time && (
              <span className="row-wrap" style={{ gap: 5 }}>
                <CalendarDays size={15} aria-hidden="true" />{" "}
                {new Date(event.start_time).toLocaleDateString()}
              </span>
            )}
          </div>

          {event.status === "ACTIVE" ? (
            <button
              type="button"
              className="btn btn-accent btn-lg btn-block"
              onClick={() => navigate(`/events/${encodeURIComponent(event.event_code)}/submit`)}
            >
              Continue to Device Submission <ArrowRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="alert alert-warning">
              {event.status === "CLOSED"
                ? "This event is closed and no longer accepting new device submissions."
                : "This event has not started yet. Please wait for the organiser to open registration."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
