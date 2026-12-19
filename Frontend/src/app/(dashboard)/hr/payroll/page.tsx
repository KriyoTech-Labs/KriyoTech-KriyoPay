"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CircleDollarSign,
  Clock3,
  FileClock,
  Layers3,
  Plus,
  ShieldAlert,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Employee = { id: string; full_name: string; status: string };
type Directory = { results: Employee[] };
type SalaryRevision = {
  id: string;
  employee_id: string;
  employee_name: string;
  base_salary: string;
  currency: string;
  grade: string;
  effective_from: string;
  effective_to: string | null;
  created_at: string;
};
type Component = {
  id: string;
  name: string;
  component_type: "EARNING" | "DEDUCTION" | "TAX";
  description: string;
  is_active: boolean;
};
type Assignment = {
  id: string;
  employee_id: string;
  employee_name: string;
  component_id: string;
  component_name: string;
  component_type: string;
  amount: string;
  is_fixed: boolean;
  is_active: boolean;
};
type PayrollRun = {
  id: string;
  period_month: number;
  period_year: number;
  currency: string;
  status: string;
  employee_count: number;
  total_base_salary: string;
  total_earnings: string;
  total_deductions: string;
  total_tax: string;
  total_net_pay: string;
  calculation_basis: string;
  created_at: string;
  statements?: PayrollStatement[];
};
type PayrollStatement = {
  id: string;
  employee_id: string;
  employee_name_snapshot: string;
  employee_code_snapshot: string;
  period_month: number;
  period_year: number;
  currency: string;
  base_salary: string;
  gross_earnings: string;
  total_deductions: string;
  total_tax: string;
  net_pay: string;
  workdays_in_period: number;
  eligible_workdays: number;
  attendance_days: string;
  paid_leave_days: string;
  credited_days: string;
  component_snapshot: { name: string; type: string; amount: string }[];
};
const field =
  "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";
const localToday = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};

