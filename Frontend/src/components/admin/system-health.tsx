"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  HeartPulse,
  KeyRound,
  ListChecks,
  RefreshCw,
  Server,
  Webhook,
} from "lucide-react";
import { useAdminIdentity } from "@/components/admin/admin-context";
import { useLanguage } from "@/components/language-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { refreshEveryMinute } from "./refresh-every-minute";

const services = {
  api: { name: "API", icon: Server },
  sign_in: {
    name: "Sign-in",
    icon: KeyRound,
    activity: "Last successful staff sign-in",
  },
  payment_webhooks: {
    name: "Payment webhooks",
    icon: Webhook,
    activity: "Last processed webhook",
  },
  background_jobs: { name: "Background jobs", icon: ListChecks },
};

const statuses = {
  healthy: {
    label: "Healthy",
    color: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  degraded: {
    label: "Needs attention",
    color: "border-amber-200 bg-amber-50 text-amber-900",
  },
  unavailable: {
    label: "Unavailable",
    color: "border-rose-200 bg-rose-50 text-rose-800",
  },
  unknown: { label: "Unverified", color: "bg-secondary text-muted-foreground" },
  not_configured: {
    label: "Not configured",
    color: "bg-secondary text-muted-foreground",
  },
};

type Service = keyof typeof services;

export function systemHealthServiceName(key: string) {
  return Object.hasOwn(services, key) ? services[key as Service].name : key;
}

type HealthCheck = {
  key: Service;
  status: keyof typeof statuses;
  detail: string;
  checked_at: string;
  last_activity_at: string | null;
};
type Incident = {
  id: number;
  service: Service;
  started_at: string;
  recovered_at: string | null;
  duration_seconds: number;
};
type HistoryPage = { page: number; pages: number; incidents: Incident[] };

const systemHealthPath = "/admin-console/system-health";

function useSystemHealth(revision = 0) {
  const canView = useAdminIdentity()?.role === "SUPER_ADMIN";
  const [checks, setChecks] = useState<HealthCheck[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!canView) return;
    return refreshEveryMinute(async (signal) => {
      setLoading(true);
      try {
        const response = await apiFetch("/admin/operations/system-health", {
          signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data: { checks: HealthCheck[] } = await response.json();
        if (!Array.isArray(data.checks)) throw new Error();
        if (!signal.aborted) {
          setChecks(data.checks);
          setFailed(false);
        }
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    });
  }, [canView, attempt, revision]);

  return {
    canView,
    checks,
    loading,
    failed,
    attempt,
    refresh: () => setAttempt((value) => value + 1),
  };
}

function IncidentHistory({ revision }: { revision: number }) {
  const { locale, t } = useLanguage();
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<HistoryPage>();
  const [failed, setFailed] = useState(false);

  useEffect(
    () =>
      refreshEveryMinute(async (signal) => {
        try {
          const response = await apiFetch(
            `/admin/operations/system-health/incidents?page=${page}`,
            { signal, cache: "no-store" },
          );
          if (!response.ok) throw new Error();
          const result: HistoryPage = await response.json();
          if (!Array.isArray(result.incidents)) throw new Error();
          if (!signal.aborted) {
            setHistory(result);
            setFailed(false);
          }
        } catch {
          if (!signal.aborted) setFailed(true);
        }
      }),
    [page, revision],
  );

  const formatUnit = (value: number, unit: string) =>
    new Intl.NumberFormat(locale, { style: "unit", unit }).format(value);
  function formatDuration(seconds: number) {
    const units = [
      ["day", Math.floor(seconds / 86400)],
      ["hour", Math.floor(seconds / 3600) % 24],
      ["minute", Math.floor(seconds / 60) % 60],
      ["second", seconds % 60],
    ] as const;
    return (
      units
        .filter(([, value]) => value > 0)
        .map(([unit, value]) => formatUnit(value, unit))
        .join(" ") || formatUnit(0, "second")
    );
  }

  return (
    <Card id="incident-history" className="scroll-mt-24">
      <CardHeader className="border-b px-5 py-4">
        <h2 className="text-base font-semibold">{t("Incident History")}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "Times reflect the first failed check and the first confirmed recovery.",
          )}
        </p>
      </CardHeader>
      {failed && (
        <p role="alert" className="px-5 pt-4 text-sm text-amber-900">
          {history
            ? t("Refresh failed. Showing the last loaded incident history.")
            : t("Incident history could not be loaded.")}
        </p>
      )}
      {!history && !failed && (
        <p role="status" className="p-5 text-sm text-muted-foreground">
          {t("Loading incidents…")}
        </p>
      )}
      {!!history?.incidents.length && (
        <div className="overflow-x-auto">
          <table
            className="w-full text-left text-sm"
            aria-label={t("Incident History")}
          >
            <thead className="bg-secondary/50 text-muted-foreground">
              <tr>
                {["Service", "Started", "Recovered", "Duration"].map(
                  (label) => (
                    <th
                      key={label}
                      scope="col"
                      className="px-5 py-2.5 font-medium"
                    >
                      {t(label)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {history.incidents.map((incident) => (
                <tr key={incident.id}>
                  <th scope="row" className="px-5 py-3 font-medium">
                    {t(systemHealthServiceName(incident.service))}
                  </th>
                  <td className="whitespace-nowrap px-5 py-3">
                    <HealthTimestamp value={incident.started_at} />
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    {incident.recovered_at ? (
                      <HealthTimestamp value={incident.recovered_at} />
                    ) : (
                      <Badge
                        variant="outline"
                        className={statuses.degraded.color}
                      >
                        {t("Ongoing")}
                      </Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums">
                    {formatDuration(incident.duration_seconds)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history?.incidents.length === 0 && (
        <p className="p-5 text-sm text-muted-foreground">
          {t("No incidents recorded yet.")}
        </p>
      )}
      {!!history && history.pages > 1 && (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-2 text-xs text-muted-foreground"
          aria-label={t("Incident history pages")}
        >
          <span>
            {t("Page {value1} of {value2}", {
              value1: history.page,
              value2: history.pages,
            })}
          </span>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              disabled={history.page <= 1}
              onClick={() => setPage(history.page - 1)}
            >
              {t("Previous")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={history.page >= history.pages}
              onClick={() => setPage(history.page + 1)}
            >
              {t("Next")}
            </Button>
          </div>
        </nav>
      )}
    </Card>
  );
}

function HealthTimestamp({ value }: { value: string }) {
  const { locale } = useLanguage();
  const date = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
  return <time dateTime={value}>{date.format(new Date(value))}</time>;
}

export function SystemHealthAttention({ revision }: { revision: number }) {
  const { t } = useLanguage();
  const { canView, checks, loading, failed } = useSystemHealth(revision);
  if (!canView) return null;

  const issues = checks.filter(
    (check) => check.status === "degraded" || check.status === "unavailable",
  );
  return (
    <section
      className="min-w-0 rounded-lg border md:col-span-2"
      aria-labelledby="service-attention-heading"
    >
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b px-3 py-2">
        <HeartPulse size={16} className="shrink-0 text-forest" aria-hidden />
        <h3 id="service-attention-heading" className="text-sm font-semibold">
          {t("Services needing attention")}
        </h3>
        {(!loading || checks.length > 0) && !failed && (
          <Badge variant="outline">{issues.length}</Badge>
        )}
        <Link
          href={systemHealthPath}
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
        >
          {t("View System Health")} <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
      <div aria-live="polite" aria-busy={loading}>
        {loading && !failed && !checks.length && (
          <p className="px-3 py-4 text-xs text-muted-foreground">
            {t("Checking services…")}
          </p>
        )}
        {failed && (
          <p className="px-3 py-4 text-xs text-muted-foreground">
            {t("Could not load service checks.")}
          </p>
        )}
        {(!loading || checks.length > 0) &&
          !failed &&
          (issues.length ? (
            <ul className="divide-y">
              {issues.map((check) => (
                <li key={check.key}>
                  <Link
                    href={`${systemHealthPath}#${check.key}`}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 hover:bg-secondary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {t(services[check.key].name)}
                        <Badge
                          variant="outline"
                          className={statuses[check.status].color}
                        >
                          {t(statuses[check.status].label)}
                        </Badge>
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t(check.detail)}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground sm:ml-auto sm:text-right">
                      <span className="block">{t("Last checked")}</span>
                      <HealthTimestamp value={check.checked_at} />
                    </span>
                    <ArrowRight
                      size={14}
                      className="shrink-0 text-forest"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-4 text-xs text-muted-foreground">
              {t("No service issues detected.")}
            </p>
          ))}
      </div>
    </section>
  );
}

export function AdminSystemHealth() {
  const { t } = useLanguage();
  const { canView, checks, loading, failed, attempt, refresh } =
    useSystemHealth();

  if (!canView) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t("System Health requires Super Admin access.")}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("System Health")}
        </h1>
        <Button
          variant="outline"
          type="button"
          disabled={loading}
          onClick={refresh}
        >
          <RefreshCw
            size={16}
            aria-hidden
            className={loading ? "mr-2 motion-safe:animate-spin" : "mr-2"}
          />
          {loading ? t("Checking…") : t("Refresh checks")}
        </Button>
      </header>
      {failed && (
        <p
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {checks.length
            ? t("Refresh failed. Results below are from the previous check.")
            : t("Health checks could not be loaded. Try refreshing again.")}
        </p>
      )}
      <div
        className="grid gap-4 md:grid-cols-2"
        aria-busy={loading}
        aria-live="polite"
      >
        {(Object.keys(services) as Service[]).map((key) => {
          const service = services[key];
          const Icon = service.icon;
          const check = checks.find((item) => item.key === key);
          const status = check ? statuses[check.status] : statuses.unknown;
          return (
            <Card
              key={key}
              id={key}
              className="scroll-mt-24 rounded-xl shadow-sm"
            >
              <CardHeader className="flex flex-row flex-wrap items-center gap-3 space-y-0 px-5 py-4">
                <span className="grid size-9 place-items-center rounded-lg bg-secondary text-forest">
                  <Icon size={18} aria-hidden />
                </span>
                <h2 className="flex-1 text-base font-semibold">
                  {t(service.name)}
                </h2>
                <Badge variant="outline" className={status.color}>
                  {loading && !check ? t("Checking…") : t(status.label)}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 px-5 pb-5">
                {check && (
                  <p className="text-sm text-muted-foreground">
                    {t(check.detail)}
                  </p>
                )}
                <dl className="space-y-2 border-t pt-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                    <dt className="text-muted-foreground">
                      {t("Last checked")}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {check ? (
                        <HealthTimestamp value={check.checked_at} />
                      ) : (
                        t("No check recorded")
                      )}
                    </dd>
                  </div>
                  {check?.last_activity_at && "activity" in service && (
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                      <dt className="text-muted-foreground">
                        {t(service.activity)}
                      </dt>
                      <dd className="font-medium tabular-nums">
                        <HealthTimestamp value={check.last_activity_at} />
                      </dd>
                    </div>
                  )}
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <IncidentHistory revision={attempt} />
    </div>
  );
}
