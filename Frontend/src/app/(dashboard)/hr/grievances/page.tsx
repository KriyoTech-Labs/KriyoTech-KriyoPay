"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MessageSquare, Clock, ClipboardCheck } from "lucide-react";
import {
  HRSearch,
  hrCard,
  hrField as field,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Grievance = {
  id: string;
  employee_name: string;
  against_employee_id: string | null;
  subject: string;
  description: string;
  status: string;
  investigator_id: string | null;
  investigation_notes: string | null;
  meeting_scheduled_at: string | null;
};
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };

export default function HRGrievancesPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Grievance[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [grievances, profile] = await Promise.all([
        apiFetch("/hr/grievances"),
        apiFetch("/auth/me"),
      ]);
      const body = await grievances.json();
      if (!grievances.ok)
        throw new Error(
          body.detail || body.error || "Could not load grievances.",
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
        error instanceof Error ? error.message : "Could not load grievances.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function file(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    if (!data.against_employee_id) delete data.against_employee_id;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/grievances", {
        method: "POST",
        body: JSON.stringify(data),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not file grievance.",
        );
      form.reset();
      setView("records");
      setMessage(t("Grievance submitted."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not file grievance.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function investigate(
    row: Grievance,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const data = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    if (!data.investigator_id) delete data.investigator_id;
    if (!data.meeting_scheduled_at) delete data.meeting_scheduled_at;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/grievances/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update grievance.",
        );
      setMessage(t("Investigation updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update grievance.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [view, setView] = useState<"records" | "create">("records");
  const [search, setSearch] = useState("");
  const visible = rows.filter((row) =>
    [row.subject, row.status, canManage ? row.employee_name : ""].some(
      (value) =>
        (value || "").toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Employee grievances"
        description="Manage confidential reports and HR investigations."
        metrics={[
          { label: "Grievances", value: rows.length, icon: MessageSquare },
          {
            label: "Investigating",
            value: rows.filter((row) => row.status === "INVESTIGATING").length,
            icon: Clock,
          },
          {
            label: "Resolved",
            value: rows.filter((row) => row.status === "RESOLVED").length,
            icon: ClipboardCheck,
          },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Grievance records", icon: ClipboardCheck },
        { id: "create", label: "File a grievance", icon: MessageSquare },
      ]} />
      {view === "create" && <section className={hrCard}>
        <h2 className="text-lg font-semibold text-slate-900">{t("File a grievance")}</h2>
        <form
          onSubmit={(event) => void file(event)}
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          <label className="text-xs font-semibold text-slate-600">
            {t("Subject")}
            <input name="subject" required maxLength={200} className={field} />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Against employee (optional)")}
            <select name="against_employee_id" className={field}>
              <option value="">{t("Prefer not to specify")}</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.full_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            {t("Details")}
            <textarea
              name="description"
              required
              maxLength={2000}
              rows={4}
              className={`${field} py-2`}
            />
          </label>
          <button
            disabled={busy}
            className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("Submit confidential grievance")}
          </button>
        </form>
      </section>}
      {view === "records" && <>

      <section className={hrCard}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">
          {t("Grievance records")}
        </h2>
        <HRSearch
          value={search}
          onChange={setSearch}
          label="Search grievances"
        />
      </section>
      {loading ? (
        <div className="mt-5">
          <ContentSkeleton variant="table" label={t("Loading grievances")} />
        </div>
      ) : (
        <section className="mt-5 space-y-3">
          {visible.length === 0 ? (
            <p className="rounded-2xl border border-slate-200/80 bg-white px-5 py-8 text-sm text-slate-500">
              {t("No grievances found.")}
            </p>
          ) : (
            visible.map((row) => (
              <article
                key={row.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {row.subject}
                    </h2>
                    {canManage && (
                      <p className="mt-1 text-xs text-slate-500">
                        {row.employee_name}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">
                    {t(row.status)}
                  </span>
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {row.description}
                </p>
                {canManage && (
                  <form
                    onSubmit={(event) => void investigate(row, event)}
                    className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2"
                  >
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Investigation status")}
                      <select
                        name="status"
                        defaultValue={row.status}
                        className={field}
                      >
                        <option value="SUBMITTED">{t("Submitted")}</option>
                        <option value="INVESTIGATING">
                          {t("Investigating")}
                        </option>
                        <option value="RESOLVED">{t("Resolved")}</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Investigator")}
                      <select
                        name="investigator_id"
                        defaultValue={row.investigator_id || ""}
                        className={field}
                      >
                        <option value="">{t("Unassigned")}</option>
                        {employees.map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Investigation notes (HR only)")}
                      <textarea
                        name="investigation_notes"
                        defaultValue={row.investigation_notes || ""}
                        maxLength={2000}
                        rows={3}
                        className={`${field} py-2`}
                      />
                    </label>
                    <button
                      disabled={busy}
                      className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {t("Save investigation")}
                    </button>
                  </form>
                )}
                {canManage && row.meeting_scheduled_at && (
                  <p className="mt-3 text-xs text-slate-500">
                    {t("Meeting scheduled")}:{" "}
                    {new Date(row.meeting_scheduled_at).toLocaleString()}
                  </p>
                )}
              </article>
            ))
          )}
        </section>
      )}
      </>}
    </main>
  );
}