export default function HRPayrollPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<SalaryRevision[]>([]);
  const [components, setComponents] = useState<Component[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [statements, setStatements] = useState<PayrollStatement[]>([]);
  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const [workingDays, setWorkingDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [period, setPeriod] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return { month: String(d.getMonth() + 1), year: String(d.getFullYear()) };
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [salaries, componentResponse, assignmentResponse, profile] =
        await Promise.all([
          apiFetch(`/hr/payroll/salaries${showHistory ? "?history=true" : ""}`),
          apiFetch("/hr/payroll/components"),
          apiFetch("/hr/payroll/employee-components?include_inactive=true"),
          apiFetch("/auth/me"),
        ]);
      const data = await salaries.json();
      if (!salaries.ok)
        throw new Error(
          data.detail || data.error || "Could not load HR compensation.",
        );
      setRows(data);
      const [componentData, assignmentData] = await Promise.all([
        componentResponse.json(),
        assignmentResponse.json(),
      ]);
      if (!componentResponse.ok || !assignmentResponse.ok)
        throw new Error("Could not load salary components and assignments.");
      setComponents(componentData);
      setAssignments(assignmentData);
      if (profile.ok) {
        const user = await profile.json();
        const manager = ["OWNER", "HR"].includes(user.role);
        setCanManage(manager);
        const payroll = await apiFetch(
          manager ? "/hr/payroll/runs" : "/hr/payroll/statements",
        );
        if (payroll.ok) {
          const payrollData = await payroll.json();
          manager ? setPayrollRuns(payrollData) : setStatements(payrollData);
        }
        if (manager) {
          const [response, workweek] = await Promise.all([
            apiFetch("/hr/employees?page_size=100"),
            apiFetch("/hr/payroll/workweek"),
          ]);
          if (response.ok) {
            const directory: Directory = await response.json();
            setEmployees(
              directory.results.filter((row) => row.status === "ACTIVE"),
            );
          }
          if (workweek.ok) {
            const data = await workweek.json();
            setWorkingDays(data.working_days);
          }
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load HR compensation.",
      );
    } finally {
      setLoading(false);
    }
  }, [showHistory]);
  useEffect(() => {
    void load();
  }, [load]);

  async function addRevision(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/payroll/salaries", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not save salary revision.",
        );
      form.reset();
      setMessage(t("Salary revision saved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save salary revision.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function addComponent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/payroll/components", {
        method: "POST",
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not create salary component.",
        );
      form.reset();
      setMessage(t("Salary component created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not create salary component.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function assignComponent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = {
      employee_id: values.get("employee_id"),
      component_id: values.get("component_id"),
      amount: values.get("amount"),
      is_fixed: values.get("is_fixed") === "on",
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/payroll/employee-components", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not assign salary component.",
        );
      form.reset();
      setMessage(t("Salary component assigned."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not assign salary component.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleAssignment(row: Assignment) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/hr/payroll/employee-components/${row.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_active: !row.is_active }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not update assignment.",
        );
      setMessage(t("Salary assignment updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update assignment.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleComponent(row: Component) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/payroll/components/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !row.is_active }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not update salary component.",
        );
      setMessage(t("Salary component updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update salary component.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createPayrollRun(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/payroll/runs", {
        method: "POST",
        body: JSON.stringify({
          period_month: Number(period.month),
          period_year: Number(period.year),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not create payroll draft.",
        );
      setMessage(t("Payroll draft created. No payment was made."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not create payroll draft.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function viewPayrollRun(runId: string) {
    try {
      const response = await apiFetch(`/hr/payroll/runs/${runId}`);
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not load payroll draft.",
        );
      setSelectedRun(data);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load payroll draft.",
      );
    }
  }

  async function saveWorkingDays() {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/payroll/workweek", {
        method: "PATCH",
        body: JSON.stringify({ working_days: workingDays }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.detail || data.error || "Could not save the workweek.",
        );
      setMessage(
        t("Payroll workweek saved. New drafts will use this calendar."),
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save the workweek.",
      );
    } finally {
      setBusy(false);
    }
  }

  const activeComponents = components.filter((row) => row.is_active).length;
  const activeAssignments = assignments.filter((row) => row.is_active).length;
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const card =
    "rounded-2xl border border-slate-200/80 bg-white shadow-[0_3px_16px_rgba(15,23,42,0.035)]";
  const headingIcon =
    "grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800";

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
              <Wallet size={14} />
              {t("People & HR")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Employee compensation")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
              {t(
                "Manage salary records, compensation components, and monthly payroll drafts in one place.",
              )}
            </p>
          </div>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
            <CalendarDays size={16} />
            {todayLabel}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Salary records", value: rows.length, icon: UserRound },
            {
              label: "Active components",
              value: activeComponents,
              icon: Layers3,
            },
            {
              label: "Active assignments",
              value: activeAssignments,
              icon: Users,
            },
            {
              label: canManage ? "Payroll drafts" : "My statements",
              value: canManage ? payrollRuns.length : statements.length,
              icon: FileClock,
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
      <WorkflowFeedback message={message} onRefresh={() => void load()} />
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading HR compensation")} />
      ) : (
        <div className="space-y-5">
          {canManage && (
            <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(350px,0.8fr)]">
              <article className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start gap-3">
                  <span className={headingIcon}>
                    <CircleDollarSign size={19} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      {t("Payroll workspace")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                      {t("Draft monthly payroll")}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {t(
                        "Build a reviewable draft from attendance, paid leave, and effective-dated compensation.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50/70 p-3.5">
                  <p className="flex items-start gap-2 text-xs leading-5 text-amber-950">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                    {t(
                      "Drafts do not apply statutory rules, approvals, payslips, or payments. Unrecorded scheduled workdays are treated as unpaid; holidays are excluded. Half-day attendance and partial-day leave are not available in the current HR records.",
                    )}
                  </p>
                </div>
                <form
                  onSubmit={createPayrollRun}
                  className="mt-5 flex flex-wrap items-end gap-3"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Month")}
                    <select
                      className={`${field} min-w-44`}
                      value={period.month}
                      onChange={(event) =>
                        setPeriod((value) => ({
                          ...value,
                          month: event.target.value,
                        }))
                      }
                    >
                      {Array.from({ length: 12 }, (_, index) => (
                        <option key={index + 1} value={index + 1}>
                          {new Date(2000, index).toLocaleString(undefined, {
                            month: "long",
                          })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Year")}
                    <input
                      className={`${field} w-32`}
                      type="number"
                      min="2000"
                      max="2200"
                      value={period.year}
                      onChange={(event) =>
                        setPeriod((value) => ({
                          ...value,
                          year: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <button
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                    disabled={busy}
                  >
                    <Plus size={15} />
                    {t("Create draft")}
                  </button>
                </form>
                <div className="mt-6 border-t border-slate-100 pt-5">
                  <div className="mb-3 flex items-center gap-2">
                    <FileClock size={17} className="text-emerald-800" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t("Recent payroll drafts")}
                    </h3>
                  </div>
                  {payrollRuns.length ? (
                    <div className="space-y-2">
                      {payrollRuns.map((run) => (
                        <article
                          key={run.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-slate-800">
                                {new Date(
                                  run.period_year,
                                  run.period_month - 1,
                                ).toLocaleString(undefined, {
                                  month: "long",
                                  year: "numeric",
                                })}
                              </p>
                              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                                {t(run.status)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {run.employee_count} {t("employees")} ·{" "}
                              {t("Attendance and leave prorated")}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <strong className="text-sm tabular-nums text-slate-800">
                              {run.currency}{" "}
                              {Number(run.total_net_pay).toLocaleString()}
                            </strong>
                            <button
                              type="button"
                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                              onClick={() => void viewPayrollRun(run.id)}
                            >
                              {t("Review statements")}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl bg-slate-50 px-4 py-5 text-sm text-slate-500">
                      {t("No payroll drafts yet.")}
                    </p>
                  )}
                </div>
                {selectedRun && (
                  <div className="mt-5 overflow-hidden rounded-xl border border-emerald-100">
                    <div className="flex items-center justify-between gap-3 bg-emerald-50/70 px-4 py-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {t("Draft statements")}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {new Date(
                            selectedRun.period_year,
                            selectedRun.period_month - 1,
                          ).toLocaleString(undefined, {
                            month: "long",
                            year: "numeric",
                          })}{" "}
                          · {t(selectedRun.status)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="text-xs font-semibold text-emerald-800 underline"
                        onClick={() => setSelectedRun(null)}
                      >
                        {t("Close")}
                      </button>
                    </div>
                    {selectedRun.statements?.map((statement) => (
                      <article
                        key={statement.id}
                        className="flex flex-wrap justify-between gap-2 border-t border-slate-100 px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-800">
                            {statement.employee_name_snapshot}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {t("Credited")}: {statement.credited_days}/
                            {statement.eligible_workdays} · {t("Attendance")}:{" "}
                            {statement.attendance_days} · {t("Paid leave")}:{" "}
                            {statement.paid_leave_days}
                          </p>
                        </div>
                        <strong className="text-sm">
                          {statement.currency}{" "}
                          {Number(statement.net_pay).toLocaleString()}
                        </strong>
                      </article>
                    ))}
                  </div>
                )}
              </article>
              <article className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start gap-3">
                  <span className={headingIcon}>
                    <Clock3 size={19} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      {t("Calendar setup")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                      {t("Payroll workweek")}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {t(
                        "New drafts use these scheduled workdays and exclude workspace holidays.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
                  {[
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                    "Sunday",
                  ].map((label, day) => (
                    <label
                      key={label}
                      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-medium ${workingDays.includes(day) ? "border-emerald-200 bg-emerald-50/60 text-emerald-900" : "border-slate-200 text-slate-500"}`}
                    >
                      <input
                        type="checkbox"
                        checked={workingDays.includes(day)}
                        onChange={(event) =>
                          setWorkingDays((value) =>
                            event.target.checked
                              ? [...value, day].sort()
                              : value.filter((item) => item !== day),
                          )
                        }
                        className="size-4 accent-emerald-700"
                      />
                      {t(label)}
                    </label>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-xs text-xs leading-5 text-slate-500">
                    {t(
                      "Defaults to Monday–Friday, matching the KriyoHR source default. Saved changes apply to new drafts.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                    onClick={() => void saveWorkingDays()}
                    disabled={busy || workingDays.length === 0}
                  >
                    {t("Save workweek")}
                  </button>
                </div>
              </article>
            </section>
          )}
          {!canManage && (
            <section className={`${card} p-5 sm:p-6`}>
              <h2 className="text-lg font-semibold">
                {t("My payroll statements")}
              </h2>
              {statements.length ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {statements.map((statement) => (
                    <article
                      key={statement.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-4"
                    >
                      <p className="text-xs text-slate-500">
                        {new Date(
                          statement.period_year,
                          statement.period_month - 1,
                        ).toLocaleString(undefined, {
                          month: "long",
                          year: "numeric",
                        })}
                      </p>
                      <p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">
                        {statement.currency}{" "}
                        {Number(statement.net_pay).toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {t("Credited")}: {statement.credited_days}/
                        {statement.eligible_workdays}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">
                  {t("No payroll statements are available.")}
                </p>
              )}
            </section>
          )}
          {canManage && (
            <section className="grid gap-5 xl:grid-cols-2">
              <form onSubmit={addRevision} className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start gap-3">
                  <span className={headingIcon}>
                    <UserRound size={19} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      {t("Compensation")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold">
                      {t("Add a salary revision")}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {t(
                        "Save an effective-dated base salary for an employee.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Employee")}
                    <select
                      className={field}
                      name="employee_id"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        {t("Select employee")}
                      </option>
                      {employees.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.full_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Base salary")}
                    <input
                      className={field}
                      type="number"
                      name="base_salary"
                      min="0.01"
                      step="0.01"
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Currency")}
                    <input
                      className={field}
                      name="currency"
                      defaultValue="INR"
                      minLength={3}
                      maxLength={3}
                      pattern="[A-Z]{3}"
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Grade")}
                    <input className={field} name="grade" maxLength={50} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Effective from")}
                    <input
                      className={field}
                      type="date"
                      name="effective_from"
                      min={localToday()}
                      defaultValue={localToday()}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Reason for change")}
                    <input
                      className={field}
                      name="reason_for_change"
                      maxLength={1000}
                    />
                  </label>
                </div>
                <button
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={busy}
                >
                  <Plus size={15} />
                  {t("Add revision")}
                </button>
              </form>
              <form onSubmit={addComponent} className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start gap-3">
                  <span className={headingIcon}>
                    <Layers3 size={19} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      {t("Pay structure")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold">
                      {t("Create salary component")}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {t(
                        "Define an earning, deduction, or tax line for assignments.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Name")}
                    <input
                      className={field}
                      name="name"
                      maxLength={120}
                      required
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Type")}
                    <select className={field} name="component_type">
                      <option value="EARNING">{t("Earning")}</option>
                      <option value="DEDUCTION">{t("Deduction")}</option>
                      <option value="TAX">{t("Tax")}</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Description")}
                    <input
                      className={field}
                      name="description"
                      maxLength={255}
                    />
                  </label>
                </div>
                <button
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={busy}
                >
                  <Plus size={15} />
                  {t("Create component")}
                </button>
              </form>
            </section>
          )}
          {canManage && (
            <section className="grid gap-5 xl:grid-cols-[minmax(320px,0.72fr)_minmax(0,1.28fr)]">
              <form onSubmit={assignComponent} className={`${card} p-5 sm:p-6`}>
                <div className="flex items-start gap-3">
                  <span className={headingIcon}>
                    <Plus size={19} />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                      {t("Employee setup")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold">
                      {t("Assign component to employee")}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {t(
                        "Add a recurring component to an employee's pay structure.",
                      )}
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid gap-3">
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Employee")}
                    <select
                      className={field}
                      name="employee_id"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        {t("Select employee")}
                      </option>
                      {employees.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.full_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Component")}
                    <select
                      className={field}
                      name="component_id"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        {t("Select component")}
                      </option>
                      {components
                        .filter((row) => row.is_active)
                        .map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name} · {t(row.component_type)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Amount")}
                      <input
                        className={field}
                        type="number"
                        name="amount"
                        min="0.01"
                        step="0.01"
                        required
                      />
                    </label>
                    <label className="flex items-end pb-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        name="is_fixed"
                        defaultChecked
                        className="mr-2 size-4 accent-emerald-700"
                      />
                      {t("Fixed recurring amount")}
                    </label>
                  </div>
                </div>
                <button
                  className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={busy}
                >
                  <Plus size={15} />
                  {t("Assign component")}
                </button>
              </form>
              <article className={`${card} overflow-hidden`}>
                <div className="p-5 sm:p-6">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {t("Salary component catalog")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t(
                      "Activate or deactivate components available for assignment.",
                    )}
                  </p>
                </div>
                {components.length ? (
                  <div className="divide-y divide-slate-100">
                    {components.map((row) => (
                      <div
                        key={row.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 sm:px-6"
                      >
                        <div>
                          <p className="font-medium text-slate-800">
                            {row.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {t(row.component_type)}
                            {row.description ? ` · ${row.description}` : ""}
                            {row.is_active ? "" : ` · ${t("Inactive")}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
                          disabled={busy}
                          onClick={() => void toggleComponent(row)}
                        >
                          {t(row.is_active ? "Deactivate" : "Reactivate")}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="px-6 pb-6 text-sm text-slate-500">
                    {t("No salary components configured.")}
                  </p>
                )}
              </article>
            </section>
          )}
          <section className={`${card} overflow-hidden`}>
            <div className="p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-slate-900">
                {t("Employee salary components")}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {t("Review assigned component amounts and their active state.")}
              </p>
            </div>
            {assignments.length ? (
              <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 sm:px-6 xl:grid-cols-3">
                {assignments.map((row) => (
                  <article
                    key={row.id}
                    className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {canManage ? `${row.employee_name} · ` : ""}
                        {row.component_name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {t(row.component_type)} ·{" "}
                        {row.is_fixed ? t("Fixed") : t("Variable")}
                        {row.is_active ? "" : ` · ${t("Inactive")}`}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <strong className="text-sm tabular-nums">
                        {Number(row.amount).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </strong>
                      {canManage && (
                        <button
                          type="button"
                          className="mt-1 block text-xs font-semibold text-emerald-800 hover:underline"
                          disabled={busy}
                          onClick={() => void toggleAssignment(row)}
                        >
                          {t(row.is_active ? "Deactivate" : "Reactivate")}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="px-6 pb-6 text-sm text-slate-500">
                {t("No salary components assigned.")}
              </p>
            )}
          </section>
          <section className={`${card} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5 sm:px-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-800">
                  {t("Compensation records")}
                </p>
                <h2 className="mt-0.5 text-lg font-semibold text-slate-900">
                  {t(
                    showHistory
                      ? "Salary history"
                      : "Current employee salaries",
                  )}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {t("Review base salary and effective dates.")}
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"
                onClick={() => setShowHistory((value) => !value)}
              >
                {t(showHistory ? "Show current only" : "View history")}
              </button>
            </div>
            {rows.length ? (
              <div className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <article
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50/60 sm:px-6"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {canManage ? `${row.employee_name} · ` : ""}
                        {row.grade || t("Base salary")}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {t("Effective")}: {row.effective_from}
                        {row.effective_to
                          ? ` · ${t("Through")}: ${row.effective_to}`
                          : ` · ${t("Ongoing")}`}
                      </p>
                    </div>
                    <p className="text-lg font-semibold tabular-nums text-slate-900">
                      {row.currency}{" "}
                      {Number(row.base_salary).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="px-6 py-9 text-center text-sm text-slate-500">
                {t("No salary records are available.")}
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
