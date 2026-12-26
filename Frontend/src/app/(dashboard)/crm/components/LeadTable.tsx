"use client";

import { useState } from "react";
import Link from "next/link";
import { Alert, Avatar, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Menu, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { Edit, MoreHorizontal } from "lucide-react";
import { format } from "date-fns";
import { DataTable, StatusBadge } from "@/mantis";
import { Lead } from "@/lib/crm-api";

interface LeadTableProps {
  leads: Lead[];
  loading?: boolean;
  writable: boolean;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
  onConvert: (lead: Lead) => Promise<void>;
  onViewActivities: (lead: Lead) => void;
  ordering: string;
  onSort: (ordering: string) => void;
  hiddenColumns: string[];
  pagination: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void };
}

const statusVariant: Record<string, "default" | "success" | "warning" | "error" | "info"> = {
  NEW: "info", CONTACTED: "warning", RESPONDED: "info", QUALIFIED: "success",
  UNQUALIFIED: "warning", CONVERTED: "success", LOST: "error",
};

export function LeadTable({ leads, loading = false, writable, selectedIds, onSelectionChange, onEdit, onDelete, onConvert, onViewActivities, ordering, onSort, hiddenColumns, pagination }: LeadTableProps) {
  const [converting, setConverting] = useState<Lead | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; lead: Lead } | null>(null);
  const columns = [
    {
      id: "first_name", label: "Lead", sortable: true, minWidth: 190,
      render: (lead: Lead) => <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
        <Avatar sx={{ width: 36, height: 36, bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main", fontSize: 13, fontWeight: 700 }}>{`${lead.first_name?.[0] || "?"}${lead.last_name?.[0] || ""}`.toUpperCase()}</Avatar>
        <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography component={Link} href={`/crm/leads/${lead.id}`} variant="subtitle2" sx={{ fontWeight: 700, "&:hover": { textDecoration: "underline" } }}>{lead.first_name} {lead.last_name}</Typography>
          {hiddenColumns.includes("email") && lead.email && <Typography component="div" variant="caption" color="text.secondary">{lead.email}</Typography>}
        </Box>
      </Stack>,
    },
    {
      id: "company_name", label: "Company", sortable: true, minWidth: 150,
      render: (lead: Lead) => <Box><Typography variant="body2">{lead.company_name || "—"}</Typography><Typography variant="caption" color="text.secondary">{lead.industry || lead.source?.replaceAll("_", " ") || ""}</Typography></Box>,
    },
    { id: "email", label: "Contact", minWidth: 170, render: (lead: Lead) => <Box sx={{ display: "grid", gap: 0.25, overflowWrap: "anywhere", "& a:hover": { textDecoration: "underline" } }}>
      {lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>}
      {lead.phone && <a href={`tel:${lead.phone}`}>{lead.phone}</a>}
      {!lead.email && !lead.phone && "—"}
    </Box> },
    { id: "status", label: "Status", sortable: true, render: (lead: Lead) => <StatusBadge label={lead.status[0] + lead.status.slice(1).toLowerCase()} variant={statusVariant[lead.status] || "default"} /> },
    { id: "ai_score", label: "Qualification", sortable: true, render: (lead: Lead) => lead.ai_qualification_category ? <StatusBadge label={`${lead.ai_qualification_category}${lead.ai_score != null ? ` · ${lead.ai_score}` : ""}`} variant={lead.ai_qualification_category === "HOT" ? "success" : lead.ai_qualification_category === "WARM" ? "warning" : "default"} /> : <Typography variant="body2" color="text.secondary">{lead.ai_score == null ? "Not scored" : `${lead.ai_score} / 100`}</Typography> },
    { id: "next_follow_up", label: "Next follow-up", sortable: true, render: (lead: Lead) => <Typography variant="body2" color={lead.next_follow_up ? "text.primary" : "text.secondary"}>{lead.next_follow_up ? format(new Date(lead.next_follow_up), "MMM d, yyyy") : "—"}</Typography> },
    {
      id: "actions", label: "Actions", align: "right" as const,
      render: (lead: Lead) => <Stack direction="row" spacing={0.5} sx={{ justifyContent: { xs: "flex-start", md: "flex-end" } }}>
        {writable && <Button size="small" startIcon={<Edit size={14} />} aria-label={`Edit ${[lead.first_name, lead.last_name].filter(Boolean).join(" ")}`} onClick={() => onEdit(lead)}>Edit</Button>}
        <IconButton size="small" aria-label={`More actions for ${[lead.first_name, lead.last_name].filter(Boolean).join(" ")}`}
          aria-haspopup="menu" aria-expanded={menu?.lead.id === lead.id ? true : undefined}
          onClick={(event) => setMenu({ anchor: event.currentTarget, lead })}>
          <MoreHorizontal size={18} aria-hidden="true" />
        </IconButton>
      </Stack>,
    },
  ];

  const visibleColumns = columns.filter(({ id }) => !hiddenColumns.includes(id));
  const selectedCount = leads.filter(({ id }) => selectedIds.includes(id)).length;
  return <>
    <Box sx={{ display: { xs: "flex", md: "none" }, px: 2, py: 1, gap: 1, flexWrap: "wrap", alignItems: "center" }}>
      <TextField select label="Sort leads" size="small" value={ordering} onChange={(event) => onSort(event.target.value)} sx={{ minWidth: 155 }}>
        <MenuItem value="-created_at">Newest first</MenuItem>
        <MenuItem value="created_at">Oldest first</MenuItem>
        {visibleColumns.filter(({ sortable }) => sortable).flatMap(({ id, label }) => [
          <MenuItem key={id} value={id}>{label} (ascending)</MenuItem>,
          <MenuItem key={`-${id}`} value={`-${id}`}>{label} (descending)</MenuItem>,
        ])}
        {!["-created_at", "created_at", ...visibleColumns.filter(({ sortable }) => sortable).flatMap(({ id }) => [id, `-${id}`])].includes(ordering) && (
          <MenuItem value={ordering}>Saved sort order</MenuItem>
        )}
      </TextField>
      {writable && leads.length > 0 && <FormControlLabel label="Select page" control={<Checkbox size="small"
        checked={selectedCount === leads.length} indeterminate={selectedCount > 0 && selectedCount < leads.length}
        onChange={(_, checked) => onSelectionChange(checked ? [...new Set([...selectedIds, ...leads.map(({ id }) => id)])] : selectedIds.filter((id) => !leads.some((lead) => lead.id === id)))} />} />}
    </Box>
    <DataTable
      columns={visibleColumns}
      rows={leads}
      loading={loading}
      loadingRows={6}
      selectable={writable}
      selected={new Set(selectedIds)}
      onSelectionChange={(selected) => onSelectionChange([...selected])}
      getRowId={(lead: Lead) => lead.id}
      stickyHeader
      serverSort={{ column: ordering.replace(/^-/, ""), direction: ordering.startsWith("-") ? "desc" : "asc", onChange: (column, direction) => onSort(direction === "desc" ? "-" + column : column) }}
      pagination={{ ...pagination, page: pagination.page - 1, onPageChange: (page) => pagination.onPageChange(page + 1) }}
      emptyMessage="No leads match these filters."
      sx={(theme) => ({ border: 0, boxShadow: "none", minWidth: 0,
        [theme.breakpoints.down("md")]: {
          "& .MuiTableContainer-root": { maxHeight: "none" },
          "& table, & tbody, & tbody tr, & tbody td": { display: "block", minWidth: 0 },
          "& thead": { display: "none" },
          "& tbody tr": { position: "relative", p: 1.5, borderBottom: "1px solid", borderColor: "divider" },
          "& tbody td": { px: 0, py: 0.75, borderBottom: 0, textAlign: "left" },
          "& tbody td.MuiTableCell-paddingCheckbox": { position: "absolute", top: 10, right: 10, width: "auto", p: 0 },
          "& tbody td.MuiTableCell-paddingCheckbox + td": { pr: 5 },
          '& td[data-label]:not([data-column="first_name"]):not([data-column="actions"])::before': {
            content: "attr(data-label)", display: "block", mb: 0.25, fontSize: 12, fontWeight: 600, color: "text.secondary",
          },
          "& .MuiTablePagination-toolbar": { flexWrap: "wrap", justifyContent: "flex-end", gap: 0.5, p: 0 },
          "& .MuiTablePagination-spacer": { display: "none" },
        },
      })}
    />
    <Menu anchorEl={menu?.anchor ?? null} open={Boolean(menu)} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => { if (menu) onViewActivities(menu.lead); setMenu(null); }}>View activities</MenuItem>
      {writable && menu?.lead.status === "QUALIFIED" && <MenuItem onClick={() => { setConverting(menu.lead); setMenu(null); }}>Convert to opportunity</MenuItem>}
      {writable && <MenuItem sx={{ color: "error.main" }} onClick={() => { if (menu) onDelete(menu.lead); setMenu(null); }}>Archive</MenuItem>}
    </Menu>
    {converting && <ConvertLeadDialog lead={converting} onClose={() => setConverting(null)} onConvert={async (lead) => { await onConvert(lead); setConverting(null); }} />}
  </>;
}

function ConvertLeadDialog({ lead, onClose, onConvert }: { lead: Lead; onClose: () => void; onConvert: (lead: Lead) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const convert = async () => {
    setBusy(true);
    setError("");
    try { await onConvert(lead); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not convert lead"); }
    finally { setBusy(false); }
  };
  return <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
    <DialogTitle>Convert qualified lead?</DialogTitle>
    <DialogContent dividers>
      <Typography variant="body2" color="text.secondary">Convert {lead.first_name} {lead.last_name} into a company, contact, and opportunity.</Typography>
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </DialogContent>
    <DialogActions sx={{ p: 2 }}>
      <Button onClick={onClose} disabled={busy}>Cancel</Button>
      <Button variant="contained" color="success" onClick={convert} disabled={busy}>{busy ? "Converting…" : "Convert lead"}</Button>
    </DialogActions>
  </Dialog>;
}
