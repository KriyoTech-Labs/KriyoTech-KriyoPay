"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  CheckCheck,
  Clock3,
  FileCheck2,
  House,
  ListTodo,
  Sparkles,
  Users,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Department = {
  department_id: string | null;
  department_name: string;
  total_employees: number;
  active_employees: number;
  on_leave_employees: number;
  inactive_employees: number;
};

type Dashboard = {
  date: string;
  total_employees: number;
  active_employees: number;
  on_leave_employees: number;
  inactive_employees: number;
  department_count: number;
  department_breakdown: Department[];
  attendance_today: { present: number; work_from_home: number };
  pending_approvals: {
    leave: number;
    attendance_corrections: number;
    overtime: number;
    timesheets: number;
    comp_off: number;
    reimbursements: number;
    loans: number;
  };
  recruitment: { open_roles: number; active_applications: number };
  onboarding_incomplete: number;
};

const empty: Dashboard = {
  date: "",
  total_employees: 0,
  active_employees: 0,
  on_leave_employees: 0,
  inactive_employees: 0,
  department_count: 0,
  department_breakdown: [],
  attendance_today: { present: 0, work_from_home: 0 },
  pending_approvals: {
    leave: 0,
    attendance_corrections: 0,
    overtime: 0,
    timesheets: 0,
    comp_off: 0,
    reimbursements: 0,
    loans: 0,
  },
  recruitment: { open_roles: 0, active_applications: 0 },
  onboarding_incomplete: 0,
};

const approvalLinks = [
  {
    key: "leave",
    label: "Leave requests",
    href: "/hr/leave",
    icon: CalendarDays,
  },
  {
    key: "attendance_corrections",
    label: "Attendance corrections",
    href: "/hr/attendance",
    icon: Clock3,
  },
  {
    key: "overtime",
    label: "Overtime requests",
    href: "/hr/overtime",
    icon: ArrowUpRight,
  },
  {
    key: "timesheets",
    label: "Submitted timesheets",
    href: "/hr/timesheets",
    icon: FileCheck2,
  },
  {
    key: "comp_off",
    label: "Comp-off requests",
    href: "/hr/leave",
    icon: CheckCheck,
  },
  {
    key: "reimbursements",
    label: "Reimbursement claims",
    href: "/hr/reimbursements",
    icon: BriefcaseBusiness,
  },
  {
    key: "loans",
    label: "Loan applications",
    href: "/hr/loans",
    icon: ListTodo,
  },
] as const;

