"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Users, UserRound, Building2, Settings, Folder, BarChart, Shield, Award, Layout } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { hrField as field, HRWorkspaceHeader } from "@/components/hr-workspace";
import { ContentSkeleton } from "@/components/content-skeleton";
import { apiFetch } from "@/lib/api";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import Link from "next/link";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";

type FeatureAssignment = {
  id: string;
  employee_id: string;
  employee_name: string;
  feature: string;
  feature_display: string;
  granted_by: string | null;
  granted_at: string;
};

type Employee = {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  work_email: string;
  status: string;
};

type Feature = {
  value: string;
  label: string;
};

type FeatureAssignmentForm = {
  employee_id: string;
  features: string[];
};

export default function HRFeatureAssignmentsPage() {
  const { t } = useLanguage();
  const [data, setData] = useState<Directory<FeatureAssignment>>({ count: 0, results: [] });
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newAssignment, setNewAssignment] = useState<FeatureAssignmentForm>({ employee_id: "", features: [] });

  const featureOptions: Feature[] = [
    { value: "VIEW_LEAVE", label: t("View Leave") },
    { value: "APPROVE_LEAVE", label: t("Approve Leave") },
    { value: "VIEW_PAYROLL", label: t("View Payroll") },
    { value: "VIEW_PERFORMANCE", label: t("View Performance") },
    { value: "SET_GOALS", label: t("Set Goals") },
    { value: "VIEW_KPIS", label: t("View KPIs") },
    { value: "UPLOAD_DOCUMENTS", label: t("Upload Documents") },
    { value: "REPORT_ACCESS", label: t("Report Access") },
    { value: "HR_SELF_SERVICE", label: t("HR Self Service") },
    { value: "REIMBURSEMENT_ACCESS", label: t("Reimbursements") },
    { value: "ATTENDANCE_ACCESS", label: t("Attendance") },
    { value: "TIMESHEET_ACCESS", label: t("Timesheets") },
    { value: "OVERTIME_ACCESS", label: t("Overtime Requests") },
    { value: "HOLIDAY_CALENDAR_ACCESS", label: t("Holiday Calendar") },
    { value: "ANNOUNCEMENT_ACCESS", label: t("Announcements") },
    { value: "GATE_PASS_ACCESS", label: t("Gate Passes") },
  ];

  const loadEmployees = useCallback(async () => {
    try {
      const response = await apiFetch("/hr/employees?page_size=100");
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load employees.",
        );
      setEmployees(body.results);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load employees.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [response, profile] = await Promise.all([
        apiFetch("/hr/feature-assignments"),
        apiFetch("/auth/me"),
      ]);
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load feature assignments.",
        );
      setData(Array.isArray(body) ? { count: body.length, results: body } : body);
      if (profile.ok) {
        const user = await profile.json();
        setCanEdit(["OWNER", "HR"].includes(user.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load feature assignments.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadEmployees();
  }, [load, loadEmployees]);

  async function handleAssignFeature(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/feature-assignments", {
        method: "POST",
        body: JSON.stringify(newAssignment),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || JSON.stringify(result),
        );
      setMessage(t("{value1} feature permissions assigned. {value2} were already assigned.", {
        value1: result.created_count,
        value2: result.already_assigned_count,
      }));
      setNewAssignment({ employee_id: "", features: [] });
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not assign feature.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Feature Assignments"
        description="HR admin can assign features/permissions to employees"
        metrics={[
          { label: "Feature Assignments", value: data.count, icon: Users },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs
        value={creating ? "create" : "assignments"}
        onChange={(value: string) => setCreating(value === "create")}
        items={[
          { id: "assignments", label: "Feature Assignments", icon: Users },
          ...(canEdit ? [
            {
              id: "create",
              label: "Assign Feature",
              icon: UserRound,
            },
          ] : []),
        ]}
      />
      {!creating && (
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <label className="min-w-[240px] flex-1 text-xs font-semibold text-slate-600">
            {t("Search employees")}
            <input
              className={`${field} mt-1.5`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("Name, email, code, department")}
            />
          </label>
          <span className="pb-2 text-xs text-slate-500">
            {t("{value1} assignments", { value1: data.count })}
          </span>
        </div>
      )}
      {creating && canEdit && (
        <form onSubmit={(event) => void handleAssignFeature(event)} className="mt-4 grid gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">
            {t("Employee")}
            <select
              name="employee_id"
              value={newAssignment.employee_id}
              className={`${field} mt-1.5`}
              onChange={(e) => setNewAssignment((current) => ({ ...current, employee_id: e.target.value }))}
              required
            >
              <option value="">{t("Select employee")}</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({emp.employee_code || ""})
                </option>
              ))}
            </select>
          </label>
          <fieldset className="sm:col-span-2 xl:col-span-4">
            <legend className="mb-2 text-xs font-semibold text-slate-600">{t("Feature permissions")}</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {featureOptions.map((opt) => (
                <label key={opt.value} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={newAssignment.features.includes(opt.value)}
                    onChange={(event) => setNewAssignment((current) => ({
                      ...current,
                      features: event.target.checked
                        ? [...current.features, opt.value]
                        : current.features.filter((feature) => feature !== opt.value),
                    }))}
                    className="size-4 accent-emerald-700"
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="sm:col-span-2 xl:col-span-4">
            <button
              type="submit"
              disabled={saving || !newAssignment.employee_id || newAssignment.features.length === 0}
              className="rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? t("Assigning…") : t("Assign Selected Features ({value1})", { value1: newAssignment.features.length })}
            </button>
          </div>
        </form>
      )}
      <section
        className="mt-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card"
        aria-label={t("Feature assignments list")}
      >
        <div className="border-b border-slate-200 px-5 py-4">
          <hr />
          <div className="flex justify-between items-center">
            <span className="text-sm font-medium text-slate-600">{t("Feature Assignments")}</span>
            <span className="text-xs text-slate-500">
              {t("{value1} total", { value1: data.count })}
            </span>
          </div>
        </div>
        {loading ? (
          <ContentSkeleton variant="table" label={t("Loading assignments")} />
        ) : data.results.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  {[
                    "Employee",
                    "Feature",
                    "Granted By",
                    "Granted At",
                  ].map((label) => (
                    <th key={label} className="px-5 py-3 font-semibold">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.results.map((assignment) => (
                  <tr
                    key={assignment.id}
                    className="border-t border-slate-200 hover:bg-slate-50"
                  >
                    <td className="px-5 py-3">
                      <Link
                        className="font-semibold text-forest hover:underline"
                        href={`/hr/employees/${assignment.employee_id}`}
                      >
                        {assignment.employee_name}
                      </Link>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {assignment.employee_id}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                        {t(assignment.feature_display || assignment.feature.replaceAll("_", " "))}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {assignment.granted_by || t("—")}
                    </td>
                    <td className="px-5 py-3">
                      <span className="text-xs text-slate-500">{assignment.granted_at || "—"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center">
            <h2 className="font-semibold">{t("No feature assignments yet")}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {t(
                "Assign features to employees from the admin panel to grant them additional access.",
              )}
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

type Directory<T> = {
  count: number;
  results: T[];
};
