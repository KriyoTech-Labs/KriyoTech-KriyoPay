"use client";

import Link from "next/link";
import { cloneElement, useContext, useEffect, useId, useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { UiAlert, UiButton, UiCard, UiCardContent, UiH1, UiH2, UiInput, UiSelect } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { activeBranchId, apiFetch } from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

export type Section = "overview" | "revenue" | "procurement" | "inventory" | "import" | "reports" | "settings";
const titles: Record<Section, string> = {
  overview: "Healthcare overview",
  revenue: "Revenue and exceptions",
  procurement: "Healthcare procurement",
  inventory: "Inventory intelligence",
  import: "Import service evidence",
  reports: "Healthcare reports",
  settings: "Department access",
};
const metricNames: Record<string, string> = {
  billed: "Healthcare revenue billed", collected: "Revenue collected", receivables: "Outstanding receivables",
  potential: "Potential revenue leakage", confirmed: "Confirmed revenue leakage", recovered: "Recovered revenue",
  invoiced: "Supplier invoices recorded", valuation: "Tracked inventory valuation", expiring_count: "Expiring lots",
  expired_count: "Expired lots", low_count: "Items below reorder level",
  claim_potential: "Potential insurer shortfalls", claim_confirmed: "Confirmed insurer shortfalls",
  claim_recovered: "Recovered insurer payments",
};
const kinds = ["CONSULTATION", "TREATMENT", "PROCEDURE", "LAB", "PHARMACY", "CONSUMABLE", "ROOM", "EQUIPMENT"];
const codes = ["UNBILLED", "UNAUTHORIZED_DISCOUNT", "UNDERBILLED", "OVERBILLED", "PAYMENT_MISMATCH",
  "TARIFF_VARIANCE", "DUPLICATE_CHARGE", "CLAIM_UNDERPAYMENT", "REFUND_VARIANCE", "RECEIPT_VARIANCE"];
const statuses = ["DETECTED", "UNDER_REVIEW", "CONFIRMED", "FALSE_POSITIVE", "CORRECTION_APPROVED", "RECOVERY_PENDING", "RECOVERED", "CLOSED"];
const label = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
const panel = "space-y-4";
const formLayout = "flex flex-wrap items-end gap-3";

type Options = {
  branches: { id: string; name: string }[];
  currency: string;
  procurement: boolean;
  revenue_write: boolean;
  procurement_write: boolean;
  inventory_write: boolean;
  rule_write: boolean;
  department_admin?: boolean;
  membership_id?: string;
  department_scoped?: boolean;
  departments?: { branch_id: string; department: string }[];
};
type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };
type Exception = {
  id: string; version: number; status: string; label: string; severity: string; code: string; source: string;
  source_id: string; department: string; service_date: string; invoice_reference: string; kind: string;
  expected: string; actual: string; difference: string; recovered_amount: string; actions: string[];
};
type Detail = Exception & {
  history: { status: string; evidence_reference: string; created_at: string }[];
  evidence?: Record<string, string | boolean>;
};
type ReportType = { id: string; title: string };
type Report = { title: string; columns: string[]; rows: (string | number)[][]; truncated: boolean };
type Schedule = { id: number; report: string; interval_days: number; next_run: string; last_run: string | null; ready: boolean };
type DepartmentGrant = { branch: string; department: string };
type DepartmentMember = { id: string; email: string; role: string; restricted: boolean; grants: DepartmentGrant[] };
type Rule = { id: number; code: string; kind: string; source: string; effective_date: string; tolerance: string; severity: string; enabled: boolean };
type Invoice = { id: string; number: string; date: string; department: string; purchase_order: string; amount: string; reconciliation: string | null };
type InvoiceCandidate = { id: string; invoice_number: string; supplier_name: string };
type Inventory = {
  valuation: string; expired_count: number; expiring_count: number; low_count: number;
  lots: { id: number; batch: string; expiry: string; quantity: string; balance__stock_item__code: string; balance__location__code: string }[];
  low_stock: { id: string; code: string; name: string; available: string; reorder_level: string; suggested: string }[];
};
type StockChoices = {
  locations: { id: string; name: string; location_type: string; parent_id: string; parent__parent_id: string }[];
  items: { id: string; name: string; code: string }[];
};
type Overview = {
  revenue?: Record<string, string>;
  procurement?: Record<string, string>;
  inventory?: Record<string, string | number>;
  trend?: { month: string; billed: string }[];
  procurement_trend?: { month: string; invoiced: string }[];
  alerts?: Exception[];
  activity?: { exception_id: string; status: string; created_at: string }[];
};

