import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Printer, Search, UserCheck, Wrench, XCircle } from "lucide-react";
import { api, ApiError } from "../../services/api";
import { useWebSocket } from "../../hooks/useWebSocket";
import { ConnectionBanner, ConnectionPill } from "../../components/ConnectionBanner";
import { ErrorState, LoadingState } from "../../components/StateViews";
import { RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";
import type { PublicRepairTracking, RepairStatus, WsMessage } from "../../types";

const STEP_ORDER: { key: RepairStatus; label: string }[] = [
  { key: "QUEUED", label: "Queued" },
  { key: "CLAIMED", label: "Claimed" },
  { key: "INSPECTING", label: "Inspecting" },
  { key: "REPAIRING", label: "Repairing" },
  { key: "COMPLETED", label: "Completed" },
];

export function TrackRepairPage() {
  const { trackingCode: paramCode } = useParams();
  const navigate = useNavigate();
  const [inputCode, setInputCode] = useState(paramCode || "");
  const [repair, setRepair] = useState<PublicRepairTracking | null>(null);
  const [loading, setLoading] = useState(Boolean(paramCode));
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  const loadRepair = useCallback(async (code: string) => {
    setLoading(true);
    setError("");
    setNotFound(false);
    try {
      const data = await api.trackRepair(code);
      setRepair(data);
    } catch (err) {
      setRepair(null);
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not load repair status.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (paramCode) {
      setInputCode(paramCode);
      void loadRepair(paramCode);
    } else {
      setRepair(null);
      setLoading(false);
    }
  }, [paramCode, loadRepair]);

  const handleWsMessage = useCallback(
    (msg: WsMessage) => {
      if (msg.type === "CONNECTED") return;
      if (paramCode) {
        void loadRepair(paramCode);
      }
    },
    [paramCode, loadRepair]
  );

  const wsPath =
    repair && paramCode
      ? `/ws/repairs/${repair.repair_id}?tracking_code=${encodeURIComponent(
          paramCode.trim().toUpperCase()
        )}`
      : null;

  const connState = useWebSocket({
    path: wsPath,
    onMessage: handleWsMessage,
    onReconnect: () => {
      if (paramCode) void loadRepair(paramCode);
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/track/${encodeURIComponent(cleaned)}`);
  };

  const getStepClass = (stepKey: RepairStatus): string => {
    if (!repair) return "";
    if (repair.status === "UNREPAIRABLE") {
      if (stepKey === "COMPLETED") return "failed";
      if (stepKey === "QUEUED" || stepKey === "CLAIMED" || stepKey === "INSPECTING") return "done";
      return "";
    }
    const currentIdx = STEP_ORDER.findIndex((s) => s.key === repair.status);
    const stepIdx = STEP_ORDER.findIndex((s) => s.key === stepKey);
    if (currentIdx === -1) return stepIdx === 0 ? "current" : "";
    if (stepIdx < currentIdx || repair.status === "COMPLETED") return "done";
    if (stepIdx === currentIdx) return "current";
    return "";
  };

  return (
    <div>
      {repair && <ConnectionBanner state={connState} onRetry={() => paramCode && void loadRepair(paramCode)} />}

      <div className="container" style={{ maxWidth: 820, padding: "36px 20px" }}>
        <div className="page-header">
          <div>
            <h1>Track Your Repair</h1>
            <p>Enter your private tracking code for live updates straight from the repair bench.</p>
          </div>
          {repair && <ConnectionPill state={connState} />}
        </div>

        <form onSubmit={handleSearch} className="panel panel-strong" style={{ marginBottom: 22 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input
              type="text"
              className="input mono"
              style={{ flex: 1, minWidth: 220 }}
              aria-label="Private tracking code"
              placeholder="FX-XXXX-XXXX-XXXX"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              required
            />
            <button type="submit" className="btn btn-primary">
              <Search size={16} aria-hidden="true" /> Track Status
            </button>
          </div>
        </form>

        {loading && <LoadingState message="Checking repair status..." />}

        {notFound && (
          <ErrorState
            title="Tracking Code Not Found or Expired"
            message="Double-check your private tracking code (for example FX-XXXX-XXXX-XXXX). No device matches that code."
          />
        )}

        {error && <ErrorState message={error} onRetry={() => paramCode && void loadRepair(paramCode)} />}

        {repair && (
          <div className="stack-lg">
            <div className="panel panel-strong stack-md">
              <div className="row-between">
                <div>
                  <div className="muted" style={{ fontSize: "0.82rem" }}>
                    {repair.event_name} · {repair.event_location}
                  </div>
                  <h2 style={{ fontSize: "1.45rem", marginTop: 4 }}>{repair.device_name}</h2>
                  <div className="muted" style={{ fontSize: "0.88rem" }}>
                    {repair.device_category}
                    {repair.brand ? ` · ${repair.brand}` : ""}
                  </div>
                </div>
                <RepairStatusBadge status={repair.status} />
              </div>

              <div className="stepper" aria-label="Repair progress stages">
                {STEP_ORDER.map((step) => (
                  <div key={step.key} className={`step-node ${getStepClass(step.key)}`}>
                    {repair.status === "UNREPAIRABLE" && step.key === "COMPLETED"
                      ? "Unrepairable"
                      : step.label}
                  </div>
                ))}
              </div>

              {repair.status === "UNREPAIRABLE" && (
                <div className="alert alert-error">
                  <XCircle size={18} aria-hidden="true" />
                  <span>
                    This device was marked unrepairable by the technician. See the notes below
                    for details and next steps.
                  </span>
                </div>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                  background: "var(--surface)",
                  padding: 14,
                  borderRadius: 4,
                  fontSize: "0.9rem",
                }}
              >
                <div>
                  <div className="muted" style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Assigned Technician
                  </div>
                  <div className="row-wrap" style={{ gap: 6, marginTop: 3 }}>
                    <UserCheck size={15} aria-hidden="true" />
                    <strong>{repair.technician_name || "Waiting for technician"}</strong>
                  </div>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Workstation
                  </div>
                  <div className="row-wrap" style={{ gap: 6, marginTop: 3 }}>
                    <Wrench size={15} aria-hidden="true" />
                    <strong>{repair.workstation_name || "Not yet assigned"}</strong>
                  </div>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase" }}>
                    Submitted
                  </div>
                  <strong style={{ display: "block", marginTop: 3 }}>
                    {formatDateTime(repair.submitted_at)}
                  </strong>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: "0.95rem", marginBottom: 4 }}>Reported Issue</h3>
                <p style={{ margin: 0, color: "var(--muted)" }}>{repair.issue_description}</p>
              </div>

              {repair.visitor_notes && (
                <div className="alert alert-info">
                  <div>
                    <strong>Latest Technician Note:</strong> {repair.visitor_notes}
                  </div>
                </div>
              )}

              {repair.photo_path && (
                <div>
                  <h3 style={{ fontSize: "0.95rem", marginBottom: 8 }}>Uploaded Device Photo</h3>
                  <img
                    src={repair.photo_path}
                    alt={`Uploaded photo of ${repair.device_name}`}
                    className="photo-thumb"
                  />
                </div>
              )}

              {(repair.status === "COMPLETED" || repair.status === "UNREPAIRABLE") && paramCode && (
                <Link
                  to={`/receipt/${encodeURIComponent(paramCode)}`}
                  className="btn btn-secondary"
                >
                  <Printer size={16} aria-hidden="true" /> View Printable Repair Receipt
                </Link>
              )}
            </div>

            <div className="panel">
              <div className="panel-header">
                <h3>Repair Timeline</h3>
                <span className="muted" style={{ fontSize: "0.82rem" }}>
                  {repair.timeline.length} updates
                </span>
              </div>
              <ul className="timeline">
                {repair.timeline.map((item, idx) => (
                  <li key={idx} className="timeline-item">
                    <span
                      className={`timeline-dot ${
                        item.new_status === "COMPLETED"
                          ? "completed"
                          : item.new_status === "UNREPAIRABLE"
                          ? "unrepairable"
                          : item.new_status === "REPAIRING" || item.new_status === "INSPECTING"
                          ? "active"
                          : ""
                      }`}
                      aria-hidden="true"
                    />
                    <div className="row-between" style={{ gap: 8 }}>
                      <strong style={{ fontSize: "0.9rem" }}>{item.new_status}</strong>
                      <span className="mono muted" style={{ fontSize: "0.78rem" }}>
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>
                    {item.notes && (
                      <p style={{ margin: "3px 0 0", color: "var(--muted)", fontSize: "0.88rem" }}>
                        {item.notes}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
