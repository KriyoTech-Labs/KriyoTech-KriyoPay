"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { ContentSkeleton } from "@/components/content-skeleton";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import "@/lib/razorpay-checkout";
import {
  MainCard,
  TextField,
  SelectField,
  DateField,
  SearchInput,
  EmptyState,
  LoadingSkeleton,
  StatusBadge,
  DataTable,
} from "@/mantis";
import { Button, Box, Typography, Stack, Chip, Alert } from "@mui/material";

type Plan = {
  id: string;
  name: string;
  description: string;
  monthly_price: number | null;
  quarterly_price: number | null;
  semi_annual_price: number | null;
  annual_price: number | null;
  currency: string;
  invoice_limit: number | null;
  user_limit: number | null;
};

type Billing = {
  subscription: {
    status: string;
    billing_cycle: string;
    trial_ends_at: string | null;
    next_billing_at: string | null;
  } | null;
  plan: {
    id: string;
    name: string;
  } | null;
  usage: {
    id: string;
    metric: string;
    used_count: number;
    limit_value: number | null;
    period_start: string;
  }[];
  available_plans: Plan[];
  payments: {
    id: string;
    amount: number;
    currency: string;
    status: string;
    paid_at: string | null;
  }[];
  billing_invoices: {
    id: string;
    invoice_number: string;
    total_amount: number;
    currency: string;
    status: string;
    created_at: string;
  }[];
  gateway_configured: boolean;
};

type KriyoHRAccess = {
  enabled: boolean;
  subscription: {
    status: string;
    billing_cycle: string;
    current_period_end: string | null;
    trial_ends_at: string | null;
  } | null;
  price: {
    active: boolean;
    currency: string;
    monthly_price: number | null;
    quarterly_price: number | null;
    semi_annual_price: number | null;
    annual_price: number | null;
    plans: {
      code: string;
      name: string;
      description: string;
      max_employees: number;
      monthly_base?: number;
      included_employees?: number;
      additional_employee_price?: number;
      active: boolean;
    }[];
  } | null;
  gateway_configured: boolean;
};

const money = (paise: number | null, currency = "INR") =>
  paise == null
    ? "Custom"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(paise / 100);

