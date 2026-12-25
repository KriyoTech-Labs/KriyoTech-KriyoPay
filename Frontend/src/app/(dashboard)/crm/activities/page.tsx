"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Filter, Search, Mail, Phone, User, MessageSquare, Calendar, MoreVertical, Edit, Trash2, Clock, ArrowUpRight, Building2, TrendingUp } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiSelect, UiBadge,
  UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd,
  UiAlert, UiSkeleton, UiModal, UiH3, UiForm, UiInput as FormInput,
  UiTextarea, UiSelect as FormSelect, FormTextarea,
} from "@/components/product-ui";
import { activitiesApi, leadsApi, companiesApi, opportunitiesApi, contactsApi, Activity, ActivityKind } from "@/lib/crm-api";
import { format, formatDistanceToNow } from "date-fns";

const KIND_OPTIONS = [
  { value: 'EMAIL_SENT', label: 'Email Sent' },
  { value: 'EMAIL_RECEIVED', label: 'Email Received' },
  { value: 'EMAIL_OPENED', label: 'Email Opened' },
  { value: 'EMAIL_CLICKED', label: 'Email Clicked' },
  { value: 'EMAIL_REPLIED', label: 'Email Replied' },
  { value: 'CALL_MADE', label: 'Call Made' },
  { value: 'CALL_RECEIVED', label: 'Call Received' },
  { value: 'MEETING_SCHEDULED', label: 'Meeting Scheduled' },
  { value: 'MEETING_HELD', label: 'Meeting Held' },
  { value: 'MEETING_CANCELLED', label: 'Meeting Cancelled' },
  { value: 'LINKEDIN_CONNECT', label: 'LinkedIn Connect' },
  { value: 'LINKEDIN_MESSAGE', label: 'LinkedIn Message' },
  { value: 'WHATSAPP_SENT', label: 'WhatsApp Sent' },
  { value: 'WHATSAPP_RECEIVED', label: 'WhatsApp Received' },
  { value: 'NOTE', label: 'Note' },
  { value: 'TASK_CREATED', label: 'Task Created' },
  { value: 'TASK_COMPLETED', label: 'Task Completed' },
  { value: 'LEAD_CREATED', label: 'Lead Created' },
  { value: 'LEAD_CONVERTED', label: 'Lead Converted' },
  { value: 'OPPORTUNITY_CREATED', label: 'Opportunity Created' },
  { value: 'STAGE_CHANGED', label: 'Stage Changed' },
  { value: 'AI_RESEARCH', label: 'AI Research' },
  { value: 'AI_QUALIFICATION', label: 'AI Qualification' },
];

const KIND_ICONS: Record<ActivityKind, React.ReactNode> = {
  EMAIL_SENT: <Mail size={14} color="#3B82F6" />,
  EMAIL_RECEIVED: <Mail size={14} color="#10B981" />,
  EMAIL_OPENED: <Mail size={14} color="#8B5CF6" />,
  EMAIL_CLICKED: <Mail size={14} color="#F59E0B" />,
  EMAIL_REPLIED: <Mail size={14} color="#06B6D4" />,
  EMAIL_BOUNCED: <Mail size={14} color="#EF4444" />,
  CALL_MADE: <Phone size={14} color="#16734A" />,
  CALL_RECEIVED: <Phone size={14} color="#059669" />,
  MEETING_SCHEDULED: <User size={14} color="#F59E0B" />,
  MEETING_HELD: <User size={14} color="#10B981" />,
  MEETING_CANCELLED: <User size={14} color="#EF4444" />,
  LINKEDIN_CONNECT: <MessageSquare size={14} color="#0A66C2" />,
  LINKEDIN_MESSAGE: <MessageSquare size={14} color="#0A66C2" />,
  WHATSAPP_SENT: <MessageSquare size={14} color="#25D366" />,
  WHATSAPP_RECEIVED: <MessageSquare size={14} color="#25D366" />,
  NOTE: <Clock size={14} color="#6B7280" />,
  TASK_CREATED: <Clock size={14} color="#F59E0B" />,
  TASK_COMPLETED: <Clock size={14} color="#10B981" />,
  LEAD_CREATED: <User size={14} color="#3B82F6" />,
  LEAD_CONVERTED: <User size={14} color="#10B981" />,
  OPPORTUNITY_CREATED: <User size={14} color="#16734A" />,
  STAGE_CHANGED: <Clock size={14} color="#8B5CF6" />,
  AI_RESEARCH: <Clock size={14} color="#8B5CF6" />,
  AI_QUALIFICATION: <Clock size={14} color="#F59E0B" />,
};

