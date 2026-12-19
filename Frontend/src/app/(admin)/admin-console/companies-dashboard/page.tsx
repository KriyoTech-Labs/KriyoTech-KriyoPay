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
  Filter,
  ChevronUp,
  ChevronDown,
  TrendingUp,
  Users,
  Truck,
  AlertTriangle,
  CheckCircle,
  XCircle,
  MoreHorizontal,
  Eye,
  PauseCircle,
  RotateCcw,
  DollarSign,
  Activity,
  Download,
  Zap,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Company = {
  id: string;
  name: string;
  workspace_key: string;
  created_at: string;
  member_count: number;
  vehicle_count: number;
  subscription: {
    id: string | null;
    status: string | null;
    plan: { id: string; name: string; slug: string } | null;
    billing_cycle: string | null;
    current_period_end: string | null;
    trial_ends_at: string | null;
    mrr_paise: number;
  } | null;
  total_paid_paise: number;
  failed_payments: number;
  last_payment_date: string | null;
  health_score: number;
  health_label: string;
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
    mrr_paise: number;
  };
};

// Helper to safely access potentially undefined values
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
const healthColor = (score: number) =>
  score >= 80
    ? "text-emerald-600 bg-emerald-50"
    : score >= 60
      ? "text-forest bg-mint"
      : score >= 40
        ? "text-amber-600 bg-amber-50"
        : score >= 20
          ? "text-orange-600 bg-orange-50"
          : "text-rose-600 bg-rose-50";