export async function healthcare(path: string, init: RequestInit = {}) {
  const response = await apiFetch(`/healthcare/${path}`, { cache: "no-store", ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.detail ?? body?.branch ?? body?.non_field_errors ?? body;
    throw new Error(typeof message === "string" ? message : message ? JSON.stringify(message) : `Request failed (${response.status}).`);
  }
  return response;
}

export function useData<T>(path: string | null, revision: number): { data?: T; error?: string } {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  const key = `${path}:${revision}`;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    healthcare(path, { signal: controller.signal })
      .then((response) => response.json())
      .then((data: T) => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch((error: Error) => { if (!controller.signal.aborted) setState({ key, error: error.message }); });
    return () => controller.abort();
  }, [path, key]);
  return state?.key === key ? state : {};
}

export function Field({ label: title, children }: {
  label: string;
  children: ReactElement<{ id?: string; "aria-label"?: string }>;
}) {
  const id = useId();
  return <div className="grid gap-1 text-sm font-medium">
    <label htmlFor={id}>{title}</label>
    {cloneElement(children, { id, "aria-label": title })}
  </div>;
}

function TextField({ name, title, type = "text", required = false, pattern }: {
  name: string; title: string; type?: string; required?: boolean; pattern?: string;
}) {
  return <Field label={title}><UiInput name={name} type={type} required={required} pattern={pattern} /></Field>;
}

