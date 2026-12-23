import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Wrench } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";

export function TechnicianLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const user = await login(email.trim(), password);
      if (user.role === "technician") {
        navigate("/technician");
      } else {
        navigate("/organiser");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card stack-md">
        <div className="stack-sm">
          <div className="row-wrap" style={{ color: "var(--orange-dark)", gap: 8 }}>
            <Wrench size={22} aria-hidden="true" />
            <span className="mono" style={{ fontWeight: 700, fontSize: "0.8rem", letterSpacing: "0.06em" }}>
              TECHNICIAN BENCH CONSOLE
            </span>
          </div>
          <h1 style={{ fontSize: "1.6rem" }}>Sign in as Technician</h1>
          <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
            Claim queued devices, reserve a workstation bench, and log repairs live.
          </p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-grid">
          <div className="field">
            <label htmlFor="tech-login-email">Email Address</label>
            <input
              id="tech-login-email"
              type="email"
              className="input"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="technician1@fixfair.local"
            />
          </div>
          <div className="field">
            <label htmlFor="tech-login-password">Password</label>
            <input
              id="tech-login-password"
              type="password"
              className="input"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
            {submitting ? "Signing in..." : "Open Bench Console"}
          </button>
        </form>

        <div className="alert alert-info" style={{ fontSize: "0.82rem" }}>
          <div>
            <strong>Demo Technicians:</strong> <code>technician1@fixfair.local</code> or{" "}
            <code>technician2@fixfair.local</code> / <code>FixFairTech!2026</code>
          </div>
        </div>

        <div style={{ textAlign: "center", fontSize: "0.86rem" }}>
          Event organiser? <Link to="/organiser/login">Sign in here</Link>
        </div>
      </div>
    </div>
  );
}
