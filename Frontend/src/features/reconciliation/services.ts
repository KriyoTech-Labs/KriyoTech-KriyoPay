/** Reconciliation API service */

import { apiFetch } from "@/lib/api";
import type {
  ReconciliationSession,
  ReconciliationMatch,
  MatchingCandidate,
  ExtractionCorrection,
  QualityInspection,
  SpendLeakageSignal,
  VendorStatementReconciliation,
  VendorStatementEntryMatch,
  PaymentReconciliation,
  DuplicateCluster,
  DuplicateClusterMember,
  ReconciliationApprovalWorkflow,
  ReconciliationApprovalInstance,
  ReconciliationKPISnapshot,
  VendorReconciliationPerformance,
  ReconciliationOverview,
  ReconciliationTrends,
  ExceptionAging,
  ReconciliationEfficiency,
} from "./types";

const BASE = "/api/v1/reconciliation";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  return response.json() as Promise<T>;
}

export const reconciliationApi = {
  // Sessions
  listSessions: (params?: URLSearchParams) =>
    fetchJson<{ results: ReconciliationSession[] }>(
      `${BASE}/sessions/?${params?.toString() || ""}`,
    ),

  createSession: (data: {
    name: string;
    invoice_ids?: string[];
    branch_ids?: string[];
    policy?: Record<string, unknown>;
    idempotency_key?: string;
  }) =>
    fetchJson<ReconciliationSession>(`${BASE}/sessions/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  getSession: (id: string) =>
    fetchJson<ReconciliationSession>(`${BASE}/sessions/${id}/`),

  runSession: (id: string, synchronous = false) =>
    fetchJson<ReconciliationSession>(`${BASE}/sessions/${id}/run/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ synchronous }),
    }),

  // Matches
  listMatches: (params?: URLSearchParams) =>
    fetchJson<{ results: ReconciliationMatch[] }>(
      `${BASE}/matches/?${params?.toString() || ""}`,
    ),

  getMatch: (id: string) =>
    fetchJson<ReconciliationMatch>(`${BASE}/matches/${id}/`),

  decideMatch: (
    id: string,
    decision: "APPROVED" | "REJECTED" | "SENT_FOR_REVIEW",
    note?: string,
  ) =>
    fetchJson<ReconciliationMatch>(`${BASE}/matches/${id}/decision/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, note }),
    }),

  // Candidates
  listCandidates: (params?: URLSearchParams) =>
    fetchJson<{ results: MatchingCandidate[] }>(
      `${BASE}/candidates/?${params?.toString() || ""}`,
    ),

  decideCandidate: (
    id: string,
    decision: "ACCEPTED" | "REJECTED",
    rationale?: string,
  ) =>
    fetchJson<MatchingCandidate>(`${BASE}/candidates/${id}/decision/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, rationale }),
    }),

  // Extraction Corrections
  listCorrections: (params?: URLSearchParams) =>
    fetchJson<{ results: ExtractionCorrection[] }>(
      `${BASE}/extraction-corrections/?${params?.toString() || ""}`,
    ),

  createCorrection: (data: {
    invoice: string;
    field: string;
    original_value?: Record<string, unknown> | null;
    corrected_value: Record<string, unknown>;
    confidence?: number | null;
    document_id?: string | null;
    apply_to_invoice?: boolean;
  }) =>
    fetchJson<ExtractionCorrection>(`${BASE}/extraction-corrections/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  // Quality Inspections
  listQualityInspections: (params?: URLSearchParams) =>
    fetchJson<{ results: QualityInspection[] }>(
      `${BASE}/quality-inspections/?${params?.toString() || ""}`,
    ),

  createQualityInspection: (data: {
    grn: string;
    number: string;
    inspected_date?: string | null;
    result: "ACCEPTED" | "PARTIAL" | "REJECTED";
    accepted_quantity: string;
    rejected_quantity?: string;
    reference?: string;
    note?: string;
  }) =>
    fetchJson<QualityInspection>(`${BASE}/quality-inspections/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  // Spend Leakage
  listLeakage: (params?: URLSearchParams) =>
    fetchJson<{ results: SpendLeakageSignal[] }>(
      `${BASE}/leakage/?${params?.toString() || ""}`,
    ),

  decideLeakage: (
    id: string,
    status: "ACCEPTED" | "DISMISSED" | "RESOLVED" | "OPEN",
    note?: string,
  ) =>
    fetchJson<SpendLeakageSignal>(`${BASE}/leakage/${id}/decision/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, note }),
    }),

  // Vendor Statement Reconciliation
  listVendorStatementReconciliations: (params?: URLSearchParams) =>
    fetchJson<{ results: VendorStatementReconciliation[] }>(
      `${BASE}/vendor-statements/?${params?.toString() || ""}`,
    ),

  getVendorStatementReconciliation: (id: string) =>
    fetchJson<VendorStatementReconciliation>(
      `${BASE}/vendor-statements/${id}/`,
    ),

  reconcileVendorStatement: (id: string) =>
    fetchJson<VendorStatementReconciliation>(
      `${BASE}/vendor-statements/${id}/reconcile/`,
      {
        method: "POST",
      },
    ),

  listVendorStatementEntries: (params?: URLSearchParams) =>
    fetchJson<{ results: VendorStatementEntryMatch[] }>(
      `${BASE}/vendor-statement-entries/?${params?.toString() || ""}`,
    ),

  reconcileVendorStatements: (data: {
    vendor_id?: string;
    since_date?: string;
  }) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/vendor-statements/reconcile`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    ),

  // Payment Reconciliation
  listPaymentReconciliations: (params?: URLSearchParams) =>
    fetchJson<{ results: PaymentReconciliation[] }>(
      `${BASE}/payment-reconciliations/?${params?.toString() || ""}`,
    ),

  reconcilePayments: (data: { since_date?: string; branch_id?: string }) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/payments/reconcile`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    ),

  // Duplicate Detection
  listDuplicateClusters: (params?: URLSearchParams) =>
    fetchJson<{ results: DuplicateCluster[] }>(
      `${BASE}/duplicate-clusters/?${params?.toString() || ""}`,
    ),

  getDuplicateCluster: (id: string) =>
    fetchJson<DuplicateCluster>(`${BASE}/duplicate-clusters/${id}/`),

  decideDuplicateCluster: (
    id: string,
    decision: "CONFIRMED" | "DISMISSED",
    note?: string,
  ) =>
    fetchJson<DuplicateCluster>(`${BASE}/duplicate-clusters/${id}/decision/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, note }),
    }),

  listDuplicateMembers: (params?: URLSearchParams) =>
    fetchJson<{ results: DuplicateClusterMember[] }>(
      `${BASE}/duplicate-cluster-members/?${params?.toString() || ""}`,
    ),

  runDuplicateDetection: (data: {
    invoice_id?: string;
    build_clusters?: boolean;
    min_score?: string;
  }) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/duplicate-detection`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    ),

  // Document Fingerprints
  listDocumentFingerprints: (params?: URLSearchParams) =>
    fetchJson<{ results: unknown[] }>(
      `${BASE}/document-fingerprints/?${params?.toString() || ""}`,
    ),

  // Approval Workflows
  listWorkflows: (params?: URLSearchParams) =>
    fetchJson<{ results: ReconciliationApprovalWorkflow[] }>(
      `${BASE}/approval-workflows/?${params?.toString() || ""}`,
    ),

  getWorkflow: (id: string) =>
    fetchJson<ReconciliationApprovalWorkflow>(
      `${BASE}/approval-workflows/${id}/`,
    ),

  createWorkflow: (data: {
    name: string;
    description?: string;
    trigger: string;
    trigger_conditions?: Record<string, unknown>;
    branch?: string | null;
    steps?: Array<Record<string, unknown>>;
  }) =>
    fetchJson<ReconciliationApprovalWorkflow>(`${BASE}/approval-workflows/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  listApprovalSteps: (params?: URLSearchParams) =>
    fetchJson<{ results: unknown[] }>(
      `${BASE}/approval-steps/?${params?.toString() || ""}`,
    ),

  listApprovalInstances: (params?: URLSearchParams) =>
    fetchJson<{ results: ReconciliationApprovalInstance[] }>(
      `${BASE}/approval-instances/?${params?.toString() || ""}`,
    ),

  getApprovalInstance: (id: string) =>
    fetchJson<ReconciliationApprovalInstance>(
      `${BASE}/approval-instances/${id}/`,
    ),

  decideApprovalInstance: (
    id: string,
    decision: "APPROVE" | "REJECT" | "REQUEST_INFO" | "ESCALATE",
    comments?: string,
  ) =>
    fetchJson<ReconciliationApprovalInstance>(
      `${BASE}/approval-instances/${id}/decision/`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, comments }),
      },
    ),

  // Analytics & KPIs
  getOverview: (params?: URLSearchParams) =>
    fetchJson<ReconciliationOverview>(
      `${BASE}/overview?${params?.toString() || ""}`,
    ),

  getTrends: (params?: URLSearchParams) =>
    fetchJson<ReconciliationTrends>(
      `${BASE}/trends?${params?.toString() || ""}`,
    ),

  getExceptionAging: (params?: URLSearchParams) =>
    fetchJson<ExceptionAging>(
      `${BASE}/exception-aging?${params?.toString() || ""}`,
    ),

  getEfficiency: (params?: URLSearchParams) =>
    fetchJson<ReconciliationEfficiency>(
      `${BASE}/efficiency?${params?.toString() || ""}`,
    ),

  listKPISnapshots: (params?: URLSearchParams) =>
    fetchJson<{ results: ReconciliationKPISnapshot[] }>(
      `${BASE}/kpi-snapshots/?${params?.toString() || ""}`,
    ),

  generateKPISnapshot: (data: {
    period?: string;
    branch_id?: string;
    period_start?: string;
    period_end?: string;
  }) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/kpi-snapshots/generate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    ),

  listVendorPerformance: (params?: URLSearchParams) =>
    fetchJson<{ results: VendorReconciliationPerformance[] }>(
      `${BASE}/vendor-performance/?${params?.toString() || ""}`,
    ),

  generateVendorPerformance: (data: {
    branch_id?: string;
    period_start?: string;
    period_end?: string;
  }) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/vendor-performance/generate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    ),

  // Reports
  generateReport: (data: {
    name: string;
    from_date?: string | null;
    to_date?: string | null;
    vendor_id?: string | null;
    status?: string;
    branch_id?: string | null;
    format: "json" | "csv" | "xlsx" | "pdf";
  }) =>
    fetchJson<Blob | { title: string; rows: unknown[] }>(`${BASE}/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  // Policy
  getPolicy: () =>
    fetchJson<{
      high_confidence_min: string;
      medium_confidence_min: string;
      auto_approve: boolean;
      require_quality_acceptance: boolean;
      require_human_review_for_low_confidence: boolean;
      max_candidates: number;
      version: number;
      updated_at: string;
    }>(`${BASE}/policy`),

  updatePolicy: (
    data: Partial<{
      high_confidence_min: string;
      medium_confidence_min: string;
      allow_ml_suggestions: boolean;
      require_quality_acceptance: boolean;
      require_human_review_for_low_confidence: boolean;
      max_candidates: number;
    }>,
  ) =>
    fetchJson<{
      high_confidence_min: string;
      medium_confidence_min: string;
      auto_approve: boolean;
      require_quality_acceptance: boolean;
      require_human_review_for_low_confidence: boolean;
      max_candidates: number;
      version: number;
      updated_at: string;
    }>(`${BASE}/policy`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  // ML Models
  listModels: () =>
    fetchJson<{ results: unknown[] }>(`${BASE}/model-versions/`),

  activateModel: (id: string) =>
    fetchJson<unknown>(`${BASE}/model-versions/${id}/activate/`, {
      method: "POST",
    }),

  trainModel: (data: { notes?: string; limit?: number }) =>
    fetchJson<{ task_id: string; status: string }>(`${BASE}/models/train`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),

  // Engine Status
  getEngineStatus: () =>
    fetchJson<{
      ml_training_available: boolean;
      rules_version: string;
      confidence_bands: { high: string; medium: string };
      matching_candidate_count: number;
      model_versions: number;
    }>(`${BASE}/engine-status`),

  // Invoice Options (for dropdowns)
  getInvoiceOptions: (search?: string) =>
    fetchJson<{
      results: Array<{
        id: string;
        label: string;
        invoice_number: string;
        status: string;
        invoice_date: string;
        invoice_total: string;
      }>;
    }>(`${BASE}/invoice-options?search=${encodeURIComponent(search || "")}`),

  // Approval Escalations
  checkApprovalEscalations: () =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/approval-escalations/check`,
      { method: "POST" },
    ),

  // Create Default Workflows
  createDefaultWorkflows: () =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/workflows/create-defaults`,
      { method: "POST" },
    ),

  // Bank Transaction Enrichment
  enrichBankTransactions: (statement_id?: string) =>
    fetchJson<{ task_id: string; status: string }>(
      `${BASE}/bank-transactions/enrich`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statement_id }),
      },
    ),
};
