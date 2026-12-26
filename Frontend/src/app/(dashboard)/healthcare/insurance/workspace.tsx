"use client";

import Link from "next/link";
import { useContext, useState, type FormEvent, type ReactNode } from "react";
import { UiAlert, UiButton, UiCard, UiCardContent, UiH1, UiH2, UiInput, UiSelect } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { activeBranchId } from "@/lib/api";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

import { Field, Load, Pagination, Table, healthcare, useData } from "../workspace";

type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };
type Provider = { id: string; code: string; name: string; kind: string; active: boolean };
type Policy = { id: string; policy_reference: string; department: string; insurer_name: string; verified: boolean;
  valid_from: string; valid_until: string; preauthorization_required: boolean };
type Claim = { id: string; source_reference: string; policy: string; payer: string; department: string; status: string;
  workflow_status: string; version: number; expected: string; received: string; outstanding: string;
  claimed_amount: string; service_date: string };
type Check = { rule_code: string; status: string; message: string; expected: string; actual: string };
type Receipt = { id: string; reference: string; amount: string; status: string; journal_number: string; creator: string;
  received_on?: string; journal_status?: string;
  cash_account?: { code: string; name: string }; receivable_account?: { code: string; name: string } };
type ClaimDetail = Claim & { billed_amount: string; contractual_deduction: string; preauthorization_reference: string;
  preauthorized_amount: string | null; evidence: Record<string, string>; checks: Check[];
  history: { action: string; reference: string; detail: { reason?: string; checks?: Check[] }; created_at: string }[];
  settlements: Receipt[] };
type Account = { id: string; code: string; name: string };
type Options = { branches: { id: string; name: string }[]; currency: string; department_admin?: boolean };
type Aging = { as_of: string; attempted: number; rejected: number; buckets: { label: string; count: number; outstanding: string }[] };
type FormValues = Record<string, FormDataEntryValue>;
type Mutation = (path: string, body: object, success: string, method?: string) => Promise<boolean>;

const layout = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
const nice = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase());
const today = () => new Date().toLocaleDateString("en-CA");

function Input({ name, title, type = "text", value, required = true }: {
  name: string; title: string; type?: string; value?: string; required?: boolean;
}) {
  return <Field label={title}><UiInput name={name} type={type} defaultValue={value} required={required}
    step={type === "number" ? "0.01" : undefined} min={type === "number" ? "0" : undefined} /></Field>;
}

function Select({ name, title, children, required = true, value }: {
  name: string; title: string; children: ReactNode; required?: boolean; value?: string;
}) {
  return <Field label={title}><UiSelect name={name} defaultValue={value} required={required}>{children}</UiSelect></Field>;
}

function Form({ children, submit, button, busy }: {
  children: ReactNode; submit: (values: FormValues) => void; button: string; busy: boolean;
}) {
  return <form className="space-y-3" onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit(Object.fromEntries(new FormData(event.currentTarget)));
  }}><div className={layout}>{children}</div><UiButton type="submit" disabled={busy}>{button}</UiButton></form>;
}

