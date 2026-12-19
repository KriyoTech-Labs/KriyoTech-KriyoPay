"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock3, Fuel, Radio } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Truck = { id: string; registration_number: string; make_model: string };
type FuelSnapshot = {
  status: "LIVE" | "STALE" | "WAITING_FOR_READING" | "NO_TRACKER";
  reading: {
    percent: string | null;
    litres: string | null;
    captured_at: string;
    provider: string;
  } | null;
};

const monitorPath = "/fleet/fuel-monitoring";
const refreshMs = 15_000;
const quantity = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function TruckReading({ truck }: { truck: Truck }) {
  const { t } = useLanguage();
  const [snapshot, setSnapshot] = useState<FuelSnapshot | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let mounted = true;
    let pending: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      const controller = new AbortController();
      pending = controller;
      const deadline = setTimeout(() => controller.abort(), 12_000);
      try {
        const response = await apiFetch(
          `${monitorPath}?vehicle_id=${encodeURIComponent(truck.id)}`,
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error("Fuel monitoring request failed.");
        const data: FuelSnapshot = await response.json();
        if (!mounted || controller.signal.aborted) return;
        setSnapshot(data);
        setUnavailable(false);
      } catch {
        if (!mounted) return;
        setSnapshot(null);
        setUnavailable(true);
      } finally {
        clearTimeout(deadline);
        if (mounted) timer = setTimeout(load, refreshMs);
      }
    }
    void load();
    return () => {
      mounted = false;
      pending?.abort();
      clearTimeout(timer);
    };
  }, [truck.id]);

  const reading = snapshot?.reading;
  const percent = reading?.percent == null ? null : Number(reading.percent);
  const stale = snapshot?.status === "STALE";
  const status = unavailable
    ? "Unavailable"
    : snapshot?.status === "LIVE"
      ? "Live"
      : stale
        ? "Stale reading"
        : snapshot?.status === "NO_TRACKER"
          ? "No tracker connected"
          : snapshot
            ? "Waiting for a fuel reading"
            : "Loading";

  return (
    <section
      aria-label={t("Selected truck fuel level")}
      className="rounded-2xl border border-line bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-mint p-3 text-forest">
            <Fuel size={22} aria-hidden />
          </div>
          <div>
            <h2 className="text-xl font-bold text-ink">
              {truck.registration_number}
            </h2>
            {truck.make_model && (
              <p className="text-sm text-slate-600">{truck.make_model}</p>
            )}
          </div>
        </div>
        <span
          role="status"
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${
            snapshot?.status === "LIVE"
              ? "bg-emerald-100 text-emerald-800"
              : stale || unavailable
                ? "bg-amber-100 text-amber-900"
                : "bg-slate-100 text-slate-700"
          }`}
        >
          {snapshot?.status === "LIVE" ? (
            <Radio size={15} aria-hidden />
          ) : (
            <Clock3 size={15} aria-hidden />
          )}
          {t(status)}
        </span>
      </div>
      {reading ? (
        <>
          <div className="mt-7 flex flex-wrap items-end gap-x-5 gap-y-2">
            {percent !== null && (
              <p className="text-4xl font-bold tabular-nums text-ink">
                {quantity.format(percent)}%
              </p>
            )}
            {reading.litres !== null && (
              <p
                className={
                  percent === null
                    ? "text-4xl font-bold tabular-nums text-ink"
                    : "pb-0.5 text-xl font-semibold text-slate-700"
                }
              >
                {quantity.format(Number(reading.litres))} L
              </p>
            )}
          </div>
          {percent !== null && (
            <meter
              className="mt-4 block h-3 w-full accent-emerald-700"
              aria-label={t("Tank fuel percentage")}
              value={percent}
              min={0}
              max={100}
            />
          )}
          <p className="mt-4 text-sm text-slate-600">
            {t("Last reported")}{" "}
            <time dateTime={reading.captured_at}>
              {new Date(reading.captured_at).toLocaleString()}
            </time>
            {" · "}
            {reading.provider}
          </p>
        </>
      ) : (
        <p className="mt-5 text-sm text-slate-600">
          {unavailable
            ? t(
                "Could not refresh this truck’s fuel level. The monitor will retry.",
              )
            : snapshot?.status === "NO_TRACKER"
              ? t(
                  "Map an active GPS tracker to this truck to receive sensor readings.",
                )
              : snapshot
                ? t(
                    "This truck has a tracker. Its fuel level will appear when the sensor sends a reading.",
                  )
                : t("Checking for the latest sensor reading…")}
        </p>
      )}
    </section>
  );
}

function TruckMonitor() {
  const { t } = useLanguage();
  const [trucks, setTrucks] = useState<Truck[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await apiFetch(monitorPath, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Truck list request failed.");
        const data: { vehicles: Truck[] } = await response.json();
        if (controller.signal.aborted) return;
        setTrucks(data.vehicles);
        setSelectedId(data.vehicles[0]?.id ?? "");
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  if (unavailable)
    return (
      <p role="alert" className="text-rose-800">
        {t("Could not load trucks for this workspace.")}
      </p>
    );
  if (!trucks)
    return (
      <p role="status" className="text-slate-600">
        {t("Loading trucks…")}
      </p>
    );
  if (trucks.length === 0)
    return (
      <p className="text-slate-600">
        {t("No trucks are available in this branch.")}
      </p>
    );
  const selected = trucks.find((truck) => truck.id === selectedId);

  return (
    <div className="space-y-5">
      <label className="block max-w-md text-sm font-semibold text-ink">
        {t("Truck")}
        <select
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
          className="mt-1.5 block w-full rounded-lg border border-line bg-white px-3 py-2.5"
        >
          {trucks.map((truck) => (
            <option key={truck.id} value={truck.id}>
              {truck.registration_number}
              {truck.make_model ? ` · ${truck.make_model}` : ""}
            </option>
          ))}
        </select>
      </label>
      {selected && <TruckReading key={selected.id} truck={selected} />}
    </div>
  );
}

export default function FuelMonitoringPage() {
  const { t } = useLanguage();
  const [branchVersion, setBranchVersion] = useState(0);
  useEffect(() => {
    const resetBranch = () => setBranchVersion((current) => current + 1);
    window.addEventListener("kriyopay:branch-change", resetBranch);
    return () =>
      window.removeEventListener("kriyopay:branch-change", resetBranch);
  }, []);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <header className="space-y-2">
        <Link
          href="/fleet/fuel"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest"
        >
          <ArrowLeft size={16} aria-hidden /> {t("Fuel management")}
        </Link>
        <h1 className="text-2xl font-bold text-ink">
          {t("Live fuel monitoring")}
        </h1>
        <p className="text-sm text-slate-600">
          {t(
            "Check sensor-reported fuel levels by truck. The selected truck refreshes every 15 seconds.",
          )}
        </p>
      </header>
      <TruckMonitor key={branchVersion} />
    </main>
  );
}
