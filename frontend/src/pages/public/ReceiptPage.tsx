import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Printer, XCircle } from "lucide-react";
import { api } from "../../services/api";
import { ErrorState, LoadingState } from "../../components/StateViews";
import { RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";
import type { PublicRepairTracking } from "../../types";

export function ReceiptPage() {
  const { trackingCode = "" } = useParams();
  const [repair, setRepair] = useState<PublicRepairTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api.trackRepair(trackingCode);
        setRepair(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Receipt not found.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [trackingCode]);

  if (loading) {
    return (
      <div className="container" style={{ maxWidth: 680, padding: "40px 20px" }}>
        <LoadingState message="Preparing repair receipt..." />
      </div>
    );
  }
  if (error || !repair) {
    return (
      <div className="container" style={{ maxWidth: 680, padding: "40px 20px" }}>
        <ErrorState title="Receipt Unavailable" message={error || "Invalid tracking code."} />
      </div>
    );
  }

  return (
    <div className="container" style={{ maxWidth: 700, padding: "36px 20px" }}>
      <div className="row-between no-print" style={{ marginBottom: 18 }}>
        <Link to={`/track/${encodeURIComponent(trackingCode)}`} className="btn btn-secondary btn-sm">
          <ArrowLeft size={15} aria-hidden="true" /> Back to Tracking
        </Link>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
          <Printer size={15} aria-hidden="true" /> Print Receipt
        </button>
      </div>

      <div className="panel panel-strong stack-md">
        <div className="row-between" style={{ borderBottom: "2px solid var(--text)", paddingBottom: 14 }}>
          <div>
            <div className="mono muted" style={{ fontSize: "0.78rem", letterSpacing: "0.06em" }}>
              FIXFAIR REPAIR RECEIPT
            </div>
            <h1 style={{ fontSize: "1.5rem", marginTop: 4 }}>{repair.event_name}</h1>
            <div className="muted" style={{ fontSize: "0.86rem" }}>{repair.event_location}</div>
          </div>
          <RepairStatusBadge status={repair.status} />
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 14,
            fontSize: "0.9rem",
          }}
        >
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Tracking Code
            </div>
            <strong className="mono">{trackingCode.toUpperCase()}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Device
            </div>
            <strong>
              {repair.device_name} {repair.brand ? `(${repair.brand})` : ""}
            </strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Category
            </div>
            <strong>{repair.device_category}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Technician
            </div>
            <strong>{repair.technician_name || "—"}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Submitted At
            </div>
            <strong>{formatDateTime(repair.submitted_at)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase" }}>
              Completed At
            </div>
            <strong>{formatDateTime(repair.completed_at)}</strong>
          </div>
        </div>

        <div
          style={{
            background: repair.status === "COMPLETED" ? "var(--success-bg)" : "var(--surface)",
            border: "2px solid var(--text)",
            padding: 16,
            borderRadius: 4,
          }}
        >
          <div className="row-wrap" style={{ gap: 8, marginBottom: 6 }}>
            {repair.status === "COMPLETED" ? (
              <CheckCircle2 size={18} color="#15803d" aria-hidden="true" />
            ) : (
              <XCircle size={18} color="#dc2626" aria-hidden="true" />
            )}
            <strong>Outcome Summary</strong>
          </div>
          <p style={{ margin: 0 }}>
            {repair.visitor_notes || "No additional technician notes were recorded."}
          </p>
        </div>

        <p className="muted" style={{ fontSize: "0.8rem", margin: 0 }}>
          Thank you for supporting community repair and reducing electronic waste.
        </p>
      </div>
    </div>
  );
}
