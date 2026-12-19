"use client";

import { useState, type FormEvent } from "react";
import { logFuel, logToll } from "@/lib/driver/api";

export function DriverExpenseForm({
  tripId,
  kind,
  saved,
}: {
  tripId: string;
  kind: "FUEL" | "TOLL";
  saved: (queued: boolean) => void;
}) {
  const fuel = kind === "FUEL";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formKey, setFormKey] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = String(data.get("amount") ?? "").trim();
    const place = String(data.get("place") ?? "").trim();
    const litres = String(data.get("litres") ?? "").trim();
    const receipt = data.get("receipt");
    const file = receipt instanceof File && receipt.size ? receipt : undefined;
    setError("");
    if (
      !place ||
      !/^\d{1,16}(\.\d{1,2})?$/.test(amount) ||
      Number(amount) <= 0 ||
      (fuel && (!/^\d{1,9}(\.\d{1,3})?$/.test(litres) || Number(litres) <= 0))
    ) {
      setError(
        "Enter a location and a positive amount" +
          (fuel ? " and fuel quantity." : "."),
      );
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setError("Choose a receipt under 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const paid = data.has("paid");
      const result = fuel
        ? await logFuel(tripId, amount, litres, place, file, paid)
        : await logToll(tripId, amount, place, file, paid);
      setFormKey((key) => key + 1);
      saved(result.queued);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save this expense.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form key={formKey} className="driver-space-y-md" onSubmit={submit}>
      {error && (
        <p role="alert" className="driver-caption">
          {error}
        </p>
      )}
      <label className="driver-form-group">
        Amount (₹)
        <input
          required
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          className="driver-input"
        />
      </label>
      {fuel && (
        <label className="driver-form-group">
          Litres
          <input
            required
            name="litres"
            type="number"
            min="0.001"
            step="0.001"
            className="driver-input"
          />
        </label>
      )}
      <label className="driver-form-group">
        {fuel ? "Fuel station" : "Toll plaza"}
        <input required name="place" maxLength={120} className="driver-input" />
      </label>
      <label className="driver-form-group">
        Receipt (optional)
        <input
          name="receipt"
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          className="driver-input"
        />
      </label>
      <label className="driver-flex driver-items-center driver-gap-sm">
        <input name="paid" type="checkbox" /> I paid for this expense
      </label>
      <button
        className="driver-btn driver-btn-primary driver-btn-full"
        type="submit"
        disabled={busy}
      >
        {busy ? "Saving…" : fuel ? "Save fuel entry" : "Save toll entry"}
      </button>
    </form>
  );
}
