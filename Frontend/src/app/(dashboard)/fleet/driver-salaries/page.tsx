"use client";
import { usePathname } from "next/navigation";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage, translateLabel } from "@/components/language-provider";
import { applyFieldErrors } from "@/components/form-validation";
import { CollectionExplorer } from "@/components/collection-explorer";
import { EmptyState } from "@/components/empty-state";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { PageSkeleton } from "@/components/content-skeleton";
import {
  UiArticle,
  UiBox,
  UiButton,
  UiForm,
  UiH2,
  UiH3,
  UiH4,
  UiInput,
  UiLabel,
  UiMain,
  UiSection,
  UiSelect,
  UiSpan,
  UiStrong,
  UiText,
} from "@/components/product-ui";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { useDialogs } from "@/components/dialogs";
import { useListPagination } from "@/components/list-pagination";
import {
  FormEvent,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { apiFetch } from "@/lib/api";
import { LiveData } from "@/components/live-data";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import {
  apiError,
  decimalAmount,
  formatMoney,
  minorUnits,
} from "@/lib/finance";
const salaryLabels: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Awaiting approval",
  APPROVED: "Approved",
  PARTIALLY_PAID: "Partly paid",
  PAID: "Paid",
  SETTLED: "Settled",
};
const salaryTools = {
  draft: "Create salary draft",
  policy: "Pay policies",
  earnings: "Approved trip earnings",
  advance: "Driver advances",
} as const;
type Driver = {
  id: string;
  name: string;
  status: string;
};
type Payment = {
  id: string;
  amount: string;
  payment_date: string;
  payment_reference: string;
  notes: string;
};
type Adjustment = {
  id: string;
  kind: "DEDUCTION" | "PAYMENT_REVERSAL";
  category: string;
  amount: string;
  reason: string;
  adjustment_date: string;
  status: string;
  submitted_by_current_user?: boolean;
  review_note: string;
  original_payment_id: string | null;
  evidence_filename: string;
};
type Salary = {
  id: string;
  driver: Driver;
  period_start: string;
  settlement_number: number;
  salary_amount: string;
  trip_earnings_amount: string;
  driver_expense_reimbursement_amount: string;
  driver_expense_reimbursements: {
    id: string;
    category: string;
    description: string;
    amount: string;
    trip_number: string;
    receipt: string | null;
  }[];
  gross_earnings_amount: string;
  deductions: string;
  adjustments: Adjustment[];
  advance_recovered_amount: string;
  net_payable_amount: string;
  paid_amount: string;
  remaining_amount: string;
  status: string;
  submitted_by_name: string;
  submitted_at: string | null;
  submitted_by_current_user?: boolean;
  approved_by_name: string;
  approved_at: string | null;
  review_note: string;
  notes: string;
  payments: Payment[];
};
type Advance = {
  id: string;
  driver: Driver;
  amount: string;
  recovered_amount: string;
  outstanding_amount: string;
  status: string;
  given_date: string;
  reference: string;
  notes: string;
  recoveries: {
    id: string;
    amount: string;
    period_start: string;
  }[];
};
type PayPolicy = {
  id: string;
  driver: Driver;
  basis: "MONTHLY" | "PER_TRIP" | "PER_KILOMETRE";
  rate: string;
  effective_from: string;
  effective_to: string | null;
};
type TripEarning = {
  id: string;
  driver: Driver;
  trip: {
    id: string;
    trip_number: string;
  };
  trip_date: string;
  basis: string;
  units: string;
  rate: string;
  amount: string;
  included_in_settlement: boolean;
  settlement_status: string;
};
const input =
  "rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-forest";
const money = formatMoney;
const statusTone: Record<string, StatusTone> = {
  DRAFT: "neutral",
  SUBMITTED: "warning",
  APPROVED: "information",
  PARTIALLY_PAID: "information",
  PAID: "success",
  SETTLED: "success",
};
const calendarDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const currentPeriod = () => calendarDate().slice(0, 7);
const isPeriod = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

async function fetchList<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const response = await apiFetch(path, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data))
    throw new Error(apiError(data, "Could not load the requested records."));
  return data;
}

