import type { DriverTrip } from "./api";

export function driverScanTarget(raw: string, trips: DriverTrip[]) {
  const code = raw.trim();
  if (!code || code.length > 180) return null;
  const stopCode = /^(STOP|POD)[:-](.+)$/i.exec(code);
  if (stopCode) {
    const [, type, reference] = stopCode;
    const matches = trips
      .filter((trip) => trip.status === "IN_PROGRESS")
      .flatMap((trip) =>
        trip.stops
          .filter(
            (stop) =>
              (stop.id.toLowerCase() === reference.toLowerCase() ||
                stop.orderNumber.toLowerCase() === reference.toLowerCase()) &&
              (type.toUpperCase() !== "POD" || stop.kind === "DELIVERY"),
          )
          .map((stop) => ({ trip, stop })),
      );
    return matches.length === 1
      ? "/driver/trips/" +
          matches[0].trip.id +
          "?" +
          new URLSearchParams({ [type.toLowerCase()]: matches[0].stop.id })
      : null;
  }
  const reference = code.replace(/^TRIP[:-]/i, "").toLowerCase();
  const complete = code.toLowerCase();
  const matches = trips.filter((trip) =>
    [trip.id, trip.tripNumber, trip.orderNumber, trip.customerReference].some(
      (value) =>
        Boolean(value && [reference, complete].includes(value.toLowerCase())),
    ),
  );
  return matches.length === 1 ? "/driver/trips/" + matches[0].id : null;
}
