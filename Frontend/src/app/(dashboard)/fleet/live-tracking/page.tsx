"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import {
  MainCard,
  SearchInput,
  StatusBadge,
  LoadingSkeleton,
  EmptyState,
} from "@/mantis/components";
import NextLink from "next/link";
import { UiBox, UiText } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { EnterpriseHeading } from "@/components/enterprise-page";
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  History,
  LocateFixed,
  MapPin,
  MapPinOff,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Route,
  Truck,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import { tripRegisterHref } from "@/lib/fleet-workflow-links";
import { TripMap, type MapPoint } from "./trip-map";
import { FleetLiveMap } from "./fleet-live-map";

type LiveTruck = {
  trip_id: string;
  trip_number: string;
  vehicle: string;
  driver: string;
  origin: string;
  destination: string;
  status: "LIVE" | "STALE" | "WAITING_FOR_GPS";
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  speed_kmh: string | null;
  heading_degrees: string | null;
  captured_at: string | null;
  last_seen_at: string | null;
  age_seconds: number | null;
  estimated_arrival_at: string | null;
  eta_method: string | null;
  eta_sample_count: number;
  delivery_at_risk: boolean;
  delivery_due_at: string | null;
  delivery_risk_status?: DeliveryRisk | null;
  eta_destination?: string | null;
  eta_updated_at?: string | null;
  stationary_stop: {
    started_at: string;
    stationary_seconds: number;
    engine_idle_seconds: number;
    ignition_on: boolean | null;
    engine_idle_measured: boolean;
  } | null;
};
type DeliveryRisk = "AT_RISK" | "OVERDUE" | "ARRIVED_LATE";
type Payload = {
  updated_at: string;
  refresh_seconds: number;
  trips: LiveTruck[];
};
const riskLabels: Record<DeliveryRisk, string> = {
  AT_RISK: "Delivery at risk",
  OVERDUE: "Delivery overdue",
  ARRIVED_LATE: "Arrived late",
};
type LocationPoint = MapPoint;
const dayInput = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const GAP_LIMIT_MS = 2 * 60 * 1000;
const gpsLabels = {
  LIVE: "Live GPS",
  STALE: "GPS out of date",
  WAITING_FOR_GPS: "Waiting for GPS",
} as const;
const gpsStyles = {
  LIVE: {
    background: "var(--brand-paid-bg)",
    color: "var(--brand-paid-text)",
    icon: Radio,
  },
  STALE: {
    background: "var(--brand-overdue-bg)",
    color: "var(--brand-overdue-text)",
    icon: Clock3,
  },
  WAITING_FOR_GPS: {
    background: "var(--brand-pending-bg)",
    color: "var(--brand-pending-text)",
    icon: MapPinOff,
  },
};
const panel = {
  minWidth: 0,
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: 2,
  overflow: "hidden",
};
const count = new Intl.NumberFormat("en-IN");

function GpsBadge({ status }: { status: LiveTruck["status"] }) {
  return (
    <StatusBadge
      variant={
        status === "LIVE"
          ? "success"
          : status === "STALE"
            ? "warning"
            : "default"
      }
      label={gpsLabels[status]}
    />
  );
}
function locationAge(truck: LiveTruck) {
  if (!truck.captured_at) return "No location received";
  if (truck.age_seconds == null)
    return new Date(truck.captured_at).toLocaleString();
  if (truck.age_seconds < 60) return "Updated less than a minute ago";
  const minutes = Math.floor(truck.age_seconds / 60);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  if (minutes < 1440) return `Updated ${Math.floor(minutes / 60)} hr ago`;
  const days = Math.floor(minutes / 1440);
  return `Updated ${days} ${days === 1 ? "day" : "days"} ago`;
}

