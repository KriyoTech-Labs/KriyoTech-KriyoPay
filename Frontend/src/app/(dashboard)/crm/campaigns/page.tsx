"use client";

import { useCallback, useContext, useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Pagination, Stack, Tab, TablePagination, Tabs, TextField, Typography } from "@mui/material";
import { Megaphone, MoreHorizontal, Plus } from "lucide-react";
import { UiSelect, UiTable, UiTableBody, UiTableHead, UiTableRow, UiTd, UiTh } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { campaignsApi, emailTemplatesApi, type Campaign, type CampaignCreate, type CampaignRecipient, type CampaignStatus, type EmailTemplate } from "@/lib/crm-api";
import { format } from "date-fns";
import { CrmEditor, CrmFieldset, CrmPage, CrmPanel, crmFields, crmTable } from "../components/crm-page";

const CAMPAIGN_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const recipientLabels: Record<string, string> = {
  PENDING: "Pending", APPROVED: "Approved", SCHEDULED: "Scheduled", SENT: "Sent",
  DELIVERED: "Delivered", OPENED: "Opened", CLICKED: "Clicked", REPLIED: "Replied",
  BOUNCED: "Bounced", FAILED: "Failed", UNSUBSCRIBED: "Unsubscribed",
};

const channels = { EMAIL: "Email", LINKEDIN: "LinkedIn", WHATSAPP: "WhatsApp" };
const statusColors = { DRAFT: "default", SCHEDULED: "info", RUNNING: "success", PAUSED: "warning", COMPLETED: "success", CANCELLED: "error" } as const;
const editorGrid = { ...crmFields, "& label": undefined };

function localDate(value?: string | null) {
  return value ? format(new Date(value), "yyyy-MM-dd'T'HH:mm") : "";
}

function scheduleDate(value: string, previous?: string | null) {
  return value ? value === localDate(previous) ? previous ?? null : new Date(value).toISOString() : null;
}


