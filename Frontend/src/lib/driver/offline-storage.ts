import { openDB, type DBSchema } from "idb";
import { accessToken, activeBranchId, workspaceKey } from "@/lib/api";
import type { DriverTrip } from "./api";

export type DriverActionKind =
  "FUEL" | "TOLL" | "POD" | "INCIDENT" | "START" | "COMPLETE";
export type DriverAction = {
  id: string;
  scope: string;
  tripId: string;
  kind: DriverActionKind;
  timestamp: number;
  fields: Record<string, string>;
  files: File[];
  status: "pending" | "failed";
  lastError?: string;
};
type ScopeCache = { id: string; trips: DriverTrip[]; savedAt: number };
type SyncMetadata = { key: string; lastSync: number };

interface DriverDB extends DBSchema {
  pendingActions: {
    key: string;
    value: DriverAction;
    indexes: { "by-timestamp": number; "by-type": string };
  };
  tripCache: {
    key: string;
    value: ScopeCache;
    indexes: { "by-driver": string };
  };
  syncMetadata: { key: string; value: SyncMetadata };
}

let database: ReturnType<typeof openDB<DriverDB>> | null = null;
export const queueEvent = "collectflow:driver-queue";
const cacheLifetime = 7 * 24 * 60 * 60 * 1000;

function db() {
  database ??= openDB<DriverDB>("kriyo-driver-offline", 1, {
    upgrade(connection) {
      const actions = connection.createObjectStore("pendingActions", {
        keyPath: "id",
      });
      actions.createIndex("by-timestamp", "timestamp");
      actions.createIndex("by-type", "kind");
      const trips = connection.createObjectStore("tripCache", {
        keyPath: "id",
      });
      trips.createIndex("by-driver", "id");
      connection.createObjectStore("syncMetadata", { keyPath: "key" });
    },
  });
  return database;
}

export function driverScope(): string | null {
  try {
    const segment = accessToken()
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const identity: unknown = JSON.parse(atob(segment)).user_id;
    return typeof identity === "string" && identity
      ? JSON.stringify([workspaceKey(), activeBranchId(), identity])
      : null;
  } catch {
    return null;
  }
}

export function notifyQueueChanged() {
  window.dispatchEvent(new Event(queueEvent));
}

export async function getPendingActions(
  scope = driverScope(),
): Promise<DriverAction[]> {
  if (!scope) return [];
  const actions = await (
    await db()
  ).getAllFromIndex("pendingActions", "by-timestamp");
  return actions.filter((action) => action.scope === scope);
}

export async function saveAction(action: DriverAction) {
  await (await db()).put("pendingActions", action);
  notifyQueueChanged();
}

export async function removeAction(id: string) {
  await (await db()).delete("pendingActions", id);
  notifyQueueChanged();
}

export async function cacheTrips(scope: string, trips: DriverTrip[]) {
  await (
    await db()
  ).put("tripCache", { id: scope, trips, savedAt: Date.now() });
}

export async function getCachedTrips(scope: string): Promise<DriverTrip[]> {
  const record = await (await db()).get("tripCache", scope);
  return record && Date.now() - record.savedAt < cacheLifetime
    ? record.trips
    : [];
}

export async function getLastSync(scope: string) {
  return (await (await db()).get("syncMetadata", scope))?.lastSync ?? 0;
}

export async function recordSuccessfulSync(scope: string) {
  await (await db()).put("syncMetadata", { key: scope, lastSync: Date.now() });
}
