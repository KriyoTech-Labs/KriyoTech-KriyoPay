import { apiFetch } from "@/lib/api";
import { submitDriverAction } from "./background-sync";
import { cacheTrips, driverScope, getCachedTrips } from "./offline-storage";

export interface DriverTripStop {
  id: string;
  sequence: number;
  kind: "PICKUP" | "DELIVERY";
  address: string;
  orderNumber: string;
  status: "PLANNED" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED";
  podRequired: boolean;
  podUploaded: boolean;
}
export interface DriverExpense {
  id: string;
  category: string;
  amount: string;
  quantity_litres: string | null;
  description: string;
  payee: string;
  receipt_name: string | null;
  incurred_at: string | null;
  status: string;
}
export interface DriverTrip {
  id: string;
  tripNumber: string;
  status: string;
  origin: string;
  destination: string;
  customerReference: string;
  orderNumber?: string;
  vehicle: { id: string; registrationNumber: string };
  driver: { id: string; name: string };
  startsAt?: string;
  endsAt?: string;
  startOdometer?: number;
  endOdometer?: number;
  stops: DriverTripStop[];
  expenses: DriverExpense[];
  deliveryProofName?: string;
}

interface ApiTrip {
  id: string;
  trip_number: string;
  status: string;
  origin: string;
  destination: string;
  customer_reference: string;
  transport_order?: { order_number: string };
  vehicle: { id: string; registration_number: string };
  driver: DriverTrip["driver"];
  starts_at: string | null;
  ends_at: string | null;
  odometer_start: string | null;
  odometer_end: string | null;
  stops: {
    id: string;
    sequence: number;
    kind: DriverTripStop["kind"];
    address: string;
    order_number: string;
    status: DriverTripStop["status"];
    pod_uploaded?: boolean;
  }[];
  expense_lines: DriverExpense[];
  delivery_proof_name: string | null;
}

function mapTrip(row: ApiTrip): DriverTrip {
  return {
    id: row.id,
    tripNumber: row.trip_number,
    status: row.status,
    origin: row.origin,
    destination: row.destination,
    customerReference: row.customer_reference,
    orderNumber: row.transport_order?.order_number,
    vehicle: {
      id: row.vehicle.id,
      registrationNumber: row.vehicle.registration_number,
    },
    driver: row.driver,
    startsAt: row.starts_at ?? undefined,
    endsAt: row.ends_at ?? undefined,
    startOdometer:
      row.odometer_start == null ? undefined : Number(row.odometer_start),
    endOdometer:
      row.odometer_end == null ? undefined : Number(row.odometer_end),
    stops: row.stops.map((stop) => ({
      ...stop,
      orderNumber: stop.order_number,
      podRequired: stop.kind === "DELIVERY",
      podUploaded: Boolean(stop.pod_uploaded),
    })),
    expenses: row.expense_lines,
    deliveryProofName: row.delivery_proof_name ?? undefined,
  };
}

export async function getAssignedTrips(): Promise<DriverTrip[]> {
  const scope = driverScope();
  if (!scope) throw new Error("Sign in to your driver workspace.");
  const readCached = () => getCachedTrips(scope);
  if (!navigator.onLine) return readCached();
  let response;
  try {
    response = await apiFetch("/fleet/my-trips", { cache: "no-store" });
  } catch {
    return readCached();
  }
  if (!response.ok) throw new Error("Could not load your assigned trips.");
  const trips = ((await response.json()) as ApiTrip[]).map(mapTrip);
  if (driverScope() !== scope) return [];
  await cacheTrips(scope, trips).catch(() => undefined);
  return trips;
}

export async function getTripDetail(
  tripId: string,
): Promise<DriverTrip | null> {
  const scope = driverScope();
  if (!scope) throw new Error("Sign in to your driver workspace.");
  const readCached = async () =>
    (await getCachedTrips(scope)).find((trip) => trip.id === tripId) ?? null;
  if (!navigator.onLine) return readCached();
  let response;
  try {
    response = await apiFetch("/fleet/trips/" + tripId, { cache: "no-store" });
  } catch {
    return readCached();
  }
  if (!response.ok) throw new Error("Could not load this assigned trip.");
  const trip = mapTrip(await response.json());
  if (driverScope() !== scope) return null;
  try {
    const trips = await getCachedTrips(scope);
    await cacheTrips(scope, [
      trip,
      ...trips.filter((row) => row.id !== trip.id),
    ]);
  } catch {
    // The trip remains usable online if local storage is disabled.
  }
  return trip;
}

export function startTrip(tripId: string, odometer?: number) {
  return submitDriverAction(
    tripId,
    "START",
    odometer == null ? {} : { odometer_start: String(odometer) },
  );
}
export function completeTrip(tripId: string, odometer?: number) {
  return submitDriverAction(
    tripId,
    "COMPLETE",
    odometer == null ? {} : { odometer_end: String(odometer) },
  );
}
export function logFuel(
  tripId: string,
  amount: string,
  litres: string,
  place: string,
  receipt?: File,
  paidByDriver = false,
) {
  return submitDriverAction(
    tripId,
    "FUEL",
    { amount, litres, place, paid_by_driver: String(paidByDriver) },
    receipt ? [receipt] : [],
  );
}
export function logToll(
  tripId: string,
  amount: string,
  place: string,
  receipt?: File,
  paidByDriver = false,
) {
  return submitDriverAction(
    tripId,
    "TOLL",
    { amount, place, paid_by_driver: String(paidByDriver) },
    receipt ? [receipt] : [],
  );
}
export function uploadPOD(
  tripId: string,
  stopId: string | null,
  files: File[],
) {
  return submitDriverAction(
    tripId,
    "POD",
    stopId ? { stop_id: stopId } : {},
    files,
  );
}
export function reportIncident(
  tripId: string,
  type: string,
  severity: string,
  description: string,
  files: File[],
) {
  return submitDriverAction(
    tripId,
    "INCIDENT",
    { incident_type: type, severity, description },
    files,
  );
}

export async function updateStop(
  tripId: string,
  stopId: string,
  action: "arrive" | "complete",
) {
  if (!navigator.onLine)
    throw new Error(
      "Reconnect to update the stop. You can still save receipts and photos.",
    );
  const response = await apiFetch(
    `/fleet/trips/${tripId}/stops/${stopId}/${action}`,
    { method: "POST", body: "{}" },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(
      data?.error || data?.detail || "Could not update the stop.",
    );
  }
}
