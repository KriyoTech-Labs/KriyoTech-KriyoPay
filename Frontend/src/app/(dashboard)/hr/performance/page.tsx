"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ClipboardCheck, FileText, Search, Star, Users } from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
  hrSecondary,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Review = {
  id: string;
  employee_id: string;
  employee_name: string;
  reviewer_name: string | null;
  review_period: string;
  status: string;
  rating: string | null;
  goals_achieved: string;
  areas_for_improvement: string;
  comments: string;
  review_date: string | null;
  next_review_date: string | null;
};
type Directory = { results: Employee[] };

export default function HRPerformancePage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Review[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [view, setView] = useState<"records" | "create">("records");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reviews, profile, directory] = await Promise.all([
        apiFetch("/hr/performance/appraisals"),
        apiFetch("/auth/me"),
        apiFetch("/hr/employees?page_size=100"),
      ]);
      const reviewBody = await reviews.json();
      if (!reviews.ok)
        throw new Error(
          reviewBody.detail || reviewBody.error || "Could not load reviews.",
        );
      setRows(reviewBody);
      if (profile.ok) {
        const user = await profile.json();
        setCanManage(["OWNER", "HR"].includes(user.role));
      }
      if (directory.ok) {
        const body: Directory = await directory.json();
        setEmployees(body.results);
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load reviews.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function createReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/performance/appraisals", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not create review.",
        );
      form.reset();
      setView("records");
      setMessage(t("Performance review created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create review.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function complete(row: Review) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/performance/appraisals/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update review.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update review.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const visible = rows.filter(
    (row) =>
      (status === "ALL" || row.status === status) &&
      (
        row.employee_name +
        " " +
        row.review_period +
        " " +
        (row.reviewer_name || "")
      )
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const rated = rows.filter((row) => row.rating != null && row.rating !== "");
  const average = rated.length
    ? (
        rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length
      ).toFixed(1)
    : "—";

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Performance reviews"
        description="Manage review periods, ratings, and employee feedback."
        metrics={[
          { label: "Total reviews", value: rows.length, icon: ClipboardCheck },
          {
            label: "Completed",
            value: rows.filter((row) => row.status === "COMPLETED").length,
            icon: FileText,
          },
          { label: "Rated reviews", value: rated.length, icon: Star },
          {
            label: "Employees reviewed",
            value: new Set(rows.map((row) => row.employee_id)).size,
            icon: Users,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Review records", icon: FileText },
        ...(canManage ? [{ id: "create", label: "Create review", icon: ClipboardCheck } as const] : []),
      ]} />
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading performance reviews")}
        />
      ) : (
        <div
          className="grid gap-5"
        >
          {canManage && view === "create" && (
            <section className={hrCard}>
              <HRPanelHeading
                title="Create performance review"
                description="Record a review for an employee."
                icon={ClipboardCheck}
              />
              <form
                onSubmit={(event) => void createReview(event)}
                className="mt-5 grid gap-3 sm:grid-cols-2"
              >
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t("Employee")}
                  <select name="employee_id" required className={field}>
                    <option value="">{t("Select employee")}</option>
                    {employees
                      .filter((item) => item.status === "ACTIVE")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.full_name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t("Reviewer")}
                  <select name="reviewer_id" className={field}>
                    <option value="">{t("No reviewer assigned")}</option>
                    {employees
                      .filter((item) => item.status === "ACTIVE")
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.full_name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Review period")}
                  <input
                    name="review_period"
                    required
                    minLength={3}
                    maxLength={100}
                    placeholder="Q1 2026"
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Rating (0–5)")}
                  <input
                    name="rating"
                    type="number"
                    min="0"
                    max="5"
                    step="0.1"
                    className={field}
                  />
                </label>
                {(
                  [
                    "Goals achieved",
                    "Areas for improvement",
                    "Comments",
                  ] as const
                ).map((label, index) => (
                  <label
                    key={label}
                    className="text-xs font-semibold text-slate-600 sm:col-span-2"
                  >
                    {t(label)}
                    <textarea
                      name={
                        ["goals_achieved", "areas_for_improvement", "comments"][
                          index
                        ]
                      }
                      maxLength={2000}
                      rows={2}
                      className={field + " py-2"}
                    />
                  </label>
                ))}
                <button
                  disabled={busy || !employees.length}
                  className={hrButton + " sm:col-span-2 justify-self-start"}
                >
                  {t("Save review")}
                </button>
              </form>
            </section>
          )}
          {view === "records" && <section className={hrCard}>
            <HRPanelHeading
              title="Reviews"
              description="Browse review outcomes and feedback."
              icon={FileText}
            />
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search reviews")}
                  placeholder={t("Search reviews")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <select
                aria-label={t("Filter by status")}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {[
                  "ALL",
                  ...Array.from(new Set(rows.map((row) => row.status))),
                ].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-4 space-y-3">
              {visible.map((row) => (
                <article
                  key={row.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {row.employee_name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {row.review_period}
                        {row.reviewer_name ? " · " + row.reviewer_name : ""}
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                      {t(row.status)}
                    </span>
                  </div>
                  {row.rating != null && row.rating !== "" && (
                    <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-sm font-semibold text-amber-800">
                      <Star size={15} />
                      {row.rating} / 5
                    </p>
                  )}
                  {[
                    ["Goals achieved", row.goals_achieved],
                    ["Areas for improvement", row.areas_for_improvement],
                    ["Comments", row.comments],
                  ].map(
                    ([label, value]) =>
                      value && (
                        <p
                          key={label}
                          className="mt-2 whitespace-pre-wrap text-sm text-slate-600"
                        >
                          <strong>{t(label)} · </strong>
                          {value}
                        </p>
                      ),
                  )}
                  {canManage && row.status !== "COMPLETED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void complete(row)}
                      className={hrSecondary + " mt-3"}
                    >
                      {t("Mark complete")}
                    </button>
                  )}
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No performance reviews found.")}
                </p>
              )}
            </div>
            {rated.length > 0 && (
              <p className="mt-4 text-xs text-slate-500">
                {t("Average rating")} · {average} / 5
              </p>
            )}
          </section>}
        </div>
      )}
    </main>
  );
}
