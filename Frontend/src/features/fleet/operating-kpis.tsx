"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { ContentSkeleton } from "@/components/content-skeleton";
import { LiveData } from "@/components/live-data";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

const metrics = [
  {
    id: "fuel",
    label: "Fuel share",
    limitLabel: "Maximum fuel share (%)",
    direction: "max",
  },
  {
    id: "repair",
    label: "Trip repair share",
    limitLabel: "Maximum trip repair share (%)",
    direction: "max",
  },
  {
    id: "downtime",
    label: "Recorded breakdown time",
    limitLabel: "Maximum breakdown time (%)",
    direction: "max",
  },
  {
    id: "empty_trips",
    label: "Empty delivery trips",
    limitLabel: "Maximum empty delivery trips (%)",
    direction: "max",
  },
  {
    id: "return_bookings",
    label: "Return-load booking rate",
    limitLabel: "Minimum return-load booking rate (%)",
    direction: "min",
  },
] as const;

type Metric = (typeof metrics)[number]["id"];
type OperatingKPIs = {
  from: string;
  through: string;
  percentages: Record<Metric, string | null>;
  branch: { id: string; name: string } | null;
  targets: Partial<Record<Metric, string>>;
  target_revision: number;
  can_edit_targets: boolean;
  targets_checked_at: string | null;
  target_statuses: Record<
    Metric,
    | "NO_TARGET"
    | "INSUFFICIENT_DATA"
    | "ABOVE_TARGET"
    | "BELOW_TARGET"
    | "WITHIN_TARGET"
  >;
  basis: {
    trip_cost: string;
    fuel_cost: string;
    repair_cost: string;
    downtime_hours: string;
    tracked_vehicle_hours: string;
    empty_trips: number;
    known_load_trips: number;
    booked_source_trips: number;
    offered_source_trips: number;
  };
};

function targetValue(raw: string | undefined) {
  if (!raw?.trim()) return null;
  const value = Number(raw);
  return /^\d+(?:\.\d{1,2})?$/.test(raw.trim()) && value >= 0 && value <= 100
    ? value
    : null;
}

