import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, PackagePlus, Undo2, Wrench, XCircle } from "lucide-react";
import { api } from "../../services/api";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { ErrorState, LoadingState } from "../../components/StateViews";
import { PriorityBadge, RepairStatusBadge, formatDateTime } from "../../components/StatusBadge";
import type { RepairRequest, RepairUpdateItem } from "../../types";

export function InspectionWorkspacePage() {
  const { repairId = "" } = useParams();
  const navigate = useNavigate();
  const { inventory, refresh: refreshEvent } = useTechnicianEvent();
  const [repair, setRepair] = useState<RepairRequest | null>(null);
  const [history, setHistory] = useState<RepairUpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [visibleToVisitor, setVisibleToVisitor] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // Quick part add state
  const [partId, setPartId] = useState<number>(0);
  const [partQty, setPartQty] = useState<number>(1);
  const [partAction, setPartAction] = useState<"REQUEST" | "CONSUME">("CONSUME");

  const load = useCallback(async () => {
    setError("");
    try {
      const [rep, hist] = await Promise.all([
        api.getRepair(Number(repairId)),
        api.getRepairHistory(Number(repairId)),
      ]);
      setRepair(rep);
      setHistory(hist);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repair.");
    } finally {
      setLoading(false);
    }
  }, [repairId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!partId && inventory.length > 0) {
      setPartId(inventory[0].id);
    }
  }, [inventory, partId]);

  const handleTransition = async (nextStatus: string) => {
    if (!repair) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.updateRepairStatus(repair.id, {
        status: nextStatus,
        notes: notes.trim(),
        visible_to_visitor: visibleToVisitor,
      });
      setNotes("");
      setMessage(`Status updated to ${nextStatus}.`);
      await Promise.all([load(), refreshEvent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status transition failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRelease = async () => {
    if (!repair) return;
    if (!window.confirm("Release this repair back to the queue and free your workstation?")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.releaseRepair(repair.id, notes.trim());
      await refreshEvent();
      navigate("/technician/available");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not release repair.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repair || !partId) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.addPartToRepair(repair.id, {
        inventory_item_id: partId,
        quantity: partQty,
        action: partAction,
        notes: notes.trim(),
        idempotency_key: `${repair.id}-${partId}-${Date.now()}`,
      });
      setMessage(
        partAction === "REQUEST"
          ? "Spare part requested and reserved."
          : "Spare part usage recorded and stock deducted."
      );
      await Promise.all([load(), refreshEvent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record spare part.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Opening inspection workspace..." />;
  if (!repair) return <ErrorState message={error || "Repair not found."} />;

  const isActive = ["CLAIMED", "INSPECTING", "REPAIRING"].includes(repair.status);

  return (
    <div className="stack-lg">
      <div className="row-between">
        <Link to="/technician" className="btn btn-secondary btn-sm">
          <ArrowLeft size={15} aria-hidden="true" /> Back to Console
        </Link>
        <div className="row-wrap">
          <PriorityBadge priority={repair.priority} />
          <RepairStatusBadge status={repair.status} />
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="dashboard-split">
        <div className="stack-md">
          <div className="panel panel-strong stack-md">
            <div>
              <div className="mono muted" style={{ fontSize: "0.78rem" }}>
                TICKET #{repair.id} · {repair.workstation_name || "No bench assigned"}
              </div>
              <h1 style={{ fontSize: "1.6rem", marginTop: 4 }}>{repair.device_name}</h1>
              <div className="muted">
                {repair.device_category}
                {repair.brand ? ` · ${repair.brand}` : ""}
              </div>
            </div>

            <div>
              <h3 style={{ fontSize: "0.92rem", marginBottom: 4 }}>Visitor Issue Report</h3>
              <p style={{ margin: 0 }}>{repair.issue_description}</p>
            </div>

            {repair.photo_path && (
              <img
                src={repair.photo_path}
                alt={`Photo of ${repair.device_name}`}
                className="photo-thumb"
              />
            )}
          </div>

          {isActive && (
            <div className="panel panel-strong stack-md">
              <h2>Workflow Actions</h2>
              <div className="field">
                <label htmlFor="insp-notes">Inspection / Repair Notes</label>
                <textarea
                  id="insp-notes"
                  className="textarea"
                  maxLength={1000}
                  placeholder="Enter diagnostic findings, safety checks, or repair outcome..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
                <label className="row-wrap" style={{ fontSize: "0.84rem", fontWeight: 500, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={visibleToVisitor}
                    onChange={(e) => setVisibleToVisitor(e.target.checked)}
                  />
                  Show this note on the visitor's live tracking page
                </label>
              </div>

              <div className="row-wrap">
                {repair.status === "CLAIMED" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleTransition("INSPECTING")}
                    >
                      Start Inspecting
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void handleRelease()}
                    >
                      <Undo2 size={15} aria-hidden="true" /> Release Back to Queue
                    </button>
                  </>
                )}

                {repair.status === "INSPECTING" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleTransition("REPAIRING")}
                    >
                      <Wrench size={15} aria-hidden="true" /> Begin Repairing
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={() => void handleTransition("UNREPAIRABLE")}
                    >
                      <XCircle size={15} aria-hidden="true" /> Mark Unrepairable
                    </button>
                  </>
                )}

                {repair.status === "REPAIRING" && (
                  <button
                    type="button"
                    className="btn btn-success btn-lg"
                    disabled={busy}
                    onClick={() => void handleTransition("COMPLETED")}
                  >
                    <CheckCircle2 size={18} aria-hidden="true" /> Complete Repair & Free Bench
                  </button>
                )}
              </div>
            </div>
          )}

          {isActive && (
            <form onSubmit={handleAddPart} className="panel stack-md">
              <h3 className="row-wrap" style={{ gap: 7 }}>
                <PackagePlus size={18} aria-hidden="true" /> Spare Parts Used / Requested
              </h3>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="ws-part-select">Part</label>
                  <select
                    id="ws-part-select"
                    className="select"
                    value={partId}
                    onChange={(e) => setPartId(Number(e.target.value))}
                  >
                    {inventory.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.part_name} ({item.available_quantity} avail.)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="ws-part-qty">Qty</label>
                    <input
                      id="ws-part-qty"
                      type="number"
                      min={1}
                      max={50}
                      className="input mono"
                      value={partQty}
                      onChange={(e) => setPartQty(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="ws-part-action">Mode</label>
                    <select
                      id="ws-part-action"
                      className="select"
                      value={partAction}
                      onChange={(e) => setPartAction(e.target.value as "REQUEST" | "CONSUME")}
                    >
                      <option value="CONSUME">Record Used</option>
                      <option value="REQUEST">Request Reserve</option>
                    </select>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={busy || inventory.length === 0}
              >
                {partAction === "REQUEST" ? "Request Part" : "Record Part Used"}
              </button>
            </form>
          )}
        </div>

        <div className="stack-md">
          <div className="panel">
            <div className="panel-header">
              <h3>Parts Logged ({repair.parts_used.length})</h3>
            </div>
            {repair.parts_used.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
                No spare parts logged on this ticket.
              </p>
            ) : (
              <ul className="activity-list">
                {repair.parts_used.map((u) => (
                  <li key={u.id} className="activity-item">
                    <span className="mono" style={{ fontWeight: 700 }}>{u.quantity}×</span>
                    <div>
                      <strong>{u.part_name}</strong>{" "}
                      <span className="badge badge-queued">{u.status}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <h3>Repair Audit Timeline</h3>
            </div>
            <ul className="timeline">
              {history.map((h) => (
                <li key={h.id} className="timeline-item">
                  <span className="timeline-dot" aria-hidden="true" />
                  <div className="row-between">
                    <strong style={{ fontSize: "0.84rem" }}>
                      {h.old_status ? `${h.old_status} → ` : ""}
                      {h.new_status}
                    </strong>
                    <span className="mono muted" style={{ fontSize: "0.74rem" }}>
                      {formatDateTime(h.created_at)}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: "0.82rem" }}>
                    {h.author_name || "System"}: {h.notes}
                    {!h.visible_to_visitor && <em> (Internal note)</em>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
