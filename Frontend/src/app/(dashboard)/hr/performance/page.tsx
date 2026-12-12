"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Review = { id: string; employee_id: string; employee_name: string; reviewer_name: string | null; review_period: string; status: string; rating: string | null; goals_achieved: string; areas_for_improvement: string; comments: string; review_date: string | null; next_review_date: string | null };
type Directory = { results: Employee[] };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRPerformancePage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Review[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reviews, profile, directory] = await Promise.all([apiFetch("/hr/performance/appraisals"), apiFetch("/auth/me"), apiFetch("/hr/employees?page_size=100")]);
      const reviewBody = await reviews.json();
      if (!reviews.ok) throw new Error(reviewBody.detail || reviewBody.error || "Could not load reviews.");
      setRows(reviewBody);
      if (profile.ok) { const user = await profile.json(); setCanManage(["OWNER", "HR"].includes(user.role)); }
      if (directory.ok) { const body: Directory = await directory.json(); setEmployees(body.results); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load reviews."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget;
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/performance/appraisals", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not create review.");
      form.reset(); setMessage(t("Performance review created.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create review."); }
    finally { setBusy(false); }
  }

  async function complete(row: Review) {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/performance/appraisals/${row.id}`, { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not update review.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update review."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Performance reviews")} description={t("Review ratings and feedback are visible only to HR, the employee, their manager, and the named reviewer. Changes are audited.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading performance reviews")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_1.5fr]">
      {canManage && <form onSubmit={event => void createReview(event)} className="h-fit rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Create performance review")}</h2>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Employee")}<select name="employee_id" required className={field}><option value="">{t("Select employee")}</option>{employees.filter(item => item.status === "ACTIVE").map(item => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Reviewer")}<select name="reviewer_id" className={field}><option value="">{t("No reviewer assigned")}</option>{employees.filter(item => item.status === "ACTIVE").map(item => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Review period")}<input name="review_period" required minLength={3} maxLength={100} placeholder="Q1 2026" className={field}/></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Rating (0–5)")}<input name="rating" type="number" min="0" max="5" step="0.1" className={field}/></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Goals achieved")}<textarea name="goals_achieved" maxLength={2000} rows={2} className={`${field} py-2`}/></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Areas for improvement")}<textarea name="areas_for_improvement" maxLength={2000} rows={2} className={`${field} py-2`}/></label>
        <label className="mt-3 block text-xs font-semibold text-slate-600">{t("Comments")}<textarea name="comments" maxLength={2000} rows={2} className={`${field} py-2`}/></label>
        <button disabled={busy || employees.length === 0} className="mt-4 min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save review")}</button>
      </form>}
      <section className="rounded-xl border border-line bg-white p-5 shadow-card"><h2 className="text-base font-bold">{t("Reviews")}</h2>
        {rows.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No performance reviews found.")}</p> : <ul className="mt-3 divide-y divide-line">{rows.map(row => <li key={row.id} className="py-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-3"><span><strong>{row.employee_name}</strong><span className="ml-2 text-slate-500">{row.review_period} · {t(row.status)}{row.rating ? ` · ${row.rating}/5` : ""}</span>{row.reviewer_name && <span className="block text-xs text-slate-500">{t("Reviewer")}: {row.reviewer_name}</span>}</span>{canManage && row.status !== "COMPLETED" && <button type="button" disabled={busy} onClick={() => void complete(row)} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Mark complete")}</button>}</div>
          {row.goals_achieved && <p className="mt-2"><strong>{t("Goals achieved")}:</strong> {row.goals_achieved}</p>}{row.areas_for_improvement && <p className="mt-1"><strong>{t("Areas for improvement")}:</strong> {row.areas_for_improvement}</p>}{row.comments && <p className="mt-1 text-slate-600">{row.comments}</p>}
        </li>)}</ul>}
      </section>
    </div>}
  </main>;
}
