"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { ContentSkeleton } from "@/components/content-skeleton";
import { apiFetch } from "@/lib/api";

type Employee = {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  work_email: string;
  phone: string;
  department: string;
  designation: string;
  department_id: string | null;
  designation_id: string | null;
  joining_date: string | null;
  status: string;
};
type Option = { id: string; name: string; is_active: boolean };
const field =
  "min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HREmployeeProfilePage() {
  const { t } = useLanguage();
  const params = useParams<{ employeeId: string }>();
  const employeeId = params?.employeeId ?? "";
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [designations, setDesignations] = useState<Option[]>([]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [response, profile, departmentResponse, designationResponse] =
        await Promise.all([
          apiFetch(`/hr/employees/${employeeId}`),
          apiFetch("/auth/me"),
          apiFetch("/hr/departments"),
          apiFetch("/hr/designations"),
        ]);
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load employee profile.",
        );
      setEmployee(body);
      if (profile.ok) {
        const user = await profile.json();
        setCanEdit(["OWNER", "HR"].includes(user.role));
      }
      if (departmentResponse.ok)
        setDepartments(await departmentResponse.json());
      if (designationResponse.ok)
        setDesignations(await designationResponse.json());
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load employee profile.",
      );
    } finally {
      setLoading(false);
    }
  }, [employeeId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const body: Record<string, FormDataEntryValue | null> = Object.fromEntries(
      form.entries(),
    );
    for (const fieldName of ["department_id", "designation_id"]) {
      if (body[fieldName] === "__legacy__") delete body[fieldName];
      else body[fieldName] = body[fieldName] || null;
    }
    try {
      const response = await apiFetch(`/hr/employees/${employee.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.detail || result.error || JSON.stringify(result),
        );
      setEmployee(result);
      setMessage(t("Employee profile updated."));
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save employee profile.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="w-full min-w-0 px-5 py-8 md:px-8">
      <div className="mb-3">
        <Link
          href="/hr/employees"
          className="text-xs font-semibold text-forest hover:underline"
        >
          {t("← Employee directory")}
        </Link>
      </div>
      {message && (
        <div className="mb-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading employee profile")}
        />
      ) : employee ? (
        <>
          <EnterpriseHeading
            title={`${employee.first_name} ${employee.last_name}`.trim()}
            description={t("Employee profile · {value1}", {
              value1:
                employee.employee_code || employee.work_email || employee.id,
            })}
          />
          <form
            onSubmit={(event) => void save(event)}
            className="mt-5 grid gap-4 rounded-xl border border-line bg-white p-5 shadow-card sm:grid-cols-2 xl:grid-cols-3"
          >
            {(
              [
                ["first_name", "First name"],
                ["last_name", "Last name"],
                ["employee_code", "Employee code"],
                ["work_email", "Work email"],
                ["phone", "Phone"],
                ["joining_date", "Joining date"],
              ] as const
            ).map(([name, label]) => (
              <label
                key={name}
                className="text-xs font-semibold text-slate-600"
              >
                {t(label)}
                <input
                  name={name}
                  type={
                    name === "joining_date"
                      ? "date"
                      : name === "work_email"
                        ? "email"
                        : "text"
                  }
                  defaultValue={employee[name] || ""}
                  readOnly={!canEdit}
                  className={`${field} mt-1.5 read-only:bg-slate-50`}
                />
              </label>
            ))}
            <label className="text-xs font-semibold text-slate-600">
              {t("Department")}
              <select
                name="department_id"
                defaultValue={
                  employee.department_id ||
                  (employee.department ? "__legacy__" : "")
                }
                disabled={!canEdit}
                className={`${field} mt-1.5`}
              >
                <option value="">{t("No department")}</option>
                {employee.department && !employee.department_id && (
                  <option value="__legacy__" disabled>
                    {t("Unlinked legacy value: {value1}", {
                      value1: employee.department,
                    })}
                  </option>
                )}
                {departments.map((value) => (
                  <option
                    key={value.id}
                    value={value.id}
                    disabled={!value.is_active}
                  >
                    {value.name}
                    {value.is_active ? "" : ` · ${t("Inactive")}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              {t("Designation")}
              <select
                name="designation_id"
                defaultValue={
                  employee.designation_id ||
                  (employee.designation ? "__legacy__" : "")
                }
                disabled={!canEdit}
                className={`${field} mt-1.5`}
              >
                <option value="">{t("No designation")}</option>
                {employee.designation && !employee.designation_id && (
                  <option value="__legacy__" disabled>
                    {t("Unlinked legacy value: {value1}", {
                      value1: employee.designation,
                    })}
                  </option>
                )}
                {designations.map((value) => (
                  <option
                    key={value.id}
                    value={value.id}
                    disabled={!value.is_active}
                  >
                    {value.name}
                    {value.is_active ? "" : ` · ${t("Inactive")}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              {t("Employment status")}
              <select
                name="status"
                defaultValue={employee.status}
                disabled={!canEdit}
                className={`${field} mt-1.5`}
              >
                <option value="ACTIVE">{t("Active")}</option>
                <option value="ON_LEAVE">{t("On leave")}</option>
                <option value="INACTIVE">{t("Inactive")}</option>
              </select>
            </label>
            {canEdit && (
              <div className="sm:col-span-2 xl:col-span-3">
                <button
                  disabled={busy}
                  className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {busy ? t("Saving…") : t("Save changes")}
                </button>
              </div>
            )}
          </form>
          <p className="mt-3 text-xs text-slate-500">
            {t(
              "This first release stores core directory fields only. Sensitive statutory, banking, payroll, and document workflows are not included in this profile yet.",
            )}
          </p>
        </>
      ) : (
        <div className="rounded-xl border border-line bg-white p-8 text-center">
          <h2 className="font-semibold">{t("Employee not found")}</h2>
          <Link
            href="/hr/employees"
            className="mt-3 inline-block text-sm font-semibold text-forest hover:underline"
          >
            {t("Return to directory")}
          </Link>
        </div>
      )}
    </main>
  );
}
