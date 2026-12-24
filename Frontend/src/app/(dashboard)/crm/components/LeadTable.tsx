"use client";

import { useState } from "react";
import { Alert, Avatar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import DeleteOutlineOutlined from "@mui/icons-material/DeleteOutlineOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import EventNote from "@mui/icons-material/EventNote";
import { format } from "date-fns";
import { DataTable, StatusBadge } from "@/mantis";
import { Lead } from "@/lib/crm-api";

interface LeadTableProps {
  leads: Lead[];
  loading?: boolean;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
  onConvert: (lead: Lead) => Promise<void>;
  onViewActivities: (lead: Lead) => void;
  pagination: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void };
}

const statusVariant: Record<string, "default" | "success" | "warning" | "error" | "info"> = {
  NEW: "info", CONTACTED: "warning", RESPONDED: "info", QUALIFIED: "success",
  UNQUALIFIED: "warning", CONVERTED: "success", LOST: "error",
};

export function LeadTable({ leads, loading = false, selectedIds, onSelectionChange, onEdit, onDelete, onConvert, onViewActivities, pagination }: LeadTableProps) {
  const [converting, setConverting] = useState<Lead | null>(null);
  const columns = [
    {
      id: "first_name", label: "Lead", sortable: true, minWidth: 190,
      render: (lead: Lead) => <Stack direction="row" spacing={1.25} alignItems="center">
        <Avatar sx={{ width: 34, height: 34, bgcolor: "primary.light", color: "primary.dark", fontSize: 13, fontWeight: 700 }}>{`${lead.first_name?.[0] || "?"}${lead.last_name?.[0] || ""}`}</Avatar>
        <Box sx={{ minWidth: 0 }}><Typography variant="subtitle2" noWrap>{lead.first_name} {lead.last_name}</Typography><Typography variant="caption" color="text.secondary" noWrap>{lead.email || "No contact details"}</Typography></Box>
      </Stack>,
    },
    {
      id: "company_name", label: "Company", sortable: true, minWidth: 150,
      render: (lead: Lead) => <Box><Typography variant="body2">{lead.company_name || "—"}</Typography><Typography variant="caption" color="text.secondary">{lead.industry || lead.source?.replaceAll("_", " ") || ""}</Typography></Box>,
    },
    { id: "email", label: "Contact", minWidth: 190, render: (lead: Lead) => <Box><Typography variant="body2" noWrap>{lead.email || "—"}</Typography><Typography variant="caption" color="text.secondary">{lead.phone || ""}</Typography></Box> },
    { id: "status", label: "Status", sortable: true, render: (lead: Lead) => <StatusBadge label={lead.status.replaceAll("_", " ")} variant={statusVariant[lead.status] || "default"} /> },
    { id: "ai_score", label: "Qualification", sortable: true, render: (lead: Lead) => lead.ai_qualification_category ? <StatusBadge label={`${lead.ai_qualification_category}${lead.ai_score != null ? ` · ${lead.ai_score}` : ""}`} variant={lead.ai_qualification_category === "HOT" ? "success" : lead.ai_qualification_category === "WARM" ? "warning" : "default"} /> : <Typography variant="body2" color="text.secondary">{lead.ai_score == null ? "Not scored" : `${lead.ai_score} / 100`}</Typography> },
    { id: "next_follow_up", label: "Next follow-up", sortable: true, render: (lead: Lead) => <Typography variant="body2" color={lead.next_follow_up ? "text.primary" : "text.secondary"}>{lead.next_follow_up ? format(new Date(lead.next_follow_up), "MMM d, yyyy") : "—"}</Typography> },
    {
      id: "actions", label: "Actions", align: "right" as const,
      render: (lead: Lead) => <Stack direction="row" justifyContent="flex-end" spacing={0.25}>
        <Tooltip title="Edit lead"><IconButton size="small" aria-label={`Edit ${lead.first_name} ${lead.last_name}`} onClick={() => onEdit(lead)}><EditOutlined fontSize="small" /></IconButton></Tooltip>
        <Tooltip title="Activities"><IconButton size="small" aria-label={`View activities for ${lead.first_name} ${lead.last_name}`} onClick={() => onViewActivities(lead)}><EventNote fontSize="small" /></IconButton></Tooltip>
        {lead.status === "QUALIFIED" && <Tooltip title="Convert to opportunity"><IconButton size="small" color="success" aria-label={`Convert ${lead.first_name} ${lead.last_name}`} onClick={() => setConverting(lead)}><CheckCircleOutlined fontSize="small" /></IconButton></Tooltip>}
        <Tooltip title="Archive lead"><IconButton size="small" color="error" aria-label={`Archive ${lead.first_name} ${lead.last_name}`} onClick={() => onDelete(lead)}><DeleteOutlineOutlined fontSize="small" /></IconButton></Tooltip>
      </Stack>,
    },
  ];

  return <>
    <DataTable
      columns={columns}
      rows={leads}
      loading={loading}
      loadingRows={6}
      selectable
      selected={new Set(selectedIds)}
      onSelectionChange={(selected) => onSelectionChange([...selected])}
      getRowId={(lead: Lead) => lead.id}
      stickyHeader
      pagination={{ ...pagination, page: pagination.page - 1, onPageChange: (page) => pagination.onPageChange(page + 1) }}
      emptyMessage="No leads match these filters."
      sx={{ border: 0, boxShadow: "none" }}
    />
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
