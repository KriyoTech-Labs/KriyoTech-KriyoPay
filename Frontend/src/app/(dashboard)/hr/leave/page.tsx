"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Clock, CheckCircle2, Wallet } from "lucide-react";
import { HRWorkspaceHeader, hrField as field } from "@/components/hr-workspace";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { ContentSkeleton } from "@/components/content-skeleton";
import { apiFetch } from "@/lib/api";

type LeaveType = {
  id: string;
  name: string;
  description: string;
  is_paid: boolean;
  annual_allowance_days: string | null;
  monthly_accrual_days: string | null;
  carry_forward_limit_days: string | null;
  is_active: boolean;
};
type LeaveBalance = {
  id: string;
  employee: string;
  employee_name: string;
  leave_type_name: string;
  is_paid: boolean;
  year: number;
  granted_days: string;
  used_days: string;
  available_days: string;
};
type Employee = {
  id: string;
  full_name: string;
  employee_code: string;
  status: string;
};
type LeaveRequest = {
  id: string;
  employee_id: string;
  employee_name: string;
  leave_type_id: string;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  can_decide: boolean;
  can_cancel: boolean;
};
type CompOffRequest = {
  id: string;
  employee_id: string;
  employee_name: string;
  worked_date: string;
  reason: string;
  status: string;
  can_decide: boolean;
  can_cancel: boolean;
};
type Directory<T> = { count: number; results: T[] };

