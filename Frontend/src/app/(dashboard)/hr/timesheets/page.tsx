"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
  Fragment,
} from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCheck,
  Clock3,
  FileClock,
  Filter,
  Plus,
  Search,
  Send,
  TimerReset,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Timesheet = {
  id: string;
  employee_id: string;
  employee_name: string;
  entry_date: string;
  project_reference: string;
  task_description: string;
  hours_worked: string;
  status: string;
  can_decide: boolean;
  can_edit: boolean;
  can_submit: boolean;
};
type StatusFilter = "ALL" | "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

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
  const style =
    status === "APPROVED"
      ? "bg-emerald-50 text-emerald-800"
      : status === "SUBMITTED"
        ? "bg-sky-50 text-sky-800"
        : status === "REJECTED"
          ? "bg-rose-50 text-rose-800"
          : "bg-amber-50 text-amber-800";
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${style}`}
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

export default function HRTimesheetsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Timesheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/timesheets");
      let body;
      try {
        body = await response.json();
      } catch {
        throw new Error(
          "Could not load timesheets. The server returned an invalid response.",
        );
      }
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load timesheets.",
        );
      setRows(body);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load timesheets.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/timesheets", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Timesheet draft saved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save timesheet.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function act(row: Timesheet, action: "SUBMIT" | "APPROVE" | "REJECT") {
    setBusy(true);
    setMessage("");
    try {
      const path =
        action === "SUBMIT"
          ? `/hr/timesheets/${row.id}/submit`
          : `/hr/timesheets/${row.id}/decision`;
      const response = await apiFetch(path, {
        method: "POST",
        body: JSON.stringify(action === "SUBMIT" ? {} : { action }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(
        t(
          action === "SUBMIT"
            ? "Timesheet submitted for approval."
            : `Timesheet ${action.toLowerCase()}d.`,
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update timesheet.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateDraft(
    row: Timesheet,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/timesheets/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setEditingId(null);
      setMessage(t("Timesheet draft updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update timesheet.",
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
        { ALL: 0, DRAFT: 0, SUBMITTED: 0, APPROVED: 0, REJECTED: 0 },
      ),
    [rows],
  );
  const totalHours = useMemo(
    () =>
      rows.reduce((total, row) => total + (Number(row.hours_worked) || 0), 0),
    [rows],
  );
  const pendingReviews = rows.filter(
    (row) => row.can_decide && row.status === "SUBMITTED",
  ).length;
  const visibleRows = useMemo(
    () =>
      rows.filter((row) => {
        const matchesFilter = filter === "ALL" || row.status === filter;
        const query = search.trim().toLowerCase();
        const matchesSearch =
          !query ||
          [row.employee_name, row.project_reference, row.task_description].some(
            (value) => value.toLowerCase().includes(query),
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
  const statusFilters: StatusFilter[] = [
    "ALL",
    "DRAFT",
    "SUBMITTED",
    "APPROVED",
    "REJECTED",
  ];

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
              <Clock3 size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Timesheets")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/75">
              {t(
                "Capture completed work, send it for review, and keep approvals moving.",
              )}
            </p>
          </div>
          <a
            href="#new-entry"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#e7c687] px-4 text-sm font-semibold text-[#173a30] transition hover:bg-[#f0d9a9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus size={16} />
            {t("New time entry")}
          </a>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Entries", value: rows.length, icon: FileClock },
            {
              label: "Hours logged",
              value: totalHours.toFixed(2),
              icon: TimerReset,
            },
            {
              label: "Awaiting review",
              value: pendingReviews,
              icon: CheckCheck,
            },
            { label: "Approved", value: counts.APPROVED, icon: Check },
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
          <ContentSkeleton variant="table" label={t("Loading timesheets")} />
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <section className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
            <article
              id="new-entry"
              className="scroll-mt-24 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
            >
              <PanelHeading
                eyebrow="Log your work"
                title="New time entry"
                description="Save a draft now and submit it when the details are ready."
                icon={Plus}
              />
              <form
                onSubmit={(event) => void createDraft(event)}
                className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Work date")}
                  <input
                    name="entry_date"
                    type="date"
                    required
                    max={new Date().toISOString().slice(0, 10)}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Project reference (optional)")}
                  <input
                    name="project_reference"
                    maxLength={120}
                    placeholder={t("Project or client")}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Hours worked")}
                  <input
                    name="hours_worked"
                    type="number"
                    min="0.01"
                    max="24"
                    step="0.01"
                    required
                    placeholder="0.00"
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2 xl:col-span-1">
                  {t("Work description")}
                  <input
                    name="task_description"
                    required
                    maxLength={1000}
                    placeholder={t("What did you work on?")}
                    className={field}
                  />
                </label>
                <div className="sm:col-span-2 xl:col-span-4">
                  <button disabled={busy} className={primaryButton}>
                    <Plus size={16} />
                    {busy ? t("Saving…") : t("Save draft")}
                  </button>
                </div>
              </form>
            </article>
            <article className="rounded-2xl border border-[#e6dcc5] bg-[#faf7ef] p-5 sm:p-6">
              <PanelHeading
                eyebrow="Review overview"
                title="Time entry status"
                description="A quick view of submitted work in this workspace."
                icon={BriefcaseBusiness}
              />
              <div className="mt-5 space-y-3">
                {(["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"] as const).map(
                  (status, index) => {
                    const colors = [
                      "bg-amber-400",
                      "bg-sky-500",
                      "bg-emerald-600",
                      "bg-rose-400",
                    ];
                    const maxCount = Math.max(1, ...Object.values(counts));
                    return (
                      <div key={status} className="flex items-center gap-3">
                        <StatusBadge status={status} t={t} />
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                          <div
                            className={`h-full rounded-full ${colors[index]} transition-all`}
                            style={{
                              width: `${counts[status] ? Math.max(4, (counts[status] / maxCount) * 100) : 0}%`,
                            }}
                          />
                        </div>
                        <span className="w-7 text-right text-xs font-semibold text-slate-700">
                          {counts[status]}
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
              <p className="mt-5 border-t border-amber-900/10 pt-4 text-xs leading-5 text-slate-600">
                {t(
                  "Approved time is not connected to payroll in this workflow.",
                )}
              </p>
            </article>
          </section>

          <section
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]"
            aria-label={t("Timesheet entries")}
          >
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <PanelHeading
                  eyebrow="Work log"
                  title="Timesheet entries"
                  description="Review entries, update drafts, and take action on approvals."
                  icon={CalendarDays}
                  right={
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                      {visibleRows.length} {t("shown")}
                    </span>
                  }
                />
              </div>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t("Filter timesheets by status")}
                >
                  {statusFilters.map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFilter(status)}
                      aria-pressed={filter === status}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${filter === status ? "bg-[#155a45] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >
                      <span>
                        {t(status === "ALL" ? "All entries" : status)}
                      </span>
                      <span
                        className={`${filter === status ? "text-emerald-100" : "text-slate-400"}`}
                      >
                        {counts[status]}
                      </span>
                    </button>
                  ))}
                </div>
                <label className="relative block w-full lg:max-w-xs">
                  <span className="sr-only">{t("Search timesheets")}</span>
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("Search people, project, task")}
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
                    ? t("No entries match these filters")
                    : t("No timesheets found.")}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {rows.length
                    ? t("Try another status or search term.")
                    : t("Create a time entry to start your work log.")}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] text-left text-sm">
                  <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      {[
                        "Employee",
                        "Work date",
                        "Project reference",
                        "Work description",
                        "Hours",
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
                      <Fragment key={row.id}>
                        <tr
                          key={row.id}
                          className="border-t border-slate-100 align-top transition hover:bg-slate-50/60"
                        >
                          <td className="whitespace-nowrap px-4 py-4 pl-6 font-semibold text-slate-800">
                            {row.employee_name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                            {formatDate(row.entry_date)}
                          </td>
                          <td className="max-w-[180px] px-4 py-4 text-slate-600">
                            {row.project_reference || "—"}
                          </td>
                          <td className="max-w-sm px-4 py-4 text-slate-600">
                            <p className="line-clamp-2">
                              {row.task_description}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums text-slate-800">
                            {Number(row.hours_worked).toFixed(2)}{" "}
                            <span className="text-xs font-normal text-slate-400">
                              {t("hrs")}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <StatusBadge status={row.status} t={t} />
                          </td>
                          <td className="px-4 py-4 pr-6">
                            <div className="flex flex-wrap gap-1.5">
                              {row.can_edit && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setEditingId(
                                      editingId === row.id ? null : row.id,
                                    )
                                  }
                                  className="min-h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                                >
                                  {t(editingId === row.id ? "Close" : "Edit")}
                                </button>
                              )}
                              {row.can_submit && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void act(row, "SUBMIT")}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-sky-700 px-2.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
                                >
                                  <Send size={12} />
                                  {t("Submit")}
                                </button>
                              )}
                              {row.can_decide && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void act(row, "APPROVE")}
                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                  >
                                    <Check size={13} />
                                    {t("Approve")}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void act(row, "REJECT")}
                                    className="min-h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                                  >
                                    {t("Reject")}
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        {editingId === row.id && row.can_edit && (
                          <tr
                            key={`${row.id}-edit`}
                            className="border-t border-emerald-100 bg-emerald-50/40"
                          >
                            <td colSpan={7} className="px-6 py-4">
                              <form
                                onSubmit={(event) =>
                                  void updateDraft(row, event)
                                }
                                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
                              >
                                <label className="text-xs font-semibold text-slate-600">
                                  {t("Work date")}
                                  <input
                                    name="entry_date"
                                    type="date"
                                    defaultValue={row.entry_date}
                                    required
                                    className={field}
                                  />
                                </label>
                                <label className="text-xs font-semibold text-slate-600">
                                  {t("Project reference")}
                                  <input
                                    name="project_reference"
                                    defaultValue={row.project_reference}
                                    maxLength={120}
                                    className={field}
                                  />
                                </label>
                                <label className="text-xs font-semibold text-slate-600">
                                  {t("Hours worked")}
                                  <input
                                    name="hours_worked"
                                    type="number"
                                    min="0.01"
                                    max="24"
                                    step="0.01"
                                    defaultValue={row.hours_worked}
                                    required
                                    className={field}
                                  />
                                </label>
                                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                                  {t("Work description")}
                                  <input
                                    name="task_description"
                                    defaultValue={row.task_description}
                                    required
                                    maxLength={1000}
                                    className={field}
                                  />
                                </label>
                                <button
                                  disabled={busy}
                                  className={`${primaryButton} mt-auto`}
                                >
                                  <Check size={15} />
                                  {t("Save changes")}
                                </button>
                              </form>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs text-slate-500">
              <span>
                {t("Showing {value1} of {value2} entries", {
                  value1: visibleRows.length,
                  value2: rows.length,
                })}
              </span>
              <span>
                {t("{value1} hours in this view", {
                  value1: visibleRows
                    .reduce(
                      (sum, row) => sum + (Number(row.hours_worked) || 0),
                      0,
                    )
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
