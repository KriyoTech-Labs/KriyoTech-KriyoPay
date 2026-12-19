/** Reconciliation TypeScript types matching backend models */

export interface ReconciliationSession {
  id: string;
  name: string;
  status: "CREATED" | "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED";
  scope: {
    invoice_ids?: string[];
    branch_ids?: string[];
    policy?: Record<string, unknown>;
  };
  rules_version: string;
  ml_model_version?: string;
  summary: Record<string, unknown>;
  error: string;
  created_by?: string;
  started_at?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationMatchItem {
  id: string;
  field_name: string;
  expected: string;
  actual: string;
  difference: string;
  status: "PASS" | "FAIL" | "WARN" | "MISSING" | "INFO";
  source: string;
  explanation: string;
}

export interface ReconciliationMatch {
  id: string;
  invoice: string;
  invoice_number: string;
  vendor_name: string;
  session: string;
  outcome: "MATCHED" | "EXCEPTION" | "REVIEW_REQUIRED" | "REJECTED";
  method: "EXACT" | "RULE" | "FUZZY" | "ML" | "HYBRID";
  confidence: string | null;
  confidence_source: string;
  confidence_band: string;
  explanation: Record<string, unknown>;
  decision: "PENDING" | "SENT_FOR_REVIEW" | "APPROVED" | "REJECTED";
  decision_by?: string;
  decision_at?: string;
  decision_note: string;
  invoice_version: number;
  purchase_order?: string;
  grn?: string;
  quality_inspection?: string;
  payment?: string;
  rule_result?: string;
  items: ReconciliationMatchItem[];
  created_at: string;
  updated_at: string;
}

export interface MatchingCandidate {
  id: string;
  invoice: string;
  candidate_type: "INVOICE" | "PO" | "GRN" | "VENDOR";
  candidate_id: string;
  candidate_label: string;
  score: string | null;
  score_source: string;
  probability: boolean;
  rank: number;
  explanation: Record<string, unknown>;
  features: Record<string, unknown>;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
}

export interface ExtractionCorrection {
  id: string;
  invoice: string;
  document_id?: string;
  field: string;
  original_value: Record<string, unknown> | null;
  corrected_value: Record<string, unknown>;
  confidence: string | null;
  corrected_by?: string;
  created_at: string;
}

export interface QualityInspection {
  id: string;
  number: string;
  tenant: string;
  branch?: string;
  vendor: string;
  vendor_name: string;
  grn: string;
  grn_number: string;
  inspected_date?: string;
  result: "ACCEPTED" | "PARTIAL" | "REJECTED";
  accepted_quantity: string;
  rejected_quantity: string;
  reference: string;
  note: string;
  created_by?: string;
  created_at: string;
}

export interface SpendLeakageSignal {
  id: string;
  invoice: string;
  invoice_number: string;
  code: string;
  classification: "CONFIRMED" | "POTENTIAL";
  amount: string;
  evidence: Record<string, unknown>;
  status: "OPEN" | "ACCEPTED" | "DISMISSED" | "RESOLVED";
  note: string;
  decision_by?: string;
  decision_at?: string;
  created_at: string;
  updated_at: string;
}

export interface VendorStatementReconciliation {
  id: string;
  supplier_statement: string;
  supplier_statement_id: string;
  vendor_name: string;
  outcome: "BALANCED" | "DISCREPANCY" | "PARTIAL";
  opening_balance_match: boolean;
  closing_balance_match: boolean;
  total_invoices_matched: number;
  total_invoices_unmatched: number;
  total_credits_matched: number;
  total_credits_unmatched: number;
  total_payments_matched: number;
  total_payments_unmatched: number;
  discrepancy_amount: string;
  discrepancy_details: Record<string, unknown>;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface VendorStatementEntryMatch {
  id: string;
  statement_line: string;
  statement_line_id: string;
  reference: string;
  entry_date: string;
  amount: string;
  matched_invoice?: string;
  invoice_number?: string;
  matched_payment?: string;
  payment_reference?: string;
  matched_credit_note?: string;
  status: "MATCHED" | "UNMATCHED" | "PARTIAL" | "DISCREPANCY";
  discrepancy_amount: string;
  discrepancy_details: Record<string, unknown>;
  match_confidence?: string;
  match_method: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentReconciliation {
  id: string;
  invoice: string;
  invoice_number: string;
  vendor_name: string;
  payment?: string;
  payment_reference?: string;
  bank_transaction?: string;
  bank_txn_reference?: string;
  outcome:
    | "FULLY_MATCHED"
    | "PARTIAL"
    | "UNMATCHED"
    | "OVERPAYMENT"
    | "UNDERPAYMENT"
    | "DUPLICATE_PAYMENT";
  invoice_amount: string;
  payment_amount: string;
  bank_amount: string;
  matched_amount: string;
  discrepancy_amount: string;
  discrepancy_details: Record<string, unknown>;
  match_confidence?: string;
  match_method: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface DuplicateClusterMember {
  id: string;
  cluster: string;
  invoice: string;
  invoice_number: string;
  vendor_name: string;
  match_type: "EXACT" | "NEAR" | "REUPLOAD" | "MODIFIED";
  similarity_score: string;
  matching_fields: string[];
  evidence: Record<string, unknown>;
  created_at: string;
}

export interface DuplicateCluster {
  id: string;
  primary_invoice: string;
  primary_invoice_number: string;
  primary_vendor_name: string;
  detection_method: string;
  cluster_score: string;
  status:
    "PENDING_REVIEW" | "CONFIRMED_DUPLICATE" | "FALSE_POSITIVE" | "REVIEWED";
  members: DuplicateClusterMember[];
  reviewed_by?: string;
  reviewed_at?: string;
  review_note: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationApprovalWorkflow {
  id: string;
  name: string;
  description: string;
  trigger: string;
  trigger_conditions: Record<string, unknown>;
  is_active: boolean;
  version: number;
  steps: ReconciliationApprovalStep[];
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationApprovalStep {
  id: string;
  workflow: string;
  sequence: number;
  role: string;
  assignee?: string;
  approval_threshold?: string;
  auto_approve_below_threshold: boolean;
  required_approvals: number;
  sla_hours: number;
  can_delegate: boolean;
  escalation_step?: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationApprovalDecision {
  id: string;
  instance: string;
  step: string;
  decision: "APPROVE" | "REJECT" | "REQUEST_INFO" | "ESCALATE";
  comments: string;
  decided_by: string;
  decided_by_name: string;
  decided_at: string;
}

export interface ReconciliationApprovalInstance {
  id: string;
  workflow: string;
  workflow_name: string;
  exception?: string;
  reconciliation_match?: string;
  vendor_statement_reconciliation?: string;
  payment_reconciliation?: string;
  duplicate_cluster?: string;
  spend_leakage?: string;
  status:
    | "PENDING"
    | "IN_PROGRESS"
    | "APPROVED"
    | "REJECTED"
    | "ESCALATED"
    | "EXPIRED"
    | "CANCELLED";
  current_step?: string;
  current_step_role?: string;
  exception_code?: string;
  invoice_number?: string;
  amount: string;
  priority: string;
  due_at?: string;
  completed_at?: string;
  decisions: ReconciliationApprovalDecision[];
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationKPISnapshot {
  id: string;
  period: "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
  period_start: string;
  period_end: string;
  total_invoices_processed: number;
  total_reconciled: number;
  auto_reconciliation_rate: string;
  pending_reconciliation: number;
  total_exceptions: number;
  blocking_exceptions: number;
  potential_duplicate_amount: string;
  total_discrepancy_value: string;
  outstanding_payables: string;
  vendor_count: number;
  avg_reconciliation_time_hours: string;
  ml_model_accuracy?: string;
  created_at: string;
}

export interface VendorReconciliationPerformance {
  id: string;
  vendor: string;
  vendor_name: string;
  branch?: string;
  period_start: string;
  period_end: string;
  total_invoices: number;
  total_amount: string;
  auto_reconciled: number;
  manual_reconciled: number;
  exceptions_count: number;
  duplicate_detected: number;
  price_variance_amount: string;
  quantity_variance_amount: string;
  tax_discrepancy_amount: string;
  avg_reconciliation_time_hours: string;
  on_time_payment_rate: string;
  created_at: string;
  updated_at: string;
}

export interface ReconciliationOverview {
  kpis: {
    total_invoices_processed: number;
    total_reconciled: number;
    auto_reconciliation_rate: number;
    pending_reconciliation: number;
    total_exceptions: number;
    blocking_exceptions: number;
    potential_duplicate_amount: string;
    total_discrepancy_value: string;
    outstanding_payables: string;
  };
  charts: {
    monthly_processing: Array<{
      month: string;
      processed: number;
      reconciled: number;
      value: string;
    }>;
    exception_categories: Array<{ code: string; count: number }>;
    vendor_discrepancies: Array<{
      vendor_id: string;
      vendor: string;
      count: number;
    }>;
    duplicate_trends: Array<{ kind: string; count: number }>;
    spend_leakage: Array<{ code: string; count: number; amount: string }>;
  };
}

export interface ReconciliationTrends {
  daily: Array<{
    date: string;
    invoices: number;
    reconciled: number;
    reconciliation_rate: number;
    amount: string;
    reconciled_amount: string;
    exceptions: number;
  }>;
  summary: {
    period_days: number;
    total_invoices: number;
    total_reconciled: number;
    total_exceptions: number;
  };
}

export interface ExceptionAging {
  "0-24h": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
  "1-3d": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
  "3-7d": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
  "1-2w": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
  "2-4w": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
  "4w+": Array<{
    id: string;
    invoice_number: string;
    vendor: string;
    code: string;
    severity: string;
    amount: string;
    age_days: number;
    assigned_to?: string;
  }>;
}

export interface ReconciliationEfficiency {
  period: { start: string; end: string };
  sessions: {
    total: number;
    avg_invoices_per_session: number;
  };
  outcomes: {
    matched: number;
    exceptions: number;
    failed: number;
    match_rate: number;
  };
  method_breakdown: Record<string, { label: string; count: number }>;
  confidence_bands: Record<string, number>;
}