export default function BillingPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<Billing | null>(null);
  const [planId, setPlanId] = useState("");
  const [cycle, setCycle] = useState("MONTHLY");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [hrAccess, setHrAccess] = useState<KriyoHRAccess | null>(null);
  const [hrCycle, setHrCycle] = useState("MONTHLY");
  const [hrPlanCode, setHrPlanCode] = useState("starter");
  const [hrEmployees, setHrEmployees] = useState("25");
  const [hrAiAddon, setHrAiAddon] = useState(false);
  const [hrBusy, setHrBusy] = useState(false);

  const hrPlan = hrAccess?.price?.plans?.find((plan) => plan.code === hrPlanCode && plan.active);
  const hrEmployeeCount = Math.max(1, Math.min(500, Number(hrEmployees) || 1));
  const hrMonthlyEstimate = hrPlan?.monthly_base != null
    ? hrPlan.monthly_base + Math.max(0, hrEmployeeCount - (hrPlan.included_employees ?? 25)) * (hrPlan.additional_employee_price ?? 0) + (hrAiAddon ? hrEmployeeCount * 2000 : 0)
    : (hrAccess?.price?.monthly_price ?? 0);

  // Billing cycle options with savings
  const billingCycles = [
    {
      value: "MONTHLY",
      label: t("Monthly"),
      months: 1,
      discount: 0,
      saveLabel: null,
    },
    {
      value: "QUARTERLY",
      label: t("Quarterly (3 months)"),
      months: 3,
      discount: 5,
      saveLabel: t("Save 5%"),
    },
    {
      value: "SEMI_ANNUAL",
      label: t("Semi-Annual (6 months)"),
      months: 6,
      discount: 10,
      saveLabel: t("Save 10%"),
    },
    {
      value: "ANNUAL",
      label: t("Annual (12 months)"),
      months: 12,
      discount: 17,
      saveLabel: t("Best value – Save 17%"),
    },
  ] as const;

  const load = useCallback(async () => {
    const response = await apiFetch("/billing/summary");
    if (!response.ok)
      throw new Error("Could not load billing. Please refresh to retry.");
    if (response.ok) {
      const value = await response.json();
      setData(value);
      setPlanId((current) => current || value.plan?.id || "");
    }
  }, []);

  useEffect(() => {
    void load()
      .catch((error) =>
        setMessage(
          error instanceof Error ? error.message : "Could not load billing.",
        ),
      )
      .finally(() => setInitialLoading(false));
  }, [load]);

  const loadHrAccess = useCallback(async () => {
    const response = await apiFetch("/hr/access");
    if (!response.ok) throw new Error("Could not load KriyoHR product status.");
    const next = (await response.json()) as KriyoHRAccess;
    setHrAccess(next);
    if (!next.price?.plans?.some((plan) => plan.code === hrPlanCode && plan.active)) {
      setHrPlanCode(next.price?.plans?.find((plan) => plan.active)?.code ?? "");
    }
  }, [hrPlanCode]);

  useEffect(() => {
    void loadHrAccess().catch(() => setHrAccess(null));
  }, [loadHrAccess]);

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, []);

  async function checkout() {
    setBusy(true);
    setMessage("");
    try {
      const orderResponse = await apiFetch("/billing/razorpay/create-order", {
        method: "POST",
        body: JSON.stringify({ plan_id: planId, billing_cycle: cycle }),
      });
      const order = await orderResponse.json();
      if (!orderResponse.ok)
        throw new Error(order.error || "Could not create payment order.");
      if (!window.Razorpay)
        throw new Error(
          "Razorpay Checkout did not load. Retry after checking your network.",
        );
      const widget = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "KriyoConnect",
        description: `${data?.available_plans.find((p) => p.id === planId)?.name || "Plan"} · ${cycle.toLowerCase()}`,
        order_id: order.order_id,
        theme: { color: "#16734A" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (result) => {
          setMessage("Payment received by checkout. Verifying with Razorpay…");
          const verify = await apiFetch("/billing/razorpay/verify-payment", {
            method: "POST",
            body: JSON.stringify(result),
          });
          const confirmation = await verify.json();
          if (!verify.ok) {
            setMessage(
              confirmation.error ||
                "Payment remains pending server verification.",
            );
            setBusy(false);
            return;
          }
          setMessage("Payment verified. Your subscription is active.");
          setBusy(false);
          void load();
        },
      });
      widget.open();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to start checkout.");
      setBusy(false);
    }
  }

  async function checkoutHr() {
    setHrBusy(true);
    setMessage("");
    try {
      const orderResponse = await apiFetch("/hr/billing/create-order", {
        method: "POST",
        body: JSON.stringify({ billing_cycle: hrCycle, plan_code: hrPlanCode, employees: Number(hrEmployees), ai_addon: hrAiAddon }),
      });
      const order = await orderResponse.json();
      if (!orderResponse.ok)
        throw new Error(
          order.error || "Could not create KriyoHR payment order.",
        );
      if (!window.Razorpay)
        throw new Error(
          "Razorpay Checkout did not load. Retry after checking your network.",
        );
      const widget = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "KriyoConnect",
        description: `KriyoHR · ${hrCycle.toLowerCase()}`,
        order_id: order.order_id,
        theme: { color: "#16734A" },
        modal: { ondismiss: () => setHrBusy(false) },
        handler: async (result) => {
          try {
            const verify = await apiFetch("/hr/billing/verify-payment", {
              method: "POST",
              body: JSON.stringify(result),
            });
            const confirmation = await verify.json();
            if (!verify.ok)
              throw new Error(
                confirmation.error ||
                  "KriyoHR payment is pending verification.",
              );
            setMessage("KriyoHR payment verified. People & HR is now active.");
            await loadHrAccess();
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "KriyoHR payment verification is pending.",
            );
          } finally {
            setHrBusy(false);
          }
        },
      });
      widget.open();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to start KriyoHR checkout.",
      );
      setHrBusy(false);
    }
  }

  const selected = data?.available_plans.find((p) => p.id === planId);
  const amount = selected
    ? cycle === "MONTHLY"
      ? selected.monthly_price
      : cycle === "QUARTERLY"
        ? selected.quarterly_price
        : cycle === "SEMI_ANNUAL"
          ? selected.semi_annual_price
          : selected.annual_price
    : null;

  const billingCycleInfo = billingCycles.find((c) => c.value === cycle);
  const monthlyEquiv =
    selected && amount
      ? Math.round(amount / (billingCycleInfo?.months || 1))
      : 0;
  const monthlyPrice = selected?.monthly_price || 0;
  const savings =
    selected && amount && monthlyPrice > 0
      ? monthlyPrice * (billingCycleInfo?.months || 1) - amount
      : 0;

  return (
    <Box component="main" className="w-full min-w-0 px-5 py-8 md:px-8">
      <Box
        component="header"
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: "12px 24px",
          minWidth: 0,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            variant="h3"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              overflowWrap: "anywhere",
            }}
          >
            {t("Billing & plan")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            {t(
              "Manage your plan, monitor monthly usage, and review billing history.",
            )}
          </Typography>
        </Box>
      </Box>

      {message && (
        <Alert
          severity="info"
          sx={{
            mt: 5,
            borderColor: "divider",
            bgcolor: "background.paper",
            p: 4,
          }}
          role="status"
        >
          <ProviderMessage message={message} />
        </Alert>
      )}

      {!data ? (
        initialLoading ? (
          <LoadingSkeleton variant="card" />
        ) : null
      ) : (
        <>
          <Box className="mt-6 grid gap-4 md:grid-cols-3">
            <MainCard variant="outlined" className="p-5">
              <Typography variant="caption" className="text-xs text-slate-500">
                {t("Current plan")}
              </Typography>
              <Typography variant="h5" className="mt-2 text-xl font-bold">
                {data.plan?.name || t("No subscription")}
              </Typography>
              <Typography
                variant="caption"
                className="mt-1 text-xs text-slate-500"
              >
                {data.subscription?.status || "—"} ·{" "}
                {data.subscription?.billing_cycle || "—"}
              </Typography>
              <Typography
                variant="caption"
                className="mt-2 text-xs text-slate-500"
              >
                {data.subscription?.trial_ends_at
                  ? t("Trial ends {value1}", {
                      value1: String(
                        new Date(
                          data.subscription.trial_ends_at,
                        ).toLocaleDateString("en-IN"),
                      ),
                    })
                  : data.subscription?.next_billing_at
                    ? t("Next billing {value1}", {
                        value1: String(
                          new Date(
                            data.subscription.next_billing_at,
                          ).toLocaleDateString("en-IN"),
                        ),
                      })
                    : ""}
              </Typography>
            </MainCard>

            <MainCard variant="outlined" className="p-5 md:col-span-2">
              <Typography variant="body2" className="font-bold">
                {t("Usage this month")}
              </Typography>
              {data.usage.map((item) => (
                <Box key={item.id} className="mt-3">
                  <Box className="flex justify-between text-xs">
                    <Typography>{item.metric.replaceAll("_", " ")}</Typography>
                    <Typography variant="body2" component="strong">
                      {item.used_count} / {item.limit_value ?? t("unlimited")}
                    </Typography>
                  </Box>
                  {item.limit_value && (
                    <Box className="mt-1 h-1.5 rounded bg-slate-100">
                      <Box
                        className="h-1.5 rounded bg-forest"
                        style={{
                          width: `${Math.min(100, (item.used_count / item.limit_value) * 100)}%`,
                        }}
                      />
                    </Box>
                  )}
                </Box>
              ))}
              {!data.usage.length && (
                <Typography
                  variant="caption"
                  className="mt-3 text-xs text-slate-500"
                >
                  {t("No usage events recorded for this billing period yet.")}
                </Typography>
              )}
            </MainCard>
          </Box>

          <MainCard variant="outlined" className="mt-5 p-5">
            <Typography variant="h6" className="font-bold">
              {t("Choose a plan")}
            </Typography>
            <Typography
              variant="caption"
              className="mt-1 text-xs text-slate-500"
            >
              {t(
                "Payment activates the selected plan only after server verification.",
              )}
            </Typography>
            <Box className="mt-4 grid gap-3 sm:grid-cols-2">
              {data.available_plans.map((plan) => (
                <Button
                  key={plan.id}
                  onClick={() => setPlanId(plan.id)}
                  variant={plan.id === planId ? "contained" : "outlined"}
                  color={plan.id === planId ? "primary" : "inherit"}
                  className="rounded-xl p-4 text-left"
                  sx={{
                    borderColor:
                      plan.id === planId ? "primary.main" : "divider",
                    textAlign: "left",
                  }}
                >
                  <Typography
                    variant="body2"
                    component="span"
                    className="font-semibold"
                  >
                    {plan.name}
                  </Typography>
                  <Typography variant="body2" className="mt-2 block text-sm">
                    {money(plan.monthly_price, plan.currency)}{" "}
                    <Typography variant="caption" className="text-slate-500">
                      / month
                    </Typography>
                  </Typography>
                  <Typography
                    variant="caption"
                    className="mt-1 block text-slate-500"
                  >
                    {plan.invoice_limit ?? t("Custom")}
                    {t(" invoices · ")}
                    {plan.user_limit ?? t("Custom")}
                    {t(" users")}
                  </Typography>
                </Button>
              ))}
            </Box>

            <Box className="mt-4 flex flex-wrap items-end gap-3">
              <Box className="text-xs font-semibold">
                {t("Billing cycle")}
                <SelectField
                  name="billing_cycle"
                  label={t("Billing cycle")}
                  value={cycle}
                  onChange={(e) =>
                    setCycle((e.target as HTMLSelectElement).value)
                  }
                  native
                  sx={{ mt: 1.5, minWidth: 180, display: "block" }}
                  options={billingCycles.map((c) => ({
                    value: c.value,
                    label: `${c.label}${c.saveLabel ? ` — ${c.saveLabel}` : ""}`,
                  }))}
                />
              </Box>
              <Box className="pb-2 text-sm font-semibold">
                {t("Due now: ")}
                {money(amount, selected?.currency)}
                {savings > 0 && (
                  <Typography variant="caption" className="ml-2 text-forest">
                    ({t("Save")} {money(savings, selected?.currency)}{" "}
                    {t("vs monthly")})
                  </Typography>
                )}
              </Box>
              <Button
                disabled={
                  !data.gateway_configured || !planId || !amount || busy
                }
                onClick={() => void checkout()}
                variant="contained"
                color="primary"
                className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy
                  ? t("Waiting for verification…")
                  : t("Continue to secure payment")}
              </Button>
              {!data.gateway_configured && (
                <Typography
                  variant="caption"
                  className="basis-full text-xs text-amber-800"
                >
                  {t(
                    "Checkout is disabled until the server has Razorpay API and webhook secrets configured.",
                  )}
                </Typography>
              )}
            </Box>

            {selected && (
              <Box className="mt-3 p-3 rounded-lg bg-slate-50 border border-line">
                <Typography
                  variant="caption"
                  className="text-xs font-semibold text-slate-700"
                >
                  {t("Price breakdown for ")}
                  {selected.name} ({billingCycleInfo?.label})
                </Typography>
                <Box className="mt-2 grid gap-1 text-xs">
                  <Box className="flex justify-between">
                    <Typography>{t("Monthly equivalent")}</Typography>
                    <Typography variant="body2" component="strong">
                      {money(monthlyEquiv, selected.currency)}/mo
                    </Typography>
                  </Box>
                  <Box className="flex justify-between">
                    <Typography>{t("Billing period")}</Typography>
                    <Typography variant="body2" component="strong">
                      {billingCycleInfo?.months} {t("months")}
                    </Typography>
                  </Box>
                  <Box className="flex justify-between text-forest">
                    <Typography>{t("Total savings vs monthly")}</Typography>
                    <Typography variant="body2" component="strong">
                      {money(savings, selected.currency)} (
                      {billingCycleInfo?.discount}%)
                    </Typography>
                  </Box>
                </Box>
              </Box>
            )}
          </MainCard>

          <Box className="mt-5 grid gap-4 md:grid-cols-2">
            <MainCard variant="outlined" className="p-5">
              <Typography variant="h6" className="font-bold">
                {t("Billing invoices")}
              </Typography>
              {data.billing_invoices.length ? (
                data.billing_invoices.map((row) => (
                  <Box
                    key={row.id}
                    className="flex justify-between border-t border-line py-3 text-xs"
                  >
                    <Typography>
                      {row.invoice_number} · {row.status}
                    </Typography>
                    <Typography variant="body2" component="strong">
                      {money(row.total_amount, row.currency)}
                    </Typography>
                  </Box>
                ))
              ) : (
                <Typography
                  variant="caption"
                  className="mt-3 text-xs text-slate-500"
                >
                  {t("No KriyoConnect billing invoices yet.")}
                </Typography>
              )}
            </MainCard>

            <MainCard variant="outlined" className="p-5">
              <Typography variant="h6" className="font-bold">
                {t("Payments")}
              </Typography>
              {data.payments.length ? (
                data.payments.map((row) => (
                  <Box
                    key={row.id}
                    className="flex justify-between border-t border-line py-3 text-xs"
                  >
                    <Typography>
                      {row.status} ·{" "}
                      {row.paid_at
                        ? new Date(row.paid_at).toLocaleDateString("en-IN")
                        : t("awaiting payment")}
                    </Typography>
                    <Typography variant="body2" component="strong">
                      {money(row.amount, row.currency)}
                    </Typography>
                  </Box>
                ))
              ) : (
                <Typography
                  variant="caption"
                  className="mt-3 text-xs text-slate-500"
                >
                  {t("No payments recorded.")}
                </Typography>
              )}
            </MainCard>
          </Box>
        </>
      )}
      {hrAccess && (
        <MainCard variant="outlined" className="mt-5 p-5">
          <Box className="flex flex-wrap items-start justify-between gap-4">
            <Box>
              <Typography variant="h6" className="font-bold">
                {t("KriyoHR · People & HR")}
              </Typography>
              <Typography
                variant="caption"
                className="mt-1 block text-slate-500"
              >
                {t(
                  "A standalone KriyoConnect product subscription. Your KriyoConnect plan and driver payroll are billed separately.",
                )}
              </Typography>
              <Typography variant="body2" className="mt-2">
                {hrAccess.subscription
                  ? `${t(hrAccess.subscription.status)} · ${t(hrAccess.subscription.billing_cycle)}`
                  : t("Not subscribed")}
              </Typography>
            </Box>
            {hrAccess.enabled ? (
              <Button component="a" href="/hr/employees" variant="contained">
                {t("Open employee directory")}
              </Button>
            ) : (
              <Box className="flex flex-wrap items-end gap-3">
                <SelectField
                  name="kriyohr_plan"
                  label={t("KriyoHR plan")}
                  value={hrPlanCode}
                  onChange={(e) => setHrPlanCode((e.target as HTMLSelectElement).value)}
                  native
                  sx={{ minWidth: 150 }}
                  options={(hrAccess.price?.plans ?? []).filter((plan) => plan.active).map((plan) => ({ value: plan.code, label: plan.name }))}
                />
                <TextField
                  name="kriyohr_employees"
                  label={t("Employees (1–500)")}
                  type="number"
                  value={hrEmployees}
                  onChange={(e) => setHrEmployees(e.target.value)}
                  inputProps={{ min: 1, max: 500 }}
                  sx={{ width: 140 }}
                />
                <SelectField
                  name="kriyohr_billing_cycle"
                  label={t("KriyoHR billing cycle")}
                  value={hrCycle}
                  onChange={(e) =>
                    setHrCycle((e.target as HTMLSelectElement).value)
                  }
                  native
                  sx={{ minWidth: 190 }}
                  options={billingCycles.map((c) => ({
                    value: c.value,
                    label: c.label,
                  }))}
                />
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" checked={hrAiAddon} onChange={(e) => setHrAiAddon(e.target.checked)} />
                  {t("AI and voice add-on (+₹20/employee/month)")}
                </label>
                <Typography variant="body2" className="pb-2 font-semibold">
                  {money(hrMonthlyEstimate * (hrCycle === "ANNUAL" ? 10 : hrCycle === "SEMI_ANNUAL" ? 6 : hrCycle === "QUARTERLY" ? 3 : 1), hrAccess.price?.currency)}
                </Typography>
                <Button
                  variant="contained"
                  disabled={
                    !hrAccess.price?.active ||
                    !hrAccess.gateway_configured ||
                    !hrPlan ||
                    hrBusy
                  }
                  onClick={() => void checkoutHr()}
                >
                  {hrBusy
                    ? t("Waiting for verification…")
                    : t("Subscribe to KriyoHR")}
                </Button>
              </Box>
            )}
          </Box>
          {!hrAccess.price?.active && (
            <Typography variant="caption" className="mt-3 block text-amber-800">
              {t("KriyoHR pricing is not yet configured by Super Admin.")}
            </Typography>
          )}
          {hrPlan && <Typography variant="caption" className="mt-2 block text-slate-500">{hrPlan.description}. Annual billing is charged for 10 months. Prices exclude GST; AI usage is limited.</Typography>}
        </MainCard>
      )}
    </Box>
  );
}
