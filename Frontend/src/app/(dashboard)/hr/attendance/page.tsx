"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Clock3, LogIn, LogOut } from "lucide-react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Attendance = { id: string; employee_id: string; employee_name: string; employee_code: string; attendance_date: string; check_in_at: string; check_out_at: string | null; status: string; notes: string };
type AttendanceResponse = { employee_id: string | null; today: Attendance | null; results: Attendance[] };
type Correction = { id: string; employee_id: string; employee_name: string; attendance_date: string; requested_check_in: string | null; requested_check_out: string | null; reason: string; status: string; can_decide: boolean };
type Shift = { id: string; name: string; start_time: string; end_time: string; grace_period_minutes: number; is_active: boolean };
type Assignment = { id: string; employee_id: string; employee_name: string; employee_code: string; shift_id: string; shift_name: string; start_date: string; end_date: string | null; is_active: boolean };
type Employee = { id: string; full_name: string; employee_code: string; status: string };

function formatTime(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export default function HRAttendancePage() {
  const { t } = useLanguage();
  const [data, setData] = useState<AttendanceResponse>({ employee_id: null, today: null, results: [] });
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [workFromHome, setWorkFromHome] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [attendanceResponse, shiftResponse, assignmentResponse, correctionsResponse, profileResponse] = await Promise.all([
        apiFetch("/hr/attendance"), apiFetch("/hr/shifts"), apiFetch("/hr/shift-assignments"), apiFetch("/hr/attendance/corrections"), apiFetch("/auth/me"),
      ]);
      const [attendanceBody, shiftBody, assignmentBody, correctionsBody] = await Promise.all([attendanceResponse.json(), shiftResponse.json(), assignmentResponse.json(), correctionsResponse.json()]);
      if (!attendanceResponse.ok || !shiftResponse.ok || !assignmentResponse.ok || !correctionsResponse.ok) throw new Error("Could not load attendance, corrections, and shift schedules.");
      setData(attendanceBody); setShifts(shiftBody); setAssignments(assignmentBody); setCorrections(correctionsBody);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        const manager = ["OWNER", "HR"].includes(profile.role);
        setCanManage(manager);
        if (manager) {
          const employeeResponse = await apiFetch("/hr/employees?page_size=100");
          if (employeeResponse.ok) { const employeeBody = await employeeResponse.json(); setEmployees(employeeBody.results); }
        }
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load attendance."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function record(action: "CHECK_IN" | "CHECK_OUT") {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/attendance", { method: "POST", body: JSON.stringify({ action, work_from_home: action === "CHECK_IN" && workFromHome }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not record attendance.");
      setMessage(t(action === "CHECK_IN" ? "Check-in recorded." : "Check-out recorded."));
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not record attendance."); }
    finally { setBusy(false); }
  }

  async function requestCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    const checkIn = String(values.get("requested_check_in") || "");
    const checkOut = String(values.get("requested_check_out") || "");
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/attendance/corrections", { method: "POST", body: JSON.stringify({
        attendance_date: values.get("attendance_date"),
        requested_check_in: checkIn ? new Date(checkIn).toISOString() : null,
        requested_check_out: checkOut ? new Date(checkOut).toISOString() : null,
        reason: values.get("reason"),
      }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset(); setMessage(t("Attendance correction submitted for review.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not submit attendance correction."); }
    finally { setBusy(false); }
  }

  async function decideCorrection(correction: Correction, action: "APPROVE" | "REJECT") {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/attendance/corrections/${correction.id}/decision`, { method: "POST", body: JSON.stringify({ action }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t(`Attendance correction ${action.toLowerCase()}d.`)); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not decide the attendance correction."); }
    finally { setBusy(false); }
  }

  async function createShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/shifts", { method: "POST", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset(); setMessage(t("Shift created.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create shift."); }
    finally { setBusy(false); }
  }

  async function assignShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/shift-assignments", { method: "POST", body: JSON.stringify(Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset(); setMessage(t("Shift assigned.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not assign shift."); }
    finally { setBusy(false); }
  }

  async function toggleShift(shift: Shift) {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/shifts/${shift.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !shift.is_active }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update shift."); }
    finally { setBusy(false); }
  }

  async function endAssignment(assignment: Assignment) {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/shift-assignments/${assignment.id}`, { method: "PATCH", body: JSON.stringify({ is_active: false }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t("Shift assignment ended.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not end shift assignment."); }
    finally { setBusy(false); }
  }

  const checkedIn = Boolean(data.today && !data.today.check_out_at);
  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Attendance")} description={t("Record your workday using your KriyoConnect employee identity. HR and managers can review authorized workspace records.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading attendance")}/></div> : <>
      <section className="mt-5 flex flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="flex items-center gap-2 text-base font-bold"><Clock3 size={18}/>{t("Today")}</h2>
          {data.today ? <p className="mt-2 text-sm text-slate-600">{t("Checked in at")} {formatTime(data.today.check_in_at)} · {data.today.check_out_at ? `${t("Checked out at")} ${formatTime(data.today.check_out_at)}` : t("Currently checked in")}</p> : <p className="mt-2 text-sm text-slate-600">{t("No attendance recorded yet today.")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!data.today && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={workFromHome} onChange={event => setWorkFromHome(event.target.checked)} />{t("Work from home")}</label>}
          <button type="button" disabled={busy || Boolean(data.today && !checkedIn)} onClick={() => void record(checkedIn ? "CHECK_OUT" : "CHECK_IN")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">
            {checkedIn ? <LogOut size={16}/> : <LogIn size={16}/>} {busy ? t("Saving…") : t(checkedIn ? "Check out" : data.today ? "Day complete" : "Check in")}
          </button>
        </div>
      </section>
      <section className="mt-5 overflow-hidden rounded-xl border border-line bg-white shadow-card">
        <h2 className="border-b border-line px-5 py-4 text-sm font-bold">{t("Recent attendance")}</h2>
        {data.results.length === 0 ? <p className="px-5 py-8 text-sm text-slate-500">{t("No attendance records found.")}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Employee", "Date", "Check in", "Check out", "Status"].map(item => <th key={item} className="px-5 py-3">{t(item)}</th>)}</tr></thead><tbody>{data.results.map(row => <tr key={row.id} className="border-t border-line"><td className="px-5 py-3"><span className="font-semibold">{row.employee_name}</span>{row.employee_code && <span className="ml-2 text-xs text-slate-500">{row.employee_code}</span>}</td><td className="px-5 py-3">{row.attendance_date}</td><td className="px-5 py-3">{formatTime(row.check_in_at)}</td><td className="px-5 py-3">{formatTime(row.check_out_at)}</td><td className="px-5 py-3">{t(row.status === "WORK_FROM_HOME" ? "Work from home" : "Present")}</td></tr>)}</tbody></table></div>}
      </section>
      {data.employee_id && <section className="mt-5 rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Request an attendance correction")}</h2>
        <p className="mt-1 text-xs text-slate-500">{t("Corrections require manager or HR approval. The reason is visible to authorized reviewers.")}</p>
        <form onSubmit={event => void requestCorrection(event)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">{t("Attendance date")}<input name="attendance_date" type="date" required max={new Date().toISOString().slice(0, 10)} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">{t("Corrected check-in")}<input name="requested_check_in" type="datetime-local" className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">{t("Corrected check-out")}<input name="requested_check_out" type="datetime-local" className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">{t("Reason")}<input name="reason" required maxLength={1000} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4">{t("Submit correction")}</button>
        </form>
      </section>}
      <section className="mt-5 overflow-hidden rounded-xl border border-line bg-white shadow-card">
        <h2 className="border-b border-line px-5 py-4 text-sm font-bold">{t("Attendance correction requests")}</h2>
        {corrections.length === 0 ? <p className="px-5 py-8 text-sm text-slate-500">{t("No correction requests found.")}</p> : <div className="divide-y divide-line">{corrections.map(correction => <article key={correction.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between"><div><p className="text-sm font-semibold">{correction.employee_name} · {correction.attendance_date} · {t(correction.status)}</p><p className="mt-1 text-xs text-slate-600">{t("Check-in")}: {correction.requested_check_in ? formatTime(correction.requested_check_in) : t("Unchanged")} · {t("Check-out")}: {correction.requested_check_out ? formatTime(correction.requested_check_out) : t("Unchanged")}</p><p className="mt-1 text-xs text-slate-500">{correction.reason}</p></div>{correction.can_decide && correction.status === "PENDING" && <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void decideCorrection(correction, "APPROVE")} className="rounded-md bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Approve")}</button><button type="button" disabled={busy} onClick={() => void decideCorrection(correction, "REJECT")} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Reject")}</button></div>}</article>)}</div>}
      </section>
      {canManage && <section className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Shift setup")}</h2>
          <form onSubmit={event => void createShift(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Shift name")}<input name="name" required maxLength={120} className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
            <label className="text-xs font-semibold text-slate-600">{t("Start time")}<input name="start_time" type="time" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
            <label className="text-xs font-semibold text-slate-600">{t("End time")}<input name="end_time" type="time" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
            <label className="text-xs font-semibold text-slate-600">{t("Grace period (minutes)")}<input name="grace_period_minutes" type="number" min="0" max="1440" defaultValue="0" className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
            <button disabled={busy} className="mt-auto min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Create shift")}</button>
          </form>
          <ul className="mt-4 divide-y divide-line">{shifts.map(shift => <li key={shift.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><strong>{shift.name}</strong><span className="ml-2 text-slate-500">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)} · {shift.grace_period_minutes}m</span></span><button type="button" disabled={busy} onClick={() => void toggleShift(shift)} className="text-xs font-semibold text-forest disabled:opacity-50">{t(shift.is_active ? "Deactivate" : "Activate")}</button></li>)}</ul>
        </div>
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Assign a shift")}</h2>
          <form onSubmit={event => void assignShift(event)} className="mt-4 grid gap-3">
            <label className="text-xs font-semibold text-slate-600">{t("Employee")}<select name="employee_id" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"><option value="">{t("Select employee")}</option>{employees.filter(employee => employee.status === "ACTIVE").map(employee => <option key={employee.id} value={employee.id}>{employee.full_name}{employee.employee_code ? ` · ${employee.employee_code}` : ""}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">{t("Shift")}<select name="shift_id" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm"><option value="">{t("Select shift")}</option>{shifts.filter(shift => shift.is_active).map(shift => <option key={shift.id} value={shift.id}>{shift.name} · {shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">{t("Effective from")}<input name="start_date" type="date" required className="mt-1.5 min-h-10 w-full rounded-lg border border-line px-3 text-sm" /></label>
            <button disabled={busy || !employees.length || !shifts.some(shift => shift.is_active)} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Assign shift")}</button>
          </form>
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[500px] text-left text-xs"><thead className="text-slate-500"><tr><th className="py-2">{t("Employee")}</th><th>{t("Shift")}</th><th>{t("Effective from")}</th><th>{t("Status")}</th><th>{t("Action")}</th></tr></thead><tbody>{assignments.map(assignment => <tr key={assignment.id} className="border-t border-line"><td className="py-2">{assignment.employee_name}</td><td>{assignment.shift_name}</td><td>{assignment.start_date}</td><td>{t(assignment.is_active ? "Active" : "Inactive")}</td><td>{canManage && assignment.is_active && <button type="button" disabled={busy} onClick={() => void endAssignment(assignment)} className="font-semibold text-rose-700 disabled:opacity-50">{t("End")}</button>}</td></tr>)}</tbody></table></div>
        </div>
      </section>}
    </>}
  </main>;
}
