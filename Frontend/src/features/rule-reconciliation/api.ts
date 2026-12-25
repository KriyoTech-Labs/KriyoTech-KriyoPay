import { apiFetch } from "@/lib/api";

const BASE = "rule-reconciliation";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${BASE}${path}`, init);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      message = body?.error?.message || body?.detail || message;
    } catch {
      // Keep the status message when the error body is not JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function json(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export type ReconciliationStatus =
  | "DRAFT"
  | "PENDING_RECONCILIATION"
  | "MATCHED"
  | "PARTIALLY_MATCHED"
  | "MISMATCHED"
  | "DUPLICATE"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED";

export type RuleStatus = "PASS" | "FAIL" | "WARN" | "SKIP";

export type ComparisonRow = {
  field: string;
  invoice: string;
  purchase_order: string;
  grn: string;
  result: string;
  rule: string;
};

export type RuleResult = {
  rule_code: string;
  status: RuleStatus;
  severity: string;
  expected: string;
  actual: string;
  difference: string;
  tolerance: string;
  message: string;
  evidence: Record<string, unknown>;
};

export type RuleRun = {
  id: string;
  run_number: number;
  status: string;
  rules_version: string;
  totals: Record<string, unknown>;
  comparison_rows: ComparisonRow[];
  summary: {
    rules_passed: number;
    rules_failed: number;
    rules_warned: number;
    exceptions: number;
    partial: boolean;
  };
  config_snapshot: Record<string, string>;
  started_at: string;
  completed_at: string | null;
  rule_results: RuleResult[];
  line_comparisons: Array<{
    invoice_line_id: string | null;
    purchase_order_line_id: string | null;
    grn_line_ids: string[];
    status: string;
    values: Record<string, string>;
    exceptions: string[];
  }>;
};

export type ReconciliationException = {
  id: string;
  invoice_id: string;
  invoice_number?: string;
  code: string;
  description: string;
  expected_value: string;
  actual_value: string;
  severity: string;
  priority: string;
  blocking: boolean;
  status: string;
  assigned_to_id?: string | null;
  assigned_to?: string | null;
  resolution_action: string;
  resolution_note: string;
  override_reason: string;
  details: Record<string, unknown>;
  sla_due_at?: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type ReconciliationSummary = {
  id: string;
  invoice_id: string;
  invoice_number: string;
  invoice_date: string | null;
  due_date: string | null;
  po_number: string;
  supplier_name: string;
  supplier_gstin: string;
  vendor_name: string | null;
  invoice_total: string;
  taxable_total: string;
  gst_total: string;
  invoice_status: string;
  status: ReconciliationStatus;
  approval_status: string;
  rules_version: string;
  run_number: number;
  last_run_status: string | null;
  duplicate_of_id: string | null;
  summary: Record<string, unknown>;
  open_exceptions: number;
  approved_by_id: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
};

export type ReconciliationDetail = ReconciliationSummary & {
  last_run: RuleRun | null;
  runs: RuleRun[];
  exceptions: ReconciliationException[];
  identity: Record<string, string | null> | null;
  lines: Array<Record<string, string>>;
};

export type DashboardData = {
  kpis: {
    total_invoices: number;
    matched: number;
    partially_matched: number;
    mismatched: number;
    duplicates: number;
    under_review: number;
    pending_approvals: number;
    approved: number;
    rejected: number;
    total_value: string;
    reconciled_value: string;
    outstanding_value: string;
    mismatched_value: string;
  };
  charts: {
    status_breakdown: Array<{ status: string; count: number }>;
    matched_vs_mismatched: Array<{ label: string; count: number }>;
    monthly_trend: Array<{ month: string; total: number; matched: number; mismatched: number; amount: string }>;
    monthly_amounts: Array<{ month: string; total: number; matched: number; mismatched: number; amount: string }>;
    supplier_breakdown: Array<{ supplier: string; total: number; matched: number; mismatched: number; amount: string }>;
    exception_codes: Array<{ code: string; count: number }>;
  };
};

export type RuleConfigData = {
  reuse_matching_setting: boolean;
  amount_tolerance_amount: string;
  amount_tolerance_percent: string;
  rate_tolerance_amount: string;
  rate_tolerance_percent: string;
  quantity_tolerance_amount: string;
  quantity_tolerance_percent: string;
  tax_tolerance_amount: string;
  tax_tolerance_percent: string;
  allow_partial_delivery: boolean;
  allow_partial_invoicing: boolean;
  require_grn: boolean;
  require_approved_vendor: boolean;
  version: number;
  updated_at: string;
  effective: Record<string, string>;
};

export type Paginated<T> = {
  count: number;
  page: number;
  page_size: number;
  num_pages: number;
  results: T[];
};

export type AuditEntry = {
  id: string;
  action: string;
  object_type: string;
  object_id: string;
  actor_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export const ruleReconciliationApi = {
  dashboard: (params: Record<string, string> = {}) =>
    request<DashboardData>(`/dashboard${query(params)}`),
  invoices: (params: Record<string, string> = {}) =>
    request<Paginated<ReconciliationSummary>>(`/invoices${query(params)}`),
  invoice: (id: string) => request<ReconciliationDetail>(`/invoices/${id}`),
  registerInvoice: (payload: Record<string, unknown>) =>
    request<{ invoice_id: string; reconciliation: ReconciliationDetail }>(
      "/invoices",
      json("POST", payload),
    ),
  uploadInvoice: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{
      invoice_id: string;
      reconciliation: ReconciliationDetail;
      extraction: { fields: Record<string, string>; lines: unknown[]; warnings: string[]; provider: string };
    }>("/invoices/upload", { method: "POST", body: form });
  },
  reviewInvoice: (id: string, payload: Record<string, unknown>) =>
    request<ReconciliationDetail>(`/invoices/${id}`, json("PATCH", payload)),
  runRules: (id: string) =>
    request<{ run_id: string; run_number: number; status: string; reconciliation: ReconciliationDetail }>(
      `/invoices/${id}/run`,
      { method: "POST" },
    ),
  submitForApproval: (id: string) =>
    request<ReconciliationDetail>(`/invoices/${id}/submit-for-approval`, { method: "POST" }),
  approve: (id: string, note: string) =>
    request<ReconciliationDetail>(`/invoices/${id}/approve`, json("POST", { note })),
  reject: (id: string, reason: string) =>
    request<ReconciliationDetail>(`/invoices/${id}/reject`, json("POST", { reason })),
  exceptions: (params: Record<string, string> = {}) =>
    request<Paginated<ReconciliationException>>(`/exceptions${query(params)}`),
  assignException: (id: string, assigned_to_id: string | null) =>
    request<{ id: string; status: string; assigned_to_id: string | null }>(
      `/exceptions/${id}/assign`,
      json("POST", { assigned_to_id }),
    ),
  resolveException: (id: string, action: string, note: string) =>
    request<{ id: string; status: string; resolution_action: string; resolution_note: string }>(
      `/exceptions/${id}/resolve`,
      json("POST", { action, note }),
    ),
  config: () => request<RuleConfigData>("/config"),
  updateConfig: (payload: Partial<RuleConfigData>) =>
    request<RuleConfigData>("/config", json("PATCH", payload)),
  auditLogs: () => request<{ results: AuditEntry[] }>("/audit-logs"),
};

function query(params: Record<string, string>) {
  const entries = Object.entries(params).filter(([, value]) => value !== "" && value != null);
  if (!entries.length) return "";
  return `?${new URLSearchParams(entries).toString()}`;
}
