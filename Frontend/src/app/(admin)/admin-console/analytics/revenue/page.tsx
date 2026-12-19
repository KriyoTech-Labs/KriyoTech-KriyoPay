"use client";
import React, { useCallback, useEffect, useState } from "react";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { ContentSkeleton } from "@/components/content-skeleton";
import {
  UiAlert,
  UiBox,
  UiButton,
  UiH1,
  UiH2,
  UiLabel,
  UiSection,
  UiSelect,
  UiSmall,
  UiSpan,
  UiStrong,
  UiTable,
  UiTableHead,
  UiTableBody,
  UiTableRow,
  UiTh,
  UiTd,
  UiText,
} from "@/components/admin/admin-ui";
import { apiFetch } from "@/lib/api";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Plus,
  RefreshCw,
  Calendar,
  BarChart3,
  AlertTriangle,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

const money = (paise: number | null | undefined, currency = "INR") =>
  paise == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(paise / 100);
const moneyShort = (paise: number | null | undefined) => {
  if (!paise) return "—";
  const crores = paise / 10000000;
  if (crores >= 1) return `₹${crores.toFixed(1)}Cr`;
  const lakhs = paise / 100000;
  if (lakhs >= 1) return `₹${lakhs.toFixed(1)}L`;
  return `₹${(paise / 100).toLocaleString()}`;
};
const pct = (val: number | null | undefined) =>
  val == null ? "—" : `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`;
const pctColor = (val: number | null | undefined) =>
  val == null
    ? "text-slate-500"
    : val > 0
      ? "text-emerald-600"
      : val < 0
        ? "text-rose-600"
        : "text-slate-500";

interface OverviewData {
  mrr_paise: number;
  arr_paise: number;
  this_month_cash_paise: number;
  last_month_cash_paise: number;
  cash_growth_pct: number;
  new_mrr_paise: number;
  churned_mrr_paise: number;
  expansion_mrr_paise: number;
  net_new_mrr_paise: number;
  active_companies: number;
  trial_companies: number;
  past_due_companies: number;
  arpc_paise: number;
  nrr_pct: number;
}

interface MRRTrendData {
  month: string;
  mrr_paise: number;
  new_mrr_paise: number;
  churned_mrr_paise: number;
  net_new_mrr_paise: number;
}

interface ChurnData {
  monthly_churn: Array<{
    month: string;
    start_companies: number;
    churned: number;
    churn_rate_pct: number;
  }>;
  cohorts: Array<{
    cohort_month: string;
    total_companies: number;
    active_after_1m: number;
    retention_pct: number;
  }>;
}

interface ExpansionData {
  vehicle_growth: Array<{
    month: string;
    vehicles_added: number;
    estimated_mrr_paise: number;
  }>;
  total_vehicles: number;
}

interface PlanDistributionData {
  by_plan: Record<string, { companies: number; mrr_paise: number }>;
  by_billing_cycle: Record<string, { companies: number; mrr_paise: number }>;
}

interface TopCompaniesData {
  top_by_mrr: Array<{
    id: string;
    name: string;
    workspace_key: string;
    plan: string;
    mrr_paise: number;
    vehicles: number;
    billing_cycle: string;
  }>;
  total_active: number;
}

interface PaymentHealthData {
  monthly: Array<{
    month: string;
    total: number;
    paid: number;
    failed: number;
    pending: number;
    success_rate_pct: number;
  }>;
  overdue_invoices: number;
}

const COLORS = [
  "#16734A",
  "#3B82F6",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#84CC16",
];

