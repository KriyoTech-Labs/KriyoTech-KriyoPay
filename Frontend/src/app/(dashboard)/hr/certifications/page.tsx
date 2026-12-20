"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Award,
  BadgeCheck,
  CalendarX,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
  hrSecondary,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Certification = {
  id: string;
  employee_id: string;
  employee_name: string;
  verification_id: string;
  name: string;
  issuing_authority: string;
  issue_date: string;
  expiry_date: string | null;
  is_expired: boolean;
};
type Verified = {
  verification_id: string;
  name: string;
  issuing_authority: string;
  issue_date: string;
  expiry_date: string | null;
  is_expired: boolean;
  is_valid: boolean;
};
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };

export default function HRCertificationsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Certification[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [view, setView] = useState<"records" | "create">("records");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState<Verified | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [certifications, profile] = await Promise.all([
        apiFetch("/hr/certifications"),
        apiFetch("/auth/me"),
      ]);
      const body = await certifications.json();
      if (!certifications.ok)
        throw new Error(
          body.detail || body.error || "Could not load certifications.",
        );
      setRows(body);
      if (profile.ok) {
        const user = await profile.json();
        const manager = ["OWNER", "HR"].includes(user.role);
        setCanManage(manager);
        if (manager) {
          const response = await apiFetch("/hr/employees?page_size=100");
          if (response.ok) {
            const directory: Directory = await response.json();
            setEmployees(
              directory.results.filter(
                (employee) => employee.status === "ACTIVE",
              ),
            );
          }
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load certifications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (!values.employee_id) delete values.employee_id;
    setBusy(true);
    setMessage("");
    setVerified(null);
    try {
      const response = await apiFetch("/hr/certifications", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not save certification.",
        );
      form.reset();
      setView("records");
      setMessage(t("Certification saved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save certification.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verify(code: string) {
    setBusy(true);
    setMessage("");
    setVerified(null);
    try {
      const response = await apiFetch(
        `/hr/certifications/verify/${encodeURIComponent(code)}`,
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not verify certification.",
        );
      setVerified(body);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not verify certification.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateExpiry(
    row: Certification,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const expiry = values.get("expiry_date");
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/certifications/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ expiry_date: expiry || null }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update certification.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update certification.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const visible = rows.filter(
    (row) =>
      (filter === "ALL" || (filter === "EXPIRED") === row.is_expired) &&
      [
        row.name,
        row.employee_name,
        row.issuing_authority,
        row.verification_id,
      ].some((value) =>
        value.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Certifications"
        description="Track certification records, expiry dates, and workspace verification."
        metrics={[
          { label: "Total certifications", value: rows.length, icon: Award },
          {
            label: "Current",
            value: rows.filter((row) => !row.is_expired).length,
            icon: BadgeCheck,
          },
          {
            label: "Expired",
            value: rows.filter((row) => row.is_expired).length,
            icon: CalendarX,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      {verified && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck size={18} />
            {verified.is_valid
              ? t("Certification verified")
              : t("Certification expired")}
          </div>
          <p className="mt-1">
            {verified.name} · {verified.issuing_authority} ·{" "}
            {verified.issue_date}
            {verified.expiry_date ? " – " + verified.expiry_date : ""}
          </p>
          <p className="mt-1 text-xs">
            {t("Verification code")} · {verified.verification_id}
          </p>
        </div>
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Certification records", icon: ShieldCheck },
        { id: "create", label: "Add certification", icon: Award },
      ]} />
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading certifications")} />
      ) : (
        <div className="grid gap-5">
          {view === "create" && <section className={hrCard}>
            <HRPanelHeading
              title="Add a certification"
              description="Record certification metadata and dates."
              icon={Award}
            />
            <form
              onSubmit={(event) => void add(event)}
              className="mt-5 grid gap-4"
            >
              {canManage && (
                <label className="text-xs font-semibold text-slate-600">
                  {t("Employee")}
                  <select name="employee_id" required className={field}>
                    <option value="">{t("Select employee")}</option>
                    {employees.map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.full_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="text-xs font-semibold text-slate-600">
                {t("Certification name")}
                <input
                  name="name"
                  required
                  minLength={3}
                  maxLength={200}
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Issuing authority")}
                <input
                  name="issuing_authority"
                  required
                  minLength={2}
                  maxLength={120}
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Issue date")}
                <input
                  name="issue_date"
                  type="date"
                  required
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Expiry date (optional)")}
                <input name="expiry_date" type="date" className={field} />
              </label>
              <button
                disabled={busy}
                className={hrButton + " justify-self-start"}
              >
                {t("Save certification")}
              </button>
            </form>
          </section>}
          {view === "records" && <section className={hrCard}>
            <HRPanelHeading
              title="Certification records"
              description="Verify records and manage expiry dates."
              icon={ShieldCheck}
            />
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search certifications")}
                  placeholder={t("Search certifications")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <select
                aria-label={t("Filter by status")}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {["ALL", "CURRENT", "EXPIRED"].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-4 space-y-3">
              {visible.map((row) => (
                <article
                  key={row.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {row.name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {row.employee_name} · {row.issuing_authority}
                      </p>
                    </div>
                    <span
                      className={
                        row.is_expired
                          ? "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"
                          : "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                      }
                    >
                      {t(row.is_expired ? "Expired" : "Current")}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    {row.issue_date}
                    {row.expiry_date ? " → " + row.expiry_date : ""}
                  </p>
                  <p className="mt-1 break-all text-xs text-slate-500">
                    {t("Verification code")} · {row.verification_id}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void verify(row.verification_id)}
                    className={hrSecondary + " mt-3"}
                  >
                    {t("Verify")}
                  </button>
                  {canManage && (
                    <form
                      onSubmit={(event) => void updateExpiry(row, event)}
                      className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3"
                    >
                      <label className="text-xs font-semibold text-slate-600">
                        {t("Update expiry date")}
                        <input
                          name="expiry_date"
                          type="date"
                          defaultValue={row.expiry_date || ""}
                          className={field}
                        />
                      </label>
                      <button disabled={busy} className={hrSecondary}>
                        {t("Save expiry")}
                      </button>
                    </form>
                  )}
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No certifications found.")}
                </p>
              )}
            </div>
          </section>}
        </div>
      )}
    </main>
  );
}