function ClaimEditor({ claim, policies, busy, submit }: {
  claim?: ClaimDetail; policies: Policy[]; busy: boolean; submit: (values: object) => void;
}) {
  return <Form busy={busy} button={claim ? "Save claim changes" : "Create claim"} submit={(values) => {
    const { invoice, service, referral, preauthorized_amount, ...fields } = values;
    submit({ ...fields, preauthorized_amount: preauthorized_amount || null,
      ...(claim ? { version: claim.version } : {}),
      evidence: Object.fromEntries(Object.entries({ invoice, service, referral }).filter((entry) => entry[1])) });
  }}>
    {!claim && <Select name="policy" title="Claim policy"><option value="">Choose policy</option>
      {policies.map((policy) => <option key={policy.id} value={policy.id}>{policy.policy_reference} · {policy.department}</option>)}
    </Select>}
    <Input name="source_reference" title="Claim source reference" value={claim?.source_reference} />
    <Input name="service_date" title="Service date" type="date" value={claim?.service_date} />
    <Input name="billed_amount" title="Gross billed amount" type="number" value={claim?.billed_amount} />
    <Input name="contractual_deduction" title="Contractual deduction" type="number" value={claim?.contractual_deduction ?? "0"} />
    <Input name="claimed_amount" title="Claimed amount" type="number" value={claim?.claimed_amount} />
    <Input name="preauthorization_reference" title="Preauthorization reference" value={claim?.preauthorization_reference} required={false} />
    <Input name="preauthorized_amount" title="Preauthorized amount" type="number" value={claim?.preauthorized_amount ?? undefined} required={false} />
    <Input name="invoice" title="Invoice evidence reference" value={claim?.evidence.invoice} required={false} />
    <Input name="service" title="Service evidence reference" value={claim?.evidence.service} required={false} />
    <Input name="referral" title="Referral evidence reference" value={claim?.evidence.referral} required={false} />
  </Form>;
}

