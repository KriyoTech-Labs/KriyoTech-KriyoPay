"use client";

import { useState } from "react";
import { useDriverTrips } from "@/hooks/driver/useTrip";
import { usePendingActions } from "@/hooks/driver/useOfflineStatus";
import { DriverExpenseForm } from "./DriverExpenseForm";

export default function DriverExpensePage({ kind }: { kind: "FUEL" | "TOLL" }) {
  const { trips, activeTrip, refresh, loading, error } = useDriverTrips();
  const { actions } = usePendingActions();
  const [selectedId, setSelectedId] = useState("");
  const [notice, setNotice] = useState("");
  const selected =
    trips.find((trip) => trip.id === selectedId) ?? activeTrip ?? trips[0];
  const canLog = selected?.status === "IN_PROGRESS";
  const pending = actions.filter(
    (action) => action.tripId === selected?.id && action.kind === kind,
  );
  const expenses =
    selected?.expenses.filter((expense) => expense.category === kind) ?? [];
  const fuel = kind === "FUEL";
  return (
    <div className="driver-p-md driver-space-y-md">
      <h1 className="driver-title">{fuel ? "Fuel Log" : "Toll Log"}</h1>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Loading assigned trips…</p>}
      {trips.length > 0 && (
        <label className="driver-form-group">
          Trip
          <select
            className="driver-input"
            value={selected?.id ?? ""}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setNotice("");
            }}
          >
            {trips.map((trip) => (
              <option key={trip.id} value={trip.id}>
                {trip.tripNumber} ·{" "}
                {trip.status.replaceAll("_", " ").toLowerCase()}
              </option>
            ))}
          </select>
        </label>
      )}
      {notice && <p role="status">{notice}</p>}
      {canLog ? (
        <section className="driver-card">
          <div className="driver-card-body">
            <DriverExpenseForm
              key={selected.id}
              kind={kind}
              tripId={selected.id}
              saved={(queued) => {
                setNotice(
                  queued
                    ? "Saved on this device. Syncs when connected."
                    : "Saved to the ERP.",
                );
                if (!queued) void refresh();
              }}
            />
          </div>
        </section>
      ) : (
        !loading && (
          <p className="driver-caption">
            Start an assigned trip to add an expense.
          </p>
        )
      )}
      {selected && (
        <section className="driver-card">
          <div className="driver-card-body driver-space-y-sm">
            <h2 className="driver-title">Expense history</h2>
            {!expenses.length && !pending.length && (
              <p className="driver-caption">No entries for this trip yet.</p>
            )}
            {pending.map((item) => (
              <div key={item.id}>
                <strong>{item.fields.place}</strong> · ₹{item.fields.amount} ·{" "}
                {item.status === "failed"
                  ? "Sync needs attention"
                  : "Pending sync"}
                {item.lastError && (
                  <p className="driver-caption">{item.lastError}</p>
                )}
              </div>
            ))}
            {expenses.map((item) => (
              <div key={item.id}>
                <strong>{item.payee || item.description}</strong> · ₹
                {item.amount}
                {item.quantity_litres
                  ? " · " + item.quantity_litres + " L"
                  : ""}
                <p className="driver-caption">
                  {[item.incurred_at, item.status, item.receipt_name]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
