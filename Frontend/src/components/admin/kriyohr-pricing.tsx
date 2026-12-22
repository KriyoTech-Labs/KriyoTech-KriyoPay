"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import {
  UiAlert,
  UiButton,
  UiInput,
  UiLabel,
  UiSection,
  UiText,
} from "@/components/admin/admin-ui";

type Plan = {
  code: string;
  name: string;
  description: string;
  max_employees: number;
  active: boolean;
  monthly_price: number;
  quarterly_price: number;
  semi_annual_price: number;
  annual_price: number;
  included_features: string[];
  monthly_base: number;
  included_employees: number;
  additional_employee_price: number;
};
type PlanDraft = Omit<
  Plan,
  | "max_employees"
  | "monthly_price"
  | "quarterly_price"
  | "semi_annual_price"
  | "annual_price"
  | "monthly_base"
  | "included_employees"
  | "additional_employee_price"
> & {
  max_employees: string;
  monthly_price: string;
  quarterly_price: string;
  semi_annual_price: string;
  annual_price: string;
  monthly_base: string;
  included_employees: string;
  additional_employee_price: string;
};
type Price = {
  active: boolean;
  currency: string;
  revision: number;
  plans: Plan[];
};
const cycles = [
  ["monthly_price", "Monthly"],
  ["quarterly_price", "Quarterly (3 months)"],
  ["semi_annual_price", "Semi-annual (6 months)"],
  ["annual_price", "Annual (12 months)"],
] as const;
const hrFeatures = [
  ["employee_management", "Employee directory, documents and forms"],
  ["attendance_tracking", "Attendance, timesheets and overtime"],
  ["leave_management", "Leave, comp-off and loans"],
  ["payroll_processing", "Payroll, reimbursements and tax"],
  ["hr_reports", "HR dashboard and reports"],
  ["employee_self_service", "Employee self-service"],
  ["onboarding", "Onboarding"],
  ["offboarding", "Offboarding"],
  ["compensation_management", "Compensation management"],
  ["performance_review", "Training, goals, reviews and engagement"],
  ["recruitment_management", "Recruitment"],
] as const;
const toDraft = (plan: Plan): PlanDraft => ({
  ...plan,
  included_features: plan.included_features ?? [],
  max_employees: String(plan.max_employees),
  monthly_price: (plan.monthly_price / 100).toFixed(2),
  quarterly_price: (plan.quarterly_price / 100).toFixed(2),
  semi_annual_price: (plan.semi_annual_price / 100).toFixed(2),
  annual_price: (plan.annual_price / 100).toFixed(2),
  monthly_base: ((plan.monthly_base ?? plan.monthly_price) / 100).toFixed(2),
  included_employees: String(plan.included_employees ?? 25),
  additional_employee_price: ((plan.additional_employee_price ?? 0) / 100).toFixed(2),
});
const displayPrice = (value: string) =>
  Number(value) === 0
    ? "Free"
    : `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function KriyoHRPricing() {
  const { t } = useLanguage();
  const [price, setPrice] = useState<Price | null>(null);
  const [plans, setPlans] = useState<PlanDraft[]>([]);
  const [reason, setReason] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [trialDays, setTrialDays] = useState("14");
  const [trialReason, setTrialReason] = useState("");
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await apiFetch("/admin/products/kriyohr/pricing");
    const body = await response.json();
    if (!response.ok)
      throw new Error(
        body.detail || body.error || "Could not load KriyoHR pricing.",
      );
    const next = body as Price;
    setPrice(next);
    setActive(next.active);
    setPlans((next.plans ?? []).map(toDraft));
  }
  useEffect(() => {
    void load().catch((error) =>
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load KriyoHR pricing.",
      ),
    );
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/admin/products/kriyohr/pricing", {
        method: "PATCH",
        body: JSON.stringify({
          active,
          plans: plans.map((plan) => ({
            ...plan,
            max_employees: Number(plan.max_employees),
            monthly_base: Math.round(Number(plan.monthly_base) * 100),
            included_employees: Number(plan.included_employees),
            additional_employee_price: Math.round(Number(plan.additional_employee_price) * 100),
            ...Object.fromEntries(
              cycles.map(([key]) => [key, Math.round(Number(plan[key]) * 100)]),
            ),
          })),
          reason,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t("Standalone KriyoHR pricing saved."));
      setReason("");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save pricing.",
      );
    } finally {
      setBusy(false);
    }
  }

  function updatePlan(
    index: number,
    field: keyof PlanDraft,
    value: string | boolean | string[],
  ) {
    setPlans((current) =>
      current.map((plan, row) =>
        row === index ? { ...plan, [field]: value } : plan,
      ),
    );
  }

  function addPlan() {
    const code = `new-plan-${plans.length + 1}`;
    setPlans((current) => [
      ...current,
      {
        code,
        name: "New plan",
        description: "",
        max_employees: "10",
        active: false,
        monthly_price: "0.00",
        quarterly_price: "0.00",
        semi_annual_price: "0.00",
        annual_price: "0.00",
        included_features: [],
        monthly_base: "0.00",
        included_employees: "25",
        additional_employee_price: "0.00",
      },
    ]);
  }

  async function grantTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/admin/companies/${encodeURIComponent(tenantId)}/products/kriyohr/trial`,
        {
          method: "POST",
          body: JSON.stringify({
            trial_days: Number(trialDays),
            reason: trialReason,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(
        t("KriyoHR trial granted through {value1}.", {
          value1: new Date(body.trial_ends_at).toLocaleDateString("en-IN"),
        }),
      );
      setTenantId("");
      setTrialReason("");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not grant the trial.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <UiSection
      className="mt-6 border-forest/20"
      aria-label={t("KriyoHR standalone pricing")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            {t("KriyoHR standalone pricing")}
          </h2>
          <UiText className="mt-1 text-xs text-slate-500">
            {t(
              "Separate from KriyoConnect plans. Source KriyoHR tiers are prefilled; amounts are INR per company, entered in rupees and stored in paise. Revise after market research.",
            )}
          </UiText>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${price?.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
        >
          {price?.active ? t("Checkout available") : t("Not priced / inactive")}
        </span>
      </div>
      {message && (
        <UiAlert role="status" className="mt-3 text-xs">
          {message}
        </UiAlert>
      )}
      <div
        className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("KriyoHR plan comparison")}
      >
        {plans.map((plan) => (
          <article
            key={`summary-${plan.code}`}
            className="rounded-xl border border-line bg-white p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{plan.name}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {plan.description || t("KriyoHR plan")}
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-1 text-[10px] font-semibold ${plan.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}
              >
                {plan.active ? t("Available") : t("Inactive")}
              </span>
            </div>
            <p className="mt-4 text-xl font-bold">
              {displayPrice(plan.monthly_base || plan.monthly_price)}
              <span className="ml-1 text-xs font-normal text-slate-500">
                {Number(plan.monthly_price) === 0 ? "" : `/${t("month")}`}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t("Up to {value1} employees", {
                value1: Number(plan.max_employees).toLocaleString("en-IN"),
              })}
            </p>
            <ul className="mt-3 list-inside list-disc space-y-1 text-xs text-slate-600">
              {plan.included_features.map((key) => (
                <li key={key}>{hrFeatures.find(([feature]) => feature === key)?.[1] ?? key}</li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs">
              {cycles.slice(1).map(([key, label]) => (
                <div key={key} className="flex justify-between gap-2">
                  <dt className="text-slate-500">{t(label)}</dt>
                  <dd className="font-medium">{displayPrice(plan[key])}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
      <form onSubmit={(event) => void save(event)} className="mt-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold">
            {t("Standalone plans and billing cycles")}
          </h3>
          <UiButton
            type="button"
            onClick={addPlan}
            className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-forest"
          >
            {t("Add plan")}
          </UiButton>
        </div>
        {plans.map((plan, index) => (
          <fieldset
            key={plan.code || index}
            className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-2 xl:grid-cols-6"
          >
            <legend className="px-1 text-sm font-semibold">
              {plan.name || t("Plan")}
            </legend>
            <UiLabel className="text-xs font-semibold">
              {t("Plan code")}
              <UiInput
                required
                pattern="[a-z0-9-]+"
                value={plan.code}
                onChange={(event) =>
                  updatePlan(index, "code", event.target.value)
                }
                className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
              />
            </UiLabel>
            <UiLabel className="text-xs font-semibold">
              {t("Plan name")}
              <UiInput
                required
                minLength={2}
                value={plan.name}
                onChange={(event) =>
                  updatePlan(index, "name", event.target.value)
                }
                className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
              />
            </UiLabel>
            <UiLabel className="text-xs font-semibold">
              {t("Maximum employees")}
              <UiInput
                required
                type="number"
                min="1"
                value={plan.max_employees}
                onChange={(event) =>
                  updatePlan(index, "max_employees", event.target.value)
                }
                className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
              />
            </UiLabel>
            <UiLabel className="text-xs font-semibold sm:col-span-2">
              {t("Description")}
              <UiInput
                maxLength={255}
                value={plan.description}
                onChange={(event) =>
                  updatePlan(index, "description", event.target.value)
                }
                className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
              />
            </UiLabel>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={plan.active}
                onChange={(event) =>
                  updatePlan(index, "active", event.target.checked)
                }
              />
              {t("Available")}
            </label>
            <div className="sm:col-span-2 xl:col-span-6">
              <p className="mb-2 text-xs font-semibold">{t("Included HR features")}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {hrFeatures.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={plan.included_features.includes(key)}
                      onChange={(event) => updatePlan(index, "included_features", event.target.checked
                        ? [...plan.included_features, key]
                        : plan.included_features.filter((feature) => feature !== key))}
                    />
                    {t(label)}
                  </label>
                ))}
              </div>
            </div>
            {cycles.map(([key, label]) => (
              <UiLabel key={key} className="text-xs font-semibold">
                {t(label)} · ₹
                <UiInput
                  required
                  aria-label={`${plan.name} ${t(label)}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={plan[key]}
                  onChange={(event) =>
                    updatePlan(index, key, event.target.value)
                  }
                  className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
                />
              </UiLabel>
            ))}
            <UiLabel className="text-xs font-semibold">
              {t("Base monthly price (first employees)")} · ₹
              <UiInput type="number" min="0" step="0.01" value={plan.monthly_base} onChange={(event) => updatePlan(index, "monthly_base", event.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal" />
            </UiLabel>
            <UiLabel className="text-xs font-semibold">
              {t("Included employees")}
              <UiInput type="number" min="1" value={plan.included_employees} onChange={(event) => updatePlan(index, "included_employees", event.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal" />
            </UiLabel>
            <UiLabel className="text-xs font-semibold">
              {t("Each additional employee / month")} · ₹
              <UiInput type="number" min="0" step="0.01" value={plan.additional_employee_price} onChange={(event) => updatePlan(index, "additional_employee_price", event.target.value)} className="mt-1 block min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal" />
            </UiLabel>
            <UiButton
              type="button"
              onClick={() =>
                setPlans((current) => current.filter((_, row) => row !== index))
              }
              disabled={plans.length <= 1}
              className="self-end rounded-lg border border-line px-3 py-2 text-xs"
            >
              {t("Remove plan")}
            </UiButton>
          </fieldset>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <UiLabel className="text-xs font-semibold text-slate-600">
            {t("Reason for price or plan change")}
            <UiInput
              required
              minLength={8}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
            />
          </UiLabel>
          <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium">
            <input
              type="checkbox"
              name="active"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t("Make checkout available")}
          </label>
          <UiButton
            disabled={busy}
            className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"
          >
            {busy ? t("Saving…") : t("Save KriyoHR plans")}
          </UiButton>
        </div>
      </form>
      <form
        onSubmit={(event) => void grantTrial(event)}
        className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-[minmax(0,1fr)_140px_minmax(0,1fr)_auto]"
      >
        <UiLabel className="text-xs font-semibold text-slate-600">
          {t("Workspace ID")}
          <UiInput
            required
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
            placeholder={t("Workspace UUID")}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
          />
        </UiLabel>
        <UiLabel className="text-xs font-semibold text-slate-600">
          {t("Trial days")}
          <UiInput
            required
            type="number"
            min="1"
            max="365"
            value={trialDays}
            onChange={(event) => setTrialDays(event.target.value)}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
          />
        </UiLabel>
        <UiLabel className="text-xs font-semibold text-slate-600">
          {t("Grant reason")}
          <UiInput
            required
            minLength={8}
            maxLength={500}
            value={trialReason}
            onChange={(event) => setTrialReason(event.target.value)}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
          />
        </UiLabel>
        <UiButton
          disabled={busy}
          className="self-end rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-semibold text-forest"
        >
          {t("Grant audited trial")}
        </UiButton>
      </form>
      <UiText className="mt-3 text-[10px] leading-4 text-slate-500">
        {t(
          "Every change is audit logged. Existing Razorpay orders retain their stored price even after the catalog price changes.",
        )}
      </UiText>
    </UiSection>
  );
}
