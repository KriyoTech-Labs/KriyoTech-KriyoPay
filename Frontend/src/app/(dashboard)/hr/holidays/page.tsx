"use client";

import { useCallback, useEffect, useState } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Holiday = { id: string; name: string; holiday_date: string; is_public: boolean; created_at: string };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRHolidaysPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Holiday[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [holidayResponse, profile] = await Promise.all([apiFetch("/hr/holidays"), apiFetch("/auth/me")]);
      const data = await holidayResponse.json(); if (!holidayResponse.ok) throw new Error(data.detail || data.error || "Could not load holidays.");
      setRows(data);
      if (profile.ok) { const user = await profile.json(); setCanManage(["OWNER", "HR"].includes(user.role)); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load holidays."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); setBusy(true); setMessage("");
    try { const response = await apiFetch("/hr/holidays", { method: "POST", body: JSON.stringify(values) }); const data = await response.json(); if (!response.ok) throw new Error(data.detail || data.error || "Could not create holiday."); form.reset(); setMessage(t("Holiday added to the workspace calendar.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not create holiday."); }
    finally { setBusy(false); }
  }

  async function remove(row: Holiday) {
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/holidays/${row.id}`, { method: "DELETE" }); if (!response.ok) { const data = await response.json(); throw new Error(data.detail || data.error || "Could not remove holiday."); } setMessage(t("Holiday removed.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not remove holiday."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6"><EnterpriseHeading eyebrow={t("People & HR")} title={t("Holiday calendar")} description={t("Workspace holidays are visible to linked employees. They do not change leave balances or payroll calculations.")} /><WorkflowFeedback message={message} />
    {canManage && <form onSubmit={create} className="grid gap-3 rounded-xl border border-line bg-white p-5 md:grid-cols-[1fr_220px_auto]"><label className="text-sm">{t("Holiday name")}<input className={field} name="name" maxLength={120} required /></label><label className="text-sm">{t("Date")}<input className={field} type="date" name="holiday_date" required /></label><button className="self-end rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>{t("Add holiday")}</button></form>}
    <section className="overflow-hidden rounded-xl border border-line bg-white"><h2 className="border-b border-line px-5 py-4 font-semibold">{t("Workspace holidays")}</h2>{loading ? <ContentSkeleton /> : rows.length ? <div className="divide-y divide-line">{rows.map(row => <div key={row.id} className="flex items-center justify-between gap-3 px-5 py-4"><div><p className="font-medium">{row.name}</p><p className="mt-1 text-xs text-slate-500">{new Date(`${row.holiday_date}T00:00:00`).toLocaleDateString()}</p></div>{canManage && <button className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-50" disabled={busy} onClick={() => void remove(row)}>{t("Remove")}</button>}</div>)}</div> : <p className="p-8 text-center text-sm text-slate-500">{t("No holidays have been added.")}</p>}</section>
  </div>;
}
