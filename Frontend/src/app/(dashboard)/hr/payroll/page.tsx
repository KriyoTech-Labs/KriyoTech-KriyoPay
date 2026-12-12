"use client";

import { useCallback, useEffect, useState } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
type SalaryRevision = { id: string; employee_id: string; employee_name: string; base_salary: string; currency: string; grade: string; effective_from: string; effective_to: string | null; created_at: string };
type Component = { id: string; name: string; component_type: "EARNING" | "DEDUCTION" | "TAX"; description: string; is_active: boolean };
type Assignment = { id: string; employee_id: string; employee_name: string; component_id: string; component_name: string; component_type: string; amount: string; is_fixed: boolean; is_active: boolean };
type PayrollRun = { id: string; period_month: number; period_year: number; currency: string; status: string; employee_count: number; total_base_salary: string; total_earnings: string; total_deductions: string; total_tax: string; total_net_pay: string; calculation_basis: string; created_at: string; statements?: PayrollStatement[] };
type PayrollStatement = { id: string; employee_id: string; employee_name_snapshot: string; employee_code_snapshot: string; period_month: number; period_year: number; currency: string; base_salary: string; gross_earnings: string; total_deductions: string; total_tax: string; net_pay: string; workdays_in_period: number; eligible_workdays: number; attendance_days: string; paid_leave_days: string; credited_days: string; component_snapshot: { name: string; type: string; amount: string }[] };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";
const localToday = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 10); };

