"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Claim = {
  id: string;
  employee_id: string;
  employee_name: string;
  category: string;
  expense_date: string;
  amount: string;
  currency: string;
  description: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  can_decide: boolean;
  can_upload_receipt: boolean;
  receipts: Receipt[];
};

type Receipt = { id: string; original_filename: string; media_type: string; size_bytes: number; created_at: string };

const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

function formatAmount(amount: string, currency: string) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(amount));
}

export default function HRReimbursementsPage() {
  const { t } = useLanguage();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/reimbursements");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load reimbursement claims.");
      setClaims(body);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load reimbursement claims.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/reimbursements", { method: "POST", body: JSON.stringify(values) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not submit reimbursement claim.");
      form.reset();
      setMessage(t("Reimbursement claim submitted for review."));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not submit reimbursement claim.");
    } finally { setBusy(false); }
  }

  async function decide(claim: Claim, action: "APPROVE" | "REJECT") {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/reimbursements/${claim.id}/decision`, {
        method: "POST", body: JSON.stringify({ action }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not update reimbursement claim.");
      setMessage(t(action === "APPROVE" ? "Reimbursement claim approved." : "Reimbursement claim rejected."));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update reimbursement claim.");
    } finally { setBusy(false); }
  }

  async function uploadReceipt(claim: Claim, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || !file.size) return;
    setBusy(true);
    setMessage("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await apiFetch(`/hr/reimbursements/${claim.id}/receipts`, { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || result.error || "Could not upload receipt.");
      form.reset();
      setMessage(t("Receipt uploaded securely."));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upload receipt.");
    } finally { setBusy(false); }
  }

  async function downloadReceipt(claim: Claim, receipt: Receipt) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/reimbursements/${claim.id}/receipts/${receipt.id}/download`);
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.detail || body.error || "Could not download receipt.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = receipt.original_filename;
      link.click();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not download receipt.");
    } finally { setBusy(false); }
  }

  return <main className="mx-auto grid w-full max-w-6xl gap-5 p-5 sm:p-7">
    <EnterpriseHeading title={t("Reimbursements")} description={t("Submit employee expense claims and review claims for your direct reports or workspace. Approval records the decision only; it does not create a payroll item or payment.")} />
    <WorkflowFeedback message={message} onRefresh={() => void load()} />
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h2 className="font-semibold">{t("Submit a reimbursement claim")}</h2>
      <form onSubmit={event => void submit(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold text-slate-600">{t("Category")}
          <select className={field} name="category" required defaultValue="TRAVEL">
            {["TRAVEL", "MEALS", "LODGING", "SUPPLIES", "OTHER"].map(category => <option key={category} value={category}>{t(category)}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">{t("Expense date")}<input className={field} type="date" name="expense_date" required /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Amount")}<input className={field} type="number" name="amount" min="0.01" step="0.01" required /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Currency")}<input className={field} name="currency" defaultValue="INR" pattern="[A-Z]{3}" maxLength={3} required /></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Description")}
          <textarea className={`${field} min-h-20 py-2`} name="description" maxLength={2000} required />
        </label>
        <button disabled={busy} className="w-fit self-end rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("Submitting…") : t("Submit claim")}</button>
      </form>
      <p className="mt-3 text-xs text-slate-500">{t("Receipts are stored privately and scanned before acceptance. Claim approval does not initiate payment.")}</p>
    </section>
    <section aria-label={t("Reimbursement claims")} className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <h2 className="border-b border-line px-5 py-4 font-semibold">{t("Claims")}</h2>
      {loading ? <ContentSkeleton variant="table" label={t("Loading reimbursement claims")} /> : claims.length ? <div className="divide-y divide-line">
        {claims.map(claim => <article key={claim.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-[240px] flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{claim.employee_name} · {t(claim.category)}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold">{t(claim.status)}</span></div>
            <p className="mt-1 text-sm text-slate-600">{claim.expense_date} · {formatAmount(claim.amount, claim.currency)}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">{claim.description}</p>
            {claim.receipts.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600">{t("Receipts")}</span>
              {claim.receipts.map(receipt => <button key={receipt.id} type="button" disabled={busy} onClick={() => void downloadReceipt(claim, receipt)} className="rounded-md border border-line px-2.5 py-1.5 text-forest underline disabled:opacity-50">{receipt.original_filename} · {(receipt.size_bytes / 1024).toFixed(0)} KB</button>)}
            </div>}
            {claim.can_upload_receipt && <form onSubmit={event => void uploadReceipt(claim, event)} className="mt-3 flex flex-wrap items-center gap-2">
              <input aria-label={t("Receipt file")} className="max-w-full text-xs" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required />
              <button disabled={busy} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Upload receipt")}</button>
              <span className="text-xs text-slate-500">{t("PDF, JPG, PNG, or WEBP · up to 10 MB · pending claims only")}</span>
            </form>}
          </div>
          {claim.can_decide && <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void decide(claim, "APPROVE")} className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Approve")}</button>
            <button type="button" disabled={busy} onClick={() => void decide(claim, "REJECT")} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Reject")}</button>
          </div>}
        </article>)}
      </div> : <p className="p-8 text-center text-sm text-slate-500">{t("No reimbursement claims yet.")}</p>}
    </section>
  </main>;
}
