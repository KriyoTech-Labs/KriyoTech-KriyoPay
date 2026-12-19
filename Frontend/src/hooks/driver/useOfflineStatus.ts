import { useCallback, useEffect, useState } from "react";
import {
  autoSyncDriverActions,
  getSyncStatus,
  setAutoSync,
  syncPendingActions,
} from "@/lib/driver/background-sync";
import {
  getPendingActions,
  queueEvent,
  removeAction,
  saveAction,
  type DriverAction,
} from "@/lib/driver/offline-storage";

const initialStatus = {
  isOnline: true,
  pendingCount: 0,
  failedCount: 0,
  lastSync: 0,
  isSyncing: false,
  autoSyncEnabled: true,
};

export function useOfflineStatus() {
  const [status, setStatus] = useState(initialStatus);
  const refresh = useCallback(async () => {
    try {
      setStatus(await getSyncStatus());
    } catch {
      setStatus((state) => ({ ...state, isOnline: navigator.onLine }));
    }
  }, []);

  useEffect(() => {
    const events = [
      "online",
      "offline",
      queueEvent,
      "kriyopay:branch-change",
      "storage",
    ];
    function changed() {
      void refresh();
    }
    changed();
    events.forEach((event) => window.addEventListener(event, changed));
    return () =>
      events.forEach((event) => window.removeEventListener(event, changed));
  }, [refresh]);

  return {
    ...status,
    refresh,
    toggleAutoSync: setAutoSync,
    triggerSync: syncPendingActions,
  };
}

export function useDriverAutoSync() {
  useEffect(() => {
    autoSyncDriverActions();
    window.addEventListener("online", autoSyncDriverActions);
    window.addEventListener("focus", autoSyncDriverActions);
    const timer = window.setInterval(autoSyncDriverActions, 15000);
    return () => {
      window.removeEventListener("online", autoSyncDriverActions);
      window.removeEventListener("focus", autoSyncDriverActions);
      window.clearInterval(timer);
    };
  }, []);
}

export function usePendingActions() {
  const [actions, setActions] = useState<DriverAction[]>([]);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setActions(await getPendingActions());
    } catch {
      setActions([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    function changed() {
      void refresh();
    }
    changed();
    const events = [queueEvent, "kriyopay:branch-change", "storage"];
    events.forEach((event) => window.addEventListener(event, changed));
    return () =>
      events.forEach((event) => window.removeEventListener(event, changed));
  }, [refresh]);

  async function retryAction(id: string) {
    const action = (await getPendingActions()).find((row) => row.id === id);
    if (action) {
      await saveAction({ ...action, status: "pending", lastError: undefined });
      await syncPendingActions();
    }
  }

  return {
    actions,
    loading,
    refresh,
    retryAction,
    removeAction,
    pendingCount: actions.filter((action) => action.status === "pending")
      .length,
    failedCount: actions.filter((action) => action.status === "failed").length,
    syncingCount: 0,
  };
}
