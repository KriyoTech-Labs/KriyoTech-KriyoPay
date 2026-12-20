"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlarmClock,
  CalendarClock,
  CalendarCheck2,
  House,
  RefreshCw,
  ScanLine,
  UsersRound,
  CalendarDays,
  Check,
  CheckCheck,
  CircleAlert,
  Clock3,
  FileClock,
  Download,
  Search,
  LogIn,
  LogOut,
  Plus,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Attendance = {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  attendance_date: string;
  check_in_at: string;
  check_out_at: string | null;
  status: string;
  notes: string;
};
type AttendanceResponse = {
  employee_id: string | null;
  today: Attendance | null;
  summary?: { present: number; remote: number; in_progress: number };
  results: Attendance[];
};
type Correction = {
  id: string;
  employee_id: string;
  employee_name: string;
  attendance_date: string;
  requested_check_in: string | null;
  requested_check_out: string | null;
  reason: string;
  status: string;
  can_decide: boolean;
};
type Shift = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_period_minutes: number;
  is_active: boolean;
};
type Assignment = {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  shift_id: string;
  shift_name: string;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
};
type Employee = {
  id: string;
  full_name: string;
  employee_code: string;
  status: string;
};

const field =
  "min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white transition hover:bg-[#104a39] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function workedMinutes(row: Attendance): number | null {
  if (!row.check_in_at || !row.check_out_at) return null;
  const minutes = Math.floor((Date.parse(row.check_out_at) - Date.parse(row.check_in_at)) / 60000);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes : null;
}

