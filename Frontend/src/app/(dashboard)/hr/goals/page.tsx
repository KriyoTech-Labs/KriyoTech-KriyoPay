"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
type Goal = { id: string; employee_id: string; employee_name: string; title: string; description: string; status: string; start_date: string; end_date: string; target_value: string | null; achieved_value: string | null; achievement_percentage: number };
type KPI = { id: string; employee_id: string; employee_name: string; title: string; status: string; target_value: string; achieved_value: string; weightage: string; achievement_percentage: number };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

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
      const [goalResponse, kpiResponse, profile] = await Promise.all([apiFetch("/hr/performance/goals"), apiFetch("/hr/performance/kpis"), apiFetch("/auth/me")]);
      const [goalBody, kpiBody] = await Promise.all([goalResponse.json(), kpiResponse.json()]);
      if (!goalResponse.ok || !kpiResponse.ok) throw new Error("Could not load goals and KPIs.");
      setGoals(goalBody); setKpis(kpiBody);
      if (profile.ok) { const user = await profile.json(); const manager = ["OWNER", "HR"].includes(user.role); setCanManage(manager); if (manager) { const response = await apiFetch("/hr/employees?page_size=100"); if (response.ok) { const body: Directory = await response.json(); setEmployees(body.results.filter(row => row.status === "ACTIVE")); } } }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load goals and KPIs."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(endpoint: string, event: FormEvent<HTMLFormElement>, success: string) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); if (!values.employee_id) delete values.employee_id;
    setBusy(true); setMessage("");
    try { const response = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(values) }); const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not save performance record."); form.reset(); setMessage(t(success)); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save performance record."); }
    finally { setBusy(false); }
  }

  async function update(endpoint: string, payload: object) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(endpoint, { method: "PATCH", body: JSON.stringify(payload) }); const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not update performance record."); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update performance record."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Goals & KPIs")} description={t("Employees can record their own goals. HR manages workspace goals and KPI targets; employee progress is visible to the employee, their manager, and HR.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading goals and KPIs")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Goals")}</h2>
        <form onSubmit={event => void create("/hr/performance/goals", event, "Goal saved.")} className="mt-3 grid gap-3 sm:grid-cols-2">
          {canManage && <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Employee")}<select name="employee_id" className={field}><option value="">{t("My own goal")}</option>{employees.map(person => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label>}
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Title")}<input name="title" required minLength={3} maxLength={200} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Description")}<textarea name="description" maxLength={1000} rows={2} className={`${field} py-2`}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Start date")}<input name="start_date" type="date" required className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("End date")}<input name="end_date" type="date" required className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Target value (optional)")}<input name="target_value" type="number" min="0" step="0.01" className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("Current achievement")}<input name="achieved_value" type="number" min="0" step="0.01" className={field}/></label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save goal")}</button>
        </form>
        {goals.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No goals found.")}</p> : <ul className="mt-4 divide-y divide-line">{goals.map(goal => <li key={goal.id} className="py-3 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><span><strong>{goal.title}</strong><span className="ml-2 text-xs text-slate-500">{goal.employee_name} · {t(goal.status)}</span><span className="block text-xs text-slate-500">{goal.start_date} → {goal.end_date} · {goal.achievement_percentage}%</span>{goal.description && <span className="mt-1 block text-slate-600">{goal.description}</span>}</span></div>{canManage && <form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void update(`/hr/performance/goals/${goal.id}`, { achieved_value: data.get("achieved_value") }); }} className="mt-2 flex gap-2"><input name="achieved_value" type="number" min="0" step="0.01" defaultValue={goal.achieved_value || ""} aria-label={t("Achieved value")} className="min-h-9 w-36 rounded-md border border-line px-2 text-sm"/><button disabled={busy} className="rounded-md border border-line px-3 text-xs font-semibold disabled:opacity-50">{t("Update progress")}</button></form>}</li>)}</ul>}
      </section>
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Key performance indicators")}</h2>
        {canManage && <form onSubmit={event => void create("/hr/performance/kpis", event, "KPI saved.")} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Employee")}<select name="employee_id" required className={field}><option value="">{t("Select employee")}</option>{employees.map(person => <option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Title")}<input name="title" required minLength={3} maxLength={200} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Target")}<input name="target_value" type="number" min="0.01" required step="0.01" className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("Weight (%)")}<input name="weightage" type="number" min="0" max="100" defaultValue="0" step="0.01" className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Start date")}<input name="start_date" type="date" required className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("End date")}<input name="end_date" type="date" required className={field}/></label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Create KPI")}</button>
        </form>}
        {kpis.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No KPIs found.")}</p> : <ul className="mt-4 divide-y divide-line">{kpis.map(kpi => <li key={kpi.id} className="py-3 text-sm"><strong>{kpi.title}</strong><span className="ml-2 text-xs text-slate-500">{kpi.employee_name} · {t(kpi.status)} · {kpi.achievement_percentage}%</span><div className="mt-1 text-xs text-slate-600">{t("Progress")}: {kpi.achieved_value} / {kpi.target_value} · {t("Weight")}: {kpi.weightage}%</div>{canManage && <form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void update(`/hr/performance/kpis/${kpi.id}`, { achieved_value: data.get("achieved_value") }); }} className="mt-2 flex gap-2"><input name="achieved_value" type="number" min="0" step="0.01" defaultValue={kpi.achieved_value} aria-label={t("Achieved value")} className="min-h-9 w-36 rounded-md border border-line px-2 text-sm"/><button disabled={busy} className="rounded-md border border-line px-3 text-xs font-semibold disabled:opacity-50">{t("Update progress")}</button></form>}</li>)}</ul>}
      </section>
    </div>}
  </main>;
}