export default function HRPayrollPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<SalaryRevision[]>([]);
  const [components, setComponents] = useState<Component[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [statements, setStatements] = useState<PayrollStatement[]>([]);
  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const [workingDays, setWorkingDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [period, setPeriod] = useState(() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return { month: String(d.getMonth() + 1), year: String(d.getFullYear()) }; });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [salaries, componentResponse, assignmentResponse, profile] = await Promise.all([
        apiFetch(`/hr/payroll/salaries${showHistory ? "?history=true" : ""}`), apiFetch("/hr/payroll/components"),
        apiFetch("/hr/payroll/employee-components?include_inactive=true"), apiFetch("/auth/me"),
      ]);
      const data = await salaries.json(); if (!salaries.ok) throw new Error(data.detail || data.error || "Could not load HR compensation."); setRows(data);
      const [componentData, assignmentData] = await Promise.all([componentResponse.json(), assignmentResponse.json()]);
      if (!componentResponse.ok || !assignmentResponse.ok) throw new Error("Could not load salary components and assignments.");
      setComponents(componentData); setAssignments(assignmentData);
      if (profile.ok) { const user = await profile.json(); const manager = ["OWNER", "HR"].includes(user.role); setCanManage(manager); const payroll = await apiFetch(manager ? "/hr/payroll/runs" : "/hr/payroll/statements"); if (payroll.ok) { const payrollData = await payroll.json(); manager ? setPayrollRuns(payrollData) : setStatements(payrollData); } if (manager) { const [response, workweek] = await Promise.all([apiFetch("/hr/employees?page_size=100"), apiFetch("/hr/payroll/workweek")]); if (response.ok) { const directory: Directory = await response.json(); setEmployees(directory.results.filter(row => row.status === "ACTIVE")); } if (workweek.ok) { const data = await workweek.json(); setWorkingDays(data.working_days); } } }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load HR compensation."); }
    finally { setLoading(false); }
  }, [showHistory]);
  useEffect(() => { void load(); }, [load]);

  async function addRevision(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/payroll/salaries", { method: "POST", body: JSON.stringify(values) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not save salary revision."); form.reset(); setMessage(t("Salary revision saved.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save salary revision."); }
    finally { setBusy(false); }
  }

  async function addComponent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/payroll/components", { method: "POST", body: JSON.stringify(values) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not create salary component."); form.reset(); setMessage(t("Salary component created.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not create salary component."); }
    finally { setBusy(false); }
  }

  async function assignComponent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); const payload = { employee_id: values.get("employee_id"), component_id: values.get("component_id"), amount: values.get("amount"), is_fixed: values.get("is_fixed") === "on" }; setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/payroll/employee-components", { method: "POST", body: JSON.stringify(payload) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not assign salary component."); form.reset(); setMessage(t("Salary component assigned.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not assign salary component."); }
    finally { setBusy(false); }
  }

  async function toggleAssignment(row: Assignment) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/payroll/employee-components/${row.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !row.is_active }) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not update assignment."); setMessage(t("Salary assignment updated.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update assignment."); }
    finally { setBusy(false); }
  }

  async function toggleComponent(row: Component) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/payroll/components/${row.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !row.is_active }) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not update salary component."); setMessage(t("Salary component updated.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update salary component."); }
    finally { setBusy(false); }
  }

  async function createPayrollRun(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/payroll/runs", { method: "POST", body: JSON.stringify({ period_month: Number(period.month), period_year: Number(period.year) }) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not create payroll draft."); setMessage(t("Payroll draft created. No payment was made.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not create payroll draft."); }
    finally { setBusy(false); }
  }

  async function viewPayrollRun(runId: string) {
    try { const response = await apiFetch(`/hr/payroll/runs/${runId}`); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not load payroll draft."); setSelectedRun(data); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load payroll draft."); }
  }

  async function saveWorkingDays() {
    setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/payroll/workweek", { method: "PATCH", body: JSON.stringify({ working_days: workingDays }) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not save the workweek."); setMessage(t("Payroll workweek saved. New drafts will use this calendar.")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save the workweek."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6"><EnterpriseHeading eyebrow={t("People & HR")} title={t("Employee compensation") as string} description={t("Review monthly draft payroll using scheduled workdays, recorded attendance, approved paid leave, and effective-dated compensation. Drafts do not apply statutory rules, approvals, payslips, or payments.")} /><WorkflowFeedback message={message} />
    {canManage && <section className="space-y-4 rounded-xl border border-line bg-white p-5"><div><h2 className="font-semibold">{t("Draft monthly payroll")}</h2><p className="mt-1 text-sm text-slate-500">{t("Unrecorded workday attendance is treated as unpaid. Holidays are excluded. Half-day attendance and partial-day leave are not available in the current HR records.")}</p></div><div><p className="mb-2 text-sm font-medium">{t("Working days")}</p><div className="flex flex-wrap gap-3">{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((label, day) => <label key={label} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={workingDays.includes(day)} onChange={event => setWorkingDays(value => event.target.checked ? [...value, day].sort() : value.filter(item => item !== day))} />{t(label)}</label>)}<button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50" onClick={() => void saveWorkingDays()} disabled={busy || workingDays.length === 0}>{t("Save workweek")}</button></div><p className="mt-1 text-xs text-slate-500">{t("Defaults to Monday–Friday, matching the KriyoHR source default. New payroll drafts use the saved workweek and exclude workspace holidays.")}</p></div><form onSubmit={createPayrollRun} className="flex flex-wrap items-end gap-3"><label className="text-sm">{t("Month")}<select className={field} value={period.month} onChange={e => setPeriod(value => ({ ...value, month: e.target.value }))}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleString(undefined, { month: "long" })}</option>)}</select></label><label className="text-sm">{t("Year")}<input className={field} type="number" min="2000" max="2200" value={period.year} onChange={e => setPeriod(value => ({ ...value, year: e.target.value }))} /></label><button className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>{t("Create draft")}</button></form>{payrollRuns.length ? <div className="divide-y divide-line">{payrollRuns.map(run => <article key={run.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{new Date(run.period_year, run.period_month - 1).toLocaleString(undefined, { month: "long", year: "numeric" })} · {run.status}</p><p className="text-xs text-slate-500">{run.employee_count} {t("employees")} · {t("Attendance and leave prorated")}</p></div><div className="flex items-center gap-3"><strong>{run.currency} {Number(run.total_net_pay).toLocaleString()}</strong><button className="rounded-lg border border-line px-3 py-2 text-xs font-semibold" onClick={() => void viewPayrollRun(run.id)}>{t("Review statements")}</button></div></article>)}</div> : <p className="text-sm text-slate-500">{t("No payroll drafts yet.")}</p>}{selectedRun && <div className="rounded-lg border border-line p-4"><div className="mb-3 flex justify-between"><h3 className="font-semibold">{t("Draft statements")}</h3><button className="text-sm underline" onClick={() => setSelectedRun(null)}>{t("Close")}</button></div>{selectedRun.statements?.map(statement => <article key={statement.id} className="flex flex-wrap justify-between gap-2 border-t border-line py-3"><span>{statement.employee_name_snapshot}</span><span className="text-sm">{statement.currency} {Number(statement.net_pay).toLocaleString()} · {t("Credited")}: {statement.credited_days}/{statement.eligible_workdays} · {t("Attendance")}: {statement.attendance_days} · {t("Paid leave")}: {statement.paid_leave_days}</span></article>)}</div>}</section>}
    {!canManage && statements.length > 0 && <section className="rounded-xl border border-line bg-white p-5"><h2 className="mb-3 font-semibold">{t("My payroll statements")}</h2>{statements.map(statement => <article key={statement.id} className="flex flex-wrap justify-between gap-2 border-t border-line py-3"><span>{new Date(statement.period_year, statement.period_month - 1).toLocaleString(undefined, { month: "long", year: "numeric" })}</span><strong>{statement.currency} {Number(statement.net_pay).toLocaleString()}</strong></article>)}</section>}
    {canManage && <form onSubmit={addRevision} className="grid gap-3 rounded-xl border border-line bg-white p-5 md:grid-cols-3"><h2 className="font-semibold md:col-span-3">{t("Add a salary revision")}</h2>
      <label className="text-sm">{t("Employee")}<select className={field} name="employee_id" required defaultValue=""><option value="" disabled>{t("Select employee")}</option>{employees.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select></label>
      <label className="text-sm">{t("Base salary")}<input className={field} type="number" name="base_salary" min="0.01" step="0.01" required /></label>
      <label className="text-sm">{t("Currency")}<input className={field} name="currency" defaultValue="INR" minLength={3} maxLength={3} pattern="[A-Z]{3}" required /></label>
      <label className="text-sm">{t("Grade")}<input className={field} name="grade" maxLength={50} /></label>
      <label className="text-sm">{t("Effective from")}<input className={field} type="date" name="effective_from" min={localToday()} defaultValue={localToday()} required /></label>
      <label className="text-sm">{t("Reason for change")}<input className={field} name="reason_for_change" maxLength={1000} /></label>
      <button className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 md:col-span-3 md:justify-self-start" disabled={busy}>{t("Add revision")}</button>
    </form>}
    {canManage && <section className="grid gap-4 lg:grid-cols-2"><form onSubmit={addComponent} className="grid content-start gap-3 rounded-xl border border-line bg-white p-5"><h2 className="font-semibold">{t("Create salary component")}</h2><label className="text-sm">{t("Name")}<input className={field} name="name" maxLength={120} required /></label><label className="text-sm">{t("Type")}<select className={field} name="component_type"><option value="EARNING">{t("Earning")}</option><option value="DEDUCTION">{t("Deduction")}</option><option value="TAX">{t("Tax")}</option></select></label><label className="text-sm">{t("Description")}<input className={field} name="description" maxLength={255} /></label><button className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>{t("Create component")}</button></form>
      <form onSubmit={assignComponent} className="grid content-start gap-3 rounded-xl border border-line bg-white p-5"><h2 className="font-semibold">{t("Assign component to employee")}</h2><label className="text-sm">{t("Employee")}<select className={field} name="employee_id" required defaultValue=""><option value="" disabled>{t("Select employee")}</option>{employees.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select></label><label className="text-sm">{t("Component")}<select className={field} name="component_id" required defaultValue=""><option value="" disabled>{t("Select component")}</option>{components.filter(row => row.is_active).map(row => <option key={row.id} value={row.id}>{row.name} · {t(row.component_type)}</option>)}</select></label><label className="text-sm">{t("Amount")}<input className={field} type="number" name="amount" min="0.01" step="0.01" required /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_fixed" defaultChecked />{t("Fixed recurring amount")}</label><button className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>{t("Assign component")}</button></form></section>}
    {canManage && <section className="overflow-hidden rounded-xl border border-line bg-white"><h2 className="border-b border-line px-5 py-4 font-semibold">{t("Salary component catalog")}</h2>{components.length ? <div className="divide-y divide-line">{components.map(row => <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{row.name}</p><p className="mt-1 text-xs text-slate-500">{t(row.component_type)}{row.description ? ` · ${row.description}` : ""}{row.is_active ? "" : ` · ${t("Inactive")}`}</p></div><button className="rounded-lg border border-line px-3 py-2 text-xs font-semibold" disabled={busy} onClick={() => void toggleComponent(row)}>{t(row.is_active ? "Deactivate" : "Reactivate")}</button></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">{t("No salary components configured.")}</p>}</section>}
    <section className="overflow-hidden rounded-xl border border-line bg-white"><h2 className="border-b border-line px-5 py-4 font-semibold">{t("Employee salary components")}</h2>{assignments.length ? <div className="divide-y divide-line">{assignments.map(row => <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{canManage ? `${row.employee_name} · ` : ""}{row.component_name}</p><p className="mt-1 text-xs text-slate-500">{t(row.component_type)} · {row.is_fixed ? t("Fixed") : t("Variable")}{row.is_active ? "" : ` · ${t("Inactive")}`}</p></div><div className="flex items-center gap-3"><strong>{Number(row.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>{canManage && <button className="rounded-lg border border-line px-3 py-2 text-xs font-semibold" disabled={busy} onClick={() => void toggleAssignment(row)}>{t(row.is_active ? "Deactivate" : "Reactivate")}</button>}</div></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">{t("No salary components assigned.")}</p>}</section>
    <section className="overflow-hidden rounded-xl border border-line bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><h2 className="font-semibold">{showHistory ? t("Salary history") : t("Current employee salaries")}</h2><button className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => setShowHistory(value => !value)}>{showHistory ? t("Show current only") : t("View history")}</button></div>
      {loading ? <ContentSkeleton /> : rows.length ? <div className="divide-y divide-line">{rows.map(row => <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{canManage ? `${row.employee_name} · ` : ""}{row.grade || t("Base salary")}</p><p className="mt-1 text-xs text-slate-500">{t("Effective")}: {row.effective_from}{row.effective_to ? ` · ${t("Through")}: ${row.effective_to}` : ` · ${t("Ongoing")}`}</p></div><p className="text-lg font-semibold">{row.currency} {Number(row.base_salary).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">{t("No salary records are available.")}</p>}</section>
  </div>;
}
