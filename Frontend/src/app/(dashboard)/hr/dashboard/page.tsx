"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, CheckCheck,
  Clock3, FileCheck2, House, ListTodo, RefreshCw, Users, UsersRound,
  Building2, UserRoundCheck, CalendarOff, ClipboardList,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import { DashboardAttendanceCard } from "./attendance-card";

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

const approvalLinks = [
  { key: "leave", label: "Leave requests", href: "/hr/leave", icon: CalendarDays },
  { key: "attendance_corrections", label: "Attendance corrections", href: "/hr/attendance#corrections", icon: Clock3 },
  { key: "overtime", label: "Overtime requests", href: "/hr/overtime", icon: ArrowUpRight },
  { key: "timesheets", label: "Timesheets", href: "/hr/timesheets", icon: FileCheck2 },
  { key: "comp_off", label: "Comp-off requests", href: "/hr/leave#comp-off", icon: CheckCheck },
  { key: "reimbursements", label: "Reimbursements", href: "/hr/reimbursements", icon: BriefcaseBusiness },
  { key: "loans", label: "Loan applications", href: "/hr/loans", icon: ListTodo },
] as const;

const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const linkStyle = "inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600";

function StatCard({ label, value, detail, href, icon: Icon, tone }: {
  label: string; value: number; detail: string; href: string; icon: typeof Users; tone: string;
}) {
  return (
    <Link href={href} className="group min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <span className={["grid size-10 shrink-0 place-items-center rounded-xl", tone].join(" ")}><Icon size={20} /></span>
        <ArrowUpRight size={17} className="text-slate-300 group-hover:text-emerald-700" />
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">{value.toLocaleString("en-IN")}</p>
      <p className="mt-1 text-sm font-semibold text-slate-800">{label}</p>
      <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
    </Link>
  );
}

