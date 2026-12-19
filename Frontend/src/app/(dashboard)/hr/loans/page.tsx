"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeIndianRupee,
  Check,
  CheckCheck,
  CircleAlert,
  FileText,
  HandCoins,
  Search,
  Send,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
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

const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const money = (value: string) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "INR",
  }).format(Number(value));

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
      const [applicationsResponse, profileResponse] = await Promise.all([
        apiFetch("/hr/loans"),
        apiFetch("/auth/me"),
      ]);
      let rows;
      try {
        rows = await applicationsResponse.json();
      } catch {
        throw new Error(
          "Could not load loan applications. The server returned an invalid response.",
        );
      }
      if (!applicationsResponse.ok)
        throw new Error(
          rows.detail || rows.error || "Could not load loan applications.",
        );
      setApplications(rows);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        setCanManage(["OWNER", "HR"].includes(profile.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load loan applications.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/loans", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not submit loan application.",
        );
      form.reset();
      setMessage(t("Loan application submitted for HR review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit loan application.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(
    application: LoanApplication,
    action: "APPROVE" | "REJECT" | "CANCEL",
  ) {
    setBusy(true);
    setMessage("");
    try {
      const suffix = action === "CANCEL" ? "cancel" : "decision";
      const response = await apiFetch(`/hr/loans/${application.id}/${suffix}`, {
        method: "POST",
        body: JSON.stringify(action === "CANCEL" ? {} : { action }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update loan application.",
        );
      setMessage(
        t(
          action === "CANCEL"
            ? "Loan application cancelled."
            : `Loan application ${action.toLowerCase()}D.`,
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update loan application.",
      );
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(
    () =>
      applications.reduce<Record<"ALL" | LoanApplication["status"], number>>(
        (result, application) => {
          result.ALL += 1;
          result[application.status] += 1;
          return result;
        },
        { ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 },
      ),
    [applications],
  );
  const pendingAmount = useMemo(
    () =>
      applications
        .filter((application) => application.status === "PENDING")
        .reduce(
          (sum, application) => sum + (Number(application.amount) || 0),
          0,
        ),
    [applications],
  );
  const [filter, setFilter] = useState<"ALL" | LoanApplication["status"]>(
    "ALL",
  );
  const [search, setSearch] = useState("");
  const visibleApplications = useMemo(
    () =>
      applications.filter((application) => {
        const matchesStatus = filter === "ALL" || application.status === filter;
        const query = search.trim().toLowerCase();
        const matchesSearch =
          !query ||
          [
            application.employee_name,
            application.loan_type,
            application.reason,
          ].some((value) => value.toLowerCase().includes(query));
        return matchesStatus && matchesSearch;
      }),
    [applications, filter, search],
  );
  const statuses = [
    "ALL",
    "PENDING",
    "APPROVED",
    "REJECTED",
    "CANCELLED",
  ] as const;
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
        <div
          className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-50">
              <HandCoins size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Loans & advances")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
              {t(
                "Submit employee loan requests and review applications within the HR workspace.",
              )}
            </p>
          </div>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
            {t(todayLabel)}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Total applications", value: counts.ALL, icon: FileText },
            {
              label: "Pending review",
              value: counts.PENDING,
              icon: CircleAlert,
            },
            {
              label: "Approved for finance review",
              value: counts.APPROVED,
              icon: CheckCheck,
            },
            {
              label: "Pending amount",
              value: money(String(pendingAmount)),
              icon: BadgeIndianRupee,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3 sm:px-4"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
                <Icon size={17} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] leading-4 text-emerald-50/65">
                  {t(label)}
                </p>
                <p className="mt-0.5 truncate text-lg font-semibold leading-5">
                  {value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </header>
      <WorkflowFeedback message={message} onRefresh={() => void load()} />
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading loan applications")}
        />
      ) : (
        <div className="space-y-5">
          <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
            <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                  <Wallet size={19} />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                    {t("Request funding")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("Apply for a loan or salary advance")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t(
                      "Share the amount, proposed installment, and reason for your request.",
                    )}
                  </p>
                </div>
              </div>
              <form
                onSubmit={(event) => void submit(event)}
                className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Loan type")}
                  <select
                    className={field}
                    name="loan_type"
                    defaultValue="Personal"
                    required
                  >
                    <option>Personal</option>
                    <option>Advance Salary</option>
                    <option>Other</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Requested amount (INR)")}
                  <input
                    className={field}
                    type="number"
                    name="amount"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Requested interest rate (%)")}
                  <input
                    className={field}
                    type="number"
                    name="interest_rate"
                    min="0"
                    max="999.99"
                    step="0.01"
                    defaultValue="0"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Proposed monthly installment (INR)")}
                  <input
                    className={field}
                    type="number"
                    name="emi_amount"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2 xl:col-span-4">
                  {t("Reason (optional)")}
                  <textarea
                    className={`${field} min-h-24 py-2`}
                    name="reason"
                    maxLength={1000}
                    placeholder={t("What is the request for?")}
                  />
                </label>
                <div className="sm:col-span-2 xl:col-span-4">
                  <button
                    disabled={busy}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white transition hover:bg-[#104a39] disabled:opacity-50"
                  >
                    <Send size={15} />
                    {busy ? t("Submitting…") : t("Submit application")}
                  </button>
                </div>
              </form>
            </article>
            <aside className="rounded-2xl border border-[#e6dcc5] bg-[#faf7ef] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-amber-800">
                  <ShieldAlert size={19} />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-800">
                    {t("Review process")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("HR review first")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {t(
                      "Applications are reviewed within the HR workspace before any finance review.",
                    )}
                  </p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <FileText size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "Include a clear reason and a proposed monthly installment.",
                    )}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <Check size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "An HR approval moves the request to finance review; it does not issue funds or create a repayment schedule.",
                    )}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/80 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <ShieldAlert size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "Loan requests do not change payroll or driver payouts.",
                    )}
                  </p>
                </div>
              </div>
            </aside>
          </section>

          <section
            aria-label={t("Loan applications")}
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]"
          >
            <div className="border-b border-slate-100 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                    {t("Application register")}
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                    {t("Applications")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t(
                      "Track request amounts, installments, and review status.",
                    )}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {visibleApplications.length} {t("shown")}
                </span>
              </div>
              <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t("Filter loan applications by status")}
                >
                  {statuses.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFilter(status)}
                      aria-pressed={filter === status}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${filter === status ? "bg-[#155a45] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >
                      <span>
                        {t(status === "ALL" ? "All applications" : status)}
                      </span>
                      <span
                        className={
                          filter === status
                            ? "text-emerald-100"
                            : "text-slate-400"
                        }
                      >
                        {counts[status]}
                      </span>
                    </button>
                  ))}
                </div>
                <label className="relative block w-full lg:max-w-xs">
                  <span className="sr-only">
                    {t("Search loan applications")}
                  </span>
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("Search employee, type, reason")}
                    className="mt-0 min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                  />
                </label>
              </div>
            </div>
            {visibleApplications.length ? (
              <div className="divide-y divide-slate-100">
                {visibleApplications.map((application) => (
                  <article
                    key={application.id}
                    className="grid gap-5 p-5 transition hover:bg-slate-50/40 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.45fr)] sm:p-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {canManage && (
                          <h3 className="text-base font-semibold text-slate-900">
                            {application.employee_name}
                          </h3>
                        )}
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                          {t(application.loan_type)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${application.status === "APPROVED" ? "bg-emerald-50 text-emerald-800" : application.status === "REJECTED" ? "bg-rose-50 text-rose-800" : application.status === "CANCELLED" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800"}`}
                        >
                          {t(application.status)}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                          <p className="text-[11px] text-slate-500">
                            {t("Requested amount")}
                          </p>
                          <p className="mt-1 text-base font-semibold tabular-nums text-slate-900">
                            {money(application.amount)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                          <p className="text-[11px] text-slate-500">
                            {t("Proposed monthly installment")}
                          </p>
                          <p className="mt-1 text-base font-semibold tabular-nums text-slate-900">
                            {money(application.emi_amount)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                          <p className="text-[11px] text-slate-500">
                            {t("Requested interest rate")}
                          </p>
                          <p className="mt-1 text-base font-semibold text-slate-900">
                            {application.interest_rate}%
                          </p>
                        </div>
                      </div>
                      {application.reason && (
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                          {application.reason}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-3 lg:flex-col lg:items-end lg:justify-center">
                      {application.can_decide && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void decide(application, "APPROVE")}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <Check size={14} />
                            {t("Approve for finance review")}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void decide(application, "REJECT")}
                            className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
                          >
                            {t("Reject")}
                          </button>
                        </div>
                      )}
                      {application.can_cancel && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(application, "CANCEL")}
                          className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
                        >
                          {t("Cancel application")}
                        </button>
                      )}
                      <p className="text-[11px] text-slate-400">
                        {t(
                          "Approval does not issue funds or set up repayment.",
                        )}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center sm:px-8">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                  <Search size={20} />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">
                  {applications.length
                    ? t("No applications match these filters")
                    : t("No loan applications yet.")}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {applications.length
                    ? t("Try another status or search term.")
                    : t(
                        "Submitted loan requests will appear here for tracking and review.",
                      )}
                </p>
              </div>
            )}
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-500">
              <span>
                {t("Showing {value1} of {value2} applications", {
                  value1: visibleApplications.length,
                  value2: applications.length,
                })}
              </span>
              <span>
                {t("Approved applications proceed to finance review.")}
              </span>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