function ClaimRecord({ claim, accounts, loadAccounts, accountPage, setAccountPage, writable, busy, userId, change }: {
  claim: ClaimDetail; accounts: ReturnType<typeof useData<Page<Account>>>; loadAccounts: boolean;
  accountPage: number; setAccountPage: (page: number) => void; writable: boolean; busy: boolean; userId?: string; change: Mutation;
}) {
  const endpoint = `insurance/claims/${claim.id}`;
  const draft = ["DRAFT", "READY", "REJECTED"].includes(claim.workflow_status);
  const mayReject = claim.workflow_status === "SUBMITTED" && claim.settlements.every((row) => row.status === "CANCELLED");
  return <UiCard><UiCardContent className="space-y-4">
    <UiH2>{claim.source_reference} · {nice(claim.status)}</UiH2>
    <p>{claim.payer} · {claim.department} · Expected {claim.expected} · Received {claim.received} · Outstanding {claim.outstanding}</p>
    <Table headings={["Rule", "Result", "Details"]} rows={claim.checks.map((check) => [nice(check.rule_code), nice(check.status), check.message])} />
    {draft && writable && <details><summary>Edit claim evidence</summary><ClaimEditor key={claim.version} claim={claim} policies={[]}
      busy={busy} submit={(data) => { void change(endpoint, data, "Claim updated.", "PUT"); }} /></details>}
    {draft && writable && <UiButton disabled={busy} onClick={() => void change(endpoint, { version: claim.version, action: "VALIDATE" }, "Validation recorded.")}>Validate claim</UiButton>}
    {claim.workflow_status === "READY" && writable && <Form busy={busy} button="Record external submission" submit={(fields) => {
      void change(endpoint, { ...fields, version: claim.version, action: "SUBMIT" }, "Submission recorded.");
    }}><Input name="reference" title="Payer submission reference" />
      <Input name="submitted_on" title="Submission date" type="date" value={today()} />
    </Form>}
    {mayReject && writable && <Form busy={busy} button="Record rejection" submit={(fields) => {
      void change(endpoint, { ...fields, version: claim.version, action: "REJECT" }, "Rejection recorded.");
    }}>
      <Input name="reference" title="Payer rejection reference" />
      <Select name="reason" title="Rejection reason">{["DOCUMENTS", "COVERAGE", "AUTHORIZATION", "CODING", "AMOUNT", "OTHER"]
        .map((reason) => <option key={reason} value={reason}>{nice(reason)}</option>)}</Select>
    </Form>}
    <UiH2>Settlements</UiH2>
    <Table headings={["Receipt", "Amount", "ERP journal", "Debit and credit accounts", "Status", "Approval"]} rows={claim.settlements.map((row) => [
      [row.reference, row.received_on].filter(Boolean).join(" · "), row.amount,
      [row.journal_number, row.journal_status && nice(row.journal_status)].filter(Boolean).join(" · "),
      row.cash_account && row.receivable_account ? <div key={row.id}>
        <div>Debit {row.cash_account.code} · {row.cash_account.name}</div>
        <div>Credit {row.receivable_account.code} · {row.receivable_account.name}</div>
      </div> : "—",
      nice(row.status),
      writable && row.status === "PENDING" ? <div key={row.id} className="space-y-2">
        {row.creator !== userId && <UiButton disabled={busy} onClick={() => void change(`${endpoint}/settlements/${row.id}`,
          { version: claim.version }, "Receipt reconciled in the ERP ledger.")}>Reconcile receipt</UiButton>}
        <Form busy={busy} button="Cancel pending receipt" submit={(fields) => {
          void change(`${endpoint}/settlements/${row.id}`, { ...fields, action: "CANCEL", version: claim.version }, "Pending receipt cancelled.");
        }}><Input name="reference" title="Cancellation evidence reference" /></Form>
      </div> : "—",
    ])} />
    {loadAccounts && <details><summary>Record payer receipt</summary><p>Choose the ERP receipt and insurer receivable accounts. Leave the posted journal ID blank to prepare a draft for a second finance user.</p>
      <Load state={accounts}>{(data) => <>
        <Pagination data={data} number={accountPage} update={setAccountPage} />
        <Form busy={busy} button="Record receipt for review" submit={(fields) => {
          const { journal_id, ...rest } = fields;
          void change(`${endpoint}/settlements`, { ...rest, journal_id: journal_id || null, version: claim.version }, "Receipt recorded for review.");
        }}>
          <Input name="reference" title="Receipt reference" />
          <Input name="received_on" title="Receipt date" type="date" value={today()} />
          <Input name="amount" title="Receipt amount" type="number" />
          <Input name="reported_deduction" title="Final payer deduction" type="number" value="0" />
          <Select name="final" title="Remittance type"><option value="false">Interim</option><option value="true">Final</option></Select>
          <Input name="journal_id" title="Existing posted journal ID" required={false} />
          {([["cash_account_id", "ERP receipt account"], ["receivable_account_id", "ERP insurer receivable account"]] as const).map(([id, title]) =>
            <Field label={title} key={id}><UiInput name={id} list="insurance-ledger-accounts" required /></Field>)}
          <datalist id="insurance-ledger-accounts">{data.results.map((row) =>
            <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</datalist>
        </Form>
      </>}</Load>
    </details>}
    <UiH2>Claim history</UiH2>
    <Table headings={["Action", "Reference", "Recorded", "Review notes"]} rows={claim.history.map((row) => [
      nice(row.action), row.reference || "—", new Date(row.created_at).toLocaleString(),
      row.detail.reason ? nice(row.detail.reason) : row.detail.checks?.filter((check) => check.status !== "PASS")
        .map((check) => check.message).join(" ") || "—",
    ])} />
  </UiCardContent></UiCard>;
}

export function InsuranceWorkspace() {
  const access = useContext(WorkspaceAccessContext);
  const allowed = canOpenWorkspacePage("/healthcare/insurance", access);
  const writable = allowed && access?.workspace_writable !== false && ["OWNER", "FINANCE"].includes(access?.role ?? "");
  const [branch, setBranch] = useState(() => activeBranchId());
  const [tab, setTab] = useState<"claims" | "policies" | "providers" | "aging">("claims");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [listPage, setListPage] = useState(1);
  const [policyPage, setPolicyPage] = useState(1);
  const [providerPage, setProviderPage] = useState(1);
  const [accountPage, setAccountPage] = useState(1);
  const [policySearch, searchPolicies] = useState("");
  const [verify, setVerify] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const query = new URLSearchParams({ branch: branch || "all" });
  const path = (name: string) => `${name}?${query}`;
  const options = useData<Options>(allowed ? "options?branch=all" : null, 0);
  const claims = useData<Page<Claim>>(allowed && tab === "claims" ? `${path("insurance/claims")}&page=${listPage}` : null, revision);
  const policies = useData<Page<Policy>>(allowed && (tab === "claims" || tab === "policies")
    ? `${path("insurance/policies")}&page=${policyPage}&search=${encodeURIComponent(policySearch)}` : null, revision);
  const providers = useData<Page<Provider>>(allowed && tab !== "aging" && tab !== "claims"
    ? `insurance/providers?page=${providerPage}` : null, revision);
  const detail = useData<ClaimDetail>(allowed && selected && tab === "claims" ? path(`insurance/claims/${selected}`) : null, revision);
  const loadAccounts = writable && detail.data?.workflow_status === "SUBMITTED" && detail.data.status !== "SETTLED";
  const accounts = useData<Page<Account>>(loadAccounts ? `${path(`insurance/claims/${selected}/accounts`)}&page=${accountPage}` : null, revision);
  const aging = useData<Aging>(allowed && tab === "aging" ? path("insurance/aging") : null, revision);

  const change: Mutation = async (endpoint, body, message, method = "POST") => {
    setBusy(true); setNotice(""); setError("");
    try {
      await healthcare(path(endpoint), { method, body: JSON.stringify(body) });
      setNotice(message); setRevision((value) => value + 1);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The change could not be saved.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!access) return <p role="status">Loading workspace access…</p>;
  if (!allowed) return <UiAlert role="alert">Insurance Claims Intelligence is unavailable for this workspace or role.</UiAlert>;
  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-5 sm:px-6">
    <Link href="/healthcare" className="underline">Healthcare</Link>
    <UiH1>Insurance Claims Intelligence</UiH1>
    <Load state={options}>{(settings) => <>
      <Field label="Branch"><UiSelect value={branch} onChange={(event) => {
        setBranch(event.target.value); setSelected(""); setVerify(""); setListPage(1); setPolicyPage(1);
      }}><option value="">All accessible branches</option>
        {settings.branches.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </UiSelect></Field>
      <nav aria-label="Insurance sections" className="flex flex-wrap gap-3">
        {(["claims", "policies", "providers", "aging"] as const).map((section) =>
          <UiButton key={section} aria-pressed={tab === section} onClick={() => setTab(section)}>{nice(section)}</UiButton>)}
      </nav>
      {notice && <UiAlert role="status">{notice}</UiAlert>}
      {error && <UiAlert role="alert">{error}</UiAlert>}
      {tab === "claims" && <>
        <UiCard><UiCardContent className="space-y-4"><UiH2>Claim register</UiH2>
          <Load state={claims}>{(data) => <>
            <Table headings={["Source", "Payer", "Department", "Status", `Outstanding (${settings.currency})`, "Action"]}
              rows={data.results.map((row) => [row.source_reference, row.payer, row.department, nice(row.status), row.outstanding,
                <UiButton key={row.id} onClick={() => { setSelected(row.id); setAccountPage(1); }}>Open {row.source_reference}</UiButton>])} />
            <Pagination data={data} number={listPage} update={setListPage} />
          </>}</Load>
        </UiCardContent></UiCard>
        {selected && <Load state={detail}>{(claim) => <ClaimRecord claim={claim} accounts={accounts} loadAccounts={loadAccounts}
          accountPage={accountPage} setAccountPage={setAccountPage} writable={writable} busy={busy} change={change} userId={access.id} />}</Load>}
        {writable && <UiCard><UiCardContent className="space-y-3"><UiH2>Prepare claim</UiH2>
          <Form busy={false} button="Find policies" submit={(fields) => { searchPolicies(String(fields.policy_search)); setPolicyPage(1); }}>
            <Input name="policy_search" title="Search policy reference" required={false} />
          </Form>
          <Load state={policies}>{(data) => <>
            <Pagination data={data} number={policyPage} update={setPolicyPage} />
            {data.results.length > 0 ? <ClaimEditor policies={data.results} busy={busy}
              submit={(fields) => { void change("insurance/claims", fields, "Claim created."); }} />
              : <p>Register coverage in Policies before preparing a claim.</p>}
          </>}</Load>
        </UiCardContent></UiCard>}
      </>}
      {tab === "providers" && <UiCard><UiCardContent className="space-y-4"><UiH2>Insurers and administrators</UiH2>
        <Load state={providers}>{(data) => <>
          <Table headings={["Code", "Name", "Type", "Active"]} rows={data.results.map((row) => [row.code, row.name, nice(row.kind), row.active ? "Yes" : "No"])} />
          <Pagination data={data} number={providerPage} update={setProviderPage} />
        </>}</Load>
        {writable && settings.department_admin && <Form busy={busy} button="Add payer organization" submit={(fields) => {
          void change("insurance/providers", fields, "Payer organization added.");
        }}>
          <Input name="code" title="Payer code" /><Input name="name" title="Payer name" />
          <Select name="kind" title="Payer type"><option value="INSURER">Insurer</option><option value="TPA">Third-party administrator</option></Select>
        </Form>}
      </UiCardContent></UiCard>}
      {tab === "policies" && <UiCard><UiCardContent className="space-y-4"><UiH2>Coverage register</UiH2>
        <Load state={policies}>{(data) => <>
          <Table headings={["Policy", "Insurer", "Department", "Coverage period", "Verified", "Action"]} rows={data.results.map((row) => [
            row.policy_reference, row.insurer_name, row.department, `${row.valid_from} to ${row.valid_until}`, row.verified ? "Yes" : "No",
            writable ? <UiButton key={row.id} onClick={() => setVerify(row.id)}>Verify {row.policy_reference}</UiButton> : "—",
          ])} />
          <Pagination data={data} number={policyPage} update={setPolicyPage} />
        </>}</Load>
        {verify && writable && <Form busy={busy} button="Save coverage verification" submit={(fields) => {
          void change(`insurance/policies/${verify}/verify`, fields, "Coverage verification recorded.").then((ok) => { if (ok) setVerify(""); });
        }}><Input name="verification_reference" title="Coverage verification reference" /></Form>}
        {writable && (branch ? <Load state={providers}>{(data) => <>
          <UiH2>Register coverage</UiH2><Pagination data={data} number={providerPage} update={setProviderPage} />
          <Form busy={busy} button="Register policy" submit={(fields) => {
            void change("insurance/policies", { ...fields, tpa: fields.tpa || null }, "Policy registered.");
          }}>
            <Input name="department" title="Department code" />
            {([["insurer", "Insurer", "INSURER"], ["tpa", "Third-party administrator", "TPA"]] as const).map(([key, title, kind]) =>
              <Select name={key} title={title} key={key} required={kind === "INSURER"}><option value="">Choose {title.toLowerCase()}</option>
                {data.results.filter((row) => row.active && row.kind === kind).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>)}
            <Input name="member_reference" title="Opaque member reference" />
            <Input name="policy_reference" title="Policy reference" />
            <Input name="valid_from" title="Coverage starts" type="date" /><Input name="valid_until" title="Coverage ends" type="date" />
            <Select name="preauthorization_required" title="Preauthorization required"><option value="false">No</option><option value="true">Yes</option></Select>
          </Form>
        </>}</Load> : <p>Choose a branch to register coverage.</p>)}
      </UiCardContent></UiCard>}
      {tab === "aging" && <UiCard><UiCardContent className="space-y-4"><UiH2>Insurer receivable aging</UiH2>
        <Load state={aging}>{(data) => <>
          <p>As of {data.as_of} · {data.attempted} submitted claims · {data.rejected} currently rejected</p>
          <Table headings={["Days since first submission", "Open claims", `Outstanding (${settings.currency})`]}
            rows={data.buckets.map((row) => [row.label, row.count, row.outstanding])} />
        </>}</Load>
      </UiCardContent></UiCard>}
    </>}</Load>
  </main>;
}

