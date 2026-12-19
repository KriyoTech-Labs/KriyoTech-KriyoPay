import { apiFetch } from "@/lib/api";

export type ReconciliationOverview = {
  kpis: Record<string, string | number>;
  charts: {
    monthly_processing: Array<{
      month: string;
      processed: number;
      reconciled: number;
      value: string;
    }>;
    exception_categories: Array<{ code: string; count: number }>;
    vendor_discrepancies: Array<{ vendor: string; count: number }>;
    duplicate_trends: Array<{ kind: string; count: number }>;
    spend_leakage: Array<{ code: string; count: number; amount: string }>;
    potential_duplicates?: Array<{
      id: string;
      invoice_number: string;
      vendor_name: string;
      dupe_type: string;
      confidence?: number | null;
    }>;
  };
};

export type ReconciliationSession = {
  id: string;
  name: string;
  status: string;
  scope: Record<string, unknown>;
  summary: Record<string, unknown>;
  error?: string;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
};

export type MatchItem = {
  id: string;
  field_name: string;
  expected?: string;
  actual?: string;
  status: string;
  source?: string;
  explanation?: string;
};

export type ReconciliationMatch = {
  id: string;
  invoice: string;
  invoice_number: string;
  vendor_name: string;
  outcome: string;
  decision: string;
  method: string;
  confidence?: string | null;
  confidence_band: string;
  explanation: Record<string, unknown>;
  items: MatchItem[];
  created_at: string;
};

export type LeakageSignal = {
  id: string;
  invoice: string;
  invoice_number: string;
  code: string;
  classification: string;
  amount: string;
  status: string;
  evidence: Record<string, unknown>;
};

export type Policy = {
  high_confidence_min: string;
  medium_confidence_min: string;
  auto_approve: boolean;
  require_quality_acceptance: boolean;
  require_human_review_for_low_confidence: boolean;
  max_candidates: number;
  version: number;
};

export type EngineStatus = {
  ml_training_available: boolean;
  rules_version: string;
  confidence_bands: Record<string, string>;
  matching_candidate_count: number;
  model_versions: number;
};

export type ModelVersion = {
  id: string;
  version_label: string;
  algorithm: string;
  status: string;
  metrics: Record<string, number>;
  training_samples: number;
  notes?: string;
  created_at: string;
};

export type ReportRow = Record<string, string | number>;

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      body?.detail ||
        body?.error?.message ||
        `Request failed (${response.status})`,
    );
  }
  return response.json() as Promise<T>;
}

export const reconciliationApi = {
  overview: (params = "") =>
    json<ReconciliationOverview>(`/reconciliation/overview${params}`),
  invoiceOptions: (search = "") =>
    json<Array<{ id: string; label: string; invoice_number: string }>>(
      `/reconciliation/invoice-options?search=${encodeURIComponent(search)}`,
    ),
  sessions: () => json<ReconciliationSession[]>("/reconciliation/sessions"),
  createSession: (payload: Record<string, unknown>) =>
    json<ReconciliationSession>("/reconciliation/sessions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runSession: (id: string) =>
    json<ReconciliationSession>(`/reconciliation/sessions/${id}/run`, {
      method: "POST",
      body: JSON.stringify({ synchronous: true }),
    }),
  matches: () => json<ReconciliationMatch[]>("/reconciliation/matches"),
  decideMatch: (id: string, decision: string, note: string) =>
    json<ReconciliationMatch>(`/reconciliation/matches/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, note }),
    }),
  candidates: (invoiceId: string) =>
    json<
      Array<{
        id: string;
        candidate_label: string;
        score: string;
        score_source: string;
        rank: number;
      }>
    >(`/reconciliation/candidates?invoice_id=${encodeURIComponent(invoiceId)}`),
  leakage: () => json<LeakageSignal[]>("/reconciliation/leakage"),
  decideLeakage: (id: string, status: string, note: string) =>
    json<LeakageSignal>(`/reconciliation/leakage/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ status, note }),
    }),
  policy: () => json<Policy>("/reconciliation/policy"),
  updatePolicy: (payload: Partial<Policy>) =>
    json<Policy>("/reconciliation/policy", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  engineStatus: () => json<EngineStatus>("/reconciliation/engine-status"),
  models: () => json<ModelVersion[]>("/reconciliation/model-versions"),
  trainModel: (notes: string) =>
    json<{ task_id: string; status: string }>("/reconciliation/models/train", {
      method: "POST",
      body: JSON.stringify({ notes }),
    }),
  report: async (payload: Record<string, unknown>) => {
    const response = await apiFetch("/reconciliation/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!response.ok)
      throw new Error(`Report request failed (${response.status})`);
    return response;
  },
  downloadReport: async (payload: Record<string, unknown>) => {
    const response = await reconciliationApi.report(payload);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `reconciliation-${payload.name}.${payload.format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  },
};
