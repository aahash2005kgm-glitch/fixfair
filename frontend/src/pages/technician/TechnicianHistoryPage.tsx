import { Link } from "react-router-dom";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { EmptyState, LoadingState } from "../../components/StateViews";
import { RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";

export function TechnicianHistoryPage() {
  const { myRepairs, loading } = useTechnicianEvent();
  if (loading) return <LoadingState message="Loading repair history..." />;

  const done = myRepairs.filter((r) => ["COMPLETED", "UNREPAIRABLE"].includes(r.status));

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Repair History</h1>
          <p>Completed and unrepairable devices handled by your account.</p>
        </div>
        <span className="mono muted" style={{ fontWeight: 700 }}>
          {done.length} recorded
        </span>
      </div>

      {done.length === 0 ? (
        <EmptyState
          title="No Completed Repairs Yet"
          description="Devices you mark completed or unrepairable will appear here with full notes."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Device</th>
                <th>Category</th>
                <th>Outcome</th>
                <th>Notes</th>
                <th>Completed</th>
                <th>Audit</th>
              </tr>
            </thead>
            <tbody>
              {done.map((r) => (
                <tr key={r.id}>
                  <td className="mono">#{r.id}</td>
                  <td><strong>{r.device_name}</strong></td>
                  <td>{r.device_category}</td>
                  <td><RepairStatusBadge status={r.status} /></td>
                  <td className="muted" style={{ maxWidth: 260 }}>
                    {r.visitor_notes || "—"}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(r.completed_at)}</td>
                  <td>
                    <Link to={`/technician/repairs/${r.id}`} className="btn btn-secondary btn-sm">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
