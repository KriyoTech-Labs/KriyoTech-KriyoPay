import { useCallback, useEffect, useState } from "react";
import {
  completeTrip,
  getAssignedTrips,
  getTripDetail,
  logFuel,
  logToll,
  reportIncident,
  startTrip,
  updateStop,
  uploadPOD,
  type DriverTrip,
} from "@/lib/driver/api";
import { useOfflineStatus } from "./useOfflineStatus";

export function useDriverTrips() {
  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { isOnline, lastSync } = useOfflineStatus();

  const refresh = useCallback(async () => {
    try {
      setTrips(await getAssignedTrips());
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load trips.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh, isOnline, lastSync]);
  useEffect(() => {
    const changed = () => {
      setTrips([]);
      void refresh();
    };
    window.addEventListener("kriyopay:branch-change", changed);
    return () => window.removeEventListener("kriyopay:branch-change", changed);
  }, [refresh]);

  return {
    trips,
    activeTrip: trips.find((trip) => trip.status === "IN_PROGRESS") ?? null,
    draftTrips: trips.filter((trip) => trip.status === "DRAFT"),
    completedTrips: trips.filter((trip) =>
      ["COMPLETED", "SUBMITTED", "APPROVED"].includes(trip.status),
    ),
    loading,
    error,
    refresh,
    isOnline,
  };
}

export function useTrip(tripId: string) {
  const [trip, setTrip] = useState<DriverTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { isOnline, lastSync } = useOfflineStatus();
  const refresh = useCallback(async () => {
    try {
      const result = await getTripDetail(tripId);
      setTrip(result);
      setError(result ? "" : "This trip is unavailable on this device.");
    } catch (cause) {
      setTrip(null);
      setError(
        cause instanceof Error ? cause.message : "Could not load the trip.",
      );
    } finally {
      setLoading(false);
    }
  }, [tripId]);
  useEffect(() => {
    void refresh();
  }, [refresh, isOnline, lastSync]);
  return {
    trip,
    loading,
    error,
    refresh,
    isOnline,
    startTrip: (odometer?: number) => startTrip(tripId, odometer),
    endTrip: (odometer?: number) => completeTrip(tripId, odometer),
    completeTrip: () => completeTrip(tripId),
    arriveAtStop: (stopId: string) => updateStop(tripId, stopId, "arrive"),
    departFromStop: (stopId: string) => updateStop(tripId, stopId, "complete"),
    uploadPOD: (stopId: string | null, photos: File[]) =>
      uploadPOD(tripId, stopId, photos),
    logFuel: (
      amount: string,
      litres: string,
      station: string,
      receipt?: File,
      paid?: boolean,
    ) => logFuel(tripId, amount, litres, station, receipt, paid),
    logToll: (amount: string, plaza: string, receipt?: File, paid?: boolean) =>
      logToll(tripId, amount, plaza, receipt, paid),
    reportIncident: (
      type: string,
      severity: string,
      description: string,
      photos: File[],
    ) => reportIncident(tripId, type, severity, description, photos),
  };
}
