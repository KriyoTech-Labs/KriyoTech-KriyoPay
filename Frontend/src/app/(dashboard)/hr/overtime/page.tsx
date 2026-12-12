"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type OvertimeRequest = { id: string; employee_id: string; employee_name: string; attendance_id: string | null; request_date: string; hours: string; reason: string; status: string; can_decide: boolean };

export default function HROvertimePage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<OvertimeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/overtime-requests");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load overtime requests.");
      setRows(body);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load overtime requests."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/overtime-requests", { method: "POST", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset(); setMessage(t("Overtime request submitted for review.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not submit overtime request."); }
    finally { setBusy(false); }
  }

  async function decide(row: OvertimeRequest, action: "APPROVE" | "REJECT") {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/overtime-requests/${row.id}/decision`, { method: "POST", body: JSON.stringify({ action }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t(`Overtime request ${action.toLowerCase()}d.`)); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not decide overtime request."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Overtime requests")} description={t("Request and review overtime hours. Approval records the HR decision only; it does not calculate pay or trigger a payout.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    <section className="mt-5 rounded-xl border border-line bg-white p-5 shadow-card">
      <h2 className="text-base font-bold">{t("New overtime request")}</h2>
      <form onSubmit={event => void submit(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-slate-600">{t("Work date")}<input name="request_date" type="date" required max={new Date().toISOString().slice(0, 10)} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Overtime hours")}<input name="hours" type="number" min="0.01" max="24" step="0.01" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Reason")}<input name="reason" maxLength={1000} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
        <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Submit request")}</button>
      </form>
    </section>
    <section className="mt-5 overflow-hidden rounded-xl border border-line bg-white shadow-card">
      <h2 className="border-b border-line px-5 py-4 text-sm font-bold">{t("Overtime history and approvals")}</h2>
      {loading ? <div className="p-5"><ContentSkeleton variant="table" label={t("Loading overtime requests")}/></div> : rows.length === 0 ? <p className="px-5 py-8 text-sm text-slate-500">{t("No overtime requests found.")}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Employee", "Work date", "Hours", "Reason", "Status", "Actions"].map(label => <th key={label} className="px-4 py-3">{t(label)}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-t border-line align-top"><td className="px-4 py-3 font-semibold">{row.employee_name}</td><td className="px-4 py-3 whitespace-nowrap">{row.request_date}</td><td className="px-4 py-3">{row.hours}</td><td className="max-w-sm px-4 py-3">{row.reason || "—"}</td><td className="px-4 py-3">{t(row.status)}</td><td className="px-4 py-3">{row.can_decide && row.status === "PENDING" && <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void decide(row, "APPROVE")} className="rounded-md bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Approve")}</button><button type="button" disabled={busy} onClick={() => void decide(row, "REJECT")} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Reject")}</button></div>}</td></tr>)}</tbody></table></div>}
    </section>
  </main>;
}
