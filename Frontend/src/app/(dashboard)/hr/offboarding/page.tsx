"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ClipboardCheck, UserMinus, Clock3, PauseCircle, CheckCircle2, Plus } from "lucide-react";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Task = { label: string; done: boolean };
type Plan = {
  id: string; employee_id: string; employee_name: string; resignation_date: string | null;
  last_working_day: string | null; checklist: Task[]; status: string; exit_interview_notes: string;
};
type Employee = { id: string; full_name: string; status: string };
const field = "min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800";
const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const action = "inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50";

export default function OffboardingPage() {
  const { t } = useLanguage();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [view, setView] = useState<"plans" | "new">("plans");

  const load = useCallback(async () => {
    try {
      const [plansResponse, employeesResponse] = await Promise.all([
        apiFetch("/hr/offboarding"), apiFetch("/hr/employees?page_size=100"),
      ]);
      const body = await plansResponse.json();
      if (!plansResponse.ok) throw new Error(body.detail || body.error || "Could not load offboarding.");
      setPlans(body);
      if (employeesResponse.ok) {
        const directory = await employeesResponse.json();
        setEmployees(directory.results.filter((row: Employee) => ["ACTIVE", "ON_LEAVE"].includes(row.status)));
      } else setMessage("Could not load employees for new plans.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not load offboarding.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(payload: object, id?: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(id ? `/hr/offboarding/${id}` : "/hr/offboarding", {
        method: id ? "PATCH" : "POST", body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setPlans((current) => id ? current.map((plan) => plan.id === id ? body : plan) : [body, ...current]);
      setMessage(id ? "Offboarding plan updated." : "Offboarding plan created.");
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save offboarding.");
      return false;
    } finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (await save({ employee_id: data.get("employee_id"), resignation_date: data.get("resignation_date") || null,
      last_working_day: data.get("last_working_day") || null })) { form.reset(); setFilter("ALL"); setView("plans"); }
  }

  const visible = plans.filter((plan) => filter === "ALL" || plan.status === filter);
  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      <HRPageOverview title="Employee offboarding" description="Track resignations, clearance tasks and exit reviews."
        metrics={[
          { label: "Total plans", value: plans.length, icon: UserMinus },
          { label: "In progress", value: plans.filter(p => p.status === "IN_PROGRESS").length, icon: Clock3 },
          { label: "On hold", value: plans.filter(p => p.status === "ON_HOLD").length, icon: PauseCircle },
          { label: "Completed", value: plans.filter(p => p.status === "COMPLETED").length, icon: CheckCircle2 },
        ]}
        action={<button type="button" onClick={() => setView("new")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39]"><Plus size={16} /> {t("Start offboarding")}</button>} />
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "plans", label: "Offboarding plans", icon: ClipboardCheck },
        { id: "new", label: "Start offboarding", icon: Plus },
      ]} />
      {message && <div role="status" className="rounded-xl bg-slate-100 p-3 text-sm text-slate-800">{t(message)} <button type="button" className="ml-2 underline" onClick={() => void load()}>{t("Refresh")}</button></div>}
      {view === "new" && (
      <section className={panel}>
        <h2 className="text-lg font-semibold text-slate-900">{t("Start offboarding")}</h2>
        <form onSubmit={(event) => void create(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">{t("Employee")}
            <select name="employee_id" required className={`${field} mt-1`}><option value="">{t("Select employee")}</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">{t("Resignation date")}<input type="date" name="resignation_date" className={`${field} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">{t("Last working day")}<input type="date" name="last_working_day" className={`${field} mt-1`} /></label>
          <button disabled={busy || loading || !employees.length} className={`${action} self-end`}>{t("Create plan")}</button>
        </form>
      </section>
      )}
      {view === "plans" && (
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-700">{t("Exit management")}</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{t("Offboarding plans")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("Review clearance checklists and exit details.")}</p>
          </div>
          <select aria-label={t("Filter by status")} value={filter} onChange={(e) => setFilter(e.target.value)}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/20">
            {["ALL", "INITIATED", "IN_PROGRESS", "ON_HOLD", "COMPLETED"].map(status => <option key={status} value={status}>{t(status.replaceAll("_", " "))}</option>)}
          </select>
        </div>
        {loading ? <p className="mt-4 text-sm">{t("Loading…")}</p> : !visible.length ? (
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
            <ClipboardCheck size={22} className="mx-auto text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">{t("No offboarding plans found.")}</p>
            <p className="mt-1 text-xs text-slate-500">{t("Plans will appear here when offboarding begins.")}</p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">{visible.map(plan => <PlanCard key={`${plan.id}-${plan.status}`} plan={plan} busy={busy} save={save} />)}</div>
        )}
      </section>
      )}
    </main>
  );
}

function PlanCard({ plan, busy, save }: { plan: Plan; busy: boolean; save: (payload: object, id?: string) => Promise<boolean> }) {
  const { t } = useLanguage();
  const complete = plan.status === "COMPLETED";
  const done = plan.checklist.filter(task => task.done).length;
  function toggle(index: number) {
    void save({ checklist: plan.checklist.map((task, i) => i === index ? { ...task, done: !task.done } : task) }, plan.id);
  }
  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await save({ resignation_date: data.get("resignation_date") || null, last_working_day: data.get("last_working_day") || null,
      status: data.get("status"), exit_interview_notes: data.get("exit_interview_notes") }, plan.id);
  }
  return <article className="rounded-xl border border-slate-200 p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold text-slate-900"><ClipboardCheck size={18} className="text-emerald-700" />{plan.employee_name}</h3>
      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{t(plan.status.replaceAll("_", " "))}</span></div>
    <p className="mt-2 text-xs text-slate-500">{done}/{plan.checklist.length} {t("tasks completed")}</p>
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-600" style={{ width: `${plan.checklist.length ? done / plan.checklist.length * 100 : 0}%` }} /></div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2">{plan.checklist.map((task, index) => <label key={index} className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={task.done} disabled={busy || complete} onChange={() => toggle(index)} className="accent-emerald-700" />{t(task.label)}
    </label>)}</div>
    {!complete && <form onSubmit={(event) => void update(event)} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
      <label className="text-xs font-semibold text-slate-600">{t("Resignation date")}<input type="date" name="resignation_date" defaultValue={plan.resignation_date || ""} className={`${field} mt-1`} /></label>
      <label className="text-xs font-semibold text-slate-600">{t("Last working day")}<input type="date" name="last_working_day" defaultValue={plan.last_working_day || ""} className={`${field} mt-1`} /></label>
      <label className="text-xs font-semibold text-slate-600">{t("Status")}<select name="status" defaultValue={plan.status} className={`${field} mt-1`}>
        {["INITIATED", "IN_PROGRESS", "ON_HOLD", "COMPLETED"].map(status => <option key={status} value={status}>{t(status.replaceAll("_", " "))}</option>)}
      </select></label>
      <label className="text-xs font-semibold text-slate-600">{t("Exit interview notes")}<textarea name="exit_interview_notes" defaultValue={plan.exit_interview_notes} maxLength={10000} className={`${field} mt-1 py-2`} /></label>
      <button disabled={busy} className={action}>{t("Save plan")}</button>
    </form>}
    {complete && <p className="mt-3 text-sm text-slate-600">{t("Last working day")}: {plan.last_working_day || "—"}</p>}
  </article>;
}
