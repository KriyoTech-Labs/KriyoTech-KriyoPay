"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { DriverExpenseForm } from "@/components/driver/DriverExpenseForm";
import { usePendingActions } from "@/hooks/driver/useOfflineStatus";
import { useTrip } from "@/hooks/driver/useTrip";

type Panel = "start" | "finish" | "fuel" | "toll" | "incident" | "photos";

function photosFrom(form: FormData) {
  const photos = form
    .getAll("photos")
    .filter((value): value is File => value instanceof File && value.size > 0);
  if (
    photos.length > 5 ||
    photos.some((photo) => photo.size > 5 * 1024 * 1024)
  ) {
    throw new Error("Choose up to five JPEG or PNG photos under 5 MB each.");
  }
  return photos;
}

export default function DriverTripDetail() {
  const routeParams = useParams<{ id: string }>();
  const workflow = useTrip(routeParams?.id ?? "");
  const { trip, refresh } = workflow;
  const { actions } = usePendingActions();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [stopId, setStopId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const scannedStop = useRef("");

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const scanned = query.get("pod") || query.get("stop");
    if (
      scanned &&
      scannedStop.current !== scanned &&
      trip?.stops.some((stop) => stop.id === scanned)
    ) {
      scannedStop.current = scanned;
      setStopId(scanned);
      if (query.has("pod")) setPanel("photos");
    }
  }, [trip?.id, trip?.stops]);

  function open(next: Panel, stop: string | null = null) {
    setError("");
    setPanel(next);
    setStopId(stop);
  }

  async function run(operation: () => Promise<{ queued: boolean } | void>) {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await operation();
      setNotice(
        result?.queued
          ? "Saved on this device. Syncs when connected."
          : "Saved to the ERP.",
      );
      setPanel(null);
      if (!result?.queued) await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update this trip.",
      );
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      if (panel === "photos") {
        const photos = photosFrom(data);
        if (!photos.length)
          throw new Error("Select at least one delivery photo.");
        return workflow.uploadPOD(stopId, photos);
      }
      if (panel === "incident") {
        const description = String(data.get("description") ?? "").trim();
        if (!description) throw new Error("Describe the incident.");
        return workflow.reportIncident(
          String(data.get("incidentType")),
          String(data.get("severity")),
          description,
          photosFrom(data),
        );
      }
      const value = String(data.get("odometer") ?? "").trim();
      const odometer = value === "" ? undefined : Number(value);
      return panel === "start"
        ? workflow.startTrip(odometer)
        : workflow.endTrip(odometer);
    });
  }

  if (!trip)
    return (
      <div className="driver-p-md driver-space-y-md">
        <Link href="/driver/trips">Back to assigned trips</Link>
        <p role={workflow.error ? "alert" : "status"}>
          {workflow.loading ? "Loading trip…" : workflow.error}
        </p>
        {workflow.error && (
          <button
            type="button"
            className="driver-btn driver-btn-secondary"
            onClick={() => void refresh()}
          >
            Retry
          </button>
        )}
      </div>
    );

  const active = trip.status === "IN_PROGRESS";
  const pending = actions.filter((action) => action.tripId === trip.id);
  const hasPending = pending.length > 0;
  const hasStart = pending.some((action) => action.kind === "START");
  const hasFinish = pending.some((action) => action.kind === "COMPLETE");
  const deliveries = trip.stops.filter((stop) => stop.kind === "DELIVERY");
  const unfinished = deliveries.some((stop) => stop.status !== "COMPLETED");
  const panelTitle = {
    start: "Start trip",
    finish: "Complete trip",
    fuel: "Log fuel",
    toll: "Log toll",
    incident: "Report incident",
    photos: "Delivery photos",
  };

  return (
    <div className="driver-p-md driver-space-y-md">
      <Link href="/driver/trips">Back to assigned trips</Link>
      <section className="driver-card">
        <div className="driver-card-body driver-space-y-sm">
          <h1 className="driver-title">{trip.tripNumber}</h1>
          <p className="driver-caption">
            {trip.vehicle.registrationNumber} · {trip.driver.name}
          </p>
          <p>
            {trip.origin} → {trip.destination}
          </p>
          <p>{trip.status.replaceAll("_", " ")}</p>
          {trip.status === "DRAFT" && (
            <button
              type="button"
              className="driver-btn driver-btn-primary"
              disabled={busy || hasStart}
              onClick={() => open("start")}
            >
              {hasStart ? "Start pending sync" : "Start trip"}
            </button>
          )}
          {active && (
            <div
              className="driver-flex driver-gap-sm"
              style={{ flexWrap: "wrap" }}
            >
              <button
                type="button"
                className="driver-btn driver-btn-secondary"
                onClick={() => open("fuel")}
              >
                Log fuel
              </button>
              <button
                type="button"
                className="driver-btn driver-btn-secondary"
                onClick={() => open("toll")}
              >
                Log toll
              </button>
              <button
                type="button"
                className="driver-btn driver-btn-secondary"
                onClick={() => open("incident")}
              >
                Report incident
              </button>
              {deliveries.length === 0 && (
                <button
                  type="button"
                  className="driver-btn driver-btn-secondary"
                  onClick={() => open("photos")}
                >
                  Add delivery photos
                </button>
              )}
              <button
                type="button"
                className="driver-btn driver-btn-primary"
                disabled={busy || hasPending || unfinished}
                onClick={() => open("finish")}
              >
                {hasFinish ? "Completion pending sync" : "Complete trip"}
              </button>
            </div>
          )}
          {active && hasPending && (
            <p className="driver-caption">
              Sync the trip’s pending records before completing it.
            </p>
          )}
          {trip.deliveryProofName && (
            <p className="driver-caption">
              Delivery evidence attached · {trip.deliveryProofName}
            </p>
          )}
        </div>
      </section>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {panel && (
        <section aria-label={panelTitle[panel]} className="driver-card">
          <div className="driver-card-body driver-space-y-md">
            <h2 className="driver-title">{panelTitle[panel]}</h2>
            {panel === "fuel" || panel === "toll" ? (
              <DriverExpenseForm
                tripId={trip.id}
                kind={panel === "fuel" ? "FUEL" : "TOLL"}
                saved={(queued) => {
                  setNotice(
                    queued
                      ? "Saved on this device. Syncs when connected."
                      : "Saved to the ERP.",
                  );
                  setPanel(null);
                  if (!queued) void refresh();
                }}
              />
            ) : (
              <form className="driver-space-y-md" onSubmit={submit}>
                {(panel === "start" || panel === "finish") && (
                  <label className="driver-form-group">
                    {panel === "start"
                      ? "Starting odometer (km)"
                      : "Ending odometer (km)"}
                    <input
                      name="odometer"
                      type="number"
                      min="0"
                      step="0.01"
                      className="driver-input"
                    />
                  </label>
                )}
                {panel === "incident" && (
                  <>
                    <label className="driver-form-group">
                      Incident type
                      <select name="incidentType" className="driver-input">
                        {Object.entries({
                          ACCIDENT: "Accident",
                          BREAKDOWN: "Breakdown",
                          FLAT_TYRE: "Flat tyre",
                          FUEL_EMPTY: "Out of fuel",
                          MECHANICAL: "Mechanical failure",
                          ELECTRICAL: "Electrical failure",
                          OTHER: "Other",
                        }).map(([code, label]) => (
                          <option key={code} value={code}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="driver-form-group">
                      Severity
                      <select name="severity" className="driver-input">
                        {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="driver-form-group">
                      Description
                      <textarea
                        name="description"
                        className="driver-input"
                        required
                        maxLength={2000}
                      />
                    </label>
                  </>
                )}
                {(panel === "photos" || panel === "incident") && (
                  <label className="driver-form-group">
                    {panel === "photos"
                      ? "Delivery photos"
                      : "Incident photos (optional)"}
                    <input
                      name="photos"
                      type="file"
                      accept="image/jpeg,image/png"
                      multiple
                      required={panel === "photos"}
                      className="driver-input"
                    />
                  </label>
                )}
                <button
                  type="submit"
                  className="driver-btn driver-btn-primary"
                  disabled={busy}
                >
                  {busy
                    ? "Saving…"
                    : panel === "photos"
                      ? "Save delivery photos"
                      : panel === "incident"
                        ? "Save incident"
                        : "Confirm " + panelTitle[panel].toLowerCase()}
                </button>
              </form>
            )}
            <button
              type="button"
              className="driver-btn driver-btn-secondary"
              disabled={busy}
              onClick={() => setPanel(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
      {trip.stops.length > 0 && (
        <section className="driver-card">
          <div className="driver-card-body driver-space-y-md">
            <h2 className="driver-title">Route stops</h2>
            {trip.stops.map((stop) => (
              <article
                key={stop.id}
                className="driver-space-y-sm"
                aria-label={stop.kind + " " + stop.orderNumber}
              >
                <h3>
                  {stop.sequence} · {stop.kind} · {stop.orderNumber}
                </h3>
                <p>
                  {stop.address} · {stop.status}
                </p>
                {stop.podUploaded && <p>Delivery photos saved</p>}
                {pending.some(
                  (action) =>
                    action.kind === "POD" && action.fields.stop_id === stop.id,
                ) && <p>Delivery photos pending sync</p>}
                <div
                  className="driver-flex driver-gap-sm"
                  style={{ flexWrap: "wrap" }}
                >
                  {active && stop.status === "PLANNED" && (
                    <button
                      type="button"
                      className="driver-btn driver-btn-secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(() => workflow.arriveAtStop(stop.id))
                      }
                    >
                      Mark arrived
                    </button>
                  )}
                  {active && stop.status === "ARRIVED" && (
                    <button
                      type="button"
                      className="driver-btn driver-btn-secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(() => workflow.departFromStop(stop.id))
                      }
                    >
                      Complete stop
                    </button>
                  )}
                  {active &&
                    stop.kind === "DELIVERY" &&
                    ["ARRIVED", "COMPLETED"].includes(stop.status) && (
                      <button
                        type="button"
                        className="driver-btn driver-btn-secondary"
                        onClick={() => open("photos", stop.id)}
                      >
                        Add delivery photos
                      </button>
                    )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      <section className="driver-card">
        <div className="driver-card-body driver-space-y-sm">
          <h2 className="driver-title">Trip expenses</h2>
          {trip.expenses.map((expense) => (
            <p key={expense.id}>
              {expense.description} · ₹{expense.amount}
              {expense.receipt_name ? " · " + expense.receipt_name : ""}
            </p>
          ))}
          {!trip.expenses.length && (
            <p className="driver-caption">No expenses recorded yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
