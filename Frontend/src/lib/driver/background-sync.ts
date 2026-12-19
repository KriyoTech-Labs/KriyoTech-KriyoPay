import { apiFetch } from "@/lib/api";
import {
  driverScope,
  getLastSync,
  getPendingActions,
  notifyQueueChanged,
  recordSuccessfulSync,
  removeAction,
  saveAction,
  type DriverAction,
  type DriverActionKind,
} from "./offline-storage";

class DriverRequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

let autoSyncEnabled = true;
let syncRun: Promise<void> | null = null;
const immediateActions = new Set<string>();

async function sendAction(action: DriverAction) {
  if (driverScope() !== action.scope)
    throw new DriverRequestError(
      "Switch back to the original driver workspace to sync this item.",
      true,
    );
  const path = "/fleet/trips/" + action.tripId;
  const lifecycle = action.kind === "START" || action.kind === "COMPLETE";
  let body: string | FormData;
  if (lifecycle) {
    body = JSON.stringify(action.fields);
  } else {
    const fields = new FormData();
    fields.set("kind", action.kind);
    fields.set("event_id", action.id);
    fields.set("captured_at", new Date(action.timestamp).toISOString());
    Object.entries(action.fields).forEach(([name, value]) =>
      fields.set(name, value),
    );
    action.files.forEach((file) => fields.append("files", file, file.name));
    body = fields;
  }
  const response = await apiFetch(
    path + (lifecycle ? "/" + action.kind.toLowerCase() : "/driver-captures"),
    { method: "POST", body },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const field =
      result &&
      Object.values(result).find(
        (value) => Array.isArray(value) && typeof value[0] === "string",
      );
    const message =
      result?.error ||
      result?.detail ||
      (Array.isArray(field) && field[0]) ||
      `ERP returned HTTP ${response.status}.`;
    throw new DriverRequestError(
      message,
      [401, 408, 429].includes(response.status) || response.status >= 500,
    );
  }
  return result;
}

export async function submitDriverAction(
  tripId: string,
  kind: DriverActionKind,
  fields: Record<string, string>,
  files: File[] = [],
) {
  const scope = driverScope();
  if (!scope)
    throw new Error(
      "Sign in to your driver workspace before recording this item.",
    );
  const action: DriverAction = {
    id: crypto.randomUUID(),
    scope,
    tripId,
    kind,
    fields,
    files,
    timestamp: Date.now(),
    status: "pending",
  };
  immediateActions.add(action.id);
  try {
    await saveAction(action);
    if (
      !navigator.onLine ||
      syncRun ||
      (await getPendingActions(scope)).some(
        (row) =>
          row.id !== action.id &&
          row.tripId === tripId &&
          row.status === "pending",
      )
    ) {
      return { queued: true as const };
    }
    let result;
    try {
      result = await sendAction(action);
    } catch (error) {
      if (error instanceof DriverRequestError && !error.retryable) {
        await removeAction(action.id);
        throw error;
      }
      return { queued: true as const };
    }
    await removeAction(action.id);
    return { queued: false as const, result };
  } finally {
    immediateActions.delete(action.id);
  }
}

export function syncPendingActions(): Promise<void> {
  if (syncRun) return syncRun;
  const scope = driverScope();
  if (!scope || !navigator.onLine) return Promise.resolve();
  syncRun = (async () => {
    let synced = false;
    for (const action of await getPendingActions(scope)) {
      if (driverScope() !== scope || !navigator.onLine) break;
      if (action.status === "failed" || immediateActions.has(action.id))
        continue;
      try {
        await sendAction(action);
      } catch (error) {
        if (!(error instanceof DriverRequestError) || error.retryable) break;
        await saveAction({
          ...action,
          status: "failed",
          lastError: error.message,
        });
        continue;
      }
      await removeAction(action.id);
      synced = true;
    }
    if (synced) await recordSuccessfulSync(scope);
  })().finally(() => {
    syncRun = null;
    notifyQueueChanged();
  });
  notifyQueueChanged();
  return syncRun;
}

export async function getSyncStatus() {
  const scope = driverScope();
  const actions = await getPendingActions(scope);
  return {
    isOnline: navigator.onLine,
    pendingCount: actions.filter((action) => action.status === "pending")
      .length,
    failedCount: actions.filter((action) => action.status === "failed").length,
    lastSync: scope ? await getLastSync(scope) : 0,
    isSyncing: Boolean(syncRun),
    autoSyncEnabled,
  };
}

export function setAutoSync(enabled: boolean) {
  autoSyncEnabled = enabled;
  if (enabled) void syncPendingActions().catch(() => undefined);
  notifyQueueChanged();
}

export function autoSyncDriverActions() {
  if (autoSyncEnabled) void syncPendingActions().catch(() => undefined);
}
