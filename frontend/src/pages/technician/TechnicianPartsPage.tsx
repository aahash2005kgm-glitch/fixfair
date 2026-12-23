import { useState } from "react";
import { PackagePlus } from "lucide-react";
import { api } from "../../services/api";
import { useTechnicianEvent } from "../../hooks/useTechnicianEvent";
import { EmptyState } from "../../components/StateViews";

export function TechnicianPartsPage() {
  const { activeRepair, inventory, refresh } = useTechnicianEvent();
  const [itemId, setItemId] = useState<number>(inventory[0]?.id || 0);
  const [quantity, setQuantity] = useState(1);
  const [action, setAction] = useState<"REQUEST" | "CONSUME">("REQUEST");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const effectiveItemId = inventory.some((i) => i.id === itemId) ? itemId : inventory[0]?.id || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRepair || !effectiveItemId) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.addPartToRepair(activeRepair.id, {
        inventory_item_id: effectiveItemId,
        quantity,
        action,
        notes: notes.trim(),
        idempotency_key: `tech-${activeRepair.id}-${effectiveItemId}-${Date.now()}`,
      });
      setNotes("");
      setQuantity(1);
      setMessage(
        action === "REQUEST"
          ? "Part requested and reserved from inventory."
          : "Part usage recorded and deducted atomically."
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not allocate part.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Spare-Parts Request</h1>
          <p>Request or log spare parts for your currently assigned repair.</p>
        </div>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {!activeRepair ? (
        <EmptyState
          title="No Active Repair Assigned"
          description="Claim a repair first before requesting or logging spare parts."
        />
      ) : (
        <form onSubmit={handleSubmit} className="panel panel-strong form-grid">
          <div>
            <div className="mono muted" style={{ fontSize: "0.78rem" }}>
              FOR ACTIVE TICKET #{activeRepair.id}
            </div>
            <h2 style={{ fontSize: "1.2rem" }}>{activeRepair.device_name}</h2>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label htmlFor="tp-item">Spare Part</label>
              <select
                id="tp-item"
                className="select"
                value={effectiveItemId}
                onChange={(e) => setItemId(Number(e.target.value))}
              >
                {inventory.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.part_name} ({i.available_quantity} available)
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row-2">
              <div className="field">
                <label htmlFor="tp-qty">Quantity</label>
                <input
                  id="tp-qty"
                  type="number"
                  min={1}
                  max={50}
                  className="input mono"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="tp-action">Action</label>
                <select
                  id="tp-action"
                  className="select"
                  value={action}
                  onChange={(e) => setAction(e.target.value as "REQUEST" | "CONSUME")}
                >
                  <option value="REQUEST">Request Reserve</option>
                  <option value="CONSUME">Record Used</option>
                </select>
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="tp-notes">Reason / Notes</label>
            <input
              id="tp-notes"
              type="text"
              className="input"
              maxLength={400}
              placeholder="e.g. Old capacitor measured 0.4uF instead of 2.5uF"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={busy || !effectiveItemId}>
            <PackagePlus size={16} aria-hidden="true" />
            {busy ? "Submitting..." : action === "REQUEST" ? "Reserve Part" : "Record Part Used"}
          </button>
        </form>
      )}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Part Name</th>
              <th>Description</th>
              <th>Available</th>
              <th>Reserved</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((item) => (
              <tr key={item.id}>
                <td><strong>{item.part_name}</strong></td>
                <td className="muted">{item.description || "—"}</td>
                <td
                  className="mono"
                  style={{
                    fontWeight: 700,
                    color: item.available_quantity <= 2 ? "var(--error)" : "var(--success)",
                  }}
                >
                  {item.available_quantity}
                </td>
                <td className="mono">{item.reserved_quantity}</td>
                <td className="mono">{item.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
