import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { EmptyState, LoadingState } from "../../components/StateViews";
import { PriorityBadge, RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";

export function MyRepairsPage() {
  const { activeRepair, myRepairs, loading } = useTechnicianEvent();
  if (loading) return <LoadingState message="Loading your repairs..." />;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>My Assigned Repairs</h1>
          <p>Focus on your active repair ticket. Each technician holds one active device at a time.</p>
        </div>
      </div>

      {activeRepair ? (
        <div className="ticket-row urgent" style={{ borderLeftColor: "var(--orange)" }}>
          <div className="ticket-top">
            <div>
              <div className="mono muted" style={{ fontSize: "0.78rem" }}>
                ACTIVE · #{activeRepair.id} · {activeRepair.workstation_name}
              </div>
              <h2 style={{ fontSize: "1.35rem", marginTop: 2 }}>{activeRepair.device_name}</h2>
              <div className="muted" style={{ fontSize: "0.86rem" }}>
                {activeRepair.device_category}
                {activeRepair.brand ? ` · ${activeRepair.brand}` : ""}
              </div>
            </div>
            <div className="row-wrap">
              <PriorityBadge priority={activeRepair.priority} />
              <RepairStatusBadge status={activeRepair.status} />
            </div>
          </div>
          <p style={{ margin: 0 }}>{activeRepair.issue_description}</p>
          <div className="row-between">
            <span className="muted" style={{ fontSize: "0.82rem" }}>
              Claimed {formatDateTime(activeRepair.claimed_at)}
            </span>
            <Link to={`/technician/repairs/${activeRepair.id}`} className="btn btn-primary">
              Open Inspection Workspace <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <EmptyState
          title="No Active Repair"
          description="You do not have an active device assigned right now. Claim one from the available queue."
          action={
            <Link to="/technician/available" className="btn btn-primary">
              Browse Available Queue
            </Link>
          }
        />
      )}

      {myRepairs.filter((r) => r.id !== activeRepair?.id).length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h3>Completed / Closed by You</h3>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Device</th>
                  <th>Status</th>
                  <th>Completed</th>
                  <th>View</th>
                </tr>
              </thead>
              <tbody>
                {myRepairs
                  .filter((r) => r.id !== activeRepair?.id)
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="mono">#{r.id}</td>
                      <td><strong>{r.device_name}</strong></td>
                      <td><RepairStatusBadge status={r.status} /></td>
                      <td>{formatDateTime(r.completed_at)}</td>
                      <td>
                        <Link to={`/technician/repairs/${r.id}`} className="btn btn-secondary btn-sm">
                          Notes
                        </Link>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
