"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Search,
  Target,
  TrendingUp,
  Users,
  ChartNoAxesCombined,
} from "lucide-react";
import {
  HRWorkspaceHeader,
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
  hrSecondary,
} from "@/components/hr-workspace";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
type Goal = {
  id: string;
  employee_id: string;
  employee_name: string;
  title: string;
  description: string;
  status: string;
  start_date: string;
  end_date: string;
  target_value: string | null;
  achieved_value: string | null;
  achievement_percentage: number;
};
type KPI = {
  id: string;
  employee_id: string;
  employee_name: string;
  title: string;
  status: string;
  target_value: string;
  achieved_value: string;
  weightage: string;
  achievement_percentage: number;
};

export default function HRGoalsPage() {
  const { t } = useLanguage();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [kpis, setKpis] = useState<KPI[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [goalResponse, kpiResponse, profile] = await Promise.all([
        apiFetch("/hr/performance/goals"),
        apiFetch("/hr/performance/kpis"),
        apiFetch("/auth/me"),
      ]);
      const [goalBody, kpiBody] = await Promise.all([
        goalResponse.json(),
        kpiResponse.json(),
      ]);
      if (!goalResponse.ok || !kpiResponse.ok)
        throw new Error("Could not load goals and KPIs.");
      setGoals(goalBody);
      setKpis(kpiBody);
      if (profile.ok) {
        const user = await profile.json();
        const manager = ["OWNER", "HR"].includes(user.role);
        setCanManage(manager);
        if (manager) {
          const response = await apiFetch("/hr/employees?page_size=100");
          if (response.ok) {
            const body: Directory = await response.json();
            setEmployees(body.results.filter((row) => row.status === "ACTIVE"));
          }
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load goals and KPIs.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create(
    endpoint: string,
    event: FormEvent<HTMLFormElement>,
    success: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (!values.employee_id) delete values.employee_id;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(values),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not save performance record.",
        );
      form.reset();
      setMessage(t(success));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save performance record.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function update(endpoint: string, payload: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update performance record.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update performance record.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [tab, setTab] = useState<"goals" | "kpis">("goals");
  const [search, setSearch] = useState("");
  const match = (title: string, employee: string) =>
    (title + " " + employee)
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  const visibleGoals = goals.filter((goal) =>
    match(goal.title, goal.employee_name),
  );
  const visibleKpis = kpis.filter((kpi) => match(kpi.title, kpi.employee_name));

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRWorkspaceHeader
        title="Goals & KPIs"
        description="Set employee goals, define performance indicators, and track achievement."
        metrics={[
          { label: "Total goals", value: goals.length, icon: Target },
          {
            label: "Key indicators",
            value: kpis.length,
            icon: ChartNoAxesCombined,
          },
          {
            label: "Employees",
            value: new Set([...goals, ...kpis].map((row) => row.employee_id))
              .size,
            icon: Users,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <nav
        aria-label={t("Performance sections")}
        className="flex gap-1 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
      >
        {(["goals", "kpis"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => {
              setTab(value);
              setSearch("");
            }}
            className={
              "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold " +
              (tab === value
                ? "bg-[#155a45] text-white"
                : "text-slate-600 hover:bg-slate-100")
            }
          >
            {value === "goals" ? (
              <Target size={16} />
            ) : (
              <ChartNoAxesCombined size={16} />
            )}
            {t(value === "goals" ? "Goals" : "Key performance indicators")}
          </button>
        ))}
      </nav>
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading goals and KPIs")} />
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.4fr)]">
          {(tab === "goals" || canManage) && (
            <section className={hrCard}>
              <HRPanelHeading
                title={tab === "goals" ? "Create goal" : "Create KPI"}
                description="Define targets and the measurement period."
                icon={Target}
              />
              {tab === "goals" ? (
                <form
                  onSubmit={(event) =>
                    void create("/hr/performance/goals", event, "Goal saved.")
                  }
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  {canManage && (
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Employee")}
                      <select name="employee_id" className={field}>
                        <option value="">{t("My own goal")}</option>
                        {employees.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Title")}
                    <input
                      name="title"
                      required
                      minLength={3}
                      maxLength={200}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Description")}
                    <textarea
                      name="description"
                      maxLength={1000}
                      rows={2}
                      className={field + " py-2"}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Start date")}
                    <input
                      name="start_date"
                      type="date"
                      required
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("End date")}
                    <input
                      name="end_date"
                      type="date"
                      required
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Target value (optional)")}
                    <input
                      name="target_value"
                      type="number"
                      min="0"
                      step="0.01"
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Current achievement")}
                    <input
                      name="achieved_value"
                      type="number"
                      min="0"
                      step="0.01"
                      className={field}
                    />
                  </label>
                  <button
                    disabled={busy}
                    className={hrButton + " sm:col-span-2 justify-self-start"}
                  >
                    {t("Save goal")}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(event) =>
                    void create("/hr/performance/kpis", event, "KPI saved.")
                  }
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Employee")}
                    <select name="employee_id" required className={field}>
                      <option value="">{t("Select employee")}</option>
                      {employees.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.full_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Title")}
                    <input
                      name="title"
                      required
                      minLength={3}
                      maxLength={200}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Target")}
                    <input
                      name="target_value"
                      type="number"
                      min="0.01"
                      required
                      step="0.01"
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Weight (%)")}
                    <input
                      name="weightage"
                      type="number"
                      min="0"
                      max="100"
                      defaultValue="0"
                      step="0.01"
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Start date")}
                    <input
                      name="start_date"
                      type="date"
                      required
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("End date")}
                    <input
                      name="end_date"
                      type="date"
                      required
                      className={field}
                    />
                  </label>
                  <button
                    disabled={busy}
                    className={hrButton + " sm:col-span-2 justify-self-start"}
                  >
                    {t("Create KPI")}
                  </button>
                </form>
              )}
            </section>
          )}
          <section
            className={
              hrCard + (tab === "kpis" && !canManage ? " xl:col-span-2" : "")
            }
          >
            <HRPanelHeading
              title={tab === "goals" ? "Goals" : "Key performance indicators"}
              description="Review targets and achievement progress."
              icon={TrendingUp}
            />
            <label className="mt-5 flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
              <Search size={16} />
              <input
                aria-label={t("Search records")}
                placeholder={t("Search records")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
            <div className="mt-4 space-y-3">
              {(tab === "goals" ? visibleGoals : visibleKpis).map((row) => {
                const percent = Math.max(
                  0,
                  Math.min(100, Number(row.achievement_percentage) || 0),
                );
                return (
                  <article
                    key={row.id}
                    className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-slate-900">
                          {row.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          {row.employee_name}
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                        {t(row.status)}
                      </span>
                    </div>
                    {"description" in row && row.description && (
                      <p className="mt-2 text-sm text-slate-600">
                        {row.description}
                      </p>
                    )}
                    {"start_date" in row && (
                      <p className="mt-2 text-xs text-slate-500">
                        {String(row.start_date)} → {String(row.end_date)}
                      </p>
                    )}
                    <div className="mt-4 flex justify-between text-xs text-slate-500">
                      <span>
                        {row.achieved_value ?? "—"} / {row.target_value ?? "—"}
                      </span>
                      <span>{row.achievement_percentage}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: percent + "%" }}
                      />
                    </div>
                    {"weightage" in row && (
                      <p className="mt-2 text-xs text-slate-500">
                        {t("Weight")} · {row.weightage}%
                      </p>
                    )}
                    {canManage && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          const data = new FormData(event.currentTarget);
                          void update(
                            "/hr/performance/" +
                              (tab === "goals" ? "goals/" : "kpis/") +
                              row.id,
                            { achieved_value: data.get("achieved_value") },
                          );
                        }}
                        className="mt-3 flex flex-wrap gap-2"
                      >
                        <input
                          name="achieved_value"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={row.achieved_value || ""}
                          aria-label={t("Achieved value")}
                          className="min-h-9 w-32 rounded-lg border border-slate-200 bg-white px-2 text-sm"
                        />
                        <button disabled={busy} className={hrSecondary}>
                          {t("Update progress")}
                        </button>
                      </form>
                    )}
                  </article>
                );
              })}
              {!(tab === "goals"
                ? visibleGoals.length
                : visibleKpis.length) && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t(tab === "goals" ? "No goals found." : "No KPIs found.")}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
