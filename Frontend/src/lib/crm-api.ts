/**
 * CRM API Client - Type-safe API integration for Sales CRM
 */
import { apiFetch } from "@/lib/api";

// ============================================================
// Types
// ============================================================

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Lead {
  id: string;
  tenant: string;
  company?: string | null;
  company_name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  website: string;
  industry: string;
  city: string;
  state: string;
  country: string;
  source: string;
  business_type: string;
  status: LeadStatus;
  score: number | null;
  estimated_value: string | null;
  owner: string | null;
  owner_name?: string;
  notes: string;
  next_follow_up: string | null;
  last_contacted_at: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
  // AI fields
  ai_score: number | null;
  ai_qualification_category: string;
  ai_score_reasoning: string;
  ai_missing_info: string[];
  ai_recommended_action: string;
  ai_last_scored_at: string | null;
  lead_source_detail: Record<string, unknown>;
}

export type LeadStatus = 
  | 'NEW' 
  | 'CONTACTED' 
  | 'RESPONDED' 
  | 'QUALIFIED' 
  | 'UNQUALIFIED' 
  | 'CONVERTED' 
  | 'LOST';

export interface LeadCreate {
  first_name: string;
  last_name?: string;
  company_name?: string;
  email?: string;
  phone?: string;
  website?: string;
  industry?: string;
  city?: string;
  state?: string;
  country?: string;
  source?: string;
  business_type?: string;
  status?: LeadStatus;
  estimated_value?: string | number | null;
  notes?: string;
  owner?: string;
}

export interface LeadUpdate extends Partial<LeadCreate> {}

export interface LeadFilters {
  search?: string;
  status?: LeadStatus;
  industry?: string;
  source?: string;
  owner?: string;
  business_type?: string;
  city?: string;
  state?: string;
  ai_qualification_category?: string;
  page?: number;
  page_size?: number;
  ordering?: string;
}

export interface Company {
  id: string;
  tenant: string;
  name: string;
  industry: string;
  website: string;
  description: string;
  city: string;
  state: string;
  country: string;
  gstin: string;
  owner: string | null;
  notes: string;
  archived: boolean;
  created_at: string;
  updated_at: string;
  // New fields
  company_size: string;
  business_category: string;
  relationship_status: string;
  annual_revenue: string | null;
  employee_count: number | null;
  linkedin_url: string;
  ai_summary: string;
  ai_industry_classification: string;
  ai_potential_needs: string[];
  ai_evidence_urls: string[];
  ai_last_researched_at: string | null;
}

export interface CompanyCreate {
  name: string;
  industry?: string;
  website?: string;
  description?: string;
  city?: string;
  state?: string;
  country?: string;
  gstin?: string;
  owner?: string;
  notes?: string;
  company_size?: string;
  business_category?: string;
  relationship_status?: string;
  annual_revenue?: string | number | null;
  employee_count?: number | null;
  linkedin_url?: string;
}

export interface Contact {
  id: string;
  tenant: string;
  company: string | null;
  company_name?: string;
  first_name: string;
  last_name: string;
  title: string;
  email: string;
  phone: string;
  linkedin_url: string;
  decision_maker: boolean;
  contact_preferences: Record<string, unknown>;
  is_primary: boolean;
  last_contacted_at: string | null;
  created_at: string;
}

export interface ContactCreate {
  company?: string;
  first_name: string;
  last_name?: string;
  title?: string;
  email?: string;
  phone?: string;
  linkedin_url?: string;
  decision_maker?: boolean;
  contact_preferences?: Record<string, unknown>;
  is_primary?: boolean;
}

export interface Opportunity {
  id: string;
  tenant: string;
  name: string;
  company: string;
  company_name?: string;
  contact: string | null;
  contact_name?: string;
  stage: OpportunityStage;
  value: string;
  probability: number;
  expected_close: string | null;
  owner: string | null;
  owner_name?: string;
  description: string;
  created_at: string;
  updated_at: string;
  // New fields
  service_required: string;
  competitor_info: string;
  loss_reason: string;
  weighted_value: string;
  pipeline: string | null;
  pipeline_name?: string;
  tags: string[];
}

