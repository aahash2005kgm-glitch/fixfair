import { useState } from "react";
import { Download, FileCheck2, Printer } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { EmptyState } from "../../components/StateViews";
import { EventStatusBadge, formatDateTime } from "../../components/StatusBadge";

export function ReportsPage() {
  const { selectedEvent, analytics, refreshAll } = useOrganiserEvent();
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (!selectedEvent || !analytics) {
    return (
      <EmptyState
        title="No Event Selected"
        description="Select a repair event to generate a post-event summary report or export CSV data."
      />
    );
  }

  const handleGenerate = async () => {
    setGenerating(true);
    setError("");
    setMessage("");
    try {
      await api.generateSummary(selectedEvent.id);
      setMessage("Post-event summary snapshot generated and saved to the database.");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report.");
    } finally {
      setGenerating(false);
    }
  };

  const t = analytics.totals;

  return (
    <div className="stack-lg">
      <div className="page-header no-print">
        <div>
          <h1>Event Report & CSV Export</h1>
          <p>Generate persistent post-event summary records and export repair data.</p>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={generating}
            onClick={() => void handleGenerate()}
          >
            <FileCheck2 size={16} aria-hidden="true" />
            {generating ? "Generating..." : "Generate Summary Snapshot"}
          </button>
          <a
            href={api.exportCsvUrl(selectedEvent.id)}
            className="btn btn-secondary"
            download
          >
            <Download size={16} aria-hidden="true" /> Export CSV
          </a>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Print Report
          </button>
        </div>
      </div>

      {message && <div className="alert alert-success no-print">{message}</div>}
      {error && <div className="alert alert-error no-print">{error}</div>}

      <div className="panel panel-strong stack-md">
        <div className="row-between" style={{ borderBottom: "2px solid var(--text)", paddingBottom: 14 }}>
          <div>
            <div className="mono muted" style={{ fontSize: "0.78rem", letterSpacing: "0.06em" }}>
              FIXFAIR EVENT SUMMARY REPORT
            </div>
            <h2 style={{ fontSize: "1.5rem", marginTop: 4 }}>{selectedEvent.name}</h2>
            <div className="muted" style={{ fontSize: "0.88rem" }}>
              Code: <span className="mono">{selectedEvent.event_code}</span> ·{" "}
              {selectedEvent.location || "Community venue"}
            </div>
          </div>
          <EventStatusBadge status={selectedEvent.status} />
        </div>

        <div className="metrics-rail" style={{ marginBottom: 0 }}>
          <div className="metric-cell">
            <div className="metric-label">Total Devices</div>
            <div className="metric-value">{t.total_repairs}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Completed</div>
            <div className="metric-value" style={{ color: "var(--success)" }}>
              {t.successful_repairs}
            </div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Unrepairable</div>
            <div className="metric-value" style={{ color: "var(--error)" }}>
              {t.failed_repairs}
            </div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Pending / Active</div>
            <div className="metric-value">{t.pending_repairs + t.in_progress_repairs}</div>
          </div>
          <div className="metric-cell highlight-blue">
            <div className="metric-label">Success Rate</div>
            <div className="metric-value">{t.success_rate}%</div>
            <div className="metric-sub">
              {t.avg_repair_minutes !== null ? `Avg ${t.avg_repair_minutes} min` : "No avg yet"}
            </div>
          </div>
        </div>

        {analytics.latest_summary && (
          <div className="alert alert-info">
            <div>
              <strong>Latest Saved Snapshot:</strong> Generated{" "}
              {formatDateTime(analytics.latest_summary.generated_at)} —{" "}
              {analytics.latest_summary.successful_repairs} repaired out of{" "}
              {analytics.latest_summary.total_repairs} total devices.
            </div>
          </div>
        )}

        <div>
          <h3 style={{ marginBottom: 10 }}>Technician Outcomes</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Technician</th>
                  <th>Completed</th>
                  <th>Active</th>
                  <th>Unrepairable</th>
                </tr>
              </thead>
              <tbody>
                {analytics.technician_performance.map((row) => (
                  <tr key={row.technician}>
                    <td><strong>{row.technician}</strong></td>
                    <td className="mono">{row.completed}</td>
                    <td className="mono">{row.active}</td>
                    <td className="mono">{row.unrepairable}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
