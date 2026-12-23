import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Database,
  RefreshCcw,
  Search,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { api } from "../../services/api";
import type { DemoLoadResponse, DemoStatus } from "../../types";

export function LandingPage() {
  const navigate = useNavigate();
  const [eventCode, setEventCode] = useState("");
  const [trackCode, setTrackCode] = useState("");
  const [demoStatus, setDemoStatus] = useState<DemoStatus | null>(null);
  const [demoResult, setDemoResult] = useState<DemoLoadResponse | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirm, setResetConfirm] = useState("");

  const fetchDemoStatus = async () => {
    try {
      const status = await api.demoStatus();
      setDemoStatus(status);
    } catch {
      // backend may be starting
    }
  };

  useEffect(() => {
    void fetchDemoStatus();
  }, []);

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    setDemoError("");
    try {
      const res = await api.loadDemo();
      setDemoResult(res);
      await fetchDemoStatus();
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to load demo data.");
    } finally {
      setDemoLoading(false);
    }
  };

  const handleResetDemo = async () => {
    setDemoLoading(true);
    setDemoError("");
    try {
      await api.resetDemo(resetConfirm);
      setDemoResult(null);
      setShowResetModal(false);
      setResetConfirm("");
      await fetchDemoStatus();
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to reset demo data.");
    } finally {
      setDemoLoading(false);
    }
  };

  const handleEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = eventCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/events/${encodeURIComponent(cleaned)}/submit`);
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = trackCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/track/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div>
      <section className="hero-section">
        <div className="hero-grid">
          <div>
            <div className="hero-kicker">
              <Wrench size={14} aria-hidden="true" />
              Community Repair Operations
            </div>
            <h1 className="hero-title">
              Coordinate live repair events with zero bench conflicts.
            </h1>
            <p className="hero-lead">
              FIXFAIR connects visitors, volunteer technicians, and organisers during
              physical repair cafés — with atomic repair claiming, live workstation
              allocation, accurate spare-parts inventory, and instant tracking without
              visitor accounts.
            </p>
            <div className="hero-actions">
              <Link to="/register" className="btn btn-primary btn-lg">
                Register a Broken Device <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/track" className="btn btn-secondary btn-lg">
                <Search size={18} aria-hidden="true" /> Track My Repair
              </Link>
              {demoStatus?.enabled && (
                <button
                  type="button"
                  className="btn btn-accent btn-lg"
                  onClick={handleLoadDemo}
                  disabled={demoLoading}
                >
                  <Database size={18} aria-hidden="true" />
                  {demoLoading
                    ? "Loading Demo..."
                    : demoStatus.loaded
                    ? "View Demo Details"
                    : "LOAD DEMO DATA"}
                </button>
              )}
            </div>

            {demoError && (
              <div className="alert alert-error" style={{ marginTop: 18 }}>
                {demoError}
              </div>
            )}

            {(demoResult || demoStatus?.loaded) && (
              <div className="panel panel-strong stack-sm" style={{ marginTop: 22 }}>
                <div className="row-between">
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <CheckCircle2 size={18} color="#15803d" aria-hidden="true" />
                    <strong style={{ fontFamily: "var(--font-display)" }}>
                      Demo Event Ready: Coimbatore Community Repair Day
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowResetModal(true)}
                  >
                    <RefreshCcw size={13} aria-hidden="true" /> Reset Demo
                  </button>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                    gap: 10,
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ background: "var(--surface)", padding: 10, borderRadius: 4 }}>
                    <div className="muted">Event Code (Visitor)</div>
                    <strong className="mono">{demoStatus?.event_code || "CBE-2026"}</strong>
                    <div>
                      <Link to={`/events/${demoStatus?.event_code || "CBE-2026"}/submit`}>
                        Submit device →
                      </Link>
                    </div>
                  </div>
                  <div style={{ background: "var(--surface)", padding: 10, borderRadius: 4 }}>
                    <div className="muted">Sample Tracking Code</div>
                    <strong className="mono">
                      {demoStatus?.sample_tracking_code || demoResult?.sample_tracking_code}
                    </strong>
                    <div>
                      <Link
                        to={`/track/${
                          demoStatus?.sample_tracking_code || demoResult?.sample_tracking_code
                        }`}
                      >
                        Track Table Fan →
                      </Link>
                    </div>
                  </div>
                  <div style={{ background: "var(--surface)", padding: 10, borderRadius: 4 }}>
                    <div className="muted">Organiser Login</div>
                    <strong style={{ fontSize: "0.8rem" }}>organiser@fixfair.local</strong>
                    <div className="mono muted">
                      {demoResult?.credentials.organiser.password || "FixFairOrg!2026"}
                    </div>
                  </div>
                  <div style={{ background: "var(--surface)", padding: 10, borderRadius: 4 }}>
                    <div className="muted">Technician Login (1–5)</div>
                    <strong style={{ fontSize: "0.8rem" }}>technician1@fixfair.local</strong>
                    <div className="mono muted">
                      {demoResult?.credentials.technicians[0]?.password || "FixFairTech!2026"}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <aside className="hero-dispatch-panel" aria-label="Quick event access">
            <div className="stack-md">
              <div className="dispatch-code-box">
                <div style={{ fontSize: "0.72rem", letterSpacing: "0.08em", color: "#94a3b8" }}>
                  VISITOR QUICK ENTRY
                </div>
                <div style={{ fontSize: "1.15rem", marginTop: 4 }}>
                  Join an active repair event
                </div>
              </div>

              <form onSubmit={handleEventSubmit} className="stack-sm">
                <label htmlFor="quick-event-code" style={{ fontWeight: 600, fontSize: "0.86rem" }}>
                  Event Code
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    id="quick-event-code"
                    type="text"
                    className="input mono"
                    placeholder="e.g. CBE-2026"
                    value={eventCode}
                    onChange={(e) => setEventCode(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary">
                    Enter
                  </button>
                </div>
              </form>

              <form onSubmit={handleTrackSubmit} className="stack-sm">
                <label htmlFor="quick-track-code" style={{ fontWeight: 600, fontSize: "0.86rem" }}>
                  Private Tracking Code
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    id="quick-track-code"
                    type="text"
                    className="input mono"
                    placeholder="FX-XXXX-XXXX-XXXX"
                    value={trackCode}
                    onChange={(e) => setTrackCode(e.target.value)}
                  />
                  <button type="submit" className="btn btn-secondary">
                    Track
                  </button>
                </div>
              </form>
            </div>

            <div style={{ borderTop: "2px solid var(--text)", paddingTop: 14 }}>
              <div className="dispatch-row">
                <span>Duplicate claims</span>
                <strong style={{ color: "var(--success)" }}>Prevented (HTTP 409)</strong>
              </div>
              <div className="dispatch-row">
                <span>Workstation conflicts</span>
                <strong style={{ color: "var(--success)" }}>DB Unique Index</strong>
              </div>
              <div className="dispatch-row">
                <span>Negative inventory</span>
                <strong style={{ color: "var(--success)" }}>Atomic Check</strong>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section className="role-band" aria-label="Platform roles">
        <div className="role-column">
          <div className="stack-sm">
            <ClipboardList size={28} color="#2457d6" aria-hidden="true" />
            <h2>For Visitors</h2>
            <p className="muted" style={{ margin: 0 }}>
              No account needed. Enter the hall event code, log your electric fan, mixer,
              lamp, phone, or laptop with an optional photo, and track live status with a
              private tracking token.
            </p>
          </div>
          <Link to="/register" className="btn btn-secondary">
            Register a Device <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>

        <div className="role-column accent-blue">
          <div className="stack-sm">
            <Wrench size={28} color="#2457d6" aria-hidden="true" />
            <h2>For Technicians</h2>
            <p className="muted" style={{ margin: 0 }}>
              Mobile-ready bench console. Claim available repairs, reserve an open
              workstation atomically, inspect devices, log spare parts, and complete or
              release tickets safely.
            </p>
          </div>
          <Link to="/technician/login" className="btn btn-primary">
            Technician Sign In <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>

        <div className="role-column accent-surface">
          <div className="stack-sm">
            <Users size={28} color="#20252b" aria-hidden="true" />
            <h2>For Organisers</h2>
            <p className="muted" style={{ margin: 0 }}>
              Manage events, technicians, benches, and spare-parts stock. Monitor live
              repairs over WebSockets, approve part requests, inspect analytics charts, and
              export CSV reports.
            </p>
          </div>
          <div className="row-wrap">
            <Link to="/organiser/login" className="btn btn-secondary">
              Organiser Console <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: 48 }}>
        <div
          className="panel panel-strong"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 20,
            background: "var(--surface-soft)",
          }}
        >
          <div className="stack-sm">
            <ShieldCheck size={22} color="#15803d" aria-hidden="true" />
            <h3>Security First</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Argon2id password hashing, HTTP-only server-side sessions, CSRF validation,
              rate limiting, hashed tracking tokens, and strict RBAC.
            </p>
          </div>
          <div className="stack-sm">
            <Wrench size={22} color="#2457d6" aria-hidden="true" />
            <h3>Built for Concurrency</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Conditional SQL updates and partial unique indexes guarantee zero double
              claims, zero double-booked benches, and zero oversold spare parts.
            </p>
          </div>
          <div className="stack-sm">
            <CheckCircle2 size={22} color="#c2410c" aria-hidden="true" />
            <h3>Complete Audit Trail</h3>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              Every status transition is validated against the repair workflow and stored
              in repair history for transparent visitor timelines and CSV reports.
            </p>
          </div>
        </div>
      </section>

      {showResetModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="modal-card stack-md">
            <h2 id="reset-title">Reset Demo Data?</h2>
            <p className="muted" style={{ margin: 0 }}>
              This deletes only the demo event (<strong>Coimbatore Community Repair Day</strong>)
              and demo accounts. Real events created by you will not be touched.
            </p>
            <div className="field">
              <label htmlFor="reset-confirm-input">
                Type <code>RESET DEMO</code> to confirm
              </label>
              <input
                id="reset-confirm-input"
                type="text"
                className="input mono"
                value={resetConfirm}
                onChange={(e) => setResetConfirm(e.target.value)}
                placeholder="RESET DEMO"
              />
            </div>
            <div className="row-wrap" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowResetModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={resetConfirm.trim().toUpperCase() !== "RESET DEMO" || demoLoading}
                onClick={handleResetDemo}
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