const KIND_COLORS: Record<ActivityKind, string> = {
  EMAIL_SENT: 'bg-blue-50 text-blue-700',
  EMAIL_RECEIVED: 'bg-emerald-50 text-emerald-700',
  EMAIL_OPENED: 'bg-violet-50 text-violet-700',
  EMAIL_CLICKED: 'bg-amber-50 text-amber-700',
  EMAIL_REPLIED: 'bg-sky-50 text-sky-700',
  EMAIL_BOUNCED: 'bg-rose-50 text-rose-700',
  CALL_MADE: 'bg-green-50 text-green-700',
  CALL_RECEIVED: 'bg-emerald-50 text-emerald-700',
  MEETING_SCHEDULED: 'bg-amber-50 text-amber-700',
  MEETING_HELD: 'bg-emerald-50 text-emerald-700',
  MEETING_CANCELLED: 'bg-rose-50 text-rose-700',
  LINKEDIN_CONNECT: 'bg-blue-50 text-blue-700',
  LINKEDIN_MESSAGE: 'bg-blue-50 text-blue-700',
  WHATSAPP_SENT: 'bg-green-50 text-green-700',
  WHATSAPP_RECEIVED: 'bg-green-50 text-green-700',
  NOTE: 'bg-slate-50 text-slate-700',
  TASK_CREATED: 'bg-amber-50 text-amber-700',
  TASK_COMPLETED: 'bg-emerald-50 text-emerald-700',
  LEAD_CREATED: 'bg-blue-50 text-blue-700',
  LEAD_CONVERTED: 'bg-emerald-50 text-emerald-700',
  OPPORTUNITY_CREATED: 'bg-green-50 text-green-700',
  STAGE_CHANGED: 'bg-violet-50 text-violet-700',
  AI_RESEARCH: 'bg-violet-50 text-violet-700',
  AI_QUALIFICATION: 'bg-amber-50 text-amber-700',
};

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState<{
    kind: ActivityKind | '';
    lead: string;
    company: string;
    opportunity: string;
    contact: string;
    search: string;
    page: number;
    page_size: number;
  }>({
    kind: '',
    lead: '',
    company: '',
    opportunity: '',
    contact: '',
    search: '',
    page: 1,
    page_size: 25,
  });
  const [showFilters, setShowFilters] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { kind, ...apiFilters } = filters;
      const res = await activitiesApi.list(kind ? { ...apiFilters, kind } : apiFilters);
      setActivities(res.results);
      setTotalCount(res.count);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load activities');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setFilters(prev => ({ ...prev, page }));
  };

  const handleCreate = async (data: any) => {
    await activitiesApi.create(data);
    setShowCreateForm(false);
    fetchActivities();
  };

  const handleDelete = async (activity: Activity) => {
    if (!window.confirm(`Delete this activity?`)) return;
    // Note: DELETE not implemented in API yet
    alert('Delete not implemented yet');
  };

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiH1>Activities</UiH1>
          <UiText className="text-base text-secondary">
            Track all sales activities and interactions
          </UiText>
        </UiBox>
        <UiBox sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <UiButton
            className="border"
            startIcon={<Filter size={16} />}
            onClick={() => setShowFilters(!showFilters)}
          >
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </UiButton>
          <UiButton
            startIcon={<Plus size={16} />}
            onClick={() => { setEditingActivity(null); setShowCreateForm(true); }}
          >
            Log Activity
          </UiButton>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Quick Filters */}
      {showFilters && (
        <UiBox sx={{ p: 3, mb: 4, border: '1px solid', borderColor: 'divider', borderRadius: 2, bg: 'background.default' }}>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 2, mb: 2 }}>
            <UiBox>
              <UiText className="text-sm font-medium text-secondary mb-1">Activity Type</UiText>
              <UiSelect
                value={filters.kind || ''}
                onChange={(e) => handleFilterChange('kind', e.target.value)}
              >
                <option value="" disabled>All Types</option>
                {KIND_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </UiSelect>
            </UiBox>
            <UiBox>
              <UiText className="text-sm font-medium text-secondary mb-1">Search</UiText>
              <UiInput
                placeholder="Subject, details..."
                value={filters.search || ''}
                onChange={(e) => handleFilterChange('search', e.target.value)}
              />
            </UiBox>
          </UiBox>
          <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <UiButton className="border" onClick={() => setFilters(prev => ({ ...prev, kind: '', lead: '', company: '', opportunity: '', contact: '', search: '', page: 1, page_size: 25 }))}>
              Clear All
            </UiButton>
          </UiBox>
        </UiBox>
      )}

      {/* Results Summary */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <UiText className="text-sm text-secondary">
          Showing {activities.length} of {totalCount} activit{totalCount === 1 ? 'y' : 'ies'}
        </UiText>
      </UiBox>

      {/* Activities Table */}
      <UiBox sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <UiTable sx={{ minWidth: '100%' }}>
          <UiTableHead>
            <UiTableRow>
              <UiTh style={{ width: '12%' }}>Type</UiTh>
              <UiTh style={{ width: '20%' }}>Subject</UiTh>
              <UiTh style={{ width: '15%' }}>Related To</UiTh>
              <UiTh style={{ width: '20%' }}>Details</UiTh>
              <UiTh style={{ width: '15%' }}>Created By</UiTh>
              <UiTh style={{ width: '13%' }}>Time</UiTh>
              <UiTh style={{ width: '5%' }}>Actions</UiTh>
            </UiTableRow>
          </UiTableHead>
          <UiTableBody>
            {loading ? (
              <UiTableRow>
                <UiTd colSpan={7} sx={{ textAlign: 'center', py: 16 }}>
                  <UiText className="text-secondary">Loading activities…</UiText>
                </UiTd>
              </UiTableRow>
            ) : activities.length === 0 ? (
              <UiTableRow>
                <UiTd colSpan={7} sx={{ textAlign: 'center', py: 16 }}>
                  <UiText className="text-secondary">No activities found</UiText>
                </UiTd>
              </UiTableRow>
            ) : (
              activities.map(activity => (
                <UiTableRow key={activity.id} hover>
                  <UiTd sx={{ py: 8 }}>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <UiBox
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          className: KIND_COLORS[activity.kind as ActivityKind] || 'bg-slate-50 text-slate-700',
                        }}
                      >
                        {KIND_ICONS[activity.kind as ActivityKind] || <Clock size={14} />}
                      </UiBox>
                      <UiBadge label={activity.kind.replace(/_/g, ' ')} className={`outlined ${KIND_COLORS[activity.kind as ActivityKind] || 'bg-slate-50 text-slate-700 ring-slate-200'}`} size="small" />
                    </UiBox>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiText className="text-base font-medium">{activity.subject}</UiText>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                      {activity.lead && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <User size={12} color="primary.main" />
                          <UiText className="text-xs text-secondary">
                            Lead: {activity.lead}
                          </UiText>
                        </UiBox>
                      )}
                      {activity.company && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <Building2 size={12} color="text.secondary" />
                          <UiText className="text-xs text-secondary">Company: {activity.company}</UiText>
                        </UiBox>
                      )}
                      {activity.opportunity && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <TrendingUp size={12} color="#F59E0B" />
                          <UiText className="text-xs text-secondary">Opp: {activity.opportunity}</UiText>
                        </UiBox>
                      )}
                      {activity.contact && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <MessageSquare size={12} color="#0A66C2" />
                          <UiText className="text-xs text-secondary">Contact: {activity.contact}</UiText>
                        </UiBox>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiText className="text-sm" style={{ maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {activity.details || '—'}
                    </UiText>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      {activity.created_by_name ? (
                        <>
                          <User size={14} color="text.secondary" />
                          <UiText className="text-sm">{activity.created_by_name}</UiText>
                        </>
                      ) : (
                        <UiText className="text-sm text-secondary">System</UiText>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                      <UiText className="text-sm">{format(new Date(activity.created_at), 'MMM d, yyyy HH:mm')}</UiText>
                      <UiText className="text-xs text-secondary">{formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}</UiText>
                    </UiBox>
                  </UiTd>
                  <UiTd sx={{ py: 8 }}>
                    <UiBox sx={{ display: 'flex', gap: 1 }}>
                      <UiButton
                        className="text"
                        startIcon={<Edit size={14} />}
                        onClick={(e) => { e.stopPropagation(); setEditingActivity(activity); setShowCreateForm(true); }}
                      >
                        Edit
                      </UiButton>
                      <UiButton
                        className="text rose"
                        startIcon={<Trash2 size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleDelete(activity); }}
                      >
                        Delete
                      </UiButton>
                    </UiBox>
                  </UiTd>
                </UiTableRow>
              ))
            )}
          </UiTableBody>
        </UiTable>
      </UiBox>

      {/* Pagination */}
      {totalCount > filters.page_size && (
        <UiBox sx={{ display: 'flex', justifyContent: 'center', gap: 1, mt: 4 }}>
          <UiButton
            className="border"
            onClick={() => handlePageChange(filters.page - 1)}
            disabled={filters.page <= 1}
          >
            Previous
          </UiButton>
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {Array.from({ length: Math.ceil(totalCount / filters.page_size) }, (_, i) => i + 1)
              .slice(Math.max(0, filters.page - 3), Math.min(Math.ceil(totalCount / filters.page_size), filters.page + 2))
              .map(page => (
                <UiButton
                  key={page}
                  className={page === filters.page ? 'bg-primary text-white' : 'border'}
                  onClick={() => handlePageChange(page)}
                >
                  {page}
                </UiButton>
              ))}
          </UiBox>
          <UiButton
            className="border"
            onClick={() => handlePageChange(filters.page + 1)}
            disabled={filters.page >= Math.ceil(totalCount / filters.page_size)}
          >
            Next
          </UiButton>
        </UiBox>
      )}

      {/* Create/Edit Modal */}
      {(showCreateForm || editingActivity) && (
        <UiBox
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            bg: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            p: 2,
            overflow: 'auto',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowCreateForm(false); setEditingActivity(null); } }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 600, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiForm onSubmit={editingActivity ? handleCreate : handleCreate}>
              <UiH3>{editingActivity ? 'Edit Activity' : 'Log Activity'}</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 2, mb: 2 }}>
                <UiBox>
              <UiBox>
                <UiText className="text-sm font-medium text-secondary mb-1">Activity Type *</UiText>
                <UiSelect
                  value={editingActivity?.kind || 'NOTE'}
                  onChange={(e) => { /* handled by form */ }}
                  required
                >
                  {KIND_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                </UiSelect>
              </UiBox>
                </UiBox>
                <UiBox>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Subject *</UiText>
                    <FormInput
                      placeholder="Brief description"
                      value={editingActivity?.subject || ''}
                      onChange={(e) => { /* handled by form */ }}
                      required
                      autoFocus
                    />
                  </UiBox>
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Details</UiText>
                    <FormTextarea
                      placeholder="Detailed notes..."
                      value={editingActivity?.details || ''}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => { /* handled by form */ }}
                      rows={3}
                    />
                  </UiBox>
                </UiBox>
                <UiBox>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Related Lead</UiText>
                    <FormSelect
                      value={editingActivity?.lead || ''}
                      onChange={(e) => { /* handled by form */ }}
                    >
                      <option value="">Select lead (optional)</option>
                    </FormSelect>
                  </UiBox>
                </UiBox>
                <UiBox>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Related Company</UiText>
                    <FormSelect
                      value={editingActivity?.company || ''}
                      onChange={(e) => { /* handled by form */ }}
                    >
                      <option value="">Select company (optional)</option>
                    </FormSelect>
                  </UiBox>
                </UiBox>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Related Opportunity</UiText>
                    <FormSelect
                      value={editingActivity?.opportunity || ''}
                      onChange={(e) => { /* handled by form */ }}
                    >
                      <option value="">Select opportunity (optional)</option>
                    </FormSelect>
                  </UiBox>
                </UiBox>
                <UiBox>
                  <UiBox>
                    <UiText className="text-sm font-medium text-secondary mb-1">Related Contact</UiText>
                    <FormSelect
                      value={editingActivity?.contact || ''}
                      onChange={(e) => { /* handled by form */ }}
                    >
                      <option value="">Select contact (optional)</option>
                    </FormSelect>
                  </UiBox>
              </UiBox>
              <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <UiButton type="button" className="border" onClick={() => { setShowCreateForm(false); setEditingActivity(null); }}>
                  Cancel
                </UiButton>
                <UiButton type="submit">
                  {editingActivity ? 'Update Activity' : 'Log Activity'}
                </UiButton>
              </UiBox>
            </UiForm>
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}