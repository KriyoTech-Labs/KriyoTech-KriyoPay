"use client";

import { useCallback, useEffect, useState } from "react";
import { Add, FilterAltOutlined, GroupOutlined, PersonSearchOutlined, StarOutlined, FileUploadOutlined } from "@mui/icons-material";
import { Alert, Box, Button, Dialog, DialogContent, DialogTitle, Divider, Grid, Stack, Typography } from "@mui/material";
import {
  AnalyticEcommerce,
  EmptyState,
  MainCard,
  SearchInput,
  SelectField,
  TextField as MantisTextField,
} from "@/mantis";
import { LeadTable } from "../components/LeadTable";
import { LeadForm } from "../components/LeadForm";
import { LeadImportExport } from "../components/LeadImportExport";
import { leadsApi, Lead, LeadStatus, LeadFilters } from "@/lib/crm-api";

const STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: "NEW", label: "New" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "RESPONDED", label: "Responded" },
  { value: "QUALIFIED", label: "Qualified" },
  { value: "UNQUALIFIED", label: "Unqualified" },
  { value: "LOST", label: "Lost" },
];

const SOURCE_OPTIONS = [
  "WEBSITE", "REFERRAL", "COLD_CALL", "EMAIL", "LINKEDIN", "EVENT",
  "TRADE_SHOW", "PARTNER", "INBOUND", "ADVERTISING", "SOCIAL_MEDIA",
  "AI_DISCOVERY", "IMPORT", "OTHER",
];

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<LeadFilters>({ page: 1, page_size: 25, ordering: "-created_at" });
  const [showFilters, setShowFilters] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await leadsApi.list(filters);
      setLeads(response.results);
      setTotalCount(response.count);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Failed to load leads");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { void fetchLeads(); }, [fetchLeads]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value || undefined, page: 1 }));
    setSelectedIds([]);
  };
  const handlePageChange = (page: number) => setFilters((previous) => ({ ...previous, page }));
  const handleCreate = async (data: any) => {
    await leadsApi.create(data);
    setShowCreateForm(false);
    await fetchLeads();
  };
  const handleUpdate = async (data: any) => {
    if (!editingLead) return;
    await leadsApi.update(editingLead.id, data);
    setEditingLead(null);
    await fetchLeads();
  };
  const handleDelete = async (lead: Lead) => {
    if (!window.confirm(`Archive ${lead.first_name} ${lead.last_name}?`)) return;
    await leadsApi.delete(lead.id);
    await fetchLeads();
  };
  const handleConvert = async (lead: Lead) => {
    await leadsApi.convert(lead.id);
    await fetchLeads();
  };
  const handleBulkAction = async (action: "assign" | "status" | "delete", ids: string[]) => {
    setBulkActionLoading(true);
    try {
      if (action === "assign") {
        const ownerId = window.prompt("Enter owner user ID:");
        if (ownerId) await leadsApi.bulkAssign(ids, ownerId);
      } else if (action === "status") {
        const status = window.prompt("Enter status (NEW, CONTACTED, RESPONDED, QUALIFIED, UNQUALIFIED, LOST):") as LeadStatus;
        if (status && STATUS_OPTIONS.some((option) => option.value === status)) await leadsApi.bulkUpdate(ids, status);
      } else if (window.confirm(`Archive ${ids.length} leads?`)) {
        await leadsApi.bulkUpdate(ids, "LOST");
      }
      setSelectedIds([]);
      await fetchLeads();
    } catch (reason) {
      window.alert(reason instanceof Error ? reason.message : "Bulk action failed");
    } finally {
      setBulkActionLoading(false);
    }
  };
  const handleImport = (file: File) => leadsApi.import(file);
  const handleExport = () => leadsApi.export(filters);

  return (
    <Box sx={{ width: "100%", minWidth: 0, pb: 3 }}>
      <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", md: "center" }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="overline" color="primary.main" sx={{ fontWeight: 700, letterSpacing: 1.2 }}>CRM / SALES</Typography>
          <Typography variant="h4" sx={{ fontWeight: 700, mt: 0.25 }}>Lead management</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>Track prospects from first touch through qualification and conversion.</Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
          <Button variant={showFilters ? "contained" : "outlined"} color="secondary" startIcon={<FilterAltOutlined />} onClick={() => setShowFilters((visible) => !visible)}>{showFilters ? "Hide filters" : "More filters"}</Button>
          <Button variant="outlined" startIcon={<FileUploadOutlined />} onClick={() => setShowImportExport(true)}>Import / export</Button>
          <Button variant="contained" startIcon={<Add />} onClick={() => { setEditingLead(null); setShowCreateForm(true); }}>Add lead</Button>
        </Stack>
      </Stack>

      <Grid container spacing={1.5} sx={{ mb: 2.5 }}>
        <Grid size={{ xs: 12, sm: 4 }}><AnalyticEcommerce title="Total leads" count={String(totalCount)} icon={<GroupOutlined />} description="Prospects in this workspace" /></Grid>
        <Grid size={{ xs: 12, sm: 4 }}><AnalyticEcommerce title="Qualified on page" count={String(leads.filter((lead) => lead.status === "QUALIFIED").length)} icon={<StarOutlined />} color="success" description="Qualified leads in this view" /></Grid>
        <Grid size={{ xs: 12, sm: 4 }}><AnalyticEcommerce title="Needs qualification" count={String(leads.filter((lead) => lead.ai_score == null && !["CONVERTED", "LOST"].includes(lead.status)).length)} icon={<PersonSearchOutlined />} color="warning" description="Visible leads without an AI score" /></Grid>
      </Grid>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <MainCard title="Lead register" subheader={`${totalCount.toLocaleString()} lead${totalCount === 1 ? "" : "s"}`}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ xs: "stretch", sm: "center" }} sx={{ mb: 2 }}>
          <SearchInput size="small" ariaLabel="Search leads" placeholder="Search name, company, email…" value={filters.search || ""} onChange={(value) => handleFilterChange("search", value)} style={{ width: "100%", maxWidth: 440 }} />
          <SelectField fullWidth={false} label="Status" name="status" size="small" value={filters.status || ""} onChange={(event) => handleFilterChange("status", String(event.target.value))} options={STATUS_OPTIONS} placeholder="All statuses" sx={{ width: { xs: "100%", sm: 205 }, flexShrink: 0 }} />
          <Typography variant="body2" color="text.secondary" sx={{ ml: { sm: "auto !important" }, whiteSpace: "nowrap" }}>Showing {leads.length} of {totalCount}</Typography>
        </Stack>
        {showFilters && <Box sx={{ p: 2, mb: 2, borderRadius: 1, bgcolor: "action.hover", border: "1px solid", borderColor: "divider" }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}><Typography variant="subtitle2">Refine results</Typography><Button size="small" onClick={() => { setFilters({ page: 1, page_size: 25, ordering: "-created_at" }); setSelectedIds([]); }}>Clear all</Button></Stack>
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><SelectField label="Source" name="source" size="small" value={filters.source || ""} onChange={(event) => handleFilterChange("source", String(event.target.value))} options={SOURCE_OPTIONS.map((source) => ({ value: source, label: source.replaceAll("_", " ") }))} placeholder="All sources" /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><SelectField label="AI category" name="ai_qualification_category" size="small" value={filters.ai_qualification_category || ""} onChange={(event) => handleFilterChange("ai_qualification_category", String(event.target.value))} options={[{ value: "HOT", label: "Hot" }, { value: "WARM", label: "Warm" }, { value: "COLD", label: "Cold" }, { value: "UNQUALIFIED", label: "Unqualified" }]} placeholder="All categories" /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><MantisTextField label="Industry" name="industry" size="small" value={filters.industry || ""} onChange={(event) => handleFilterChange("industry", event.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><MantisTextField label="City" name="city" size="small" value={filters.city || ""} onChange={(event) => handleFilterChange("city", event.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><MantisTextField label="State" name="state" size="small" value={filters.state || ""} onChange={(event) => handleFilterChange("state", event.target.value)} /></Grid>
          </Grid>
        </Box>}
        {selectedIds.length > 0 && <Alert severity="info" variant="outlined" icon={<GroupOutlined />} sx={{ mb: 2, alignItems: "center" }} action={<Stack direction="row" spacing={0.5}>
          <Button size="small" onClick={() => void handleBulkAction("assign", selectedIds)} disabled={bulkActionLoading}>Assign</Button>
          <Button size="small" onClick={() => void handleBulkAction("status", selectedIds)} disabled={bulkActionLoading}>Change status</Button>
          <Button size="small" color="error" onClick={() => void handleBulkAction("delete", selectedIds)} disabled={bulkActionLoading}>Archive</Button>
          <Button size="small" onClick={() => setSelectedIds([])}>Clear</Button>
        </Stack>}>{selectedIds.length} leads selected</Alert>}
        <Divider sx={{ mb: 1.5 }} />
        {!loading && leads.length === 0 ? <EmptyState variant={filters.search || filters.status || filters.source ? "search" : "empty"} title={filters.search ? "No leads found" : "No leads yet"} description={filters.search ? "Adjust your search or filters to see more results." : "Add a lead to start building your sales pipeline."} actionLabel={!filters.search ? "Add lead" : undefined} onAction={!filters.search ? () => setShowCreateForm(true) : undefined} /> : <LeadTable
          leads={leads}
          loading={loading}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          onEdit={(lead) => { setEditingLead(lead); setShowCreateForm(true); }}
          onDelete={(lead) => void handleDelete(lead)}
          onConvert={handleConvert}
          onViewActivities={() => undefined}
          pagination={{ page: filters.page || 1, pageSize: filters.page_size || 25, total: totalCount, onPageChange: handlePageChange, onPageSizeChange: (pageSize) => setFilters((previous) => ({ ...previous, page_size: pageSize, page: 1 })) }}
        />
        }
      </MainCard>

      <Dialog open={showImportExport} onClose={() => setShowImportExport(false)} maxWidth="md" fullWidth>
        <DialogTitle>Import or export leads</DialogTitle>
        <DialogContent dividers><LeadImportExport onImport={handleImport} onExport={handleExport} loading={loading} /></DialogContent>
      </Dialog>

      <Dialog open={showCreateForm || Boolean(editingLead)} onClose={() => { setShowCreateForm(false); setEditingLead(null); }} maxWidth="md" fullWidth>
        <DialogContent sx={{ p: { xs: 2, sm: 3 } }}>
          <LeadForm initialData={editingLead || undefined} onSubmit={editingLead ? handleUpdate : handleCreate} onCancel={() => { setShowCreateForm(false); setEditingLead(null); }} loading={bulkActionLoading} mode={editingLead ? "edit" : "create"} />
        </DialogContent>
      </Dialog>
    </Box>
  );
}
