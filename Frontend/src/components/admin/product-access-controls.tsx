"use client";

import Image from "next/image";
import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import {
  iconProducts,
  productIconUrl,
  type ProductAccess,
  type ProductSlug,
} from "@/lib/icon-products";
import { useAdminIdentity } from "./admin-context";

type CompanySummary = {
  planName?: string;
  status?: string;
  products?: ProductAccess;
};
type ProductAccessScope =
  | { planId: string; companyId?: never; summary?: never }
  | { companyId: string; planId?: never; summary?: CompanySummary };
const sourceLabel = {
  company: "Company override",
  plan: "Subscription plan",
  default: "Platform default",
  product_subscription: "KriyoHR subscription",
} as const;
const subscriptionLabels: Record<string, string> = {
  ONBOARDING: "Onboarding",
  TRIAL: "Trial",
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  GRACE_PERIOD: "Grace period",
  SUSPENDED: "Suspended",
  CANCELLED: "Cancelled",
  CHURNED: "Churned",
};
const companyAccessProducts = [
  ...iconProducts,
  { slug: "kriyohr", name: "KriyoHR" },
] as const;

export function ProductAccessControls({
  planId,
  companyId,
  summary,
  onSaved,
  onGranted,
}: ProductAccessScope & { onSaved?: (products: ProductAccess) => void; onGranted?: () => void }) {
  const { t } = useLanguage();
  const isSuperAdmin = useAdminIdentity()?.role === "SUPER_ADMIN";
  const endpoint = companyId
    ? `/admin/companies/${companyId}/products`
    : `/admin/plans/${planId}/products`;
  const [loadedProducts, setProducts] = useState<ProductAccess | null>(null);
  const products = summary?.products ?? loadedProducts;
  const hasSummaryProducts = Boolean(summary?.products);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [grantOpen, setGrantOpen] = useState(false);
  const [trialDays, setTrialDays] = useState("14");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!isSuperAdmin || hasSummaryProducts) return;
    const controller = new AbortController();
    setProducts(null);
    setError("");
    apiFetch(endpoint, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: ProductAccess = await response.json();
        if (!controller.signal.aborted) setProducts(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load product access.");
      });
    return () => controller.abort();
  }, [attempt, endpoint, hasSummaryProducts, isSuperAdmin]);

  async function save(product: ProductSlug, enabled: boolean | null) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method: "PATCH",
        body: JSON.stringify({ product, enabled }),
      });
      if (!response.ok) throw new Error();
      const updated: ProductAccess = await response.json();
      setProducts(updated);
      onSaved?.(updated);
      setMessage("Product access updated.");
    } catch {
      setError("Could not update product access. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function grantTrial(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await apiFetch(`/admin/companies/${encodeURIComponent(companyId)}/products/kriyohr/trial`, {
        method: "POST",
        body: JSON.stringify({ trial_days: Number(trialDays), reason: reason.trim() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || body.detail || "Could not grant the KriyoHR trial.");
      const updated: ProductAccess = { ...products, kriyohr: { enabled: true, source: "product_subscription" } };
      setProducts(updated);
      onSaved?.(updated);
      onGranted?.();
      setGrantOpen(false);
      setReason("");
      setTrialDays("14");
      setMessage("KriyoHR trial granted. The client can refresh their workspace to see HR.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not grant the KriyoHR trial.");
    } finally {
      setBusy(false);
    }
  }

  if (!isSuperAdmin) return null;
  return (
    <section
      aria-label={t(
        summary ? "Company access summary" : "Kriyo product access",
      )}
      className="rounded-xl border border-line bg-white p-4"
    >
      {summary ? (
        <>
          <h2 className="font-semibold">{t("Company access summary")}</h2>
          <dl className="my-3 grid gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-600">
                {t("Subscription plan")}
              </dt>
              <dd className="font-semibold">
                {summary.planName || t("No plan")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-600">
                {t("Subscription status")}
              </dt>
              <dd className="font-semibold">
                {t(
                  summary.status
                    ? (subscriptionLabels[summary.status] ?? summary.status)
                    : "No subscription",
                )}
              </dd>
            </div>
          </dl>
          <h3 className="text-sm font-semibold">{t("Kriyo product access")}</h3>
        </>
      ) : (
        <h3 className="text-sm font-semibold">{t("Kriyo product access")}</h3>
      )}
      <p className="mt-1 text-xs text-slate-600">
        {t(
          companyId
            ? "Follow the subscription plan or set an override for this company."
            : "Set the default product access for companies on this plan. Company overrides take priority.",
        )}
      </p>
      {products ? (
        <ul className="mt-3 divide-y divide-line">
          {(companyId ? companyAccessProducts : iconProducts).map(
            ({ slug, name }) => {
              const access = products[slug];
              return (
                <li
                  key={slug}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2"
                >
                  <span className="inline-flex min-w-28 flex-1 items-center gap-2 text-sm font-medium">
                    {slug === "kriyohr" ? (
                      <UserRound
                        size={20}
                        aria-hidden="true"
                        className="text-violet-700"
                      />
                    ) : (
                      <Image
                        src={productIconUrl(slug)}
                        alt=""
                        width={20}
                        height={20}
                      />
                    )}
                    {name}
                  </span>
                  {summary && access && (
                    <div className="flex min-w-44 flex-1 flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-md px-2 py-1 font-medium ${access.enabled ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}
                      >
                        {t(access.enabled ? "Enabled" : "Disabled")}
                      </span>
                      <span className="text-slate-600">
                        {t(sourceLabel[access.source])}
                      </span>
                    </div>
                  )}
                  {!access ? (
                    <span className="text-xs text-slate-600">
                      {t("Unavailable")}
                    </span>
                  ) : slug === "kriyohr" ? (
                    access.enabled ? (
                      <span className="text-xs text-slate-600">
                        {t("Manage HR modules in Feature access")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="text-xs font-medium text-forest underline"
                        onClick={() => setGrantOpen(open => !open)}
                      >
                        {t("Grant a KriyoHR trial to activate")}
                      </button>
                    )
                  ) : companyId ? (
                    <select
                      aria-label={`${name} ${t("override")}`}
                      className="rounded-lg border border-line px-2 py-1 text-sm"
                      disabled={busy}
                      value={
                        access.source === "company"
                          ? String(access.enabled)
                          : "inherit"
                      }
                      onChange={(event) =>
                        void save(
                          slug,
                          event.target.value === "inherit"
                            ? null
                            : event.target.value === "true",
                        )
                      }
                    >
                      <option value="inherit">
                        {t(
                          access.source === "company"
                            ? "Follow plan"
                            : access.enabled
                              ? "Follow plan · Enabled"
                              : "Follow plan · Disabled",
                        )}
                      </option>
                      <option value="true">{t("Enabled")}</option>
                      <option value="false">{t("Disabled")}</option>
                    </select>
                  ) : (
                    <Switch
                      aria-label={`${name} ${t("access")}`}
                      checked={access.enabled}
                      disabled={busy}
                      onCheckedChange={(enabled) => void save(slug, enabled)}
                    />
                  )}
                </li>
              );
            },
          )}
        </ul>
      ) : (
        !error && (
          <p role="status" className="mt-3 text-xs text-slate-600">
            {t("Loading product access…")}
          </p>
        )
      )}
      {grantOpen && companyId && <form onSubmit={grantTrial} className="mt-4 grid gap-3 rounded-xl border border-line bg-slate-50 p-4 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-700">{t("Trial days")}
          <input type="number" min={1} max={365} required value={trialDays} onChange={event => setTrialDays(event.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"/>
        </label>
        <label className="text-xs font-semibold text-slate-700">{t("Grant reason")}
          <input required minLength={8} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"/>
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <button disabled={busy} className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t("Grant KriyoHR Trial")}</button>
          <button type="button" onClick={() => setGrantOpen(false)} className="rounded-lg border border-line px-3 py-2 text-sm">{t("Cancel")}</button>
        </div>
      </form>}
      {message && (
        <p role="status" className="mt-2 text-xs text-forest">
          {t(message)}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-700">
          {t(error)}{" "}
          {!products && (
            <button
              type="button"
              className="underline"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("Retry")}
            </button>
          )}
        </p>
      )}
    </section>
  );
}
