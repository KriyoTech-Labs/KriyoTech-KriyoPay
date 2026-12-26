"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Plus, UsersRound } from "lucide-react";
import { Alert, Avatar, Box, Button, Checkbox, Dialog, DialogContent, DialogTitle, FormControlLabel, Stack, TablePagination, TextField, Typography } from "@mui/material";
import { UiH1, UiInput, UiSelect, UiText } from "@/components/product-ui";
import { LeadTable } from "../components/LeadTable";
import { LeadForm } from "../components/LeadForm";
import { LeadImportExport } from "../components/LeadImportExport";
import { leadsApi, type Lead, type LeadCreate, type LeadStatus, type LeadFilters, type LeadUpdate } from "@/lib/crm-api";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import styles from "../dashboard.module.css";

const STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: "NEW", label: "New" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "RESPONDED", label: "Responded" },
  { value: "QUALIFIED", label: "Qualified" },
  { value: "UNQUALIFIED", label: "Unqualified" },
  { value: "CONVERTED", label: "Converted" },
  { value: "LOST", label: "Lost" },
];

const SOURCE_OPTIONS = [
  "WEBSITE", "REFERRAL", "COLD_CALL", "EMAIL", "LINKEDIN", "EVENT",
  "TRADE_SHOW", "PARTNER", "INBOUND", "ADVERTISING", "SOCIAL_MEDIA",
  "AI_DISCOVERY", "IMPORT", "OTHER",
];
const defaultFilters: LeadFilters = { page: 1, page_size: 25, ordering: "-created_at" };
const optionalColumns = [
  { id: "company_name", label: "Company" }, { id: "email", label: "Contact" },
  { id: "ai_score", label: "Qualification" }, { id: "next_follow_up", label: "Next follow-up" },
];
type SavedView = { name: string; filters: LeadFilters; board: boolean; hidden: string[] };

