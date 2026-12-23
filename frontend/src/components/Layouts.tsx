import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Boxes,
  CalendarDays,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorCheck,
  PackagePlus,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useOrganiserEvent } from "../hooks/useOrganiserEvent";
import { ConnectionBanner, ConnectionPill } from "./ConnectionBanner";
import { EventStatusBadge } from "./StatusBadge";

export function BrandLogo({ orange = false }: { orange?: boolean }) {
  return (
    <Link to="/" className="brand-mark">
      <span className={`brand-square ${orange ? "brand-square-orange" : ""}`}>
        <Wrench size={18} strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span>FIXFAIR</span>
    </Link>
  );
}

export function PublicLayout() {
  return (
    <div className="public-shell">
      <header className="public-header">
        <div className="public-header-inner">
          <BrandLogo />
          <nav className="public-nav" aria-label="Main navigation">
            <Link to="/register" className="btn btn-ghost btn-sm">
              Register Device
            </Link>
            <Link to="/track" className="btn btn-ghost btn-sm">
              Track Repair
            </Link>
            <Link to="/technician/login" className="btn btn-secondary btn-sm">
              Technician
            </Link>
            <Link to="/organiser/login" className="btn btn-primary btn-sm">
              Organiser
            </Link>
          </nav>
        </div>
      </header>
      <main className="public-main">
        <Outlet />
      </main>
      <footer className="public-footer">
        <div className="public-footer-inner">
          <span>FIXFAIR — Community Repair Event Coordination Platform (Local Deployment)</span>
          <span>Zero external APIs · Real-time WebSocket updates · Built for repair cafés</span>
        </div>
      </footer>
    </div>
  );
}

export function OrganiserLayout() {
  const { user, logout } = useAuth();
  const {
    events,
    selectedEvent,
    selectedEventId,
    setSelectedEventId,
    connectionState,
    refreshAll,
    notifications,
  } = useOrganiserEvent();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleLogout = async () => {
    await logout();
    navigate("/organiser/login");
  };

  const navItems = [
    { to: "/organiser", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/organiser/events", label: "Events", icon: CalendarDays },
    { to: "/organiser/repairs", label: "Repairs", icon: ClipboardList },
    { to: "/organiser/technicians", label: "Technicians", icon: Users },
    { to: "/organiser/workstations", label: "Workstations", icon: MonitorCheck },
    { to: "/organiser/inventory", label: "Spare Parts", icon: Boxes },
    { to: "/organiser/activity", label: `Activity${unreadCount ? ` (${unreadCount})` : ""}`, icon: Activity },
    { to: "/organiser/analytics", label: "Analytics", icon: BarChart3 },
    { to: "/organiser/reports", label: "Reports & CSV", icon: FileText },
  ];

  return (
    <div className="org-shell">
      <aside className={`org-sidebar ${sidebarOpen ? "open" : ""}`} aria-label="Organiser navigation">
        <div className="org-sidebar-brand">
          <BrandLogo orange />
          <button
            type="button"
            className="btn btn-ghost btn-sm mobile-menu-btn"
            style={{ color: "#fff" }}
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="org-event-picker">
          <label htmlFor="org-active-event">Active Event</label>
          <select
            id="org-active-event"
            value={selectedEventId ?? ""}
            onChange={(e) => setSelectedEventId(e.target.value ? Number(e.target.value) : null)}
          >
            {events.length === 0 && <option value="">No events yet</option>}
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.event_code} · {ev.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="org-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `org-nav-link ${isActive ? "active" : ""}`}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="org-sidebar-footer stack-sm">
          <div>
            <div style={{ fontWeight: 600, color: "#fff" }}>{user?.name}</div>
            <div style={{ color: "#94a3b8", fontSize: "0.78rem" }}>{user?.email}</div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-block"
            onClick={handleLogout}
          >
            <LogOut size={15} aria-hidden="true" /> Sign Out
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          aria-hidden="true"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 40 }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="org-main-col">
        <header className="org-topbar">
          <div className="org-topbar-left">
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={18} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1rem" }}>
                {selectedEvent ? selectedEvent.name : "Organiser Console"}
              </div>
              {selectedEvent && (
                <div className="row-wrap" style={{ fontSize: "0.78rem", color: "var(--muted)", gap: 8 }}>
                  <span className="mono">CODE: {selectedEvent.event_code}</span>
                  <EventStatusBadge status={selectedEvent.status} />
                </div>
              )}
            </div>
          </div>
          <div className="org-topbar-right">
            <ConnectionPill state={selectedEvent ? connectionState : "offline"} />
            <Link to="/" className="btn btn-ghost btn-sm">
              Public View
            </Link>
          </div>
        </header>

        {selectedEvent && (
          <ConnectionBanner state={connectionState} onRetry={() => void refreshAll()} />
        )}

        <main className="org-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function TechnicianLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/technician/login");
  };

  const tabs = [
    { to: "/technician", label: "Console", icon: Wrench, end: true },
    { to: "/technician/available", label: "Available Queue", icon: ClipboardList },
    { to: "/technician/my-repairs", label: "My Repairs", icon: MonitorCheck },
    { to: "/technician/parts", label: "Spare Parts", icon: PackagePlus },
    { to: "/technician/history", label: "History", icon: History },
  ];

  return (
    <div className="tech-shell">
      <header className="tech-header">
        <div className="tech-header-inner">
          <BrandLogo orange />
          <div className="row-wrap" style={{ gap: 10 }}>
            <span style={{ fontSize: "0.86rem", fontWeight: 600 }}>{user?.name}</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: "#fff", color: "var(--text)", borderColor: "var(--text)" }}
              onClick={handleLogout}
            >
              <LogOut size={14} aria-hidden="true" /> Sign Out
            </button>
          </div>
        </div>
      </header>
      <nav className="tech-subnav" aria-label="Technician navigation">
        <div className="tech-subnav-inner">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) => `tech-tab ${isActive ? "active" : ""}`}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
      <main className="tech-main">
        <Outlet />
      </main>
    </div>
  );
}

export function RequireRole({
  role,
  children,
}: {
  role: "organiser" | "technician";
  children: React.ReactElement;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="container" style={{ padding: "60px 20px" }}>
        <p style={{ textAlign: "center", color: "var(--muted)" }}>Verifying session...</p>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-card stack-md" style={{ textAlign: "center" }}>
          <h2>Sign In Required</h2>
          <p className="muted">
            Please sign in with a {role} account to access this workspace.
          </p>
          <Link to={`/${role}/login`} className="btn btn-primary btn-block">
            Go to {role === "organiser" ? "Organiser" : "Technician"} Sign In
          </Link>
        </div>
      </div>
    );
  }
  if (user.role !== role) {
    return (
      <div className="auth-page">
        <div className="auth-card stack-md" style={{ textAlign: "center" }}>
          <h2>Unauthorized Role</h2>
          <p className="muted">
            You are signed in as <strong>{user.role}</strong>. This area requires a{" "}
            <strong>{role}</strong> account.
          </p>
          <Link
            to={user.role === "organiser" ? "/organiser" : "/technician"}
            className="btn btn-primary btn-block"
          >
            Go to My Workspace
          </Link>
        </div>
      </div>
    );
  }
  return children;
}
