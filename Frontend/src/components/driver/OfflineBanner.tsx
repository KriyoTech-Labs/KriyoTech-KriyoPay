/**
 * Offline Banner Component
 * Shows network status and sync progress
 */

"use client";

import {
  useOfflineStatus,
  usePendingActions,
} from "@/hooks/driver/useOfflineStatus";

export function OfflineBanner() {
  const { isOnline, pendingCount, failedCount, isSyncing, triggerSync } =
    useOfflineStatus();
  const { actions, retryAction } = usePendingActions();
  const visible = !isOnline || pendingCount > 0 || failedCount > 0 || isSyncing;

  if (!visible) return null;

  const getStatusText = () => {
    if (!isOnline) return "You are offline. Changes will sync when connected.";
    if (isSyncing) return "Syncing pending changes...";
    if (pendingCount > 0)
      return `${pendingCount} action${pendingCount > 1 ? "s" : ""} pending sync`;
    if (failedCount > 0)
      return `${failedCount} action${failedCount > 1 ? "s" : ""} failed to sync`;
    return "";
  };

  return (
    <div className={`offline-banner ${visible ? "visible" : ""}`}>
      <div className="offline-banner-content">
        {!isOnline && (
          <svg
            className="offline-banner-spinner"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
            <path
              d="M12 2a10 10 0 0 1 10 10"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 12 12"
                to="360 12 12"
                dur="1s"
                repeatCount="indefinite"
              />
            </path>
          </svg>
        )}
        <span role="status">{getStatusText()}</span>
        {pendingCount > 0 && isOnline && (
          <button
            onClick={() => {
              void triggerSync().catch(() => undefined);
            }}
            className="driver-btn driver-btn-ghost"
            style={{ padding: "4px 12px", fontSize: "0.75rem" }}
          >
            Sync Now
          </button>
        )}
      </div>
      {actions
        .filter((action) => action.status === "failed")
        .map((action) => (
          <div className="offline-banner-content" key={action.id}>
            <span>
              {action.kind} · {action.lastError}
            </span>
            <button
              type="button"
              disabled={!isOnline}
              className="driver-btn driver-btn-ghost"
              onClick={() => void retryAction(action.id).catch(() => undefined)}
            >
              Retry
            </button>
          </div>
        ))}
    </div>
  );
}