export type OpportunityStage = 
  | 'NEW' 
  | 'DISCOVERY' 
  | 'REQUIREMENTS' 
  | 'PROPOSAL' 
  | 'NEGOTIATION' 
  | 'WON' 
  | 'LOST';

export interface OpportunityCreate {
  name: string;
  company: string;
  contact?: string;
  stage?: OpportunityStage;
  value?: string | number;
  probability?: number;
  expected_close?: string;
  owner?: string;
  description?: string;
  service_required?: string;
  competitor_info?: string;
  pipeline?: string;
  tags?: string[];
}

export type OpportunityUpdate = Partial<Omit<OpportunityCreate, 'contact' | 'pipeline' | 'expected_close'>> & {
  contact?: string | null;
  pipeline?: string | null;
  expected_close?: string | null;
};

export interface Activity {
  id: string;
  tenant: string;
  lead: string | null;
  company: string | null;
  contact: string | null;
  opportunity: string | null;
  kind: ActivityKind;
  subject: string;
  details: string;
  metadata: Record<string, unknown>;
  created_by: string | null;
  created_by_name?: string;
  created_at: string;
}

export type ActivityKind = 
  | 'EMAIL_SENT' | 'EMAIL_RECEIVED' | 'EMAIL_OPENED' | 'EMAIL_CLICKED' | 'EMAIL_REPLIED' | 'EMAIL_BOUNCED'
  | 'CALL_MADE' | 'CALL_RECEIVED'
  | 'MEETING_SCHEDULED' | 'MEETING_HELD' | 'MEETING_CANCELLED'
  | 'LINKEDIN_CONNECT' | 'LINKEDIN_MESSAGE'
  | 'WHATSAPP_SENT' | 'WHATSAPP_RECEIVED'
  | 'NOTE'
  | 'TASK_CREATED' | 'TASK_COMPLETED'
  | 'LEAD_CREATED' | 'LEAD_CONVERTED'
  | 'OPPORTUNITY_CREATED' | 'STAGE_CHANGED'
  | 'AI_RESEARCH' | 'AI_QUALIFICATION';

