"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Dashboard = {
  date: string;
  total_employees: number;
  active_employees: number;
  on_leave_employees: number;
  inactive_employees: number;
  department_count: number;
  department_breakdown: { department_id: string | null; department_name: string; total_employees: number; active_employees: number; on_leave_employees: number; inactive_employees: number }[];
  attendance_today: { present: number; work_from_home: number };
  pending_approvals: { leave: number; attendance_corrections: number; overtime: number; timesheets: number; comp_off: number; reimbursements: number; loans: number };
  recruitment: { open_roles: number; active_applications: number };
  onboarding_incomplete: number;
};

const empty: Dashboard = {
  date: "", total_employees: 0, active_employees: 0, on_leave_employees: 0, inactive_employees: 0,
  department_count: 0, department_breakdown: [], attendance_today: { present: 0, work_from_home: 0 },
  pending_approvals: { leave: 0, attendance_corrections: 0, overtime: 0, timesheets: 0, comp_off: 0, reimbursements: 0, loans: 0 },
  recruitment: { open_roles: 0, active_applications: 0 }, onboarding_incomplete: 0,
};

function Metric({ label, value, href }: { label: string; value: number; href?: string }) {
  const content = <div className="rounded-xl border border-line bg-white p-5 shadow-sm">
    <p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
  </div>;
  return href ? <Link href={href} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-forest">{content}</Link> : content;
}

export default function HRDashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<Dashboard>(empty);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/hr/dashboard");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load the HR dashboard.");
      setData(body);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the HR dashboard.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return <main className="mx-auto grid w-full max-w-6xl gap-6 p-5 sm:p-7">
    <EnterpriseHeading title={t("HR dashboard")} description={t("Workspace overview of attendance, approvals, hiring, and onboarding. Only aggregate counts are shown.")} />
    <WorkflowFeedback message={message} />
    {loading ? <ContentSkeleton variant="cards" label={t("Loading HR dashboard")} /> : <>
      <section aria-label={t("Workforce overview")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={t("Total employees")} value={data.total_employees} href="/hr/employees" />
        <Metric label={t("Active employees")} value={data.active_employees} href="/hr/employees" />
        <Metric label={t("Employees on leave")} value={data.on_leave_employees} href="/hr/employees" />
        <Metric label={t("Inactive employees")} value={data.inactive_employees} href="/hr/employees" />
        <Metric label={t("Departments")} value={data.department_count} href="/hr/organization" />
        <Metric label={t("Present today")} value={data.attendance_today.present} href="/hr/attendance" />
        <Metric label={t("Working from home today")} value={data.attendance_today.work_from_home} href="/hr/attendance" />
      </section>
      <section aria-label={t("Department headcount")} className="rounded-xl border border-line bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">{t("Department headcount")}</h2>
        {data.department_breakdown.length ? <div className="divide-y divide-line">
          {data.department_breakdown.map(department => <div key={department.department_id ?? department.department_name} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span className="font-medium">{t(department.department_name)}</span>
            <span className="text-slate-600">{department.active_employees} {t("active")} · {department.on_leave_employees} {t("on leave")} · {department.inactive_employees} {t("inactive")} · {department.total_employees} {t("total")}</span>
          </div>)}
        </div> : <p className="text-sm text-slate-500">{t("No employee department data yet.")}</p>}
      </section>
      <section aria-label={t("Pending approvals")}>
        <h2 className="mb-3 text-lg font-semibold">{t("Pending approvals")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label={t("Leave requests")} value={data.pending_approvals.leave} href="/hr/leave" />
          <Metric label={t("Attendance corrections")} value={data.pending_approvals.attendance_corrections} href="/hr/attendance" />
          <Metric label={t("Overtime requests")} value={data.pending_approvals.overtime} href="/hr/overtime" />
          <Metric label={t("Submitted timesheets")} value={data.pending_approvals.timesheets} href="/hr/timesheets" />
          <Metric label={t("Comp-off requests")} value={data.pending_approvals.comp_off} href="/hr/leave" />
          <Metric label={t("Reimbursement claims")} value={data.pending_approvals.reimbursements} href="/hr/reimbursements" />
          <Metric label={t("Loan applications")} value={data.pending_approvals.loans} href="/hr/loans" />
        </div>
      </section>
      <section aria-label={t("Hiring and onboarding")}>
        <h2 className="mb-3 text-lg font-semibold">{t("Hiring and onboarding")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Metric label={t("Open roles")} value={data.recruitment.open_roles} href="/hr/recruitment" />
          <Metric label={t("Active applications")} value={data.recruitment.active_applications} href="/hr/recruitment" />
          <Metric label={t("Incomplete onboarding plans")} value={data.onboarding_incomplete} href="/hr/onboarding" />
        </div>
      </section>
    </>}
  </main>;
}
