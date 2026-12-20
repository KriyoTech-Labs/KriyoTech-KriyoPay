"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Headset, CircleAlert, CheckCircle2, Clock } from "lucide-react";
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

type Ticket = {
  id: string;
  employee_id: string;
  employee_name: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
};
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };

export default function HRHelpdeskPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Ticket[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tickets, profile] = await Promise.all([
        apiFetch("/hr/helpdesk/tickets"),
        apiFetch("/auth/me"),
      ]);
      const body = await tickets.json();
      if (!tickets.ok)
        throw new Error(
          body.detail || body.error || "Could not load helpdesk tickets.",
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
          : "Could not load helpdesk tickets.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (!values.employee_id) delete values.employee_id;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/helpdesk/tickets", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not create ticket.",
        );
      form.reset();
      setView("records");
      setMessage(t("Helpdesk ticket created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create ticket.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(ticket: Ticket, status: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/helpdesk/tickets/${ticket.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update ticket.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update ticket.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [view, setView] = useState<"records" | "create">("records");
  const [search, setSearch] = useState("");
  const visible = rows.filter((row) =>
    [row.subject, row.employee_name, row.category, row.status].some((value) =>
      (value || "").toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="HR helpdesk"
        description="Submit support tickets and track their resolution."
        metrics={[
          { label: "Total tickets", value: rows.length, icon: Headset },
          {
            label: "Open",
            value: rows.filter((row) => row.status === "OPEN").length,
            icon: CircleAlert,
          },
          {
            label: "In progress",
            value: rows.filter((row) => row.status === "IN_PROGRESS").length,
            icon: Clock,
          },
          {
            label: "Resolved",
            value: rows.filter((row) => row.status === "RESOLVED").length,
            icon: CheckCircle2,
          },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Ticket queue", icon: Headset },
        { id: "create", label: "Open a ticket", icon: Headset },
      ]} />
      {view === "create" && <section className={hrCard}>
        <h2 className="text-lg font-semibold text-slate-900">{t("Open a ticket")}</h2>
        <form
          onSubmit={(event) => void create(event)}
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          {canManage && (
            <label className="text-xs font-semibold text-slate-600">
              {t("Employee (optional)")}
              <select name="employee_id" className={field}>
                <option value="">{t("My employee profile")}</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.full_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-xs font-semibold text-slate-600">
            {t("Category")}
            <select name="category" className={field}>
              {["General", "IT", "HR", "Payroll", "Admin"].map((category) => (
                <option key={category} value={category}>
                  {t(category)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Subject")}
            <input name="subject" required maxLength={200} className={field} />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Priority")}
            <select name="priority" className={field}>
              <option value="MEDIUM">{t("Medium")}</option>
              <option value="LOW">{t("Low")}</option>
              <option value="HIGH">{t("High")}</option>
              <option value="CRITICAL">{t("Critical")}</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            {t("Description")}
            <textarea
              name="description"
              required
              maxLength={2000}
              rows={3}
              className={`${field} py-2`}
            />
          </label>
          <button
            disabled={busy}
            className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("Submit ticket")}
          </button>
        </form>
      </section>}
      {view === "records" && <>

      <section className={hrCard}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">
          {t("Ticket queue")}
        </h2>
        <HRSearch value={search} onChange={setSearch} label="Search tickets" />
      </section>
      {loading ? (
        <div className="mt-5">
          <ContentSkeleton
            variant="table"
            label={t("Loading helpdesk tickets")}
          />
        </div>
      ) : (
        <section className="mt-5 space-y-3">
          {visible.length === 0 ? (
            <p className="rounded-2xl border border-slate-200/80 bg-white px-5 py-8 text-sm text-slate-500">
              {t("No helpdesk tickets found.")}
            </p>
          ) : (
            visible.map((ticket) => (
              <article
                key={ticket.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {ticket.subject}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {ticket.employee_name} · {t(ticket.category)} ·{" "}
                      {t(ticket.priority)} · {t(ticket.status)}
                    </p>
                  </div>
                  {canManage && (
                    <select
                      aria-label={t("Ticket status")}
                      value={ticket.status}
                      disabled={busy}
                      onChange={(event) =>
                        void setStatus(ticket, event.target.value)
                      }
                      className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="OPEN">{t("Open")}</option>
                      <option value="IN_PROGRESS">{t("In progress")}</option>
                      <option value="RESOLVED">{t("Resolved")}</option>
                      <option value="CLOSED">{t("Closed")}</option>
                    </select>
                  )}
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {ticket.description}
                </p>
              </article>
            ))
          )}
        </section>
      )}
      </>}
    </main>
  );
}