export default function RevenueAnalyticsPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [timeRange, setTimeRange] = useState("12");

  // Data states
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [mrrTrend, setMrrTrend] = useState<MRRTrendData[]>([]);
  const [churnData, setChurnData] = useState<ChurnData | null>(null);
  const [expansionData, setExpansionData] = useState<ExpansionData | null>(
    null,
  );
  const [planDistribution, setPlanDistribution] =
    useState<PlanDistributionData | null>(null);
  const [topCompanies, setTopCompanies] = useState<TopCompaniesData | null>(
    null,
  );
  const [paymentHealth, setPaymentHealth] = useState<PaymentHealthData | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const [
        overviewRes,
        mrrTrendRes,
        churnRes,
        expansionRes,
        planDistRes,
        topCompRes,
        paymentRes,
      ] = await Promise.all([
        apiFetch(`/admin/analytics/revenue/overview`),
        apiFetch(`/admin/analytics/revenue/mrr-trend?months=${timeRange}`),
        apiFetch(`/admin/analytics/revenue/churn?months=${timeRange}`),
        apiFetch(`/admin/analytics/revenue/expansion?months=${timeRange}`),
        apiFetch(`/admin/analytics/revenue/plan-distribution`),
        apiFetch(`/admin/analytics/revenue/top-companies?limit=10`),
        apiFetch(`/admin/analytics/revenue/payment-health?months=${timeRange}`),
      ]);

      if (!overviewRes.ok) throw new Error("Failed to load overview");
      if (!mrrTrendRes.ok) throw new Error("Failed to load MRR trend");
      if (!churnRes.ok) throw new Error("Failed to load churn data");
      if (!expansionRes.ok) throw new Error("Failed to load expansion data");
      if (!planDistRes.ok) throw new Error("Failed to load plan distribution");
      if (!topCompRes.ok) throw new Error("Failed to load top companies");
      if (!paymentRes.ok) throw new Error("Failed to load payment health");

      setOverview(await overviewRes.json());
      setMrrTrend(await mrrTrendRes.json());
      setChurnData(await churnRes.json());
      setExpansionData(await expansionRes.json());
      setPlanDistribution(await planDistRes.json());
      setTopCompanies(await topCompRes.json());
      setPaymentHealth(await paymentRes.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load analytics",
      );
    } finally {
      setLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    void load();
  }, [load]);

  const MetricCard = ({
    label,
    value,
    change,
    changeLabel,
    icon: Icon,
    color = "text-forest",
    bg = "bg-mint",
  }: {
    label: string;
    value: string;
    change?: string;
    changeLabel?: string;
    icon: React.ElementType;
    color?: string;
    bg?: string;
  }) => (
    <UiBox className="rounded-xl border border-line bg-white p-5">
      <UiBox className="flex items-center justify-between">
        <UiBox>
          <UiText className="text-xs text-slate-500">{label}</UiText>
          <UiH2 className="mt-1 text-2xl font-bold">{value}</UiH2>
        </UiBox>
        <UiBox className={`rounded-xl ${bg} p-3`}>
          <Icon size={24} className={color} />
        </UiBox>
      </UiBox>
      {change && (
        <UiBox className="mt-3 flex items-center gap-1.5">
          <UiSpan
            className={`text-sm font-semibold ${pctColor(parseFloat(change))}`}
          >
            {change}
          </UiSpan>
          {changeLabel && (
            <UiSmall className="text-slate-500">{changeLabel}</UiSmall>
          )}
        </UiBox>
      )}
    </UiBox>
  );

  if (loading)
    return (
      <ContentSkeleton variant="cards" label={t("Loading revenue analytics")} />
    );

  return (
    <UiBox className="mx-auto w-full max-w-[1600px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Super Admin")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("Revenue Analytics")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "Track MRR, churn, expansion, and payment health. All amounts in INR paise converted to readable format.",
            )}
          </UiText>
        </UiBox>
        <UiBox className="flex items-center gap-2">
          <UiLabel className="text-xs font-semibold">
            {t("Time Range")}
            <UiSelect
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="mt-1.5 min-h-10 w-[160px] rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="6">{t("6 months")}</option>
              <option value="12">{t("12 months")}</option>
              <option value="24">{t("24 months")}</option>
            </UiSelect>
          </UiLabel>
          <UiButton className="border px-3 py-2" onClick={load}>
            <RefreshCw size={16} className="mr-1" /> {t("Refresh")}
          </UiButton>
        </UiBox>
      </UiBox>

      {message && (
        <UiAlert
          role="alert"
          className="mt-4 border-rose-200 bg-rose-50 text-sm text-rose-800"
        >
          <ProviderMessage message={message} />
        </UiAlert>
      )}

      {/* Key Metrics Row */}
      <UiSection className="mt-6" aria-label="Key Metrics">
        <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <MetricCard
            label={t("MRR")}
            value={moneyShort(overview?.mrr_paise)}
            change={overview?.cash_growth_pct?.toString()}
            changeLabel={t("vs last month cash")}
            icon={DollarSign}
            color="text-forest"
            bg="bg-mint"
          />
          <MetricCard
            label={t("ARR")}
            value={moneyShort(overview?.arr_paise)}
            icon={TrendingUp}
            color="text-blue-600"
            bg="bg-blue-50"
          />
          <MetricCard
            label={t("Net New MRR")}
            value={moneyShort(overview?.net_new_mrr_paise)}
            change={
              overview?.net_new_mrr_paise && overview?.mrr_paise
                ? (
                    (overview.net_new_mrr_paise / overview.mrr_paise) *
                    100
                  ).toFixed(1)
                : undefined
            }
            changeLabel={t("MoM growth")}
            icon={ArrowUpRight}
            color="text-emerald-600"
            bg="bg-emerald-50"
          />
          <MetricCard
            label={t("New MRR")}
            value={moneyShort(overview?.new_mrr_paise)}
            icon={Plus}
            color="text-emerald-600"
            bg="bg-emerald-50"
          />
          <MetricCard
            label={t("Churned MRR")}
            value={moneyShort(overview?.churned_mrr_paise)}
            change={
              overview?.churned_mrr_paise && overview?.mrr_paise
                ? `-${((overview.churned_mrr_paise / overview.mrr_paise) * 100).toFixed(1)}%`
                : undefined
            }
            changeLabel={t("churn rate")}
            icon={Minus}
            color="text-rose-600"
            bg="bg-rose-50"
          />
          <MetricCard
            label={t("NRR")}
            value={overview?.nrr_pct ? `${overview.nrr_pct}%` : "—"}
            icon={Activity}
            color="text-purple-600"
            bg="bg-purple-50"
          />
        </UiBox>

        <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-4">
          <MetricCard
            label={t("Active Companies")}
            value={overview?.active_companies?.toString() ?? "0"}
            icon={Users}
            color="text-blue-600"
            bg="bg-blue-50"
          />
          <MetricCard
            label={t("Trial")}
            value={overview?.trial_companies?.toString() ?? "0"}
            icon={Activity}
            color="text-blue-600"
            bg="bg-blue-50"
          />
          <MetricCard
            label={t("Past Due")}
            value={overview?.past_due_companies?.toString() ?? "0"}
            icon={AlertTriangle}
            color="text-amber-600"
            bg="bg-amber-50"
          />
          <MetricCard
            label={t("ARPC")}
            value={moneyShort(overview?.arpc_paise)}
            icon={DollarSign}
            color="text-forest"
            bg="bg-mint"
          />
        </UiBox>
      </UiSection>

      {/* MRR Trend Chart */}
      <UiSection className="mt-6" aria-label="MRR Trend">
        <UiH2 className="font-bold">{t("MRR Trend")}</UiH2>
        <UiText className="mt-1 text-xs text-slate-500">
          {t(
            "Monthly recurring revenue with new, churned, and net new breakdown",
          )}
        </UiText>
        <div className="mt-4 h-[350px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={mrrTrend}
              margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorMrr" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#16734A" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#16734A" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorNew" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorChurned" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#EF4444" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E2E8F0"
              />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={moneyShort}
              />
              <Tooltip
                formatter={(value) => [
                  money(typeof value === "number" ? value : undefined),
                  "MRR",
                ]}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="mrr_paise"
                stroke="#16734A"
                fillOpacity={1}
                fill="url(#colorMrr)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="new_mrr_paise"
                stroke="#3B82F6"
                fillOpacity={1}
                fill="url(#colorNew)"
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
              <Area
                type="monotone"
                dataKey="churned_mrr_paise"
                stroke="#EF4444"
                fillOpacity={1}
                fill="url(#colorChurned)"
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
              <Area
                type="monotone"
                dataKey="net_new_mrr_paise"
                stroke="#8B5CF6"
                fillOpacity={1}
                fill="url(#colorNet)"
                strokeWidth={2}
                strokeDasharray="8 4"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex justify-center gap-4 text-sm text-slate-600">
          <div className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-600" /> MRR
          </div>
          <div className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-blue-600" /> New MRR
          </div>
          <div className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-rose-600" /> Churned MRR
          </div>
          <div className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-purple-600" /> Net New
          </div>
        </div>
      </UiSection>

      {/* Churn & Retention */}
      <UiSection className="mt-6" aria-label="Churn & Retention">
        <UiBox className="flex items-end justify-between gap-4">
          <UiBox>
            <UiH2 className="font-bold">{t("Churn Analysis")}</UiH2>
            <UiText className="mt-1 text-xs text-slate-500">
              {t("Monthly churn rate and cohort retention")}
            </UiText>
          </UiBox>
        </UiBox>
        <UiBox className="mt-4 grid gap-6 lg:grid-cols-2">
          {/* Monthly Churn Rate Chart */}
          <UiBox className="rounded-xl border border-line bg-white p-5">
            <UiH2 className="font-bold mb-3">{t("Monthly Churn Rate")}</UiH2>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={churnData?.monthly_churn ?? []}
                  layout="vertical"
                  margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E2E8F0"
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `${v.toFixed(2)}%`}
                  />
                  <YAxis
                    dataKey="month"
                    type="category"
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickLine={false}
                    axisLine={false}
                    width={80}
                  />
                  <Tooltip
                    formatter={(value) => [
                      typeof value === "number" ? `${value.toFixed(2)}%` : "—",
                      "Churn Rate",
                    ]}
                  />
                  <Bar
                    dataKey="churn_rate"
                    fill="#EF4444"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </UiBox>

          {/* Cohort Retention Chart */}
          <UiBox className="rounded-xl border border-line bg-white p-5">
            <UiH2 className="font-bold mb-3">
              {t("Cohort Retention (1 Month)")}
            </UiH2>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={churnData?.cohorts ?? []}
                  layout="vertical"
                  margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E2E8F0"
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `${v}%`}
                  />
                  <YAxis
                    dataKey="cohort_month"
                    type="category"
                    tick={{ fontSize: 10, fill: "#64748B" }}
                    tickLine={false}
                    axisLine={false}
                    width={80}
                  />
                  <Tooltip
                    formatter={(value) => [
                      typeof value === "number" ? `${value.toFixed(1)}%` : "—",
                      "Retention",
                    ]}
                  />
                  <Bar
                    dataKey="retention"
                    fill="#3B82F6"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </UiBox>
        </UiBox>
      </UiSection>

      {/* Expansion Revenue */}
      <UiSection className="mt-6" aria-label="Expansion Revenue">
        <UiH2 className="font-bold">{t("Expansion Revenue")}</UiH2>
        <UiText className="mt-1 text-xs text-slate-500">
          {t("Vehicle growth and estimated MRR from new vehicles")}
        </UiText>
        <div className="mt-4 h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={expansionData?.vehicle_growth ?? []}
              margin={{ top: 10, right: 60, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E2E8F0"
              />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => v.toString()}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={moneyShort}
              />
              <Tooltip
                formatter={(value, name) => {
                  if (typeof value !== "number") return "—";
                  return name === "Est. MRR"
                    ? moneyShort(value)
                    : value.toLocaleString("en-IN");
                }}
              />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="vehicles_added"
                fill="#16734A"
                radius={[0, 4, 4, 0]}
                name="Vehicles Added"
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="estimated_mrr_paise"
                stroke="#8B5CF6"
                strokeWidth={2}
                dot={false}
                name="Est. MRR"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <UiText className="mt-2 text-xs text-slate-500">
          {t("Total active vehicles: ")}
          {expansionData?.total_vehicles?.toLocaleString()}
        </UiText>
      </UiSection>

      {/* Plan Distribution */}
      <UiSection className="mt-6" aria-label="Plan Distribution">
        <UiBox className="grid gap-6 lg:grid-cols-2">
          <UiBox className="rounded-xl border border-line bg-white p-5">
            <UiH2 className="font-bold mb-4">{t("Revenue by Plan")}</UiH2>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={Object.entries(planDistribution?.by_plan ?? {}).map(
                      ([name, data], i) => ({
                        name,
                        value: data.mrr_paise,
                        fill: COLORS[i % COLORS.length],
                      }),
                    )}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    label={({ name, percent }) =>
                      `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                    }
                    labelLine={false}
                  >
                    {Object.entries(planDistribution?.by_plan ?? {}).map(
                      (_, i) => (
                        <Cell
                          key={`cell-${i}`}
                          fill={COLORS[i % COLORS.length]}
                        />
                      ),
                    )}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [
                      moneyShort(typeof value === "number" ? value : undefined),
                      "MRR",
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {Object.entries(planDistribution?.by_plan ?? {}).map(
                ([name, data], i) => (
                  <div
                    key={name}
                    className="flex items-center gap-1.5 text-sm text-slate-600"
                  >
                    <span
                      className="w-3 h-3 rounded"
                      style={{ backgroundColor: COLORS[i % COLORS.length] }}
                    />
                    {name}
                  </div>
                ),
              )}
            </div>
          </UiBox>

          <UiBox className="rounded-xl border border-line bg-white p-5">
            <UiH2 className="font-bold mb-4">
              {t("Revenue by Billing Cycle")}
            </UiH2>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={Object.entries(
                      planDistribution?.by_billing_cycle ?? {},
                    ).map(([name, data], i) => ({
                      name,
                      value: data.mrr_paise,
                      fill: COLORS[i % COLORS.length],
                    }))}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    label={({ name, percent }) =>
                      `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                    }
                    labelLine={false}
                  >
                    {Object.entries(
                      planDistribution?.by_billing_cycle ?? {},
                    ).map((_, i) => (
                      <Cell
                        key={`cell-${i}`}
                        fill={COLORS[i % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [
                      moneyShort(typeof value === "number" ? value : undefined),
                      "MRR",
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {Object.entries(planDistribution?.by_billing_cycle ?? {}).map(
                ([name, data], i) => (
                  <div
                    key={name}
                    className="flex items-center gap-1.5 text-sm text-slate-600"
                  >
                    <span
                      className="w-3 h-3 rounded"
                      style={{ backgroundColor: COLORS[i % COLORS.length] }}
                    />
                    {name}
                  </div>
                ),
              )}
            </div>
          </UiBox>
        </UiBox>
      </UiSection>

      {/* Top Companies */}
      <UiSection className="mt-6" aria-label="Top Companies">
        <UiH2 className="font-bold">{t("Top Companies by MRR")}</UiH2>
        <div className="overflow-x-auto">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="text-left">{t("Company")}</UiTh>
                <UiTh className="text-center">{t("Plan")}</UiTh>
                <UiTh className="text-right">{t("MRR")}</UiTh>
                <UiTh className="text-center">{t("Vehicles")}</UiTh>
                <UiTh className="text-center">{t("Cycle")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {topCompanies?.top_by_mrr.slice(0, 10).map((company, i) => (
                <UiTableRow key={company.id} className="hover:bg-slate-50/50">
                  <UiTd className="font-medium">
                    {i + 1}. {company.name}
                  </UiTd>
                  <UiTd className="text-center">
                    <UiSpan
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${company.plan === "Enterprise" ? "bg-purple-100 text-purple-800" : company.plan === "Business" ? "bg-blue-100 text-blue-800" : company.plan === "Professional" ? "bg-emerald-100 text-emerald-800" : company.plan === "Starter" ? "bg-forest bg-mint text-forest" : "bg-slate-100 text-slate-600"}`}
                    >
                      {company.plan}
                    </UiSpan>
                  </UiTd>
                  <UiTd className="text-right font-mono tabular-nums">
                    {money(company.mrr_paise)}
                  </UiTd>
                  <UiTd className="text-center">{company.vehicles}</UiTd>
                  <UiTd className="text-center text-xs text-slate-500">
                    {company.billing_cycle}
                  </UiTd>
                </UiTableRow>
              ))}
            </UiTableBody>
          </UiTable>
        </div>
      </UiSection>

      {/* Payment Health */}
      <UiSection className="mt-6" aria-label="Payment Health">
        <UiH2 className="font-bold">{t("Payment Health")}</UiH2>
        <UiText className="mt-1 text-xs text-slate-500">
          {t("Monthly payment success rates and overdue invoices")}
        </UiText>
        <div className="mt-4 h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={paymentHealth?.monthly ?? []}
              layout="vertical"
              margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E2E8F0"
              />
              <XAxis
                type="number"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `${v}%`}
              />
              <YAxis
                dataKey="month"
                type="category"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false}
                axisLine={false}
                width={80}
              />
              <Tooltip
                formatter={(value) => [
                  typeof value === "number" ? `${value.toFixed(1)}%` : "—",
                  "Success Rate",
                ]}
              />
              <Bar
                dataKey="success_rate_pct"
                fill="#16734A"
                radius={[0, 4, 4, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <UiBox className="mt-4 grid gap-4 sm:grid-cols-3">
          <UiBox className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <UiText className="text-xs text-rose-700">
              {t("Overdue Invoices")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-rose-700">
              {paymentHealth?.overdue_invoices ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <UiText className="text-xs text-amber-700">
              {t("Avg Success Rate")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-amber-700">
              {paymentHealth?.monthly?.length
                ? (
                    paymentHealth.monthly.reduce(
                      (a, b) => a + b.success_rate_pct,
                      0,
                    ) / paymentHealth.monthly.length
                  ).toFixed(1) + "%"
                : "—"}
            </UiH2>
          </UiBox>
        </UiBox>
      </UiSection>
    </UiBox>
  );
}
