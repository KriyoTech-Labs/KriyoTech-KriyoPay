"use client";

import { useCallback, useEffect, useState } from "react";
import { DoorOpen, Clock, CheckCircle2, CircleAlert } from "lucide-react";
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

type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
type GatePass = {
  id: string;
  employee_id: string;
  employee_name: string;
  category: string;
  reason: string;
  exit_time: string | null;
  expected_return_time: string | null;
  status: string;
  admin_comments: string;
  created_at: string;
};

export default function HRGatePassesPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<GatePass[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [passes, profile] = await Promise.all([
        apiFetch("/hr/gate-passes"),
        apiFetch("/auth/me"),
      ]);
      const data = await passes.json();
      if (!passes.ok)
        throw new Error(
          data.detail || data.error || "Could not load gate pass requests.",
        );
      setRows(data);
      if (profile.ok) {
        const user = await profile.json();
        const manager = ["OWNER", "HR"].includes(user.role);
        setCanManage(manager);
        if (manager) {
          const response = await apiFetch("/hr/employees?page_size=100");
          if (response.ok) {
            const directory: Directory = await response.json();
            setEmployees(
              directory.results.filter((row) => row.status === "ACTIVE"),
            );
          }
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load gate pass requests.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function requestPass(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const source = Object.fromEntries(new FormData(form).entries());
    const payload: Record<string, FormDataEntryValue | string> = { ...source };
    for (const key of ["exit_time", "expected_return_time"])
      payload[key] = source[key]
        ? new Date(String(source[key])).toISOString()
        : "";
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/gate-passes", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not create gate pass request.",
        );
      form.reset();
      setView("records");
      setMessage(t("Gate pass request submitted."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not create gate pass request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(
    row: GatePass,
    status: "APPROVED" | "REJECTED",
    comments: string,
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/gate-passes/${row.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ status, admin_comments: comments }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not update gate pass.",
        );
      setMessage(t("Gate pass updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update gate pass.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [view, setView] = useState<"records" | "create">("records");
  const [search, setSearch] = useState("");
  const visible = rows.filter((row) =>
    [row.category, row.employee_name, row.status].some((value) =>
      (value || "").toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Gate passes"
        description="Request gate passes and review workspace decisions."
        metrics={[
          { label: "Requests", value: rows.length, icon: DoorOpen },
          {
            label: "Pending",
            value: rows.filter((row) => row.status === "PENDING").length,
            icon: Clock,
          },
          {
            label: "Approved",
            value: rows.filter((row) => row.status === "APPROVED").length,
            icon: CheckCircle2,
          },
          {
            label: "Rejected",
            value: rows.filter((row) => row.status === "REJECTED").length,
            icon: CircleAlert,
          },
        ]}
      />
      <WorkflowFeedback message={message} />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Gate pass requests", icon: DoorOpen },
        { id: "create", label: "Request gate pass", icon: DoorOpen },
      ]} />
      {view === "create" && <section className={hrCard}>
        <h2 className="text-lg font-semibold text-slate-900">{t("Request gate pass")}</h2>
        <form
          onSubmit={requestPass}
          className="mt-4 grid gap-4 md:grid-cols-2"
        >
          {canManage && (
            <label className="text-sm">
              {t("Employee")}
              <select
                className={field}
                name="employee_id"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  {t("Select employee")}
                </option>
                {employees.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.full_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm">
            {t("Category")}
            <select className={field} name="category">
              <option>Personal Work</option>
              <option>Medical</option>
              <option>Emergency</option>
              <option>Official Work</option>
            </select>
          </label>
          <label className="text-sm md:col-span-2">
            {t("Reason")}
            <textarea
              className={`${field} min-h-20 py-2`}
              name="reason"
              maxLength={1000}
            />
          </label>
          <label className="text-sm">
            {t("Exit time")}
            <input className={field} type="datetime-local" name="exit_time" />
          </label>
          <label className="text-sm">
            {t("Expected return")}
            <input
              className={field}
              type="datetime-local"
              name="expected_return_time"
            />
          </label>
          <button
            className="rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 md:col-span-2 md:justify-self-start"
            disabled={busy}
          >
            {t("Request gate pass")}
          </button>
        </form>
      </section>}
      {view === "records" && <>

      <section className={hrCard}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">
          {t("Gate pass requests")}
        </h2>
        <HRSearch
          value={search}
          onChange={setSearch}
          label="Search gate passes"
        />
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <h2 className="border-b border-slate-200 px-5 py-4 font-semibold">
          {t("Gate pass requests")}
        </h2>
        {loading ? (
          <ContentSkeleton />
        ) : visible.length ? (
          <div className="divide-y divide-line">
            {visible.map((row) => (
              <article key={row.id} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {row.category}
                      {canManage ? ` · ${row.employee_name}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(row.status)}
                      {row.exit_time
                        ? ` · ${new Date(row.exit_time).toLocaleString()}`
                        : ""}
                      {row.expected_return_time
                        ? ` → ${new Date(row.expected_return_time).toLocaleString()}`
                        : ""}
                    </p>
                    {row.reason && (
                      <p className="mt-2 max-w-2xl text-sm text-slate-600">
                        {row.reason}
                      </p>
                    )}
                    {row.admin_comments && (
                      <p className="mt-1 text-xs text-slate-500">
                        {t("HR notes")}: {row.admin_comments}
                      </p>
                    )}
                  </div>
                  {canManage && row.status === "PENDING" && (
                    <div className="flex gap-2">
                      <button
                        className="rounded-lg bg-[#155a45] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void decide(row, "APPROVED", "")}
                      >
                        {t("Approve")}
                      </button>
                      <button
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void decide(row, "REJECTED", "")}
                      >
                        {t("Reject")}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            {t("No gate pass requests found.")}
          </p>
        )}
      </section>
      </>}
    </main>
  );
}