export default function HRDashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/dashboard");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load the HR dashboard.");
      setData(body);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the HR dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const approvalTotal = useMemo(() => data
    ? Object.values(data.pending_approvals).reduce((sum, count) => sum + count, 0) : 0, [data]);
  const departments = useMemo(() => data ? [...data.department_breakdown]
    .sort((a, b) => b.total_employees - a.total_employees).slice(0, 6) : [], [data]);

  const onsite = data?.attendance_today.present ?? 0;
  const remote = data?.attendance_today.work_from_home ?? 0;
  const attended = onsite + remote;
  const active = data?.active_employees ?? 0;
  const rate = active ? Math.min(100, Math.round(attended / active * 100)) : 0;
  const onsiteWidth = attended ? onsite / attended * 100 : 0;
  const displayDate = data?.date
    ? new Date(data.date + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", weekday: "short" })
    : "";

  return (
    <main className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
            <UsersRound size={16} /> {t("People operations")}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">{t("HR dashboard")}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{t("Your workforce, attendance and pending HR work at a glance.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {displayDate && <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600">
            <CalendarDays size={16} className="text-emerald-700" /> {displayDate}
          </span>}
          <button type="button" disabled={loading || refreshing} onClick={() => void load(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} /> {t("Refresh")}
          </button>
          <Link href="/hr/employees" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39]">
            {t("Employee directory")} <ArrowRight size={16} />
          </Link>
        </div>
      </header>

      {message && <div className="mt-5"><WorkflowFeedback message={message} onRefresh={() => void load(true)} /></div>}
      {loading ? <div className="mt-6"><ContentSkeleton variant="cards" label={t("Loading HR dashboard")} /></div> : data && (
        <div className="mt-6 space-y-5">
          <section aria-label={t("Workforce overview")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={t("Total employees")} value={data.total_employees} detail={t("Across all departments")} href="/hr/employees" icon={Users} tone="bg-emerald-50 text-emerald-700" />
            <StatCard label={t("Active employees")} value={active} detail={t("Active profiles")} href="/hr/employees" icon={UserRoundCheck} tone="bg-sky-50 text-sky-700" />
            <StatCard label={t("On leave")} value={data.on_leave_employees} detail={t("Employee status")} href="/hr/leave" icon={CalendarOff} tone="bg-violet-50 text-violet-700" />
            <StatCard label={t("Pending approvals")} value={approvalTotal} detail={t("Across HR requests")} href="#approvals" icon={ClipboardList} tone="bg-amber-50 text-amber-700" />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(310px,0.85fr)]">
            <div className="min-w-0 space-y-5">
              <section className={card} aria-label={t("Attendance today")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">{t("Today")}</p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{t("Attendance overview")}</h2>
                  </div>
                  <Link href="/hr/attendance" className={linkStyle}>{t("View attendance")} <ArrowRight size={15} /></Link>
                </div>
                <div className="mt-5 rounded-2xl bg-[#f3f8f5] p-4 sm:p-5">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-3xl font-semibold tracking-tight text-emerald-950 tabular-nums">{attended}<span className="text-lg font-medium text-emerald-800"> / {active}</span></p>
                      <p className="mt-1 text-sm text-emerald-900">{t("Attendance recorded today / active employees")}</p>
                    </div>
                    <span className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-emerald-800">{rate}%</span>
                  </div>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-emerald-100" role="progressbar" aria-label={t("Attendance rate")} aria-valuenow={rate} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: rate + "%" }} />
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700"><Building2 size={17} /></span>
                    <div><p className="text-lg font-semibold text-slate-900">{onsite}</p><p className="text-xs text-slate-500">{t("On-site")}</p></div>
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700"><House size={17} /></span>
                    <div><p className="text-lg font-semibold text-slate-900">{remote}</p><p className="text-xs text-slate-500">{t("Remote")}</p></div>
                  </div>
                </div>
              </section>

              <DashboardAttendanceCard onRecorded={() => void load(true)} />

              <section className={card} aria-label={t("Department headcount")}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">{t("Organization")}</p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{t("Team distribution")}</h2>
                  </div>
                  <Link href="/hr/organization" className={linkStyle}>{t("Departments")} <ArrowRight size={15} /></Link>
                </div>
                {departments.length ? <div className="mt-5 space-y-4">
                  {departments.map((department) => {
                    const percent = data.total_employees ? Math.round(department.total_employees / data.total_employees * 100) : 0;
                    return <div key={department.department_id ?? department.department_name}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                        <span className="truncate font-medium text-slate-700">{t(department.department_name)}</span>
                        <span className="shrink-0 text-xs text-slate-500">{department.total_employees} {t("people")} · {percent}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-emerald-600" style={{ width: Math.min(100, percent) + "%" }} />
                      </div>
                    </div>;
                  })}
                </div> : <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">{t("No department data yet")}</p>}
                {data.department_breakdown.length > departments.length && <p className="mt-4 text-xs text-slate-500">{t("Showing the largest teams")}</p>}
              </section>

            </div>

            <div className="min-w-0 space-y-5">
              <section id="approvals" className={card} aria-label={t("Pending approvals")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-700">{t("Action center")}</p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{t("Pending approvals")}</h2>
                  </div>
                  <span className={["rounded-full px-3 py-1 text-xs font-semibold", approvalTotal ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"].join(" ")}>
                    {approvalTotal ? t("{value1} to review", { value1: approvalTotal }) : t("All caught up")}
                  </span>
                </div>
                <div className="mt-4 divide-y divide-slate-100">
                  {approvalLinks.map(({ key, label, href, icon: Icon }) => {
                    const count = data.pending_approvals[key];
                    return <Link key={key} href={href} className="group flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                      <span className={["grid size-9 shrink-0 place-items-center rounded-xl", count ? "bg-amber-50 text-amber-700" : "bg-slate-50 text-slate-500"].join(" ")}><Icon size={17} /></span>
                      <span className="min-w-0 flex-1 text-sm font-medium text-slate-700 group-hover:text-emerald-800">{t(label)}</span>
                      <span className={["min-w-7 text-center text-sm font-semibold", count ? "rounded-lg bg-amber-50 px-2 py-1 text-amber-800" : "text-slate-400"].join(" ")}>{count}</span>
                      <ArrowRight size={15} className="text-slate-300 group-hover:text-emerald-700" />
                    </Link>;
                  })}
                </div>
              </section>

              <section className={card} aria-label={t("Hiring and onboarding")}>
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><BriefcaseBusiness size={19} /></span>
                  <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-violet-700">{t("Talent")}</p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{t("Hiring & onboarding")}</h2></div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[
                    { label: "Open roles", value: data.recruitment.open_roles },
                    { label: "Applications", value: data.recruitment.active_applications },
                    { label: "To onboard", value: data.onboarding_incomplete },
                  ].map(({ label, value }) => <div key={label} className="rounded-xl bg-slate-50 px-2.5 py-3">
                    <p className="text-xl font-semibold text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-500">{t(label)}</p>
                  </div>)}
                </div>
                <div className="mt-4 flex flex-wrap gap-4">
                  <Link href="/hr/recruitment" className={linkStyle}>{t("Recruitment")} <ArrowRight size={15} /></Link>
                  <Link href="/hr/onboarding" className={linkStyle}>{t("Onboarding")} <ArrowRight size={15} /></Link>
                </div>
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-sm font-semibold text-slate-900">{t("Workforce status")}</h2>
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <div className="flex justify-between"><span>{t("Departments")}</span><span className="font-semibold text-slate-900">{data.department_count}</span></div>
                  <div className="flex justify-between"><span>{t("Inactive employees")}</span><span className="font-semibold text-slate-900">{data.inactive_employees}</span></div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
