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
  Percent,
  Target,
  Users,
  AlertTriangle,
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

type FeatureFlag = {
  id: string;
  feature_key: string;
  feature_name: string;
  enabled: boolean;
  rollout_percentage: number;
  target_plans: string[];
  target_company_count: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

type FeatureFlagDetail = FeatureFlag & {
  feature_description: string;
  target_companies: { id: string; name: string }[];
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

type Feature = {
  key: string;
  name: string;
  description: string;
  is_active: boolean;
};

const actionLabels: Record<string, string> = {
  CREATED: "Created",
  ENABLED: "Enabled",
  DISABLED: "Disabled",
  ROLLOUT_CHANGED: "Rollout changed",
  TARGETING_CHANGED: "Targeting changed",
  DELETED: "Deleted",
  UPDATED: "Updated",
};

export default function FeatureFlagsPage() {
  const { t } = useLanguage();
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [detailFlag, setDetailFlag] = useState<FeatureFlagDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editFlag, setEditFlag] = useState<FeatureFlag | null>(null);
  const [busy, setBusy] = useState(false);
  const [formData, setFormData] = useState({
    feature_key: "",
    enabled: false,
    rollout_percentage: 0,
    target_plans: "" as string,
    target_company_ids: "" as string,
    reason: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const loadFlags = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/admin/feature-flags");
      if (!response.ok) throw new Error("Failed to load feature flags");
      setFlags(await response.json());
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load feature flags",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFeatures = useCallback(async () => {
    try {
      const response = await apiFetch("/admin/features");
      if (response.ok) {
        const data = await response.json();
        const allFeatures = data.features || [];
        const activeFeatures = allFeatures.filter(
          (f: Feature) =>
            f.is_active &&
            !f.key.startsWith("fleet_") &&
            !f.key.startsWith("control_tower"),
        );
        setFeatures(activeFeatures);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadFlags();
    void loadFeatures();
  }, [loadFlags, loadFeatures]);

  const validateForm = (data: typeof formData): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!data.feature_key) errors.feature_key = "Feature is required";
    if (data.rollout_percentage < 0 || data.rollout_percentage > 100)
      errors.rollout_percentage = "Must be 0-100";
    if (!data.reason.trim()) errors.reason = "Reason is required (8-500 chars)";
    else if (data.reason.length < 8)
      errors.reason = "Reason must be at least 8 characters";
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent, isEdit = false) => {
    e.preventDefault();
    const errors = validateForm(formData);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        feature_key: formData.feature_key,
        enabled: formData.enabled,
        rollout_percentage: formData.rollout_percentage,
        target_plans: formData.target_plans
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        target_company_ids: formData.target_company_ids
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        reason: formData.reason.trim(),
      };
      let response: Response;
      if (isEdit && editFlag) {
        response = await apiFetch(`/admin/feature-flags/${editFlag.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        response = await apiFetch("/admin/feature-flags", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Request failed");
      }
      setMessage(isEdit ? "Feature flag updated" : "Feature flag created");
      setCreateOpen(false);
      setEditOpen(false);
      setEditFlag(null);
      setFormData({
        feature_key: "",
        enabled: false,
        rollout_percentage: 0,
        target_plans: "",
        target_company_ids: "",
        reason: "",
      });
      setFormErrors({});
      void loadFlags();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (flag: FeatureFlag) => {
    setEditFlag(flag);
    setFormData({
      feature_key: flag.feature_key,
      enabled: flag.enabled,
      rollout_percentage: flag.rollout_percentage,
      target_plans: flag.target_plans.join(", "),
      target_company_ids: "",
      reason: "",
    });
    setEditOpen(true);
  };

  const openDetail = async (flagId: string) => {
    try {
      const response = await apiFetch(`/admin/feature-flags/${flagId}`);
      if (response.ok) {
        setDetailFlag(await response.json());
      }
    } catch {
      /* ignore */
    }
  };

  const confirmDelete = async (flagId: string) => {
    if (!confirm("Are you sure you want to delete this feature flag?")) return;
    setBusy(true);
    try {
      const response = await apiFetch(`/admin/feature-flags/${flagId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Delete failed");
      setMessage("Feature flag deleted");
      void loadFlags();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const filteredFlags = flags.filter(
    (f) =>
      f.feature_key.toLowerCase().includes(search.toLowerCase()) ||
      f.feature_name.toLowerCase().includes(search.toLowerCase()),
  );

  if (loading)
    return (
      <ContentSkeleton variant="table" label={t("Loading feature flags")} />
    );

  return (
    <UiBox className="mx-auto w-full max-w-[1400px]">
      <UiBox className="flex flex-wrap items-end justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-[.15em] text-forest">
            {t("Platform configuration")}
          </UiText>
          <UiH1 className="mt-1.5 text-3xl font-bold">
            {t("Feature Flags")}
          </UiH1>
          <UiText className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-500">
            {t(
              "Control feature rollouts with percentage-based targeting and plan/company-level rules.",
            )}
          </UiText>
        </UiBox>
        <UiButton
          onClick={() => {
            setFormData({
              feature_key: "",
              enabled: false,
              rollout_percentage: 0,
              target_plans: "",
              target_company_ids: "",
              reason: "",
            });
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white"
        >
          <Plus size={16} /> {t("Create flag")}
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

      <UiSection className="mt-6" aria-label="Feature flags">
        <UiBox className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <UiLabel className="min-w-[280px] text-xs font-semibold">
            {t("Search")}
            <UiInput
              placeholder={t("Search by feature key or name…")}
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
                <UiTh className="text-left">{t("Feature")}</UiTh>
                <UiTh className="text-center">{t("Status")}</UiTh>
                <UiTh className="text-center">{t("Rollout %")}</UiTh>
                <UiTh className="text-center">{t("Target Plans")}</UiTh>
                <UiTh className="text-center">{t("Target Companies")}</UiTh>
                <UiTh className="text-center">{t("Created By")}</UiTh>
                <UiTh className="w-[120px] text-center">{t("Actions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {flags
                .filter(
                  (f) =>
                    f.feature_key
                      .toLowerCase()
                      .includes(search.toLowerCase()) ||
                    f.feature_name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((flag) => (
                  <UiTableRow key={flag.id} className="hover:bg-slate-50/50">
                    <UiTd className="font-medium">
                      {flag.feature_name}{" "}
                      <UiSmall className="text-slate-400 ml-1 font-normal">
                        ({flag.feature_key})
                      </UiSmall>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiSpan
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${flag.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                      >
                        {flag.enabled ? t("Enabled") : t("Disabled")}
                      </UiSpan>
                    </UiTd>
                    <UiTd className="text-center">
                      <UiBox className="inline-flex items-center gap-1">
                        <Percent size={14} className="text-forest" />
                        <UiStrong>{flag.rollout_percentage}%</UiStrong>
                      </UiBox>
                    </UiTd>
                    <UiTd className="text-center text-xs text-slate-500">
                      {flag.target_plans.length
                        ? flag.target_plans.join(", ")
                        : t("All plans")}
                    </UiTd>
                    <UiTd className="text-center">
                      {flag.target_company_count > 0 ? (
                        <UiBox className="inline-flex items-center gap-1">
                          <Users size={14} className="text-slate-400" />
                          <UiSpan>{flag.target_company_count}</UiSpan>
                        </UiBox>
                      ) : (
                        <UiSpan className="text-slate-400">
                          {t("All companies")}
                        </UiSpan>
                      )}
                    </UiTd>
                    <UiTd className="text-center text-xs text-slate-500">
                      {flag.created_by || "—"}
                    </UiTd>
                    <UiTd className="w-[120px] text-center">
                      <div className="inline-flex items-center justify-center gap-1">
                        <button
                          onClick={() => openDetail(flag.id)}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("View details")}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          onClick={() => {
                            setEditFlag(flag);
                            setEditOpen(true);
                          }}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-forest"
                          title={t("Edit")}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => confirmDelete(flag.id)}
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
      {detailFlag && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDetailFlag(null);
          }}
        >
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {detailFlag.feature_name} ({detailFlag.feature_key})
              </DialogTitle>
              <DialogDescription>
                {detailFlag.feature_description}
              </DialogDescription>
            </DialogHeader>
            <div className="p-5 space-y-6 max-h-[70vh] overflow-y-auto">
              <UiSection>
                <UiH2 className="font-bold">{t("Configuration")}</UiH2>
                <UiBox className="mt-3 grid gap-4 sm:grid-cols-3">
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Status")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailFlag.enabled ? t("Enabled") : t("Disabled")}
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Rollout")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailFlag.rollout_percentage}%
                    </UiStrong>
                  </UiBox>
                  <UiBox className="rounded-xl border border-line bg-white p-4">
                    <UiText className="text-xs text-slate-500">
                      {t("Target Companies")}
                    </UiText>
                    <UiStrong className="mt-1">
                      {detailFlag.target_companies.length
                        ? detailFlag.target_companies.length
                        : t("All")}
                    </UiStrong>
                  </UiBox>
                </UiBox>
                {detailFlag.target_plans.length > 0 && (
                  <UiBox className="mt-3 flex flex-wrap gap-2">
                    {detailFlag.target_plans.map((p) => (
                      <UiSpan
                        key={p}
                        className="px-2 py-1 text-xs font-medium bg-forest/10 text-forest rounded"
                      >
                        {p}
                      </UiSpan>
                    ))}
                  </UiBox>
                )}
                {detailFlag.target_companies.length > 0 && (
                  <UiBox className="mt-3 flex flex-wrap gap-2">
                    {detailFlag.target_companies.map((c) => (
                      <UiBadge key={c.id} variant="secondary">
                        {c.name}
                      </UiBadge>
                    ))}
                  </UiBox>
                )}
              </UiSection>

              <UiSection>
                <UiH2 className="font-bold">{t("Audit Log")}</UiH2>
                <div className="mt-3 space-y-3">
                  {detailFlag.audit_log.length === 0 ? (
                    <UiText className="text-sm text-slate-500">
                      {t("No audit entries yet.")}
                    </UiText>
                  ) : (
                    detailFlag.audit_log.map((entry) => (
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
              <DialogTitle>{t("Create Feature Flag")}</DialogTitle>
              <DialogDescription>
                {t("Select a feature and configure its rollout.")}
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => handleSubmit(e, false)}
              className="space-y-4"
            >
              <label className="block text-xs font-semibold">
                {t("Feature")}
                <select
                  value={formData.feature_key}
                  onChange={(e) =>
                    setFormData({ ...formData, feature_key: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t("Select a feature")}</option>
                  {features.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.name} ({f.key})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Enabled")}
                <select
                  value={formData.enabled ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      enabled: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <option value="false">{t("Disabled")}</option>
                  <option value="true">{t("Enabled")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Rollout %")}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.rollout_percentage}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      rollout_percentage: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Plans (comma-separated)")}
                <input
                  value={formData.target_plans}
                  onChange={(e) =>
                    setFormData({ ...formData, target_plans: e.target.value })
                  }
                  placeholder="starter, professional, business"
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave empty for all plans")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Company IDs (comma-separated)")}
                <input
                  value={formData.target_company_ids}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      target_company_ids: e.target.value,
                    })
                  }
                  placeholder="uuid1, uuid2"
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave empty for all companies")}
                </span>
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
                  placeholder={t("Explain why this flag is being created")}
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Required for audit log (8-500 characters)")}
                </span>
              </label>
              {formErrors.reason && (
                <p className="text-xs text-rose-600">{formErrors.reason}</p>
              )}
              {formErrors.rollout_percentage && (
                <p className="text-xs text-rose-600">
                  {formErrors.rollout_percentage}
                </p>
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
                  {busy ? t("Creating…") : t("Create flag")}
                </UiButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Dialog */}
      {editOpen && editFlag && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setEditOpen(false);
              setEditFlag(null);
            }
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("Edit Feature Flag")}</DialogTitle>
              <DialogDescription>
                {t("Modify rollout and targeting for ")}
                {editFlag.feature_name}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-500">
                {t("Feature")}{" "}
                <span className="font-medium">{editFlag.feature_name}</span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Enabled")}
                <select
                  value={formData.enabled ? "true" : "false"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      enabled: e.target.value === "true",
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <option value="false">{t("Disabled")}</option>
                  <option value="true">{t("Enabled")}</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                {t("Rollout %")}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={formData.rollout_percentage}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      rollout_percentage: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Plans (comma-separated)")}
                <input
                  value={formData.target_plans}
                  onChange={(e) =>
                    setFormData({ ...formData, target_plans: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave empty for all plans")}
                </span>
              </label>
              <label className="block text-xs font-semibold">
                {t("Target Company IDs (comma-separated)")}
                <input
                  value={formData.target_company_ids}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      target_company_ids: e.target.value,
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-[10px] text-slate-500">
                  {t("Leave empty for all companies")}
                </span>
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
                  placeholder={t("Explain why this flag is being changed")}
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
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
                    setEditFlag(null);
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
