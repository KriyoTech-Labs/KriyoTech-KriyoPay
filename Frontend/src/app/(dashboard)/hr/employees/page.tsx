"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Users, UserRound, Building2, Settings } from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
} from "@/components/hr-workspace";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { apiFetch } from "@/lib/api";

type Employee = {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  work_email: string;
  phone: string;
  department: string;
  designation: string;
  department_id: string | null;
  designation_id: string | null;
  joining_date: string | null;
  status: string;
};
type Directory = { count: number; results: Employee[] };
type Option = { id: string; name: string };

export default function HREmployeesPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [data, setData] = useState<Directory>({ count: 0, results: [] });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [designations, setDesignations] = useState<Option[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [employees, profile, departmentResponse, designationResponse] =
        await Promise.all([
          apiFetch(
            `/hr/employees?page_size=100&search=${encodeURIComponent(search)}`,
          ),
          apiFetch("/auth/me"),
          apiFetch("/hr/departments?active=true"),
          apiFetch("/hr/designations?active=true"),
        ]);
      const body = await employees.json();
      if (!employees.ok)
        throw new Error(
          body.detail || body.error || "Could not load employee directory.",
        );
      setData(body);
      if (departmentResponse.ok)
        setDepartments(await departmentResponse.json());
      if (designationResponse.ok)
        setDesignations(await designationResponse.json());
      if (profile.ok) {
        const user = await profile.json();
        setCanEdit(["OWNER", "HR"].includes(user.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load employee directory.",
      );
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const body: Record<string, FormDataEntryValue | null> = Object.fromEntries(
      form.entries(),
    );
    body.department_id = body.department_id || null;
    body.designation_id = body.designation_id || null;
    try {
      const response = await apiFetch("/hr/employees", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || JSON.stringify(result),
        );
      setCreating(false);
      event.currentTarget.reset();
      setMessage(t("Employee profile created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create employee.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Employee directory"
        description="Find and manage employee profiles in your workspace."
        metrics={[
          { label: "Employees", value: data.count, icon: Users },
          {
            label: "Active on this page",
            value: data.results.filter((row) => row.status === "ACTIVE").length,
            icon: UserRound,
          },
          {
            label: "Departments on this page",
            value: new Set(
              data.results.map((row) => row.department).filter(Boolean),
            ).size,
            icon: Building2,
          },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs value={creating ? "create" : "records"} onChange={(value) => {
        if (value === "feature-assignments") router.push("/hr/feature-assignments");
        else setCreating(value === "create");
      }} items={[
        { id: "records", label: "Employee directory", icon: Users },
        ...(canEdit ? [
        { id: "create" as const, label: "Add employee", icon: UserRound },
        { id: "feature-assignments" as const, label: "Feature Assignments", icon: Settings },
      ] : []),
      ]} />
      {!creating && <div className="mt-5 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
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
          {t("{value1} employees", { value1: data.count })}
        </span>
      </div>}
      {creating && canEdit && (
        <form
          onSubmit={(event) => void createEmployee(event)}
          className="mt-4 grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:grid-cols-2 xl:grid-cols-4"
        >
          <label className="text-xs font-semibold text-slate-600">
            {t("First name")}
            <input
              name="first_name"
              required
              maxLength={100}
              className={`${field} mt-1.5`}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Last name")}
            <input
              name="last_name"
              maxLength={100}
              className={`${field} mt-1.5`}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Employee code")}
            <input
              name="employee_code"
              maxLength={40}
              className={`${field} mt-1.5`}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Work email")}
            <input
              name="work_email"
              type="email"
              maxLength={254}
              className={`${field} mt-1.5`}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Phone")}
            <input name="phone" maxLength={32} className={`${field} mt-1.5`} />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Department")}
            <select
              name="department_id"
              defaultValue=""
              className={`${field} mt-1.5`}
            >
              <option value="">{t("Select department")}</option>
              {departments.map((value) => (
                <option key={value.id} value={value.id}>
                  {value.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Designation")}
            <select
              name="designation_id"
              defaultValue=""
              className={`${field} mt-1.5`}
            >
              <option value="">{t("Select designation")}</option>
              {designations.map((value) => (
                <option key={value.id} value={value.id}>
                  {value.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            {t("Joining date")}
            <input
              name="joining_date"
              type="date"
              className={`${field} mt-1.5`}
            />
          </label>
          <div className="sm:col-span-2 xl:col-span-4">
            <button
              disabled={saving}
              className="rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? t("Saving…") : t("Save employee")}
            </button>
          </div>
        </form>
      )}
      {!creating && <section
        className="mt-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card"
        aria-label={t("Employee list")}
      >
        <div className="border-b border-slate-200 px-5 py-4">
          <HRPanelHeading
            title="Employee list"
            description="Open a profile to view employee details."
            icon={Users}
          />
        </div>
        {loading ? (
          <ContentSkeleton variant="table" label={t("Loading employees")} />
        ) : data.results.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  {[
                    "Employee",
                    "Department",
                    "Designation",
                    "Status",
                    "Joining date",
                  ].map((label) => (
                    <th key={label} className="px-5 py-3 font-semibold">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.results.map((employee) => (
                  <tr
                    key={employee.id}
                    className="border-t border-slate-200 hover:bg-slate-50"
                  >
                    <td className="px-5 py-3">
                      <Link
                        className="font-semibold text-forest hover:underline"
                        href={`/hr/employees/${employee.id}`}
                      >
                        {employee.full_name}
                      </Link>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {employee.employee_code || employee.work_email}
                      </span>
                    </td>
                    <td className="px-5 py-3">{employee.department || "—"}</td>
                    <td className="px-5 py-3">{employee.designation || "—"}</td>
                    <td className="px-5 py-3">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800">
                        {t(employee.status.replaceAll("_", " "))}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {employee.joining_date || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center">
            <h2 className="font-semibold">{t("No employee profiles yet")}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {t(
                "Add your first employee profile to start building the People & HR directory.",
              )}
            </p>
          </div>
        )}
      </section>}
    </main>
  );
}
