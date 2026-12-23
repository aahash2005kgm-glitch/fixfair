import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";

export function OrganiserLoginPage() {
  const { login, registerOrganiser } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const user =
        mode === "login"
          ? await login(email.trim(), password)
          : await registerOrganiser(name.trim(), email.trim(), password);
      if (user.role === "organiser") {
        navigate("/organiser");
      } else {
        navigate("/technician");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card stack-md">
        <div className="stack-sm">
          <div className="row-wrap" style={{ color: "var(--blue)", gap: 8 }}>
            <ShieldCheck size={22} aria-hidden="true" />
            <span className="mono" style={{ fontWeight: 700, fontSize: "0.8rem", letterSpacing: "0.06em" }}>
              ORGANISER PORTAL
            </span>
          </div>
          <h1 style={{ fontSize: "1.6rem" }}>
            {mode === "login" ? "Sign in as Organiser" : "Create Organiser Account"}
          </h1>
          <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
            Manage repair events, technicians, workstations, inventory, and post-event reports.
          </p>
        </div>

        <div className="row-wrap" style={{ borderBottom: "2px solid var(--border)", paddingBottom: 10 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === "login" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === "register" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-grid">
          {mode === "register" && (
            <div className="field">
              <label htmlFor="org-name">Full Name</label>
              <input
                id="org-name"
                type="text"
                className="input"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ananya Ramanathan"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="org-email">Email Address</label>
            <input
              id="org-email"
              type="email"
              className="input"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="organiser@fixfair.local"
            />
          </div>

          <div className="field">
            <label htmlFor="org-password">Password</label>
            <input
              id="org-password"
              type="password"
              className="input"
              required
              minLength={mode === "register" ? 8 : 1}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
            {submitting
              ? "Please wait..."
              : mode === "login"
              ? "Sign In to Console"
              : "Create Organiser Account"}
          </button>
        </form>

        <div className="alert alert-info" style={{ fontSize: "0.82rem" }}>
          <div>
            <strong>Demo Organiser:</strong> <code>organiser@fixfair.local</code> /{" "}
            <code>FixFairOrg!2026</code> (click <em>LOAD DEMO DATA</em> on the home page first).
          </div>
        </div>

        <div style={{ textAlign: "center", fontSize: "0.86rem" }}>
          Are you a technician? <Link to="/technician/login">Sign in here</Link>
        </div>
      </div>
    </div>
  );
}
