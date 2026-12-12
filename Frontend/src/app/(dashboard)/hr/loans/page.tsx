"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { apiFetch } from "@/lib/api";

type LoanApplication = {
  id: string;
  employee_id: string;
  employee_name: string;
  loan_type: string;
  amount: string;
  interest_rate: string;
  emi_amount: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  can_decide: boolean;
  can_cancel: boolean;
};

const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";
const money = (value: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: "INR" }).format(Number(value));

export default function HRLoansPage() {
  const { t } = useLanguage();
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [applicationsResponse, profileResponse] = await Promise.all([apiFetch("/hr/loans"), apiFetch("/auth/me")]);
      const rows = await applicationsResponse.json();
      if (!applicationsResponse.ok) throw new Error(rows.detail || rows.error || "Could not load loan applications.");
      setApplications(rows);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        setCanManage(["OWNER", "HR"].includes(profile.role));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load loan applications.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/loans", { method: "POST", body: JSON.stringify(values) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not submit loan application.");
      form.reset(); setMessage(t("Loan application submitted for HR review.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not submit loan application."); }
    finally { setBusy(false); }
  }

  async function decide(application: LoanApplication, action: "APPROVE" | "REJECT" | "CANCEL") {
    setBusy(true); setMessage("");
    try {
      const suffix = action === "CANCEL" ? "cancel" : "decision";
      const response = await apiFetch(`/hr/loans/${application.id}/${suffix}`, {
        method: "POST", body: JSON.stringify(action === "CANCEL" ? {} : { action }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not update loan application.");
      setMessage(t(action === "CANCEL" ? "Loan application cancelled." : `Loan application ${action.toLowerCase()}D.`)); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update loan application."); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto grid w-full max-w-6xl gap-5 p-5 sm:p-7">
    <EnterpriseHeading title={t("Loans & advances")} description={t("Submit employee loan requests and review applications within the HR workspace.")} />
    <WorkflowFeedback message={message} onRefresh={() => void load()} />
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h2 className="font-semibold">{t("Apply for a loan or salary advance")}</h2>
      <p className="mt-1 text-xs text-slate-500">{t("This workflow records a request for HR review. Approval does not issue funds, create a repayment schedule, or change payroll or driver payouts.")}</p>
      <form onSubmit={event => void submit(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold text-slate-600">{t("Loan type")}
          <select className={field} name="loan_type" defaultValue="Personal" required><option>Personal</option><option>Advance Salary</option><option>Other</option></select>
        </label>
        <label className="text-xs font-semibold text-slate-600">{t("Requested amount (INR)")}<input className={field} type="number" name="amount" min="0.01" step="0.01" required /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Requested interest rate (%)")}<input className={field} type="number" name="interest_rate" min="0" max="999.99" step="0.01" defaultValue="0" required /></label>
        <label className="text-xs font-semibold text-slate-600">{t("Proposed monthly installment (INR)")}<input className={field} type="number" name="emi_amount" min="0.01" step="0.01" required /></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Reason (optional)")}<textarea className={`${field} min-h-20 py-2`} name="reason" maxLength={1000} /></label>
        <button disabled={busy} className="w-fit self-end rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("Submitting…") : t("Submit application")}</button>
      </form>
    </section>
    <section aria-label={t("Loan applications")} className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <h2 className="border-b border-line px-5 py-4 font-semibold">{t("Applications")}</h2>
      {loading ? <ContentSkeleton variant="table" label={t("Loading loan applications")} /> : applications.length ? <div className="divide-y divide-line">
        {applications.map(application => <article key={application.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-[240px] flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{canManage ? `${application.employee_name} · ` : ""}{t(application.loan_type)}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold">{t(application.status)}</span></div>
            <p className="mt-1 text-sm text-slate-600">{money(application.amount)} · {t("proposed monthly installment")} {money(application.emi_amount)} · {application.interest_rate}%</p>
            {application.reason && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">{application.reason}</p>}
          </div>
          {(application.can_decide || application.can_cancel) && <div className="flex gap-2">
            {application.can_decide && <><button type="button" disabled={busy} onClick={() => void decide(application, "APPROVE")} className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Approve for finance review")}</button><button type="button" disabled={busy} onClick={() => void decide(application, "REJECT")} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Reject")}</button></>}
            {application.can_cancel && <button type="button" disabled={busy} onClick={() => void decide(application, "CANCEL")} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Cancel application")}</button>}
          </div>}
        </article>)}
      </div> : <p className="p-8 text-center text-sm text-slate-500">{t("No loan applications yet.")}</p>}
    </section>
  </main>;
}