export default function LeadsPage() {
  const router = useRouter();
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== "AUDITOR");
  const preferencesKey = access?.id && access.workspace_key ? `crm-lead-views:${access.workspace_key}:${access.id}` : "";
  const [leads, setLeads] = useState<Lead[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<LeadFilters>(defaultFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [board, setBoard] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [viewName, setViewName] = useState("");
  const [showViews, setShowViews] = useState(false);
  const [duplicateReview, setDuplicateReview] = useState<"loading" | "error" | Awaited<ReturnType<typeof leadsApi.duplicates>>>();

  const fetchLeads = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await leadsApi.list(filters);
      if (signal?.aborted) return;
      setLeads(response.results);
      setTotalCount(response.count);
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Failed to load leads");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void fetchLeads(controller.signal), filters.search ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [fetchLeads, filters.search]);

  useEffect(() => {
    if (!preferencesKey) return;
    try {
      const views: unknown = JSON.parse(localStorage.getItem(preferencesKey) || "[]");
      setSavedViews(Array.isArray(views) ? views : []);
    } catch {
      setSavedViews([]);
    }
  }, [preferencesKey]);

  function updateSavedViews(views: SavedView[]) {
    setSavedViews(views);
    if (!preferencesKey) return;
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(views));
    } catch {
      setError("Could not save preferences on this device.");
    }
  }

  useEffect(() => {
    if (!writable) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    setShowCreateForm(true);
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, [writable]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value || undefined, page: 1 }));
    setSelectedIds([]);
  };
  const handlePageChange = (page: number) => {
    setSelectedIds([]);
    setFilters((previous) => ({ ...previous, page }));
  };
  const handlePageSizeChange = (pageSize: number) => {
    setSelectedIds([]);
    setFilters((previous) => ({ ...previous, page_size: pageSize, page: 1 }));
  };
  const handleCreate = async (data: LeadCreate | LeadUpdate) => {
    await leadsApi.create({ ...data, first_name: data.first_name?.trim() || "" });
    setShowCreateForm(false);
    await fetchLeads();
  };
  const handleUpdate = async (data: LeadUpdate) => {
    if (!editingLead) return;
    await leadsApi.update(editingLead.id, data);
    setEditingLead(null);
    setShowCreateForm(false);
    await fetchLeads();
  };
  const handleDelete = async (lead: Lead) => {
    if (!window.confirm(`Archive ${lead.first_name} ${lead.last_name}?`)) return;
    try {
      await leadsApi.delete(lead.id);
      setSelectedIds((ids) => ids.filter((id) => id !== lead.id));
      if (leads.length === 1 && (filters.page || 1) > 1) handlePageChange((filters.page || 1) - 1);
      else await fetchLeads();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not archive this lead.");
    }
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
        await leadsApi.bulkArchive(ids);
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
  async function reviewDuplicates() {
    setDuplicateReview("loading");
    try {
      setDuplicateReview(await leadsApi.duplicates());
    } catch {
      setDuplicateReview("error");
    }
  }

  const hasFilters = Boolean(filters.search || filters.status || filters.source || filters.ai_qualification_category || filters.industry || filters.city || filters.state);
  const qualified = leads.filter((lead) => lead.status === "QUALIFIED").length;
  const unscored = leads.filter((lead) => lead.ai_score == null && !["CONVERTED", "LOST"].includes(lead.status)).length;
  function clearFilters() {
    setFilters(defaultFilters);
    setSelectedIds([]);
  }

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
            <UsersRound size={21} aria-hidden="true" />
          </Avatar>
          <Box>
            <UiH1>Leads</UiH1>
            <UiText color="text.secondary">Find prospects, track qualification, and plan follow-ups.</UiText>
          </Box>
        </Stack>
        {writable && (
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button variant="outlined" startIcon={<Download size={16} />} onClick={() => setShowImportExport(true)}>Import / export</Button>
            <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => { setEditingLead(null); setShowCreateForm(true); }}>Add lead</Button>
          </Stack>
        )}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box component="section" aria-labelledby="lead-directory-title"
        sx={{ minWidth: 0, border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider",
          "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
          "& .MuiFormControl-root": { width: "100%" },
        }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
            <Box>
              <Box component="h2" id="lead-directory-title" sx={{ m: 0, fontSize: 16, fontWeight: 700 }}>Lead directory</Box>
              <UiText color="text.secondary" role="status">
                {loading ? "Loading leads…" : `${totalCount.toLocaleString()} ${hasFilters ? "matching " : ""}lead${totalCount === 1 ? "" : "s"}`}
              </UiText>
            </Box>
            <Stack direction="row" spacing={0.5}>
              <Button size="small" aria-expanded={showFilters} aria-controls="lead-advanced-filters" onClick={() => setShowFilters((visible) => !visible)}>
                {showFilters ? "Hide filters" : "More filters"}
              </Button>
              {hasFilters && <Button size="small" onClick={clearFilters}>Clear filters</Button>}
            </Stack>
          </Box>
          <Box sx={{ display: "grid", gap: 1.5, mt: 1.75, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) minmax(0, 230px)" } }}>
            <Box>
              <label htmlFor="lead-search">Search leads</label>
              <UiInput id="lead-search" type="search" placeholder="Name, company or email"
                value={filters.search || ""} onChange={(event) => handleFilterChange("search", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="lead-status">Status</label>
              <UiSelect id="lead-status" value={filters.status || ""}
                options={[{ value: "", label: "All statuses" }, ...STATUS_OPTIONS]}
                onChange={(event) => handleFilterChange("status", event.target.value)} />
            </Box>
          </Box>
          <Box id="lead-advanced-filters" hidden={!showFilters} sx={{
            display: showFilters ? "grid" : "none", mt: 1.5, gap: 1.5,
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 230px))" },
          }}>
            <Box>
              <label htmlFor="lead-source">Source</label>
              <UiSelect id="lead-source" value={filters.source || ""}
                options={[{ value: "", label: "All sources" }, ...SOURCE_OPTIONS.map((value) => ({ value, label: value.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase()) }))]}
                onChange={(event) => handleFilterChange("source", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="lead-qualification">Qualification</label>
              <UiSelect id="lead-qualification" value={filters.ai_qualification_category || ""}
                options={[{ value: "", label: "All categories" }, { value: "HOT", label: "Hot" }, { value: "WARM", label: "Warm" }, { value: "COLD", label: "Cold" }, { value: "UNQUALIFIED", label: "Unqualified" }]}
                onChange={(event) => handleFilterChange("ai_qualification_category", event.target.value)} />
            </Box>
            {(["industry", "city", "state"] as const).map((key) => (
              <Box key={key}>
                <label htmlFor={`lead-filter-${key}`}>{key[0].toUpperCase() + key.slice(1)}</label>
                <UiInput id={`lead-filter-${key}`} value={filters[key] || ""} onChange={(event) => handleFilterChange(key, event.target.value)} />
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ px: 2, py: 1.25, borderBottom: "1px solid", borderColor: "divider" }}>
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
            <Button size="small" variant={board ? "text" : "outlined"} aria-pressed={!board} onClick={() => setBoard(false)}>Table</Button>
            <Button size="small" variant={board ? "outlined" : "text"} aria-pressed={board} onClick={() => { setBoard(true); setSelectedIds([]); }}>Kanban</Button>
            <Button size="small" onClick={() => setShowViews(true)}>Views &amp; columns</Button>
            <Button size="small" onClick={() => void reviewDuplicates()}>Review duplicates</Button>
          </Stack>
          {leads.length > 0 && <UiText color="text.secondary" sx={{ mt: 0.75 }}>{qualified} qualified · {unscored} awaiting qualification on this page</UiText>}
        </Box>
        {selectedIds.length > 0 && (
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, px: 2, py: 1,
            bgcolor: "var(--brand-selected, #f1f8f4)", borderBottom: "1px solid", borderColor: "divider" }}>
            <UiText role="status" weight={600}>{selectedIds.length} selected</UiText>
            <Button size="small" onClick={() => void handleBulkAction("assign", selectedIds)} disabled={bulkActionLoading}>Assign</Button>
            <Button size="small" onClick={() => void handleBulkAction("status", selectedIds)} disabled={bulkActionLoading}>Change status</Button>
            <Button size="small" color="error" onClick={() => void handleBulkAction("delete", selectedIds)} disabled={bulkActionLoading}>Archive</Button>
            <Button size="small" onClick={() => setSelectedIds([])}>Clear selection</Button>
          </Box>
        )}
        {!loading && leads.length === 0 ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <UiText color="text.secondary">{error ? "Leads could not be loaded." : hasFilters ? "No leads match these filters." : "No leads yet."}</UiText>
          </Box>
        ) : board ? (
          <>
            <Box aria-busy={loading} sx={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(180px, 1fr)", overflowX: "auto", gap: 1, p: 2 }}>
              {STATUS_OPTIONS.map(({ value, label }) => (
                <section key={value} className={styles.panel}>
                  <Typography component="h2" variant="subtitle2">{label} · {leads.filter((lead) => lead.status === value).length}</Typography>
                  <div className={styles.shortcutList}>
                    {leads.filter((lead) => lead.status === value).map((lead) => <Link key={lead.id} href={`/crm/leads/${lead.id}`} style={{ display: "block" }}>{lead.first_name} {lead.last_name}</Link>)}
                  </div>
                </section>
              ))}
            </Box>
            <TablePagination component="div" count={totalCount} page={(filters.page || 1) - 1} rowsPerPage={filters.page_size || 25} onPageChange={(_, page) => handlePageChange(page + 1)} onRowsPerPageChange={(event) => handlePageSizeChange(Number(event.target.value))} rowsPerPageOptions={[10, 25, 50]} />
          </>
        ) : <LeadTable
          leads={leads}
          loading={loading}
          writable={writable}
          ordering={filters.ordering || "-created_at"}
          onSort={(ordering) => handleFilterChange("ordering", ordering)}
          hiddenColumns={hiddenColumns}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          onEdit={(lead) => { setEditingLead(lead); setShowCreateForm(true); }}
          onDelete={(lead) => void handleDelete(lead)}
          onConvert={handleConvert}
          onViewActivities={(lead) => router.push(`/crm/leads/${lead.id}`)}
          pagination={{ page: filters.page || 1, pageSize: filters.page_size || 25, total: totalCount, onPageChange: handlePageChange, onPageSizeChange: handlePageSizeChange }}
        />
        }
      </Box>

      <Dialog open={duplicateReview !== undefined} onClose={() => { if (duplicateReview !== "loading") setDuplicateReview(undefined); }} fullWidth maxWidth="sm">
        <DialogTitle>Review duplicate leads</DialogTitle>
        <DialogContent>
          {duplicateReview === "loading" && <Typography>Checking for matching contact details…</Typography>}
          {duplicateReview === "error" && <Alert severity="error">Could not check for duplicates.</Alert>}
          {typeof duplicateReview === "object" && (duplicateReview.duplicates.length ? (
            <ul className={styles.activityList}>
              {duplicateReview.duplicates.map(({ email, phone, count, leads }) => <li key={email || phone}><div>
                <strong>{email || phone} · {count} matches</strong>
                {leads.map((lead) => <Link key={lead.id} className={styles.textLink} href={`/crm/leads/${lead.id}`}>{lead.first_name} {lead.last_name}</Link>)}
              </div></li>)}
            </ul>
          ) : <p className={styles.message}>No matching emails or phone numbers.</p>)}
        </DialogContent>
      </Dialog>

      <Dialog open={showViews} onClose={() => setShowViews(false)} fullWidth maxWidth="xs">
        <DialogTitle>Views &amp; columns</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            {optionalColumns.map(({ id, label }) => <FormControlLabel key={id} label={label} control={<Checkbox checked={!hiddenColumns.includes(id)} onChange={(_, checked) => setHiddenColumns((columns) => checked ? columns.filter((column) => column !== id) : [...columns, id])} />} />)}
            {savedViews.map((view) => <Stack key={view.name} direction="row" spacing={1}>
              <Button onClick={() => { setFilters({ ...view.filters, page: 1 }); setBoard(view.board); setHiddenColumns(view.hidden); setSelectedIds([]); setShowViews(false); }}>{view.name}</Button>
              <Button size="small" onClick={() => updateSavedViews(savedViews.filter(({ name }) => name !== view.name))}>Remove</Button>
            </Stack>)}
            <TextField label="View name" size="small" value={viewName} onChange={(event) => setViewName(event.target.value)} />
            <Button variant="contained" disabled={!viewName.trim()} onClick={() => {
              const name = viewName.trim();
              updateSavedViews([...savedViews.filter((view) => view.name !== name), { name, filters, board, hidden: hiddenColumns }]);
              setViewName("");
            }}>Save current view</Button>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={showImportExport} onClose={() => setShowImportExport(false)} maxWidth="md" fullWidth>
        <DialogTitle>Import or export leads</DialogTitle>
        <DialogContent dividers><LeadImportExport onImport={handleImport} onExport={handleExport} loading={loading} /></DialogContent>
      </Dialog>

      <Dialog
        open={showCreateForm || Boolean(editingLead)}
        onClose={() => { if (!bulkActionLoading) { setShowCreateForm(false); setEditingLead(null); } }}
        aria-labelledby="lead-form-title"
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { maxWidth: 760, m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" }, maxHeight: "calc(100dvh - 32px)" } } }}
      >
          <LeadForm key={editingLead?.id ?? "new"} initialData={editingLead ? {
            first_name: editingLead.first_name, last_name: editingLead.last_name, company_name: editingLead.company_name,
            email: editingLead.email, phone: editingLead.phone, website: editingLead.website,
            industry: editingLead.industry, business_type: editingLead.business_type, city: editingLead.city,
            state: editingLead.state, country: editingLead.country, source: editingLead.source, status: editingLead.status,
            estimated_value: editingLead.estimated_value, notes: editingLead.notes,
          } : undefined} onSubmit={editingLead ? handleUpdate : handleCreate} onCancel={() => { setShowCreateForm(false); setEditingLead(null); }} loading={bulkActionLoading} mode={editingLead ? "edit" : "create"} />
      </Dialog>
    </Box>
  );
}
