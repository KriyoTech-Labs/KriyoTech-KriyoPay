"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Certification = { id: string; employee_id: string; employee_name: string; verification_id: string; name: string; issuing_authority: string; issue_date: string; expiry_date: string | null; is_expired: boolean };
type Verified = { verification_id: string; name: string; issuing_authority: string; issue_date: string; expiry_date: string | null; is_expired: boolean; is_valid: boolean };
type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRCertificationsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Certification[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState<Verified | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [certifications, profile] = await Promise.all([apiFetch("/hr/certifications"), apiFetch("/auth/me")]);
      const body = await certifications.json(); if (!certifications.ok) throw new Error(body.detail || body.error || "Could not load certifications.");
      setRows(body);
      if (profile.ok) { const user = await profile.json(); const manager = ["OWNER", "HR"].includes(user.role); setCanManage(manager); if (manager) { const response = await apiFetch("/hr/employees?page_size=100"); if (response.ok) { const directory: Directory = await response.json(); setEmployees(directory.results.filter(employee => employee.status === "ACTIVE")); } } }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load certifications."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); if (!values.employee_id) delete values.employee_id;
    setBusy(true); setMessage(""); setVerified(null);
    try { const response = await apiFetch("/hr/certifications", { method: "POST", body: JSON.stringify(values) }); const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not save certification."); form.reset(); setMessage(t("Certification saved.")); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save certification."); }
    finally { setBusy(false); }
  }

  async function verify(code: string) {
    setBusy(true); setMessage(""); setVerified(null);
    try { const response = await apiFetch(`/hr/certifications/verify/${encodeURIComponent(code)}`); const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not verify certification."); setVerified(body); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not verify certification."); }
    finally { setBusy(false); }
  }

  async function updateExpiry(row: Certification, event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = new FormData(event.currentTarget); const expiry = values.get("expiry_date");
    setBusy(true); setMessage("");
    try { const response = await apiFetch(`/hr/certifications/${row.id}`, { method: "PATCH", body: JSON.stringify({ expiry_date: expiry || null }) }); const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not update certification."); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not update certification."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Certifications")} description={t("Store certification metadata and verify records inside the employee’s workspace. Certificate files are not uploaded in this workflow.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {verified && <div className="mt-4 rounded-xl border border-line bg-white p-4 text-sm"><strong>{verified.is_valid ? t("Certification verified") : t("Certification expired")}</strong><p className="mt-1">{verified.name} · {verified.issuing_authority} · {verified.issue_date}{verified.expiry_date ? ` – ${verified.expiry_date}` : ""}</p><p className="mt-1 text-xs text-slate-500">{t("Verification code")}: {verified.verification_id}</p></div>}
    <form onSubmit={event => void add(event)} className="mt-5 grid gap-3 rounded-xl border border-line bg-white p-5 shadow-card sm:grid-cols-2">
      <h2 className="text-base font-bold sm:col-span-2">{t("Add a certification")}</h2>
      {canManage && <label className="text-xs font-semibold text-slate-600">{t("Employee")}<select name="employee_id" required className={field}><option value="">{t("Select employee")}</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}</select></label>}
      <label className="text-xs font-semibold text-slate-600">{t("Certification name")}<input name="name" required minLength={3} maxLength={200} className={field}/></label>
      <label className="text-xs font-semibold text-slate-600">{t("Issuing authority")}<input name="issuing_authority" required minLength={2} maxLength={120} className={field}/></label>
      <label className="text-xs font-semibold text-slate-600">{t("Issue date")}<input name="issue_date" type="date" required className={field}/></label>
      <label className="text-xs font-semibold text-slate-600">{t("Expiry date (optional)")}<input name="expiry_date" type="date" className={field}/></label>
      <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save certification")}</button>
    </form>
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading certifications")}/></div> : <section className="mt-5 space-y-3">{rows.length === 0 ? <p className="rounded-xl border border-line bg-white px-5 py-8 text-sm text-slate-500">{t("No certifications found.")}</p> : rows.map(row => <article key={row.id} className="rounded-xl border border-line bg-white p-5 shadow-card"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-bold">{row.name}</h2><p className="mt-1 text-xs text-slate-500">{row.employee_name} · {row.issuing_authority} · {row.issue_date}{row.expiry_date ? ` – ${row.expiry_date}` : ""}</p><p className="mt-1 text-xs text-slate-500">{t("Verification code")}: {row.verification_id} · {t(row.is_expired ? "Expired" : "Current")}</p></div><button type="button" disabled={busy} onClick={() => void verify(row.verification_id)} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Verify")}</button></div>{canManage && <form onSubmit={event => void updateExpiry(row, event)} className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs font-semibold text-slate-600">{t("Update expiry date")}<input name="expiry_date" type="date" defaultValue={row.expiry_date || ""} className={field}/></label><button disabled={busy} className="min-h-10 rounded-lg border border-line px-3 text-xs font-semibold disabled:opacity-50">{t("Save expiry")}</button></form>}</article>)}</section>}
  </main>;
}
