"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlarmClock,
  CalendarDays,
  Check,
  CheckCheck,
  CircleAlert,
  Clock3,
  FileClock,
  Filter,
  Search,
  Send,
  ShieldCheck,
  TimerReset,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type OvertimeRequest = {
  id: string;
  employee_id: string;
  employee_name: string;
  attendance_id: string | null;
  request_date: string;
  hours: string;
  reason: string;
  status: string;
  can_decide: boolean;
};
type StatusFilter = "ALL" | "PENDING" | "APPROVED" | "REJECTED";

const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white transition hover:bg-[#104a39] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(
    undefined,
    { day: "numeric", month: "short", year: "numeric" },
  );
}

function StatusBadge({
  status,
  t,
}: {
  status: string;
  t: (value: string) => string;
}) {
  const styles =
    status === "APPROVED"
      ? "bg-emerald-50 text-emerald-800"
      : status === "REJECTED"
        ? "bg-rose-50 text-rose-800"
        : "bg-amber-50 text-amber-800";
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${styles}`}
    >
      {t(status)}
    </span>
  );
}

function PanelHeading({
  eyebrow,
  title,
  description,
  icon: Icon,
  right,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  icon: typeof Clock3;
  right?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
          <Icon size={19} strokeWidth={1.8} />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
            {t(eyebrow)}
          </p>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">
            {t(title)}
          </h2>
          {description && (
            <p className="mt-1 text-sm text-slate-500">{t(description)}</p>
          )}
        </div>
      </div>
      {right}
    </div>
  );
}

export default function HROvertimePage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<OvertimeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/overtime-requests");
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error(
          "Could not load overtime requests. The server returned an invalid response.",
        );
      }
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load overtime requests.",
        );
      setRows(body);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load overtime requests.",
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
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/overtime-requests", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Overtime request submitted for review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit overtime request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(row: OvertimeRequest, action: "APPROVE" | "REJECT") {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/overtime-requests/${row.id}/decision`,
        { method: "POST", body: JSON.stringify({ action }) },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t(`Overtime request ${action.toLowerCase()}d.`));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not decide overtime request.",
      );
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(
    () =>
      rows.reduce<Record<StatusFilter, number>>(
        (result, row) => {
          result.ALL += 1;
          if (row.status in result) result[row.status as StatusFilter] += 1;
          return result;
        },
        { ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 },
      ),
    [rows],
  );
  const totalHours = useMemo(
    () => rows.reduce((total, row) => total + (Number(row.hours) || 0), 0),
    [rows],
  );
  const reviewHours = useMemo(
    () =>
      rows
        .filter((row) => row.can_decide && row.status === "PENDING")
        .reduce((total, row) => total + (Number(row.hours) || 0), 0),
    [rows],
  );
  const visibleRows = useMemo(
    () =>
      rows.filter((row) => {
        const matchesFilter = filter === "ALL" || row.status === filter;
        const query = search.trim().toLowerCase();
        const matchesSearch =
          !query ||
          [row.employee_name, row.reason].some((value) =>
            value.toLowerCase().includes(query),
          );
        return matchesFilter && matchesSearch;
      }),
    [rows, filter, search],
  );
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const filters: StatusFilter[] = ["ALL", "PENDING", "APPROVED", "REJECTED"];

  return (
    <main className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
        <div
          className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-50">
              <AlarmClock size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Overtime requests")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/75">
              {t("Capture extra hours worked and keep manager reviews moving.")}
            </p>
          </div>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
            <CalendarDays size={16} />
            {todayLabel}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Requests", value: counts.ALL, icon: FileClock },
            {
              label: "Total hours",
              value: totalHours.toFixed(2),
              icon: TimerReset,
            },
            {
              label: "Pending review",
              value: counts.PENDING,
              icon: CircleAlert,
            },
            {
              label: "Hours to review",
              value: reviewHours.toFixed(2),
              icon: CheckCheck,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3 sm:px-4"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
                <Icon size={17} />
              </span>
              <div>
                <p className="text-[11px] leading-4 text-emerald-50/65">
                  {t(label)}
                </p>
                <p className="mt-0.5 text-lg font-semibold leading-5">
                  {value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </header>

      {message && (
        <div className="mt-5">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      {loading ? (
        <div className="mt-6">
          <ContentSkeleton
            variant="table"
            label={t("Loading overtime requests")}
          />
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <section className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
            <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
              <PanelHeading
                eyebrow="Log extra hours"
                title="New overtime request"
                description="Share the date, duration, and reason for your extra work."
                icon={AlarmClock}
              />
              <form
                onSubmit={(event) => void submit(event)}
                className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Work date")}
                  <input
                    name="request_date"
                    type="date"
                    required
                    max={new Date().toISOString().slice(0, 10)}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Overtime hours")}
                  <input
                    name="hours"
                    type="number"
                    min="0.01"
                    max="24"
                    step="0.01"
                    required
                    placeholder="0.00"
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t("Reason")}
                  <input
                    name="reason"
                    maxLength={1000}
                    placeholder={t("What required extra time?")}
                    className={field}
                  />
                </label>
                <div className="sm:col-span-2 xl:col-span-4">
                  <button disabled={busy} className={primaryButton}>
                    <Send size={15} />
                    {busy ? t("Submitting…") : t("Submit request")}
                  </button>
                </div>
              </form>
            </article>
            <article className="rounded-2xl border border-[#e6dcc5] bg-[#faf7ef] p-5 sm:p-6">
              <PanelHeading
                eyebrow="Approval policy"
                title="How overtime review works"
                description="Keep requests tied to a specific workday and provide enough context for a reviewer."
                icon={ShieldCheck}
              />
              <div className="mt-5 space-y-3">
                <div className="flex items-start gap-3 rounded-xl bg-white/75 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <CalendarDays size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t("Use the date the extra work was completed.")}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/75 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <Clock3 size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t("Enter the total overtime hours for that day.")}
                  </p>
                </div>
                <div className="flex items-start gap-3 rounded-xl bg-white/75 p-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-800">
                    <CheckCheck size={16} />
                  </span>
                  <p className="text-xs leading-5 text-slate-600">
                    {t(
                      "Approval records the HR decision only. It does not calculate pay or trigger a payout.",
                    )}
                  </p>
                </div>
              </div>
            </article>
          </section>

          <section
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]"
            aria-label={t("Overtime history and approvals")}
          >
            <div className="border-b border-slate-100 p-5 sm:p-6">
              <PanelHeading
                eyebrow="Overtime log"
                title="History & approvals"
                description="Track submitted hours and review requests that need a decision."
                icon={FileClock}
                right={
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                    {visibleRows.length} {t("shown")}
                  </span>
                }
              />
              <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t("Filter overtime by status")}
                >
                  {filters.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFilter(status)}
                      aria-pressed={filter === status}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${filter === status ? "bg-[#155a45] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >
                      <span>
                        {t(status === "ALL" ? "All requests" : status)}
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
                    {t("Search overtime requests")}
                  </span>
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("Search employee or reason")}
                    className={`${field} mt-0 pl-9`}
                  />
                </label>
              </div>
            </div>
            {visibleRows.length === 0 ? (
              <div className="px-5 py-12 text-center sm:px-8">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                  <Filter size={20} />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">
                  {rows.length
                    ? t("No requests match these filters")
                    : t("No overtime requests found.")}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {rows.length
                    ? t("Try another status or search term.")
                    : t("Submitted overtime requests will appear here.")}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      {[
                        "Employee",
                        "Work date",
                        "Hours",
                        "Reason",
                        "Status",
                        "Actions",
                      ].map((label) => (
                        <th
                          key={label}
                          className="px-4 py-3.5 font-semibold first:pl-6 last:pr-6"
                        >
                          {t(label)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => (
                      <tr
                        key={row.id}
                        className="border-t border-slate-100 align-top transition hover:bg-slate-50/60"
                      >
                        <td className="whitespace-nowrap px-4 py-4 pl-6 font-semibold text-slate-800">
                          {row.employee_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                          {formatDate(row.request_date)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums text-slate-800">
                          {Number(row.hours).toFixed(2)}{" "}
                          <span className="text-xs font-normal text-slate-400">
                            {t("hrs")}
                          </span>
                        </td>
                        <td className="max-w-lg px-4 py-4 text-slate-600">
                          {row.reason || "—"}
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge status={row.status} t={t} />
                        </td>
                        <td className="px-4 py-4 pr-6">
                          {row.can_decide && row.status === "PENDING" ? (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void decide(row, "APPROVE")}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                <Check size={13} />
                                {t("Approve")}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void decide(row, "REJECT")}
                                className="min-h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                              >
                                {t("Reject")}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-500">
              <span>
                {t("Showing {value1} of {value2} requests", {
                  value1: visibleRows.length,
                  value2: rows.length,
                })}
              </span>
              <span>
                {t("{value1} overtime hours in this view", {
                  value1: visibleRows
                    .reduce((sum, row) => sum + (Number(row.hours) || 0), 0)
                    .toFixed(2),
                })}
              </span>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
