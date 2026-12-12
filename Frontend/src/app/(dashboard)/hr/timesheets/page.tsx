"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Timesheet = { id: string; employee_id: string; employee_name: string; entry_date: string; project_reference: string; task_description: string; hours_worked: string; status: string; can_decide: boolean; can_edit: boolean; can_submit: boolean };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRTimesheetsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Timesheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/timesheets");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load timesheets.");
      setRows(body);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load timesheets."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/timesheets", { method: "POST", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset(); setMessage(t("Timesheet draft saved.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save timesheet."); }
    finally { setBusy(false); }
  }

  async function act(row: Timesheet, action: "SUBMIT" | "APPROVE" | "REJECT") {
    setBusy(true); setMessage("");
    try {
      const path = action === "SUBMIT" ? `/hr/timesheets/${row.id}/submit` : `/hr/timesheets/${row.id}/decision`;
      const response = await apiFetch(path, { method: "POST", body: JSON.stringify(action === "SUBMIT" ? {} : { action }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t(action === "SUBMIT" ? "Timesheet submitted for approval." : `Timesheet ${action.toLowerCase()}d.`)); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update timesheet."); }
    finally { setBusy(false); }
  }

  async function updateDraft(row: Timesheet, event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/timesheets/${row.id}`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setEditingId(null); setMessage(t("Timesheet draft updated.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update timesheet."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Timesheets")} description={t("Record completed work, submit entries, and review direct-report timesheets. Approved time is not connected to payroll in this workflow.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    <section className="mt-5 rounded-xl border border-line bg-white p-5 shadow-card">
      <h2 className="text-base font-bold">{t("New time entry")}</h2>
      <form onSubmit={event => void createDraft(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">{t("Work date")}<input name="entry_date" type="date" required max={new Date().toISOString().slice(0, 10)} className={field} /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Project reference (optional)")}<input name="project_reference" maxLength={120} className={field} /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Hours worked")}<input name="hours_worked" type="number" min="0.01" max="24" step="0.01" required className={field} /></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">{t("Work description")}<input name="task_description" required maxLength={1000} className={field} /></label>
        <button disabled={busy} className="mt-auto min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save draft")}</button>
      </form>
    </section>
    <section className="mt-5 overflow-hidden rounded-xl border border-line bg-white shadow-card">
      <h2 className="border-b border-line px-5 py-4 text-sm font-bold">{t("Timesheet entries")}</h2>
      {loading ? <div className="p-5"><ContentSkeleton variant="table" label={t("Loading timesheets")}/></div> : rows.length === 0 ? <p className="px-5 py-8 text-sm text-slate-500">{t("No timesheets found.")}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Employee", "Date", "Project reference", "Work description", "Hours", "Status", "Actions"].map(label => <th key={label} className="px-4 py-3">{t(label)}</th>)}</tr></thead><tbody>{rows.map(row => <><tr key={row.id} className="border-t border-line align-top"><td className="px-4 py-3 font-semibold">{row.employee_name}</td><td className="px-4 py-3 whitespace-nowrap">{row.entry_date}</td><td className="px-4 py-3">{row.project_reference || "—"}</td><td className="max-w-sm px-4 py-3">{row.task_description}</td><td className="px-4 py-3">{row.hours_worked}</td><td className="px-4 py-3">{t(row.status)}</td><td className="px-4 py-3"><div className="flex flex-wrap gap-2">{row.can_edit && <button type="button" disabled={busy} onClick={() => setEditingId(editingId === row.id ? null : row.id)} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t(editingId === row.id ? "Close" : "Edit")}</button>}{row.can_submit && <button type="button" disabled={busy} onClick={() => void act(row, "SUBMIT")} className="rounded-md bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Submit")}</button>}{row.can_decide && <><button type="button" disabled={busy} onClick={() => void act(row, "APPROVE")} className="rounded-md bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Approve")}</button><button type="button" disabled={busy} onClick={() => void act(row, "REJECT")} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Reject")}</button></>}</div></td></tr>{editingId === row.id && row.can_edit && <tr key={`${row.id}-edit`} className="border-b border-line bg-slate-50"><td colSpan={7} className="px-4 py-4"><form onSubmit={event => void updateDraft(row, event)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs font-semibold text-slate-600">{t("Work date")}<input name="entry_date" type="date" defaultValue={row.entry_date} required className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("Project reference")}<input name="project_reference" defaultValue={row.project_reference} maxLength={120} className={field}/></label><label className="text-xs font-semibold text-slate-600">{t("Hours worked")}<input name="hours_worked" type="number" min="0.01" max="24" step="0.01" defaultValue={row.hours_worked} required className={field}/></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">{t("Work description")}<input name="task_description" defaultValue={row.task_description} required maxLength={1000} className={field}/></label><button disabled={busy} className="mt-auto min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save changes")}</button></form></td></tr>}</>)}</tbody></table></div>}
    </section>
  </main>;
}
