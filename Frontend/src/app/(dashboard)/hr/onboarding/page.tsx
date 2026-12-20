"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  ListChecks,
  PauseCircle,
  Search,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Task = { label: string; done: boolean };
type Plan = {
  id: string;
  employee_id: string;
  employee_name: string;
  owner_id: string | null;
  probation_end_date: string | null;
  checklist: Task[];
  status: string;
};
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const card =
  "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6";

export default function HROnboardingPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Plan[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [view, setView] = useState<"plans" | "new">("plans");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [plans, profile] = await Promise.all([
        apiFetch("/hr/onboarding"),
        apiFetch("/auth/me"),
      ]);
      const data = await plans.json();
      if (!plans.ok)
        throw new Error(
          data.detail || data.error || "Could not load onboarding plans.",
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
          : "Could not load onboarding plans.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const labels = String(data.get("tasks") || "")
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean);
    if (labels.length === 0) {
      setMessage(t("Add at least one onboarding checklist task."));
      return;
    }
    const payload = {
      employee_id: data.get("employee_id"),
      probation_end_date: data.get("probation_end_date") || null,
      status: "INITIATED",
      checklist: labels.map((label) => ({ label, done: false })),
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/onboarding", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || "Could not create onboarding plan.",
        );
      form.reset();
      setMessage(t("Onboarding plan created."));
      setFilter("ALL");
      setSearch("");
      setView("plans");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not create onboarding plan.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function update(plan: Plan, checklist: Task[], status = plan.status) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/onboarding/${plan.id}`, {
        method: "PATCH",
        body: JSON.stringify({ checklist, status }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || "Could not update onboarding plan.",
        );
      setMessage(t("Onboarding plan updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update onboarding plan.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const visible = rows.filter(
    (plan) =>
      (filter === "ALL" || plan.status === filter) &&
      (!search.trim() ||
        (canManage ? plan.employee_name : t("Your onboarding plan"))
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
  );
  const completed = rows.filter((plan) => plan.status === "COMPLETED").length;
  const pendingTasks = rows.reduce(
    (sum, plan) => sum + plan.checklist.filter((task) => !task.done).length,
    0,
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview title="Employee onboarding" description="Track onboarding plans, probation dates and checklist progress."
        metrics={[
          { label: "Total plans", value: rows.length, icon: ClipboardCheck },
          { label: "In progress", value: rows.filter(plan => plan.status === "IN_PROGRESS").length, icon: Users },
          { label: "Completed", value: completed, icon: CheckCircle2 },
          { label: "Tasks remaining", value: pendingTasks, icon: ListChecks },
        ]}
        action={canManage && <button type="button" onClick={() => setView("new")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39]"><UserRoundPlus size={16} /> {t("Create plan")}</button>} />
      {canManage && <HRPageTabs value={view} onChange={setView} items={[
        { id: "plans", label: "Onboarding plans", icon: ClipboardCheck },
        { id: "new", label: "Create plan", icon: UserRoundPlus },
      ]} />}
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading onboarding plans")}
        />
      ) : (
        <div className="space-y-5">
          {canManage && view === "new" && (
            <section className={card + " max-w-2xl"}>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                  <UserRoundPlus size={19} />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {t("Create onboarding plan")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t("Assign a checklist to an existing employee.")}
                  </p>
                </div>
              </div>
              <form onSubmit={create} className="mt-5 grid gap-4">
                <label className="text-xs font-semibold text-slate-600">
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
                <label className="text-xs font-semibold text-slate-600">
                  {t("Probation end date")}
                  <input
                    className={field}
                    type="date"
                    name="probation_end_date"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Checklist tasks")}
                  <textarea
                    className={field + " min-h-32 py-2"}
                    name="tasks"
                    placeholder={t("One task per line")}
                    required
                  />
                </label>
                <button
                  className="inline-flex min-h-10 items-center justify-center gap-2 justify-self-start rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39] disabled:opacity-50"
                  disabled={busy}
                >
                  <UserRoundPlus size={16} />
                  {t("Create plan")}
                </button>
              </form>
            </section>
          )}
          {(!canManage || view === "plans") && (
          <section className={card}>
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                <ClipboardCheck size={19} />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {t("Onboarding plans")}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {t("Review progress and manage checklist tasks.")}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search plans")}
                  placeholder={t("Search plans")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none"
                />
              </label>
              <select
                aria-label={t("Filter by status")}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                {[
                  "ALL",
                  "INITIATED",
                  "IN_PROGRESS",
                  "ON_HOLD",
                  "COMPLETED",
                ].map((status) => (
                  <option key={status} value={status}>
                    {t(status)}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-4 space-y-3">
              {visible.length ? (
                visible.map((plan) => {
                  const done = plan.checklist.filter(
                    (task) => task.done,
                  ).length;
                  const percent = plan.checklist.length
                    ? Math.round((done / plan.checklist.length) * 100)
                    : 0;
                  return (
                    <article
                      key={plan.id}
                      className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-slate-900">
                            {canManage
                              ? plan.employee_name
                              : t("Your onboarding plan")}
                          </h3>
                          {plan.probation_end_date && (
                            <p className="mt-1 text-xs text-slate-500">
                              {t("Probation ends")} · {plan.probation_end_date}
                            </p>
                          )}
                        </div>
                        <span
                          className={
                            plan.status === "COMPLETED"
                              ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                              : "rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800"
                          }
                        >
                          {t(plan.status)}
                        </span>
                      </div>
                      <div className="mt-4 flex justify-between text-xs text-slate-500">
                        <span>
                          {done} / {plan.checklist.length}{" "}
                          {t("tasks completed")}
                        </span>
                        <span>{percent}%</span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: percent + "%" }}
                        />
                      </div>
                      <ul className="mt-4 space-y-2">
                        {plan.checklist.map((task, index) => (
                          <li key={plan.id + "-" + index}>
                            <label className="flex items-start gap-2 text-sm text-slate-700">
                              <input
                                className="mt-0.5 size-4 accent-emerald-700"
                                type="checkbox"
                                checked={task.done}
                                disabled={
                                  !canManage ||
                                  busy ||
                                  plan.status === "COMPLETED"
                                }
                                onChange={(event) => {
                                  const checklist = plan.checklist.map(
                                    (item, itemIndex) =>
                                      itemIndex === index
                                        ? {
                                            ...item,
                                            done: event.target.checked,
                                          }
                                        : item,
                                  );
                                  void update(
                                    plan,
                                    checklist,
                                    checklist.every((item) => item.done)
                                      ? "COMPLETED"
                                      : plan.status === "INITIATED"
                                        ? "IN_PROGRESS"
                                        : plan.status,
                                  );
                                }}
                              />
                              <span
                                className={
                                  task.done ? "text-slate-400 line-through" : ""
                                }
                              >
                                {task.label}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                      {canManage && plan.status !== "COMPLETED" && (
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                          {plan.status !== "IN_PROGRESS" && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                void update(plan, plan.checklist, "IN_PROGRESS")
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-800"
                            >
                              {t("Start")}
                            </button>
                          )}
                          {plan.status !== "ON_HOLD" && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                void update(plan, plan.checklist, "ON_HOLD")
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
                            >
                              <PauseCircle size={14} />
                              {t("Put on hold")}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              ) : (
                <p className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-500">
                  {t("No onboarding plans found.")}
                </p>
              )}
            </div>
          </section>
          )}
        </div>
      )}
    </main>
  );
}
