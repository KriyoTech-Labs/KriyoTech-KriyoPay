"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Declaration = { id: string; employee_id: string; employee_name: string; financial_year: number; category: string; declared_amount: string; approved_amount: string | null; has_proof: boolean; status: string; review_note: string; can_edit: boolean; can_review: boolean };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRTaxDeclarationsPage() {
  const { t } = useLanguage();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [declarations, setDeclarations] = useState<Declaration[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Declaration | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [reviewing, setReviewing] = useState<Declaration | null>(null);
  const [approvedAmount, setApprovedAmount] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch(`/hr/tax-declarations?financial_year=${year}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load tax declarations.");
      setDeclarations(body.results); setCanCreate(body.can_create);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load tax declarations."); }
    finally { setLoading(false); }
  }, [year]);

  useEffect(() => { void load(); }, [load]);

  async function saveDeclaration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const payload = { financial_year: Number(values.get("financial_year")), category: values.get("category"), declared_amount: values.get("declared_amount") };
      const response = await apiFetch(editing ? `/hr/tax-declarations/${editing.id}` : "/hr/tax-declarations", { method: editing ? "PUT" : "POST", body: JSON.stringify(payload) });
      const record = await response.json();
      if (!response.ok) throw new Error(record.detail || record.error || "Could not save declaration.");
      if (proofFile) {
        const data = new FormData(); data.append("file", proofFile);
        const proofResponse = await apiFetch(`/hr/tax-declarations/${record.id}/proof`, { method: "POST", body: data });
        const proofBody = await proofResponse.json();
        if (!proofResponse.ok) throw new Error(proofBody.detail || proofBody.error || "Draft saved, but proof upload failed.");
      }
      form.reset(); setEditing(null); setProofFile(null); setMessage(t("Declaration draft saved.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save declaration."); await load(); }
    finally { setBusy(false); }
  }

  async function act(endpoint: string, payload?: object, method = "POST") {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(endpoint, { method, ...(payload ? { body: JSON.stringify(payload) } : {}) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not update declaration.");
      setReviewing(null); setEditing(null); setProofFile(null); setMessage(t("Declaration updated.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update declaration."); }
    finally { setBusy(false); }
  }

  async function downloadProof(declaration: Declaration) {
    try {
      const response = await apiFetch(`/hr/tax-declarations/${declaration.id}/proof/download`);
      if (!response.ok) throw new Error("Could not download declaration proof.");
      const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = "tax-declaration-proof"; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not download declaration proof."); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Tax declarations")} description={t("Submit declared amounts and proof for HR review. This records reviewed declarations only; it does not calculate tax or change payroll.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    <label className="mt-5 block max-w-xs text-xs font-semibold text-slate-600">{t("Financial year starting")}<input type="number" min={2000} max={2200} value={year} onChange={event => setYear(Number(event.target.value))} className={field}/></label>
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading tax declarations")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-2">
      {canCreate && <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{editing ? t("Edit declaration") : t("New declaration")}</h2>
        <form onSubmit={event => void saveDeclaration(event)} className="mt-4 grid gap-3">
          <label className="text-xs font-semibold text-slate-600">{t("Declaration category")}<input name="category" required minLength={2} maxLength={120} defaultValue={editing?.category || ""} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Declared amount (INR)")}<input name="declared_amount" type="number" required min="0.01" max="9999999999.99" step="0.01" defaultValue={editing?.declared_amount || ""} className={field}/></label>
          <input name="financial_year" type="hidden" value={year}/>
          <label className="text-xs font-semibold text-slate-600">{t("Supporting proof (optional before submission)")}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" onChange={event => setProofFile(event.target.files?.[0] || null)} className={field}/></label>
          <p className="text-xs text-slate-500">{t("Proof uploads are private, limited to 10 MB, and require a clean malware scan. HR approval requires proof.")}</p>
          <div className="flex flex-wrap gap-2"><button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save draft")}</button>{editing && <button type="button" onClick={() => { setEditing(null); setProofFile(null); }} className="min-h-10 rounded-lg border border-line px-4 text-sm">{t("Cancel")}</button>}</div>
        </form>
      </section>}
      <section className="rounded-xl border border-line bg-white p-5 shadow-card xl:col-span-2">
        <h2 className="text-base font-bold">{t("Declarations for year starting")} {year}</h2>
        {declarations.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No declarations found for this year.")}</p> : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="text-slate-500"><tr><th className="py-2">{t("Employee")}</th><th>{t("Category")}</th><th>{t("Declared (INR)")}</th><th>{t("Approved (INR)")}</th><th>{t("Status")}</th><th>{t("Proof & actions")}</th></tr></thead><tbody>{declarations.map(row => <tr key={row.id} className="border-t border-line align-top"><td className="py-3">{row.employee_name}</td><td className="py-3">{row.category}{row.review_note && <p className="mt-1 text-slate-500">{row.review_note}</p>}</td><td className="py-3">{Number(row.declared_amount).toLocaleString("en-IN")}</td><td className="py-3">{row.approved_amount == null ? "—" : Number(row.approved_amount).toLocaleString("en-IN")}</td><td className="py-3">{t(row.status)}</td><td className="py-3"><div className="flex flex-wrap gap-2">{row.has_proof && <button type="button" onClick={() => void downloadProof(row)} className="font-semibold text-forest">{t("Download proof")}</button>}{row.can_edit && <button type="button" onClick={() => setEditing(row)} className="font-semibold text-forest">{t("Edit")}</button>}{row.can_edit && row.status === "DRAFT" && <button type="button" disabled={busy} onClick={() => void act(`/hr/tax-declarations/${row.id}/submit`)} className="font-semibold text-forest">{t("Submit for review")}</button>}{row.can_review && <button type="button" onClick={() => { setReviewing(row); setApprovedAmount(row.declared_amount); setReviewNote(""); }} className="font-semibold text-forest">{t("Review")}</button>}</div></td></tr>)}</tbody></table></div>}
      </section>
      {reviewing && <section className="rounded-xl border border-line bg-white p-5 shadow-card xl:col-span-2"><h2 className="text-base font-bold">{t("Review declaration")}: {reviewing.employee_name}</h2><p className="mt-1 text-sm">{reviewing.category} · {t("Declared")}: {reviewing.declared_amount} INR</p>{reviewing.has_proof ? <button type="button" onClick={() => void downloadProof(reviewing)} className="mt-2 text-sm font-semibold text-forest">{t("Download supporting proof")}</button> : <p className="mt-2 text-sm text-amber-700">{t("Proof is required before approval. You can reject this declaration and request proof.")}</p>}<div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">{t("Approved amount (INR)")}<input type="number" min="0" max={reviewing.declared_amount} step="0.01" value={approvedAmount} onChange={event => setApprovedAmount(event.target.value)} className={field}/></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Review note")}<textarea required minLength={2} maxLength={1000} value={reviewNote} onChange={event => setReviewNote(event.target.value)} rows={3} className={`${field} py-2`}/></label><button type="button" disabled={busy || !reviewNote.trim() || !reviewing.has_proof} onClick={() => void act(`/hr/tax-declarations/${reviewing.id}/review`, { approve: true, approved_amount: approvedAmount, note: reviewNote })} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Approve")}</button><button type="button" disabled={busy || !reviewNote.trim()} onClick={() => void act(`/hr/tax-declarations/${reviewing.id}/review`, { approve: false, note: reviewNote })} className="min-h-10 rounded-lg border border-line px-4 text-sm font-semibold disabled:opacity-50">{t("Reject")}</button></div></section>}
    </div>}
  </main>;
}