export function FleetOperatingKPIs() {
  const { t, locale } = useLanguage();
  const [data, setData] = useState<OperatingKPIs>();
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Partial<Record<Metric, string>>>({});
  const [draftRevision, setDraftRevision] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  const saveRequest = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const response = await apiFetch("/fleet/operating-kpis", {
        signal: controller.signal,
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(
          result.error || result.detail || "Could not load operating KPIs.",
        );
      setData(result);
      setError("");
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load operating KPIs.",
      );
      throw cause;
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }, []);

  useEffect(() => {
    const reset = () => {
      saveRequest.current?.abort();
      setData(undefined);
      setDraft({});
      setDraftRevision(undefined);
      setSaving(false);
      setSaveError("");
      setNotice("");
      setError("");
      void load().catch(() => {});
    };
    reset();
    window.addEventListener("kriyopay:branch-change", reset);
    return () => {
      window.removeEventListener("kriyopay:branch-change", reset);
      activeRequest.current?.abort();
      saveRequest.current?.abort();
    };
  }, [load]);

  const hasInvalidTargets = Object.values(draft).some(
    (raw) => raw !== "" && targetValue(raw) === null,
  );
  const targetsChanged =
    draftRevision !== undefined && draftRevision !== data?.target_revision;

  async function saveTargets(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !data?.branch ||
      !data.can_edit_targets ||
      draftRevision === undefined ||
      targetsChanged ||
      hasInvalidTargets ||
      saving
    )
      return;
    const controller = new AbortController();
    saveRequest.current = controller;
    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      const response = await apiFetch(
        `/fleet/operating-kpis?branch=${encodeURIComponent(data.branch.id)}`,
        {
          method: "PATCH",
          signal: controller.signal,
          body: JSON.stringify({
            revision: draftRevision,
            targets: Object.fromEntries(
              Object.entries(draft).map(([key, raw]) => [
                key,
                targetValue(raw),
              ]),
            ),
          }),
        },
      );
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(result.detail || "Could not save branch KPI targets.");
      setDraft({});
      setDraftRevision(undefined);
      setNotice("Branch targets saved.");
      await load().catch(() => {});
    } catch (cause) {
      if (!controller.signal.aborted)
        setSaveError(
          cause instanceof Error
            ? cause.message
            : "Could not save branch KPI targets.",
        );
    } finally {
      if (saveRequest.current === controller) {
        saveRequest.current = null;
        if (!controller.signal.aborted) setSaving(false);
      }
    }
  }

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const amount = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
  });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const basis = data?.basis;
  const details: Record<Metric, string> | undefined = basis && {
    fuel: t("{value1} of {value2} in approved trip costs", {
      value1: amount.format(Number(basis.fuel_cost)),
      value2: amount.format(Number(basis.trip_cost)),
    }),
    repair: t("{value1} of {value2} in approved trip costs", {
      value1: amount.format(Number(basis.repair_cost)),
      value2: amount.format(Number(basis.trip_cost)),
    }),
    downtime: t(
      "{value1} hours across {value2} tracked active-vehicle calendar hours",
      {
        value1: number.format(Number(basis.downtime_hours)),
        value2: number.format(Number(basis.tracked_vehicle_hours)),
      },
    ),
    empty_trips: t(
      "{value1} of {value2} delivered trips with a recorded load state",
      {
        value1: number.format(basis.empty_trips),
        value2: number.format(basis.known_load_trips),
      },
    ),
    return_bookings: t(
      "{value1} of {value2} distinct source trips offered this month",
      {
        value1: number.format(basis.booked_source_trips),
        value2: number.format(basis.offered_source_trips),
      },
    ),
  };

  return (
    <Paper
      component="section"
      variant="outlined"
      aria-labelledby="fleet-operating-kpis"
      sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2.5 }}
    >
      <Typography component="h2" id="fleet-operating-kpis" variant="h6">
        {t("Fleet operating KPIs")}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {data
          ? `${date.format(new Date(data.from))} – ${date.format(new Date(data.through))}`
          : t("Month to date")}
      </Typography>
      <LiveData onRefresh={load} interval={60000} paused={saving} compact />
      {error && (
        <Alert
          severity={data ? "warning" : "error"}
          sx={{ mt: 1.5 }}
          action={
            <Button color="inherit" onClick={() => void load().catch(() => {})}>
              {t("Retry")}
            </Button>
          }
        >
          <ProviderMessage message={error} />
        </Alert>
      )}
      {!data && !error && (
        <ContentSkeleton
          variant="cards"
          rows={3}
          label="Loading fleet operating KPIs"
        />
      )}
      {data && (
        <Box
          component="dl"
          sx={{
            m: 0,
            mt: 1.5,
            display: "grid",
            gap: 1,
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
          }}
        >
          {metrics.map(({ id, label, direction }) => {
            const value = data.percentages[id];
            const target = data.targets[id];
            const status = data.target_statuses[id];
            return (
              <Box
                key={id}
                sx={{
                  minWidth: 0,
                  p: 1.25,
                  borderRadius: 1.5,
                  bgcolor: "action.hover",
                }}
              >
                <Typography component="dt" variant="subtitle2">
                  {t(label)}
                </Typography>
                <Typography
                  component="dd"
                  sx={{
                    m: 0,
                    my: 0.4,
                    fontSize: "1.25rem",
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {value === null
                    ? t("Insufficient data")
                    : percent.format(Number(value) / 100)}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block" }}
                >
                  {details?.[id]}
                </Typography>
                {target !== undefined && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block" }}
                  >
                    {t(
                      direction === "max"
                        ? "Maximum target {value1}"
                        : "Minimum target {value1}",
                      {
                        value1: percent.format(Number(target) / 100),
                      },
                    )}
                  </Typography>
                )}
                {(status === "ABOVE_TARGET" || status === "BELOW_TARGET") && (
                  <Chip
                    size="small"
                    label={t(
                      status === "ABOVE_TARGET"
                        ? "Above target"
                        : "Below target",
                    )}
                    sx={{
                      mt: 0.75,
                      bgcolor: "var(--brand-overdue-bg)",
                      color: "var(--brand-overdue-text)",
                    }}
                  />
                )}
              </Box>
            );
          })}
        </Box>
      )}
      {data && !data.branch && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {t("Select a branch in the workspace menu to view its targets.")}
        </Typography>
      )}
      {data?.branch && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {data.branch.name} ·{" "}
          {data.targets_checked_at
            ? t("Alerts last checked {value1}", {
                value1: new Date(data.targets_checked_at).toLocaleString(
                  locale,
                ),
              })
            : t("No background alert check recorded yet.")}
        </Typography>
      )}
      {data?.can_edit_targets && (
        <Box
          component="details"
          sx={{
            mt: 1.5,
            "& > summary": { color: "primary.main", fontWeight: 650 },
          }}
        >
          <summary>{t("Edit branch targets")}</summary>
          <Box
            component="form"
            onSubmit={(event) => void saveTargets(event)}
            sx={{ mt: 1.5, display: "grid", gap: 1.5 }}
          >
            <Typography variant="body2" color="text.secondary">
              {t(
                "Clear a target to turn off alerts for that metric. Background checks run every five minutes.",
              )}
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(min(100%, 205px), 1fr))",
              }}
            >
              {metrics.map(({ id, limitLabel }) => {
                const raw = draft[id] ?? data.targets[id] ?? "";
                const invalid = raw !== "" && targetValue(raw) === null;
                return (
                  <TextField
                    key={id}
                    type="number"
                    size="small"
                    label={t(limitLabel)}
                    value={raw}
                    error={invalid}
                    disabled={saving}
                    helperText={
                      invalid
                        ? t(
                            "Enter a percentage from 0 to 100 with up to two decimal places.",
                          )
                        : undefined
                    }
                    slotProps={{ htmlInput: { min: 0, max: 100, step: 0.01 } }}
                    onChange={(event) => {
                      setDraftRevision(
                        (current) => current ?? data.target_revision,
                      );
                      setDraft((current) => ({
                        ...current,
                        [id]: event.target.value,
                      }));
                      setNotice("");
                    }}
                  />
                );
              })}
            </Box>
            {saveError && (
              <Alert severity="error">
                <ProviderMessage message={saveError} />
              </Alert>
            )}
            {targetsChanged && (
              <Alert severity="warning">
                {t(
                  "Someone updated these targets while you were editing. Reload the saved targets to continue.",
                )}
              </Alert>
            )}
            {notice && <Alert severity="success">{t(notice)}</Alert>}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              <Button
                type="submit"
                variant="contained"
                disabled={
                  draftRevision === undefined ||
                  hasInvalidTargets ||
                  targetsChanged ||
                  saving
                }
              >
                {t(saving ? "Saving…" : "Save branch targets")}
              </Button>
              {draftRevision !== undefined && (
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraft({});
                    setDraftRevision(undefined);
                    setSaveError("");
                    void load().catch(() => {});
                  }}
                >
                  {t("Reload saved targets")}
                </Button>
              )}
            </Box>
          </Box>
        </Box>
      )}
    </Paper>
  );
}
