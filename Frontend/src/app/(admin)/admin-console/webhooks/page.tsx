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
  UiForm,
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
  ChevronUp,
  ChevronDown,
  Eye,
  Edit2,
  Trash2,
  RotateCcw,
  Send,
  Shield,
  AlertCircle,
  CheckCircle,
  XCircle,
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

type WebhookEndpoint = {
  id: string;
  name: string;
  url: string;
  event_types: string[];
  is_active: boolean;
  is_test_mode: boolean;
  headers?: Record<string, string>;
  timeout_seconds?: number;
  max_retries: number;
  retry_backoff_seconds: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  delivery_stats: {
    total: number;
    success: number;
    failed: number;
    pending: number;
  };
};

type WebhookDelivery = {
  id: string;
  event_type: string;
  attempt: number;
  status: string;
  response_status: number | null;
  error_message: string;
  duration_ms: number | null;
  requested_at: string;
  completed_at: string | null;
  next_retry_at: string | null;
};

type WebhookDetail = WebhookEndpoint & {
  headers: Record<string, string>;
  timeout_seconds: number;
  delivery_stats: {
    total: number;
    success: number;
    failed: number;
    pending: number;
    exhausted: number;
  };
  target_companies?: { id: string; name: string }[];
  audit_log?: {
    id: string;
    action: string;
    changed_by: string | null;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    reason: string;
    created_at: string;
  }[];
  deliveries?: WebhookDelivery[];
};

const actionLabels: Record<string, string> = {
  CREATED: "Created",
  ENABLED: "Enabled",
  DISABLED: "Disabled",
  ROLLOUT_CHANGED: "Rollout changed",
  TARGETING_CHANGED: "Targeting changed",
  UPDATED: "Updated",
  DELETED: "Deleted",
  SECRET_ROTATED: "Secret rotated",
  WEBHOOK_CREATED: "Created",
  WEBHOOK_UPDATED: "Updated",
  WEBHOOK_DELETED: "Deleted",
};

const statusLabels: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Pending", color: "bg-blue-100 text-blue-800" },
  SENT: { label: "Sent", color: "bg-amber-100 text-amber-800" },
  SUCCESS: { label: "Success", color: "bg-emerald-100 text-emerald-800" },
  FAILED: { label: "Failed", color: "bg-rose-100 text-rose-800" },
  EXHAUSTED: { label: "Exhausted", color: "bg-slate-100 text-slate-600" },
};

