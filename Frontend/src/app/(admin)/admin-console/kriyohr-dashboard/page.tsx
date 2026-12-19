"use client";
import React, { useCallback, useEffect, useState } from "react";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage, translateLabel } from "@/components/language-provider";
import { ContentSkeleton } from "@/components/content-skeleton";
import {
  UiAlert,
  UiBox,
  UiButton,
  UiH1,
  UiH2,
  UiInput,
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
  Search,
  ChevronUp,
  ChevronDown,
  CheckCircle,
  XCircle,
  Eye,
  Activity,
  Download,
  RotateCcw,
  CreditCard,
  FileText,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

type KriyoHRSubscription = {
  id: string;
  status: string;
  plan_code: string;
  plan_name: string | null;
  employee_limit: number | null;
  billing_cycle: string;
  currency: string;
  price_amount_paise: number | null;
  mrr_paise: number;
  starts_at: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  next_billing_at: string | null;
};

type Financial = {
  total_collected_paise: number;
  failed_payments: number;
  last_payment_date: string | null;
  paid_payments_count: number;
};

type Payment = {
  id: string;
  amount_paise: number;
  currency: string;
  status: string;
  payment_method: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  offline_reference: string;
  billing_cycle: string;
  plan_code: string;
  plan_name: string;
  employee_limit: number | null;
  price_revision: number | null;
  created_at: string;
  paid_at: string | null;
  failure_reason: string;
};

type Company = {
  id: string;
  tenant_id: string;
  company_name: string;
  workspace_key: string;
  created_at: string;
  kriyohr_subscription: KriyoHRSubscription;
  financial: Financial;
  granted_by: string | null;
  grant_reason: string;
};

type DashboardResponse = {
  results: Company[];
  page: number;
  pages: number;
  total: number;
  summary: {
    total_companies: number;
    active: number;
    trial: number;
    past_due: number;
    suspended: number;
    cancelled: number;
    onboarding: number;
    this_month_collected_paise: number;
    total_mrr_paise: number;
  };
};

// Helper functions
const safeNum = (val: number | null | undefined): number => val ?? 0;
const safeStr = (val: string | null | undefined): string => val ?? "—";

const money = (paise: number | null | undefined, currency = "INR") =>
  paise == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(paise / 100);

const statusColor = (status: string) => {
  const variants: Record<string, string> = {
    ACTIVE: "bg-emerald-100 text-emerald-800",
    TRIAL: "bg-blue-100 text-blue-800",
    PAST_DUE: "bg-amber-100 text-amber-800",
    GRACE_PERIOD: "bg-orange-100 text-orange-800",
    SUSPENDED: "bg-rose-100 text-rose-800",
    CANCELLED: "bg-slate-100 text-slate-600",
    EXPIRED: "bg-slate-100 text-slate-600",
    ONBOARDING: "bg-purple-100 text-purple-800",
  };
  return variants[status] || "bg-slate-100 text-slate-600";
};

const statusLabel = (status: string) => {
  const labels: Record<string, string> = {
    ACTIVE: "Active",
    TRIAL: "Trial",
    PAST_DUE: "Past Due",
    GRACE_PERIOD: "Grace Period",
    SUSPENDED: "Suspended",
    CANCELLED: "Cancelled",
    EXPIRED: "Expired",
    ONBOARDING: "Onboarding",
  };
  return labels[status] || status;
};

const billingCycleLabel = (cycle: string) => {
  const labels: Record<string, string> = {
    MONTHLY: "Monthly",
    QUARTERLY: "Quarterly",
    SEMI_ANNUAL: "Semi-Annual",
    ANNUAL: "Annual",
  };
  return labels[cycle] || cycle;
};

export default function KriyoHRDashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [dateFrom, setDateFrom] = useState(""); // Subscription start date from
  const [dateTo, setDateTo] = useState(""); // Subscription start date to
  const [sortBy, setSortBy] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Detail dialog
  const [detailCompany, setDetailCompany] = useState<Company | null>(null);

  // Payment history
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (statusFilter) params.set("status", statusFilter);
      if (planFilter) params.set("plan", planFilter);
      if (dateFrom) params.set("created_from", dateFrom);
      if (dateTo) params.set("created_to", dateTo);
      params.set("sort", sortBy);
      params.set("page", page.toString());
      params.set("page_size", pageSize.toString());

      const response = await apiFetch(
        `/admin/analytics/kriyohr/dashboard?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load KriyoHR dashboard");
      setData(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load KriyoHR dashboard",
      );
    } finally {
      setLoading(false);
    }
  }, [
    search,
    statusFilter,
    planFilter,
    dateFrom,
    dateTo,
    sortBy,
    page,
    pageSize,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  // Fetch payment history for a subscription
  const fetchPayments = useCallback(async (subscriptionId: string) => {
    setPaymentsLoading(true);
    try {
      const response = await apiFetch(
        `/admin/analytics/kriyohr/subscriptions/${subscriptionId}/payments`,
      );
      if (!response.ok) throw new Error("Failed to load payment history");
      const data = await response.json();
      setPayments(data.results || []);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load payment history",
      );
      setPayments([]);
    } finally {
      setPaymentsLoading(false);
    }
  }, []);

  // CSV Export
  const exportCSV = useCallback(async () => {
    setMessage("");
    try {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (statusFilter) params.set("status", statusFilter);
      if (planFilter) params.set("plan", planFilter);
      if (dateFrom) params.set("created_from", dateFrom);
      if (dateTo) params.set("created_to", dateTo);
      params.set("sort", sortBy);
      params.set("page", "1");
      params.set("page_size", "1000"); // Export all

      const response = await apiFetch(
        `/admin/analytics/kriyohr/dashboard?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to export data");
      const data = await response.json();

      const rows = data.results.map((company: Company) => {
        const sub = company.kriyohr_subscription;
        const fin = company.financial;
        return [
          company.company_name,
          company.workspace_key,
          sub.plan_name || sub.plan_code || "—",
          statusLabel(sub.status),
          billingCycleLabel(sub.billing_cycle),
          money(sub.mrr_paise),
          money(fin.total_collected_paise),
          fin.paid_payments_count,
          fin.failed_payments,
          fin.last_payment_date
            ? new Date(fin.last_payment_date).toLocaleDateString("en-IN")
            : "—",
          sub.trial_ends_at
            ? new Date(sub.trial_ends_at).toLocaleDateString("en-IN")
            : "—",
          company.granted_by || "—",
          company.grant_reason || "—",
        ];
      });

      const headers = [
        "Company",
        "Workspace",
        "Plan",
        "Status",
        "Billing Cycle",
        "MRR",
        "Total Collected",
        "Paid Payments",
        "Failed Payments",
        "Last Payment",
        "Trial Ends",
        "Granted By",
        "Grant Reason",
      ];

      const csvContent = [
        headers.join(","),
        ...rows.map((row: string[]) =>
          row.map((cell: string) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
        ),
      ].join("\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `kriyohr-dashboard-${new Date().toISOString().split("T")[0]}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);

      setMessage("CSV exported successfully");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Failed to export CSV",
      );
    }
  }, [search, statusFilter, planFilter, dateFrom, dateTo, sortBy]);

  const statuses = [
    ["ACTIVE", "Active"],
    ["TRIAL", "Trial"],
    ["PAST_DUE", "Past Due"],
    ["GRACE_PERIOD", "Grace Period"],
    ["SUSPENDED", "Suspended"],
    ["CANCELLED", "Cancelled"],
    ["EXPIRED", "Expired"],
    ["ONBOARDING", "Onboarding"],
  ];

  if (loading)
    return (
      <ContentSkeleton
        variant="table"
        rows={5}
        label={t("Loading KriyoHR dashboard")}
      />
    );

  return (
    <UiBox className="mx-auto w-full max-w-[1600px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Super Admin")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("KriyoHR (HRMS) Dashboard")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "View all HRMS client companies, their subscription status, collected revenue, and payment history.",
            )}
          </UiText>
        </UiBox>
        <UiBox className="flex items-center gap-2">
          <UiButton
            className="border px-3 py-2"
            onClick={() => {
              setSearch("");
              setStatusFilter("");
              setPlanFilter("");
              setDateFrom("");
              setDateTo("");
              setSortBy("-created_at");
              setPage(1);
            }}
          >
            <RotateCcw size={16} /> {t("Reset filters")}
          </UiButton>
          <UiButton onClick={exportCSV}>
            <Download size={16} /> {t("Export CSV")}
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

      {/* Summary Cards */}
      <UiSection className="mt-6" aria-label="Summary">
        <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-7">
          <UiBox className="rounded-xl border border-line bg-white p-4">
            <UiText className="text-xs text-slate-500">
              {t("Total HRMS Clients")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold">
              {data?.summary.total_companies ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <UiText className="text-xs text-emerald-700">
              {t("Active Paid")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-emerald-700">
              {data?.summary.active ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <UiText className="text-xs text-blue-700">{t("Trial")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-blue-700">
              {data?.summary.trial ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <UiText className="text-xs text-amber-700">{t("Past Due")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-amber-700">
              {data?.summary.past_due ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <UiText className="text-xs text-rose-700">{t("Suspended")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-rose-700">
              {data?.summary.suspended ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-forest bg-mint p-4">
            <UiText className="text-xs text-forest">
              {t("Collected This Month")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-forest">
              {money(data?.summary.this_month_collected_paise)}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-violet-200 bg-violet-50 p-4">
            <UiText className="text-xs text-violet-700">
              {t("Total MRR")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-violet-700">
              {money(data?.summary.total_mrr_paise)}
            </UiH2>
          </UiBox>
        </UiBox>
      </UiSection>

      {/* Filters */}
      <UiSection className="mt-6" aria-label="Filters">
        <UiBox className="flex flex-wrap items-end gap-3">
          <UiLabel className="flex-1 min-w-[200px] text-xs font-semibold">
            {t("Search")}
            <UiInput
              placeholder={t("Company name or workspace")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
            />
          </UiLabel>
          <UiLabel className="min-w-[160px] text-xs font-semibold">
            {t("Subscription Status")}
            <UiSelect
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">{t("All statuses")}</option>
              {statuses.map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </UiSelect>
          </UiLabel>
          <UiLabel className="min-w-[160px] text-xs font-semibold">
            {t("Plan")}
            <UiSelect
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">{t("All plans")}</option>
              <option value="trail">{t("Trail (5 employees)")}</option>
              <option value="standard">{t("Standard (50 employees)")}</option>
              <option value="growth">{t("Growth (200 employees)")}</option>
              <option value="enterprise">
                {t("Enterprise (9999 employees)")}
              </option>
            </UiSelect>
          </UiLabel>
          <UiLabel className="min-w-[160px] text-xs font-semibold">
            {t("Subscribed From")}
            <UiInput
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            />
          </UiLabel>
          <UiLabel className="min-w-[160px] text-xs font-semibold">
            {t("Subscribed To")}
            <UiInput
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            />
          </UiLabel>
          <UiLabel className="min-w-[180px] text-xs font-semibold">
            {t("Sort")}
            <UiSelect
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="-created_at">{t("Newest first")}</option>
              <option value="created_at">{t("Oldest first")}</option>
              <option value="-total_collected">
                {t("Collected: High to low")}
              </option>
              <option value="total_collected">
                {t("Collected: Low to high")}
              </option>
              <option value="-mrr">{t("MRR: High to low")}</option>
              <option value="mrr">{t("MRR: Low to high")}</option>
              <option value="-last_payment">
                {t("Last Payment: Recent first")}
              </option>
              <option value="last_payment">
                {t("Last Payment: Oldest first")}
              </option>
            </UiSelect>
          </UiLabel>
          <UiLabel className="min-w-[100px] text-xs font-semibold">
            {t("Page size")}
            <UiSelect
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </UiSelect>
          </UiLabel>
        </UiBox>
      </UiSection>

      {/* Companies Table */}
      <UiSection className="mt-6" aria-label="KriyoHR Companies">
        <div className="overflow-x-auto">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="w-[40px]"></UiTh>
                <UiTh className="text-left">{t("Company")}</UiTh>
                <UiTh className="text-center">{t("Workspace")}</UiTh>
                <UiTh className="text-center">{t("Plan")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-center">{t("Billing Cycle")}</UiTh>
                <UiTh className="text-right">{t("MRR")}</UiTh>
                <UiTh className="text-right">{t("Total Collected")}</UiTh>
                <UiTh className="text-center">{t("Payments")}</UiTh>
                <UiTh className="text-center">{t("Last Payment")}</UiTh>
                <UiTh className="text-center">{t("Trial Ends")}</UiTh>
                <UiTh className="w-[60px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {data?.results.length ? (
                data.results.map((company) => {
                  const sub = company.kriyohr_subscription;
                  const fin = company.financial;
                  return (
                    <UiTableRow
                      key={company.id}
                      className="hover:bg-slate-50/50"
                    >
                      <UiTd className="w-[40px]">
                        <button
                          onClick={() => {
                            setDetailCompany(company);
                            fetchPayments(company.kriyohr_subscription.id);
                          }}
                          className="p-1 rounded hover:bg-slate-100"
                          aria-label={t("View details")}
                        >
                          <Eye
                            size={16}
                            className="text-slate-400 hover:text-forest"
                          />
                        </button>
                      </UiTd>
                      <UiTd className="font-medium">
                        {company.company_name}
                      </UiTd>
                      <UiTd className="text-center text-slate-600 text-sm font-mono">
                        {company.workspace_key}
                      </UiTd>
                      <UiTd className="text-center">
                        {sub.plan_name ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-100 text-violet-800">
                            {sub.plan_name}
                          </UiSpan>
                        ) : sub.plan_code ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                            {sub.plan_code}
                          </UiSpan>
                        ) : (
                          <UiSpan className="text-xs text-slate-400">—</UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-center">
                        <UiSpan
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusColor(sub.status)}`}
                        >
                          {statusLabel(sub.status)}
                        </UiSpan>
                      </UiTd>
                      <UiTd className="text-center text-xs text-slate-600">
                        {billingCycleLabel(sub.billing_cycle)}
                      </UiTd>
                      <UiTd className="text-right font-mono tabular-nums">
                        {money(sub.mrr_paise)}
                      </UiTd>
                      <UiTd className="text-right font-mono tabular-nums text-forest font-medium">
                        {money(fin.total_collected_paise)}
                      </UiTd>
                      <UiTd className="text-center">
                        {fin.paid_payments_count > 0 ? (
                          <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            <CheckCircle size={10} className="mr-1" />{" "}
                            {fin.paid_payments_count}
                          </UiSpan>
                        ) : (
                          <UiSpan className="text-xs text-slate-400">0</UiSpan>
                        )}
                        {fin.failed_payments > 0 && (
                          <UiSpan className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                            <XCircle size={10} className="mr-1" />{" "}
                            {fin.failed_payments}
                          </UiSpan>
                        )}
                      </UiTd>
                      <UiTd className="text-center text-xs text-slate-500">
                        {fin.last_payment_date
                          ? new Date(fin.last_payment_date).toLocaleDateString(
                              "en-IN",
                            )
                          : "—"}
                      </UiTd>
                      <UiTd className="text-center text-xs text-slate-500">
                        {sub.trial_ends_at
                          ? new Date(sub.trial_ends_at).toLocaleDateString(
                              "en-IN",
                            )
                          : "—"}
                      </UiTd>
                      <UiTd className="w-[60px] text-center">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            onClick={() => setDetailCompany(company)}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                            title={t("View details")}
                          >
                            <Eye size={14} />
                          </button>
                        </div>
                      </UiTd>
                    </UiTableRow>
                  );
                })
              ) : (
                <UiTableRow>
                  <UiTd
                    colSpan={12}
                    className="text-center py-8 text-slate-500"
                  >
                    {t("No KriyoHR companies found")}
                  </UiTd>
                </UiTableRow>
              )}
            </UiTableBody>
          </UiTable>
        </div>

        {/* Pagination */}
        {data && data.pages > 1 && (
          <UiBox className="mt-4 flex items-center justify-between">
            <UiText className="text-sm text-slate-500">
              {t("Page {page} of {pages} — {total} companies", {
                page: String(data.page),
                pages: String(data.pages),
                total: String(data.total),
              })}
            </UiText>
            <UiBox className="flex items-center gap-2">
              <UiButton
                className="border px-2 py-1 text-xs"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                <ChevronUp size={12} />
              </UiButton>
              <UiButton
                className="border px-2 py-1 text-xs"
                onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                disabled={page >= data.pages}
              >
                <ChevronDown size={12} />
              </UiButton>
            </UiBox>
          </UiBox>
        )}
      </UiSection>

      {/* Detail Dialog */}
      {detailCompany && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDetailCompany(null);
          }}
        >
          <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{detailCompany.company_name}</DialogTitle>
              <DialogDescription>
                {detailCompany.workspace_key} · {t("HRMS Subscription Details")}
              </DialogDescription>
            </DialogHeader>
            <UiBox className="space-y-4">
              {/* Company Info */}
              <UiBox className="grid gap-4 sm:grid-cols-3">
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Workspace Key")}
                  </UiText>
                  <UiStrong className="mt-1 text-lg font-mono">
                    {detailCompany.workspace_key}
                  </UiStrong>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Created")}
                  </UiText>
                  <UiStrong className="mt-1">
                    {new Date(detailCompany.created_at).toLocaleDateString(
                      "en-IN",
                    )}
                  </UiStrong>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Granted By")}
                  </UiText>
                  <UiStrong className="mt-1">
                    {detailCompany.granted_by || "—"}
                  </UiStrong>
                </UiBox>
              </UiBox>

              {/* Tabs */}
              <Tabs defaultValue="subscription" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="subscription">
                    <FileText className="mr-2 h-4 w-4" /> {t("Subscription")}
                  </TabsTrigger>
                  <TabsTrigger value="financial">
                    <CreditCard className="mr-2 h-4 w-4" /> {t("Financial")}
                  </TabsTrigger>
                  <TabsTrigger value="payments">
                    <Activity className="mr-2 h-4 w-4" /> {t("Payment History")}
                  </TabsTrigger>
                </TabsList>

                {/* Subscription Tab */}
                <TabsContent value="subscription" className="space-y-4 mt-4">
                  <UiSection>
                    <UiH2 className="font-bold">
                      {t("KriyoHR Subscription")}
                    </UiH2>
                    <UiBox className="mt-3 grid gap-3 sm:grid-cols-2">
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Plan")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.plan_name ||
                            detailCompany.kriyohr_subscription.plan_code ||
                            "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Status")}
                        </UiText>
                        <UiStrong>
                          <UiSpan
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusColor(detailCompany.kriyohr_subscription.status)}`}
                          >
                            {statusLabel(
                              detailCompany.kriyohr_subscription.status,
                            )}
                          </UiSpan>
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Billing Cycle")}
                        </UiText>
                        <UiStrong>
                          {billingCycleLabel(
                            detailCompany.kriyohr_subscription.billing_cycle,
                          )}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("MRR")}
                        </UiText>
                        <UiStrong className="text-violet-700">
                          {money(detailCompany.kriyohr_subscription.mrr_paise)}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Employee Limit")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.employee_limit
                            ? detailCompany.kriyohr_subscription.employee_limit.toLocaleString()
                            : "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Price Amount")}
                        </UiText>
                        <UiStrong>
                          {money(
                            detailCompany.kriyohr_subscription
                              .price_amount_paise,
                          )}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Subscription Started")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.starts_at
                            ? new Date(
                                detailCompany.kriyohr_subscription.starts_at,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Current Period Ends")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.current_period_end
                            ? new Date(
                                detailCompany.kriyohr_subscription
                                  .current_period_end,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Trial Ends")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.trial_ends_at
                            ? new Date(
                                detailCompany.kriyohr_subscription
                                  .trial_ends_at,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Grace Period Ends")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.grace_ends_at
                            ? new Date(
                                detailCompany.kriyohr_subscription
                                  .grace_ends_at,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Next Billing")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.kriyohr_subscription.next_billing_at
                            ? new Date(
                                detailCompany.kriyohr_subscription
                                  .next_billing_at,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                    </UiBox>
                  </UiSection>

                  {/* Grant Reason */}
                  {detailCompany.grant_reason && (
                    <UiSection>
                      <UiH2 className="font-bold">{t("Grant Reason")}</UiH2>
                      <UiText className="mt-2 text-sm text-slate-600 whitespace-pre-wrap">
                        {detailCompany.grant_reason}
                      </UiText>
                    </UiSection>
                  )}
                </TabsContent>

                {/* Financial Tab */}
                <TabsContent value="financial" className="space-y-4 mt-4">
                  <UiSection>
                    <UiH2 className="font-bold">{t("Financial Summary")}</UiH2>
                    <UiBox className="mt-3 grid gap-3 sm:grid-cols-3">
                      <UiBox className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                        <UiText className="text-xs text-emerald-700">
                          {t("Total Collected")}
                        </UiText>
                        <UiStrong className="text-2xl text-emerald-700">
                          {money(detailCompany.financial.total_collected_paise)}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Successful Payments")}
                        </UiText>
                        <UiStrong className="text-emerald-700">
                          {detailCompany.financial.paid_payments_count}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                        <UiText className="text-xs text-rose-700">
                          {t("Failed Payments")}
                        </UiText>
                        <UiStrong className="text-rose-700">
                          {detailCompany.financial.failed_payments}
                        </UiStrong>
                      </UiBox>
                      <UiBox className="rounded-lg border border-line bg-white p-3">
                        <UiText className="text-xs text-slate-500">
                          {t("Last Payment Date")}
                        </UiText>
                        <UiStrong>
                          {detailCompany.financial.last_payment_date
                            ? new Date(
                                detailCompany.financial.last_payment_date,
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </UiStrong>
                      </UiBox>
                    </UiBox>
                  </UiSection>
                </TabsContent>

                {/* Payment History Tab */}
                <TabsContent value="payments" className="space-y-4 mt-4">
                  <UiSection>
                    <UiBox className="flex items-center justify-between">
                      <UiH2 className="font-bold">{t("Payment History")}</UiH2>
                      {paymentsLoading && (
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-forest border-t-transparent" />{" "}
                          <UiText className="text-xs text-slate-500">
                            {t("Loading...")}
                          </UiText>
                        </div>
                      )}
                    </UiBox>
                    {payments.length === 0 && !paymentsLoading && (
                      <UiText className="mt-4 text-center text-slate-500">
                        {t("No payment history found.")}
                      </UiText>
                    )}
                    {payments.length > 0 && (
                      <div className="mt-4 overflow-x-auto">
                        <UiTable className="w-full">
                          <UiTableHead>
                            <UiTableRow className="bg-slate-50">
                              <UiTh className="text-left">{t("Date")}</UiTh>
                              <UiTh className="text-right">{t("Amount")}</UiTh>
                              <UiTh className="text-center">{t("Status")}</UiTh>
                              <UiTh className="text-center">{t("Method")}</UiTh>
                              <UiTh className="text-center">{t("Plan")}</UiTh>
                              <UiTh className="text-center">
                                {t("Billing Cycle")}
                              </UiTh>
                              <UiTh className="text-left">
                                {t("Reference / Order ID")}
                              </UiTh>
                            </UiTableRow>
                          </UiTableHead>
                          <UiTableBody>
                            {payments.map((payment) => (
                              <UiTableRow
                                key={payment.id}
                                className="border-t border-line"
                              >
                                <UiTd className="text-xs text-slate-600">
                                  {new Date(
                                    payment.created_at,
                                  ).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                  {payment.paid_at && (
                                    <div className="text-[10px] text-emerald-600">
                                      {t("Paid")}{" "}
                                      {new Date(
                                        payment.paid_at,
                                      ).toLocaleDateString("en-IN")}
                                    </div>
                                  )}
                                </UiTd>
                                <UiTd className="text-right font-mono tabular-nums {payment.status === 'PAID' ? 'text-emerald-700' : payment.status === 'FAILED' ? 'text-rose-700' : 'text-slate-700'}">
                                  {money(
                                    payment.amount_paise,
                                    payment.currency,
                                  )}
                                </UiTd>
                                <UiTd className="text-center">
                                  <UiSpan
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                      payment.status === "PAID"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : payment.status === "FAILED"
                                          ? "bg-rose-100 text-rose-800"
                                          : payment.status === "PENDING"
                                            ? "bg-amber-100 text-amber-800"
                                            : "bg-slate-100 text-slate-600"
                                    }`}
                                  >
                                    {payment.status}
                                  </UiSpan>
                                </UiTd>
                                <UiTd className="text-center text-xs text-slate-600">
                                  {payment.payment_method || "—"}
                                </UiTd>
                                <UiTd className="text-center text-xs text-slate-600">
                                  {payment.plan_name ||
                                    payment.plan_code ||
                                    "—"}
                                </UiTd>
                                <UiTd className="text-center text-xs text-slate-600">
                                  {billingCycleLabel(payment.billing_cycle)}
                                </UiTd>
                                <UiTd className="text-left text-xs font-mono text-slate-600">
                                  {payment.razorpay_payment_id ||
                                    payment.razorpay_order_id ||
                                    payment.offline_reference ||
                                    "—"}
                                  {payment.failure_reason && (
                                    <div className="text-[10px] text-rose-600 mt-1">
                                      {payment.failure_reason}
                                    </div>
                                  )}
                                </UiTd>
                              </UiTableRow>
                            ))}
                          </UiTableBody>
                        </UiTable>
                      </div>
                    )}
                  </UiSection>
                </TabsContent>
              </Tabs>
            </UiBox>
          </DialogContent>
        </Dialog>
      )}
    </UiBox>
  );
}
