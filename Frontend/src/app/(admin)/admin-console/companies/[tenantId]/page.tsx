"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage, translateLabel } from "@/components/language-provider";
import { GroupedFeatureAccess } from "@/components/admin/feature-catalog";
import { ProductAccessControls } from "@/components/admin/product-access-controls";
import { useAdminIdentity } from "@/components/admin/admin-context";
import { PageSkeleton } from "@/components/content-skeleton";
import {
  UiAlert,
  UiBox,
  UiButton,
  UiH1,
  UiH2,
  UiInput,
  UiLabel,
  UiSection,
  UiSmall,
  UiSpan,
  UiStrong,
  UiText,
} from "@/components/admin/admin-ui";
import { useDialogs } from "@/components/dialogs";
import { AppLink as Link } from "@/components/admin/admin-ui";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import type { ProductAccess } from "@/lib/icon-products";
type Detail = {
  company: {
    id: string;
    name: string;
    workspace_key: string;
    owner_email: string;
  };
  users: {
    id: string;
    email: string;
    name: string;
    role: string;
    active: boolean;
  }[];
  invitations: {
    id: string;
    email: string;
    role: string;
    expires_at: string;
    accepted_at: string | null;
    status: string;
    error_message: string;
  }[];
  pilot_checklist: {
    key: string;
    label: string;
    done: boolean;
    current: number;
    target: number;
  }[];
  subscriptions: {
    id: string;
    plan_name: string;
    status: string;
    billing_cycle: string;
    trial_ends_at: string | null;
  }[];
  entitlements: {
    products?: ProductAccess;
    features: Record<
      string,
      {
        enabled: boolean;
        limit_value: number | null;
        source: string;
        name?: string;
        solution_name?: string;
        monthly_price?: number | null;
        price_basis?: string;
      }
    >;
  };
  usage: {
    id: string;
    metric: string;
    used_count: number;
    limit_value: number | null;
    period_start: string;
  }[];
  notes?: {
    id: string;
    body: string;
    follow_up_date: string | null;
    created_at: string;
    created_by_email: string;
    completed_at: string | null;
    completed_by_email: string;
    is_overdue: boolean;
  }[];
  payments?: {
    id: string;
    amount: number;
    currency: string;
    status: string;
    created_at: string;
  }[];
  audit?: {
    id: string;
    action: string;
    actor_email: string;
    created_at: string;
    reason: string;
  }[];
  activity?: {
    id: string;
    category: "ONBOARDING" | "INVITATION" | "BILLING" | "ADMIN" | "FOLLOW_UP";
    title: string;
    occurred_at: string;
    detail: string;
    actor_email: string;
  }[];
};
const states = [
  "ONBOARDING",
  "TRIAL",
  "ACTIVE",
  "PAST_DUE",
  "GRACE_PERIOD",
  "SUSPENDED",
  "CANCELLED",
  "CHURNED",
];
export default function CompanyDetailPage() {
  const { t } = useLanguage();
  const { confirm } = useDialogs();
  const isSuperAdmin = useAdminIdentity()?.role === "SUPER_ADMIN";
  const params = useParams<{
    tenantId: string;
  }>();
  const tenantId = params?.tenantId;
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [deleteName, setDeleteName] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [featureBusy, setFeatureBusy] = useState(false);
  const [inviteBusy, setInviteBusy] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await apiFetch(`/admin/companies/${tenantId}`);
    if (r.ok) setData(await r.json());
    else setMessage("Company details could not be loaded.");
  }, [tenantId]);
  useEffect(() => {
    if (tenantId) void load();
  }, [tenantId, load]);
  useEffect(() => {
    if (!data) return;
    function focusInvitation() {
      const hash = window.location.hash;
      if (hash.startsWith("#invitation-"))
        document
          .getElementById(hash.slice(1))
          ?.scrollIntoView?.({ block: "center" });
      else if (hash === "#pilot-checklist")
        document
          .getElementById("pilot-checklist")
          ?.scrollIntoView?.({ block: "start" });
      else if (hash === "#company-notes")
        document
          .getElementById("company-notes")
          ?.scrollIntoView?.({ block: "start" });
    }
    focusInvitation();
    window.addEventListener("hashchange", focusInvitation);
    return () => window.removeEventListener("hashchange", focusInvitation);
  }, [data]);
  async function changeState(status: string) {
    if (!reason.trim()) {
      setMessage("Enter a reason before changing lifecycle status.");
      return;
    }
    if (
      ["SUSPENDED", "CANCELLED", "CHURNED"].includes(status) &&
      !(await confirm(
        `Change ${data?.company.name} to ${status.replaceAll("_", " ")}? This restricts company access.`,
      ))
    )
      return;
    const r = await apiFetch(`/admin/companies/${tenantId}/lifecycle`, {
      method: "POST",
      body: JSON.stringify({ status, reason }),
    });
    const body = await r.json();
    if (!r.ok) {
      setMessage(body.error || "Lifecycle update failed.");
      return;
    }
    setReason("");
    setMessage(`Company status changed to ${status}.`);
    void load();
  }
  async function setEntitlement(feature_key: string, enabled: boolean) {
    if (featureBusy) return;
    setFeatureBusy(true);
    try {
      const r = await apiFetch(`/admin/companies/${tenantId}/entitlements`, {
        method: "PATCH",
        body: JSON.stringify({
          feature_key,
          enabled,
          reason: reason || "Company detail admin change",
        }),
      });
      if (!r.ok) throw new Error("Could not update entitlement.");
      await load();
      setMessage("Feature override recorded and audited.");
    } catch {
      setMessage("Could not update entitlement. Please retry.");
    } finally {
      setFeatureBusy(false);
    }
  }
  async function resendInvitation(invitationId: string) {
    if (
      inviteBusy ||
      !(await confirm(
        "Create a fresh invitation link? Any previous link for this invitation will stop working.",
      ))
    )
      return;
    setInviteBusy(invitationId);
    try {
      const response = await apiFetch(
        `/admin/companies/${tenantId}/invitations/${invitationId}/resend`,
        { method: "POST" },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Could not resend invitation.");
      setMessage(
        `A fresh invitation for ${body.email} is queued for delivery.`,
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not resend invitation.",
      );
    } finally {
      setInviteBusy("");
    }
  }
  async function saveCompanyNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (noteBusy || !noteBody.trim()) return;
    setNoteBusy(true);
    try {
      const response = await apiFetch(`/admin/companies/${tenantId}/notes`, {
        method: "POST",
        body: JSON.stringify({
          body: noteBody.trim(),
          follow_up_date: followUpDate || null,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Could not save company note.");
      setNoteBody("");
      setFollowUpDate("");
      setMessage("Company note saved.");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save company note.",
      );
    } finally {
      setNoteBusy(false);
    }
  }
  async function completeFollowUp(noteId: string) {
    if (noteBusy) return;
    setNoteBusy(true);
    try {
      const response = await apiFetch(
        `/admin/companies/${tenantId}/notes/${noteId}/complete`,
        { method: "POST" },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Could not complete follow-up.");
      setMessage("Follow-up marked complete.");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete follow-up.",
      );
    } finally {
      setNoteBusy(false);
    }
  }
  async function updateMember(
    memberId: string,
    changes: { role?: string; active?: boolean },
  ) {
    const adminReason =
      window
        .prompt(
          "Enter a reason for this member access change (at least 8 characters):",
        )
        ?.trim() || "";
    if (adminReason.length < 8) return;
    const response = await apiFetch(
      `/admin/companies/${tenantId}/members/${memberId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ ...changes, reason: adminReason }),
      },
    );
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "Could not update member access.");
      return;
    }
    setMessage("Member access updated and recorded in the audit trail.");
    await load();
  }
  async function transferOwnership(memberId: string) {
    const selected = data?.users.find((member) => member.id === memberId);
    if (
      !selected ||
      !(await confirm(
        `Transfer company ownership to ${selected.email}? Current owners will become Finance members.`,
      ))
    )
      return;
    const adminReason =
      window
        .prompt(
          "Enter a reason for the ownership transfer (at least 8 characters):",
        )
        ?.trim() || "";
    if (adminReason.length < 8) return;
    const response = await apiFetch(
      `/admin/companies/${tenantId}/ownership/transfer`,
      {
        method: "POST",
        body: JSON.stringify({ membership_id: memberId, reason: adminReason }),
      },
    );
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "Could not transfer ownership.");
      return;
    }
    setMessage(`Ownership transferred to ${body.owner}.`);
    await load();
  }
  async function recoverMember(memberId: string) {
    const adminReason =
      window
        .prompt(
          "Enter a reason for sending account recovery (at least 8 characters):",
        )
        ?.trim() || "";
    if (adminReason.length < 8) return;
    const response = await apiFetch(
      `/admin/companies/${tenantId}/members/${memberId}/recover`,
      { method: "POST", body: JSON.stringify({ reason: adminReason }) },
    );
    const body = await response.json();
    setMessage(
      response.ok
        ? body.detail
        : body.error || "Could not send account recovery instructions.",
    );
  }
  async function deleteCompany() {
    if (deleteName !== data?.company.name || deleteReason.trim().length < 8) {
      setMessage(
        "Type the exact company name and provide a reason of at least 8 characters.",
      );
      return;
    }
    if (
      !(await confirm(
        `Delete ${data.company.name}? Member access will be revoked. Accounting and audit data will be retained.`,
      ))
    )
      return;
    const r = await apiFetch(`/admin/companies/${tenantId}`, {
      method: "DELETE",
      body: JSON.stringify({ confirm_name: deleteName, reason: deleteReason }),
    });
    const body = await r.json();
    if (!r.ok) {
      setMessage(body.error || "Company deletion failed.");
      return;
    }
    router.push("/admin-console/companies");
  }
  if (!data)
    return message ? (
      <UiText role="alert" className="text-sm text-slate-500">
        <ProviderMessage message={message} />
      </UiText>
    ) : (
      <PageSkeleton variant="form" label={t("Loading company details")} />
    );
  const pilotComplete = data.pilot_checklist.filter((item) => item.done).length;
  const subscription = data.subscriptions[0];
  return (
    <UiBox>
      <Link
        href="/admin-console/companies"
        className="text-xs font-semibold text-forest"
      >
        {t("← Companies")}
      </Link>
      <UiBox className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <UiBox>
          <UiText className="text-[10px] font-bold uppercase tracking-wider text-forest">
            {t("Customer account")}
          </UiText>
          <UiH1 className="mt-2 text-3xl font-bold">{data.company.name}</UiH1>
          <UiText className="mt-1 text-sm text-slate-500">
            {data.company.workspace_key}
            {t(" · Owner ")}
            {data.company.owner_email || t("pending")}
          </UiText>
        </UiBox>
        {!isSuperAdmin && (
          <UiBox className="rounded-xl border border-line bg-white px-4 py-3 text-sm">
            <UiText className="text-xs text-slate-500">
              {t("Current subscription")}
            </UiText>
            <UiStrong>
              {subscription?.plan_name || t("No plan")} ·{" "}
              {subscription?.status || "—"}
            </UiStrong>
          </UiBox>
        )}
      </UiBox>
      {message && (
        <UiAlert
          role="status"
          className="mt-4 rounded-lg border border-line bg-white p-3 text-sm"
        >
          <ProviderMessage message={message} />
        </UiAlert>
      )}
      {isSuperAdmin && (
        <UiSection
          id="company-notes"
          className="mt-5 scroll-mt-5 rounded-xl border border-line bg-white p-5"
        >
          <UiH2 className="font-bold">{t("Company notes and follow-ups")}</UiH2>
          <UiText className="mt-1 text-xs text-slate-500">
            {t(
              "Private internal notes for Super Admins. Add a due date to create a follow-up reminder.",
            )}
          </UiText>
          <form
            onSubmit={(event) => void saveCompanyNote(event)}
            className="mt-4 grid gap-3 md:grid-cols-[1fr_190px_auto]"
          >
            <label className="text-xs font-semibold text-slate-600">
              {t("Internal note")}
              <textarea
                required
                maxLength={2000}
                value={noteBody}
                onChange={(event) => setNoteBody(event.target.value)}
                className="mt-1.5 min-h-20 w-full rounded-lg border border-line p-3 text-sm font-normal"
                placeholder={t("Add account context or next steps")}
              />
            </label>
            <UiLabel className="text-xs font-semibold text-slate-600">
              {t("Follow-up date (optional)")}
              <UiInput
                type="date"
                value={followUpDate}
                onChange={(event) => setFollowUpDate(event.target.value)}
                className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm font-normal"
              />
            </UiLabel>
            <UiButton
              type="submit"
              disabled={noteBusy || !noteBody.trim()}
              className="self-end rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {t(noteBusy ? "Saving…" : "Add note")}
            </UiButton>
          </form>
          <UiBox className="mt-4 space-y-3">
            {data.notes?.length ? (
              data.notes.map((note) => (
                <UiBox
                  key={note.id}
                  className="rounded-lg border border-line p-3"
                >
                  <UiBox className="flex flex-wrap items-start justify-between gap-3">
                    <UiBox className="min-w-0 flex-1">
                      <UiText className="whitespace-pre-wrap text-sm">
                        {note.body}
                      </UiText>
                      <UiText className="mt-2 text-[11px] text-slate-500">
                        {t("Added ")}
                        {new Date(note.created_at).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}
                        {note.created_by_email && (
                          <> · {note.created_by_email}</>
                        )}
                        {note.follow_up_date && (
                          <>
                            {" "}
                            · {t("Follow-up ")}
                            {note.follow_up_date}
                          </>
                        )}
                      </UiText>
                      {note.completed_at && (
                        <UiText className="mt-1 text-[11px] text-emerald-700">
                          {t("Completed ")}
                          {new Date(note.completed_at).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                          {note.completed_by_email && (
                            <> · {note.completed_by_email}</>
                          )}
                        </UiText>
                      )}
                    </UiBox>
                    {note.is_overdue && (
                      <UiSpan className="rounded-full bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-800">
                        {t("Overdue")}
                      </UiSpan>
                    )}
                    {note.follow_up_date && !note.completed_at && (
                      <UiButton
                        type="button"
                        disabled={noteBusy}
                        onClick={() => void completeFollowUp(note.id)}
                        className="text-xs font-semibold text-forest underline disabled:opacity-50"
                      >
                        {t("Mark complete")}
                      </UiButton>
                    )}
                  </UiBox>
                </UiBox>
              ))
            ) : (
              <UiText className="text-xs text-slate-500">
                {t("No company notes yet.")}
              </UiText>
            )}
          </UiBox>
        </UiSection>
      )}
      {isSuperAdmin && tenantId && (
        <div className="mt-5">
          <ProductAccessControls
            key={tenantId}
            companyId={tenantId}
            onGranted={() => void load()}
            summary={{
              planName: subscription?.plan_name,
              status: subscription?.status,
              products: data.entitlements.products,
            }}
            onSaved={(products) =>
              setData((current) =>
                current && current.company.id === tenantId
                  ? {
                      ...current,
                      entitlements: { ...current.entitlements, products },
                    }
                  : current,
              )
            }
          />
        </div>
      )}
      <UiSection
        id="pilot-checklist"
        className="mt-5 rounded-xl border border-line bg-white p-5"
      >
        <UiBox className="flex flex-wrap items-center justify-between gap-2">
          <UiH2 className="font-bold">{t("Pilot onboarding checklist")}</UiH2>
          <UiStrong className="text-xs text-forest">
            {pilotComplete}
            {t(" of ")}
            {data.pilot_checklist.length}
            {t(" complete")}
          </UiStrong>
        </UiBox>
        <UiText className="mt-1 text-xs text-slate-500">
          {t(
            "Progress is calculated from workspace activity and refreshes when this record is reloaded. The sample targets follow the pilot checklist.",
          )}
        </UiText>
        <UiBox className="mt-3 grid gap-2 md:grid-cols-2">
          {data.pilot_checklist.map((item) => (
            <UiBox
              key={item.key}
              className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs"
            >
              <UiSpan>
                {item.done ? "✓" : "○"} {translateLabel(item.label, t)}
              </UiSpan>
              <UiStrong
                className={item.done ? "text-forest" : "text-slate-500"}
              >
                {item.current} / {item.target}
              </UiStrong>
            </UiBox>
          ))}
        </UiBox>
      </UiSection>
      <UiSection className="mt-5 rounded-xl border border-line bg-white p-5">
        <UiH2 className="font-bold">{t("Lifecycle control")}</UiH2>
        <UiText className="mt-1 text-xs text-slate-500">
          {t(
            "Every transition requires a reason and creates an append-only audit event.",
          )}
        </UiText>
        <UiBox className="mt-4 flex flex-wrap gap-2">
          <UiInput
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("Reason for change")}
            className="min-h-10 min-w-[220px] flex-1 rounded-lg border border-line px-3 text-sm"
          />
          {states.map((state) => (
            <UiButton
              key={state}
              onClick={() => void changeState(state)}
              className="rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:bg-slate-50"
            >
              {state.replaceAll("_", " ")}
            </UiButton>
          ))}
        </UiBox>
      </UiSection>
      <UiSection className="mt-5 rounded-xl border border-rose-200 bg-white p-5">
        <UiH2 className="font-bold text-rose-800">{t("Delete company")}</UiH2>
        <UiText className="mt-1 text-xs leading-5 text-slate-600">
          {t(
            "Revokes all workspace member access and removes this company from the active portfolio. Billing, invoice, and audit records are retained for accounting and compliance. This action is audited.",
          )}
        </UiText>
        <UiBox className="mt-4 grid gap-3 md:grid-cols-2">
          <UiLabel className="text-xs font-semibold text-slate-600">
            {t("Type ")}
            <UiStrong>{data.company.name}</UiStrong>
            {t(" to confirm")}
            <UiInput
              value={deleteName}
              onChange={(e) => setDeleteName(e.target.value)}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
            />
          </UiLabel>
          <UiLabel className="text-xs font-semibold text-slate-600">
            {t("Reason")}
            <UiInput
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              minLength={8}
              placeholder={t("Required for the audit record")}
              className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm"
            />
          </UiLabel>
        </UiBox>
        <UiButton
          onClick={() => void deleteCompany()}
          className="mt-3 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800"
        >
          {t("Delete company and revoke access")}
        </UiButton>
        <UiText className="mt-2 text-[10px] text-slate-400">
          {t("Super Admin permission required.")}
        </UiText>
      </UiSection>
      <UiBox className="mt-5 grid gap-4 xl:grid-cols-2">
        <UiSection className="rounded-xl border border-line bg-white p-5 xl:col-span-2">
          <UiH2 className="font-bold">{t("Feature access")}</UiH2>
          <UiText className="mt-1 text-xs text-slate-500">
            {t(
              "Changes apply to every user in this company and are audited. Sidebar access refreshes within 10 seconds; API permissions are checked on each request. Company overrides take priority over plan defaults.",
            )}
          </UiText>
          <GroupedFeatureAccess
            features={Object.entries(data.entitlements.features || {}).map(
              ([key, item]) => ({
                key,
                name: item.name || key.replaceAll("_", " "),
                description: "",
                ...item,
              }),
            )}
            busy={featureBusy}
            onToggle={(key, enabled) => void setEntitlement(key, enabled)}
          />
        </UiSection>
        <UiSection className="rounded-xl border border-line bg-white p-5">
          <UiH2 className="font-bold">{t("Users and usage")}</UiH2>
          <UiBox className="mt-3 space-y-2">
            {data.users.map((user) => (
              <UiBox
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs"
              >
                <UiSpan>
                  {user.name || user.email}
                  <UiSmall className="ml-2 text-slate-500">
                    {user.email}
                  </UiSmall>
                  <UiSmall className="ml-2 font-semibold">
                    {user.role}
                    {!user.active ? " · Inactive" : ""}
                  </UiSmall>
                </UiSpan>
                {isSuperAdmin && (
                  <UiBox className="flex flex-wrap gap-2">
                    <select
                      aria-label={`Role for ${user.email}`}
                      value={user.role}
                      onChange={(event) =>
                        void updateMember(user.id, { role: event.target.value })
                      }
                      className="rounded-lg border border-line px-2 py-1"
                    >
                      <option value="OWNER">OWNER</option>
                      <option value="FINANCE">FINANCE</option>
                      <option value="PURCHASE">PURCHASE</option>
                      <option value="STORE">STORE</option>
                      <option value="APPROVER">APPROVER</option>
                      <option value="AUDITOR">AUDITOR</option>
                      <option value="HR">HR</option>
                      <option value="EMPLOYEE">EMPLOYEE</option>
                      <option value="DRIVER">DRIVER</option>
                      <option value="FLEET">FLEET</option>
                    </select>
                    <UiButton
                      onClick={() =>
                        void updateMember(user.id, { active: !user.active })
                      }
                      className="rounded-lg border border-line px-2 py-1"
                    >
                      {user.active ? t("Revoke access") : t("Restore access")}
                    </UiButton>
                    <UiButton
                      disabled={!user.active}
                      onClick={() => void recoverMember(user.id)}
                      className="rounded-lg border border-line px-2 py-1"
                    >
                      {t("Send recovery")}
                    </UiButton>
                    {user.role !== "OWNER" && user.active && (
                      <UiButton
                        onClick={() => void transferOwnership(user.id)}
                        className="rounded-lg border border-line px-2 py-1"
                      >
                        {t("Transfer ownership")}
                      </UiButton>
                    )}
                  </UiBox>
                )}
              </UiBox>
            ))}
            {data.usage.map((row) => (
              <UiBox
                key={row.id}
                className="flex justify-between border-t border-line py-2 text-xs"
              >
                <UiSpan>
                  {row.metric} · {row.period_start}
                </UiSpan>
                <UiStrong>
                  {row.used_count} / {row.limit_value ?? "∞"}
                </UiStrong>
              </UiBox>
            ))}
          </UiBox>
        </UiSection>
        <UiSection className="rounded-xl border border-line bg-white p-5">
          <UiH2 className="font-bold">{t("Invitations")}</UiH2>
          <UiText className="mt-1 text-xs text-slate-500">
            {t(
              "Provider acceptance is not proof the email reached an inbox. Local console-backend messages are marked separately. Reissuing creates a new, seven-day link.",
            )}
          </UiText>
          <UiBox className="mt-3 space-y-2">
            {data.invitations.length ? (
              data.invitations.map((invitation) => (
                <UiBox
                  key={invitation.id}
                  id={`invitation-${invitation.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs target:ring-2 target:ring-forest"
                >
                  <UiBox>
                    <UiStrong>{invitation.email}</UiStrong>
                    <UiText className="mt-1 text-slate-500">
                      {invitation.role} ·{" "}
                      {invitation.status === "CONSOLE_ONLY"
                        ? t("Console only (email not delivered)")
                        : invitation.status.replaceAll("_", " ")}
                      {t(" · expires ")}
                      {new Date(invitation.expires_at).toLocaleDateString(
                        "en-IN",
                      )}
                    </UiText>
                    {invitation.error_message && (
                      <UiText className="mt-1 text-rose-700">
                        <ProviderMessage message={invitation.error_message} />
                      </UiText>
                    )}
                  </UiBox>
                  {!invitation.accepted_at && (
                    <UiButton
                      disabled={!!inviteBusy}
                      onClick={() => void resendInvitation(invitation.id)}
                      className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      {inviteBusy === invitation.id
                        ? t("Queueing…")
                        : t("Reissue invitation")}
                    </UiButton>
                  )}
                </UiBox>
              ))
            ) : (
              <UiText className="text-xs text-slate-500">
                {t("No invitations yet.")}
              </UiText>
            )}
          </UiBox>
        </UiSection>
      </UiBox>
      <UiSection className="mt-5 rounded-xl border border-line bg-white p-5">
        <UiBox className="flex flex-wrap items-center justify-between gap-2">
          <UiH2 className="font-bold">{t("Activity timeline")}</UiH2>
          <UiText className="text-xs text-slate-500">
            {t(
              "Onboarding, invitations, billing, follow-ups, and admin actions",
            )}
          </UiText>
        </UiBox>
        <UiBox className="mt-4 space-y-3">
          {data.activity?.length ? (
            data.activity.map((item) => (
              <UiBox
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-3 border-l-2 border-slate-200 py-2 pl-4"
              >
                <UiBox className="min-w-0 flex-1">
                  <UiBox className="flex flex-wrap items-center gap-2">
                    <UiSpan className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                      {t(
                        item.category === "ADMIN"
                          ? "Admin action"
                          : item.category === "FOLLOW_UP"
                            ? "Follow-up"
                            : item.category.charAt(0) +
                              item.category.slice(1).toLowerCase(),
                      )}
                    </UiSpan>
                    <UiStrong className="text-sm">{t(item.title)}</UiStrong>
                  </UiBox>
                  {item.detail && (
                    <UiText className="mt-1 text-xs text-slate-600">
                      {item.detail}
                    </UiText>
                  )}
                </UiBox>
                <UiSmall className="text-xs text-slate-500">
                  {new Date(item.occurred_at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                  {item.actor_email && (
                    <>
                      {" "}
                      · {t("by ")}
                      {item.actor_email}
                    </>
                  )}
                </UiSmall>
              </UiBox>
            ))
          ) : (
            <UiText className="text-xs text-slate-500">
              {t("No activity recorded yet.")}
            </UiText>
          )}
        </UiBox>
      </UiSection>
    </UiBox>
  );
}