const EVENT_TYPE_LABELS: Record<string, string> = {
  "payment.created": "Payment Created",
  "payment.paid": "Payment Paid",
  "payment.failed": "Payment Failed",
  "payment.refunded": "Payment Refunded",
  "subscription.created": "Subscription Created",
  "subscription.activated": "Subscription Activated",
  "subscription.suspended": "Subscription Suspended",
  "subscription.cancelled": "Subscription Cancelled",
  "subscription.churned": "Subscription Churned",
  "invoice.created": "Invoice Created",
  "invoice.paid": "Invoice Paid",
  "invoice.overdue": "Invoice Overdue",
  "company.created": "Company Created",
  "company.suspended": "Company Suspended",
  all: "All Events",
  test: "Test",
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

export default function WebhooksPage() {
  const { t } = useLanguage();
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [detailWebhook, setDetailWebhook] = useState<WebhookDetail | null>(
    null,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editWebhook, setEditWebhook] = useState<WebhookEndpoint | null>(null);
  const [busy, setBusy] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    url: "",
    event_types: "",
    secret: "",
    is_test_mode: false,
    headers: "",
    timeout_seconds: 10,
    max_retries: 3,
    retry_backoff_seconds: 60,
    reason: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [deliveriesPage, setDeliveriesPage] = useState(1);
  const [testEventType, setTestEventType] = useState("test");
  const [testPayload, setTestPayload] = useState("{}");
  const [testBusy, setTestBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const response = await apiFetch("/admin/webhooks");
      if (!response.ok) throw new Error("Failed to load webhooks");
      setWebhooks(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load webhooks",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent, isEdit = false) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!formData.name.trim()) errors.name = "Name is required";
    if (!formData.url.trim()) errors.url = "URL is required";
    else {
      try {
        new URL(formData.url);
      } catch {
        errors.url = "Invalid URL";
      }
    }
    if (!formData.secret.trim()) errors.secret = "Secret is required";
    else if (formData.secret.length < 16)
      errors.secret = "Secret must be at least 16 characters";
    if (!formData.reason.trim())
      errors.reason = "Reason is required (8-500 chars)";
    else if (formData.reason.length < 8)
      errors.reason = "Reason must be at least 8 characters";
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        name: formData.name,
        url: formData.url,
        event_types: formData.event_types
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        secret: formData.secret,
        is_test_mode: formData.is_test_mode,
        headers: formData.headers ? JSON.parse(formData.headers) : {},
        timeout_seconds: formData.timeout_seconds,
        max_retries: formData.max_retries,
        retry_backoff_seconds: formData.retry_backoff_seconds,
        reason: formData.reason.trim(),
      };
      let response: Response;
      if (isEdit && editWebhook) {
        response = await apiFetch(`/admin/webhooks/${editWebhook.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        response = await apiFetch("/admin/webhooks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Request failed");
      }
      setMessage(isEdit ? "Webhook updated" : "Webhook created");
      setCreateOpen(false);
      setEditOpen(false);
      setEditWebhook(null);
      setFormData({
        name: "",
        url: "",
        event_types: "",
        secret: "",
        is_test_mode: false,
        headers: "",
        timeout_seconds: 10,
        max_retries: 3,
        retry_backoff_seconds: 60,
        reason: "",
      });
      setFormErrors({});
      void load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (wh: WebhookEndpoint) => {
    setEditWebhook(wh);
    setFormData({
      name: wh.name,
      url: wh.url,
      event_types: wh.event_types.join(", "),
      secret: "••••••••••••••••", // Masked - will need to enter new secret if changing
      is_test_mode: wh.is_test_mode,
      headers: JSON.stringify(wh.headers, null, 2),
      timeout_seconds: wh.timeout_seconds ?? 10,
      max_retries: wh.max_retries,
      retry_backoff_seconds: wh.retry_backoff_seconds,
      reason: "",
    });
    setEditOpen(true);
  };

  const openDetail = async (webhookId: string) => {
    try {
      const response = await apiFetch(`/admin/webhooks/${webhookId}`);
      if (response.ok) {
        setDetailWebhook(await response.json());
      }
    } catch {
      /* ignore */
    }
  };

  const confirmDelete = async (webhookId: string) => {
    if (!confirm("Are you sure you want to delete this webhook?")) return;
    setBusy(true);
    try {
      const response = await apiFetch(`/admin/webhooks/${webhookId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Delete failed");
      setMessage("Webhook deleted");
      void load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const loadDeliveries = async (webhookId: string, page: number) => {
    try {
      const response = await apiFetch(
        `/admin/webhooks/${webhookId}/deliveries?page=${page}&page_size=25`,
      );
      if (response.ok) {
        const data = await response.json();
        if (detailWebhook) {
          setDetailWebhook({ ...detailWebhook, deliveries: data.results });
        }
      }
    } catch {
      /* ignore */
    }
  };

  const openTest = (webhookId: string) => {
    setDetailWebhook({ ...detailWebhook!, id: webhookId } as any);
    setTestEventType("test");
    setTestPayload("{}");
  };

  const sendTest = async () => {
    if (!detailWebhook) return;
    setTestBusy(true);
    try {
      let payload: any;
      try {
        payload = JSON.parse(testPayload);
      } catch {
        throw new Error("Invalid JSON payload");
      }
      const response = await apiFetch(
        `/admin/webhooks/${detailWebhook.id}/test`,
        {
          method: "POST",
          body: JSON.stringify({ event_type: testEventType, payload }),
        },
      );
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Test failed");
      }
      setMessage("Test webhook sent successfully");
      // Refresh deliveries
      await loadDeliveries(detailWebhook.id, 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Test failed");
    } finally {
      setTestBusy(false);
    }
  };

  const filteredWebhooks = webhooks.filter(
    (w) =>
      w.name.toLowerCase().includes(search.toLowerCase()) ||
      w.url.toLowerCase().includes(search.toLowerCase()),
  );

  if (loading)
    return <ContentSkeleton variant="table" label={t("Loading webhooks")} />;

  return (
    <UiBox className="mx-auto w-full max-w-[1400px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Platform configuration")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("Webhook Endpoints")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "Manage outbound webhook endpoints for event notifications. Configure targets, secrets, and retry policies.",
            )}
          </UiText>
        </UiBox>
        <UiButton
          onClick={() => {
            setFormData({
              name: "",
              url: "",
              event_types: "",
              secret: "",
              is_test_mode: false,
              headers: "{}",
              timeout_seconds: 10,
              max_retries: 3,
              retry_backoff_seconds: 60,
              reason: "",
            });
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"
        >
          <Plus size={16} /> {t("Create webhook")}
        </UiButton>
      </UiBox>

      {message && (
        <UiAlert
          role="status"
          className="mt-4 border-emerald-200 bg-emerald-50 text-sm text-emerald-900"
        >
          <ProviderMessage message={message} />
        </UiAlert>
      )}

      <UiSection className="mt-6" aria-label="Webhook endpoints">
        <UiBox className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <UiLabel className="min-w-[280px] text-xs font-semibold">
            {t("Search")}
            <UiInput
              placeholder={t("Search by name or URL…")}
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
                <UiTh className="text-left">{t("Webhook")}</UiTh>
                <UiTh className="text-center">{t("URL")}</UiTh>
                <UiTh className="text-center">{t("Events")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-center">{t("Mode")}</UiTh>
                <UiTh className="text-center">{t("Retries")}</UiTh>
                <UiTh className="text-center">{t("Success")}</UiTh>
                <UiTh className="text-center">{t("Failed")}</UiTh>
                <UiTh className="w-[140px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {webhooks
                .filter(
                  (w) =>
                    w.name.toLowerCase().includes(search.toLowerCase()) ||
                    w.url.toLowerCase().includes(search.toLowerCase()),
                )
                .map((wh) => (
                  <UiTableRow key={wh.id} className="hover:bg-slate-50/50">
                    <UiTd className="font-medium">{wh.name}</UiTd>
                    <UiTd className="text-center text-xs font-mono text-slate-500 max-w-[200px] truncate">
                      {wh.url}
                    </UiTd>
                    <UiTd className="text-center">
                      <UiBox className="inline-flex flex-wrap gap-1 justify-center">
                        {wh.event_types.slice(0, 3).map((e, i) => (
                          <UiBadge
                            key={i}
                            variant="secondary"
                            className="text-[10px]"
                          >
                            {EVENT_TYPE_LABELS[e] || e}
                          </UiBadge>
                        ))}
                        {wh.event_types.length > 3 && (
                          <UiBadge variant="secondary" className="text-[10px]">
                            +{wh.event_types.length - 3}
                          </UiBadge>
                        )}
                      </UiBox>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${wh.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {wh.is_active ? t("Active") : t("Inactive")}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${wh.is_test_mode ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {wh.is_test_mode ? t("Test") : t("Live")}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiBox className="inline-flex items-center gap-1">
                        <RotateCcw size={14} className="text-slate-400" />
                        <UiStrong>{wh.max_retries}</UiStrong>
                      </UiBox>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan className="text-emerald-600 font-mono tabular-nums">
                        {wh.delivery_stats?.success ?? 0}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan className="text-rose-600 font-mono tabular-nums">
                        {wh.delivery_stats?.failed ?? 0}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="w-[140px] text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          onClick={() => openDetail(wh.id)}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("View details")}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          onClick={() => {
                            setEditWebhook(wh);
                            setEditOpen(true);
                          }}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("Edit")}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => confirmDelete(wh.id)}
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

      {/* Detail Dialog */}
      {detailWebhook && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setDetailWebhook(null);
              setDeliveriesPage(1);
            }
          }}
        >
          <DialogContent className="max-w-4xl">
            <DialogHeader>
              <DialogTitle>{detailWebhook.name}</DialogTitle>
              <DialogDescription>
                {detailWebhook.url} · {t("Created")}{" "}
                {new Date(detailWebhook.created_at).toLocaleDateString("en-IN")}
              </DialogDescription>
            </DialogHeader>
            <div className="p-5 space-y-6 max-h-[80vh] overflow-y-auto">
              <UiSection>
                <UiH2 className="font-bold">{t("Configuration")}</UiH2>
                <UiBox className="mt-3 grid gap-4 sm:grid-cols-4">
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Status")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailWebhook.is_active ? t("Active") : t("Inactive")}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Mode")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailWebhook.is_test_mode ? t("Test") : t("Live")}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Retries")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailWebhook.max_retries} (backoff{" "}
                      {detailWebhook.retry_backoff_seconds}s)
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Timeout")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailWebhook.timeout_seconds}s
                    </UiStrong>
                  </UiBox>
                </UiBox>
                {detailWebhook.event_types.length > 0 && (
                  <UiBox className="mt-3 flex flex-wrap gap-2">
                    {detailWebhook.event_types.map((e) => (
                      <UiBadge key={e} variant="secondary" className="text-xs">
                        {EVENT_TYPE_LABELS[e] || e}
                      </UiBadge>
                    ))}
                  </UiBox>
                )}
                {detailWebhook.headers &&
                  Object.keys(detailWebhook.headers).length > 0 && (
                    <UiBox className="mt-3">
                      <UiText className="text-xs font-semibold text-slate-500">
                        {t("Custom Headers")}
                      </UiText>
                      <pre className="mt-1 text-[10px] text-slate-500 bg-slate-50 p-2 rounded">
                        {JSON.stringify(detailWebhook.headers, null, 2)}
                      </pre>
                    </UiBox>
                  )}
              </UiSection>

              {/* Deliveries */}
              <UiSection>
                <UiBox className="flex items-end justify-between gap-3 mb-4">
                  <UiBox>
                    <UiH2 className="font-bold">{t("Delivery History")}</UiH2>
                    <UiText className="mt-1 text-xs text-slate-500">
                      {t("Recent delivery attempts")}
                    </UiText>
                  </UiBox>
                </UiBox>
                <div className="overflow-x-auto">
                  <UiTable className="w-full">
                    <UiTableHead>
                      <UiTableRow className="bg-slate-50">
                        <UiTh className="text-left">{t("Event")}</UiTh>
                        <UiTh className="text-center">{t("Attempt")}</UiTh>
                        <UiTh className="text-center">{t("Status")}</UiTh>
                        <UiTh className="text-center">{t("HTTP")}</UiTh>
                        <UiTh className="text-center">{t("Duration")}</UiTh>
                        <UiTh className="text-center">{t("Error")}</UiTh>
                        <UiTh className="text-center">{t("Requested")}</UiTh>
                        <UiTh className="text-center">{t("Completed")}</UiTh>
                      </UiTableRow>
                    </UiTableHead>
                    <UiTableBody>
                      {detailWebhook.deliveries?.length ? (
                        detailWebhook.deliveries.map((d) => (
                          <UiTableRow
                            key={d.id}
                            className="hover:bg-slate-50/50"
                          >
                            <UiTd className="text-sm">
                              {EVENT_TYPE_LABELS[d.event_type] || d.event_type}
                            </UiTd>
                            <UiTd className="text-center text-sm">
                              {d.attempt}
                            </UiTd>
                            <UiTd className="text-center">
                              {(() => {
                                const s = statusLabels[d.status] || {
                                  label: d.status,
                                  color: "bg-slate-100 text-slate-600",
                                };
                                return (
                                  <UiSpan
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${s.color}`}
                                  >
                                    {s.label}
                                  </UiSpan>
                                );
                              })()}
                            </UiTd>
                            <UiTd className="text-center text-sm">
                              {d.response_status ?? "—"}
                            </UiTd>
                            <UiTd className="text-center text-sm">
                              {d.duration_ms ? `${d.duration_ms}ms` : "—"}
                            </UiTd>
                            <UiTd className="text-center text-[10px] text-rose-600 max-w-[150px] truncate">
                              {d.error_message || "—"}
                            </UiTd>
                            <UiTd className="text-center text-xs text-slate-500">
                              {d.requested_at
                                ? new Date(d.requested_at).toLocaleString(
                                    "en-IN",
                                  )
                                : "—"}
                            </UiTd>
                            <UiTd className="text-center text-xs text-slate-500">
                              {d.completed_at
                                ? new Date(d.completed_at).toLocaleString(
                                    "en-IN",
                                  )
                                : "—"}
                            </UiTd>
                          </UiTableRow>
                        ))
                      ) : (
                        <UiTableRow>
                          <UiTd
                            colSpan={8}
                            className="text-center py-8 text-slate-500"
                          >
                            {t("No deliveries yet")}
                          </UiTd>
                        </UiTableRow>
                      )}
                    </UiTableBody>
                  </UiTable>
                </div>
              </UiSection>

              {/* Audit Log */}
              {detailWebhook.audit_log &&
                detailWebhook.audit_log.length > 0 && (
                  <UiSection>
                    <UiH2 className="font-bold">{t("Audit Log")}</UiH2>
                    <div className="mt-3 space-y-3">
                      {detailWebhook.audit_log.map((entry) => (
                        <UiBox
                          key={entry.id}
                          className="rounded-lg border border-line bg-white p-4"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <UiBadge variant="secondary">
                                {actionLabels[entry.action] || entry.action}
                              </UiBadge>
                              <UiText className="text-xs text-slate-500">
                                {new Date(entry.created_at).toLocaleString()}
                              </UiText>
                              {entry.changed_by && (
                                <UiText className="text-xs text-slate-500">
                                  by {entry.changed_by}
                                </UiText>
                              )}
                            </div>
                            {entry.reason && (
                              <UiText className="text-xs text-slate-500 italic">
                                &quot;{entry.reason}&quot;
                              </UiText>
                            )}
                          </div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2 text-xs">
                            <div>
                              <UiText className="font-medium">
                                {t("Before")}
                              </UiText>
                              <pre className="mt-1 text-[10px] text-slate-500 bg-slate-50 p-2 rounded">
                                {JSON.stringify(entry.before, null, 2)}
                              </pre>
                            </div>
                            <div>
                              <UiText className="font-medium">
                                {t("After")}
                              </UiText>
                              <pre className="mt-1 text-[10px] text-slate-500 bg-slate-50 p-2 rounded">
                                {JSON.stringify(entry.after, null, 2)}
                              </pre>
                            </div>
                          </div>
                        </UiBox>
                      ))}
                    </div>
                  </UiSection>
                )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Create Dialog */}
      {createOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setCreateOpen(false);
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("Create Webhook Endpoint")}</DialogTitle>
              <DialogDescription>
                {t("Configure a new outbound webhook endpoint.")}
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => handleSubmit(e, false)}
              className="space-y-4"
            >
              <label className="block text-xs font-semibold">
                {t("Name")}
                <input
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder={t("e.g., Slack notifications")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Target URL")}
                <input
                  required
                  type="url"
                  value={formData.url}
                  onChange={(e) =>
                    setFormData({ ...formData, url: e.target.value })
                  }
                  placeholder="https://example.com/webhook"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Event Types (comma-separated)")}
                <input
                  value={formData.event_types}
                  onChange={(e) =>
                    setFormData({ ...formData, event_types: e.target.value })
                  }
                  placeholder="payment.paid, subscription.activated"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave empty for all events")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Signing Secret")}
                <input
                  required
                  type="password"
                  minLength={16}
                  value={formData.secret}
                  onChange={(e) =>
                    setFormData({ ...formData, secret: e.target.value })
                  }
                  placeholder={t("Min 16 characters")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Used for HMAC-SHA256 signature verification")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Test Mode")}
                <select
                  value={formData.is_test_mode ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      is_test_mode: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="false">{t("Live")}</option>
                  <option value="true">{t("Test")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Custom Headers (JSON)")}
                <textarea
                  value={formData.headers}
                  onChange={(e) =>
                    setFormData({ ...formData, headers: e.target.value })
                  }
                  placeholder='{"X-Custom": "value"}'
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm font-mono text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Optional JSON object")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Timeout (seconds)")}
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={formData.timeout_seconds}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      timeout_seconds: Number(e.target.value) || 10,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Retries")}
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={formData.max_retries}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      max_retries: Number(e.target.value) || 3,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Retry Backoff (seconds)")}
                <input
                  type="number"
                  min="1"
                  max="3600"
                  value={formData.retry_backoff_seconds}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      retry_backoff_seconds: Number(e.target.value) || 60,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Reason")}
                <textarea
                  required
                  minLength={8}
                  maxLength={500}
                  value={formData.reason}
                  onChange={(e) =>
                    setFormData({ ...formData, reason: e.target.value })
                  }
                  placeholder={t("Explain why this webhook is being created")}
                  className="mt-1.5 min-h-20 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Required for audit log (8-500 characters)")}
                </span>
              </label>
              {formErrors.reason && (
                <p className="text-xs text-rose-600">{formErrors.reason}</p>
              )}
              {formErrors.secret && (
                <p className="text-xs text-rose-600">{formErrors.secret}</p>
              )}
              {formErrors.name && (
                <p className="text-xs text-rose-600">{formErrors.name}</p>
              )}
              {formErrors.url && (
                <p className="text-xs text-rose-600">{formErrors.url}</p>
              )}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <UiButton
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCreateOpen(false);
                    setFormData({
                      name: "",
                      url: "",
                      event_types: "",
                      secret: "",
                      is_test_mode: false,
                      headers: "{}",
                      timeout_seconds: 10,
                      max_retries: 3,
                      retry_backoff_seconds: 60,
                      reason: "",
                    });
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
                  {busy ? t("Creating…") : t("Create webhook")}
                </UiButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Dialog */}
      {editOpen && editWebhook && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditOpen(false);
              setEditWebhook(null);
            }
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("Edit Webhook")}</DialogTitle>
              <DialogDescription>
                {t("Modify settings for ")}
                {editWebhook.name}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-500">
                {t("Webhook")}{" "}
                <span className="font-medium">{editWebhook.name}</span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Name")}
                <input
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Target URL")}
                <input
                  required
                  type="url"
                  value={formData.url}
                  onChange={(e) =>
                    setFormData({ ...formData, url: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Event Types (comma-separated)")}
                <input
                  value={formData.event_types}
                  onChange={(e) =>
                    setFormData({ ...formData, event_types: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Signing Secret")}
                <input
                  type="password"
                  value={formData.secret}
                  onChange={(e) =>
                    setFormData({ ...formData, secret: e.target.value })
                  }
                  placeholder="Leave blank to keep current"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t(
                    "Leave blank to keep current secret (min 16 chars to change)",
                  )}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Test Mode")}
                <select
                  value={formData.is_test_mode ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      is_test_mode: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="false">{t("Live")}</option>
                  <option value="true">{t("Test")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Custom Headers (JSON)")}
                <textarea
                  value={formData.headers}
                  onChange={(e) =>
                    setFormData({ ...formData, headers: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm font-mono text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Timeout (seconds)")}
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={formData.timeout_seconds}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      timeout_seconds: Number(e.target.value) || 10,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Retries")}
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={formData.max_retries}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      max_retries: Number(e.target.value) || 3,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Retry Backoff (seconds)")}
                <input
                  type="number"
                  min="1"
                  max="3600"
                  value={formData.retry_backoff_seconds}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      retry_backoff_seconds: Number(e.target.value) || 60,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Reason")}
                <textarea
                  required
                  minLength={8}
                  maxLength={500}
                  value={formData.reason}
                  onChange={(e) =>
                    setFormData({ ...formData, reason: e.target.value })
                  }
                  placeholder={t("Explain why this webhook is being updated")}
                  className="mt-1.5 min-h-20 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Required for audit log (8-500 characters)")}
                </span>
              </label>
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <UiButton
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditOpen(false);
                    setEditWebhook(null);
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
                  {busy ? t("Saving…") : t("Save changes")}
                </UiButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </UiBox>
  );
}
