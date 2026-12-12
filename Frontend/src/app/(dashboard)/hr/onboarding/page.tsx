"use client";

import { useCallback, useEffect, useState } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Task = { label: string; done: boolean };
type Plan = { id: string; employee_id: string; employee_name: string; owner_id: string | null; probation_end_date: string | null; checklist: Task[]; status: string };
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HROnboardingPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Plan[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [plans, profile] = await Promise.all([apiFetch("/hr/onboarding"), apiFetch("/auth/me")]);
      const data = await plans.json(); if (!plans.ok) throw new Error(data.detail || data.error || "Could not load onboarding plans."); setRows(data);
      if (profile.ok) { const user = await profile.json(); const manager = ["OWNER", "HR"].includes(user.role); setCanManage(manager); if (manager) { const response = await apiFetch("/hr/employees?page_size=100"); if (response.ok) { const directory: Directory = await response.json(); setEmployees(directory.results.filter(row => row.status === "ACTIVE")); } } }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load onboarding plans."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const labels = String(data.get("tasks") || "").split("\n").map(value => value.trim()).filter(Boolean);
    if (labels.length === 0) { setMessage(t("Add at least one onboarding checklist task.")); return; }
    const payload = { employee_id: data.get("employee_id"), probation_end_date: data.get("probation_end_date") || null, status: "INITIATED", checklist: labels.map(label => ({ label, done: false })) };
    setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/onboarding", { method: "POST", body: JSON.stringify(payload) }); const result = await response.json(); if (!response.ok) throw new Error(result.detail || result.error || "Could not create onboarding plan."); form.reset(); setMessage(t("Onboarding plan created.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not create onboarding plan."); }
    finally { setBusy(false); }
  }

  async function update(plan: Plan, checklist: Task[], status = plan.status) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/onboarding/${plan.id}`, { method: "PATCH", body: JSON.stringify({ checklist, status }) }); const result = await response.json(); if (!response.ok) throw new Error(result.detail || result.error || "Could not update onboarding plan."); setMessage(t("Onboarding plan updated.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update onboarding plan."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6"><EnterpriseHeading eyebrow={t("People & HR")} title={t("Employee onboarding")} description={t("Create a checklist for an existing Connect employee. Completion requires every checklist task to be done.")} /><WorkflowFeedback message={message} />
    {canManage && <form onSubmit={create} className="grid gap-3 rounded-xl border border-line bg-white p-5 md:grid-cols-2"><h2 className="font-semibold md:col-span-2">{t("Create onboarding plan")}</h2><label className="text-sm">{t("Employee")}<select className={field} name="employee_id" required defaultValue=""><option value="" disabled>{t("Select employee")}</option>{employees.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select></label><label className="text-sm">{t("Probation end date")}<input className={field} type="date" name="probation_end_date" /></label><label className="text-sm md:col-span-2">{t("Checklist tasks")}<textarea className={`${field} min-h-28 py-2`} name="tasks" placeholder={t("One task per line")} required /></label><button className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 md:col-span-2 md:justify-self-start" disabled={busy}>{t("Create plan")}</button></form>}
    {loading ? <ContentSkeleton variant="table" label={t("Loading onboarding plans")} /> : rows.length ? <section className="space-y-4">{rows.map(plan => <article key={plan.id} className="space-y-4 rounded-xl border border-line bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{canManage ? plan.employee_name : t("Your onboarding plan")}</h2><p className="mt-1 text-xs text-slate-500">{t(plan.status)}{plan.probation_end_date ? ` · ${t("Probation ends")}: ${plan.probation_end_date}` : ""}</p></div>{canManage && plan.status !== "COMPLETED" && <div className="flex gap-2">{plan.status !== "IN_PROGRESS" && <button className="rounded-lg border border-line px-3 py-2 text-xs font-semibold" disabled={busy} onClick={() => void update(plan, plan.checklist, "IN_PROGRESS")}>{t("Start")}</button>}{plan.status !== "ON_HOLD" && <button className="rounded-lg border border-line px-3 py-2 text-xs font-semibold" disabled={busy} onClick={() => void update(plan, plan.checklist, "ON_HOLD")}>{t("Put on hold")}</button>}</div>}</div>
      <ul className="space-y-2">{plan.checklist.map((task, index) => <li key={`${plan.id}-${index}`} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={task.done} disabled={!canManage || busy || plan.status === "COMPLETED"} onChange={event => { const checklist = plan.checklist.map((item, itemIndex) => itemIndex === index ? { ...item, done: event.target.checked } : item); const completed = checklist.every(item => item.done); void update(plan, checklist, completed ? "COMPLETED" : (plan.status === "INITIATED" ? "IN_PROGRESS" : plan.status)); }} /><span className={task.done ? "text-slate-400 line-through" : ""}>{task.label}</span></li>)}</ul></article>)}</section> : <p className="rounded-xl border border-line bg-white p-8 text-center text-sm text-slate-500">{t("No onboarding plans found.")}</p>}
  </div>;
}
