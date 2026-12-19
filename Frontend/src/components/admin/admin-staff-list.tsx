"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { useDialogs } from "@/components/dialogs";
import { apiFetch, signOut } from "@/lib/api";
import {
  UiButton,
  UiH2,
  UiTable,
  UiTableBody,
  UiTableHead,
  UiTableRow,
  UiTd,
  UiTh,
} from "./admin-ui";

type Staff = {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  mfa_enabled: boolean;
  last_login: string | null;
  is_current: boolean;
};

const roleLabels: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  BILLING_ADMIN: "Billing Admin",
  SUPPORT: "Support",
  READ_ONLY: "Read only",
};

export function AdminStaffList({ revision }: { revision: number }) {
  const { locale, t } = useLanguage();
  const { confirm } = useDialogs();
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    apiFetch("/admin/staff", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: Staff[] = await response.json();
        if (!controller.signal.aborted) setStaff(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [revision, retry]);

  async function revoke(member: Staff) {
    if (busy !== null) return;
    setBusy(member.id);
    setMessage("");
    setActionError("");
    try {
      const prompt = member.is_current
        ? t(
            "Revoke your admin sessions? You will be signed out on this device too.",
          )
        : t(
            "Revoke all admin sessions for {value1}? They will need to sign in again.",
            { value1: member.email },
          );
      if (!(await confirm(prompt))) return;
      const response = await apiFetch(
        `/admin/staff/${member.id}/sessions/revoke`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error();
      if (member.is_current) await signOut(true);
      else
        setMessage(
          t("Admin sessions revoked for {value1}.", { value1: member.email }),
        );
    } catch {
      setActionError(t("Could not revoke admin sessions. Try again."));
    } finally {
      setBusy(null);
    }
  }

  async function updateAccess(
    member: Staff,
    changes: { role?: string; active?: boolean },
  ) {
    if (busy !== null) return;
    const reason =
      window
        .prompt(
          t("Enter a reason for this access change (at least 8 characters):"),
        )
        ?.trim() || "";
    if (reason.length < 8) return;
    setBusy(member.id);
    setMessage("");
    setActionError("");
    try {
      const response = await apiFetch(`/admin/staff/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...changes, reason }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Could not update admin access.");
      setMessage(
        t(
          "Admin access updated for {value1}; affected sessions were revoked.",
          { value1: member.email },
        ),
      );
      setRetry((value) => value + 1);
      if (member.is_current) await signOut(true);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : t("Could not update admin access."),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="admin-staff-heading"
      className="mt-6 rounded-xl border border-line bg-white p-5"
    >
      <UiH2 id="admin-staff-heading" className="font-bold">
        {t("Admin Staff")}
      </UiH2>
      {message && (
        <p className="mt-2 text-sm text-forest" role="status">
          {message}
        </p>
      )}
      {actionError && (
        <p className="mt-2 text-sm text-rose-700" role="alert">
          {actionError}
        </p>
      )}
      {loadError && (
        <p className="mt-3 text-sm text-rose-700" role="alert">
          {t("Could not load admin staff.")}{" "}
          <UiButton
            type="button"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t("Retry")}
          </UiButton>
        </p>
      )}
      {staff === null && !loadError && (
        <p className="mt-3 text-sm text-slate-600" role="status">
          {t("Loading admin staff…")}
        </p>
      )}
      {staff?.length === 0 && (
        <p className="mt-3 text-sm text-slate-600">
          {t("No admin staff found.")}
        </p>
      )}
      {!!staff?.length && (
        <div className="mt-3 overflow-x-auto">
          <UiTable className="w-full min-w-[620px] text-left text-sm">
            <UiTableHead>
              <UiTableRow>
                <UiTh>{t("Staff member")}</UiTh>
                <UiTh>{t("Role")}</UiTh>
                <UiTh>{t("MFA status")}</UiTh>
                <UiTh>{t("Last admin login")}</UiTh>
                <UiTh>{t("Access and sessions")}</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {staff.map((member) => (
                <UiTableRow key={member.id}>
                  <UiTd className="break-all">
                    <span className="block font-medium">
                      {member.name || member.email}
                      {member.is_current && ` · ${t("You")}`}
                    </span>
                    {member.name && (
                      <span className="block text-xs text-slate-600">
                        {member.email}
                      </span>
                    )}
                    {!member.active && (
                      <span className="block text-xs text-slate-600">
                        {t("Inactive")}
                      </span>
                    )}
                  </UiTd>
                  <UiTd>
                    {t(roleLabels[member.role] ?? member.role)}
                    <span className="mt-1 block text-[10px] text-slate-500">
                      {t("MFA required")}
                    </span>
                  </UiTd>
                  <UiTd>
                    {t(member.mfa_enabled ? "Enabled" : "Setup required")}
                  </UiTd>
                  <UiTd>
                    {member.last_login ? (
                      <time dateTime={member.last_login}>
                        {dateTime.format(new Date(member.last_login))}
                      </time>
                    ) : (
                      t("Never")
                    )}
                  </UiTd>
                  <UiTd>
                    <div className="flex flex-wrap gap-2">
                      <UiButton
                        type="button"
                        disabled={
                          busy !== null || loadError || member.is_current
                        }
                        onClick={() => {
                          const nextRole = window
                            .prompt(
                              `${t("Enter role")}: ${Object.keys(roleLabels).join(", ")}`,
                              member.role,
                            )
                            ?.trim()
                            .toUpperCase();
                          if (nextRole && nextRole in roleLabels)
                            void updateAccess(member, { role: nextRole });
                        }}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
                      >
                        {t("Change role")}
                      </UiButton>
                      <UiButton
                        type="button"
                        disabled={
                          busy !== null || loadError || member.is_current
                        }
                        onClick={() =>
                          void updateAccess(member, { active: !member.active })
                        }
                        className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
                      >
                        {t(member.active ? "Deactivate" : "Activate")}
                      </UiButton>
                      <UiButton
                        type="button"
                        disabled={busy !== null || loadError}
                        onClick={() => void revoke(member)}
                        aria-label={t("Revoke admin sessions for {value1}", {
                          value1: member.email,
                        })}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
                      >
                        {t(
                          busy === member.id ? "Revoking…" : "Revoke sessions",
                        )}
                      </UiButton>
                    </div>
                  </UiTd>
                </UiTableRow>
              ))}
            </UiTableBody>
          </UiTable>
        </div>
      )}
    </section>
  );
}