export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    status: '',
    page: 1,
    page_size: 25,
  });
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [editor, setEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [menu, setMenu] = useState<{ anchor: HTMLElement; campaign: Campaign }>();
  const [detailTab, setDetailTab] = useState<'recipients' | 'analytics'>('recipients');
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== 'AUDITOR');
  const [viewingCampaign, setViewingCampaign] = useState<Campaign | null>(null);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recipientTotal, setRecipientTotal] = useState(0);
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof campaignsApi.analytics>>>();
  const [analyticsError, setAnalyticsError] = useState(false);
  const [recipientError, setRecipientError] = useState("");
  const [recipientRefresh, setRecipientRefresh] = useState(0);
  const [recipientFilters, setRecipientFilters] = useState({
    status: '',
    search: '',
    page: 1,
    page_size: 50,
  });

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await campaignsApi.list(filters.status as CampaignStatus | undefined, filters.page, filters.page_size);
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

  useEffect(() => {
    void fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    void fetchTemplates();
  }, [fetchTemplates]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setFilters(prev => ({ ...prev, page }));
  };

  function openEditor(campaign: Campaign | null) {
    setEditingCampaign(campaign);
    setFormError("");
    setEditor(true);
  }

  async function saveCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const name = value("name");
    const start = value("start_date");
    const end = value("end_date");
    if (!name || (start && end && end < start)) {
      setFormError(name ? "The end date must be on or after the start date." : "Enter a campaign name.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const payload: CampaignCreate = {
        name, description: value("description"), target_audience: value("target_audience"),
        industry: value("industry"), location: value("location"), channel: value("channel") as CampaignCreate["channel"],
        email_template: value("email_template") || null,
        start_date: scheduleDate(start, editingCampaign?.start_date),
        end_date: scheduleDate(end, editingCampaign?.end_date),
        max_per_day: Number(value("max_per_day")), delay_between_sends: Number(value("delay_between_sends")),
      };
      if (editingCampaign) await campaignsApi.update(editingCampaign.id, payload);
      else await campaignsApi.create(payload);
      setEditor(false);
      void fetchCampaigns();
    } catch {
      setFormError("Could not save the campaign. Check its name, schedule, and template.");
    } finally {
      setSaving(false);
    }
  }

  const handleDelete = async (campaign: Campaign) => {
    if (!window.confirm(`Delete ${campaign.name}?`)) return;
    try {
      await campaignsApi.delete(campaign.id);
      if (campaigns.length === 1 && filters.page > 1) handlePageChange(filters.page - 1);
      else void fetchCampaigns();
    } catch {
      setError("Could not delete the campaign.");
    }
  };

  const handleLaunch = async (campaign: Campaign) => {
    if (!window.confirm(`Launch campaign "${campaign.name}"?`)) return;
    try {
      await campaignsApi.launch(campaign.id);
      fetchCampaigns();
    } catch {
      setError('Could not launch the campaign.');
    }
  };

  const handlePause = async (campaign: Campaign) => {
    try {
      await campaignsApi.pause(campaign.id);
      fetchCampaigns();
    } catch {
      setError('Could not pause the campaign.');
    }
  };

  const handleViewCampaign = (campaign: Campaign) => {
    setRecipients([]);
    setRecipientTotal(0);
    setAnalytics(undefined);
    setAnalyticsError(false);
    setRecipientError("");
    setRecipientFilters({ status: "", search: "", page: 1, page_size: 50 });
    setDetailTab("recipients");
    setViewingCampaign(campaign);
  };

  useEffect(() => {
    if (!viewingCampaign) return;
    let active = true;
    setRecipientLoading(true);
    setRecipientError("");
    campaignsApi.recipients.list(viewingCampaign.id, recipientFilters).then(
      (result) => {
        if (!active) return;
        setRecipients(result.results);
        setRecipientTotal(result.count);
        setRecipientLoading(false);
      },
      () => { if (active) { setRecipientLoading(false); setRecipientError("Could not load recipients."); } },
    );
    return () => { active = false; };
  }, [viewingCampaign, recipientFilters, recipientRefresh]);

  useEffect(() => {
    if (!viewingCampaign) return;
    let active = true;
    campaignsApi.analytics(viewingCampaign.id).then(
      (result) => { if (active) setAnalytics(result); },
      () => { if (active) setAnalyticsError(true); },
    );
    return () => { active = false; };
  }, [viewingCampaign, recipientRefresh]);

  const handleBulkApprove = async (campaignId: string, recipientIds: string[]) => {
    try {
      await campaignsApi.recipients.bulkApprove(campaignId, recipientIds);
      setRecipientRefresh((value) => value + 1);
    } catch {
      setRecipientError('Could not approve these recipients.');
    }
  };

  const handleRecipientFilterChange = (key: string, value: string) => {
    setRecipientFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };


  const pageCount = Math.ceil(totalCount / filters.page_size);
  const templateOptions = templates.map(({ id, name }) => ({ id, name }));
  if (editingCampaign?.email_template && !templateOptions.some(({ id }) => id === editingCampaign.email_template)) {
    templateOptions.push({ id: editingCampaign.email_template, name: editingCampaign.email_template_detail?.name || "Current template" });
  }
  const pending = recipients.filter(({ status }) => status === "PENDING");

  return (
    <CrmPage title="Campaigns" icon={Megaphone} description="Plan outreach, review recipients, and track campaign performance."
      action={writable && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => openEditor(null)}>Create campaign</Button>}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <CrmPanel title="Campaign directory" description={loading ? "Loading campaigns…" : `${totalCount} ${filters.status ? "matching " : ""}campaign${totalCount === 1 ? "" : "s"}`}
        action={filters.status && <Button size="small" onClick={() => handleFilterChange("status", "")}>Clear filter</Button>}
        controls={<Box><label htmlFor="campaign-status">Status</label><UiSelect id="campaign-status" value={filters.status || ""}
          options={[{ value: "", label: "All statuses" }, ...CAMPAIGN_STATUS_OPTIONS]} onChange={(event) => handleFilterChange("status", event.target.value)} /></Box>}>
        <Box role="region" aria-label="Campaign results" sx={{ overflowX: "auto" }}>
          <UiTable sx={crmTable}>
            <UiTableHead><UiTableRow><UiTh>Campaign</UiTh><UiTh>Status</UiTh><UiTh>Recipients</UiTh><UiTh>Schedule</UiTh><UiTh>Actions</UiTh></UiTableRow></UiTableHead>
            <UiTableBody>
              {!loading && campaigns.length ? campaigns.map((campaign) => (
                <UiTableRow key={campaign.id} hover>
                  <UiTd>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{campaign.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{[channels[campaign.channel], campaign.description].filter(Boolean).join(" · ")}</Typography>
                  </UiTd>
                  <UiTd data-label="Status"><Chip size="small" variant="outlined" color={statusColors[campaign.status]} label={CAMPAIGN_STATUS_OPTIONS.find(({ value }) => value === campaign.status)?.label ?? campaign.status} /></UiTd>
                  <UiTd data-label="Recipients">{campaign.recipients?.length ?? 0}</UiTd>
                  <UiTd data-label="Schedule">
                    <Typography variant="body2">{campaign.start_date ? format(new Date(campaign.start_date), "MMM d, yyyy HH:mm") : "Not scheduled"}</Typography>
                    {campaign.end_date && <Typography variant="caption" color="text.secondary">Ends {format(new Date(campaign.end_date), "MMM d, yyyy HH:mm")}</Typography>}
                  </UiTd>
                  <UiTd><Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
                    <Button size="small" aria-label={`Analytics for ${campaign.name}`} onClick={() => handleViewCampaign(campaign)}>Analytics</Button>
                    {writable && <>
                      <Button size="small" aria-label={`Edit ${campaign.name}`} onClick={() => openEditor(campaign)}>Edit</Button>
                      <IconButton size="small" aria-label={`More actions for ${campaign.name}`} aria-haspopup="menu"
                        aria-expanded={menu?.campaign.id === campaign.id ? true : undefined}
                        onClick={(event) => setMenu({ anchor: event.currentTarget, campaign })}><MoreHorizontal size={18} aria-hidden="true" /></IconButton>
                    </>}
                  </Stack></UiTd>
                </UiTableRow>
              )) : <UiTableRow><UiTd colSpan={5} sx={{ py: 3, textAlign: "center" }}>
                <Typography variant="body2" color="text.secondary">{loading ? "Loading campaigns…" : error ? "Campaigns unavailable." : filters.status ? "No campaigns match this status." : "No campaigns yet."}</Typography>
              </UiTd></UiTableRow>}
            </UiTableBody>
          </UiTable>
        </Box>
        {pageCount > 1 && <Box sx={{ display: "flex", justifyContent: "flex-end", p: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
          <Pagination count={pageCount} page={filters.page} size="small" onChange={(_, page) => handlePageChange(page)} />
        </Box>}
      </CrmPanel>

      <Menu anchorEl={menu?.anchor ?? null} open={Boolean(menu)} onClose={() => setMenu(undefined)}>
        {menu?.campaign.status === "DRAFT" && <MenuItem onClick={() => { void handleLaunch(menu.campaign); setMenu(undefined); }}>Launch</MenuItem>}
        {menu?.campaign.status === "RUNNING" && <MenuItem onClick={() => { void handlePause(menu.campaign); setMenu(undefined); }}>Pause</MenuItem>}
        <MenuItem sx={{ color: "error.main" }} onClick={() => { if (menu) void handleDelete(menu.campaign); setMenu(undefined); }}>Delete</MenuItem>
      </Menu>

      {editor && <CrmEditor title={editingCampaign ? "Edit campaign" : "Create campaign"} description={editingCampaign?.name} icon={Megaphone}
        onClose={() => setEditor(false)} onSubmit={saveCampaign} busy={saving} submitLabel={editingCampaign ? "Save changes" : "Create campaign"}>
        {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
        <CrmFieldset title="Campaign details"><Box sx={editorGrid}>
          <Box sx={{ gridColumn: "1 / -1" }}><TextField fullWidth label="Campaign name" name="name" required autoFocus defaultValue={editingCampaign?.name ?? ""} slotProps={{ htmlInput: { maxLength: 200 } }} /></Box>
          <TextField label="Channel" name="channel" select defaultValue={editingCampaign?.channel ?? "EMAIL"}>
            {Object.entries(channels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField label="Email template" name="email_template" select defaultValue={editingCampaign?.email_template ?? ""} slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
            <MenuItem value="">No template</MenuItem>{templateOptions.map(({ id, name }) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
          <Box sx={{ gridColumn: "1 / -1" }}><TextField fullWidth label="Description" name="description" multiline minRows={2} defaultValue={editingCampaign?.description ?? ""} /></Box>
        </Box></CrmFieldset>
        <CrmFieldset title="Audience"><Box sx={editorGrid}>
          <Box sx={{ gridColumn: "1 / -1" }}><TextField fullWidth label="Target audience" name="target_audience" defaultValue={editingCampaign?.target_audience ?? ""} /></Box>
          <TextField label="Industry" name="industry" defaultValue={editingCampaign?.industry ?? ""} />
          <TextField label="Location" name="location" defaultValue={editingCampaign?.location ?? ""} />
        </Box></CrmFieldset>
        <CrmFieldset title="Schedule and delivery"><Box sx={editorGrid}>
          <TextField label="Start date" name="start_date" type="datetime-local" defaultValue={localDate(editingCampaign?.start_date)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField label="End date" name="end_date" type="datetime-local" defaultValue={localDate(editingCampaign?.end_date)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField label="Daily send limit" name="max_per_day" type="number" required defaultValue={editingCampaign?.max_per_day ?? 50} slotProps={{ htmlInput: { min: 1, max: 500, step: 1 } }} />
          <TextField label="Delay between sends (seconds)" name="delay_between_sends" type="number" required defaultValue={editingCampaign?.delay_between_sends ?? 300} slotProps={{ htmlInput: { min: 60, max: 3600, step: 1 } }} />
        </Box></CrmFieldset>
      </CrmEditor>}

      <Dialog open={Boolean(viewingCampaign)} onClose={() => setViewingCampaign(null)} fullWidth maxWidth="md" aria-labelledby="campaign-details-title"
        slotProps={{ paper: { sx: { m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" }, maxHeight: "calc(100dvh - 32px)" } } }}>
        <DialogTitle id="campaign-details-title">{viewingCampaign?.name}</DialogTitle>
        {viewingCampaign && <DialogContent dividers sx={{ p: { xs: 1.5, sm: 2.5 } }}>
          <Tabs value={detailTab} onChange={(_, value: "recipients" | "analytics") => setDetailTab(value)} aria-label="Campaign details" sx={{ mb: 2 }}>
            <Tab value="recipients" label={`Recipients (${recipientTotal})`} id="campaign-recipients-tab" aria-controls="campaign-recipients-panel" />
            <Tab value="analytics" label="Analytics" id="campaign-analytics-tab" aria-controls="campaign-analytics-panel" />
          </Tabs>
          {detailTab === "recipients" ? <Box role="tabpanel" id="campaign-recipients-panel" aria-labelledby="campaign-recipients-tab">
            {recipientError && <Alert severity="error" sx={{ mb: 1.5 }}>{recipientError}</Alert>}
            <Box sx={{ ...editorGrid, mb: 2 }}>
              <TextField label="Search recipients" size="small" value={recipientFilters.search} onChange={(event) => handleRecipientFilterChange("search", event.target.value)} />
              <TextField label="Recipient status" size="small" select value={recipientFilters.status || ""} onChange={(event) => handleRecipientFilterChange("status", event.target.value)}>
                <MenuItem value="">All statuses</MenuItem>
                {Object.entries(recipientLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
            </Box>
            {writable && pending.length > 0 && !recipientLoading && <Button size="small" variant="outlined" sx={{ mb: 1 }}
              onClick={() => void handleBulkApprove(viewingCampaign.id, pending.map(({ id }) => id))}>Approve pending on this page</Button>}
            <UiTable sx={crmTable}>
              <UiTableHead><UiTableRow><UiTh>Contact</UiTh><UiTh>Status</UiTh><UiTh>Delivery activity</UiTh>{writable && <UiTh>Action</UiTh>}</UiTableRow></UiTableHead>
              <UiTableBody>
                {!recipientLoading && recipients.length ? recipients.map((recipient) => {
                  const contact = recipient.lead_detail ?? recipient.contact_detail;
                  return <UiTableRow key={recipient.id}>
                    <UiTd sx={{ overflowWrap: "anywhere" }}><Typography variant="subtitle2">{contact ? `${contact.first_name} ${contact.last_name}`.trim() : "Unknown contact"}</Typography>
                      <Typography variant="body2" color="text.secondary">{[contact?.company_name, contact?.email].filter(Boolean).join(" · ")}</Typography></UiTd>
                    <UiTd data-label="Status"><Chip size="small" variant="outlined" label={recipientLabels[recipient.status] ?? recipient.status} /></UiTd>
                    <UiTd data-label="Delivery activity">
                      {recipient.sent_at && <Typography variant="body2">Sent {format(new Date(recipient.sent_at), "MMM d, HH:mm")}</Typography>}
                      {recipient.opened_at && <Typography variant="body2">Opened {format(new Date(recipient.opened_at), "MMM d, HH:mm")}</Typography>}
                      {!recipient.sent_at && !recipient.opened_at && "—"}
                    </UiTd>
                    {writable && <UiTd>{recipient.status === "PENDING" && <Button size="small" onClick={() => void handleBulkApprove(viewingCampaign.id, [recipient.id])}>Approve</Button>}</UiTd>}
                  </UiTableRow>;
                }) : <UiTableRow><UiTd colSpan={writable ? 4 : 3}>
                  <Typography variant="body2" color="text.secondary">{recipientLoading ? "Loading recipients…" : "No matching recipients."}</Typography>
                </UiTd></UiTableRow>}
              </UiTableBody>
            </UiTable>
            <TablePagination component="div" count={recipientTotal} rowsPerPage={recipientFilters.page_size} page={recipientFilters.page - 1}
              onPageChange={(_, page) => setRecipientFilters((filters) => ({ ...filters, page: page + 1 }))}
              onRowsPerPageChange={(event) => setRecipientFilters((filters) => ({ ...filters, page: 1, page_size: Number(event.target.value) }))}
              rowsPerPageOptions={[25, 50, 100]} sx={{ "& .MuiTablePagination-toolbar": { flexWrap: "wrap" } }} />
          </Box> : <Box role="tabpanel" id="campaign-analytics-panel" aria-labelledby="campaign-analytics-tab">
            {analyticsError ? <Alert severity="error">Could not load campaign analytics.</Alert> : !analytics ? <Typography role="status">Loading campaign analytics…</Typography> : (
              <>
                <Box component="dl" sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))" }, m: 0,
                  "& > div": { p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 },
                  "& dt": { fontSize: 12, color: "text.secondary" }, "& dd": { m: 0, fontSize: 18, fontWeight: 700 },
                }}>
                  {[["Recipients", analytics.total_recipients], ["Approved", analytics.status_breakdown.APPROVED ?? 0], ["Sent", analytics.sent], ["Opened", analytics.opened],
                    ["Replied", analytics.replied], ["Bounced", analytics.bounced], ["Failed", analytics.failed], ["Unsubscribed", analytics.unsubscribed],
                    ["Delivery rate", `${analytics.delivery_rate}%`], ["Open rate", `${analytics.open_rate}%`], ["Click rate", `${analytics.click_rate}%`], ["Reply rate", `${analytics.reply_rate}%`],
                    ["Bounce rate", `${analytics.bounce_rate}%`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </Box>
                <Typography component="h3" variant="subtitle2" sx={{ mt: 2, mb: 0.75 }}>Recipient status</Typography>
                <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                  {Object.entries(analytics.status_breakdown).filter(([, count]) => count > 0).map(([status, count]) => <Chip key={status} size="small" variant="outlined" label={`${recipientLabels[status] ?? status}: ${count}`} />)}
                </Stack>
              </>
            )}
          </Box>}
        </DialogContent>}
        <DialogActions><Button onClick={() => setViewingCampaign(null)}>Close</Button></DialogActions>
      </Dialog>
    </CrmPage>
  );
}