export interface Task {
  id: string;
  tenant: string;
  lead: string | null;
  contact: string | null;
  opportunity: string | null;
  title: string;
  type: TaskType;
  priority: TaskPriority;
  due_at: string | null;
  completed_at: string | null;
  assigned_to: string | null;
  assigned_to_name?: string;
  created_by: string | null;
  reminder_at: string | null;
  is_recurring: boolean;
  recurrence_rule: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export type TaskType = 
  | 'FOLLOW_UP' | 'CALL' | 'MEETING' | 'EMAIL' 
  | 'RESEARCH' | 'PROPOSAL' | 'CONTRACT' | 'OTHER';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface Pipeline {
  id: string;
  tenant: string;
  name: string;
  is_default: boolean;
  stages: PipelineStage[];
  created_at: string;
  updated_at: string;
}

export interface PipelineStage {
  id: string;
  pipeline: string;
  name: string;
  order: number;
  probability: number;
  is_won: boolean;
  is_lost: boolean;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface Campaign {
  id: string;
  tenant: string;
  name: string;
  description: string;
  target_audience: string;
  industry: string;
  location: string;
  channel: 'EMAIL' | 'LINKEDIN' | 'WHATSAPP';
  email_template: string | null;
  email_template_detail?: EmailTemplate;
  status: CampaignStatus;
  start_date: string | null;
  end_date: string | null;
  max_per_day: number;
  delay_between_sends: number;
  created_by: string | null;
  created_by_name?: string;
  recipients?: CampaignRecipient[];
  created_at: string;
  updated_at: string;
}

export interface CampaignCreate {
  name: string;
  description?: string;
  target_audience?: string;
  industry?: string;
  location?: string;
  channel?: 'EMAIL' | 'LINKEDIN' | 'WHATSAPP';
  email_template?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  max_per_day?: number;
  delay_between_sends?: number;
}

export type CampaignStatus = 
  | 'DRAFT' | 'SCHEDULED' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export interface CampaignRecipient {
  id: string;
  campaign: string;
  lead: string | null;
  lead_detail?: Lead;
  contact: string | null;
  contact_detail?: Contact;
  status: CampaignRecipientStatus;
  personalized_content: string;
  sent_at: string | null;
  delivered_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  replied_at: string | null;
  error_message: string;
  external_message_id: string;
  unsubscribe_token: string;
  created_at: string;
  updated_at: string;
}

export type CampaignRecipientStatus = 
  | 'PENDING' | 'APPROVED' | 'SCHEDULED' | 'SENT' | 'DELIVERED' 
  | 'OPENED' | 'CLICKED' | 'REPLIED' | 'BOUNCED' | 'FAILED' | 'UNSUBSCRIBED';

export interface EmailTemplate {
  id: string;
  tenant: string;
  name: string;
  subject: string;
  body_html: string;
  body_text: string;
  variables: string[];
  category: string;
  tone: string;
  is_ai_generated: boolean;
  ai_prompt: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Communication {
  id: string;
  tenant: string;
  lead: string | null;
  lead_detail?: Lead;
  contact: string | null;
  contact_detail?: Contact;
  opportunity: string | null;
  opportunity_detail?: Opportunity;
  campaign: string | null;
  channel: 'EMAIL' | 'LINKEDIN' | 'WHATSAPP' | 'CALL';
  direction: 'OUTBOUND' | 'INBOUND';
  status: CommunicationStatus;
  subject: string;
  body_html: string;
  body_text: string;
  to_email: string;
  to_phone: string;
  from_user: string | null;
  from_user_name?: string;
  approved_by: string | null;
  approved_by_name?: string;
  approved_at: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  replied_at: string | null;
  error_message: string;
  external_id: string;
  thread_id: string;
  in_reply_to: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type CommunicationStatus = 
  | 'DRAFT' | 'APPROVED' | 'SCHEDULED' | 'SENT' 
  | 'DELIVERED' | 'READ' | 'REPLIED' | 'FAILED';

export interface DashboardMetrics {
  total_leads: number;
  new_leads: number;
  qualified_leads: number;
  active_opportunities: number;
  pipeline_value: string;
  won_deals: number;
  lost_deals: number;
  upcoming_tasks: number;
  conversion_rate: number;
  avg_deal_size: string | null;
  weighted_pipeline_value?: string;
  won_revenue?: string;
  overdue_tasks?: number;
}

export type DashboardScope = { owner?: string; pipeline?: string; start_date?: string; end_date?: string };

export interface LeadScore {
  current_score: number | null;
  category: string;
  reasoning: string;
  missing_info: string[];
  recommended_action: string;
  last_scored_at: string | null;
  history: LeadScoreHistory[];
}

export interface LeadScoreHistory {
  id: string;
  lead: string;
  score: number;
  category: string;
  factors: Record<string, number>;
  reasoning: string;
  missing_info: string[];
  recommended_action: string;
  model_version: string;
  created_at: string;
}

// ============================================================
// API Functions
// ============================================================

// apiFetch already prefixes API_URL (normally /api/v1), so keep this path
// relative to the API root.
const CRM_API_BASE = '/sales';

function buildQueryString(params: object): string {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  });
  return searchParams.toString();
}

async function get<T>(path: string, params?: object): Promise<T> {
  const query = params ? `?${buildQueryString(params)}` : '';
  const response = await apiFetch(`${CRM_API_BASE}${path}${query}`);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function post<T>(path: string, data: unknown): Promise<T> {
  const response = await apiFetch(`${CRM_API_BASE}${path}`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function patch<T>(path: string, data: unknown): Promise<T> {
  const response = await apiFetch(`${CRM_API_BASE}${path}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function del(path: string): Promise<void> {
  const response = await apiFetch(`${CRM_API_BASE}${path}`, {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error(await response.text());
}

// ============================================================
// Leads API
// ============================================================

export const leadsApi = {
  list: (filters: LeadFilters = {}) => 
    get<PaginatedResponse<Lead>>('/leads', filters),

  get: (id: string) => 
    get<Lead>(`/leads/${id}`),

  create: (data: LeadCreate) => 
    post<Lead>('/leads', data),

  update: (id: string, data: LeadUpdate) => 
    patch<Lead>(`/leads/${id}`, data),

  delete: (id: string) => 
    del(`/leads/${id}`),

  convert: (id: string) => 
    post<{ lead_id: string; company_id: string; contact_id: string; opportunity_id: string }>(`/leads/${id}/convert`, {}),

  bulkAssign: (leadIds: string[], ownerId: string) => 
    post<{ updated: number }>('/leads/bulk-assign', { lead_ids: leadIds, owner_id: ownerId }),

  bulkUpdate: (leadIds: string[], status: LeadStatus) => 
    post<{ updated: number }>('/leads/bulk-update', { lead_ids: leadIds, status }),

  bulkArchive: (leadIds: string[]) =>
    post<{ updated: number }>('/leads/bulk-update', { lead_ids: leadIds, archived: true }),

  import: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch(`${CRM_API_BASE}/leads/import`, {
      method: 'POST',
      body: formData,
    }).then(async (r) => {
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    });
  },

  export: async (filters: LeadFilters = {}) => {
    const response = await apiFetch(`${CRM_API_BASE}/leads/export?${buildQueryString(filters)}`);
    if (!response.ok) throw new Error(await response.text());
    return response.blob();
  },

  duplicates: () => 
    get<{ duplicates: Array<{ email: string; phone: string; count: number; leads: Pick<Lead, "id" | "first_name" | "last_name">[] }> }>('/leads/duplicates'),

  activities: (leadId: string) => 
    get<Activity[]>(`/leads/${leadId}/activities`),

  addActivity: (leadId: string, data: { kind: ActivityKind; subject: string; details?: string }) => 
    post<Activity>(`/leads/${leadId}/activities`, data),

  score: (leadId: string) => 
    get<LeadScore>(`/leads/${leadId}/score`),

  rescore: (leadId: string) => 
    post<{ detail: string; lead_id: string }>(`/leads/${leadId}/rescore`, {}),
};

// ============================================================
// Companies API
// ============================================================

export const companiesApi = {
  list: (filters?: { search?: string; industry?: string; relationship_status?: string; owner?: string; city?: string; state?: string; page?: number; page_size?: number }) => 
    get<PaginatedResponse<Company>>('/companies', filters),

  get: (id: string) => 
    get<Company>(`/companies/${id}`),

  create: (data: CompanyCreate) => 
    post<Company>('/companies', data),

  update: (id: string, data: Partial<CompanyCreate>) => 
    patch<Company>(`/companies/${id}`, data),

  delete: (id: string) => 
    del(`/companies/${id}`),

  research: (id: string) => 
    post<{ detail: string; execution_id: string }>(`/companies/${id}/research`, {}),
};

// ============================================================
// Contacts API
// ============================================================

export const contactsApi = {
  list: (filters?: { company?: string; search?: string; page?: number; page_size?: number }) => 
    get<PaginatedResponse<Contact>>('/contacts', filters),

  get: (id: string) => 
    get<Contact>(`/contacts/${id}`),

  create: (data: ContactCreate) => 
    post<Contact>('/contacts', data),

  update: (id: string, data: Partial<ContactCreate>) => 
    patch<Contact>(`/contacts/${id}`, data),

  delete: (id: string) => 
    del(`/contacts/${id}`),
};

// ============================================================
// Opportunities API
// ============================================================

export const opportunitiesApi = {
  list: (filters?: { stage?: OpportunityStage; pipeline?: string; owner?: string; company?: string; contact?: string; search?: string; page?: number; page_size?: number; include_stage_totals?: boolean }) =>
    get<PaginatedResponse<Opportunity> & { stage_totals?: OpportunityStageTotal[] }>('/opportunities', filters),

  get: (id: string) => 
    get<Opportunity>(`/opportunities/${id}`),

  create: (data: OpportunityCreate) => 
    post<Opportunity>('/opportunities', data),

  update: (id: string, data: OpportunityUpdate) =>
    patch<Opportunity>(`/opportunities/${id}`, data),

  delete: (id: string) => 
    del(`/opportunities/${id}`),

  changeStage: (id: string, stage: OpportunityStage) => 
    patch<Opportunity>(`/opportunities/${id}/stage`, { stage }),
};

export type OpportunityStageTotal = {
  stage: OpportunityStage;
  count: number;
  total_value: string | number;
  weighted_value: string | number;
};

// ============================================================
// Pipelines API
// ============================================================

export const pipelinesApi = {
  list: async (): Promise<Pipeline[]> => {
    const response = await get<PaginatedResponse<Pipeline> | Pipeline[]>('/pipelines');
    return Array.isArray(response) ? response : response.results || [];
  },

  get: (id: string) => 
    get<Pipeline>(`/pipelines/${id}`),

  create: (data: { name: string; is_default?: boolean }) => 
    post<Pipeline>('/pipelines', data),

  update: (id: string, data: { name?: string; is_default?: boolean }) => 
    patch<Pipeline>(`/pipelines/${id}`, data),

  delete: (id: string) => 
    del(`/pipelines/${id}`),

  stages: {
    list: (pipelineId: string) => 
      get<PipelineStage[]>(`/pipelines/${pipelineId}/stages`),

    create: (pipelineId: string, data: { name: string; order: number; probability?: number; is_won?: boolean; is_lost?: boolean; color?: string }) => 
      post<PipelineStage>(`/pipelines/${pipelineId}/stages`, data),

    update: (pipelineId: string, stageId: string, data: Partial<{ name: string; order: number; probability: number; is_won: boolean; is_lost: boolean; color: string }>) => 
      patch<PipelineStage>(`/pipelines/${pipelineId}/stages/${stageId}`, data),

    delete: (pipelineId: string, stageId: string) => 
      del(`/pipelines/${pipelineId}/stages/${stageId}`),

    reorder: (pipelineId: string, stageOrders: Array<{ id: string; order: number }>) => 
      post<{ detail: string }>(`/pipelines/${pipelineId}/reorder`, { stage_orders: stageOrders }),
  },
};

// ============================================================
// Activities API
// ============================================================

export const activitiesApi = {
  list: (filters?: { kind?: ActivityKind; lead?: string; company?: string; opportunity?: string; contact?: string; search?: string; page?: number; page_size?: number }) =>
    get<PaginatedResponse<Activity>>('/activities', filters),

  create: (data: { kind: ActivityKind; subject: string; details?: string; lead?: string; company?: string; contact?: string; opportunity?: string; metadata?: Record<string, unknown> }) => 
    post<Activity>('/activities', data),
};

// ============================================================
// Tasks API
// ============================================================

export const tasksApi = {
  list: (filters?: { lead?: string; opportunity?: string; contact?: string; assigned_to?: string; type?: TaskType; priority?: TaskPriority; status?: 'pending' | 'completed'; due_before?: string; search?: string; page?: number; page_size?: number }) =>
    get<PaginatedResponse<Task>>('/tasks', filters),

  get: (id: string) => 
    get<Task>(`/tasks/${id}`),

  create: (data: { title: string; type?: TaskType; priority?: TaskPriority; due_at?: string | null; lead?: string; contact?: string; opportunity?: string; assigned_to?: string; reminder_at?: string; is_recurring?: boolean; recurrence_rule?: Record<string, unknown> }) =>
    post<Task>('/tasks', data),

  update: (id: string, data: Partial<{ title: string; type: TaskType; priority: TaskPriority; due_at: string | null; completed_at: string; assigned_to: string; reminder_at: string; is_recurring: boolean; recurrence_rule: Record<string, unknown> }>) =>
    patch<Task>(`/tasks/${id}`, data),

  delete: (id: string) => 
    del(`/tasks/${id}`),

  complete: (id: string) => 
    post<Task>(`/tasks/${id}/complete`, {}),

  upcoming: (days = 7) => 
    get<Task[]>(`/tasks/upcoming`, { days }),
};

// ============================================================
// Dashboard API
// ============================================================

export const dashboardApi = {
  metrics: (scope?: DashboardScope) =>
    get<DashboardMetrics>('/dashboard', scope),

  timeseries: (days = 30) => 
    get<{ leads_over_time: Array<{ date: string; count: number }>; deals_won_over_time: Array<{ date: string; count: number; revenue: string }> }>(`/dashboard/timeseries`, { days }),

  funnel: (scope?: DashboardScope) =>
    get<Array<{ stage: string; count: number; rate: number }>>('/dashboard/funnel', scope),

  pipeline: (pipelineId?: string) => 
    get<Array<{ pipeline_id: string; pipeline_name: string; stages: Array<{ stage: string; count: number; total_value: string; probability: number; is_won: boolean; is_lost: boolean; color: string }> }>>(`/dashboard/pipeline`, pipelineId ? { pipeline_id: pipelineId } : {}),

  sources: () => 
    get<Array<{ source: string; count: number; qualified: number; converted: number; conversion_rate: number }>>('/dashboard/sources'),

  performance: () => 
    get<Array<{ user_id: string; user_name: string; leads_created: number; leads_qualified: number; opportunities_created: number; deals_won: number; revenue_won: string; activities_count: number }>>('/dashboard/performance'),
};

// ============================================================
// Campaigns API
// ============================================================

export const campaignsApi = {
  list: (status?: CampaignStatus, page?: number, page_size?: number) =>
    get<PaginatedResponse<Campaign>>('/campaigns', { status, page, page_size }),

  get: (id: string) => 
    get<Campaign>(`/campaigns/${id}`),

  create: (data: CampaignCreate) =>
    post<Campaign>('/campaigns', data),

  update: (id: string, data: Partial<CampaignCreate & { status: CampaignStatus }>) =>
    patch<Campaign>(`/campaigns/${id}`, data),

  delete: (id: string) => 
    del(`/campaigns/${id}`),

  launch: (id: string) => 
    post<{ detail: string; status: string }>(`/campaigns/${id}/launch`, {}),

  pause: (id: string) => 
    post<{ detail: string; status: string }>(`/campaigns/${id}/pause`, {}),

  recipients: {
    list: (campaignId: string, filters: { status?: string; search?: string; page?: number; page_size?: number } = {}) =>
      get<PaginatedResponse<CampaignRecipient>>(`/campaigns/${campaignId}/recipients`, { page: 1, ...filters }),

    add: (campaignId: string, data: { lead?: string; contact?: string }) => 
      post<CampaignRecipient>(`/campaigns/${campaignId}/recipients`, data),

    update: (campaignId: string, recipientId: string, data: Partial<{ status: CampaignRecipientStatus; personalized_content: string }>) => 
      patch<CampaignRecipient>(`/campaigns/${campaignId}/recipients/${recipientId}`, data),

    delete: (campaignId: string, recipientId: string) => 
      del(`/campaigns/${campaignId}/recipients/${recipientId}`),

    bulkApprove: (campaignId: string, recipientIds: string[]) => 
      post<{ approved: number }>(`/campaigns/${campaignId}/recipients/bulk-approve`, { recipient_ids: recipientIds }),
  },

  analytics: (id: string) => 
    get<{ total_recipients: number; sent: number; opened: number; replied: number; bounced: number; delivery_rate: number; open_rate: number; click_rate: number; reply_rate: number; bounce_rate: number; failed: number; unsubscribed: number; status_breakdown: Record<string, number> }>(`/campaigns/${id}/analytics`),
};

// ============================================================
// Communications API
// ============================================================

export const communicationsApi = {
  list: (filters?: { channel?: 'EMAIL' | 'LINKEDIN' | 'WHATSAPP' | 'CALL'; direction?: 'OUTBOUND' | 'INBOUND'; status?: CommunicationStatus; lead?: string; contact?: string; opportunity?: string; campaign?: string }) => 
    get<PaginatedResponse<Communication>>('/communications', filters),

  get: (id: string) => 
    get<Communication>(`/communications/${id}`),

  create: (data: { channel: 'EMAIL' | 'LINKEDIN' | 'WHATSAPP' | 'CALL'; direction: 'OUTBOUND' | 'INBOUND'; subject?: string; body_html?: string; body_text?: string; to_email?: string; to_phone?: string; lead?: string; contact?: string; opportunity?: string; campaign?: string }) => 
    post<Communication>('/communications', data),

  update: (id: string, data: Partial<{ subject: string; body_html: string; body_text: string; to_email: string; to_phone: string; status: CommunicationStatus; scheduled_at: string }>) => 
    patch<Communication>(`/communications/${id}`, data),

  approve: (id: string) => 
    post<{ detail: string }>(`/communications/${id}/approve`, {}),

  send: (id: string) => 
    post<{ detail: string; external_id: string }>(`/communications/${id}/send`, {}),

  retry: (id: string) => 
    post<{ detail: string }>(`/communications/${id}/retry`, {}),

  thread: (threadId: string) => 
    get<Communication[]>(`/communications/thread/${threadId}`),
};

// ============================================================
// AI Email Generation (legacy - use aiApi below for full features)
// ============================================================

// Moved to consolidated aiApi below

// ============================================================
// Email Templates API
// ============================================================

export const emailTemplatesApi = {
  list: () => 
    get<PaginatedResponse<EmailTemplate>>('/email-templates'),

  get: (id: string) => 
    get<EmailTemplate>(`/email-templates/${id}`),

  create: (data: { name: string; subject: string; body_html: string; body_text?: string; variables?: string[]; category?: string; tone?: string }) => 
    post<EmailTemplate>('/email-templates', data),

  update: (id: string, data: Partial<{ name: string; subject: string; body_html: string; body_text: string; variables: string[]; category: string; tone: string }>) => 
    patch<EmailTemplate>(`/email-templates/${id}`, data),

  delete: (id: string) => 
    del(`/email-templates/${id}`),
};

// ============================================================
// Automations API
// ============================================================

export const automationsApi = {
  list: (isActive?: boolean, trigger?: string, options?: { search?: string; page?: number; page_size?: number }) =>
    get<PaginatedResponse<{ id: string; tenant: string; name: string; description: string; trigger: string; trigger_config: Record<string, unknown>; workflow_definition: Record<string, unknown>; is_active: boolean; created_by: string | null; created_at: string; updated_at: string }>>('/automations', { is_active: isActive, trigger, ...options }),

  get: (id: string) => 
    get<{ id: string; tenant: string; name: string; description: string; trigger: string; trigger_config: Record<string, unknown>; workflow_definition: Record<string, unknown>; is_active: boolean; created_by: string | null; executions: Array<{ id: string; status: string; trigger_data: Record<string, unknown>; current_step: string; steps_completed: unknown[]; error_message: string; started_at: string; completed_at: string | null }>; created_at: string; updated_at: string }>(`/automations/${id}`),

  create: (data: { name: string; description?: string; trigger: string; trigger_config?: Record<string, unknown>; workflow_definition?: Record<string, unknown>; is_active?: boolean }) => 
    post<{ id: string; tenant: string; name: string; description: string; trigger: string; trigger_config: Record<string, unknown>; workflow_definition: Record<string, unknown>; is_active: boolean; created_by: string | null; created_at: string; updated_at: string }>('/automations', data),

  update: (id: string, data: Partial<{ name: string; description: string; trigger: string; trigger_config: Record<string, unknown>; workflow_definition: Record<string, unknown>; is_active: boolean }>) => 
    patch<{ id: string; tenant: string; name: string; description: string; trigger: string; trigger_config: Record<string, unknown>; workflow_definition: Record<string, unknown>; is_active: boolean; created_by: string | null; created_at: string; updated_at: string }>(`/automations/${id}`, data),

  delete: (id: string) => 
    del(`/automations/${id}`),

  trigger: (id: string, data?: Record<string, unknown>) => 
    post<{ execution_id: string; status: string; error_message?: string }>(`/automations/${id}/trigger`, data),

  executions: (automationId: string) => 
    get<PaginatedResponse<{ id: string; automation: string; status: string; trigger_data: Record<string, unknown>; current_step: string; steps_completed: unknown[]; error_message: string; started_at: string; completed_at: string | null }>>(`/automations/${automationId}/executions`),
};

// ============================================================
// Suppression List API
// ============================================================

export const suppressionApi = {
  list: () => 
    get<PaginatedResponse<{ id: string; tenant: string; email: string; reason: string; campaign: string | null; source_communication: string | null; created_at: string }>>('/suppression-list'),

  create: (data: { email: string; reason: 'UNSUBSCRIBED' | 'BOUNCED' | 'SPAM_COMPLAINT' | 'MANUAL' | 'GDPR' | 'DO_NOT_CONTACT'; campaign?: string; source_communication?: string }) => 
    post<{ id: string; tenant: string; email: string; reason: string; campaign: string | null; source_communication: string | null; created_at: string }>('/suppression-list', data),

  delete: (id: string) => 
    del(`/suppression-list/${id}`),
};

// ============================================================
// Settings API
// ============================================================

export const settingsApi = {
  get: () => 
    get<{ pipelines: Pipeline[]; lead_sources: Array<{ id: string; name: string; category: string }>; email_templates: EmailTemplate[]; agent_config: { enabled: boolean; discovery_enabled: boolean; research_enabled: boolean; qualification_enabled: boolean; outreach_enabled: boolean; auto_approve_outreach: boolean; max_daily_discovery: number; max_daily_outreach: number; default_tone: string; min_score_threshold: number } }>('/settings'),
};

// ============================================================
// AI API
// ============================================================

export interface DiscoveryCriteria {
  industry: string;
  location: string;
  business_type: string;
  company_size: string;
  target_profile: string;
  services_offered: string;
  keywords: string[];
  max_results: number;
}

export interface DiscoveredLead {
  id: string;
  first_name: string;
  last_name: string;
  company_name: string;
  email: string;
  phone: string;
  industry: string;
  city: string;
  state: string;
  confidence_score: number;
  source_urls: string[];
}

export interface ResearchResult {
  summary: string;
  industry_classification: string;
  potential_needs: string[];
  evidence_urls: string[];
  verified_facts: Record<string, unknown>;
  ai_hypotheses: Record<string, unknown>;
  confidence_score: number;
}

export interface QualificationResult {
  score: number;
  category: string;
  factors: Record<string, number>;
  reasoning: string;
  missing_info: string[];
  recommended_action: string;
}

export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantResponse {
  answer: string;
  sources: Array<{ title: string; href: string; snippet: string }>;
  context: string;
  tool_calls: Array<{ name: string; args: unknown; result: unknown }>;
}

export interface EmailGenerationRequest {
  lead_id: string;
  contact_id?: string;
  type: 'INTRO' | 'FOLLOW_UP' | 'MEETING_REQUEST' | 'PROPOSAL';
  tone?: 'PROFESSIONAL' | 'FRIENDLY' | 'DIRECT' | 'CONSULTATIVE';
}

export interface EmailGenerationResult {
  communication_id: string;
  subject: string;
  body_html: string;
  body_text: string;
}

export const aiApi = {
  // Lead Discovery
  discoverLeads: (criteria: DiscoveryCriteria) => 
    post<{ leads_found: number; leads: DiscoveredLead[] }>('/ai/discover', criteria),

  getDiscoveryHistory: () => 
    get<PaginatedResponse<{ id: string; type: string; status: string; input_params: Record<string, unknown>; output_summary: Record<string, unknown>; leads_created: number; companies_researched: number; leads_scored: number; emails_generated: number; started_at: string; completed_at: string | null }>>('/ai/discover/history'),

  // Company Research
  researchCompany: (companyId: string) => 
    post<ResearchResult>(`/ai/research/${companyId}`, {}),

  // Lead Qualification
  qualifyLead: (leadId: string) => 
    post<QualificationResult>(`/leads/${leadId}/qualify`, {}),

  getLeadScore: (leadId: string) => 
    get<{ current_score: number | null; category: string; reasoning: string; missing_info: string[]; recommended_action: string; last_scored_at: string | null; history: Array<{ id: string; lead: string; score: number; category: string; factors: Record<string, number>; reasoning: string; missing_info: string[]; recommended_action: string; model_version: string; created_at: string }> }>(`/leads/${leadId}/score`),

  // Assistant Chat
  chat: (messages: AssistantMessage[]) => 
    post<AssistantResponse>('/ai/assistant/chat', { messages }),

  // Email Generation
  generateEmail: (data: EmailGenerationRequest) => 
    post<EmailGenerationResult>('/ai/generate-email', data),
};