export default function CompaniesDashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [sortBy, setSortBy] = useState("-created_at");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // KriyoHR state
  const [kriyohrPlan, setKriyohrPlan] = useState<
    "trail" | "standard" | "growth" | "enterprise"
  >("trail");
  const [grantKriyohrOpen, setGrantKriyohrOpen] = useState(false);
  const [kriyohrTrialDays, setKriyohrTrialDays] = useState("14");
  const [kriyohrReason, setKriyohrReason] = useState("");

  // Dialogs
  const [detailCompany, setDetailCompany] = useState<Company | null>(null);
  const [actionCompany, setActionCompany] = useState<Company | null>(null);
  const [actionType, setActionType] = useState<
    | "suspend"
    | "extend_trial"
    | "change_plan"
    | "impersonate"
    | "grant_kriyohr_trial"
    | null
  >(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (statusFilter) params.set("status", statusFilter);
      if (planFilter) params.set("plan", planFilter);
      params.set("sort", sortBy);
      params.set("page", page.toString());
      params.set("page_size", pageSize.toString());

      const response = await apiFetch(
        `/admin/dashboard/companies?${params.toString()}`,
      );
      if (!response.ok) throw new Error("Failed to load companies");
      setData(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load companies",
      );
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, planFilter, sortBy, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (
    company: Company,
    type:
      | "suspend"
      | "extend_trial"
      | "change_plan"
      | "impersonate"
      | "grant_kriyohr_trial",
  ) => {
    setActionCompany(company);
    setActionType(type);
    setActionMessage("");
  };

  const confirmAction = async () => {
    if (!actionCompany || !actionType) return;
    setActionLoading(true);
    setActionMessage("");
    try {
      let response: Response | null = null;
      switch (actionType) {
        case "suspend":
          response = await apiFetch(
            `/admin/companies/${actionCompany.id}/lifecycle/change`,
            {
              method: "POST",
              body: JSON.stringify({
                status: "SUSPENDED",
                reason: "Suspended by super admin",
              }),
            },
          );
          break;
        case "extend_trial":
          response = await apiFetch(
            `/admin/companies/${actionCompany.id}/lifecycle/change`,
            {
              method: "POST",
              body: JSON.stringify({
                status: "TRIAL",
                reason: "Trial extended by super admin",
              }),
            },
          );
          break;
        case "change_plan":
          // Would open plan selection dialog
          break;
        case "impersonate":
          response = await apiFetch(
            `/admin/companies/${actionCompany.id}/impersonate`,
            { method: "POST" },
          );
          break;
        case "grant_kriyohr_trial":
          response = await apiFetch(
            `/admin/companies/${actionCompany.id}/products/kriyohr/trial`,
            {
              method: "POST",
              body: JSON.stringify({
                trial_days: Number(kriyohrTrialDays),
                reason: kriyohrReason,
              }),
            },
          );
          setGrantKriyohrOpen(false);
          setKriyohrPlan("trail");
          setKriyohrTrialDays("14");
          setKriyohrReason("");
          break;
      }
      if (response && !response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Action failed");
      }
      setActionCompany(null);
      setActionType(null);
      setActionMessage("Action completed successfully");
      await load();
    } catch (error) {
      setActionMessage(
        error instanceof Error ? error.message : "Action failed",
      );
    } finally {
      setActionLoading(false);
    }
  };

  const statusBadge = (status: string | null | undefined) => {
    if (!status) return <UiSpan className="text-xs text-slate-400">—</UiSpan>;
    const variants: Record<string, string> = {
      ACTIVE: "bg-emerald-100 text-emerald-800",
      TRIAL: "bg-blue-100 text-blue-800",
      PAST_DUE: "bg-amber-100 text-amber-800",
      GRACE_PERIOD: "bg-orange-100 text-orange-800",
      SUSPENDED: "bg-rose-100 text-rose-800",
      CANCELLED: "bg-slate-100 text-slate-600",
      CHURNED: "bg-slate-100 text-slate-600",
    };
    return (
      <UiSpan
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${variants[status] || "bg-slate-100 text-slate-600"}`}
      >
        {status}
      </UiSpan>
    );
  };

  const healthBadge = (score: number, label: string) => (
    <UiSpan
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${healthColor(score)}`}
    >
      <Activity className="mr-1 h-3 w-3" /> {label} ({score})
    </UiSpan>
  );

  if (loading)
    return (
      <ContentSkeleton
        variant="table"
        rows={5}
        label={t("Loading companies")}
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
            {t("Companies Dashboard")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "View, filter, and manage all companies. Health scores combine payment history, subscription status, and team activity.",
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
              setSortBy("-created_at");
              setPage(1);
            }}
          >
            <RotateCcw size={16} /> {t("Reset filters")}
          </UiButton>
          <UiButton
            onClick={() => {
              /* CSV export */
            }}
          >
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
      {actionMessage && (
        <UiAlert
          role="status"
          className="mt-4 border-emerald-200 bg-emerald-50 text-sm text-emerald-900"
        >
          <ProviderMessage message={actionMessage} />
        </UiAlert>
      )}

      {/* Summary Cards */}
      <UiSection className="mt-6" aria-label="Summary">
        <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <UiBox className="rounded-xl border border-line bg-white p-4">
            <UiText className="text-xs text-slate-500">
              {t("Total Companies")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold">
              {data?.summary.total_companies ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <UiText className="text-xs text-emerald-700">{t("Active")}</UiText>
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
            <UiText className="text-xs text-forest">{t("MRR")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-forest">
              {money(data?.summary.mrr_paise)}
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
              placeholder={t("Name or workspace key")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
            />
          </UiLabel>
          <UiLabel className="min-w-[160px] text-xs font-semibold">
            {t("Status")}
            <UiSelect
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">{t("All statuses")}</option>
              <option value="ACTIVE">{t("Active")}</option>
              <option value="TRIAL">{t("Trial")}</option>
              <option value="PAST_DUE">{t("Past Due")}</option>
              <option value="GRACE_PERIOD">{t("Grace Period")}</option>
              <option value="SUSPENDED">{t("Suspended")}</option>
              <option value="CANCELLED">{t("Cancelled")}</option>
              <option value="CHURNED">{t("Churned")}</option>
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
              <option value="trial">{t("Trial")}</option>
              <option value="starter">{t("Starter")}</option>
              <option value="professional">{t("Professional")}</option>
              <option value="business">{t("Business")}</option>
              <option value="enterprise">{t("Enterprise")}</option>
              <option value="transport">{t("Transport")}</option>
              <option value="driverfinance">{t("DriverFinance")}</option>
            </UiSelect>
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
              <option value="-mrr">{t("MRR: High to low")}</option>
              <option value="mrr">{t("MRR: Low to high")}</option>
              <option value="-health">{t("Health: Best first")}</option>
              <option value="health">{t("Health: Worst first")}</option>
              <option value="-vehicles">{t("Vehicles: Most first")}</option>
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
      <UiSection className="mt-6" aria-label="Companies">
        <div className="overflow-x-auto">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="w-[40px]"></UiTh>
                <UiTh className="text-left">{t("Company")}</UiTh>
                <UiTh className="text-center">{t("Vehicles")}</UiTh>
                <UiTh className="text-center">{t("Team")}</UiTh>
                <UiTh className="text-center">{t("Plan")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-right">{t("MRR")}</UiTh>
                <UiTh className="text-center">{t("Health")}</UiTh>
                <UiTh className="text-right">{t("Total Paid")}</UiTh>
                <UiTh className="text-center">{t("Failed")}</UiTh>
                <UiTh className="text-center">{t("Last Payment")}</UiTh>
                <UiTh className="w-[60px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {data?.results.length ? (
                data.results.map((company) => (
                  <UiTableRow key={company.id} className="hover:bg-slate-50/50">
                    <UiTd className="w-[40px]">
                      <button
                        onClick={() => setDetailCompany(company)}
                        className="p-1 rounded hover:bg-slate-100"
                        aria-label={t("View details")}
                      >
                        <Eye
                          size={16}
                          className="text-slate-400 hover:text-forest"
                        />
                      </button>
                    </UiTd>
                    <UiTd className="font-medium">{company.name}</UiTd>
                    <UiTd className="text-center">
                      <UiBox className="inline-flex items-center gap-1 text-sm">
                        <Truck size={14} className="text-slate-400" />
                        {company.vehicle_count}
                      </UiBox>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiBox className="inline-flex items-center gap-1 text-sm">
                        <Users size={14} className="text-slate-400" />
                        {company.member_count}
                      </UiBox>
                    </UiTd>
                    <UiTd className="text-center">
                      {company.subscription?.plan ? (
                        <UiSpan
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${company.subscription?.plan.slug === "enterprise" ? "bg-purple-100 text-purple-800" : company.subscription?.plan.slug === "business" ? "bg-blue-100 text-blue-800" : company.subscription?.plan.slug === "professional" ? "bg-emerald-100 text-emerald-800" : company.subscription?.plan.slug === "starter" ? "bg-forest bg-mint text-forest" : "bg-slate-100 text-slate-600"}`}
                        >
                          {company.subscription.plan.name}
                        </UiSpan>
                      ) : (
                        <UiSpan className="text-xs text-slate-400">—</UiSpan>
                      )}
                    </UiTd>
                    <UiTd className="text-center">
                      {statusBadge(company.subscription?.status)}
                    </UiTd>
                    <UiTd className="text-right font-mono tabular-nums">
                      {money(company.subscription?.mrr_paise)}
                    </UiTd>
                    <UiTd className="text-center">
                      {healthBadge(company.health_score, company.health_label)}
                    </UiTd>
                    <UiTd className="text-right font-mono tabular-nums">
                      {money(company.total_paid_paise)}
                    </UiTd>
                    <UiTd className="text-center">
                      {company.failed_payments > 0 ? (
                        <UiSpan className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                          <XCircle size={10} className="mr-1" />{" "}
                          {company.failed_payments}
                        </UiSpan>
                      ) : (
                        <UiSpan className="text-xs text-emerald-600">
                          <CheckCircle size={12} className="inline" /> 0
                        </UiSpan>
                      )}
                    </UiTd>
                    <UiTd className="text-center text-xs text-slate-500">
                      {company.last_payment_date
                        ? new Date(
                            company.last_payment_date,
                          ).toLocaleDateString("en-IN")
                        : "—"}
                    </UiTd>
                    <UiTd className="w-[60px] text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          onClick={() => handleAction(company, "impersonate")}
                          disabled={actionLoading}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("Impersonate")}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          onClick={() => handleAction(company, "extend_trial")}
                          disabled={
                            actionLoading ||
                            company.subscription?.status !== "TRIAL"
                          }
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-blue-600"
                          title={t("Extend trial")}
                        >
                          <RotateCcw size={14} />
                        </button>
                        <button
                          onClick={() => handleAction(company, "suspend")}
                          disabled={
                            actionLoading ||
                            company.subscription?.status === "SUSPENDED"
                          }
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-rose-600"
                          title={t("Suspend")}
                        >
                          <PauseCircle size={14} />
                        </button>
                        <button
                          onClick={() =>
                            handleAction(company, "grant_kriyohr_trial")
                          }
                          disabled={
                            actionLoading ||
                            company.subscription?.status !== "ACTIVE"
                          }
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("Grant KriyoHR Trial")}
                        >
                          <Zap size={14} />
                        </button>
                      </div>
                    </UiTd>
                  </UiTableRow>
                ))
              ) : (
                <UiTableRow>
                  <UiTd
                    colSpan={12}
                    className="text-center py-8 text-slate-500"
                  >
                    {t("No companies found")}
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
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>{detailCompany.name}</DialogTitle>
              <DialogDescription>
                {detailCompany.workspace_key} · {t("Created")}{" "}
                {new Date(detailCompany.created_at).toLocaleDateString("en-IN")}
              </DialogDescription>
            </DialogHeader>
            <UiBox className="space-y-4">
              <UiBox className="grid gap-4 sm:grid-cols-3">
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Vehicles")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailCompany.vehicle_count}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Team Members")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailCompany.member_count}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Health Score")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailCompany.health_score}
                  </UiH2>
                </UiBox>
              </UiBox>
              <UiSection>
                <UiH2 className="font-bold">{t("Subscription")}</UiH2>
                <UiBox className="mt-3 grid gap-3 sm:grid-cols-2">
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Plan")}
                    </UiText>
                    <UiStrong>
                      {detailCompany.subscription?.plan?.name ?? "—"}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Status")}
                    </UiText>
                    <UiStrong>
                      {statusBadge(detailCompany.subscription?.status)}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Billing Cycle")}
                    </UiText>
                    <UiStrong>
                      {detailCompany.subscription?.billing_cycle ?? "—"}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("MRR")}
                    </UiText>
                    <UiStrong>
                      {money(detailCompany.subscription?.mrr_paise)}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Period Ends")}
                    </UiText>
                    <UiStrong>
                      {detailCompany.subscription?.current_period_end
                        ? new Date(
                            detailCompany.subscription.current_period_end,
                          ).toLocaleDateString("en-IN")
                        : "—"}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Trial Ends")}
                    </UiText>
                    <UiStrong>
                      {detailCompany.subscription?.trial_ends_at
                        ? new Date(
                            detailCompany.subscription.trial_ends_at,
                          ).toLocaleDateString("en-IN")
                        : "—"}
                    </UiStrong>
                  </UiBox>
                </UiBox>
              </UiSection>
              <UiSection>
                <UiH2 className="font-bold">{t("Financial")}</UiH2>
                <UiBox className="mt-3 grid gap-3 sm:grid-cols-3">
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Total Paid")}
                    </UiText>
                    <UiStrong className="text-forest">
                      {money(detailCompany.total_paid_paise)}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Failed Payments")}
                    </UiText>
                    <UiStrong
                      className={
                        detailCompany.failed_payments > 0
                          ? "text-rose-600"
                          : "text-emerald-600"
                      }
                    >
                      {detailCompany.failed_payments}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-lg border border-line bg-white p-3">
                    <UiText className="text-xs text-slate-500">
                      {t("Last Payment")}
                    </UiText>
                    <UiStrong>
                      {detailCompany.last_payment_date
                        ? new Date(
                            detailCompany.last_payment_date,
                          ).toLocaleDateString("en-IN")
                        : "—"}
                    </UiStrong>
                  </UiBox>
                </UiBox>
              </UiSection>
            </UiBox>
          </DialogContent>
        </Dialog>
      )}

      {/* Action Confirmation Dialog */}
      {actionCompany && actionType && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setActionCompany(null);
              setActionType(null);
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {actionType === "suspend"
                  ? t("Suspend company")
                  : actionType === "extend_trial"
                    ? t("Extend trial")
                    : actionType === "impersonate"
                      ? t("Impersonate company")
                      : t("Action")}
              </DialogTitle>
              <DialogDescription>
                {t("Are you sure you want to perform this action on {name}?", {
                  name: actionCompany.name,
                })}
              </DialogDescription>
            </DialogHeader>
            {actionMessage && (
              <UiAlert
                role="alert"
                className="mx-4 mt-2 border-rose-200 bg-rose-50 text-xs text-rose-800"
              >
                <ProviderMessage message={actionMessage} />
              </UiAlert>
            )}
            <div className="mx-4 mb-4 flex justify-end gap-2">
              <UiButton
                className="border px-3 py-2"
                onClick={() => {
                  setActionCompany(null);
                  setActionType(null);
                }}
                disabled={actionLoading}
              >
                {t("Cancel")}
              </UiButton>
              <UiButton
                onClick={confirmAction}
                disabled={actionLoading}
                className={
                  actionType === "suspend"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-forest hover:bg-forest/90"
                }
              >
                {actionLoading ? t("Processing…") : t("Confirm")}
              </UiButton>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* KriyoHR Trial Grant Dialog */}
      {grantKriyohrOpen && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setGrantKriyohrOpen(false);
              setActionCompany(null);
              setActionType(null);
            }
          }}
        >
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {t("Grant KriyoHR Trial to {name}", {
                  name: actionCompany?.name ?? "",
                })}
              </DialogTitle>
              <DialogDescription>
                {t("Select trial duration and provide a reason for the grant.")}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 p-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("Trial days")}
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={kriyohrTrialDays}
                  onChange={(e) => setKriyohrTrialDays(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {t("Grant reason")}
                </label>
                <input
                  minLength={8}
                  maxLength={500}
                  value={kriyohrReason}
                  onChange={(e) => setKriyohrReason(e.target.value)}
                  className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal"
                />
              </div>
              <p className="text-xs text-slate-500">
                {t(
                  "The selected plan will be applied based on trial duration:",
                )}
              </p>
              <ul className="list-disc pl-4 text-xs text-slate-500">
                <li>{t("1-14 days: Trail plan (5 employees max)")}</li>
                <li>{t("15-30 days: Standard plan (50 employees)")}</li>
                <li>{t("31-90 days: Growth plan (200 employees)")}</li>
                <li>{t("91+ days: Enterprise plan (9999 employees)")}</li>
              </ul>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <UiButton
                type="button"
                onClick={() => setGrantKriyohrOpen(false)}
                className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                {t("Cancel")}
              </UiButton>
              <UiButton
                onClick={() => {
                  setActionCompany(actionCompany);
                  setActionType("grant_kriyohr_trial");
                }}
                disabled={actionLoading}
                className="rounded-lg bg-forest px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {actionLoading ? t("Granting…") : t("Grant KriyoHR Trial")}
              </UiButton>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </UiBox>
  );
}