function StatCard({
  label,
  value,
  detail,
  href,
  icon: Icon,
  tone = "green",
}: {
  label: string;
  value: number;
  detail: string;
  href: string;
  icon: typeof Users;
  tone?: "green" | "blue" | "amber" | "violet";
}) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    blue: "bg-sky-50 text-sky-700 ring-sky-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
    violet: "bg-violet-50 text-violet-700 ring-violet-100",
  };
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 ${tones[tone]}`}
        >
          <Icon size={19} strokeWidth={1.8} />
        </span>
      </div>
      <div className="mt-5 flex items-end justify-between gap-2">
        <div>
          <p className="text-3xl font-semibold tracking-tight text-slate-900">
            {value.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <ArrowUpRight
          size={17}
          className="mb-1 text-slate-300 transition group-hover:text-emerald-700"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}

export default function HRDashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<Dashboard>(empty);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/dashboard");
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load the HR dashboard.",
        );
      setData(body);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load the HR dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const approvalTotal = useMemo(
    () =>
      Object.values(data.pending_approvals).reduce(
        (sum, count) => sum + count,
        0,
      ),
    [data.pending_approvals],
  );
  const attendanceTotal =
    data.attendance_today.present + data.attendance_today.work_from_home;
  const attendanceRate = data.active_employees
    ? Math.min(100, Math.round((attendanceTotal / data.active_employees) * 100))
    : 0;
  const departments = [...data.department_breakdown]
    .sort((a, b) => b.total_employees - a.total_employees)
    .slice(0, 5);
  const departmentMax = Math.max(
    1,
    ...departments.map((department) => department.total_employees),
  );
  const displayDate = data.date
    ? new Date(`${data.date}T12:00:00`).toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });

  return (
    <main className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-6 py-7 text-white shadow-[0_14px_40px_rgba(15,55,43,0.15)] sm:px-8 sm:py-8">
        <div
          className="absolute -right-16 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 right-32 -z-10 size-64 rounded-full bg-emerald-300/[0.08] blur-3xl"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-50">
              <Sparkles size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.15rem]">
              {t("HR dashboard")}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/75">
              {t(
                "A clear view of your people, attendance, and the work that needs attention.",
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
              <CalendarDays size={16} />
              <span>{displayDate}</span>
            </div>
            <Link
              href="/hr/employees"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#e7c687] px-4 text-sm font-semibold text-[#173a30] transition hover:bg-[#f0d9a9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {t("Employee directory")}
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Total employees", value: data.total_employees },
            { label: "Active", value: data.active_employees },
            { label: "On leave", value: data.on_leave_employees },
            { label: "Departments", value: data.department_count },
          ].map((item) => (
            <div
              key={item.label}
              className="bg-[#123c31]/90 px-4 py-3.5 sm:px-5"
            >
              <p className="text-xs text-emerald-50/65">{t(item.label)}</p>
              <p className="mt-1 text-xl font-semibold tracking-tight">
                {item.value.toLocaleString("en-IN")}
              </p>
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
          <ContentSkeleton variant="cards" label={t("Loading HR dashboard")} />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <section
            aria-label={t("Workforce overview")}
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <StatCard
              label={t("Active employees")}
              value={data.active_employees}
              detail={t("of {value1} total employees", {
                value1: data.total_employees,
              })}
              href="/hr/employees"
              icon={Users}
            />
            <StatCard
              label={t("Present today")}
              value={data.attendance_today.present}
              detail={t("On-site attendance")}
              href="/hr/attendance"
              icon={CheckCheck}
              tone="blue"
            />
            <StatCard
              label={t("Working from home")}
              value={data.attendance_today.work_from_home}
              detail={t("Remote today")}
              href="/hr/attendance"
              icon={House}
              tone="violet"
            />
            <StatCard
              label={t("Needs your attention")}
              value={approvalTotal}
              detail={t("Pending approvals across HR")}
              href="/hr/leave"
              icon={ListTodo}
              tone={approvalTotal ? "amber" : "green"}
            />
          </section>

          <section className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
            <article
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
              aria-label={t("Pending approvals")}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">
                    {t("Action center")}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    {t("Pending approvals")}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {t("Review requests from across your workspace.")}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${approvalTotal ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}
                >
                  {approvalTotal
                    ? t("{value1} to review", { value1: approvalTotal })
                    : t("All caught up")}
                </span>
              </div>
              <div className="mt-5 divide-y divide-slate-100">
                {approvalLinks.map(({ key, label, href, icon: Icon }) => {
                  const count = data.pending_approvals[key];
                  return (
                    <Link
                      key={key}
                      href={href}
                      className="group flex items-center gap-3 py-3 first:pt-0 last:pb-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-xl ${count ? "bg-amber-50 text-amber-700" : "bg-slate-50 text-slate-400"}`}
                      >
                        <Icon size={17} />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium text-slate-700">
                        {t(label)}
                      </span>
                      <span
                        className={`min-w-8 rounded-lg px-2 py-1 text-center text-sm font-semibold ${count ? "bg-amber-50 text-amber-800" : "text-slate-400"}`}
                      >
                        {count}
                      </span>
                      <ArrowRight
                        size={15}
                        className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-700"
                      />
                    </Link>
                  );
                })}
              </div>
            </article>

            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
              <article
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
                aria-label={t("Attendance today")}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sky-700">
                      {t("Today")}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900">
                      {t("Attendance")}
                    </h2>
                  </div>
                  <span className="grid size-10 place-items-center rounded-xl bg-sky-50 text-sky-700">
                    <Clock3 size={19} />
                  </span>
                </div>
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-slate-900">
                    {attendanceRate}%
                  </span>
                  <span className="text-sm text-slate-500">
                    {t("of active employees accounted for")}
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-400 transition-all"
                    style={{ width: `${attendanceRate}%` }}
                  />
                </div>
                <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {data.attendance_today.present} {t("on-site")}
                  </span>
                  <span>
                    {data.attendance_today.work_from_home}{" "}
                    {t("working remotely")}
                  </span>
                </div>
                <Link
                  href="/hr/attendance"
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  {t("View attendance")}
                  <ArrowRight size={15} />
                </Link>
              </article>

              <article
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
                aria-label={t("Hiring and onboarding")}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-violet-700">
                      {t("Build your team")}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900">
                      {t("Hiring & onboarding")}
                    </h2>
                  </div>
                  <span className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-700">
                    <BriefcaseBusiness size={19} />
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[
                    { label: "Open roles", value: data.recruitment.open_roles },
                    {
                      label: "Applications",
                      value: data.recruitment.active_applications,
                    },
                    { label: "To onboard", value: data.onboarding_incomplete },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl bg-slate-50 px-3 py-3"
                    >
                      <p className="text-xl font-semibold text-slate-900">
                        {item.value}
                      </p>
                      <p className="mt-1 text-[11px] leading-4 text-slate-500">
                        {t(item.label)}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex gap-4">
                  <Link
                    href="/hr/recruitment"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    {t("Recruitment")}
                    <ArrowRight size={15} />
                  </Link>
                  <Link
                    href="/hr/onboarding"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    {t("Onboarding")}
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            </div>
          </section>

          <section className="grid gap-5 xl:grid-cols-[1fr_0.72fr]">
            <article
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6"
              aria-label={t("Department headcount")}
            >
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">
                    {t("Your organization")}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    {t("Team distribution")}
                  </h2>
                </div>
                <Link
                  href="/hr/organization"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  {t("Departments")}
                  <ArrowRight size={15} />
                </Link>
              </div>
              {departments.length ? (
                <div className="mt-5 space-y-4">
                  {departments.map((department) => (
                    <div
                      key={
                        department.department_id ?? department.department_name
                      }
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                        <span className="truncate font-medium text-slate-700">
                          {t(department.department_name)}
                        </span>
                        <span className="shrink-0 text-xs text-slate-500">
                          {department.active_employees} {t("active")}{" "}
                          <span className="mx-1 text-slate-300">·</span>{" "}
                          {department.total_employees} {t("total")}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{
                            width: `${Math.max(4, (department.total_employees / departmentMax) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    {t("No department data yet")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t(
                      "Departments will appear here once employee profiles are assigned.",
                    )}
                  </p>
                </div>
              )}
              {data.department_breakdown.length > departments.length && (
                <p className="mt-4 text-xs text-slate-400">
                  {t("Showing the {value1} largest teams", {
                    value1: departments.length,
                  })}
                </p>
              )}
            </article>

            <article
              className="relative overflow-hidden rounded-2xl border border-[#e6dcc5] bg-[#faf7ef] p-5 sm:p-6"
              aria-label={t("Workforce snapshot")}
            >
              <div
                className="absolute -bottom-12 -right-10 size-40 rounded-full border-[24px] border-amber-900/[0.045]"
                aria-hidden="true"
              />
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800">
                  {t("Workforce snapshot")}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-900">
                  {t("People at a glance")}
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {t(
                    "Keep employee details and team assignments up to date to get a more useful picture of your organization.",
                  )}
                </p>
                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between rounded-xl bg-white/80 px-3.5 py-3">
                    <span className="text-sm text-slate-600">
                      {t("Employees on leave")}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {data.on_leave_employees}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-white/80 px-3.5 py-3">
                    <span className="text-sm text-slate-600">
                      {t("Inactive employees")}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {data.inactive_employees}
                    </span>
                  </div>
                </div>
                <Link
                  href="/hr/employees"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-700"
                >
                  {t("Open employee directory")}
                  <ArrowRight size={15} />
                </Link>
              </div>
            </article>
          </section>
        </div>
      )}
    </main>
  );
}
