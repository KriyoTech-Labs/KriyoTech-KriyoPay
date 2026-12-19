"use client";
import React, { useCallback, useEffect, useState } from "react";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { ContentSkeleton } from "@/components/content-skeleton";
import {
  UiAlert,
  UiBadge,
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
  Plus,
  RefreshCw,
  RotateCcw,
  AlertTriangle,
  Bell,
  Mail,
  Shield,
  ExternalLink,
  Play,
  Pause,
  Eye,
  Edit2,
  Trash2,
  Clock,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type DunningPayment = {
  id: string;
  tenant_name: string;
  tenant_id: string;
  amount: number;
  currency: string;
  status: string;
  failed_at: string;
  days_overdue: number;
  dunning_step: string | null;
  next_action: string | null;
  subscription_status: string;
  plan_name: string;
};

type DunningResults = {
  processed: number;
  retried: number;
  notified: number;
  suspended: number;
  errors: { payment_id: string; error: string }[];
};

type DunningScheduleItem = {
  day: number;
  action: "retry" | "final_notice" | "suspend";
  email_template: string;
};

type DunningLog = {
  id: string;
  payment_id: string;
  tenant_name: string;
  action: string;
  step_day: number;
  status: string;
  error_message: string | null;
  created_at: string;
};

type DunningStats = {
  total_overdue: number;
  total_amount: number;
  in_retry: number;
  in_final_notice: number;
  suspended: number;
};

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

const stepLabels: Record<string, { label: string; color: string }> = {
  retry: { label: "Retry", color: "bg-blue-100 text-blue-800" },
  final_notice: { label: "Final Notice", color: "bg-amber-100 text-amber-800" },
  suspend: { label: "Suspend", color: "bg-rose-100 text-rose-800" },
};

export default function DunningPage() {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [payments, setPayments] = useState<DunningPayment[]>([]);
  const [schedule, setSchedule] = useState<DunningScheduleItem[]>([]);
  const [logs, setLogs] = useState<DunningLog[]>([]);
  const [stats, setStats] = useState<DunningStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [search, setSearch] = useState("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [deleteScheduleDay, setDeleteScheduleDay] = useState<number | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [detailPayment, setDetailPayment] = useState<DunningPayment | null>(
    null,
  );
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editScheduleIndex, setEditScheduleIndex] = useState<number | null>(
    null,
  );
  const [scheduleForm, setScheduleForm] = useState({
    day: 0,
    action: "retry",
    email_template: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const [paymentsRes, logsRes] = await Promise.all([
        apiFetch("/admin/billing/dunning/payments"),
        apiFetch("/admin/billing/dunning/logs"),
      ]);
      if (!paymentsRes.ok) throw new Error("Failed to load payments");
      if (!logsRes.ok) throw new Error("Failed to load logs");
      setPayments(await paymentsRes.json());
      setLogs(await logsRes.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load dunning data",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const response = await apiFetch("/admin/billing/dunning/stats");
      if (response.ok) setStats(await response.json());
    } catch {
      /* ignore */
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadSchedule = useCallback(async () => {
    try {
      const response = await apiFetch("/admin/billing/dunning/schedule");
      if (response.ok) setSchedule(await response.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadStats();
    void loadSchedule();
  }, [load, loadStats, loadSchedule]);

  const runDunning = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/admin/billing/dunning/process", {
        method: "POST",
      });
      if (!response.ok) throw new Error("Failed to run dunning");
      const data = await response.json();
      setMessage(
        `Dunning process completed: ${data.results.processed} processed, ${data.results.retried} retried, ${data.results.notified} notified, ${data.results.suspended} suspended`,
      );
      void load();
      void loadStats();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Failed to run dunning",
      );
    } finally {
      setBusy(false);
    }
  };

  const retryPayment = async (paymentId: string) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/admin/billing/dunning/payments/${paymentId}/retry`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error("Retry failed");
      setMessage("Payment retry triggered");
      void load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  };

  const suspendWorkspace = async (tenantId: string) => {
    if (!confirm("Are you sure you want to suspend this workspace?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/admin/billing/dunning/tenants/${tenantId}/suspend`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error("Suspend failed");
      setMessage("Workspace suspended");
      void load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Suspend failed");
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent, isEdit = false) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (scheduleForm.day <= 0) errors.day = "Day must be positive";
    if (!["retry", "final_notice", "suspend"].includes(scheduleForm.action))
      errors.action = "Invalid action";
    if (!scheduleForm.email_template.trim())
      errors.email_template = "Email template is required";
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});
    setBusy(true);
    try {
      const payload = {
        day: scheduleForm.day,
        action: scheduleForm.action,
        email_template: scheduleForm.email_template,
      };
      let response: Response;
      if (isEdit && editScheduleIndex !== null) {
        response = await apiFetch(
          `/admin/billing/dunning/schedule/${schedule[editScheduleIndex].day}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
      } else {
        response = await apiFetch("/admin/billing/dunning/schedule", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      if (!response.ok) throw new Error("Failed to save schedule");
      setMessage(isEdit ? "Schedule updated" : "Schedule item added");
      setScheduleOpen(false);
      setEditScheduleIndex(null);
      setScheduleForm({ day: 0, action: "retry", email_template: "" });
      void loadSchedule();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Failed to save schedule",
      );
    } finally {
      setBusy(false);
    }
  };

  const openEditSchedule = (item: DunningScheduleItem, index: number) => {
    setEditScheduleIndex(index);
    setScheduleForm({
      day: item.day,
      action: item.action,
      email_template: item.email_template,
    });
    setScheduleOpen(true);
  };

  const deleteSchedule = async (day: number) => {
    setBusy(true);
    try {
      const response = await apiFetch(
        `/admin/billing/dunning/schedule/${day}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error("Delete failed");
      setDeleteScheduleDay(null);
      setMessage("Schedule item deleted");
      void loadSchedule();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const openDetail = (payment: DunningPayment) => setDetailPayment(payment);

  const filteredPayments = payments.filter(
    (p) =>
      p.tenant_name.toLowerCase().includes(search.toLowerCase()) ||
      p.plan_name.toLowerCase().includes(search.toLowerCase()),
  );

  if (loading)
    return (
      <ContentSkeleton
        variant="table"
        label={t("Loading dunning management")}
      />
    );

  return (
    <UiBox className="mx-auto w-full max-w-[1400px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Billing operations")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("Dunning Management")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "Monitor and manage failed payment recovery. Run dunning process, configure schedule, and track recovery.",
            )}
          </UiText>
        </UiBox>
        <UiBox className="flex items-center gap-2">
          <UiButton
            variant="outline"
            onClick={() => {
              void load();
              void loadStats();
            }}
            disabled={busy}
          >
            <RefreshCw size={16} className={busy ? "animate-spin" : ""} />{" "}
            {t("Refresh")}
          </UiButton>
          <UiButton
            onClick={runDunning}
            disabled={busy}
            className="bg-forest hover:bg-forest/90 text-white"
          >
            <Play size={16} className="mr-1" /> {t("Run Dunning Now")}
          </UiButton>
        </UiBox>
      </UiBox>

      {message && (
        <UiAlert
          role="status"
          className="mt-4 border-emerald-200 bg-emerald-50 text-sm text-emerald-900"
        >
          <ProviderMessage message={message} />
        </UiAlert>
      )}

      {/* Stats Cards */}
      <UiSection className="mt-6" aria-label="Dunning statistics">
        <UiBox className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <UiBox className="rounded-xl border border-line bg-white p-4">
            <UiText className="text-xs text-slate-500">
              {t("Overdue Payments")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold">
              {stats?.total_overdue ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <UiText className="text-xs text-rose-700">
              {t("Overdue Amount")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-rose-700">
              {moneyShort(stats?.total_amount)}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <UiText className="text-xs text-blue-700">{t("In Retry")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-blue-700">
              {stats?.in_retry ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <UiText className="text-xs text-amber-700">
              {t("Final Notice")}
            </UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-amber-700">
              {stats?.in_final_notice ?? 0}
            </UiH2>
          </UiBox>
          <UiBox className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <UiText className="text-xs text-rose-700">{t("Suspended")}</UiText>
            <UiH2 className="mt-1 text-2xl font-bold text-rose-700">
              {stats?.suspended ?? 0}
            </UiH2>
          </UiBox>
        </UiBox>
      </UiSection>

      {/* Dunning Schedule */}
      <UiSection className="mt-6" aria-label="Dunning schedule">
        <UiBox className="flex items-end justify-between gap-4">
          <UiBox>
            <UiH2 className="font-bold">{t("Dunning Schedule")}</UiH2>
            <UiText className="mt-1 text-xs text-slate-500">
              {t("Configure when actions are triggered based on days overdue")}
            </UiText>
          </UiBox>
          <UiButton
            onClick={() => {
              setScheduleForm({ day: 0, action: "retry", email_template: "" });
              setScheduleOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus size={16} /> {t("Add schedule item")}
          </UiButton>
        </UiBox>

        <div className="overflow-x-auto">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="text-center">{t("Day Overdue")}</UiTh>
                <UiTh className="text-center">{t("Action")}</UiTh>
                <UiTh className="text-center">{t("Email Template")}</UiTh>
                <UiTh className="w-[100px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {schedule.map((item, index) => (
                <UiTableRow key={item.day} className="hover:bg-slate-50/50">
                  <UiTd className="text-center font-bold text-lg">
                    {item.day}
                  </UiTd>
                  <UiTd className="text-center">
                    <UiSpan
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${stepLabels[item.action]?.color || "bg-slate-100 text-slate-600"}`}
                    >
                      {stepLabels[item.action]?.label || item.action}
                    </UiSpan>
                  </UiTd>
                  <UiTd className="text-center text-sm font-mono">
                    {item.email_template}
                  </UiTd>
                  <UiTd className="w-[120px] text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <button
                        onClick={() => openEditSchedule(item, index)}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                        title={t("Edit")}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        onClick={() => setDeleteScheduleDay(item.day)}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-rose-600"
                        title={t("Delete")}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </UiTd>
                </UiTableRow>
              ))}
            </UiTableBody>
          </UiTable>
        </div>
      </UiSection>

      {/* Overdue Payments Table */}
      <UiSection className="mt-6" aria-label="Overdue payments">
        <UiBox className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <UiLabel className="min-w-[280px] text-xs font-semibold">
            {t("Search")}
            <UiInput
              placeholder={t("Search by tenant or plan…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
            />
          </UiLabel>
        </UiBox>
        <div className="overflow-x-auto">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="text-left">{t("Company")}</UiTh>
                <UiTh className="text-center">{t("Plan")}</UiTh>
                <UiTh className="text-right">{t("Amount")}</UiTh>
                <UiTh className="text-center">{t("Days Overdue")}</UiTh>
                <UiTh className="text-center">{t("Dunning Step")}</UiTh>
                <UiTh className="text-center">{t("Next Action")}</UiTh>
                <UiTh className="text-center">{t("Subscription")}</UiTh>
                <UiTh className="w-[100px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {filteredPayments.map((payment) => (
                <UiTableRow key={payment.id} className="hover:bg-slate-50/50">
                  <UiTd className="font-medium">{payment.tenant_name}</UiTd>
                  <UiTd className="text-center">
                    <UiBadge variant="secondary" className="text-[10px]">
                      {payment.plan_name}
                    </UiBadge>
                  </UiTd>
                  <UiTd className="text-right font-mono tabular-nums">
                    {money(payment.amount)}
                  </UiTd>
                  <UiTd className="text-center font-bold text-rose-600">
                    {payment.days_overdue}
                  </UiTd>
                  <UiTd className="text-center">
                    {payment.dunning_step ? (
                      <UiBadge
                        variant="secondary"
                        className={
                          stepLabels[payment.dunning_step]?.color ||
                          "bg-slate-100 text-slate-600"
                        }
                      >
                        {stepLabels[payment.dunning_step]?.label ||
                          payment.dunning_step}
                      </UiBadge>
                    ) : (
                      <UiSpan className="text-xs text-slate-400">
                        {t("Not started")}
                      </UiSpan>
                    )}
                  </UiTd>
                  <UiTd className="text-center text-sm text-slate-600">
                    {payment.next_action || t("—")}
                  </UiTd>
                  <UiTd className="text-center">
                    <UiBadge
                      variant={
                        payment.subscription_status === "ACTIVE"
                          ? "default"
                          : "secondary"
                      }
                      className="text-[10px]"
                    >
                      {payment.subscription_status}
                    </UiBadge>
                  </UiTd>
                  <UiTd className="w-[100px] text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <button
                        onClick={() => retryPayment(payment.id)}
                        disabled={busy}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-blue-600"
                        title={t("Retry payment")}
                      >
                        <RotateCcw size={14} />
                      </button>
                      <button
                        onClick={() => suspendWorkspace(payment.tenant_id)}
                        disabled={busy}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-rose-600"
                        title={t("Suspend workspace")}
                      >
                        <Shield size={14} />
                      </button>
                      <button
                        onClick={() => openDetail(payment)}
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                        title={t("View details")}
                      >
                        <Eye size={14} />
                      </button>
                    </div>
                  </UiTd>
                </UiTableRow>
              ))}
            </UiTableBody>
          </UiTable>
        </div>
      </UiSection>

      {/* Dunning History */}
      <UiSection className="mt-6" aria-label="Dunning history">
        <UiH2 className="font-bold">{t("Dunning History")}</UiH2>
        <UiText className="mt-1 text-xs text-slate-500">
          {t("Recent dunning actions and outcomes")}
        </UiText>
        <div className="overflow-x-auto mt-4">
          <UiTable className="w-full">
            <UiTableHead>
              <UiTableRow className="bg-slate-50">
                <UiTh className="text-left">{t("Date")}</UiTh>
                <UiTh className="text-left">{t("Company")}</UiTh>
                <UiTh className="text-center">{t("Action")}</UiTh>
                <UiTh className="text-center">{t("Step Day")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-left">{t("Error")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {logs.slice(0, 50).map((log) => (
                <UiTableRow key={log.id} className="hover:bg-slate-50/50">
                  <UiTd className="text-sm text-slate-500">
                    {new Date(log.created_at).toLocaleString("en-IN")}
                  </UiTd>
                  <UiTd className="font-medium">{log.tenant_name}</UiTd>
                  <UiTd className="text-center">
                    <UiBadge variant="secondary" className="text-[10px]">
                      {log.action}
                    </UiBadge>
                  </UiTd>
                  <UiTd className="text-center text-sm">{log.step_day}</UiTd>
                  <UiTd className="text-center">
                    <UiBadge
                      variant={
                        log.status === "success" ? "default" : "destructive"
                      }
                      className="text-[10px]"
                    >
                      {log.status}
                    </UiBadge>
                  </UiTd>
                  <UiTd className="text-xs text-rose-600 max-w-[200px] truncate">
                    {log.error_message || "—"}
                  </UiTd>
                </UiTableRow>
              ))}
            </UiTableBody>
          </UiTable>
        </div>
      </UiSection>

      {/* Detail Dialog */}
      {detailPayment && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDetailPayment(null);
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{detailPayment.tenant_name}</DialogTitle>
              <DialogDescription>
                {detailPayment.plan_name} · {t("Overdue")}{" "}
                {detailPayment.days_overdue} {t("days")}
              </DialogDescription>
            </DialogHeader>
            <UiBox className="space-y-4">
              <UiBox className="grid gap-4 sm:grid-cols-2">
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Amount")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold text-rose-600">
                    {money(detailPayment.amount)}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Days Overdue")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold text-rose-600">
                    {detailPayment.days_overdue}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Subscription")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailPayment.subscription_status}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Dunning Step")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailPayment.dunning_step
                      ? stepLabels[detailPayment.dunning_step]?.label ||
                        detailPayment.dunning_step
                      : t("Not started")}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Next Action")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {detailPayment.next_action || t("—")}
                  </UiH2>
                </UiBox>
                <UiBox className="rounded-xl border border-line bg-white p-4">
                  <UiText className="text-xs text-slate-500">
                    {t("Failed At")}
                  </UiText>
                  <UiH2 className="mt-1 text-2xl font-bold">
                    {new Date(detailPayment.failed_at).toLocaleString("en-IN")}
                  </UiH2>
                </UiBox>
              </UiBox>
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <UiButton
                  onClick={() => retryPayment(detailPayment.id)}
                  disabled={busy}
                >
                  <RotateCcw size={14} className="mr-1" /> {t("Retry Now")}
                </UiButton>
                <UiButton
                  onClick={() => suspendWorkspace(detailPayment.tenant_id)}
                  className="bg-rose-600 hover:bg-rose-700 text-white"
                >
                  <Shield size={14} className="mr-1" /> {t("Suspend Workspace")}
                </UiButton>
              </div>
            </UiBox>
          </DialogContent>
        </Dialog>
      )}

      {/* Schedule Dialog */}
      {scheduleOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setScheduleOpen(false);
              setEditScheduleIndex(null);
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editScheduleIndex !== null
                  ? t("Edit Schedule Item")
                  : t("Add Schedule Item")}
              </DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) =>
                handleScheduleSubmit(e, editScheduleIndex !== null)
              }
              className="space-y-4"
            >
              {Object.values(formErrors).map((error) => (
                <UiAlert key={error} role="alert">
                  {t(error)}
                </UiAlert>
              ))}
              <label className="block text-xs font-semibold">
                {t("Day Overdue")}
                <input
                  required
                  type="number"
                  min="1"
                  max="90"
                  value={scheduleForm.day}
                  onChange={(e) =>
                    setScheduleForm({
                      ...scheduleForm,
                      day: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Action")}
                <select
                  value={scheduleForm.action}
                  onChange={(e) =>
                    setScheduleForm({ ...scheduleForm, action: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="retry">{t("Retry Payment")}</option>
                  <option value="final_notice">{t("Final Notice")}</option>
                  <option value="suspend">{t("Suspend Workspace")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Email Template")}
                <input
                  value={scheduleForm.email_template}
                  onChange={(e) =>
                    setScheduleForm({
                      ...scheduleForm,
                      email_template: e.target.value,
                    })
                  }
                  placeholder="payment_failed_day_1"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Template name in communications system")}
                </span>
              </label>
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <UiButton
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setScheduleOpen(false);
                    setEditScheduleIndex(null);
                  }}
                  disabled={busy}
                >
                  {t("Cancel")}
                </UiButton>
                <UiButton
                  type="submit"
                  disabled={busy}
                  className="bg-forest hover:bg-forest/90 text-white"
                >
                  {busy ? t("Saving…") : t("Save")}
                </UiButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteScheduleDay !== null && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteScheduleDay(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Delete Schedule Item")}</DialogTitle>
              <DialogDescription>
                {t(
                  "Are you sure you want to remove the schedule item for day ",
                )}
                {deleteScheduleDay}
                {t("?")}
              </DialogDescription>
            </DialogHeader>
            <div className="mx-4 mb-4 flex justify-end gap-2">
              <UiButton
                variant="outline"
                onClick={() => setDeleteScheduleDay(null)}
                disabled={busy}
              >
                {t("Cancel")}
              </UiButton>
              <UiButton
                onClick={() => void deleteSchedule(deleteScheduleDay)}
                disabled={busy}
                className="bg-rose-600 hover:bg-rose-700"
              >
                {busy ? t("Deleting…") : t("Delete")}
              </UiButton>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </UiBox>
  );
}