function TripHistory({ tripId }: { tripId: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [points, setPoints] = useState<LocationPoint[]>([]);
  const [index, setIndex] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [fromDate, setFromDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 6);
    return dayInput(date);
  });
  const [toDate, setToDate] = useState(() => dayInput(new Date()));
  const [windowError, setWindowError] = useState("");
  const selected = points[index];
  const gapBefore =
    selected && index > 0
      ? new Date(selected.captured_at).getTime() -
        new Date(points[index - 1].captured_at).getTime()
      : 0;
  function historyUrl(offset = 0) {
    const from = new Date(`${fromDate}T00:00:00`);
    const to = new Date(`${toDate}T23:59:59.999`);
    const params = new URLSearchParams({
      limit: "5000",
      offset: String(offset),
      from: from.toISOString(),
      to: to.toISOString(),
    });
    return `/fleet/trips/${tripId}/location-history?${params.toString()}`;
  }
  function validateWindow() {
    const from = new Date(`${fromDate}T00:00:00`);
    const to = new Date(`${toDate}T23:59:59.999`);
    const days = (to.getTime() - from.getTime()) / 86400000;
    if (!Number.isFinite(days) || days < 0 || days > 31) {
      setWindowError("Choose a valid date range of 31 days or less.");
      return false;
    }
    setWindowError("");
    return true;
  }
  useEffect(() => {
    if (!playing) return;
    if (index >= points.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(
      () => setIndex((current) => Math.min(current + 1, points.length - 1)),
      700,
    );
    return () => window.clearTimeout(timer);
  }, [index, playing, points.length]);
  async function loadHistory() {
    setOpen(true);
    if (points.length || loading) return;
    if (!validateWindow()) return;
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(historyUrl());
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.error || body.detail || "Could not load route history.",
        );
      setPoints(body.points || []);
      setIndex(0);
      setHasMore(Boolean(body.has_more));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load route history.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function applyWindow() {
    if (!validateWindow()) return;
    setPoints([]);
    setIndex(0);
    setHasMore(false);
    setPlaying(false);
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(historyUrl());
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.error || body.detail || "Could not load route history.",
        );
      setPoints(body.points || []);
      setHasMore(Boolean(body.has_more));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load route history.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const response = await apiFetch(historyUrl(points.length));
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.error || body.detail || "Could not load more route history.",
        );
      setPoints((current) => [...current, ...(body.points || [])]);
      setHasMore(Boolean(body.has_more));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load more route history.",
      );
    } finally {
      setLoadingMore(false);
    }
  }
  const closeHistory = () => {
    setPlaying(false);
    setOpen(false);
  };
  return (
    <>
      <Button
        variant="outlined"
        size="small"
        startIcon={<History size={16} />}
        onClick={() => void loadHistory()}
      >
        {t("Route history")}
      </Button>
      <Dialog
        open={open}
        onClose={closeHistory}
        fullWidth
        maxWidth="md"
        aria-labelledby="route-history-title"
      >
        <DialogTitle id="route-history-title">
          {t("Route history and playback")}
        </DialogTitle>
        <DialogContent dividers>
          <form
            className="mb-3 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void applyWindow();
            }}
          >
            <label className="text-sm font-medium text-[var(--brand-muted)]">
              {t("From")}
              <input
                type="date"
                value={fromDate}
                max={toDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="mt-1 block w-full rounded-md border border-line bg-white px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-sm font-medium text-[var(--brand-muted)]">
              {t("Through")}
              <input
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(event) => setToDate(event.target.value)}
                className="mt-1 block w-full rounded-md border border-line bg-white px-2 py-1.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={loading || loadingMore}
              className="col-span-2 rounded-md bg-forest px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-1"
            >
              {t("Apply dates")}
            </button>
          </form>
          {windowError && (
            <UiText role="alert" className="mb-2 text-xs text-rose-700">
              <ProviderMessage message={windowError} />
            </UiText>
          )}
          {loading ? (
            <UiText className="text-xs text-slate-500">
              {t("Loading recorded GPS points…")}
            </UiText>
          ) : error ? (
            <UiText role="alert" className="text-xs text-rose-700">
              <ProviderMessage message={error} />
            </UiText>
          ) : !points.length ? (
            <UiText className="text-xs text-slate-500">
              {t("No route history was recorded in this date window.")}
            </UiText>
          ) : (
            <>
              <UiText className="text-xs font-semibold">
                {t("Trip route · ")}
                {points.length.toLocaleString()}
                {t(" GPS points")}
              </UiText>
              <TripMap points={points} selectedIndex={index} />
              <UiBox className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  disabled={points.length < 2}
                  onClick={() => {
                    if (playing) {
                      setPlaying(false);
                    } else {
                      if (index >= points.length - 1) setIndex(0);
                      setPlaying(true);
                    }
                  }}
                  aria-label={
                    playing
                      ? t("Pause route playback")
                      : t("Play route playback")
                  }
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-forest text-white disabled:opacity-40"
                >
                  {playing ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <label className="block flex-1 text-[11px] text-[var(--brand-muted)]">
                  {t("Playback point ")}
                  {index + 1}
                  {t(" of ")}
                  {points.length}
                  <input
                    aria-label={t("Route playback position")}
                    type="range"
                    min={0}
                    max={points.length - 1}
                    value={index}
                    onChange={(event) => {
                      setPlaying(false);
                      setIndex(Number(event.target.value));
                    }}
                    className="mt-1 block w-full accent-forest"
                  />
                </label>
              </UiBox>
              {selected && (
                <UiBox className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--brand-muted)]">
                  <span>
                    {new Date(selected.captured_at).toLocaleString()} ·{" "}
                    {Number(selected.latitude).toFixed(6)},{" "}
                    {Number(selected.longitude).toFixed(6)}
                    {selected.speed_kmh
                      ? t(" · {value1} km/h", {
                          value1: String(Number(selected.speed_kmh).toFixed(0)),
                        })
                      : ""}
                    {gapBefore > GAP_LIMIT_MS && (
                      <span className="ml-1 font-semibold text-amber-800">
                        {t("· GPS gap ")}
                        {Math.round(gapBefore / 60000)}
                        {t(" min before this point")}
                      </span>
                    )}
                  </span>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(selected.latitude)}&mlon=${encodeURIComponent(selected.longitude)}#map=16/${encodeURIComponent(selected.latitude)}/${encodeURIComponent(selected.longitude)}`}
                    className="font-semibold text-forest"
                  >
                    {t("Open point on map")}
                  </a>
                </UiBox>
              )}
              {hasMore && (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="mt-2 text-xs font-semibold text-forest"
                >
                  {loadingMore
                    ? t("Loading more points…")
                    : t("Load next 5,000 points")}
                </button>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeHistory}>{t("Close")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function SelectedTrip({
  truck,
  hasCoordinates,
}: {
  truck: LiveTruck;
  hasCoordinates: boolean;
}) {
  const { t } = useLanguage();
  const access = useContext(WorkspaceAccessContext);
  const stop = truck.stationary_stop;
  const stale = truck.status === "STALE";
  const idleNote = stop?.engine_idle_measured
    ? `Engine-on stationary time measured: ${Math.floor(stop.engine_idle_seconds / 60)} min from consecutive tracker fixes.`
    : stop?.ignition_on === false
      ? "Latest tracker fix reports ignition off; no engine-idle time counted."
      : stop?.ignition_on === true
        ? "Ignition is on, but engine-idle time is counted only when consecutive fixes also confirm speed at or below 3 km/h."
        : "Engine-idle time is unconfirmed because this feed has no ignition evidence.";

  return (
    <Box component="section" aria-label={t("Selected trip")} sx={panel}>
      <Box
        sx={{
          p: 1.5,
          bgcolor: "var(--brand-subtle)",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography
          sx={{
            color: "var(--brand-muted)",
            fontSize: ".75rem",
            fontWeight: 700,
          }}
        >
          {t("Trip ")}
          {truck.trip_number}
        </Typography>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.5,
            my: 0.5,
          }}
        >
          <Typography
            component="h2"
            sx={{
              fontSize: "1.125rem",
              fontWeight: 750,
              overflowWrap: "anywhere",
            }}
          >
            {truck.vehicle}
          </Typography>
          <GpsBadge status={truck.status} />
        </Box>
        <Typography variant="body2" color="text.secondary">
          {t("Driver · ")}
          {truck.driver}
        </Typography>
      </Box>
      <Box sx={{ p: 1.5, display: "grid", gap: 1.25 }}>
        <Box
          component="dl"
          sx={{
            m: 0,
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 1,
          }}
        >
          {[
            { label: "Pickup", value: truck.origin },
            { label: "Delivery", value: truck.destination },
          ].map(({ label, value }) => (
            <Box key={label} sx={{ minWidth: 0 }}>
              <Typography
                component="dt"
                variant="caption"
                color="text.secondary"
              >
                {label}
              </Typography>
              <Typography
                component="dd"
                variant="body2"
                sx={{ m: 0, fontWeight: 700, overflowWrap: "anywhere" }}
              >
                {value || t("Not set")}
              </Typography>
            </Box>
          ))}
        </Box>
        <Box
          sx={{
            p: 1.125,
            borderRadius: 1.25,
            bgcolor: stale ? "var(--brand-overdue-bg)" : "var(--brand-subtle)",
            color: stale ? "var(--brand-overdue-text)" : "var(--brand-text)",
          }}
        >
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {t("Last reported location")}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {locationAge(truck)}
          </Typography>
          {truck.captured_at && (
            <Typography
              component="time"
              dateTime={truck.captured_at}
              variant="caption"
              sx={{ display: "block" }}
            >
              {new Date(truck.captured_at).toLocaleString()}
            </Typography>
          )}
          {stale && (
            <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
              {t(
                "For phone tracking, ask the driver to reopen their trip and check location permission.",
              )}
            </Typography>
          )}
        </Box>
        {(truck.estimated_arrival_at || truck.delivery_due_at) && (
          <Box
            sx={{
              p: 1.125,
              borderRadius: 1.25,
              border: "1px solid",
              borderColor: truck.delivery_at_risk
                ? "var(--brand-border)"
                : "divider",
              bgcolor: truck.delivery_at_risk
                ? "var(--brand-failed-bg)"
                : "var(--brand-surface)",
            }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 700 }}
            >
              {t(
                truck.eta_method === "RECORDED_ARRIVAL"
                  ? "Recorded arrival"
                  : "Estimated arrival",
              )}
            </Typography>
            {truck.eta_destination && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", overflowWrap: "anywhere" }}
              >
                {truck.eta_destination}
              </Typography>
            )}
            <Typography variant="body2" sx={{ fontWeight: 750 }}>
              {truck.estimated_arrival_at
                ? new Date(truck.estimated_arrival_at).toLocaleString()
                : t("ETA unavailable")}
            </Typography>
            {truck.eta_method === "GOOGLE_TRAFFIC" && (
              <Typography variant="caption" color="text.secondary">
                {t("Google Maps road and traffic estimate")}
                {truck.eta_updated_at &&
                  t(" · Updated {value1}", {
                    value1: new Date(truck.eta_updated_at).toLocaleTimeString(),
                  })}
              </Typography>
            )}
            {truck.eta_method === "HISTORICAL_ROUTE_MEDIAN" && (
              <Typography variant="caption" color="text.secondary">
                {t("Historical route estimate · {value1} prior trips", {
                  value1: String(truck.eta_sample_count),
                })}
              </Typography>
            )}
            {truck.delivery_at_risk && (
              <Typography
                variant="caption"
                sx={{
                  display: "block",
                  mt: 0.5,
                  fontWeight: 700,
                  color: "var(--brand-failed-text)",
                }}
              >
                {t(riskLabels[truck.delivery_risk_status ?? "AT_RISK"])}
              </Typography>
            )}
            {truck.delivery_due_at && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block" }}
              >
                {t("Scheduled delivery · {value1}", {
                  value1: new Date(truck.delivery_due_at).toLocaleString(),
                })}
              </Typography>
            )}
          </Box>
        )}
        {stop && (
          <Box
            sx={{
              p: 1.125,
              borderRadius: 1.25,
              bgcolor: "var(--brand-overdue-bg)",
              color: "var(--brand-overdue-text)",
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {t("Stationary · ")}
              {Math.floor(stop.stationary_seconds / 60)}
              {t(" min")}
            </Typography>
            <Typography variant="caption">{idleNote}</Typography>
          </Box>
        )}
        {hasCoordinates && (
          <Box
            component="details"
            sx={{ color: "var(--brand-muted)", fontSize: ".8125rem" }}
          >
            <Box
              component="summary"
              sx={{
                cursor: "pointer",
                fontWeight: 700,
                color: "var(--brand-text)",
              }}
            >
              {t("GPS details")}
            </Box>
            <Typography
              variant="body2"
              sx={{ mt: 0.5, fontVariantNumeric: "tabular-nums" }}
            >
              {Number(truck.latitude).toFixed(6)},{" "}
              {Number(truck.longitude).toFixed(6)}
            </Typography>
            <Typography variant="caption">
              {[
                truck.speed_kmh != null &&
                  `Last recorded speed ${Number(truck.speed_kmh).toFixed(0)} km/h`,
                truck.accuracy_m != null &&
                  `Accuracy ±${Number(truck.accuracy_m).toFixed(0)} m`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
          </Box>
        )}
        <Box sx={{ pt: 1, borderTop: "1px solid", borderColor: "divider" }}>
          <TripHistory key={truck.trip_id} tripId={truck.trip_id} />
        </Box>
        {canOpenWorkspacePage("/control-tower/deliveries", access) && (
          <Button
            component={NextLink}
            href={
              "/control-tower/deliveries?trip=" +
              encodeURIComponent(truck.trip_id)
            }
            size="small"
            variant="outlined"
          >
            {t("Open delivery operations")}
          </Button>
        )}
        {canOpenWorkspacePage("/fleet/trips", access) && (
          <Button
            component={NextLink}
            href={tripRegisterHref(truck.trip_id)}
            size="small"
            variant="outlined"
            endIcon={<ArrowRight size={14} aria-hidden />}
          >
            {t("Open trip register")}
          </Button>
        )}
      </Box>
    </Box>
  );
}

export default function FleetLiveTrackingPage() {
  const { t } = useLanguage();
  const access = useContext(WorkspaceAccessContext);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [linkedTrip, setLinkedTrip] = useState("");
  const [statusFilter, setStatusFilter] = useState<LiveTruck["status"] | "">(
    "",
  );
  const [focusTruck, setFocusTruck] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (document.hidden || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const response = await apiFetch("/fleet/live-locations", {
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(body?.trips))
        throw new Error(
          body?.error || body?.detail || "Could not load live truck locations.",
        );
      setData(body);
      setSelectedTripId((current) =>
        body.trips.some((trip: LiveTruck) => trip.trip_id === current)
          ? current
          : body.trips[0]?.trip_id || null,
      );
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load live truck locations.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("trip") || "";
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
      setLinkedTrip(id);
      setSelectedTripId(id);
    }
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    const visible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  const trips = data?.trips || [];
  const search = query.trim().toLowerCase();
  const visibleTrips = trips.filter(
    (trip) =>
      (!linkedTrip || trip.trip_id === linkedTrip) &&
      (!statusFilter || trip.status === statusFilter) &&
      [
        trip.vehicle,
        trip.driver,
        trip.trip_number,
        trip.origin,
        trip.destination,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search),
  );
  const selected =
    visibleTrips.find((trip) => trip.trip_id === selectedTripId) ||
    visibleTrips[0] ||
    null;
  const canFocus = Boolean(
    selected?.latitude?.trim() &&
    selected.longitude?.trim() &&
    Number.isFinite(Number(selected.latitude)) &&
    Number.isFinite(Number(selected.longitude)),
  );
  const mapFocused = focusTruck && canFocus && Boolean(selected);
  const mapTrips = mapFocused && selected ? [selected] : visibleTrips;
  const summaries = [
    {
      status: "" as const,
      label: "Active trips",
      value: trips.length,
      icon: Truck,
      background: "var(--brand-selected)",
      color: "var(--brand-text)",
    },
    ...(["LIVE", "STALE", "WAITING_FOR_GPS"] as const).map((status) => ({
      status,
      label: gpsLabels[status],
      value: trips.filter((trip) => trip.status === status).length,
      ...gpsStyles[status],
    })),
  ];

  function clearFilters() {
    setQuery("");
    setStatusFilter("");
    setFocusTruck(false);
    if (linkedTrip) {
      const url = new URL(window.location.href);
      url.searchParams.delete("trip");
      window.history.replaceState(window.history.state, "", url);
      setLinkedTrip("");
    }
  }

  return (
    <Box
      component="main"
      sx={{
        minWidth: 0,
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: { xs: 1.5, sm: 2 },
        px: { xs: 1.5, sm: 2.5, lg: 3 },
        py: { xs: 1.5, sm: 2.5 },
        bgcolor: "var(--brand-canvas)",
        color: "var(--brand-text)",
        containerType: "inline-size",
        containerName: "live-operations",
      }}
    >
      <EnterpriseHeading
        className="control-tower-heading"
        title="Live operations"
        description="Find active trucks, check GPS updates, and review arrival estimates."
        actions={
          <>
            <Typography variant="caption" color="text.secondary">
              {data?.updated_at ? (
                <>
                  {t("Feed updated ")}
                  <time dateTime={data.updated_at}>
                    {new Date(data.updated_at).toLocaleTimeString()}
                  </time>
                </>
              ) : busy ? (
                t("Loading locations…")
              ) : (
                t("Feed not yet updated")
              )}
            </Typography>
            <Button
              type="button"
              variant="contained"
              onClick={() => void load()}
              disabled={busy || loading}
              startIcon={<RefreshCw size={16} aria-hidden />}
            >
              {busy ? t("Refreshing…") : t("Refresh")}
            </Button>
          </>
        }
      />
      {linkedTrip && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" onClick={clearFilters}>
              {t("Show all trips")}
            </Button>
          }
        >
          {data && !trips.some((trip) => trip.trip_id === linkedTrip)
            ? t(
                "This trip is outside the live feed for your current branch or is no longer active.",
              )
            : t("Showing the linked trip.")}
        </Alert>
      )}

      {error && (
        <Alert severity="warning">
          <ProviderMessage message={error} />
          {data ? t(" Showing the last loaded locations.") : ""}
        </Alert>
      )}

      <Box
        component="section"
        aria-label={t("Filter trips by GPS status")}
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: { xs: 1, sm: 1.5 },
          "@container live-operations (min-width: 640px)": {
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          },
        }}
      >
        {summaries.map(
          ({ status, label, value, icon: Icon, background, color }) => (
            <ButtonBase
              key={status}
              type="button"
              aria-pressed={statusFilter === status}
              disabled={!data}
              onClick={() => {
                setStatusFilter(status);
                setFocusTruck(false);
              }}
              sx={{
                ...panel,
                display: "flex",
                justifyContent: "flex-start",
                gap: 1,
                minHeight: 68,
                p: { xs: 1, sm: 1.5 },
                textAlign: "left",
                "&:hover": { bgcolor: "var(--brand-subtle)" },
                "&[aria-pressed=true]": {
                  bgcolor: "var(--brand-selected)",
                  borderColor: "var(--brand-control-border)",
                  boxShadow: "inset 0 -2px var(--brand-green)",
                },
                "&.Mui-focusVisible": {
                  outline: "2px solid var(--brand-green)",
                  outlineOffset: -2,
                },
              }}
            >
              <Box
                component="span"
                sx={{
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  width: { xs: 28, sm: 34 },
                  height: { xs: 28, sm: 34 },
                  borderRadius: 1,
                  bgcolor: background,
                  color,
                }}
              >
                <Icon size={17} aria-hidden />
              </Box>
              <Box component="span" sx={{ minWidth: 0 }}>
                <Typography
                  component="span"
                  sx={{
                    display: "block",
                    color: "var(--brand-muted)",
                    fontSize: ".8125rem",
                    fontWeight: 600,
                    lineHeight: 1.2,
                  }}
                >
                  {label}
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    display: "block",
                    mt: 0.25,
                    color: "var(--brand-text)",
                    fontSize: { xs: "1.0625rem", sm: "1.375rem" },
                    fontWeight: 750,
                    lineHeight: 1.15,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {data ? count.format(value) : "—"}
                </Typography>
              </Box>
            </ButtonBase>
          ),
        )}
      </Box>

      {loading ? (
        <MainCard
          component="section"
          withContent={false}
          role="status"
          aria-label={t("Loading live truck locations")}
          sx={{ ...panel, p: 2 }}
        >
          <LoadingSkeleton variant="rectangular" height={320} />
        </MainCard>
      ) : !trips.length ? (
        <MainCard
          component="section"
          withContent={false}
          sx={{
            ...panel,
            flex: 1,
            minHeight: 260,
            display: "grid",
            placeItems: "center",
            textAlign: "center",
            p: 3,
          }}
        >
          <Box>
            <Box
              sx={{
                mx: "auto",
                display: "grid",
                placeItems: "center",
                width: 48,
                height: 48,
                borderRadius: 1.5,
                bgcolor: "var(--brand-selected)",
                color: "var(--brand-text)",
              }}
            >
              <MapPin size={22} aria-hidden />
            </Box>
            <Typography
              component="h2"
              sx={{ mt: 1.5, fontSize: "1.125rem", fontWeight: 700 }}
            >
              {error
                ? t("Live locations unavailable")
                : t("No active trips to track")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {error
                ? t("Refresh to try loading the live feed again.")
                : t("Active trips appear here once a driver starts a trip.")}
            </Typography>
            {!error && canOpenWorkspacePage("/fleet/dispatch", access) && (
              <Button
                component={NextLink}
                href="/fleet/dispatch"
                endIcon={<ArrowRight size={15} aria-hidden />}
                sx={{ mt: 1 }}
              >
                {t("Open dispatch")}
              </Button>
            )}
          </Box>
        </MainCard>
      ) : (
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: "grid",
            alignItems: "start",
            gap: { xs: 1.5, sm: 2 },
            gridTemplateColumns: "minmax(0, 1fr)",
            gridTemplateAreas: '"trucks" "map" "details"',
            "@container live-operations (min-width: 720px)": {
              gridTemplateColumns: "minmax(230px, 32%) minmax(0, 1fr)",
              gridTemplateAreas: '"trucks map" "details map"',
            },
            "@container live-operations (min-width: 1150px)": {
              gridTemplateColumns:
                "minmax(250px, 22%) minmax(0, 1fr) minmax(270px, 23%)",
              gridTemplateAreas: '"trucks map details"',
            },
          }}
        >
          <MainCard
            component="section"
            withContent={false}
            aria-labelledby="live-trucks-heading"
            sx={{ ...panel, gridArea: "trucks" }}
          >
            <Box
              sx={{ p: 1.5, borderBottom: "1px solid", borderColor: "divider" }}
            >
              <Typography
                id="live-trucks-heading"
                component="h2"
                sx={{ fontSize: "1rem", fontWeight: 700 }}
              >
                {t("Active trucks")}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {count.format(visibleTrips.length)}
                {t(" of ")}
                {count.format(trips.length)}
                {t(" trips shown")}
              </Typography>
              <SearchInput
                size="small"
                value={query}
                onChange={(value) => {
                  setQuery(value);
                  setFocusTruck(false);
                }}
                placeholder={t("Truck, driver, trip, or route")}
                ariaLabel={t("Search active trucks")}
              />
            </Box>
            {visibleTrips.length ? (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  p: 0,
                  listStyle: "none",
                  overflowY: "auto",
                  maxHeight: { xs: 248, md: "clamp(248px, 49dvh, 540px)" },
                }}
              >
                {visibleTrips.map((truck) => (
                  <Box
                    component="li"
                    key={truck.trip_id}
                    sx={{
                      "& + li": {
                        borderTop: "1px solid",
                        borderColor: "divider",
                      },
                    }}
                  >
                    <ButtonBase
                      type="button"
                      onClick={() => setSelectedTripId(truck.trip_id)}
                      aria-pressed={truck.trip_id === selected?.trip_id}
                      sx={{
                        width: "100%",
                        display: "block",
                        textAlign: "left",
                        p: 1.5,
                        "&:hover": { bgcolor: "var(--brand-subtle)" },
                        "&[aria-pressed=true]": {
                          bgcolor: "var(--brand-selected)",
                          boxShadow: "inset 3px 0 var(--brand-green)",
                        },
                        "&.Mui-focusVisible": {
                          outline: "2px solid var(--brand-green)",
                          outlineOffset: -2,
                        },
                      }}
                    >
                      <Box
                        component="span"
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 0.5,
                          flexWrap: "wrap",
                        }}
                      >
                        <Typography
                          component="span"
                          sx={{
                            color: "var(--brand-text)",
                            fontWeight: 750,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {truck.vehicle}
                        </Typography>
                        <GpsBadge status={truck.status} />
                      </Box>
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{
                          display: "block",
                          mt: 0.5,
                          color: "var(--brand-text)",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {truck.origin || t("Pickup not set")} →{" "}
                        {truck.destination || t("Destination not set")}
                      </Typography>
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{
                          display: "block",
                          color: "var(--brand-muted)",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {truck.trip_number} · {truck.driver}
                      </Typography>
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{
                          display: "block",
                          mt: 0.5,
                          color: "var(--brand-muted)",
                        }}
                      >
                        {locationAge(truck)}
                        {truck.delivery_at_risk && (
                          <Box
                            component="strong"
                            sx={{ ml: 0.75, color: "var(--brand-failed-text)" }}
                          >
                            {t(
                              riskLabels[
                                truck.delivery_risk_status ?? "AT_RISK"
                              ],
                            )}
                          </Box>
                        )}
                      </Typography>
                    </ButtonBase>
                  </Box>
                ))}
              </Box>
            ) : (
              <EmptyState
                variant="search"
                title={t("No trucks match these filters.")}
                actionLabel={t("Clear filters")}
                onAction={clearFilters}
                sx={{ p: 1.5, minHeight: 0 }}
              />
            )}
          </MainCard>

          <MainCard
            component="section"
            withContent={false}
            aria-labelledby="live-map-heading"
            sx={{
              ...panel,
              gridArea: "map",
              alignSelf: "stretch",
              display: "flex",
              flexDirection: "column",
              "& .fleet-control-map": { flex: 1 },
              "& .fleet-control-map .fleet-map-viewport": {
                flex: 1,
                height: "auto",
                minHeight: "clamp(310px, 48dvh, 620px)",
              },
            }}
          >
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1.125,
                borderBottom: "1px solid",
                borderColor: "divider",
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  component="h2"
                  id="live-map-heading"
                  sx={{ fontSize: "1rem", fontWeight: 700 }}
                >
                  {t("Live map")}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {mapFocused && selected
                    ? "Focused on " + selected.vehicle
                    : t("Locations for matching trucks")}
                </Typography>
              </Box>
              {canFocus && (
                <Button
                  aria-pressed={mapFocused}
                  onClick={() => setFocusTruck((value) => !value)}
                  startIcon={<LocateFixed size={15} aria-hidden />}
                  sx={{
                    bgcolor: mapFocused
                      ? "var(--brand-selected)"
                      : "var(--brand-subtle)",
                    color: "var(--brand-green)",
                  }}
                >
                  {mapFocused ? t("Show matching trucks") : t("Focus truck")}
                </Button>
              )}
            </Box>
            {visibleTrips.length ? (
              <FleetLiveMap
                fillWindow
                fitPanel
                key={mapFocused ? selected?.trip_id : "fleet"}
                vehicles={mapTrips}
                selectedTripId={selected?.trip_id ?? null}
                onSelect={setSelectedTripId}
              />
            ) : (
              <Box
                sx={{
                  flex: 1,
                  minHeight: 240,
                  display: "grid",
                  placeItems: "center",
                  p: 2,
                  bgcolor: "var(--brand-subtle)",
                  textAlign: "center",
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {t("Clear the filters to see truck locations.")}
                </Typography>
              </Box>
            )}
          </MainCard>

          <Box sx={{ minWidth: 0, gridArea: "details" }}>
            {selected ? (
              <SelectedTrip truck={selected} hasCoordinates={canFocus} />
            ) : (
              <Box
                component="section"
                aria-label={t("Selected trip")}
                sx={{ ...panel, p: 1.5 }}
              >
                <Typography
                  component="h2"
                  sx={{
                    color: "var(--brand-text)",
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    fontWeight: 700,
                    mb: 0.5,
                  }}
                >
                  <Route size={16} aria-hidden />
                  {t("Trip details")}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t(
                    "Select a truck to see its trip details and route history.",
                  )}
                </Typography>
              </Box>
            )}
          </Box>
        </Box>
      )}

      <Box
        component="footer"
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          borderTop: "1px solid",
          borderColor: "divider",
          pt: 0.75,
        }}
      >
        <Box
          component="details"
          sx={{ color: "var(--brand-muted)", fontSize: ".8125rem" }}
        >
          <Box
            component="summary"
            sx={{
              cursor: "pointer",
              fontWeight: 700,
              color: "var(--brand-text)",
            }}
          >
            {t("How location and arrival updates work")}
          </Box>
          <Typography variant="body2" sx={{ my: 0.75 }}>
            {t(
              "The page checks for new locations every 15 seconds. GPS older than two minutes is marked out of date. Phone tracking requires location permission and the Driver Phone View open during the trip.",
            )}
          </Typography>
          <Typography variant="body2">
            {t(
              "Arrival estimates use Google Maps Routes when configured, or past trips on the same route when enough history is available.",
            )}
          </Typography>
        </Box>
        <Button
          component={NextLink}
          href="/fleet"
          size="small"
          startIcon={<ArrowLeft size={15} aria-hidden />}
        >
          {t("Fleet & trips")}
        </Button>
      </Box>
    </Box>
  );
}
