import { Radio, WifiOff, RefreshCw } from "lucide-react";
import type { ConnectionState } from "../hooks/useWebSocket";

export function ConnectionPill({ state }: { state: ConnectionState }) {
  const label =
    state === "connected"
      ? "Live"
      : state === "reconnecting"
      ? "Reconnecting"
      : state === "connecting"
      ? "Connecting"
      : "Offline";

  return (
    <span className={`conn-pill conn-${state}`} role="status" aria-live="polite">
      {state === "connected" && <Radio size={12} aria-hidden="true" />}
      {(state === "connecting" || state === "reconnecting") && (
        <RefreshCw size={12} aria-hidden="true" />
      )}
      {state === "offline" && <WifiOff size={12} aria-hidden="true" />}
      {label}
    </span>
  );
}

export function ConnectionBanner({
  state,
  onRetry,
}: {
  state: ConnectionState;
  onRetry?: () => void;
}) {
  if (state === "connected" || state === "connecting") return null;
  return (
    <div
      className={`conn-banner no-print ${state === "offline" ? "offline" : ""}`}
      role="alert"
    >
      <span>
        {state === "offline"
          ? "Live updates are offline. Check your connection — data will sync automatically when reconnected."
          : "Connection lost. Reconnecting to live event stream with automatic backoff..."}
      </span>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>
          Refresh now
        </button>
      )}
    </div>
  );
}
