import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";

export function InventoryManagePage() {
  const { selectedEvent, inventory, partRequests, refreshAll } = useOrganiserEvent();
  const [partName, setPartName] = useState("");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const item = await api.createInventoryItem({
        event_id: selectedEvent.id,
        part_name: partName.trim(),
        description: description.trim(),
        quantity,
      });
      setPartName("");
      setDescription("");
      setQuantity(5);
      setMessage(`Added "${item.part_name}" (${item.quantity} in stock).`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add inventory item.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStock = async (itemId: number, newQty: number) => {
    if (newQty < 0) return;
    setError("");
    setMessage("");
    try {
      await api.updateInventoryItem(itemId, { quantity: newQty });
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not adjust stock.");
    }
  };

  const handleDecision = async (usageId: number, status: "CONSUMED" | "REJECTED") => {
    setError("");
    setMessage("");
    try {
      await api.decidePartRequest(usageId, status);
      setMessage(
        status === "CONSUMED"
          ? "Part request approved and deducted from stock."
          : "Part request rejected and reserved stock released."
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update part request.");
    }
  };

  const pending = partRequests.filter((p) => p.status === "REQUESTED");
  const closed = selectedEvent?.status === "CLOSED";

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Spare-Parts Inventory</h1>
          <p>Atomic stock tracking prevents negative quantities and double-allocation.</p>
        </div>
        <span className="mono muted" style={{ fontWeight: 700 }}>
          {inventory.length} SKUs · {pending.length} pending requests
        </span>
      </div>

      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {pending.length > 0 && (
        <div className="panel panel-strong stack-sm" style={{ borderColor: "var(--orange)" }}>
          <h2 style={{ fontSize: "1.05rem", color: "var(--warning)" }}>
            Pending Technician Part Requests ({pending.length})
          </h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Part</th>
                  <th>Qty</th>
                  <th>Repair</th>
                  <th>Technician</th>
                  <th>Notes</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.part_name}</strong></td>
                    <td className="mono">{p.quantity}</td>
                    <td className="mono">#{p.repair_id}</td>
                    <td>{p.technician_name || "—"}</td>
                    <td className="muted">{p.notes || "—"}</td>
                    <td>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={closed}
                          onClick={() => void handleDecision(p.id, "CONSUMED")}
                        >
                          <Check size={13} aria-hidden="true" /> Issue
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={closed}
                          onClick={() => void handleDecision(p.id, "REJECTED")}
                        >
                          <X size={13} aria-hidden="true" /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="dashboard-split">
        <div className="table-wrap" style={{ alignSelf: "start" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Part Name</th>
                <th>Stock Health</th>
                <th>Avail / Res / Total</th>
                <th>Quick Restock</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((item) => {
                const total = Math.max(1, item.quantity);
                const availPct = Math.round((item.available_quantity / total) * 100);
                const resPct = Math.round((item.reserved_quantity / total) * 100);
                const low = item.available_quantity <= 2;
                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.part_name}</strong>
                      {item.description && (
                        <div className="muted" style={{ fontSize: "0.78rem" }}>
                          {item.description}
                        </div>
                      )}
                    </td>
                    <td style={{ minWidth: 130 }}>
                      <div className="inventory-bar" aria-label={`${item.available_quantity} available of ${item.quantity}`}>
                        <div
                          className={low ? "inventory-bar-low" : "inventory-bar-avail"}
                          style={{ width: `${availPct}%` }}
                        />
                        <div className="inventory-bar-res" style={{ width: `${resPct}%` }} />
                      </div>
                      {low && (
                        <span style={{ color: "var(--error)", fontSize: "0.72rem", fontWeight: 700 }}>
                          LOW STOCK
                        </span>
                      )}
                    </td>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>
                      <strong>{item.available_quantity}</strong> / {item.reserved_quantity} /{" "}
                      {item.quantity}
                    </td>
                    <td>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={closed || item.quantity <= item.reserved_quantity}
                          aria-label={`Remove 1 ${item.part_name}`}
                          onClick={() => void handleAdjustStock(item.id, item.quantity - 1)}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={closed}
                          aria-label={`Add 1 ${item.part_name}`}
                          onClick={() => void handleAdjustStock(item.id, item.quantity + 1)}
                        >
                          +1
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {inventory.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted" style={{ textAlign: "center", padding: 24 }}>
                    No spare parts added yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAdd} className="panel panel-strong form-grid" style={{ alignSelf: "start" }}>
          <h2 style={{ fontSize: "1.12rem" }}>Add Spare Part</h2>
          <div className="field">
            <label htmlFor="inv-name">Part Name *</label>
            <input
              id="inv-name"
              type="text"
              className="input"
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. 2.5uF Ceiling Fan Capacitor"
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-desc">Description</label>
            <input
              id="inv-desc"
              type="text"
              className="input"
              maxLength={400}
              placeholder="Voltage, specs, compatible models..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-qty">Initial Quantity *</label>
            <input
              id="inv-qty"
              type="number"
              className="input mono"
              min={0}
              max={100000}
              required
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !selectedEvent || closed}
          >
            <Plus size={16} aria-hidden="true" />
            {submitting ? "Adding..." : "Add to Inventory"}
          </button>
        </form>
      </div>
    </div>
  );
}
