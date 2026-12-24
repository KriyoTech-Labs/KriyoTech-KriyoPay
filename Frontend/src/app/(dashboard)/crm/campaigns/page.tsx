"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Filter, Send, MoreVertical, Edit, Clock } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiSelect, UiBadge,
  UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd,
  UiAlert, UiSkeleton, UiModal, UiH3, UiForm, UiInput as FormInput,
  UiTextarea, UiSelect as FormSelect, UiTabs, UiTabList, UiTab, UiTabPanel,
  UiCard, FormTextarea,
} from "@/components/product-ui";
import { campaignsApi, leadsApi, contactsApi, emailTemplatesApi, Campaign, CampaignCreate, CampaignRecipient, CampaignRecipientStatus, CampaignStatus, EmailTemplate } from "@/lib/crm-api";

// Extended CampaignCreate with status for the form
interface CampaignFormData extends CampaignCreate {
  status: CampaignStatus;
}
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const CAMPAIGN_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const RECIPIENT_STATUS_OPTIONS: Record<string, { label: string; className: string }> = {
  PENDING: { label: 'Pending', className: 'bg-slate-50 text-slate-700 ring-slate-200' },
  APPROVED: { label: 'Approved', className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  SCHEDULED: { label: 'Scheduled', className: 'bg-violet-50 text-violet-700 ring-violet-200' },
  SENT: { label: 'Sent', className: 'bg-sky-50 text-sky-700 ring-sky-200' },
  DELIVERED: { label: 'Delivered', className: 'bg-cyan-50 text-cyan-700 ring-cyan-200' },
  OPENED: { label: 'Opened', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  CLICKED: { label: 'Clicked', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  REPLIED: { label: 'Replied', className: 'bg-green-50 text-green-700 ring-green-200' },
  BOUNCED: { label: 'Bounced', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
  FAILED: { label: 'Failed', className: 'bg-red-50 text-red-700 ring-red-200' },
  UNSUBSCRIBED: { label: 'Unsubscribed', className: 'bg-gray-50 text-gray-700 ring-gray-200' },
};

const CAMPAIGN_STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-slate-50 text-slate-700 ring-slate-200',
  SCHEDULED: 'bg-blue-50 text-blue-700 ring-blue-200',
  RUNNING: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-700 ring-amber-200',
  COMPLETED: 'bg-green-50 text-green-700 ring-green-200',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [leads, setLeads] = useState<Array<{ id: string; first_name: string; last_name: string; email: string; company_name: string | undefined }>>([]);
  const [contacts, setContacts] = useState<Array<{ id: string; first_name: string; last_name: string; email: string; company_name: string | undefined }>>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    status: '',
    page: 1,
    page_size: 25,
  });
  const [showFilters, setShowFilters] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [viewingCampaign, setViewingCampaign] = useState<Campaign | null>(null);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recipientFilters, setRecipientFilters] = useState({
    status: '',
    search: '',
    page: 1,
    page_size: 50,
  });
  const [formData, setFormData] = useState<CampaignFormData>({
    name: '',
    description: '',
    target_audience: '',
    industry: '',
    location: '',
    channel: 'EMAIL',
    email_template: '',
    start_date: '',
    end_date: '',
    max_per_day: 50,
    delay_between_sends: 300,
    status: 'DRAFT',
  });

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await campaignsApi.list(filters.status as CampaignStatus | undefined);
      setCampaigns(res.results);
      setTotalCount(res.count);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load campaigns');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await emailTemplatesApi.list();
      setTemplates(res.results);
    } catch (e) {
      console.error('Failed to load templates:', e);
    }
  }, []);

  const fetchLeadsAndContacts = useCallback(async () => {
    try {
      const [leadsRes, contactsRes] = await Promise.all([
        leadsApi.list({ status: 'QUALIFIED', page_size: 500 }),
        contactsApi.list({ page_size: 500 }),
      ]);
      setLeads(leadsRes.results.map(l => ({ id: l.id, first_name: l.first_name, last_name: l.last_name, email: l.email, company_name: l.company_name })));
      setContacts(contactsRes.results.map(c => ({ id: c.id, first_name: c.first_name, last_name: c.last_name, email: c.email, company_name: c.company_name })));
    } catch (e) {
      console.error('Failed to load leads/contacts:', e);
    }
  }, []);

  useEffect(() => {
    fetchCampaigns();
    fetchTemplates();
    fetchLeadsAndContacts();
  }, [fetchCampaigns, fetchTemplates, fetchLeadsAndContacts]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setFilters(prev => ({ ...prev, page }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    // Remove status from formData before sending to API (not part of CampaignCreate)
    const { status, ...createData } = formData;
    await campaignsApi.create(createData);
    setShowCreateForm(false);
    setFormData({
      name: '',
      description: '',
      target_audience: '',
      industry: '',
      location: '',
      channel: 'EMAIL',
      email_template: '',
      start_date: '',
      end_date: '',
      max_per_day: 50,
      delay_between_sends: 300,
      status: 'DRAFT',
    });
    fetchCampaigns();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    if (!editingCampaign) return;
    await campaignsApi.update(editingCampaign.id, formData);
    setEditingCampaign(null);
    setShowCreateForm(false);
    fetchCampaigns();
  };

  const handleDelete = async (campaign: Campaign) => {
    if (!window.confirm(`Delete ${campaign.name}?`)) return;
    await campaignsApi.delete(campaign.id);
    fetchCampaigns();
  };

  const handleLaunch = async (campaign: Campaign) => {
    if (!window.confirm(`Launch campaign "${campaign.name}"?`)) return;
    try {
      await campaignsApi.launch(campaign.id);
      fetchCampaigns();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to launch campaign');
    }
  };

  const handlePause = async (campaign: Campaign) => {
    try {
      await campaignsApi.pause(campaign.id);
      fetchCampaigns();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to pause campaign');
    }
  };

  const handleViewCampaign = async (campaign: Campaign) => {
    setViewingCampaign(campaign);
    await fetchRecipients(campaign.id);
  };

  const fetchRecipients = async (campaignId: string) => {
    setRecipientLoading(true);
    try {
      const res = await campaignsApi.recipients.list(campaignId);
      setRecipients(res.results);
    } catch (e) {
      console.error('Failed to load recipients:', e);
    } finally {
      setRecipientLoading(false);
    }
  };

  const handleBulkApprove = async (campaignId: string, recipientIds: string[]) => {
    try {
      await campaignsApi.recipients.bulkApprove(campaignId, recipientIds);
      await fetchRecipients(campaignId);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to approve recipients');
    }
  };

  const handleRecipientFilterChange = (key: string, value: string) => {
    setRecipientFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiH1>Campaigns</UiH1>
          <UiText variant="body1" color="text.secondary">
            Manage outreach campaigns and track performance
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
            className="bg-primary"
            startIcon={<Plus size={16} />}
            onClick={() => { 
              setEditingCampaign(null); 
              setFormData({
                name: '',
                description: '',
                target_audience: '',
                industry: '',
                location: '',
                channel: 'EMAIL',
                email_template: '',
                start_date: '',
                end_date: '',
                max_per_day: 50,
                delay_between_sends: 300,
                status: 'DRAFT',
              });
              setShowCreateForm(true); 
            }}
          >
            Create Campaign
          </UiButton>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Quick Filters */}
      {showFilters && (
        <UiBox sx={{ p: 3, mb: 4, border: '1px solid', borderColor: 'divider', borderRadius: 2, bg: 'background.default' }}>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 2, mb: 2 }}>
            <UiSelect
              label="Status"
              value={filters.status || ''}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              options={CAMPAIGN_STATUS_OPTIONS}
            />
          </UiBox>
          <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <UiButton className="border" onClick={() => setFilters({ status: '', page: 1, page_size: 25 })}>
              Clear All
            </UiButton>
          </UiBox>
        </UiBox>
      )}

      {/* Campaigns List */}
      <UiBox sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <UiTable sx={{ minWidth: '100%' }}>
          <UiTableHead>
            <UiTableRow>
              <UiTh style={{ width: '25%' }}>Campaign</UiTh>
              <UiTh style={{ width: '12%' }}>Channel</UiTh>
              <UiTh style={{ width: '10%' }}>Status</UiTh>
              <UiTh style={{ width: '10%' }}>Recipients</UiTh>
              <UiTh style={{ width: '10%' }}>Sent</UiTh>
              <UiTh style={{ width: '10%' }}>Open Rate</UiTh>
              <UiTh style={{ width: '10%' }}>Reply Rate</UiTh>
              <UiTh style={{ width: '8%' }}>Schedule</UiTh>
              <UiTh style={{ width: '5%' }}>Actions</UiTh>
            </UiTableRow>
          </UiTableHead>
          <UiTableBody>
            {loading && (
              <UiTableRow>
                <UiTd colSpan={9} style={{ textAlign: 'center', paddingTop: 16, paddingBottom: 16 }}>
                  <UiText color="text.secondary">Loading campaigns…</UiText>
                </UiTd>
              </UiTableRow>
            )}
            {!loading && campaigns.length === 0 && (
              <UiTableRow>
                <UiTd colSpan={9} style={{ textAlign: 'center', paddingTop: 16, paddingBottom: 16 }}>
                  <UiText color="text.secondary">No campaigns found</UiText>
                </UiTd>
              </UiTableRow>
            )}
            {!loading && campaigns.length > 0 && (
              campaigns.map(campaign => (
                  <UiTableRow key={campaign.id} hover>
                    <UiTd>
                      <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                        <UiText variant="body2" weight="medium">{campaign.name}</UiText>
                        <UiText variant="caption" color="text.secondary">{campaign.description || 'No description'}</UiText>
                      </UiBox>
                    </UiTd>
                    <UiTd>
                      <UiBox sx={{ px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default', fontSize: 12 }}>
                        {campaign.channel}
                      </UiBox>
                    </UiTd>
                    <UiTd>
                      <UiBox
                        sx={{
                          px: 1.5,
                          py: 0.5,
                          borderRadius: 1,
                          fontSize: 12,
                          fontWeight: 600,
                          ...(CAMPAIGN_STATUS_COLORS[campaign.status] ? {
                            bg: CAMPAIGN_STATUS_COLORS[campaign.status].replace('50', 'light').replace('700', 'main').split(' ')[0] + '.light',
                            color: CAMPAIGN_STATUS_COLORS[campaign.status].split(' ')[0].replace('50', 'main').replace('700', 'main'),
                          } : { bg: 'default.light', color: 'default.main' }),
                        }}
                      >
                        {campaign.status}
                      </UiBox>
                    </UiTd>
                    <UiTd>
                    <UiText variant="body2">{campaign.recipients?.length || 0}</UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">—</UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">—</UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">—</UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">
                      {campaign.start_date ? format(new Date(campaign.start_date), 'MMM d, yyyy') : 'Not scheduled'}
                    </UiText>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', gap: 1 }}>
                      <UiButton
                        startIcon={<BarChart3 size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleViewCampaign(campaign); }}
                      >
                        Analytics
                      </UiButton>
                      {campaign.status === 'DRAFT' && (
                        <UiButton
                          className="text-primary"
                          startIcon={<Play size={14} />}
                          onClick={(e) => { e.stopPropagation(); handleLaunch(campaign); }}
                        >
                          Launch
                        </UiButton>
                      )}
                      {campaign.status === 'RUNNING' && (
                        <UiButton
                          className="text-warning"
                          startIcon={<Pause size={14} />}
                          onClick={(e) => { e.stopPropagation(); handlePause(campaign); }}
                        >
                          Pause
                        </UiButton>
                      )}
                      <UiButton
                        startIcon={<Edit size={14} />}
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          setEditingCampaign(campaign); 
                          setFormData({
                            name: campaign.name,
                            description: campaign.description || '',
                            target_audience: campaign.target_audience || '',
                            industry: campaign.industry || '',
                            location: campaign.location || '',
                            channel: campaign.channel,
                            email_template: campaign.email_template || '',
                            start_date: campaign.start_date || '',
                            end_date: campaign.end_date || '',
                            max_per_day: campaign.max_per_day,
                            delay_between_sends: campaign.delay_between_sends,
                            status: campaign.status,
                          });
                          setShowCreateForm(true); 
                        }}
                      >
                        Edit
                      </UiButton>
                      <UiButton
                        className="text-error"
                        startIcon={<Trash2 size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleDelete(campaign); }}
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
                  className={page === filters.page ? 'bg-primary' : 'border'}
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
      {(showCreateForm || editingCampaign) && (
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
          onClick={(e) => { if (e.target === e.currentTarget) { setShowCreateForm(false); setEditingCampaign(null); } }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 700, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiForm onSubmit={editingCampaign ? handleUpdate : handleCreate}>
              <UiH3>{editingCampaign ? 'Edit Campaign' : 'New Campaign'}</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 2, mb: 2 }}>
                <UiBox>
                  <FormInput
                    label="Campaign Name *"
                    placeholder="Q1 Outreach - Manufacturing"
                    value={editingCampaign?.name || ''}
                    onChange={(e) => { /* handled by form */ }}
                    required
                    autoFocus
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Channel"
                    value={editingCampaign?.channel || 'EMAIL'}
                    onChange={(e) => { /* handled by form */ }}
                    options={[
                      { value: 'EMAIL', label: 'Email' },
                      { value: 'LINKEDIN', label: 'LinkedIn' },
                      { value: 'WHATSAPP', label: 'WhatsApp' },
                    ]}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Email Template"
                    value={formData.email_template}
                    onChange={(e) => setFormData(prev => ({ ...prev, email_template: e.target.value }))}
                    options={templates.map(t => ({ value: t.id, label: t.name }))}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Status"
                    value={formData.status || 'DRAFT'}
                    onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value as CampaignStatus }))}
                    options={CAMPAIGN_STATUS_OPTIONS}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="datetime-local"
                    label="Start Date"
                    value={formData.start_date ? formData.start_date.slice(0, 16) : ''}
                    onChange={(e) => setFormData(prev => ({ ...prev, start_date: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="datetime-local"
                    label="End Date"
                    value={formData.end_date ? formData.end_date.slice(0, 16) : ''}
                    onChange={(e) => setFormData(prev => ({ ...prev, end_date: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="number"
                    label="Max Emails/Day"
                    value={formData.max_per_day}
                    onChange={(e) => setFormData(prev => ({ ...prev, max_per_day: parseInt(e.target.value) || 0 }))}
                    min="1"
                    max="500"
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="number"
                    label="Delay Between Sends (seconds)"
                    value={formData.delay_between_sends}
                    onChange={(e) => setFormData(prev => ({ ...prev, delay_between_sends: parseInt(e.target.value) || 0 }))}
                    min="60"
                    max="3600"
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <FormInput
                    label="Target Audience"
                    placeholder="Decision makers in manufacturing companies..."
                    value={formData.target_audience}
                    onChange={(e) => setFormData(prev => ({ ...prev, target_audience: e.target.value }))}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <FormInput
                    label="Industry Focus"
                    placeholder="Manufacturing, Technology, etc."
                    value={formData.industry}
                    onChange={(e) => setFormData(prev => ({ ...prev, industry: e.target.value }))}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <FormInput
                    label="Location Focus"
                    placeholder="Pune, Maharashtra, India"
                    value={formData.location}
                    onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <FormTextarea
                    label="Description"
                    placeholder="Campaign description and goals..."
                    value={formData.description}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    rows={3}
                  />
                </UiBox>
              </UiBox>
              <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <UiButton type="button" className="border" onClick={() => { setShowCreateForm(false); setEditingCampaign(null); }}>
                  Cancel
                </UiButton>
                <UiButton type="submit" className="bg-primary">
                  {editingCampaign ? 'Update Campaign' : 'Create Campaign'}
                </UiButton>
              </UiBox>
            </UiForm>
          </UiBox>
        </UiBox>
      )}

      {/* Campaign Detail / Analytics Modal */}
      {viewingCampaign && (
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
            zIndex: 1400,
            p: 2,
            overflow: 'auto',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setViewingCampaign(null); }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 1000, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
              <UiH3>{viewingCampaign.name}</UiH3>
              <UiButton variant="text" size="small" onClick={() => setViewingCampaign(null)}>
                <X size={20} />
              </UiButton>
            </UiBox>

            <UiTabs defaultValue="recipients" variant="fullWidth" sx={{ mb: 4 }}>
              <UiTabList>
                <UiTab value="recipients">
                  <Users size={16} sx={{ mr: 1 }} />
                  Recipients ({recipients.length})
                </UiTab>
                <UiTab value="analytics">
                  <BarChart3 size={16} sx={{ mr: 1 }} />
                  Analytics
                </UiTab>
              </UiTabList>

              <UiTabPanel value="recipients">
                {/* Recipient Filters */}
                <UiBox sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
                  <UiSelect
                    label="Status"
                    placeholder="All Statuses"
                    value={recipientFilters.status || ''}
                    onChange={(e) => handleRecipientFilterChange('status', e.target.value)}
                    options={Object.entries(RECIPIENT_STATUS_OPTIONS).map(([value, config]) => ({ value, label: config.label }))}
                    style={{ minWidth: 200 }}
                  />
                  <UiInput
                    label="Search"
                    placeholder="Name, email..."
                    value={recipientFilters.search || ''}
                    onChange={(e) => handleRecipientFilterChange('search', e.target.value)}
                    startIcon={<Search size={16} />}
                    style={{ minWidth: 250 }}
                  />
                  <UiButton
                    variant="outlined"
                    startIcon={<Download size={16} />}
                    onClick={() => { /* Export recipients */ }}
                  >
                    Export
                  </UiButton>
                </UiBox>

                {/* Recipients Table */}
                <UiBox sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
                  <UiTable sx={{ minWidth: '100%' }}>
                    <UiTableHead>
                      <UiTableRow>
                        <UiTh style={{ width: 48 }}>
                          <input type="checkbox" aria-label="Select all" />
                        </UiTh>
                        <UiTh style={{ width: '20%' }}>Contact</UiTh>
                        <UiTh style={{ width: '15%' }}>Company</UiTh>
                        <UiTh style={{ width: '15%' }}>Email</UiTh>
                        <UiTh style={{ width: '12%' }}>Status</UiTh>
                        <UiTh style={{ width: '10%' }}>Sent</UiTh>
                        <UiTh style={{ width: '10%' }}>Opened</UiTh>
                        <UiTh style={{ width: '10%' }}>Action</UiTh>
                      </UiTableRow>
                    </UiTableHead>
                    <UiTableBody>
                      {recipientLoading && (
                        <UiTableRow>
                          <UiTd colSpan={8} style={{ textAlign: 'center', paddingTop: 16, paddingBottom: 16 }}>
                            <UiText color="text.secondary">Loading recipients…</UiText>
                          </UiTd>
                        </UiTableRow>
                      )}
                      {!recipientLoading && recipients.length === 0 && (
                        <UiTableRow>
                          <UiTd colSpan={8} style={{ textAlign: 'center', paddingTop: 16, paddingBottom: 16 }}>
                            <UiText color="text.secondary">No recipients added yet</UiText>
                          </UiTd>
                        </UiTableRow>
                      )}
                      {!recipientLoading && recipients.length > 0 && (
                        recipients.map((recipient, i) => (
                          <UiTableRow key={recipient.id} hover>
                            <UiTd style={{ width: 48 }}>
                              <input type="checkbox" />
                            </UiTd>
                            <UiTd>
                              <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                <UiText variant="body2" weight="medium">
                                  {recipient.lead_detail ? `${recipient.lead_detail.first_name} ${recipient.lead_detail.last_name}` : recipient.contact_detail ? `${recipient.contact_detail.first_name} ${recipient.contact_detail.last_name}` : 'Unknown'}
                                </UiText>
                                {recipient.lead_detail?.company_name && (
                                  <UiText variant="caption" color="text.secondary">{recipient.lead_detail.company_name}</UiText>
                                )}
                              </UiBox>
                            </UiTd>
                            <UiTd>
                              <UiText variant="body2" color="text.secondary">
                                {recipient.lead_detail?.company_name || recipient.contact_detail?.company_name || '—'}
                              </UiText>
                            </UiTd>
                            <UiTd>
                              <UiText variant="body2">{recipient.lead_detail?.email || recipient.contact_detail?.email || '—'}</UiText>
                            </UiTd>
                            <UiTd>
                              {(() => {
                                const statusConfig = RECIPIENT_STATUS_OPTIONS[recipient.status] || { label: recipient.status, className: '' };
                                return <UiBadge variant="outlined" className={statusConfig.className}>{statusConfig.label}</UiBadge>;
                              })()}
                            </UiTd>
                            <UiTd>
                              <UiText variant="body2" color="text.secondary">
                                {recipient.sent_at ? format(new Date(recipient.sent_at), 'MMM d, HH:mm') : '—'}
                              </UiText>
                            </UiTd>
                            <UiTd>
                              <UiText variant="body2" color="text.secondary">
                                {recipient.opened_at ? format(new Date(recipient.opened_at), 'MMM d, HH:mm') : '—'}
                              </UiText>
                            </UiTd>
                            <UiTd>
                              <UiBox sx={{ display: 'flex', gap: 1 }}>
                                {recipient.status === 'PENDING' && (
                                  <UiButton
                                    variant="text"
                                    size="small"
                                    color="success"
                                    startIcon={<Check size={14} />}
                                    onClick={() => handleBulkApprove(viewingCampaign!.id, [recipient.id])}
                                  >
                                    Approve
                                  </UiButton>
                                )}
                                {recipient.status === 'APPROVED' && (
                                  <UiButton variant="text" size="small" color="warning">
                                    Reschedule
                                  </UiButton>
                                )}
                              </UiBox>
                            </UiTd>
                          </UiTableRow>
                        ))
                      )}
                    </UiTableBody>
                  </UiTable>
                </UiBox>

                {/* Bulk Actions */}
                <UiBox sx={{ mt: 3, display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                  <UiButton variant="outlined" onClick={() => handleBulkApprove(viewingCampaign!.id, recipients.filter(r => r.status === 'PENDING').map(r => r.id))}>
                    Approve All Pending
                  </UiButton>
                </UiBox>
              </UiTabPanel>

              <UiTabPanel value="analytics">
                <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <UiCard sx={{ p: 3 }}>
                    <UiH3 sx={{ mb: 3 }}>Campaign Performance</UiH3>
                    <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 3 }}>
                      <MetricCard title="Total Recipients" value={recipients.length} icon={Users} color="primary" />
                      <MetricCard title="Approved" value={recipients.filter(r => r.status === 'APPROVED').length} icon={Check} color="success" />
                      <MetricCard title="Sent" value={recipients.filter(r => r.status === 'SENT' || r.status === 'DELIVERED').length} icon={Send} color="info" />
                      <MetricCard title="Opened" value={recipients.filter(r => r.status === 'OPENED').length} icon={Mail} color="warning" />
                      <MetricCard title="Replied" value={recipients.filter(r => r.status === 'REPLIED').length} icon={MessageSquare} color="success" />
                      <MetricCard title="Bounced" value={recipients.filter(r => r.status === 'BOUNCED').length} icon={X} color="error" />
                    </UiBox>
                  </UiCard>

                  <UiCard sx={{ p: 3 }}>
                    <UiH3 sx={{ mb: 3 }}>Status Breakdown</UiH3>
                    <UiBox sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                      {Object.entries(RECIPIENT_STATUS_OPTIONS).map(([status, config]) => {
                        const count = recipients.filter(r => r.status === status).length;
                        if (count === 0) return null;
                        return (
                          <UiBox key={status} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 2, bg: 'background.default', borderRadius: 1 }}>
                            <UiBadge variant="outlined" className={config.className}>{config.label}</UiBadge>
                            <UiText variant="body1" weight="medium">{count}</UiText>
                          </UiBox>
                        );
                      })}
                    </UiBox>
                  </UiCard>
                </UiBox>
              </UiTabPanel>
            </UiTabs>
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}

function MetricCard({ title, value, icon: Icon, color }: { title: string; value: number; icon: React.ElementType; color: string }) {
  const COLOR_CLASSES: Record<string, string> = {
    primary: 'bg-blue-50 text-blue-700 ring-blue-200',
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    warning: 'bg-amber-50 text-amber-700 ring-amber-200',
    error: 'bg-rose-50 text-rose-700 ring-rose-200',
    info: 'bg-sky-50 text-sky-700 ring-sky-200',
  };
  return (
    <UiBox sx={{ textAlign: 'center', p: 2, bg: 'background.paper', borderRadius: 1 }}>
      <UiBox
        sx={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 1',
          className: COLOR_CLASSES[color] || COLOR_CLASSES.primary,
        }}
      >
        <Icon size={20} aria-hidden="true" />
      </UiBox>
      <UiText variant="h5" weight="bold">{value}</UiText>
      <UiText variant="caption" color="text.secondary">{title}</UiText>
    </UiBox>
  );
}

import { MessageSquare, Users, Check, X, Mail, Search, Trash2, BarChart3, Download, Play, Pause } from "lucide-react";
