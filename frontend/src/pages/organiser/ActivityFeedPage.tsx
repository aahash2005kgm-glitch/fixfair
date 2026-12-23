import { CheckCheck } from "lucide-react";
import { api } from "../../services/api";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { ConnectionPill } from "../../components/ConnectionBanner";
import { formatDateTime } from "../../components/StatusBadge";

export function ActivityFeedPage() {
  const { activityFeed, notifications, connectionState, refreshAll } = useOrganiserEvent();

  const handleMarkAllRead = async () => {
    await api.markAllNotificationsRead();
    await refreshAll();
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Live Activity Feed</h1>
          <p>Real-time WebSocket event stream and persistent notifications.</p>
        </div>
        <div className="row-wrap">
          <ConnectionPill state={connectionState} />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleMarkAllRead()}
          >
            <CheckCheck size={15} aria-hidden="true" /> Mark All Read
          </button>
        </div>
      </div>

      <div className="dashboard-split">
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>Live WebSocket Stream</h2>
            <span className="mono muted" style={{ fontSize: "0.78rem" }}>
              {activityFeed.length} events this session
            </span>
          </div>
          {activityFeed.length === 0 ? (
            <p className="muted">
              Connected and waiting for live updates (new device submissions, claims, status
              changes, bench releases, and part requests).
            </p>
          ) : (
            <ul className="activity-list">
              {activityFeed.map((a) => (
                <li key={a.id} className="activity-item">
                  <span className="activity-time">{formatDateTime(a.timestamp)}</span>
                  <div>
                    <span className="badge badge-queued" style={{ marginRight: 8 }}>
                      {a.type}
                    </span>
                    <span>{a.summary}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Saved Notifications</h2>
            <span className="mono muted" style={{ fontSize: "0.78rem" }}>
              {notifications.filter((n) => !n.is_read).length} unread
            </span>
          </div>
          <ul className="activity-list">
            {notifications.map((n) => (
              <li
                key={n.id}
                className="activity-item"
                style={{
                  background: n.is_read ? "transparent" : "var(--blue-tint)",
                  padding: "10px 8px",
                }}
              >
                <span className="activity-time">{formatDateTime(n.created_at)}</span>
                <span>{n.message}</span>
              </li>
            ))}
            {notifications.length === 0 && (
              <li className="muted">No notifications recorded yet.</li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
