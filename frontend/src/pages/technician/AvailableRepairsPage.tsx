import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Hand } from "lucide-react";
import { api } from "../../services/api";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { ConnectionBanner } from "../../components/ConnectionBanner";
import { EmptyState, LoadingState } from "../../components/StateViews";
import { PriorityBadge, formatDateTime } from "../../components/StatusBadge";

export function AvailableRepairsPage() {
  const navigate = useNavigate();
  const { event, availableRepairs, activeRepair, workstations, loading, connectionState, refresh } =
    useTechnicianEvent();
  const freeWorkstations = workstations.filter((w) => !w.is_occupied);
  const [selectedWs, setSelectedWs] = useState<number>(freeWorkstations[0]?.id || 0);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const effectiveWsId =
    freeWorkstations.some((w) => w.id === selectedWs)
      ? selectedWs
      : freeWorkstations[0]?.id || 0;

  const handleClaim = async (repairId: number) => {
    if (!effectiveWsId) {
      setError("All workstations are currently occupied. Please wait for a free bench.");
      return;
    }
    setClaimingId(repairId);
    setError("");
    try {
      const claimed = await api.claimRepair(repairId, effectiveWsId);
      await refresh();
      navigate(`/technician/repairs/${claimed.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Conflict while claiming repair. Another technician may have claimed it."
      );
      await refresh();
    } finally {
      setClaimingId(null);
    }
  };

  if (loading) return <LoadingState message="Loading available queue..." />;

  return (
    <div className="stack-lg">
      <ConnectionBanner state={connectionState} onRetry={() => void refresh()} />

      <div className="page-header">
        <div>
          <h1>Available Repair Queue</h1>
          <p>
            Select a free workstation and claim a repair atomically. First claim wins — duplicates
            are blocked.
          </p>
        </div>
        <span className="mono muted" style={{ fontWeight: 700 }}>
          {availableRepairs.length} waiting
        </span>
      </div>

      {activeRepair && (
        <div className="alert alert-warning">
          You currently have an active repair (<strong>#{activeRepair.id} {activeRepair.device_name}</strong>).
          Complete or release it before claiming another device.
        </div>
      )}

      {event?.status === "CLOSED" && (
        <div className="alert alert-error">
          This event is closed. Claiming new repairs is disabled.
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="panel row-between">
        <label htmlFor="claim-ws-select" style={{ fontWeight: 700, fontSize: "0.9rem" }}>
          Workstation to Reserve on Claim:
        </label>
        <select
          id="claim-ws-select"
          className="select"
          style={{ width: "auto", minWidth: 240 }}
          value={effectiveWsId}
          onChange={(e) => setSelectedWs(Number(e.target.value))}
          disabled={freeWorkstations.length === 0}
        >
          {freeWorkstations.length === 0 && <option value={0}>No free workstations</option>}
          {freeWorkstations.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} (Available)
            </option>
          ))}
        </select>
      </div>

      {availableRepairs.length === 0 ? (
        <EmptyState
          title="Queue Clear"
          description="No devices are currently waiting for assignment. New visitor submissions appear here instantly."
        />
      ) : (
        <div className="ticket-list">
          {availableRepairs.map((r) => (
            <div
              key={r.id}
              className={`ticket-row ${
                r.priority === "URGENT" ? "urgent" : r.priority === "HIGH" ? "high" : ""
              }`}
            >
              <div className="ticket-top">
                <div>
                  <div className="mono muted" style={{ fontSize: "0.76rem" }}>
                    TICKET #{r.id} · {formatDateTime(r.submitted_at)}
                  </div>
                  <h2 style={{ fontSize: "1.18rem", marginTop: 2 }}>{r.device_name}</h2>
                  <div className="muted" style={{ fontSize: "0.84rem" }}>
                    {r.device_category}
                    {r.brand ? ` · ${r.brand}` : ""}
                  </div>
                </div>
                <PriorityBadge priority={r.priority} />
              </div>
              <p style={{ margin: 0 }}>{r.issue_description}</p>
              <div className="row-between">
                <span className="muted" style={{ fontSize: "0.8rem" }}>
                  {r.photo_path ? "Photo attached" : "No photo"}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    Boolean(activeRepair) ||
                    freeWorkstations.length === 0 ||
                    claimingId !== null ||
                    event?.status === "CLOSED"
                  }
                  onClick={() => void handleClaim(r.id)}
                >
                  <Hand size={16} aria-hidden="true" />
                  {claimingId === r.id ? "Claiming..." : "Claim & Reserve Bench"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