function durationLabel(row: Attendance): string {
  const minutes = workedMinutes(row);
  return minutes === null ? "—" : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function exportAttendance(rows: Attendance[]) {
  // Escape spreadsheet formulas as well as CSV delimiters in employee-provided values.
  const cell = (value: string) => {
    const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [
    ["Employee", "Employee code", "Date", "Check in", "Check out", "Status", "Duration"],
    ...rows.map((row) => [row.employee_name, row.employee_code, row.attendance_date,
      row.check_in_at || "", row.check_out_at || "", row.status, durationLabel(row)]),
  ].map((row) => row.map((value) => cell(value || "")).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "attendance.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(
    undefined,
    { day: "numeric", month: "short", year: "numeric" },
  );
}

function SectionTitle({
  eyebrow,
  title,
  detail,
  icon: Icon,
  action,
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  icon: typeof Clock3;
  action?: ReactNode;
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
          {detail && <p className="mt-1 text-sm text-slate-500">{t(detail)}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export default function HRAttendancePage() {
  const { t } = useLanguage();
  const [data, setData] = useState<AttendanceResponse>({
    employee_id: null,
    today: null,
    results: [],
  });
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [workFromHome, setWorkFromHome] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [tab, setTab] = useState<"records" | "workday" | "corrections" | "shifts">("records");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const openCorrections = () => {
      if (window.location.hash === "#corrections") setTab("corrections");
    };
    openCorrections();
    window.addEventListener("hashchange", openCorrections);
    return () => window.removeEventListener("hashchange", openCorrections);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const read = async (path: string) => {
        try {
          const response = await apiFetch(path);
          const body = await response.json();
          return { ok: response.ok, body };
        } catch {
          return { ok: false, body: null };
        }
      };
      const [attendance, shifts, assignments, corrections, profile] = await Promise.all([
        read(`/hr/attendance${dateFilter ? `?date=${encodeURIComponent(dateFilter)}` : ""}`),
        read("/hr/shifts"), read("/hr/shift-assignments"),
        read("/hr/attendance/corrections"), read("/auth/me"),
      ]);
      if (!attendance.ok) throw new Error(attendance.body?.detail || attendance.body?.error || "Could not load attendance.");
      const attendanceBody = attendance.body;
      setData(attendanceBody);
      setShifts(shifts.ok ? shifts.body : []);
      setAssignments(assignments.ok ? assignments.body : []);
      setCorrections(corrections.ok ? corrections.body : []);
      if (!shifts.ok || !assignments.ok || !corrections.ok || !profile.ok) {
        setMessage("Some attendance tools could not be loaded. Refresh to retry.");
      }
      if (profile.ok) {
        const manager = ["OWNER", "HR"].includes(profile.body.role);
        setCanManage(manager);
        if (manager) {
          const employee = await read("/hr/employees?page_size=100");
          setEmployees(employee.ok ? employee.body.results : []);
          if (!employee.ok) setMessage("Could not load employees for shift assignments. Refresh to retry.");
        }
      } else setCanManage(false);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load attendance.",
      );
    } finally {
      setLoading(false);
    }
  }, [dateFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function record(action: "CHECK_IN" | "CHECK_OUT") {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/attendance", {
        method: "POST",
        body: JSON.stringify({
          action,
          work_from_home: action === "CHECK_IN" && workFromHome,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not record attendance.",
        );
      setMessage(
        t(action === "CHECK_IN" ? "Check-in recorded." : "Check-out recorded."),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not record attendance.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function requestCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const checkIn = String(values.get("requested_check_in") || "");
    const checkOut = String(values.get("requested_check_out") || "");
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/attendance/corrections", {
        method: "POST",
        body: JSON.stringify({
          attendance_date: values.get("attendance_date"),
          requested_check_in: checkIn ? new Date(checkIn).toISOString() : null,
          requested_check_out: checkOut
            ? new Date(checkOut).toISOString()
            : null,
          reason: values.get("reason"),
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Attendance correction submitted for review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit attendance correction.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decideCorrection(
    correction: Correction,
    action: "APPROVE" | "REJECT",
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/attendance/corrections/${correction.id}/decision`,
        { method: "POST", body: JSON.stringify({ action }) },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t(`Attendance correction ${action.toLowerCase()}d.`));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not decide the attendance correction.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/shifts", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Shift created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create shift.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function assignShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/shift-assignments", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Shift assigned."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not assign shift.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleShift(shift: Shift) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/shifts/${shift.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !shift.is_active }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update shift.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function endAssignment(assignment: Assignment) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/shift-assignments/${assignment.id}`,
        { method: "PATCH", body: JSON.stringify({ is_active: false }) },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t("Shift assignment ended."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not end shift assignment.",
      );
    } finally {
      setBusy(false);
    }
  }

  const checkedIn = Boolean(data.today && !data.today.check_out_at);
  const visibleRecords = data.results.filter((row) => {
    const query = search.trim().toLowerCase();
    return (!statusFilter || row.status === statusFilter) &&
      (!query || `${row.employee_name} ${row.employee_code}`.toLowerCase().includes(query));
  });
  const completedMinutes = visibleRecords.reduce((total, row) => total + (workedMinutes(row) ?? 0), 0);
  const pendingCorrections = corrections.filter(
    (item) => item.status === "PENDING",
  ).length;
  const pageSize = 15;
  const pageCount = Math.max(1, Math.ceil(visibleRecords.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRecords = visibleRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <main className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
              <CalendarClock size={15} /> {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{t("Attendance")}</h1>
            <p className="mt-1.5 text-sm text-slate-500">{t("Monitor attendance, review corrections and manage shifts.")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600">
              <CalendarDays size={16} className="text-emerald-700" /> {todayLabel}
            </span>
            <button type="button" onClick={() => void load()} disabled={loading} aria-label={t("Refresh attendance")}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <RefreshCw size={16} /> {t("Refresh")}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Present today", value: (data.summary?.present ?? 0) + (data.summary?.remote ?? 0), icon: UsersRound, tone: "bg-emerald-50 text-emerald-700", caption: "On-site and remote" },
            { label: "Currently checked in", value: data.summary?.in_progress ?? 0, icon: ScanLine, tone: "bg-sky-50 text-sky-700", caption: "Workday in progress" },
            { label: "Working remotely", value: data.summary?.remote ?? 0, icon: House, tone: "bg-violet-50 text-violet-700", caption: "Recorded today" },
            { label: "Pending corrections", value: pendingCorrections, icon: CircleAlert, tone: "bg-amber-50 text-amber-700", caption: "Awaiting review" },
          ].map(({ label, value, icon: Icon, tone, caption }) => (
            <div key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={19} /></span>
                <span className="text-2xl font-semibold tabular-nums tracking-tight text-slate-950">{loading ? "-" : value}</span>
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">{t(label)}</p>
              <p className="mt-0.5 text-xs text-slate-500">{t(caption)}</p>
            </div>
          ))}
        </div>
      </header>

      <nav aria-label={t("Attendance sections")} className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {([
          ["records", "Attendance records", FileClock],
          ["workday", "My workday", Clock3],
          ["corrections", "Corrections", CheckCheck],
          ...(canManage ? [["shifts", "Shifts & assignments", AlarmClock] as const] : []),
        ] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} aria-current={tab === key ? "page" : undefined}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition sm:px-4 ${tab === key ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <Icon size={16} /> {t(label)}
            {key === "corrections" && pendingCorrections > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{pendingCorrections}</span>}
          </button>
        ))}
      </nav>

      {message && (
        <div className="mt-5">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      {loading ? (
        <div className="mt-6">
          <ContentSkeleton variant="table" label={t("Loading attendance")} />
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {tab === "workday" && (
            <section className="max-w-2xl">
            <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
              <SectionTitle
                eyebrow="Your workday"
                title="Today's check-in"
                detail={
                  data.today
                    ? checkedIn
                      ? "You are currently checked in."
                      : "Your workday is complete."
                    : "Record your start time when you are ready."
                }
                icon={Clock3}
              />
              <div className="mt-5 rounded-2xl bg-[#f5f8f6] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {t("Check-in")}
                    </p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                      {data.today ? formatTime(data.today.check_in_at) : "—:—"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${checkedIn ? "bg-emerald-100 text-emerald-800" : data.today ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-800"}`}
                  >
                    {t(
                      checkedIn
                        ? "In progress"
                        : data.today
                          ? "Completed"
                          : "Not checked in",
                    )}
                  </span>
                </div>
                {data.today?.check_out_at && (
                  <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
                    <span className="text-xs font-medium text-slate-500">
                      {t("Check-out")}
                    </span>
                    <span className="text-sm font-semibold text-slate-800">
                      {formatTime(data.today.check_out_at)}
                    </span>
                  </div>
                )}
              </div>
              {!data.employee_id && (
                <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
                  <CircleAlert size={16} className="mt-0.5 shrink-0" />
                  {t(
                    "Link your account to an active employee profile to record attendance.",
                  )}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {!data.today && (
                  <label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={workFromHome}
                      onChange={(event) =>
                        setWorkFromHome(event.target.checked)
                      }
                      className="size-4 accent-emerald-700"
                    />
                    {t("Work from home")}
                  </label>
                )}
                <button
                  type="button"
                  disabled={
                    busy ||
                    !data.employee_id ||
                    Boolean(data.today && !checkedIn)
                  }
                  onClick={() =>
                    void record(checkedIn ? "CHECK_OUT" : "CHECK_IN")
                  }
                  className={button}
                >
                  {checkedIn ? <LogOut size={16} /> : <LogIn size={16} />}{" "}
                  {busy
                    ? t("Saving…")
                    : t(
                        checkedIn
                          ? "Check out"
                          : data.today
                            ? "Day complete"
                            : "Check in",
                      )}
                </button>
              </div>
            </article>

            </section>
          )}
          {tab === "records" && (
            <section>
            <article
              className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
              aria-label={t("Recent attendance")}
            >
              <SectionTitle
                eyebrow="Attendance log"
                title="Attendance records"
                detail="Search and review employee time records."
                icon={FileClock}
                action={
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                    {visibleRecords.length} {t("records")}
                  </span>
                }
              />
              <div className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(160px,1fr)_minmax(130px,0.6fr)_minmax(180px,0.8fr)_auto]">
                <label className="relative">
                  <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
                  <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                    aria-label={t("Search employees")} placeholder={t("Search name or employee code")}
                    className={`${field} pl-9`} />
                </label>
                <label>
                  <span className="sr-only">{t("Attendance status")}</span>
                  <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} className={field}>
                    <option value="">{t("All statuses")}</option>
                    <option value="PRESENT">{t("Present")}</option>
                    <option value="WORK_FROM_HOME">{t("Work from home")}</option>
                  </select>
                </label>
                <div className="flex gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">{t("Attendance date")}</span>
                    <input type="date" value={draftDate} onChange={(event) => setDraftDate(event.target.value)} className={field} />
                  </label>
                  <button type="button" onClick={() => { setDateFilter(draftDate); setPage(1); }} className="rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-emerald-800">{t("Apply")}</button>
                </div>
                <button type="button" disabled={!visibleRecords.length} onClick={() => exportAttendance(visibleRecords)}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                  <Download size={16} /> {t("Export CSV")}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{t("Completed hours in shown records")} · {Math.floor(completedMinutes / 60)}h {completedMinutes % 60}m</span>
                <div className="flex items-center gap-3">
                  <button type="button" className="font-semibold text-emerald-800 hover:underline" onClick={() => {
                    const now = new Date();
                    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                    setDraftDate(day); setDateFilter(day); setPage(1);
                  }}>{t("Today")}</button>
                  {(search || statusFilter || dateFilter || draftDate) && <button type="button" className="font-semibold text-emerald-800 underline" onClick={() => { setSearch(""); setStatusFilter(""); setDateFilter(""); setDraftDate(""); setPage(1); }}>{t("Clear filters")}</button>}
                </div>
              </div>
              {visibleRecords.length === 0 ? (
                <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    {t(search || statusFilter || dateFilter ? "No records match these filters." : "No attendance records found.")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t("Your attendance history will appear here.")}
                  </p>
                </div>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-400">
                        {[
                          "Employee",
                          "Date",
                          "Check in",
                          "Check out",
                          "Duration",
                          "Status",
                        ].map((item) => (
                          <th
                            key={item}
                            className="px-3 py-2.5 font-semibold first:pl-0"
                          >
                            {t(item)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRecords.map((row) => (
                        <tr
                          key={row.id}
                          className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                        >
                          <td className="px-3 py-3 first:pl-0">
                            <span className="flex items-center gap-3">
                              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                                {row.employee_name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                              </span>
                              <span className="font-semibold text-slate-800">{row.employee_name}</span>
                            </span>
                            {row.employee_code && (
                              <span className="mt-0.5 block pl-12 text-xs text-slate-500">
                                {row.employee_code}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                            {formatDate(row.attendance_date)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-700">
                            {formatTime(row.check_in_at)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                            {formatTime(row.check_out_at)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600">{durationLabel(row)}</td>
                          <td className="px-3 py-3">
                            <span
                              className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${row.status === "WORK_FROM_HOME" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-800"}`}
                            >
                              {t(
                                row.status === "WORK_FROM_HOME"
                                  ? "Work from home"
                                  : "Present",
                              )}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {visibleRecords.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <span>{(currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, visibleRecords.length)} {t("of")} {visibleRecords.length} {t("records")}</span>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}
                      className="rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("Previous")}</button>
                    <span className="tabular-nums">{currentPage} / {pageCount}</span>
                    <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}
                      className="rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("Next")}</button>
                  </div>
                </div>
              )}
            </article>
            </section>
          )}

          {tab === "corrections" && <section className="grid gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            {data.employee_id && (
              <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
                <SectionTitle
                  eyebrow="Need a change?"
                  title="Request an attendance correction"
                  detail="Corrections require manager or HR approval."
                  icon={FileClock}
                />
                <form
                  onSubmit={(event) => void requestCorrection(event)}
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Attendance date")}
                    <input
                      name="attendance_date"
                      type="date"
                      required
                      max={new Date().toISOString().slice(0, 10)}
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Reason")}
                    <input
                      name="reason"
                      required
                      maxLength={1000}
                      placeholder={t("What needs to be corrected?")}
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Corrected check-in")}
                    <input
                      name="requested_check_in"
                      type="datetime-local"
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Corrected check-out")}
                    <input
                      name="requested_check_out"
                      type="datetime-local"
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <button disabled={busy} className={`${button} sm:col-span-2`}>
                    <Plus size={16} />
                    {t("Submit correction")}
                  </button>
                </form>
              </article>
            )}

            <article
              className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
              aria-label={t("Attendance correction requests")}
            >
              <SectionTitle
                eyebrow="Review queue"
                title="Attendance correction requests"
                detail="Submitted changes and their approval status."
                icon={CheckCheck}
                action={
                  pendingCorrections > 0 ? (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                      {pendingCorrections} {t("pending")}
                    </span>
                  ) : undefined
                }
              />
              {corrections.length === 0 ? (
                <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    {t("No correction requests found.")}
                  </p>
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {corrections.map((correction) => (
                    <article
                      key={correction.id}
                      className="flex flex-col gap-3 py-4 first:pt-2 last:pb-0 md:flex-row md:items-center md:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-800">
                            {correction.employee_name}
                          </p>
                          <span className="text-xs text-slate-400">
                            {formatDate(correction.attendance_date)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${correction.status === "PENDING" ? "bg-amber-50 text-amber-800" : correction.status === "APPROVED" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
                          >
                            {t(correction.status)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {t("Check-in")}:{" "}
                          {correction.requested_check_in
                            ? formatTime(correction.requested_check_in)
                            : t("Unchanged")}{" "}
                          <span className="mx-1 text-slate-300">·</span>{" "}
                          {t("Check-out")}:{" "}
                          {correction.requested_check_out
                            ? formatTime(correction.requested_check_out)
                            : t("Unchanged")}
                        </p>
                        <p className="mt-1 break-words text-xs text-slate-600">
                          {correction.reason}
                        </p>
                      </div>
                      {correction.can_decide &&
                        correction.status === "PENDING" && (
                          <div className="flex shrink-0 gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void decideCorrection(correction, "APPROVE")
                              }
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <Check size={14} />
                              {t("Approve")}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void decideCorrection(correction, "REJECT")
                              }
                              className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {t("Reject")}
                            </button>
                          </div>
                        )}
                    </article>
                  ))}
                </div>
              )}
            </article>
          </section>}

          {tab === "shifts" && canManage && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
              <SectionTitle
                eyebrow="Schedule administration"
                title="Shifts & assignments"
                detail="Set up working hours and assign them to active employees."
                icon={AlarmClock}
              />
              <div className="mt-5 grid gap-5 xl:grid-cols-2">
                <article className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:p-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t("Shift setup")}
                  </h3>
                  <form
                    onSubmit={(event) => void createShift(event)}
                    className="mt-3 grid gap-3 sm:grid-cols-2"
                  >
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Shift name")}
                      <input
                        name="name"
                        required
                        maxLength={120}
                        placeholder={t("e.g. Morning shift")}
                        className={`${field} mt-1.5`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Start time")}
                      <input
                        name="start_time"
                        type="time"
                        required
                        className={`${field} mt-1.5`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("End time")}
                      <input
                        name="end_time"
                        type="time"
                        required
                        className={`${field} mt-1.5`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Grace period (minutes)")}
                      <input
                        name="grace_period_minutes"
                        type="number"
                        min="0"
                        max="1440"
                        defaultValue="0"
                        className={`${field} mt-1.5`}
                      />
                    </label>
                    <button disabled={busy} className={`${button} mt-auto`}>
                      <Plus size={15} />
                      {t("Create shift")}
                    </button>
                  </form>
                  <ul className="mt-4 divide-y divide-slate-200">
                    {shifts.length ? (
                      shifts.map((shift) => (
                        <li
                          key={shift.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                        >
                          <span className="min-w-0">
                            <strong className="text-slate-800">
                              {shift.name}
                            </strong>
                            <span className="ml-2 text-xs text-slate-500">
                              {shift.start_time.slice(0, 5)}–
                              {shift.end_time.slice(0, 5)} ·{" "}
                              {shift.grace_period_minutes}m
                            </span>
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleShift(shift)}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            {t(shift.is_active ? "Deactivate" : "Activate")}
                          </button>
                        </li>
                      ))
                    ) : (
                      <li className="py-4 text-xs text-slate-500">
                        {t("No shifts configured yet.")}
                      </li>
                    )}
                  </ul>
                </article>
                <article className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:p-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t("Assign a shift")}
                  </h3>
                  <form
                    onSubmit={(event) => void assignShift(event)}
                    className="mt-3 grid gap-3 sm:grid-cols-2"
                  >
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Employee")}
                      <select
                        name="employee_id"
                        required
                        className={`${field} mt-1.5`}
                      >
                        <option value="">{t("Select employee")}</option>
                        {employees
                          .filter((employee) => employee.status === "ACTIVE")
                          .map((employee) => (
                            <option key={employee.id} value={employee.id}>
                              {employee.full_name}
                              {employee.employee_code
                                ? ` · ${employee.employee_code}`
                                : ""}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Shift")}
                      <select
                        name="shift_id"
                        required
                        className={`${field} mt-1.5`}
                      >
                        <option value="">{t("Select shift")}</option>
                        {shifts
                          .filter((shift) => shift.is_active)
                          .map((shift) => (
                            <option key={shift.id} value={shift.id}>
                              {shift.name} · {shift.start_time.slice(0, 5)}–
                              {shift.end_time.slice(0, 5)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Effective from")}
                      <input
                        name="start_date"
                        type="date"
                        required
                        className={`${field} mt-1.5`}
                      />
                    </label>
                    <button
                      disabled={
                        busy ||
                        !employees.length ||
                        !shifts.some((shift) => shift.is_active)
                      }
                      className={`${button} mt-auto`}
                    >
                      <Plus size={15} />
                      {t("Assign shift")}
                    </button>
                  </form>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[470px] text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="py-2 font-semibold">
                            {t("Employee")}
                          </th>
                          <th className="font-semibold">{t("Shift")}</th>
                          <th className="font-semibold">
                            {t("Effective from")}
                          </th>
                          <th className="font-semibold">{t("Status")}</th>
                          <th className="font-semibold">{t("Action")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignments.length ? (
                          assignments.map((assignment) => (
                            <tr
                              key={assignment.id}
                              className="border-t border-slate-200"
                            >
                              <td className="py-2.5 pr-2 font-medium text-slate-700">
                                {assignment.employee_name}
                              </td>
                              <td className="py-2.5 pr-2 text-slate-600">
                                {assignment.shift_name}
                              </td>
                              <td className="py-2.5 pr-2 text-slate-600">
                                {formatDate(assignment.start_date)}
                              </td>
                              <td className="py-2.5 pr-2">
                                {t(
                                  assignment.is_active ? "Active" : "Inactive",
                                )}
                              </td>
                              <td className="py-2.5">
                                {assignment.is_active && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void endAssignment(assignment)
                                    }
                                    className="font-semibold text-rose-700 hover:underline disabled:opacity-50"
                                  >
                                    {t("End")}
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-4 text-slate-500">
                              {t("No shift assignments yet.")}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </article>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
