import { AlertCircle, Inbox, Loader2, ShieldAlert } from "lucide-react";

export function LoadingState({ message = "Loading workspace data..." }: { message?: string }) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <Loader2 size={26} color="#2457d6" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="state-box">
      <Inbox size={28} color="#525d6b" aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="state-box" role="alert">
      <AlertCircle size={28} color="#dc2626" aria-hidden="true" />
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function UnauthorizedState({ message }: { message?: string }) {
  return (
    <div className="state-box" role="alert">
      <ShieldAlert size={28} color="#dc2626" aria-hidden="true" />
      <h3>Access Restricted</h3>
      <p>{message || "You do not have permission to view this page with your current account."}</p>
    </div>
  );
}
