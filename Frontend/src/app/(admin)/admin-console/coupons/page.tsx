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
  Percent,
  Tag,
  Tag as TagIcon,
  Calendar,
  Minus,
  CheckCircle,
  XCircle,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Coupon = {
  id: string;
  code: string;
  name: string;
  description: string;
  discount_type: "PERCENTAGE" | "FIXED" | "TRIAL_EXTENSION";
  value: number;
  applies_to: "ALL" | "SPECIFIC_PLANS" | "SPECIFIC_TENANTS";
  target_plans: string[];
  target_tenant_ids: string[];
  max_uses: number | null;
  max_uses_per_tenant: number;
  valid_from: string;
  valid_until: string | null;
  min_invoice_amount: number;
  is_active: boolean;
  usage_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

type CouponDetail = Coupon & {
  audit_log: {
    id: string;
    action: string;
    changed_by: string | null;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    reason: string;
    created_at: string;
  }[];
};

const actionLabels: Record<string, string> = {
  CREATED: "Created",
  ENABLED: "Enabled",
  DISABLED: "Disabled",
  UPDATED: "Updated",
  DELETED: "Deleted",
  USAGE: "Used",
};

const discountTypeLabels: Record<string, string> = {
  PERCENTAGE: "% Off",
  FIXED: "Fixed ₹",
  TRIAL_EXTENSION: "Trial Days",
};

const appliesToLabels: Record<string, string> = {
  ALL: "All Plans",
  SPECIFIC_PLANS: "Specific Plans",
  SPECIFIC_TENANTS: "Specific Companies",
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

export default function CouponsPage() {
  const { t } = useLanguage();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [detailCoupon, setDetailCoupon] = useState<CouponDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editCoupon, setEditCoupon] = useState<Coupon | null>(null);
  const [deleteCoupon, setDeleteCoupon] = useState<Coupon | null>(null);
  const [busy, setBusy] = useState(false);
  const [formData, setFormData] = useState({
    code: "",
    name: "",
    description: "",
    discount_type: "PERCENTAGE",
    value: 0,
    applies_to: "ALL",
    target_plans: "",
    target_tenant_ids: "",
    max_uses: "",
    max_uses_per_tenant: 1,
    valid_from: "",
    valid_until: "",
    min_invoice_amount: 0,
    is_active: true,
    reason: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const response = await apiFetch("/admin/coupons");
      if (!response.ok) throw new Error("Failed to load coupons");
      setCoupons(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load coupons",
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
    if (!formData.code.trim()) errors.code = "Code is required";
    if (!formData.name.trim()) errors.name = "Name is required";
    if (!formData.discount_type)
      errors.discount_type = "Discount type is required";
    if (!formData.value || formData.value <= 0)
      errors.value = "Value must be positive";
    if (formData.discount_type === "PERCENTAGE" && formData.value > 100)
      errors.value = "Percentage cannot exceed 100";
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
        code: formData.code.toUpperCase(),
        name: formData.name,
        description: formData.description,
        discount_type: formData.discount_type,
        value: formData.value,
        applies_to: formData.applies_to,
        target_plans: formData.target_plans
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        target_tenant_ids: formData.target_tenant_ids
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        max_uses: formData.max_uses ? Number(formData.max_uses) : null,
        max_uses_per_tenant: Number(formData.max_uses_per_tenant) || 1,
        valid_from: formData.valid_from || undefined,
        valid_until: formData.valid_until || undefined,
        min_invoice_amount: formData.min_invoice_amount || 0,
        is_active: formData.is_active,
        reason: formData.reason,
      };
      let response: Response;
      if (isEdit && editCoupon) {
        response = await apiFetch(`/admin/coupons/${editCoupon.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        response = await apiFetch("/admin/coupons", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Request failed");
      }
      setMessage(isEdit ? "Coupon updated" : "Coupon created");
      setCreateOpen(false);
      setEditOpen(false);
      setEditCoupon(null);
      setFormData({
        code: "",
        name: "",
        description: "",
        discount_type: "PERCENTAGE",
        value: 0,
        applies_to: "ALL",
        target_plans: "",
        target_tenant_ids: "",
        max_uses: "",
        max_uses_per_tenant: 1,
        valid_from: "",
        valid_until: "",
        min_invoice_amount: 0,
        is_active: true,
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

  const openEdit = (coupon: Coupon) => {
    setEditCoupon(coupon);
    setFormData({
      code: coupon.code,
      name: coupon.name,
      description: coupon.description,
      discount_type: coupon.discount_type,
      value: coupon.value,
      applies_to: coupon.applies_to,
      target_plans: coupon.target_plans.join(", "),
      target_tenant_ids: coupon.target_tenant_ids.join(", "),
      max_uses: coupon.max_uses?.toString() || "",
      max_uses_per_tenant: coupon.max_uses_per_tenant,
      valid_from: coupon.valid_from ? coupon.valid_from.slice(0, 16) : "",
      valid_until: coupon.valid_until ? coupon.valid_until.slice(0, 16) : "",
      min_invoice_amount: coupon.min_invoice_amount,
      is_active: coupon.is_active,
      reason: "",
    });
    setEditOpen(true);
  };

  const openDetail = async (couponId: string) => {
    try {
      const response = await apiFetch(`/admin/coupons/${couponId}`);
      if (response.ok) {
        setDetailCoupon(await response.json());
      }
    } catch {
      /* ignore */
    }
  };

  const confirmDelete = async (couponId: string) => {
    setBusy(true);
    try {
      const response = await apiFetch(`/admin/coupons/${couponId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Delete failed");
      setDeleteCoupon(null);
      setMessage("Coupon deleted");
      void load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const filteredCoupons = coupons.filter(
    (c) =>
      c.code.toLowerCase().includes(search.toLowerCase()) ||
      c.name.toLowerCase().includes(search.toLowerCase()),
  );

  if (loading)
    return <ContentSkeleton variant="table" label={t("Loading coupons")} />;

  return (
    <UiBox className="mx-auto w-full max-w-[1400px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Billing configuration")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">{t("Coupons")}</UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t("Create and manage discount coupons for plans and invoices.")}
          </UiText>
        </UiBox>
        <UiButton
          onClick={() => {
            setFormData({
              code: "",
              name: "",
              description: "",
              discount_type: "PERCENTAGE",
              value: 0,
              applies_to: "ALL",
              target_plans: "",
              target_tenant_ids: "",
              max_uses: "",
              max_uses_per_tenant: 1,
              valid_from: "",
              valid_until: "",
              min_invoice_amount: 0,
              is_active: true,
              reason: "",
            });
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"
        >
          <Plus size={16} /> {t("Create coupon")}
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

      <UiSection className="mt-6" aria-label="Coupons">
        <UiBox className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <UiLabel className="min-w-[280px] text-xs font-semibold">
            {t("Search")}
            <UiInput
              placeholder={t("Search by code or name…")}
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
                <UiTh className="text-left">{t("Code")}</UiTh>
                <UiTh className="text-left">{t("Name")}</UiTh>
                <UiTh className="text-center">{t("Type")}</UiTh>
                <UiTh className="text-center">{t("Value")}</UiTh>
                <UiTh className="text-center">{t("Applies To")}</UiTh>
                <UiTh className="text-center">{t("Max Uses")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-center">{t("Usage")}</UiTh>
                <UiTh className="text-center">{t("Valid Until")}</UiTh>
                <UiTh className="w-[120px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {coupons
                .filter(
                  (c) =>
                    c.code.toLowerCase().includes(search.toLowerCase()) ||
                    c.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((coupon) => (
                  <UiTableRow key={coupon.id} className="hover:bg-slate-50/50">
                    <UiTd className="font-medium font-mono">{coupon.code}</UiTd>
                    <UiTd className="font-medium">{coupon.name}</UiTd>
                    <UiTd className="text-center">
                      <UiBadge variant="secondary" className="text-[10px]">
                        {discountTypeLabels[coupon.discount_type] ||
                          coupon.discount_type}
                      </UiBadge>
                    </UiTd>
                    <UiTd className="text-center font-mono tabular-nums">
                      {coupon.discount_type === "PERCENTAGE"
                        ? `${coupon.value}%`
                        : money(coupon.value)}
                    </UiTd>
                    <UiTd className="text-center">
                      <UiBadge variant="outline" className="text-[10px]">
                        {appliesToLabels[coupon.applies_to] ||
                          coupon.applies_to}
                      </UiBadge>
                    </UiTd>
                    <UiTd className="text-center font-mono tabular-nums">
                      {coupon.max_uses
                        ? `${coupon.usage_count} / ${coupon.max_uses}`
                        : `${coupon.usage_count} / ∞`}
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${coupon.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {coupon.is_active ? t("Active") : t("Inactive")}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="text-center text-sm">
                      {coupon.usage_count}
                    </UiTd>
                    <UiTd className="text-center text-xs text-slate-500">
                      {coupon.valid_until
                        ? new Date(coupon.valid_until).toLocaleDateString(
                            "en-IN",
                          )
                        : t("No expiry")}
                    </UiTd>
                    <UiTd className="w-[120px] text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          onClick={() => openDetail(coupon.id)}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("View details")}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          onClick={() => openEdit(coupon)}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("Edit")}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => setDeleteCoupon(coupon)}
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
      {detailCoupon && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDetailCoupon(null);
          }}
        >
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {detailCoupon.name} ({detailCoupon.code})
              </DialogTitle>
              <DialogDescription>
                {detailCoupon.description || "—"} · {t("Created")}{" "}
                {new Date(detailCoupon.created_at).toLocaleDateString("en-IN")}
              </DialogDescription>
            </DialogHeader>
            <UiBox className="space-y-4">
              <UiSection>
                <UiH2 className="font-bold">{t("Configuration")}</UiH2>
                <UiBox className="mt-3 grid gap-4 sm:grid-cols-4">
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Discount Type")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {discountTypeLabels[detailCoupon.discount_type] ||
                        detailCoupon.discount_type}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Value")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.discount_type === "PERCENTAGE"
                        ? `${detailCoupon.value}%`
                        : money(detailCoupon.value)}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Applies To")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {appliesToLabels[detailCoupon.applies_to] ||
                        detailCoupon.applies_to}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Max Uses")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.max_uses
                        ? `${detailCoupon.usage_count} / ${detailCoupon.max_uses}`
                        : `∞`}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Per Company Limit")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.max_uses_per_tenant}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Min Invoice")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.min_invoice_amount
                        ? money(detailCoupon.min_invoice_amount)
                        : "—"}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Status")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.is_active ? t("Active") : t("Inactive")}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Valid From")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {new Date(detailCoupon.valid_from).toLocaleDateString(
                        "en-IN",
                      )}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Valid Until")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.valid_until
                        ? new Date(detailCoupon.valid_until).toLocaleDateString(
                            "en-IN",
                          )
                        : t("No expiry")}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Min Invoice Amount")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.min_invoice_amount
                        ? money(detailCoupon.min_invoice_amount)
                        : "—"}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Usage")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailCoupon.usage_count}
                    </UiStrong>
                  </UiBox>
                </UiBox>
                {detailCoupon.target_plans.length > 0 && (
                  <UiBox className="mt-3 flex flex-wrap gap-2">
                    <UiText className="text-xs font-semibold text-slate-500">
                      {t("Target Plans:")}
                    </UiText>
                    {detailCoupon.target_plans.map((p) => (
                      <UiBadge key={p} variant="secondary" className="text-xs">
                        {p}
                      </UiBadge>
                    ))}
                  </UiBox>
                )}
                {detailCoupon.target_tenant_ids.length > 0 && (
                  <UiBox className="mt-3 flex flex-wrap gap-2">
                    <UiText className="text-xs font-semibold text-slate-500">
                      {t("Target Companies:")}
                    </UiText>
                    {detailCoupon.target_tenant_ids.map((id) => (
                      <UiBadge key={id} variant="secondary" className="text-xs">
                        {id}
                      </UiBadge>
                    ))}
                  </UiBox>
                )}
              </UiSection>

              <UiSection>
                <UiH2 className="font-bold">{t("Audit Log")}</UiH2>
                <div className="mt-3 space-y-3">
                  {detailCoupon.audit_log?.length === 0 ? (
                    <UiText className="text-sm text-slate-500">
                      {t("No audit entries yet.")}
                    </UiText>
                  ) : (
                    detailCoupon.audit_log.map((entry) => (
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
                    ))
                  )}
                </div>
              </UiSection>
            </UiBox>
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
              <DialogTitle>{t("Create Coupon")}</DialogTitle>
              <DialogDescription>
                {t("Configure a new discount coupon.")}
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => handleSubmit(e, false)}
              className="space-y-4"
            >
              <label className="block text-xs font-semibold">
                {t("Code")}
                <input
                  required
                  value={formData.code}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      code: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder={t("e.g., LAUNCH50")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Name")}
                <input
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder={t("e.g., Launch Discount")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Description")}
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  placeholder={t("Internal description")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Discount Type")}
                <select
                  value={formData.discount_type}
                  onChange={(e) =>
                    setFormData({ ...formData, discount_type: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="PERCENTAGE">{t("Percentage")}</option>
                  <option value="FIXED">{t("Fixed Amount")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Value")}
                <input
                  required
                  type="number"
                  min="1"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      value: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Applies To")}
                <select
                  value={formData.applies_to}
                  onChange={(e) =>
                    setFormData({ ...formData, applies_to: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="ALL">{t("All Plans")}</option>
                  <option value="SPECIFIC_PLANS">{t("Specific Plans")}</option>
                  <option value="SPECIFIC_TENANTS">
                    {t("Specific Companies")}
                  </option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Plans (comma-separated)")}
                <input
                  value={formData.target_plans}
                  onChange={(e) =>
                    setFormData({ ...formData, target_plans: e.target.value })
                  }
                  placeholder="starter, professional, business"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Only used when 'Applies To' is 'Specific Plans'")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Company IDs (comma-separated)")}
                <input
                  value={formData.target_tenant_ids}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      target_tenant_ids: e.target.value,
                    })
                  }
                  placeholder="uuid1, uuid2"
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Only used when 'Applies To' is 'Specific Companies'")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Total Uses")}
                <input
                  type="number"
                  min="1"
                  value={formData.max_uses}
                  onChange={(e) =>
                    setFormData({ ...formData, max_uses: e.target.value })
                  }
                  placeholder={t("Unlimited")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave blank for unlimited")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Uses Per Company")}
                <input
                  type="number"
                  min="1"
                  value={formData.max_uses_per_tenant}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      max_uses_per_tenant: Number(e.target.value) || 1,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Valid From")}
                <input
                  type="datetime-local"
                  value={formData.valid_from}
                  onChange={(e) =>
                    setFormData({ ...formData, valid_from: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Valid Until")}
                <input
                  type="datetime-local"
                  value={formData.valid_until}
                  onChange={(e) =>
                    setFormData({ ...formData, valid_until: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave blank for no expiry")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Minimum Invoice Amount")}
                <input
                  type="number"
                  min="0"
                  value={formData.min_invoice_amount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      min_invoice_amount: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Active")}
                <select
                  value={formData.is_active ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      is_active: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="true">{t("Active")}</option>
                  <option value="false">{t("Inactive")}</option>
                </select>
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
                  placeholder={t("Explain why this coupon is being created")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Required for audit log (8-500 characters)")}
                </span>
              </label>
              {formErrors.reason && (
                <p className="text-xs text-rose-600">{formErrors.reason}</p>
              )}
              {formErrors.value && (
                <p className="text-xs text-rose-600">{formErrors.value}</p>
              )}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <UiButton
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                  disabled={busy}
                >
                  {t("Cancel")}
                </UiButton>
                <UiButton
                  type="submit"
                  disabled={busy}
                  className="bg-forest hover:bg-forest/90 text-white"
                >
                  {busy ? t("Creating…") : t("Create coupon")}
                </UiButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Dialog */}
      {editOpen && editCoupon && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditOpen(false);
              setEditCoupon(null);
            }
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("Edit Coupon")}</DialogTitle>
              <DialogDescription>
                {t("Modify settings for ")}
                {editCoupon.name}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-500">
                {t("Coupon")}{" "}
                <span className="font-medium">
                  {editCoupon.name} ({editCoupon.code})
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Code")}
                <input
                  required
                  value={formData.code}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      code: e.target.value.toUpperCase(),
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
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
                {t("Description")}
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  placeholder={t("Internal description")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Discount Type")}
                <select
                  value={formData.discount_type}
                  onChange={(e) =>
                    setFormData({ ...formData, discount_type: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="PERCENTAGE">{t("Percentage")}</option>
                  <option value="FIXED">{t("Fixed Amount")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Value")}
                <input
                  required
                  type="number"
                  min="1"
                  value={formData.value}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      value: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Applies To")}
                <select
                  value={formData.applies_to}
                  onChange={(e) =>
                    setFormData({ ...formData, applies_to: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="ALL">{t("All Plans")}</option>
                  <option value="SPECIFIC_PLANS">{t("Specific Plans")}</option>
                  <option value="SPECIFIC_TENANTS">
                    {t("Specific Companies")}
                  </option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Plans (comma-separated)")}
                <input
                  value={formData.target_plans}
                  onChange={(e) =>
                    setFormData({ ...formData, target_plans: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Company IDs (comma-separated)")}
                <input
                  value={formData.target_tenant_ids}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      target_tenant_ids: e.target.value,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Total Uses")}
                <input
                  type="number"
                  min="1"
                  value={formData.max_uses}
                  onChange={(e) =>
                    setFormData({ ...formData, max_uses: e.target.value })
                  }
                  placeholder={t("Unlimited")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave blank for unlimited")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Max Uses Per Company")}
                <input
                  type="number"
                  min="1"
                  value={formData.max_uses_per_tenant}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      max_uses_per_tenant: Number(e.target.value) || 1,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Valid From")}
                <input
                  type="datetime-local"
                  value={formData.valid_from}
                  onChange={(e) =>
                    setFormData({ ...formData, valid_from: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Valid Until")}
                <input
                  type="datetime-local"
                  value={formData.valid_until}
                  onChange={(e) =>
                    setFormData({ ...formData, valid_until: e.target.value })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave blank for no expiry")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Minimum Invoice Amount")}
                <input
                  type="number"
                  min="0"
                  value={formData.min_invoice_amount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      min_invoice_amount: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Active")}
                <select
                  value={formData.is_active ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      is_active: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
                >
                  <option value="true">{t("Active")}</option>
                  <option value="false">{t("Inactive")}</option>
                </select>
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
                  placeholder={t("Explain why this coupon is being changed")}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"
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
                    setEditCoupon(null);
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

      {/* Delete Confirmation */}
      {deleteCoupon && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleteCoupon(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("Delete coupon")}</DialogTitle>
              <DialogDescription>
                {t("Are you sure you want to delete ")}
                {deleteCoupon.code}
                {t("? This cannot be undone.")}
              </DialogDescription>
            </DialogHeader>
            <div className="mx-4 mb-4 flex justify-end gap-2">
              <UiButton
                variant="outline"
                onClick={() => setDeleteCoupon(null)}
                disabled={busy}
              >
                {t("Cancel")}
              </UiButton>
              <UiButton
                onClick={() => void confirmDelete(deleteCoupon.id)}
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
