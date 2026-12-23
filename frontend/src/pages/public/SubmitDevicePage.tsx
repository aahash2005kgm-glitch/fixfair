import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Camera, CheckCircle2, Copy, ArrowRight } from "lucide-react";
import { api } from "../../services/api";
import { LoadingState, ErrorState } from "../../components/StateViews";
import { EventStatusBadge } from "../../components/StatusBadge";
import type { PublicEvent, PublicRepairSubmitResponse } from "../../types";

const CATEGORIES = [
  "Fan",
  "Laptop",
  "Phone",
  "Lighting",
  "Kitchen Appliance",
  "Audio",
  "Power",
  "Clothing / Textile",
  "Other",
];

export function SubmitDevicePage() {
  const { eventCode = "" } = useParams();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [deviceName, setDeviceName] = useState("");
  const [category, setCategory] = useState("Fan");
  const [brand, setBrand] = useState("");
  const [issueDescription, setIssueDescription] = useState("");
  const [priority, setPriority] = useState("NORMAL");
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<PublicRepairSubmitResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoadingEvent(true);
      setLoadError("");
      try {
        const ev = await api.getPublicEvent(eventCode);
        setEvent(ev);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Event not found.");
      } finally {
        setLoadingEvent(false);
      }
    };
    void load();
  }, [eventCode]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > 5 * 1024 * 1024) {
      setSubmitError("Photo must be 5 MB or smaller.");
      e.target.value = "";
      return;
    }
    setSubmitError("");
    setPhoto(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    try {
      const fd = new FormData();
      fd.set("device_name", deviceName.trim());
      fd.set("device_category", category);
      fd.set("brand", brand.trim());
      fd.set("issue_description", issueDescription.trim());
      fd.set("priority", priority);
      if (photo) {
        fd.set("photo", photo);
      }
      const res = await api.submitVisitorRepair(eventCode, fd);
      setResult(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to submit device.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyCode = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.tracking_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loadingEvent) {
    return (
      <div className="container" style={{ maxWidth: 680, padding: "40px 20px" }}>
        <LoadingState message="Loading event registration..." />
      </div>
    );
  }

  if (loadError || !event) {
    return (
      <div className="container" style={{ maxWidth: 680, padding: "40px 20px" }}>
        <ErrorState
          title="Event Not Found"
          message={loadError || "Check your event code and try again."}
        />
        <div style={{ marginTop: 16, textAlign: "center" }}>
          <Link to="/register" className="btn btn-secondary">
            Enter Another Code
          </Link>
        </div>
      </div>
    );
  }

  if (result) {
    return (
      <div className="container" style={{ maxWidth: 620, padding: "40px 20px" }}>
        <div className="panel panel-strong stack-md">
          <div className="row-wrap" style={{ color: "var(--success)", gap: 10 }}>
            <CheckCircle2 size={28} aria-hidden="true" />
            <h1 style={{ fontSize: "1.5rem" }}>Device Registered!</h1>
          </div>
          <p style={{ margin: 0 }}>
            Your <strong>{result.device_name}</strong> has been added to the repair queue for{" "}
            <strong>{result.event_name}</strong>. Save your private tracking code below — you
            will need it to follow live progress without an account.
          </p>

          <div className="stack-sm">
            <div className="muted" style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "uppercase" }}>
              Private Tracking Code
            </div>
            <div className="tracking-code-box">{result.tracking_code}</div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyCode}>
              <Copy size={15} aria-hidden="true" />
              {copied ? "Copied to clipboard!" : "Copy Tracking Code"}
            </button>
          </div>

          <div className="alert alert-info">
            Keep this code private. Only someone with this code can view your device's repair
            timeline and final outcome.
          </div>

          <Link
            to={`/track/${encodeURIComponent(result.tracking_code)}`}
            className="btn btn-primary btn-lg btn-block"
          >
            Track Live Repair Progress <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container" style={{ maxWidth: 700, padding: "36px 20px" }}>
      <div className="page-header">
        <div>
          <div className="row-wrap" style={{ gap: 8, marginBottom: 4 }}>
            <span className="mono muted" style={{ fontSize: "0.82rem" }}>
              {event.event_code}
            </span>
            <EventStatusBadge status={event.status} />
          </div>
          <h1>{event.name}</h1>
          <p>{event.location || "Tell us about your broken device so a technician can help."}</p>
        </div>
      </div>

      {event.status !== "ACTIVE" ? (
        <div className="alert alert-warning">
          {event.status === "CLOSED"
            ? "This event is closed and no longer accepting new device submissions."
            : "This event has not opened yet. Please ask an organiser to start the event."}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="panel panel-strong form-grid">
          {submitError && (
            <div className="alert alert-error" role="alert">
              {submitError}
            </div>
          )}

          <div className="field">
            <label htmlFor="device-name">Device Name *</label>
            <input
              id="device-name"
              type="text"
              className="input"
              maxLength={100}
              required
              placeholder="e.g. Pedestal Fan, Mixer Grinder, ThinkPad Laptop"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
            <span className="field-hint">{deviceName.length}/100 characters</span>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="device-category">Category *</label>
              <select
                id="device-category"
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="device-brand">Brand / Model (Optional)</label>
              <input
                id="device-brand"
                type="text"
                className="input"
                maxLength={80}
                placeholder="e.g. Usha, Preethi, Philips"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="issue-desc">What is the problem? *</label>
            <textarea
              id="issue-desc"
              className="textarea"
              maxLength={1000}
              minLength={5}
              required
              placeholder="Describe symptoms, when it stopped working, any burning smell or noise..."
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
            />
            <span className="field-hint">{issueDescription.length}/1000 characters</span>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="device-priority">Urgency</label>
              <select
                id="device-priority"
                className="select"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="LOW">Low — no rush</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High — essential household item</option>
                <option value="URGENT">Urgent — accessibility/work need</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="device-photo">Device Photo (Optional, max 5 MB)</label>
              <input
                id="device-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="input"
                onChange={handlePhotoChange}
              />
              <span className="field-hint">
                <Camera size={12} aria-hidden="true" /> JPEG, PNG, or WEBP only
              </span>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
            {submitting ? "Submitting device..." : "Submit Repair Request"}
          </button>
        </form>
      )}
    </div>
  );
}