export default function HRLeavePage() {
  const { t } = useLanguage();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [requests, setRequests] = useState<Directory<LeaveRequest>>({
    count: 0,
    results: [],
  });
  const [compOffRequests, setCompOffRequests] = useState<
    Directory<CompOffRequest>
  >({ count: 0, results: [] });
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [
        typeResponse,
        requestResponse,
        balanceResponse,
        compOffResponse,
        profileResponse,
      ] = await Promise.all([
        apiFetch("/hr/leave/types"),
        apiFetch("/hr/leave/requests"),
        apiFetch("/hr/leave/balances"),
        apiFetch("/hr/leave/comp-off"),
        apiFetch("/auth/me"),
      ]);
      const [typeBody, requestBody, balanceBody, compOffBody] =
        await Promise.all([
          typeResponse.json(),
          requestResponse.json(),
          balanceResponse.json(),
          compOffResponse.json(),
        ]);
      if (
        !typeResponse.ok ||
        !requestResponse.ok ||
        !balanceResponse.ok ||
        !compOffResponse.ok
      )
        throw new Error(
          "Could not load leave requests, balances, and leave types.",
        );
      setTypes(typeBody);
      setRequests(requestBody);
      setBalances(balanceBody);
      setCompOffRequests(compOffBody);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        const allowed = ["OWNER", "HR"].includes(profile.role);
        setCanManage(allowed);
        if (allowed) {
          const employeeResponse = await apiFetch(
            "/hr/employees?page_size=100&status=ACTIVE",
          );
          const employeeBody = await employeeResponse.json();
          if (!employeeResponse.ok)
            throw new Error(
              employeeBody.detail ||
                employeeBody.error ||
                "Could not load employees for leave balances.",
            );
          const pageCount = Math.ceil(
            employeeBody.count / employeeBody.page_size,
          );
          const laterPages = await Promise.all(
            Array.from(
              { length: Math.max(pageCount - 1, 0) },
              async (_, index) => {
                const response = await apiFetch(
                  `/hr/employees?page=${index + 2}&page_size=100&status=ACTIVE`,
                );
                const body = await response.json();
                if (!response.ok)
                  throw new Error(
                    body.detail ||
                      body.error ||
                      "Could not load employees for leave balances.",
                  );
                return body.results as Employee[];
              },
            ),
          );
          setEmployees([
            ...(employeeBody.results as Employee[]),
            ...laterPages.flat(),
          ]);
        } else setEmployees([]);
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load leave requests.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/leave/requests", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Leave request submitted for review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit leave request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/leave/types", {
        method: "POST",
        body: JSON.stringify({
          name: values.get("name"),
          description: values.get("description"),
          is_paid: values.get("is_paid") === "on",
          annual_allowance_days: values.get("annual_allowance_days") || null,
          monthly_accrual_days: values.get("monthly_accrual_days") || null,
          carry_forward_limit_days:
            values.get("carry_forward_limit_days") || null,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Leave type added."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not add leave type.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleType(type: LeaveType) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/leave/types/${type.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !type.is_active }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update leave type.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function grantBalance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/leave/balances", {
        method: "PUT",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(t("Leave balance saved. Used days were preserved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save leave balance.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitCompOff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/leave/comp-off", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values.entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(t("Comp-off request submitted for review."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not submit comp-off request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function actOnCompOff(
    request: CompOffRequest,
    action: "APPROVE" | "REJECT" | "CANCEL",
  ) {
    setBusy(true);
    setMessage("");
    try {
      const suffix = action === "CANCEL" ? "cancel" : "decision";
      const response = await apiFetch(
        `/hr/leave/comp-off/${request.id}/${suffix}`,
        {
          method: "POST",
          body: JSON.stringify(action === "CANCEL" ? {} : { action }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(
        t(
          action === "CANCEL"
            ? "Comp-off request cancelled."
            : `Comp-off request ${action.toLowerCase()}D.`,
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update comp-off request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function actOnRequest(
    request: LeaveRequest,
    action: "APPROVE" | "REJECT" | "CANCEL",
  ) {
    setBusy(true);
    setMessage("");
    try {
      const suffix = action === "CANCEL" ? "cancel" : "decision";
      const response = await apiFetch(
        `/hr/leave/requests/${request.id}/${suffix}`,
        {
          method: "POST",
          body:
            action === "CANCEL"
              ? JSON.stringify({})
              : JSON.stringify({ action }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setMessage(
        t(
          action === "CANCEL"
            ? "Leave request cancelled."
            : `Leave request ${action.toLowerCase()}D.`,
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update leave request.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [tab, setTab] = useState<"requests" | "comp" | "balances" | "types">(
    "requests",
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRWorkspaceHeader
        title="Leave & approvals"
        description="Submit leave and comp-off requests, review decisions, and manage balances."
        metrics={[
          {
            label: "Leave requests",
            value: requests.count,
            icon: CalendarDays,
          },
          {
            label: "Pending on this page",
            value: requests.results.filter((row) => row.status === "PENDING")
              .length,
            icon: Clock,
          },
          {
            label: "Approved on this page",
            value: requests.results.filter((row) => row.status === "APPROVED")
              .length,
            icon: CheckCircle2,
          },
          { label: "Leave balances", value: balances.length, icon: Wallet },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <nav
        aria-label={t("Leave sections")}
        className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5"
      >
        {(
          [
            { id: "requests", label: "Leave requests" },
            { id: "comp", label: "Comp-off" },
            { id: "balances", label: "Balances" },
            ...(canManage
              ? [{ id: "types", label: "Leave types" } as const]
              : []),
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={
              "min-h-10 shrink-0 rounded-xl px-4 text-sm font-semibold " +
              (tab === item.id
                ? "bg-[#155a45] text-white"
                : "text-slate-600 hover:bg-slate-100")
            }
          >
            {t(item.label)}
          </button>
        ))}
      </nav>
      {loading ? (
        <div className="mt-5">
          <ContentSkeleton
            variant="table"
            label={t("Loading leave requests")}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-4">
            {tab === "requests" && (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-900">
                  {t("Request leave")}
                </h2>
                <form
                  onSubmit={(event) => void submitRequest(event)}
                  className="mt-3 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Leave type")}
                    <select
                      name="leave_type_id"
                      required
                      className={`${field} mt-1.5`}
                    >
                      <option value="">{t("Select a leave type")}</option>
                      {types
                        .filter((item) => item.is_active)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                            {item.is_paid
                              ? ` · ${t("Paid")}`
                              : ` · ${t("Unpaid")}`}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Start date")}
                    <input
                      name="start_date"
                      type="date"
                      required
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("End date")}
                    <input
                      name="end_date"
                      type="date"
                      required
                      className={`${field} mt-1.5`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Reason (optional)")}
                    <textarea
                      name="reason"
                      maxLength={1000}
                      rows={3}
                      className={`${field} mt-1.5 py-2`}
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button
                      disabled={busy || !types.some((item) => item.is_active)}
                      className="rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {busy ? t("Submitting…") : t("Submit request")}
                    </button>
                  </div>
                </form>
              </section>
            )}
            {canManage && tab === "types" && (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-900">
                  {t("Leave types")}
                </h2>
                <form
                  onSubmit={(event) => void createType(event)}
                  className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <input
                    name="name"
                    required
                    maxLength={80}
                    aria-label={t("Leave type name")}
                    placeholder={t("Leave type name")}
                    className={field}
                  />
                  <input
                    name="annual_allowance_days"
                    type="number"
                    min="0"
                    step="0.5"
                    aria-label={t(
                      "Annual paid leave allowance (optional; choose instead of accrual)",
                    )}
                    placeholder={t("Annual paid leave allowance (optional)")}
                    className={`${field} sm:col-span-2`}
                  />
                  <input
                    name="monthly_accrual_days"
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={t(
                      "Days accrued per completed month (optional)",
                    )}
                    placeholder={t(
                      "Days accrued per completed month (optional)",
                    )}
                    className={`${field} sm:col-span-2`}
                  />
                  <input
                    name="carry_forward_limit_days"
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={t(
                      "Carry-forward cap (requires monthly accrual)",
                    )}
                    placeholder={t(
                      "Carry-forward cap (requires monthly accrual)",
                    )}
                    className={`${field} sm:col-span-2`}
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="is_paid" defaultChecked />
                    {t("Paid leave")}
                  </label>
                  <input
                    name="description"
                    maxLength={255}
                    aria-label={t("Description")}
                    placeholder={t("Description (optional)")}
                    className={`${field} sm:col-span-2`}
                  />
                  <button
                    disabled={busy}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-forest sm:col-span-2"
                  >
                    {t("Add leave type")}
                  </button>
                </form>
                <ul className="mt-3 divide-y divide-line">
                  {types.map((type) => (
                    <li
                      key={type.id}
                      className="flex items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span>
                        {type.name}{" "}
                        <span className="text-xs text-slate-500">
                          · {t(type.is_paid ? "Paid" : "Unpaid")}
                          {type.annual_allowance_days
                            ? ` · ${type.annual_allowance_days} ${t("days/year")}`
                            : ""}
                          {type.monthly_accrual_days
                            ? ` · ${type.monthly_accrual_days} ${t("days/month accrual")}`
                            : ""}
                          {type.carry_forward_limit_days
                            ? ` · ${t("carry cap")} ${type.carry_forward_limit_days}`
                            : ""}
                          {type.is_active ? "" : ` · ${t("Inactive")}`}
                        </span>
                      </span>
                      <button
                        disabled={busy}
                        type="button"
                        onClick={() => void toggleType(type)}
                        className="text-xs font-semibold text-forest"
                      >
                        {t(type.is_active ? "Deactivate" : "Reactivate")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          {tab === "comp" && (
            <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                {t("Comp-off requests")}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  "Request review for a date you worked outside your normal schedule. Approval records the decision; it does not add leave days or change payroll.",
                )}
              </p>
              <form
                onSubmit={(event) => void submitCompOff(event)}
                className="mt-3 grid gap-3 sm:grid-cols-[minmax(160px,0.6fr)_minmax(220px,1fr)_auto]"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Worked date")}
                  <input
                    className={`${field} mt-1`}
                    type="date"
                    name="worked_date"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Reason (optional)")}
                  <input
                    className={`${field} mt-1`}
                    name="reason"
                    maxLength={1000}
                  />
                </label>
                <button
                  disabled={busy}
                  className="self-end rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {t("Submit comp-off request")}
                </button>
              </form>
              {compOffRequests.results.length > 0 && (
                <div className="mt-3 divide-y divide-line border-t border-slate-200">
                  {compOffRequests.results.map((request) => (
                    <article
                      key={request.id}
                      className="flex flex-wrap items-start justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold">
                          {request.employee_name} · {request.worked_date} ·{" "}
                          {t(request.status)}
                        </p>
                        {request.reason && (
                          <p className="mt-1 text-xs text-slate-500">
                            {request.reason}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {request.can_decide && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void actOnCompOff(request, "APPROVE")
                              }
                              className="rounded-lg bg-[#155a45] px-3 py-2 text-xs font-semibold text-white"
                            >
                              {t("Approve")}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void actOnCompOff(request, "REJECT")
                              }
                              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                            >
                              {t("Reject")}
                            </button>
                          </>
                        )}
                        {request.can_cancel && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void actOnCompOff(request, "CANCEL")}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                          >
                            {t("Cancel request")}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {canManage && tab === "balances" && (
            <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="font-bold">{t("Allocate leave balance")}</h2>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  "Set the employee’s annual grant. The system keeps already-used days and rejects a grant below usage.",
                )}
              </p>
              <form
                onSubmit={(event) => void grantBalance(event)}
                className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Employee")}
                  <select
                    className={`${field} mt-1`}
                    name="employee_id"
                    required
                    defaultValue=""
                  >
                    <option value="">{t("Select employee")}</option>
                    {employees.map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.full_name}
                        {employee.employee_code
                          ? ` · ${employee.employee_code}`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Leave type")}
                  <select
                    className={`${field} mt-1`}
                    name="leave_type_id"
                    required
                    defaultValue=""
                  >
                    <option value="">{t("Select leave type")}</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Year")}
                  <input
                    className={`${field} mt-1`}
                    type="number"
                    name="year"
                    min="1900"
                    max="2200"
                    defaultValue={new Date().getFullYear()}
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Granted days")}
                  <input
                    className={`${field} mt-1`}
                    type="number"
                    name="granted_days"
                    min="0"
                    step="0.01"
                    required
                  />
                </label>
                <button
                  disabled={busy || !employees.length || !types.length}
                  className="w-fit rounded-lg bg-[#155a45] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {t("Save balance")}
                </button>
              </form>
            </section>
          )}
          {tab === "balances" && (
            <section className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">
                {t(canManage ? "Leave balances" : "Your leave balances")}
              </h2>
              {!balances.length && (
                <p className="mt-3 rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No leave balances found.")}
                </p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {balances.map((balance) => (
                  <article
                    key={balance.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <p className="text-sm font-semibold">
                      {canManage ? `${balance.employee_name} · ` : ""}
                      {balance.leave_type_name} · {balance.year}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {balance.is_paid ? t("Paid") : t("Unpaid")}
                    </p>
                    <p className="mt-2 text-sm">
                      {t("Available")}:{" "}
                      <strong>
                        {Number(balance.available_days).toFixed(2)}
                      </strong>{" "}
                      / {Number(balance.granted_days).toFixed(2)} {t("days")}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}
          {tab === "requests" && (
            <section
              className="mt-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card"
              aria-label={t("Leave requests")}
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h2 className="font-bold">{t("Leave requests")}</h2>
                <span className="text-xs text-slate-500">
                  {requests.count} {t("requests")}
                </span>
              </div>
              {requests.results.length ? (
                <div className="divide-y divide-line">
                  {requests.results.map((request) => (
                    <article
                      key={request.id}
                      className="flex flex-wrap items-start justify-between gap-3 p-4"
                    >
                      <div className="min-w-[220px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">
                            {request.employee_name} · {request.leave_type_name}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                            {t(request.status)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">
                          {request.start_date} – {request.end_date}
                        </p>
                        {request.reason && (
                          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">
                            {request.reason}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {request.can_decide && (
                          <>
                            <button
                              disabled={busy}
                              onClick={() =>
                                void actOnRequest(request, "APPROVE")
                              }
                              className="rounded-lg bg-[#155a45] px-3 py-2 text-xs font-semibold text-white"
                            >
                              {t("Approve")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() =>
                                void actOnRequest(request, "REJECT")
                              }
                              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                            >
                              {t("Reject")}
                            </button>
                          </>
                        )}
                        {request.can_cancel && (
                          <button
                            disabled={busy}
                            onClick={() => void actOnRequest(request, "CANCEL")}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                          >
                            {t("Cancel request")}
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="p-8 text-center text-sm text-slate-500">
                  {t("No leave requests yet.")}
                </p>
              )}
            </section>
          )}
        </>
      )}
      <p className="mt-4 text-xs text-slate-500">
        {t(
          "Leave requests use full date periods. HR or workspace owners manage annual grants; approvals deduct paid days. Monthly accrual and carry-forward settings are policy metadata only: automatic grant processing, eligibility/proration, holidays, and half-day calculations are not configured.",
        )}
      </p>
    </main>
  );
}