export function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <p>No records match the current view.</p>;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead><tr className="border-b">{headings.map((heading) => <th key={heading} scope="col" className="p-3">{heading}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i} className="border-b">{row.map((cell, j) => <td key={j} className="p-3">{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

function DepartmentEditor({ member, branches, busy, save }: {
  member: DepartmentMember; branches: Options["branches"]; busy: boolean;
  save: (data: { restricted: boolean; grants: DepartmentGrant[] }) => void;
}) {
  const [restricted, restrict] = useState(member.restricted);
  const [grants, setGrants] = useState(member.grants);
  return <form className={panel} onSubmit={(event) => {
    event.preventDefault();
    save({ restricted, grants: restricted ? grants : [] });
  }}>
    <UiH2>{member.email}</UiH2>
    <Field label="Access mode"><UiSelect value={restricted ? "restricted" : "workspace"} onChange={(event) => restrict(event.target.value === "restricted")}>
      <option value="workspace">All departments in accessible branches</option>
      <option value="restricted">Only assigned departments</option>
    </UiSelect></Field>
    {restricted && <>
      {grants.map((grant, index) => <div className={formLayout} key={index}>
        <Field label={`Grant ${index + 1} branch`}><UiSelect required value={grant.branch} onChange={(event) => {
          setGrants(grants.map((row, rowIndex) => rowIndex === index ? { ...row, branch: event.target.value } : row));
        }}><option value="">Select branch</option>{branches.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</UiSelect></Field>
        <Field label={`Grant ${index + 1} department`}><UiInput required value={grant.department} pattern="[a-zA-Z0-9_-]+" onChange={(event) => {
          setGrants(grants.map((row, rowIndex) => rowIndex === index ? { ...row, department: event.target.value } : row));
        }} /></Field>
        <UiButton type="button" onClick={() => setGrants(grants.filter((_, rowIndex) => rowIndex !== index))}>Remove grant {index + 1}</UiButton>
      </div>)}
      <UiButton type="button" disabled={grants.length >= 100} onClick={() => setGrants([...grants, { branch: "", department: "" }])}>Add grant</UiButton>
      {!grants.length && <p>This member has no department access with an empty grant list.</p>}
    </>}
    <div><UiButton type="submit" disabled={busy}>Save department access</UiButton></div>
  </form>;
}

export function Pagination<T>({ data, number, update }: { data: Page<T>; number: number; update: (value: number) => void }) {
  return <div className="flex items-center gap-3">
    <UiButton disabled={!data.previous} onClick={() => update(number - 1)}>Previous</UiButton>
    <span>Page {number} · {data.count} records</span>
    <UiButton disabled={!data.next} onClick={() => update(number + 1)}>Next</UiButton>
  </div>;
}

export function Load<T>({ state, children }: { state: { data?: T; error?: string }; children: (data: T) => ReactNode }) {
  if (state.error) return <UiAlert role="alert">{state.error}</UiAlert>;
  if (!state.data) return <p role="status">Loading…</p>;
  return children(state.data);
}

function Metrics({ values, currency }: { values: Record<string, number | string>; currency: string }) {
  const formatter = new Intl.NumberFormat(undefined, { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "INR" });
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(values).map(([key, value]) =>
    <UiCard key={key}><UiCardContent><p className="text-sm">{metricNames[key] ?? label(key)}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{key.endsWith("_count") ? value : formatter.format(Number(value))}</p>
    </UiCardContent></UiCard>)}</div>;
}

function Trends({ data }: { data: Overview }) {
  const months = new Map<string, { month: string; billed?: number; invoiced?: number }>();
  data.trend?.forEach(({ month, billed }) => months.set(month, { month, billed: Number(billed) }));
  data.procurement_trend?.forEach(({ month, invoiced }) => months.set(month, { ...months.get(month), month, invoiced: Number(invoiced) }));
  if (!months.size) return null;
  const rows = [...months.values()].sort((left, right) => left.month.localeCompare(right.month));
  return <UiCard><UiCardContent className="space-y-3">
    <UiH2>Revenue and supplier invoices by month</UiH2>
    <div className="h-64" role="img" aria-label="Monthly billed revenue and supplier invoice totals">
      <ResponsiveContainer width="100%" height="100%"><BarChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" tickFormatter={(month: string) => month.slice(0, 7)} />
        <YAxis /><Tooltip /><Legend />
        {data.trend && <Bar dataKey="billed" name="Billed revenue" fill="#157e75" />}
        {data.procurement_trend && <Bar dataKey="invoiced" name="Supplier invoices" fill="#6863aa" />}
      </BarChart></ResponsiveContainer>
    </div>
    <details><summary>View monthly amounts</summary><Table headings={["Month", "Billed revenue", "Supplier invoices"]}
      rows={rows.map((row) => [row.month.slice(0, 7), row.billed ?? "—", row.invoiced ?? "—"])} /></details>
  </UiCardContent></UiCard>;
}

export function HealthcareWorkspace({ section }: { section: Section }) {
  const access = useContext(WorkspaceAccessContext);
  const writable = access?.workspace_writable !== false;
  const allowed = canOpenWorkspacePage(section === "overview" ? "/healthcare" : `/healthcare/${section}`, access);
  const [branch, setBranch] = useState(() => activeBranchId());
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [pageNumber, setPageNumber] = useState(1);
  const [rulesPage, setRulesPage] = useState(1);
  const [days, setDays] = useState("30");
  const [revision, setRevision] = useState(0);
  const [selected, select] = useState("");
  const [site, setSite] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [reportChoice, setReportChoice] = useState("");
  const [snapshot, setSnapshot] = useState<number | null>(null);
  const [member, setMember] = useState<DepartmentMember | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (section !== "revenue") return;
    const params = new URLSearchParams(window.location.search);
    const exception = params.get("exception");
    if (!exception || !/^[a-f0-9-]{36}$/i.test(exception)) return;
    select(exception);
    const selectedBranch = params.get("branch");
    setBranch(selectedBranch === "all" ? "" : selectedBranch || "");
  }, [section]);
  const options = useData<Options>(allowed ? "options?branch=all" : null, revision);
  const procurement = options.data?.procurement === true;
  const query = new URLSearchParams({ ...filters, branch: branch || "all", page: String(pageNumber) });
  const branchQuery = new URLSearchParams({ branch: branch || "all" });
  const requestPath = (name: string) => `${name}?${branchQuery}`;
  const overview = useData<Overview>(allowed && section === "overview" ? `overview?${query}` : null, revision);
  const exceptions = useData<Page<Exception>>(allowed && section === "revenue" ? `exceptions?${query}` : null, revision);
  const detail = useData<Detail>(allowed && selected && section === "revenue" ? requestPath(`exceptions/${selected}`) : null, revision);
  const rules = useData<Page<Rule>>(allowed && section === "revenue" ? `rules?page=${rulesPage}` : null, revision);
  const invoices = useData<Page<Invoice>>(allowed && section === "procurement" && procurement ? `procurement?${query}` : null, revision);
  const candidates = useData<InvoiceCandidate[]>(allowed && section === "procurement" && procurement && writable && options.data?.procurement_write
    ? `procurement?${branchQuery}&candidates=1&search=${encodeURIComponent(supplierSearch)}` : null, revision);
  const inventory = useData<Inventory>(allowed && section === "inventory" ? `inventory?${branchQuery}&days=${days}` : null, revision);
  const choices = useData<StockChoices>(allowed && branch && section === "inventory" && writable && options.data?.inventory_write
    ? requestPath("inventory/options") : null, revision);
  const types = useData<ReportType[]>(allowed && section === "reports" ? "reports" : null, 0);
  const reportId = types.data?.some((row) => row.id === reportChoice) ? reportChoice : types.data?.[0]?.id;
  const reportPath = reportId ? `reports?${query}&report=${reportId}` : null;
  const currentReport = useData<Report>(reportPath, revision);
  const schedules = useData<Schedule[]>(allowed && section === "reports" ? "report-schedules" : null, revision);
  const scheduledReport = useData<Report>(allowed && section === "reports" && snapshot ? `report-schedules/${snapshot}` : null, revision);
  const members = useData<Page<DepartmentMember>>(allowed && section === "settings" && options.data?.department_admin
    ? `department-access?page=${pageNumber}` : null, revision);
  const canSchedule = ["OWNER", "FINANCE", "PURCHASE", "STORE"].includes(access?.role ?? "");

  async function change(path: string, method: string, success: string, data?: unknown) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await healthcare(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });
      setNotice(success);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, path: string, success: string, upload = false) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      if (path === "procurement") {
        const invoice = String(form.get("invoice"));
        if (!/^[a-f0-9-]{36}$/i.test(invoice)) throw new Error("Enter an ERP supplier invoice ID.");
        path = `procurement/${invoice}`;
      }
      const body = upload ? form : JSON.stringify(Object.fromEntries(form.entries()));
      const response = await healthcare(requestPath(path), { method: "POST", body });
      const result = await response.json();
      setNotice(upload ? `Imported ${result.created} records. ${result.replayed} already present. ${result.exceptions} exceptions detected.` : success);
      setRevision((value) => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function download(path: string, filename: string) {
    try {
      const response = await healthcare(path);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The download failed.");
    }
  }

  if (!access) return <p role="status">Loading workspace access…</p>;
  if (!allowed) return <UiAlert role="alert">Healthcare access is unavailable for this view.</UiAlert>;
  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-5 sm:px-6">
    <header className={panel}>
      {section !== "overview" && <Link href="/healthcare" className="underline">Healthcare</Link>}
      <UiH1>{titles[section]}</UiH1>
    </header>
    <Load state={options}>{(settings) => <>
      {section !== "settings" && <UiCard><UiCardContent>
        <form className={formLayout} onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setFilters(Object.fromEntries([...data.entries()].filter(([key, value]) => key !== "branch" && value).map(([key, value]) => [key, String(value)])));
          setPageNumber(1); select("");
        }}>
          <Field label="Branch"><UiSelect name="branch" value={branch} onChange={(event) => {
            setBranch(event.target.value); setPageNumber(1); select(""); setSite("");
          }}><option value="">All accessible branches</option>
            {settings.branches.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </UiSelect></Field>
          {["overview", "revenue", "procurement", "reports"].includes(section) && reportId !== "inventory" && <>
            {settings.department_scoped ? <Field label="Department code"><UiSelect name="department"><option value="">All accessible departments</option>
              {[...new Set((settings.departments ?? []).filter((row) => !branch || row.branch_id === branch).map((row) => row.department))]
                .sort().map((code) => <option key={code} value={code}>{code}</option>)}</UiSelect></Field>
              : <TextField name="department" title="Department code" pattern="[a-zA-Z0-9_-]+" />}
            <TextField name="start" title="From" type="date" /><TextField name="end" title="To" type="date" />
            {section === "revenue" && <Field label="Status"><UiSelect name="status"><option value="">All statuses</option>
              {statuses.map((status) => <option key={status} value={status}>{label(status)}</option>)}</UiSelect></Field>}
            <UiButton type="submit">Apply filters</UiButton>
          </>}
          {section === "inventory" && <Field label="Expiry window"><UiSelect value={days} onChange={(event) => setDays(event.target.value)}>
            {[30, 60, 90, 180].map((day) => <option key={day} value={day}>{day} days</option>)}</UiSelect></Field>}
        </form>
      </UiCardContent></UiCard>}
      {error && <UiAlert role="alert">{error}</UiAlert>}
      {notice && <UiAlert role="status">{notice}</UiAlert>}
      {section === "overview" && <Load state={overview}>{(data) => <>
        <Metrics values={{ ...data.revenue, ...data.procurement, ...data.inventory }} currency={settings.currency} />
        <Trends data={data} />
        {(data.alerts || data.activity) && <div className="grid gap-4 xl:grid-cols-2">
          <UiCard><UiCardContent className={panel}><UiH2>Revenue exceptions needing attention</UiH2>
            <Table headings={["Finding", "Department", "Severity", "Status"]}
              rows={(data.alerts ?? []).map((row) => [
                <Link key={row.id} className="underline" href={`/healthcare/revenue?exception=${row.id}&${branchQuery}`}>{row.label}</Link>,
                row.department, label(row.severity), label(row.status),
              ])} />
          </UiCardContent></UiCard>
          <UiCard><UiCardContent className={panel}><UiH2>Recent review activity</UiH2>
            <Table headings={["Decision", "Time"]}
              rows={(data.activity ?? []).map((row) => [
                <Link key={row.exception_id} className="underline" href={`/healthcare/revenue?exception=${row.exception_id}&${branchQuery}`}>{label(row.status)}</Link>,
                new Date(row.created_at).toLocaleString(),
              ])} />
          </UiCardContent></UiCard>
        </div>}
        <div className="flex flex-wrap gap-4">{(["revenue", "procurement", "inventory", "reports", "settings"] as const).map((name) =>
          canOpenWorkspacePage(`/healthcare/${name}`, access) && <Link key={name} className="underline" href={`/healthcare/${name}`}>{titles[name]}</Link>)}</div>
      </>}</Load>}
      {section === "import" && <UiCard><UiCardContent className={panel}>
        <UiButton onClick={() => download("import", "healthcare-services.csv")}>Download CSV template</UiButton>
        {settings.revenue_write && writable && <form className={formLayout} onSubmit={(event) => submit(event, "import", "", true)}>
          <Field label="CSV or Excel file"><UiInput type="file" name="file" accept=".csv,.xlsx" required /></Field>
          <UiButton type="submit" disabled={busy || !branch}>Import evidence</UiButton>
          {!branch && <p>Select a branch to import evidence.</p>}
        </form>}
        <p>Use one row per service with opaque source and invoice references. Keep patient names and clinical notes out of the file.</p>
      </UiCardContent></UiCard>}
      {section === "revenue" && <>
        <UiCard><UiCardContent className={panel}><UiH2>Exception queue</UiH2>
          <Load state={exceptions}>{(data) => <>
            <Table headings={["Finding", "Service date", "Department", "Difference", "Status", "Review"]}
              rows={data.results.map((row) => [row.label, row.service_date, row.department, row.difference, label(row.status),
                <UiButton key={row.id} onClick={() => select(row.id)}>Open</UiButton>])} />
            <Pagination data={data} number={pageNumber} update={(value) => { setPageNumber(value); select(""); }} />
          </>}</Load>
        </UiCardContent></UiCard>
        {selected && <UiCard><UiCardContent className={panel}><Load state={detail}>{(row) => <>
          <div className="flex justify-between gap-3"><UiH2>{row.label}</UiH2><UiButton onClick={() => select("")}>Close detail</UiButton></div>
          <p>{label(row.kind)} · {row.source}/{row.source_id} · {row.invoice_reference || "No invoice reference"}</p>
          <p>Expected {row.expected} · Actual {row.actual} · Recovered {row.recovered_amount} {settings.currency}</p>
          {row.evidence && Object.keys(row.evidence).length > 0 &&
            <Table headings={["Evidence", "Value"]} rows={Object.entries(row.evidence).map(([key, value]) => [label(key), String(value)])} />}
          <Table headings={["Date", "Status", "Evidence reference"]} rows={row.history.map((entry) => [
            new Date(entry.created_at).toLocaleString(), label(entry.status), entry.evidence_reference,
          ])} />
          {writable && row.actions.length > 0 && <form className={formLayout} onSubmit={(event) => submit(event, `exceptions/${row.id}`, "Decision recorded.")}>
            <input type="hidden" name="version" value={row.version} />
            <Field label="Decision"><UiSelect name="status" key={row.version}>
              {row.actions.map((status) => <option key={status} value={status}>{label(status)}</option>)}</UiSelect></Field>
            <TextField name="evidence_reference" title="Evidence reference" required />
            {row.actions.includes("RECOVERED") && <TextField name="recovered_amount" title="Recovery amount" required />}
            <UiButton type="submit" disabled={busy}>Record decision</UiButton>
          </form>}
        </>}</Load></UiCardContent></UiCard>}
        <UiCard><UiCardContent className={panel}><UiH2>Rule revisions</UiH2>
          <Load state={rules}>{(data) => <>
            <Table headings={["Rule", "Service type", "Source", "Effective", "Tolerance", "Severity", "Enabled"]}
              rows={data.results.map((row) => [label(row.code), row.kind || "All", row.source || "All", row.effective_date, row.tolerance, row.severity, row.enabled ? "Yes" : "No"])} />
            <Pagination data={data} number={rulesPage} update={setRulesPage} />
          </>}</Load>
          {writable && settings.rule_write && <form className={formLayout} onSubmit={(event) => submit(event, "rules", "Rule revision saved.")}>
            <Field label="Rule"><UiSelect name="code">{codes.map((code) => <option key={code} value={code}>{label(code)}</option>)}</UiSelect></Field>
            <Field label="Service type"><UiSelect name="kind"><option value="">All</option>
              {kinds.map((kind) => <option key={kind} value={kind}>{label(kind)}</option>)}</UiSelect></Field>
            <TextField name="source" title="Source code" /><TextField name="effective_date" title="Effective date" type="date" required />
            <TextField name="tolerance" title="Amount tolerance" required />
            <Field label="Severity"><UiSelect name="severity">{["HIGH", "MEDIUM", "LOW"].map((value) => <option key={value} value={value}>{label(value)}</option>)}</UiSelect></Field>
            <Field label="Enabled"><UiSelect name="enabled"><option value="true">Yes</option><option value="false">No</option></UiSelect></Field>
            <UiButton type="submit" disabled={busy}>Save revision</UiButton>
          </form>}
        </UiCardContent></UiCard>
      </>}
      {section === "procurement" && procurement && <UiCard><UiCardContent className={panel}>
        <div className="flex flex-wrap gap-4">
          {([["/invoices", "Supplier invoices"], ["/purchase-orders", "Purchase orders"], ["/grns", "Goods receipts"], ["/reconciliation", "ERP reconciliation"]] as const)
            .filter(([href]) => canOpenWorkspacePage(href, access))
            .map(([href, title]) => <Link key={href} href={href} className="underline">{title}</Link>)}
        </div>
        {writable && settings.procurement_write && <div className={panel}>
          <form className={formLayout} onSubmit={(event) => {
            event.preventDefault();
            setSupplierSearch(String(new FormData(event.currentTarget).get("invoice_search") ?? ""));
          }}>
            <TextField name="invoice_search" title="Invoice number or supplier" />
            <UiButton type="submit">Find ERP invoices</UiButton>
          </form>
          <Load state={candidates}>{(rows) => rows.length > 0 ? <form className={formLayout} onSubmit={(event) => submit(event, "procurement", "Supplier reconciliation run recorded.")}>
            <Field label="ERP supplier invoice"><UiSelect name="invoice" required><option value="">Select invoice</option>
              {rows.map((row) => <option key={row.id} value={row.id}>{row.invoice_number || row.id} · {row.supplier_name}</option>)}
            </UiSelect></Field>
            <TextField name="department" title="Department code" required />
            <UiButton type="submit" disabled={busy}>Run three-way matching</UiButton>
          </form> : <p>No unassigned ERP invoices found.</p>}</Load>
        </div>}
        <Load state={invoices}>{(data) => <>
          <Table headings={["Invoice", "Date", "Department", "Purchase order", "Amount", "Reconciliation"]}
            rows={data.results.map((row) => [row.number || row.id, row.date, row.department, row.purchase_order, row.amount, row.reconciliation ? label(row.reconciliation) : "Pending"])} />
          <Pagination data={data} number={pageNumber} update={setPageNumber} />
        </>}</Load>
      </UiCardContent></UiCard>}
      {section === "procurement" && !procurement && <UiAlert role="alert">Purchase order and goods receipt matching is unavailable.</UiAlert>}
      {section === "reports" && <>
        <UiCard><UiCardContent className={panel}>
          <Load state={types}>{(items) => items.length > 0 ? <>
            <Field label="Report"><UiSelect value={reportId} onChange={(event) => { setReportChoice(event.target.value); setSnapshot(null); }}>
              {items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </UiSelect></Field>
            <Load state={currentReport}>{(report) => <>
              <UiH2>{report.title}</UiH2>
              {report.truncated && <UiAlert role="status">Showing 2,000 rows. Narrow the filters to export the report.</UiAlert>}
              <div className="flex flex-wrap gap-2">{(["csv", "pdf"] as const).map((format) =>
                <UiButton key={format} disabled={report.truncated} onClick={() => download(`${reportPath}&export=${format}`, `healthcare-${reportId}.${format}`)}>
                  Export {format.toUpperCase()}
                </UiButton>)}</div>
              <Table headings={report.columns} rows={report.rows} />
            </>}</Load>
            {writable && canSchedule && reportId && <form className={formLayout} onSubmit={(event) => {
              event.preventDefault();
              const interval = new FormData(event.currentTarget).get("interval_days");
              void change("report-schedules", "POST", "Report schedule created.", { report: reportId, interval_days: Number(interval) });
            }}>
              <Field label="Repeat"><UiSelect name="interval_days"><option value="1">Every day</option><option value="7">Every 7 days</option>
                <option value="30">Every 30 days</option></UiSelect></Field>
              <UiButton type="submit" disabled={busy}>Schedule report</UiButton>
              <p>Scheduled reports use your accessible branches and the last 30 days.</p>
            </form>}
          </> : <p>No reports are available for your role.</p>}</Load>
        </UiCardContent></UiCard>
        <UiCard><UiCardContent className={panel}><UiH2>My scheduled reports</UiH2>
          <Load state={schedules}>{(rows) => <Table headings={["Report", "Next run", "Latest report", "Actions"]}
            rows={rows.map((row) => [types.data?.find((type) => type.id === row.report)?.title ?? label(row.report),
              new Date(row.next_run).toLocaleString(), row.ready && row.last_run ? new Date(row.last_run).toLocaleString() : "Waiting",
              <div className="flex flex-wrap gap-2" key={row.id}>
                <UiButton onClick={() => setSnapshot(row.id)} disabled={!row.ready}>Open report</UiButton>
                {writable && <UiButton disabled={busy} onClick={() => {
                  setSnapshot(null);
                  void change(`report-schedules/${row.id}`, "DELETE", "Report schedule removed.");
                }}>Remove schedule</UiButton>}
              </div>])} />}</Load>
          {snapshot && <Load state={scheduledReport}>{(report) => <>
            <UiH2>Latest {report.title.toLowerCase()} snapshot</UiH2>
            <div className="flex flex-wrap gap-2">{(["csv", "pdf"] as const).map((format) =>
              <UiButton key={format} disabled={report.truncated} onClick={() => download(
                `report-schedules/${snapshot}?export=${format}`, `healthcare-scheduled.${format}`,
              )}>Export snapshot {format.toUpperCase()}</UiButton>)}</div>
            <Table headings={report.columns} rows={report.rows} />
          </>}</Load>}
        </UiCardContent></UiCard>
      </>}
      {section === "settings" && (settings.department_admin ? <UiCard><UiCardContent className={panel}>
        <Load state={members}>{(data) => <>
          <Table headings={["Member", "Role", "Department access", "Grants", "Action"]} rows={data.results.map((row) => [
            row.email, label(row.role), row.restricted ? "Assigned departments" : "Workspace", row.grants.length,
            writable && row.id !== settings.membership_id ? <UiButton key={row.id} onClick={() => setMember(row)}>Edit {row.email}</UiButton> : "—",
          ])} />
          <Pagination data={data} number={pageNumber} update={(number) => { setMember(null); setPageNumber(number); }} />
        </>}</Load>
        {member && writable && <DepartmentEditor key={member.id} member={member} branches={settings.branches} busy={busy} save={(data) => {
          void change(`department-access/${member.id}`, "PUT", "Department access saved.", data);
        }} />}
      </UiCardContent></UiCard> : <UiAlert role="alert">Department access requires an organization-wide owner.</UiAlert>)}
      {section === "inventory" && <Load state={inventory}>{(data) => <>
        <Metrics values={{ valuation: data.valuation, expiring_count: data.expiring_count, expired_count: data.expired_count, low_count: data.low_count }} currency={settings.currency} />
        <UiCard><UiCardContent className={panel}><UiH2>Expiry risk · {days} days</UiH2>
          <Table headings={["Item", "Batch", "Expiry", "Location", "Quantity"]}
            rows={data.lots.map((row) => [row.balance__stock_item__code, row.batch, row.expiry, row.balance__location__code, row.quantity])} />
        </UiCardContent></UiCard>
        <UiCard><UiCardContent className={panel}><UiH2>Low stock</UiH2>
          <Table headings={["Item", "Available", "Reorder level", "Suggested quantity"]}
            rows={data.low_stock.map((row) => [`${row.code} · ${row.name}`, row.available, row.reorder_level, row.suggested])} />
        </UiCardContent></UiCard>
        {writable && settings.inventory_write && <UiCard><UiCardContent className={panel}><UiH2>Pick by earliest expiry</UiH2>
          {!branch ? <p>Select a branch to pick inventory.</p> : <Load state={choices}>{(stock) =>
            <form className={formLayout} onSubmit={(event) => submit(event, "inventory", "Stock picked into the ERP packing area.")}>
              <Field label="Warehouse"><UiSelect name="site" value={site} onChange={(event) => setSite(event.target.value)} required>
                <option value="">Select warehouse</option>
                {stock.locations.filter((row) => row.location_type === "WAREHOUSE").map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </UiSelect></Field>
              <Field label="Item"><UiSelect name="item" required><option value="">Select item</option>
                {stock.items.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</UiSelect></Field>
              {["packing", "staging"].map((type) => <Field key={type} label={label(type)}>
                <UiSelect name={type} key={site + type} required><option value="">Select location</option>
                  {stock.locations.filter((row) => row.location_type === type.toUpperCase() &&
                    (row.parent_id === site || row.parent__parent_id === site)).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                </UiSelect>
              </Field>)}
              <TextField name="quantity" title="Quantity" required /><TextField name="reference" title="Work reference" required />
              <UiButton type="submit" disabled={busy}>Create and pick work order</UiButton>
            </form>}
          </Load>}
        </UiCardContent></UiCard>}
      </>}</Load>}
    </>}</Load>
  </main>;
}
