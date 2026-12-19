"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useAdminIdentity } from "@/components/admin/admin-context";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw,
  Server,
  KeyRound,
  Webhook,
  ListChecks,
  HeartPulse,
  ArrowRight,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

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
};

type HealthCheck = {
  key: string;
  status: keyof typeof statuses;
  detail: string;
  checked_at: string;
};

const featuresMap: Record<
  string,
  { name: string; icon: LucideIcon; activity?: string }
> = {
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
  plans: { name: "Plans", icon: Server },
  subscriptions: { name: "Subscriptions", icon: HeartPulse },
  companies: { name: "Companies", icon: Server },
  features: { name: "Features", icon: ListChecks },
};

function useFeaturesHealth(revision = 0) {
  const canView = useAdminIdentity()?.role === "SUPER_ADMIN";
  const [checks, setChecks] = useState<HealthCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await apiFetch("/admin/operations/features-health", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data: { checks: HealthCheck[] } = await response.json();
        if (!Array.isArray(data.checks)) throw new Error();
        if (active) {
          setChecks(data.checks);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [canView, revision, refreshKey]);

  return {
    canView,
    checks,
    loading,
    failed,
    refresh: () => setRefreshKey((key) => key + 1),
  };
}

export function FeaturesHealthAttention({ revision }: { revision: number }) {
  const { t } = useLanguage();
  const { canView, checks, loading, failed } = useFeaturesHealth(revision);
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
          {t("Features needing attention")}
        </h3>
        {(!loading || checks.length > 0) && !failed && (
          <Badge variant="outline">{issues.length}</Badge>
        )}
        <Link
          href="/admin-console/features-health"
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
        >
          {t("View Features Health")} <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
      <div aria-live="polite" aria-busy={loading}>
        {loading && !failed && !checks.length && (
          <p className="px-3 py-4 text-xs text-muted-foreground">
            {t("Checking features…")}
          </p>
        )}
        {failed && (
          <p className="px-3 py-4 text-xs text-muted-foreground">
            {t("Could not load feature checks.")}
          </p>
        )}
        {(!loading || checks.length > 0) &&
          !failed &&
          (issues.length ? (
            <ul className="divide-y">
              {issues.map((check) => (
                <li key={check.key}>
                  <Link
                    href={`/admin-console/features-health#${check.key}`}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 hover:bg-secondary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {t(featuresMap[check.key]?.name || check.key)}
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
              {t("No feature issues detected.")}
            </p>
          ))}
      </div>
    </section>
  );
}

export function AdminFeaturesHealth() {
  const { t } = useLanguage();
  const { canView, checks, loading, failed, refresh } = useFeaturesHealth();

  if (!canView) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        {t("Features Health requires Super Admin access.")}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">
          {t("Features Health")}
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
        {(Object.keys(featuresMap) as string[]).map((key) => {
          const service = featuresMap[key];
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
                      {check ? check.checked_at : t("No check recorded")}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