export default function DriverSalarySettlementPage() {
  const { t } = useLanguage();
  const { confirm, input } = useDialogs();
  const pathname = usePathname();
  const advancesRoute = pathname === "/fleet/driver-advances";
  const access = useContext(WorkspaceAccessContext);
  const writable = access?.workspace_writable !== false;
  const canPay = writable && ["OWNER", "FINANCE"].includes(access?.role || "");
  const canManage = canPay || (writable && access?.role === "FLEET");
  const canReview =
    writable && ["OWNER", "FINANCE", "APPROVER"].includes(access?.role || "");
  const canExport = ["OWNER", "FINANCE", "AUDITOR", "FLEET"].includes(
    access?.role || "",
  );
  const [initialLoading, setInitialLoading] = useState(true);
  const [periodLoading, setPeriodLoading] = useState(false);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [records, setRecords] = useState<Salary[]>([]);
  const [salaryFilter, setSalaryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState(() =>
    advancesRoute ? "" : currentPeriod(),
  );
  const [ready, setReady] = useState(false);
  const [ledgerError, setLedgerError] = useState("");
  const [supportErrors, setSupportErrors] = useState<string[]>([]);
  const [issues, setIssues] = useState<
    { driver_id: string; driver: string; reason: string }[]
  >([]);
  const [tool, setTool] = useState<keyof typeof salaryTools | null>(
    advancesRoute ? "advance" : null,
  );
  const [paymentRecordId, setPaymentRecordId] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [policies, setPolicies] = useState<PayPolicy[]>([]);
  const [earnings, setEarnings] = useState<TripEarning[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState("");
  const keys = useRef(new WeakMap<HTMLFormElement, string>());
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("period");
    if (requested === "all") setPeriod("");
    else if (requested && isPeriod(requested)) setPeriod(requested);
    setReady(true);
  }, []);
  const refresh = useCallback(async () => {
    if (!ready) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const request = <T,>(path: string) => fetchList<T>(path, controller.signal);
    const ledger = request<Salary>(
      `/fleet/driver-salaries${period ? `?period=${encodeURIComponent(period)}` : ""}`,
    )
      .then((items) => {
        if (!controller.signal.aborted) {
          setRecords(items);
          setLedgerError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLedgerError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitialLoading(false);
          setPeriodLoading(false);
        }
      });
    const failed: string[] = [];
    async function read<T>(
      path: string,
      name: string,
      update: (items: T[]) => void,
    ) {
      try {
        const items = await request<T>(path);
        if (!controller.signal.aborted) update(items);
      } catch {
        if (!controller.signal.aborted) failed.push(name);
      }
    }
    await Promise.all([
      ledger,
      read("/fleet/drivers", "Driver directory", setDrivers),
      read("/fleet/driver-advances", "Driver advances", setAdvances),
      read("/fleet/driver-pay-policies", "Pay policies", setPolicies),
      read("/fleet/driver-earnings", "Approved trip earnings", setEarnings),
    ]);
    if (!controller.signal.aborted) setSupportErrors(failed);
  }, [period, ready]);
  useEffect(() => {
    void refresh();
    return () => activeRequest.current?.abort();
  }, [refresh]);

  function choosePeriod(value: string) {
    if (value && !isPeriod(value)) return;
    if (value === period) return;
    activeRequest.current?.abort();
    setPeriodLoading(true);
    setRecords([]);
    setLedgerError("");
    setEditing("");
    setIssues([]);
    setPaymentRecordId("");
    setPeriod(value);
    const url = new URL(window.location.href);
    url.searchParams.set("period", value || "all");
    window.history.replaceState(window.history.state, "", url);
  }
  async function createRecord(event: FormEvent<HTMLFormElement>) {
    try {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      const month = String(data.period_month || "");
      const period_start = month ? `${month}-01` : "";
      setBusy("create");
      setMessage("");
      const payload: Record<string, unknown> = {
        driver_id: data.driver_id,
        period_start,
        notes: data.notes,
      };
      if (data.salary_amount) payload.salary_amount = data.salary_amount;
      const response = await apiFetch("/fleet/driver-salaries", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) applyFieldErrors(form, result);
      if (!response.ok)
        setMessage(
          typeof result?.error === "string"
            ? result.error
            : "Could not create the salary record.",
        );
      else {
        form.reset();
        setMessage(
          "Salary entry saved as a draft. Submit it for independent review before payment.",
        );
        setTool(null);
        if (period && month !== period) {
          choosePeriod(month);
          return;
        }
      }
      await refresh();
      setBusy("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete this action. Refresh data before retrying.",
      );
    } finally {
      setBusy("");
    }
  }
  async function createAdvance(event: FormEvent<HTMLFormElement>) {
    try {
      event.preventDefault();
      const form = event.currentTarget;
      const key = keys.current.get(form) || crypto.randomUUID();
      keys.current.set(form, key);
      const data = Object.fromEntries(new FormData(form).entries());
      setBusy("advance");
      setMessage("");
      const response = await apiFetch("/fleet/driver-advances", {
        method: "POST",
        body: JSON.stringify({ ...data, idempotency_key: key }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) applyFieldErrors(form, result);
      if (!response.ok)
        setMessage(
          typeof result?.error === "string"
            ? result.error
            : "Could not record the driver advance.",
        );
      else {
        form.reset();
        keys.current.delete(form);
        setMessage(
          "Driver advance recorded. It remains outstanding until allocated to an approved salary settlement.",
        );
      }
      await refresh();
      setBusy("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete this action. Refresh data before retrying.",
      );
    } finally {
      setBusy("");
    }
  }
  async function createPolicy(event: FormEvent<HTMLFormElement>) {
    try {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      if (!data.effective_to) delete data.effective_to;
      setBusy("policy");
      setMessage("");
      const response = await apiFetch("/fleet/driver-pay-policies", {
        method: "POST",
        body: JSON.stringify(data),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) applyFieldErrors(form, result);
      if (!response.ok)
        setMessage(
          result?.non_field_errors?.[0] ||
            result?.error ||
            "Could not save this pay policy.",
        );
      else {
        form.reset();
        setMessage(
          "Effective-dated driver pay policy saved. Approved eligible trips will accrue earnings using its saved rate.",
        );
      }
      await refresh();
      setBusy("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete this action. Refresh data before retrying.",
      );
    } finally {
      setBusy("");
    }
  }
  async function closePolicy(policy: PayPolicy) {
    if (!canManage || busy) return;
    const end = await input(
      "Last date this pay rate applies (YYYY-MM-DD)",
      calendarDate(),
    );
    if (end === null) return;
    setBusy(policy.id);
    setMessage("");
    try {
      const response = await apiFetch(
        `/fleet/driver-pay-policies/${policy.id}`,
        { method: "PATCH", body: JSON.stringify({ effective_to: end }) },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          apiError(result, "Could not close this policy period."),
        );
      setMessage(
        "Policy period closed. Add the replacement rate with a start date after this one.",
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not close this policy period.",
      );
    } finally {
      setBusy("");
    }
  }
  async function recoverAdvance(
    event: FormEvent<HTMLFormElement>,
    advance: Advance,
  ) {
    event.preventDefault();
    if (!canManage || busy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const settlement = records.find(
      (record) =>
        record.id === data.salary_record_id &&
        record.driver.id === advance.driver.id,
    );
    if (!settlement || !payable(settlement)) {
      setMessage("Choose an approved salary settlement with an open balance.");
      return;
    }
    const amount = String(data.amount || "");
    if (
      !/^\d+(\.\d{1,2})?$/.test(amount) ||
      minorUnits(amount) <= 0n ||
      minorUnits(amount) > minorUnits(settlement.remaining_amount)
    ) {
      setMessage(
        "Enter a recovery amount within the selected salary’s remaining balance.",
      );
      return;
    }
    const key = keys.current.get(form) || crypto.randomUUID();
    keys.current.set(form, key);
    setBusy(advance.id);
    setMessage("");
    try {
      const response = await apiFetch(
        `/fleet/driver-advances/${advance.id}/recoveries`,
        {
          method: "POST",
          body: JSON.stringify({ ...data, idempotency_key: key }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        applyFieldErrors(form, result);
        throw new Error(
          apiError(result, "Could not allocate the advance recovery."),
        );
      }
      form.reset();
      keys.current.delete(form);
      setMessage(
        "Advance recovery allocated to the approved salary settlement.",
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not confirm that the recovery was recorded.",
      );
    } finally {
      setBusy("");
    }
  }
  async function transition(
    record: Salary,
    action: "submit" | "approve" | "reject",
  ) {
    const note =
      action === "reject"
        ? await input("Why does this salary need correction?")
        : "";
    if (action === "reject" && !note?.trim()) return;
    setBusy(record.id);
    setMessage("");
    try {
      const response = await apiFetch(
        `/fleet/driver-salaries/${record.id}/${action}`,
        { method: "POST", body: JSON.stringify(note ? { note } : {}) },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          apiError(result, `Could not ${action} this salary record.`),
        );
      setMessage(
        action === "submit"
          ? "Salary submitted for independent approval."
          : action === "approve"
            ? "Salary approved. Payments can now be recorded."
            : "Salary returned to draft for correction.",
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update the salary record.",
      );
    } finally {
      setBusy("");
    }
  }
  async function updateDraft(
    event: FormEvent<HTMLFormElement>,
    record: Salary,
  ) {
    try {
      event.preventDefault();
      const data = Object.fromEntries(
        new FormData(event.currentTarget).entries(),
      );
      const form = event.currentTarget;
      const month = String(data.period_month || "");
      setBusy(record.id);
      setMessage("");
      const response = await apiFetch(`/fleet/driver-salaries/${record.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          driver_id: data.driver_id,
          period_start: `${month}-01`,
          salary_amount: data.salary_amount,
          notes: data.notes,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) applyFieldErrors(form, result);
      if (!response.ok)
        setMessage(
          typeof result?.error === "string"
            ? result.error
            : "Could not update the salary draft.",
        );
      else {
        setEditing("");
        setMessage("Salary draft updated.");
        if (period && month !== period) {
          choosePeriod(month);
          return;
        }
      }
      await refresh();
      setBusy("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete this action. Refresh data before retrying.",
      );
    } finally {
      setBusy("");
    }
  }
  async function pay(event: FormEvent<HTMLFormElement>, record: Salary) {
    event.preventDefault();
    if (!canPay || busy || !payable(record)) return;
    const form = event.currentTarget;
    const key = keys.current.get(form) || crypto.randomUUID();
    keys.current.set(form, key);
    const data = Object.fromEntries(new FormData(form).entries());
    setBusy(record.id);
    setMessage("");
    setPaymentError("");
    try {
      const response = await apiFetch(
        `/fleet/driver-salaries/${record.id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({ ...data, idempotency_key: key }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        applyFieldErrors(form, result);
        setPaymentError(
          typeof result?.error === "string"
            ? result.error
            : "Could not record this salary payment. Check the form and try again.",
        );
        return;
      }
      keys.current.delete(form);
      setPaymentRecordId("");
      setMessage("Driver payment recorded in the salary ledger.");
      await refresh().catch(() =>
        setMessage(
          "Payment recorded. Refresh the ledger to see the updated balance.",
        ),
      );
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : "Could not confirm that the payment was recorded.",
      );
    } finally {
      setBusy("");
    }
  }
  async function addAdjustment(
    record: Salary,
    kind: "DEDUCTION" | "PAYMENT_REVERSAL",
    payment?: Payment,
  ) {
    if (!canManage || busy) return;
    const amount = (
      await input(
        kind === "DEDUCTION"
          ? "Deduction amount"
          : `Amount to reverse (maximum ${payment?.amount})`,
        kind === "PAYMENT_REVERSAL" ? payment?.amount : "",
      )
    )?.trim();
    if (!amount) return;
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || minorUnits(amount) <= 0n) {
      setMessage("Enter a positive amount with up to two decimal places.");
      return;
    }
    const reason = await input(
      kind === "DEDUCTION"
        ? "Reason for deduction"
        : "Reason for payment correction",
    );
    if (!reason?.trim()) return;
    const category =
      kind === "DEDUCTION"
        ? await input("Deduction category (for example: damage, fine, other)")
        : "Payment correction";
    if (kind === "DEDUCTION" && !category?.trim()) return;
    setBusy(record.id);
    setMessage("");
    try {
      let evidenceId: string | undefined;
      if (await confirm("Attach a receipt or supporting document?")) {
        const file = await new Promise<File | null>((resolve) => {
          const picker = document.createElement("input");
          picker.type = "file";
          picker.accept = ".pdf,image/jpeg,image/png,image/heic,image/heif";
          picker.onchange = () => resolve(picker.files?.[0] || null);
          picker.addEventListener("cancel", () => resolve(null), {
            once: true,
          });
          picker.click();
        });
        if (!file) return;
        const form = new FormData();
        form.append("file", file);
        const upload = await apiFetch("/fleet/documents", {
          method: "POST",
          body: form,
        });
        const uploaded = await upload.json().catch(() => null);
        if (!upload.ok || !uploaded?.id)
          throw new Error(
            apiError(uploaded, "Could not upload the evidence file."),
          );
        evidenceId = uploaded.id;
      }
      const response = await apiFetch(
        `/fleet/driver-salaries/${record.id}/adjustments`,
        {
          method: "POST",
          body: JSON.stringify({
            kind,
            amount,
            reason: reason.trim(),
            category: category?.trim() || "",
            adjustment_date: calendarDate(),
            original_payment: payment?.id,
            evidence_id: evidenceId,
            idempotency_key: crypto.randomUUID(),
          }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          apiError(
            result,
            result?.amount?.[0] ||
              result?.non_field_errors?.[0] ||
              "Could not submit adjustment.",
          ),
        );
      setMessage(
        "Adjustment submitted. A different finance reviewer must approve it.",
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not confirm that the adjustment was submitted.",
      );
    } finally {
      setBusy("");
    }
  }
  async function reviewAdjustment(
    adjustment: Adjustment,
    action: "approve" | "reject",
  ) {
    if (!canReview || busy || adjustment.submitted_by_current_user) return;
    const note =
      action === "reject"
        ? await input("Why are you rejecting this adjustment?")
        : "";
    if (action === "reject" && !note?.trim()) return;
    setBusy(adjustment.id);
    setMessage("");
    try {
      const response = await apiFetch(
        `/fleet/driver-salary-adjustments/${adjustment.id}/${action}`,
        { method: "POST", body: JSON.stringify(note ? { note } : {}) },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          apiError(result, `Could not ${action} this adjustment.`),
        );
      setMessage(
        action === "approve" ? "Adjustment approved." : "Adjustment rejected.",
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not review the adjustment.",
      );
    } finally {
      setBusy("");
    }
  }
  async function exportLedger() {
    if (!canExport || busy) return;
    const today = calendarDate();
    const [year, month] = period.split("-").map(Number);
    const monthEnd = period
      ? `${period}-${new Date(year, month, 0).getDate()}`
      : today;
    const start = (
      await input(
        "Ledger start date (YYYY-MM-DD)",
        period ? `${period}-01` : `${today.slice(0, 4)}-01-01`,
      )
    )?.trim();
    if (!start) return;
    const end = (await input("Ledger end date (YYYY-MM-DD)", monthEnd))?.trim();
    if (!end) return;
    setBusy("export");
    setMessage("");
    try {
      const params = new URLSearchParams({ start_date: start, end_date: end });
      const response = await apiFetch(`/fleet/driver-ledger.csv?${params}`);
      if (!response.ok)
        throw new Error(
          apiError(
            await response.json().catch(() => null),
            "Could not export the driver ledger.",
          ),
        );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `driver-ledger-${start}-to-${end}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not export the driver ledger.",
      );
    } finally {
      setBusy("");
    }
  }
  async function prepareSettlements() {
    if (!canManage || !isPeriod(period) || busy) return;
    if (
      !(await confirm(
        `Prepare driver salary drafts for ${period}? This does not send payments.`,
      ))
    )
      return;
    setBusy("prepare");
    setMessage("");
    setIssues([]);
    try {
      const response = await apiFetch("/fleet/driver-salaries", {
        method: "POST",
        body: JSON.stringify({ action: "prepare", period }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(result?.error || "Could not prepare salary drafts.");
      const discrepancies = Array.isArray(result?.discrepancies)
        ? result.discrepancies
        : [];
      setIssues(discrepancies);
      setMessage(
        t("{value1} drafts created for {value2}. {value3} already existed.", {
          value1: result?.created || 0,
          value2: period,
          value3: result?.already_present || 0,
        }),
      );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not prepare salary drafts.",
      );
    } finally {
      setBusy("");
    }
  }
  const monthLabel = (value: string) =>
    new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    });
  const ledgerUnavailable =
    periodLoading || Boolean(ledgerError && !records.length);
  const pending = records.filter(
    (record) => record.status === "SUBMITTED",
  ).length;
  const remainingTotal = records
    .filter((record) => ["APPROVED", "PARTIALLY_PAID"].includes(record.status))
    .reduce((total, record) => total + minorUnits(record.remaining_amount), 0n);
  const advanceTotal = advances.reduce(
    (total, advance) => total + minorUnits(advance.outstanding_amount),
    0n,
  );
  const policiesPage = useListPagination(policies);
  const earningsPage = useListPagination(earnings);
  const advancesPage = useListPagination(advances);
  const payable = (record: Salary) =>
    ["APPROVED", "PARTIALLY_PAID"].includes(record.status) &&
    minorUnits(record.remaining_amount) > 0n;
  const paid = (record: Salary) => ["PAID", "SETTLED"].includes(record.status);
  const queueOptions = [
    { value: "", label: "All records", count: records.length },
    { value: "SUBMITTED", label: "Awaiting approval", count: pending },
    {
      value: "PAYABLE",
      label: "Ready to pay",
      count: records.filter(payable).length,
    },
    {
      value: "CLOSED",
      label: "Paid or settled",
      count: records.filter(paid).length,
    },
    {
      value: "DRAFT",
      label: "Drafts",
      count: records.filter((record) => record.status === "DRAFT").length,
    },
  ];
  const query = search.trim().toLowerCase();
  const visibleRecords = records.filter((record) => {
    const matchesFilter =
      !salaryFilter ||
      (salaryFilter === "PAYABLE"
        ? payable(record)
        : salaryFilter === "CLOSED"
          ? paid(record)
          : record.status === salaryFilter);
    return (
      matchesFilter &&
      `${record.driver.name} ${record.period_start.slice(0, 7)} ${monthLabel(record.period_start)}`
        .toLowerCase()
        .includes(query)
    );
  });
  const recordsPage = useListPagination(
    visibleRecords,
    `${period}:${salaryFilter}:${search}`,
  );
  const paymentRecord = records.find((record) => record.id === paymentRecordId);
  if (initialLoading)
    return (
      <PageSkeleton
        variant="cards"
        label={t("Loading driver salaries and settlements")}
      />
    );
  return (
    <UiMain className="w-full min-w-0 space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <EnterpriseHeading
        title="Driver salary settlements"
        description="Review salary drafts, record payments, and track advances and corrections."
        actions={
          <>
            {canManage && (
              <Button
                variant="contained"
                disabled={Boolean(busy) || !period}
                onClick={() => void prepareSettlements()}
              >
                {busy === "prepare"
                  ? t("Preparing…")
                  : t("Prepare salary drafts")}
              </Button>
            )}
            {canExport && (
              <Button
                variant="outlined"
                disabled={Boolean(busy)}
                onClick={() => void exportLedger()}
              >
                {t("Export driver ledger")}
              </Button>
            )}
          </>
        }
      />
      <section
        className="enterprise-panel flex flex-wrap items-end gap-3 p-4"
        aria-label={t("Settlement period")}
      >
        <label className="grid gap-1 text-sm font-semibold">
          {t("Settlement month")}
          <input
            type="month"
            value={period}
            onChange={(event) => choosePeriod(event.target.value)}
            disabled={Boolean(busy || editing || paymentRecordId || tool)}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
        <Button
          variant="outlined"
          disabled={
            !period || Boolean(busy || editing || paymentRecordId || tool)
          }
          onClick={() => choosePeriod("")}
        >
          {t("All periods")}
        </Button>
        {!period && canManage && (
          <span className="text-sm text-muted-foreground">
            {t("Select a month to prepare drafts.")}
          </span>
        )}
      </section>
      {ledgerError && (
        <div
          role="alert"
          className="enterprise-panel flex flex-wrap items-center gap-2 p-4"
        >
          <ProviderMessage message={ledgerError} />
          <Button onClick={() => void refresh()}>{t("Retry")}</Button>
        </div>
      )}
      {supportErrors.length > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("Some supporting records are unavailable: {value1}", {
            value1: supportErrors.map((item) => t(item)).join(", "),
          })}
        </p>
      )}
      {issues.length > 0 && (
        <section
          className="enterprise-panel p-4"
          aria-labelledby="settlement-issues"
        >
          <h2 id="settlement-issues" className="font-semibold">
            {t("Driver pay policies need review")}
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {issues.map((issue) => (
              <li key={issue.driver_id}>
                {issue.driver} · {t(issue.reason)}
              </li>
            ))}
          </ul>
          <Button
            onClick={() => {
              setMessage("");
              setTool("policy");
            }}
          >
            {t("Open pay policies")}
          </Button>
        </section>
      )}
      <LiveData
        onRefresh={refresh}
        paused={Boolean(busy || editing || tool || paymentRecordId)}
        interval={20000}
      />
      {message && !tool && (
        <WorkflowFeedback message={message} onRefresh={() => refresh()} />
      )}
      <UiSection className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <UiArticle className="rounded-xl border border-line bg-white p-4">
          <UiText className="text-xs text-slate-500">
            {t("Salary records")}
          </UiText>
          <UiStrong className="mt-1 block text-xl">
            {ledgerUnavailable ? "—" : records.length}
          </UiStrong>
        </UiArticle>
        <UiArticle className="rounded-xl border border-line bg-white p-4">
          <UiText className="text-xs text-slate-500">
            {t("Awaiting approval")}
          </UiText>
          <UiStrong className="mt-1 block text-xl">
            {ledgerUnavailable ? "—" : pending}
          </UiStrong>
        </UiArticle>
        <UiArticle className="rounded-xl border border-line bg-white p-4">
          <UiText className="text-xs text-slate-500">
            {t("Salary still payable")}
          </UiText>
          <UiStrong className="mt-1 block text-xl">
            {ledgerUnavailable ? "—" : money(decimalAmount(remainingTotal))}
          </UiStrong>
        </UiArticle>
        <UiArticle className="rounded-xl border border-line bg-white p-4">
          <UiText className="text-xs text-slate-500">
            {t("Driver advances to recover")}
          </UiText>
          <UiStrong className="mt-1 block text-xl">
            {supportErrors.includes("Driver advances")
              ? "—"
              : money(decimalAmount(advanceTotal))}
          </UiStrong>
        </UiArticle>
      </UiSection>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(salaryTools) as Array<keyof typeof salaryTools>)
          .filter((key) => key !== "draft" || canManage)
          .map((key) => (
            <Button
              key={key}
              variant="outlined"
              size="small"
              disabled={Boolean(busy)}
              onClick={() => {
                setMessage("");
                setTool(key);
              }}
            >
              {t(salaryTools[key])}
            </Button>
          ))}
      </div>
      <UiSection
        className="space-y-3"
        aria-label={t("Salary ledger")}
        aria-busy={periodLoading}
      >
        {periodLoading ? (
          <p role="status" className="enterprise-panel p-4 text-sm">
            {t("Loading salary records…")}
          </p>
        ) : (
          <>
            <div className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <UiH2 className="text-lg font-bold">
                    {t("Salary ledger")}
                  </UiH2>
                  <p className="text-sm text-slate-600">
                    {visibleRecords.length}
                    {t(" matching records")}
                  </p>
                </div>
                <input
                  aria-label={t("Search driver salaries")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("Driver or salary month")}
                  className="rounded-lg border border-line px-3 py-2 text-sm"
                />
              </div>
              <div
                role="group"
                aria-label={t("Filter salary records")}
                className="mt-3 flex flex-wrap gap-2"
              >
                {queueOptions.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={salaryFilter === item.value}
                    onClick={() => setSalaryFilter(item.value)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest ${salaryFilter === item.value ? "border-forest bg-emerald-50 text-forest" : "border-line bg-white text-slate-700 hover:bg-slate-50"}`}
                  >
                    {translateLabel(item.label, t)} · {item.count}
                  </button>
                ))}
              </div>
            </div>
            <CollectionExplorer
              rows={visibleRecords.map((record) => ({
                id: record.id,
                driver: record.driver.name,
                period: record.period_start,
                status: salaryLabels[record.status] || record.status,
                gross_INR: record.gross_earnings_amount,
                net_payable_INR: record.net_payable_amount,
                paid_INR: record.paid_amount,
                remaining_INR: record.remaining_amount,
              }))}
              recordPrefix="salary-record-"
              onOpen={(id) =>
                recordsPage.reveal(
                  visibleRecords.findIndex((item) => item.id === id),
                )
              }
            >
              {recordsPage.rows.map((record) => (
                <UiArticle
                  id={`salary-record-${record.id}`}
                  tabIndex={-1}
                  key={record.id}
                  className="rounded-xl border border-line bg-white p-5 shadow-sm"
                >
                  <UiBox className="flex flex-wrap items-start justify-between gap-3">
                    <UiBox>
                      <UiBox className="flex flex-wrap items-center gap-2">
                        <UiH3 className="font-semibold">
                          {record.driver.name} ·{" "}
                          {monthLabel(record.period_start)}
                          {record.settlement_number > 1
                            ? t(" · Supplemental {value1}", {
                                value1: String(record.settlement_number - 1),
                              })
                            : ""}
                        </UiH3>
                        <StatusBadge
                          status={record.status}
                          label={t(
                            salaryLabels[record.status] || record.status,
                          )}
                          tone={statusTone[record.status] || "neutral"}
                        />
                      </UiBox>
                      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {[
                          {
                            label: "Net payable",
                            value: record.net_payable_amount,
                          },
                          { label: "Paid", value: record.paid_amount },
                          {
                            label: payable(record)
                              ? "Still to pay"
                              : "Remaining balance",
                            value: record.remaining_amount,
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="min-w-0 rounded-lg bg-slate-50 px-3 py-2"
                          >
                            <dt className="text-xs text-slate-600">
                              {translateLabel(item.label, t)}
                            </dt>
                            <dd className="m-0 break-words text-sm font-bold tabular-nums">
                              {money(item.value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <details className="mt-3 text-xs text-slate-600">
                        <summary className="cursor-pointer font-semibold text-forest">
                          {t("Pay breakdown")}
                        </summary>
                        <p className="mt-2">
                          {t("Gross ")}
                          {money(record.gross_earnings_amount)}
                          {t(" · Base pay ")}
                          {money(record.salary_amount)}
                          {t(" · Trip earnings ")}
                          {money(record.trip_earnings_amount)}
                          {t(" · Advances recovered ")}
                          {money(record.advance_recovered_amount)}
                        </p>
                      </details>
                      {record.notes && (
                        <UiText className="mt-1 text-xs text-slate-500">
                          {record.notes}
                        </UiText>
                      )}
                      <UiText className="mt-2 text-xs text-slate-500">
                        {record.submitted_at
                          ? t("Submitted {value1}{value2}", {
                              value1: String(
                                new Date(record.submitted_at).toLocaleString(),
                              ),
                              value2: String(
                                record.submitted_by_name
                                  ? ` by ${record.submitted_by_name}`
                                  : "",
                              ),
                            })
                          : t("Not submitted")}
                        {record.approved_at
                          ? t(" · Approved {value1}{value2}", {
                              value1: String(
                                new Date(record.approved_at).toLocaleString(),
                              ),
                              value2: String(
                                record.approved_by_name
                                  ? ` by ${record.approved_by_name}`
                                  : "",
                              ),
                            })
                          : ""}
                      </UiText>
                    </UiBox>
                    <UiBox className="flex gap-2">
                      {canManage && record.status === "DRAFT" && (
                        <UiButton
                          disabled={!!busy}
                          onClick={() => void transition(record, "submit")}
                          className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          {busy === record.id
                            ? t("Saving…")
                            : t("Submit for review")}
                        </UiButton>
                      )}
                      {canReview &&
                        record.status === "SUBMITTED" &&
                        !record.submitted_by_current_user && (
                          <UiButton
                            disabled={!!busy}
                            onClick={() => void transition(record, "approve")}
                            className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {busy === record.id
                              ? t("Saving…")
                              : t("Approve salary")}
                          </UiButton>
                        )}
                    </UiBox>
                  </UiBox>
                  {canManage && record.status === "DRAFT" && (
                    <UiButton
                      onClick={() =>
                        setEditing(editing === record.id ? "" : record.id)
                      }
                      className="mt-3 rounded-lg border border-line px-3 py-2 text-xs font-semibold"
                    >
                      {editing === record.id
                        ? t("Close edit")
                        : t("Edit draft")}
                    </UiButton>
                  )}
                  {canReview && record.status === "SUBMITTED" && (
                    <UiButton
                      disabled={!!busy}
                      onClick={() => void transition(record, "reject")}
                      className="mt-3 rounded-lg border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 disabled:opacity-50"
                    >
                      {t("Return for correction")}
                    </UiButton>
                  )}
                  {canReview &&
                    record.status === "SUBMITTED" &&
                    record.submitted_by_current_user && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {t("Another reviewer must approve this salary.")}
                      </p>
                    )}
                  {record.review_note && record.status === "DRAFT" && (
                    <UiText className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                      {t("Reviewer note: ")}
                      {record.review_note}
                    </UiText>
                  )}
                  {editing === record.id && record.status === "DRAFT" && (
                    <UiForm
                      onSubmit={(event) => void updateDraft(event, record)}
                      className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4"
                    >
                      <UiLabel className="text-xs text-slate-500">
                        {t("Driver")}
                        <UiSelect
                          className={`${input} mt-1 block w-full`}
                          name="driver_id"
                          defaultValue={record.driver.id}
                          required
                        >
                          {drivers
                            .filter((driver) => driver.status === "ACTIVE")
                            .map((driver) => (
                              <option key={driver.id} value={driver.id}>
                                {driver.name}
                              </option>
                            ))}
                        </UiSelect>
                      </UiLabel>
                      <UiLabel className="text-xs text-slate-500">
                        {t("Month")}
                        <UiInput
                          className={`${input} mt-1 block w-full`}
                          name="period_month"
                          type="month"
                          defaultValue={record.period_start.slice(0, 7)}
                          required
                        />
                      </UiLabel>
                      <UiLabel className="text-xs text-slate-500">
                        {t("Monthly base pay")}
                        <UiInput
                          className={`${input} mt-1 block w-full`}
                          name="salary_amount"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={record.salary_amount}
                          required
                        />
                      </UiLabel>
                      <UiLabel className="text-xs text-slate-500">
                        {t("Note")}
                        <UiInput
                          className={`${input} mt-1 block w-full`}
                          name="notes"
                          defaultValue={record.notes}
                        />
                      </UiLabel>
                      <UiButton
                        disabled={!!busy}
                        className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        {t("Save changes")}
                      </UiButton>
                    </UiForm>
                  )}
                  {canPay && payable(record) && (
                    <UiButton
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => {
                        setPaymentError("");
                        setPaymentRecordId(record.id);
                      }}
                      className="mt-3 rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white"
                    >
                      {t("Record payment")}
                    </UiButton>
                  )}
                  {record.payments.length > 0 && (
                    <UiBox className="mt-4 border-t border-line pt-3">
                      <UiH4 className="text-xs font-semibold text-slate-600">
                        {t("Payment history")}
                      </UiH4>
                      <UiBox className="mt-2 space-y-2">
                        {record.payments.map((payment) => {
                          const alreadyReversed = record.adjustments
                            .filter(
                              (item) =>
                                item.kind === "PAYMENT_REVERSAL" &&
                                item.original_payment_id === payment.id &&
                                item.status !== "REJECTED",
                            )
                            .reduce(
                              (sum, item) => sum + minorUnits(item.amount),
                              0n,
                            );
                          return (
                            <UiBox
                              key={payment.id}
                              className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"
                            >
                              <UiSpan>
                                {payment.payment_date}
                                {payment.payment_reference
                                  ? ` · ${payment.payment_reference}`
                                  : ""}
                              </UiSpan>
                              <UiSpan className="flex items-center gap-3">
                                <UiStrong className="text-ink">
                                  {money(payment.amount)}
                                </UiStrong>
                                {canManage &&
                                  alreadyReversed <
                                    minorUnits(payment.amount) && (
                                    <UiButton
                                      disabled={!!busy}
                                      onClick={() =>
                                        void addAdjustment(
                                          record,
                                          "PAYMENT_REVERSAL",
                                          {
                                            ...payment,
                                            amount: decimalAmount(
                                              minorUnits(payment.amount) -
                                                alreadyReversed,
                                            ),
                                          },
                                        )
                                      }
                                      className="rounded border border-amber-200 px-2 py-1 text-amber-800"
                                    >
                                      {t("Correct / reverse")}
                                    </UiButton>
                                  )}
                              </UiSpan>
                            </UiBox>
                          );
                        })}
                      </UiBox>
                    </UiBox>
                  )}
                  {record.driver_expense_reimbursements.length > 0 && (
                    <UiBox className="mt-4 border-t border-line pt-3">
                      <UiH4 className="text-xs font-semibold text-slate-600">
                        {t("Approved driver-paid trip expenses · ")}
                        {money(record.driver_expense_reimbursement_amount)}
                      </UiH4>
                      <UiBox className="mt-2 space-y-1">
                        {record.driver_expense_reimbursements.map((item) => (
                          <UiText
                            key={item.id}
                            className="text-xs text-slate-500"
                          >
                            {item.trip_number} · {item.category} ·{" "}
                            {translateLabel(item.description, t)} ·{" "}
                            {money(item.amount)}
                            {item.receipt
                              ? t(" · Receipt: {value1}", {
                                  value1: String(item.receipt),
                                })
                              : ""}
                          </UiText>
                        ))}
                      </UiBox>
                    </UiBox>
                  )}
                  {record.adjustments.length > 0 && (
                    <UiBox className="mt-4 border-t border-line pt-3">
                      <UiH4 className="text-xs font-semibold text-slate-600">
                        {t("Deductions and corrections")}
                      </UiH4>
                      <UiBox className="mt-2 space-y-2">
                        {record.adjustments.map((item) => (
                          <UiBox
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-xs"
                          >
                            <UiSpan>
                              <UiStrong>
                                {item.kind === "DEDUCTION"
                                  ? t("{value1} deduction", {
                                      value1: String(item.category),
                                    })
                                  : t("Payment reversal")}
                              </UiStrong>{" "}
                              · {money(item.amount)} · {item.reason}
                              {item.evidence_filename
                                ? t(" · Evidence: {value1}", {
                                    value1: String(item.evidence_filename),
                                  })
                                : t(" · No evidence attached")}
                              <UiSpan className="block text-slate-500">
                                {item.adjustment_date} · {item.status}
                              </UiSpan>
                              {item.status === "SUBMITTED" &&
                                item.submitted_by_current_user && (
                                  <UiSpan className="block text-slate-500">
                                    {t("Awaiting an independent reviewer")}
                                  </UiSpan>
                                )}
                              {item.review_note && (
                                <UiSpan className="block text-amber-800">
                                  {t("Reviewer: ")}
                                  {item.review_note}
                                </UiSpan>
                              )}
                            </UiSpan>
                            {canReview &&
                              item.status === "SUBMITTED" &&
                              !item.submitted_by_current_user && (
                                <UiSpan className="flex gap-2">
                                  <UiButton
                                    disabled={!!busy}
                                    onClick={() =>
                                      void reviewAdjustment(item, "approve")
                                    }
                                    className="rounded bg-forest px-2 py-1 text-white"
                                  >
                                    {t("Approve")}
                                  </UiButton>
                                  <UiButton
                                    disabled={!!busy}
                                    onClick={() =>
                                      void reviewAdjustment(item, "reject")
                                    }
                                    className="rounded border border-line px-2 py-1"
                                  >
                                    {t("Reject")}
                                  </UiButton>
                                </UiSpan>
                              )}
                          </UiBox>
                        ))}
                      </UiBox>
                    </UiBox>
                  )}
                  {canManage &&
                    record.status !== "DRAFT" &&
                    record.status !== "SUBMITTED" && (
                      <UiButton
                        disabled={
                          !!busy || minorUnits(record.remaining_amount) <= 0n
                        }
                        onClick={() => void addAdjustment(record, "DEDUCTION")}
                        className="mt-3 rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        {t("Add deduction for review")}
                      </UiButton>
                    )}
                </UiArticle>
              ))}
              {visibleRecords.length > 10 && recordsPage.controls}
            </CollectionExplorer>
            {records.length > 0 && visibleRecords.length === 0 && (
              <p className="rounded-xl border border-line bg-white p-5 text-sm text-slate-600">
                {t("No salary records match these filters.")}
              </p>
            )}
            {!ledgerError && records.length === 0 && (
              <EmptyState
                description={t("No salary records for this period.")}
                onAction={() => void refresh()}
                actionLabel={t("Refresh data")}
              />
            )}
          </>
        )}
      </UiSection>
      <Dialog
        open={Boolean(paymentRecord)}
        onClose={() => {
          if (!busy) setPaymentRecordId("");
        }}
        fullWidth
        maxWidth="sm"
        aria-labelledby="salary-payment-title"
      >
        <DialogTitle id="salary-payment-title">
          {t("Record salary payment")}
        </DialogTitle>
        <DialogContent dividers>
          {paymentRecord && (
            <UiForm
              key={paymentRecord.id}
              id="salary-payment-form"
              onSubmit={(event) => void pay(event, paymentRecord)}
              className="space-y-4"
            >
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-semibold">
                  {paymentRecord.driver.name} ·{" "}
                  {monthLabel(paymentRecord.period_start)}
                  {paymentRecord.settlement_number > 1
                    ? t(" · Supplemental {value1}", {
                        value1: String(paymentRecord.settlement_number - 1),
                      })
                    : ""}
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {t("Still to pay ")}
                  <strong>{money(paymentRecord.remaining_amount)}</strong>
                </p>
              </div>
              {paymentError && (
                <p
                  role="alert"
                  className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
                >
                  <ProviderMessage message={paymentError} />
                </p>
              )}
              {!payable(paymentRecord) && (
                <p role="status" className="text-sm text-slate-600">
                  {t(
                    "This record no longer has a balance available for payment.",
                  )}
                </p>
              )}
              <fieldset
                disabled={Boolean(busy) || !payable(paymentRecord)}
                className="grid min-w-0 gap-3 sm:grid-cols-2"
              >
                <UiLabel className="text-sm">
                  {t("Amount paid (₹)")}
                  <UiInput
                    className={`${input} mt-1 block w-full`}
                    name="amount"
                    type="number"
                    min="0.01"
                    max={paymentRecord.remaining_amount}
                    step="0.01"
                    required
                  />
                </UiLabel>
                <UiLabel className="text-sm">
                  {t("Payment date")}
                  <UiInput
                    className={`${input} mt-1 block w-full`}
                    name="payment_date"
                    type="date"
                    required
                    defaultValue={calendarDate()}
                  />
                </UiLabel>
                <UiLabel className="text-sm sm:col-span-2">
                  {t("Reference (optional)")}
                  <UiInput
                    className={`${input} mt-1 block w-full`}
                    name="payment_reference"
                    placeholder={t("Bank or UPI reference")}
                  />
                </UiLabel>
              </fieldset>
            </UiForm>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={Boolean(busy)}
            onClick={() => setPaymentRecordId("")}
          >
            {t("Cancel")}
          </Button>
          <Button
            variant="contained"
            type="submit"
            form="salary-payment-form"
            disabled={
              Boolean(busy) || !paymentRecord || !payable(paymentRecord)
            }
          >
            {busy ? t("Recording…") : t("Record payment")}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={tool !== null}
        onClose={() => {
          if (!busy) setTool(null);
        }}
        fullWidth
        maxWidth="lg"
        aria-labelledby="salary-tool-title"
      >
        <DialogTitle id="salary-tool-title">
          {tool ? t(salaryTools[tool]) : ""}
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-4">
            {message && (
              <WorkflowFeedback message={message} onRefresh={refresh} />
            )}
            {tool === "policy" && (
              <>
                {" "}
                {canManage && (
                  <UiForm
                    onSubmit={(event) => void createPolicy(event)}
                    className="grid gap-3 rounded-xl border border-line bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6"
                  >
                    <UiBox className="sm:col-span-2 lg:col-span-6">
                      <UiH2 className="font-semibold">
                        {t("Set a driver pay policy")}
                      </UiH2>
                      <UiText className="mt-1 text-xs text-slate-500">
                        {t(
                          "Monthly policies prefill salary drafts. Trip policies accrue only on eligible trips. Per-kilometre pay requires odometer readings.",
                        )}
                      </UiText>
                    </UiBox>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Driver")}
                      <UiSelect
                        className={`${input} mt-1 block w-full`}
                        name="driver_id"
                        required
                        defaultValue=""
                      >
                        <option value="" disabled>
                          {t("Select driver")}
                        </option>
                        {drivers
                          .filter((driver) => driver.status === "ACTIVE")
                          .map((driver) => (
                            <option key={driver.id} value={driver.id}>
                              {driver.name}
                            </option>
                          ))}
                      </UiSelect>
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Pay basis")}
                      <UiSelect
                        className={`${input} mt-1 block w-full`}
                        name="basis"
                        required
                        defaultValue="MONTHLY"
                      >
                        <option value="MONTHLY">
                          {t("Fixed monthly salary")}
                        </option>
                        <option value="PER_TRIP">
                          {t("Fixed amount per trip")}
                        </option>
                        <option value="PER_KILOMETRE">
                          {t("Rate per kilometre")}
                        </option>
                      </UiSelect>
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Amount / rate (₹)")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="rate"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                      />
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Effective from")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="effective_from"
                        type="date"
                        required
                        defaultValue={calendarDate()}
                      />
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Effective to (optional)")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="effective_to"
                        type="date"
                      />
                    </UiLabel>
                    <UiButton
                      disabled={busy === "policy" || drivers.length === 0}
                      className="self-end rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {busy === "policy" ? t("Saving…") : t("Save pay policy")}
                    </UiButton>
                  </UiForm>
                )}
                <UiSection className="rounded-xl border border-line bg-white p-5 shadow-sm">
                  <UiH2 className="font-semibold">
                    {t("Pay policy history")}
                  </UiH2>
                  <UiBox className="mt-3 divide-y divide-line">
                    {policiesPage.rows.map((policy) => (
                      <UiBox
                        key={policy.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0"
                      >
                        <UiText className="text-sm">
                          <UiStrong>{policy.driver.name}</UiStrong> ·{" "}
                          {policy.basis === "MONTHLY"
                            ? t("{value1} per month", {
                                value1: String(money(policy.rate)),
                              })
                            : policy.basis === "PER_TRIP"
                              ? t("{value1} per trip", {
                                  value1: String(money(policy.rate)),
                                })
                              : t("{value1} per km", {
                                  value1: String(money(policy.rate)),
                                })}{" "}
                          · {policy.effective_from} to{" "}
                          {policy.effective_to || t("Open ended")}
                        </UiText>
                        {canManage && !policy.effective_to && (
                          <UiButton
                            disabled={!!busy}
                            onClick={() => void closePolicy(policy)}
                            className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold"
                          >
                            {t("Close period")}
                          </UiButton>
                        )}
                      </UiBox>
                    ))}
                    {policies.length === 0 && (
                      <EmptyState
                        description={t(
                          "No pay policies yet. Add a monthly, per-trip, or per-kilometre policy.",
                        )}
                        onAction={() => void refresh()}
                        actionLabel={t("Refresh data")}
                      />
                    )}
                  </UiBox>
                  {policiesPage.controls}
                </UiSection>
              </>
            )}
            {tool === "earnings" && (
              <>
                {" "}
                <UiSection className="rounded-xl border border-line bg-white p-5 shadow-sm">
                  <UiBox className="flex items-center justify-between gap-2">
                    <UiBox>
                      <UiH2 className="font-semibold">
                        {t("Approved trip earnings")}
                      </UiH2>
                      <UiText className="mt-1 text-xs text-slate-500">
                        {t(
                          "Each amount uses a snapshot of the policy rate and distance from approval time.",
                        )}
                      </UiText>
                    </UiBox>
                    <UiSpan className="text-xs text-slate-500">
                      {earnings.length}
                      {t(" earnings")}
                    </UiSpan>
                  </UiBox>
                  <UiBox className="mt-3 divide-y divide-line">
                    {earningsPage.rows.map((earning) => (
                      <UiBox
                        key={earning.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0"
                      >
                        <UiText className="text-sm">
                          <UiStrong>{earning.driver.name}</UiStrong> ·{" "}
                          {earning.trip.trip_number} · {earning.trip_date}
                          <UiSpan className="block text-xs text-slate-500">
                            {earning.units}{" "}
                            {earning.basis === "Per trip" ? t("trip") : t("km")}{" "}
                            × {money(earning.rate)} ·{" "}
                            {earning.included_in_settlement
                              ? t("Settlement {value1}", {
                                  value1: String(
                                    earning.settlement_status
                                      .toLowerCase()
                                      .replaceAll("_", " "),
                                  ),
                                })
                              : t("No monthly settlement yet")}
                          </UiSpan>
                        </UiText>
                        <UiStrong className="text-sm">
                          {money(earning.amount)}
                        </UiStrong>
                      </UiBox>
                    ))}
                    {earnings.length === 0 && (
                      <EmptyState
                        description={t(
                          "No trip earnings yet. Add a policy; the next eligible approved trip will accrue automatically.",
                        )}
                        onAction={() => void refresh()}
                        actionLabel={t("Refresh data")}
                      />
                    )}
                  </UiBox>
                  {earningsPage.controls}
                </UiSection>
              </>
            )}
            {tool === "draft" && (
              <>
                {" "}
                <UiForm
                  onSubmit={(event) => void createRecord(event)}
                  className="grid gap-3 rounded-xl border border-line bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
                >
                  <UiBox className="sm:col-span-2 lg:col-span-5">
                    <UiH2 className="font-semibold">
                      {t("Create a monthly settlement")}
                    </UiH2>
                    <UiText className="mt-1 text-xs text-slate-500">
                      {t(
                        "Monthly policy salary is filled automatically; enter an amount only for an override or one-off base pay.",
                      )}
                    </UiText>
                  </UiBox>
                  <UiLabel className="text-xs text-slate-500">
                    {t("Driver")}
                    <UiSelect
                      className={`${input} mt-1 block w-full`}
                      name="driver_id"
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        {t("Select driver")}
                      </option>
                      {drivers
                        .filter((driver) => driver.status === "ACTIVE")
                        .map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name}
                          </option>
                        ))}
                    </UiSelect>
                  </UiLabel>
                  <UiLabel className="text-xs text-slate-500">
                    {t("Salary month")}
                    <UiInput
                      className={`${input} mt-1 block w-full`}
                      name="period_month"
                      type="month"
                      required
                      defaultValue={period || currentPeriod()}
                    />
                  </UiLabel>
                  <UiLabel className="text-xs text-slate-500">
                    {t("Monthly base pay (optional)")}
                    <UiInput
                      className={`${input} mt-1 block w-full`}
                      name="salary_amount"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder={t("Use policy rate")}
                    />
                  </UiLabel>
                  <UiLabel className="text-xs text-slate-500">
                    {t("Note")}
                    <UiInput
                      className={`${input} mt-1 block w-full`}
                      name="notes"
                      maxLength={240}
                      placeholder={t("Optional note")}
                    />
                  </UiLabel>
                  <UiButton
                    disabled={busy === "create" || drivers.length === 0}
                    className="self-end rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {busy === "create" ? t("Saving…") : t("Save draft")}
                  </UiButton>
                </UiForm>
              </>
            )}
            {tool === "advance" && (
              <>
                {" "}
                {canManage && (
                  <UiForm
                    onSubmit={(event) => void createAdvance(event)}
                    className="grid gap-3 rounded-xl border border-line bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
                  >
                    <UiBox className="sm:col-span-2 lg:col-span-5">
                      <UiH2 className="font-semibold">
                        {t("Record a driver advance")}
                      </UiH2>
                      <UiText className="mt-1 text-xs text-slate-500">
                        {t(
                          "Record advances only after money has actually been given to the driver.",
                        )}
                      </UiText>
                    </UiBox>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Driver")}
                      <UiSelect
                        className={`${input} mt-1 block w-full`}
                        name="driver_id"
                        required
                        defaultValue=""
                      >
                        <option value="" disabled>
                          {t("Select driver")}
                        </option>
                        {drivers
                          .filter((driver) => driver.status === "ACTIVE")
                          .map((driver) => (
                            <option key={driver.id} value={driver.id}>
                              {driver.name}
                            </option>
                          ))}
                      </UiSelect>
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Amount")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                      />
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Given date")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="given_date"
                        type="date"
                        required
                        defaultValue={calendarDate()}
                      />
                    </UiLabel>
                    <UiLabel className="text-xs text-slate-500">
                      {t("Payment reference")}
                      <UiInput
                        className={`${input} mt-1 block w-full`}
                        name="reference"
                        placeholder={t("Cash voucher / UPI ref")}
                      />
                    </UiLabel>
                    <UiButton
                      disabled={busy === "advance" || drivers.length === 0}
                      className="self-end rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {busy === "advance"
                        ? t("Recording…")
                        : t("Record advance")}
                    </UiButton>
                  </UiForm>
                )}
                <UiSection className="space-y-3">
                  <UiBox>
                    <UiH2 className="font-semibold">
                      {t("Driver advances")}
                    </UiH2>
                    <UiText className="mt-1 text-xs text-slate-500">
                      {t(
                        "Allocate recoveries only to an approved salary balance for the same driver. Any excess stays open for a later settlement.",
                      )}
                    </UiText>
                    {period && (
                      <UiText className="mt-1 text-xs text-slate-500">
                        {t(
                          "Recovery choices use the selected salary month. Choose All periods to see other approved balances.",
                        )}
                      </UiText>
                    )}
                  </UiBox>
                  {advancesPage.rows.map((advance) => {
                    const candidates = records.filter(
                      (record) =>
                        record.driver.id === advance.driver.id &&
                        payable(record),
                    );
                    return (
                      <UiArticle
                        key={advance.id}
                        className="rounded-xl border border-line bg-white p-5 shadow-sm"
                      >
                        <UiBox className="flex flex-wrap items-start justify-between gap-3">
                          <UiBox>
                            <UiBox className="flex items-center gap-2">
                              <UiH3 className="font-semibold">
                                {advance.driver.name}
                                {t(" · Advance ")}
                                {money(advance.amount)}
                              </UiH3>
                              <StatusBadge
                                status={advance.status}
                                tone={
                                  advance.status === "RECOVERED"
                                    ? "success"
                                    : "information"
                                }
                              />
                            </UiBox>
                            <UiText className="mt-1 text-xs text-slate-500">
                              {t("Given ")}
                              {advance.given_date}
                              {advance.reference
                                ? t(" · Ref {value1}", {
                                    value1: String(advance.reference),
                                  })
                                : ""}
                              {t(" · Recovered ")}
                              {money(advance.recovered_amount)} ·{" "}
                              <UiStrong className="text-ink">
                                {t("Outstanding ")}
                                {money(advance.outstanding_amount)}
                              </UiStrong>
                            </UiText>
                            {advance.notes && (
                              <UiText className="mt-1 text-xs text-slate-500">
                                {advance.notes}
                              </UiText>
                            )}
                          </UiBox>
                        </UiBox>
                        {canManage &&
                          minorUnits(advance.outstanding_amount) > 0n &&
                          candidates.length > 0 && (
                            <UiForm
                              onSubmit={(event) =>
                                void recoverAdvance(event, advance)
                              }
                              className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4"
                            >
                              <UiLabel className="text-xs text-slate-500">
                                {t("Salary settlement")}
                                <UiSelect
                                  className={`${input} mt-1 block`}
                                  name="salary_record_id"
                                  required
                                  defaultValue=""
                                >
                                  <option value="" disabled>
                                    {t("Choose approved month")}
                                  </option>
                                  {candidates.map((record) => (
                                    <option key={record.id} value={record.id}>
                                      {monthLabel(record.period_start)}
                                      {record.settlement_number > 1
                                        ? t(" · Supplement {value1}", {
                                            value1: String(
                                              record.settlement_number - 1,
                                            ),
                                          })
                                        : ""}
                                      {t(" · remaining ")}
                                      {money(record.remaining_amount)}
                                    </option>
                                  ))}
                                </UiSelect>
                              </UiLabel>
                              <UiLabel className="text-xs text-slate-500">
                                {t("Recover amount")}
                                <UiInput
                                  className={`${input} mt-1 block w-36`}
                                  name="amount"
                                  type="number"
                                  min="0.01"
                                  max={advance.outstanding_amount}
                                  step="0.01"
                                  required
                                />
                              </UiLabel>
                              <UiButton
                                disabled={!!busy}
                                className="rounded-lg bg-forest px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                              >
                                {busy === advance.id
                                  ? t("Saving…")
                                  : t("Allocate recovery")}
                              </UiButton>
                            </UiForm>
                          )}
                        {advance.recoveries.length > 0 && (
                          <UiBox className="mt-4 border-t border-line pt-3">
                            <UiH4 className="text-xs font-semibold text-slate-600">
                              {t("Recovery history")}
                            </UiH4>
                            <UiBox className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                              {advance.recoveries.map((item) => (
                                <UiText
                                  key={item.id}
                                  className="text-xs text-slate-500"
                                >
                                  {monthLabel(item.period_start)} ·{" "}
                                  {money(item.amount)}
                                </UiText>
                              ))}
                            </UiBox>
                          </UiBox>
                        )}
                      </UiArticle>
                    );
                  })}
                  {advances.length === 0 && (
                    <UiBox className="rounded-xl border border-dashed border-line bg-white p-6 text-sm text-slate-500">
                      {t(
                        "Recorded advances will appear here until fully recovered.",
                      )}
                    </UiBox>
                  )}
                  {advancesPage.controls}
                </UiSection>
              </>
            )}
          </div>
        </DialogContent>
        <DialogActions>
          <Button disabled={Boolean(busy)} onClick={() => setTool(null)}>
            {t("Close")}
          </Button>
        </DialogActions>
      </Dialog>
    </UiMain>
  );
}
