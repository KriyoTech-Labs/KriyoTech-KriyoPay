"use client";

import { useContext, useEffect, useState } from "react";
import { Alert, Avatar, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Pagination, Stack, Typography } from "@mui/material";
import { Edit, MoreHorizontal, Play, Plus, Workflow as WorkflowIcon } from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { UiH1, UiInput, UiSelect, UiTable, UiTableBody, UiTableHead, UiTableRow, UiTd, UiTh } from "@/components/product-ui";
import { automationsApi } from "@/lib/crm-api";
import { WorkflowDialog, workflowLabel, workflowSteps, type Workflow } from "./workflow-dialog";

type Execution = Awaited<ReturnType<typeof automationsApi.executions>>["results"][number];
type WorkflowPage = Awaited<ReturnType<typeof automationsApi.list>>;
const pageSize = 25;

export default function CrmAutomationPage() {
  const access = useContext(WorkspaceAccessContext);
  const canManage = Boolean(access?.workspace_writable && ["OWNER", "FINANCE", "SALES_MANAGER"].includes(access.role));
  const [result, setResult] = useState<WorkflowPage>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ workflow?: Workflow }>();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; workflow: Workflow }>();
  const [updating, setUpdating] = useState<string>();
  const [history, setHistory] = useState<{ workflow: Workflow; runError?: string }>();
  const [historyRows, setHistoryRows] = useState<Execution[]>();
  const [historyError, setHistoryError] = useState("");
  const [running, setRunning] = useState<{ workflow: Workflow; key: string }>();
  const [runError, setRunError] = useState("");
  const [runBusy, setRunBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    const timer = window.setTimeout(() => {
      automationsApi.list(status ? status === "active" : undefined, undefined, { search: search.trim(), page, page_size: pageSize }).then(
        (rows) => { if (active) setResult(rows); },
        () => { if (active) setLoadError("Could not load workflows."); },
      ).finally(() => { if (active) setLoading(false); });
    }, search ? 200 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [refresh, search, status, page]);

  useEffect(() => {
    if (!history) return;
    let active = true;
    setHistoryRows(undefined);
    setHistoryError("");
    automationsApi.executions(history.workflow.id).then(
      ({ results }) => { if (active) setHistoryRows(results); },
      () => { if (active) setHistoryError("Could not load execution history."); },
    );
    return () => { active = false; };
  }, [history]);

  async function toggleWorkflow(workflow: Workflow) {
    if (updating) return;
    setUpdating(workflow.id);
    setError("");
    setNotice("");
    try {
      await automationsApi.update(workflow.id, { is_active: !workflow.is_active });
      setNotice(`${workflow.name} was ${workflow.is_active ? "deactivated" : "activated"}.`);
      if (status && result?.results.length === 1 && page > 1) setPage(page - 1);
      else setRefresh((version) => version + 1);
    } catch {
      setError("Could not change workflow status.");
    } finally {
      setUpdating(undefined);
    }
  }

  async function confirmRun() {
    if (!running || runBusy) return;
    setRunBusy(true);
    setRunError("");
    try {
      const result = await automationsApi.trigger(running.workflow.id, { idempotency_key: running.key });
      setRunning(undefined);
      setHistory({
        workflow: running.workflow,
        runError: result.status === "FAILED" ? result.error_message || "The workflow failed." : undefined,
      });
    } catch {
      setRunError("Could not run the workflow. Try again to check the same run.");
    } finally {
      setRunBusy(false);
    }
  }

  const hasFilters = Boolean(search || status);
  const pages = Math.ceil((result?.count ?? 0) / pageSize);

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}><WorkflowIcon size={21} aria-hidden="true" /></Avatar>
          <Box>
            <UiH1>CRM workflows</UiH1>
            <Typography variant="body2" color="text.secondary">Manage follow-up workflows and review their execution history.</Typography>
          </Box>
        </Stack>
        {canManage && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setEditor({})}>Add workflow</Button>}
      </Box>
      {(error || loadError) && <Alert severity="error" sx={{ mb: 2 }}>{error || loadError}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice("")}>{notice}</Alert>}

      <Box component="section" aria-labelledby="workflow-directory-title" sx={{ minWidth: 0, border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper" }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider", "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 }, "& .MuiFormControl-root": { width: "100%" } }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
            <Box>
              <Typography component="h2" id="workflow-directory-title" variant="subtitle1">Workflow directory</Typography>
              <Typography role="status" variant="body2" color="text.secondary">
                {loading ? "Loading workflows…" : loadError ? "Workflows unavailable" : `${result?.count ?? 0} ${hasFilters ? "matching " : ""}workflow${result?.count === 1 ? "" : "s"}`}
              </Typography>
            </Box>
            {hasFilters && <Button size="small" onClick={() => { setSearch(""); setStatus(""); setPage(1); }}>Clear filters</Button>}
          </Box>
          <Box sx={{ display: "grid", gap: 1.5, mt: 1.75, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) minmax(0, 230px)" } }}>
            <Box>
              <label htmlFor="workflow-search">Search workflows</label>
              <UiInput id="workflow-search" type="search" placeholder="Name or description" value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </Box>
            <Box>
              <label htmlFor="workflow-status">Status</label>
              <UiSelect id="workflow-status" value={status}
                options={[{ value: "", label: "All statuses" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
                onChange={(event) => { setStatus(event.target.value); setPage(1); }} />
            </Box>
          </Box>
        </Box>

        <Box role="region" aria-label="Workflow results" sx={{ overflowX: "auto" }}>
          <UiTable sx={(theme) => ({
            minWidth: { md: 680 },
            [theme.breakpoints.down("md")]: {
              display: "block", "& thead": { display: "none" },
              "& tbody, & tbody tr, & tbody td": { display: "block" },
              "& tbody tr": { p: 1.5, borderBottom: "1px solid", borderColor: "divider" },
              "& tbody tr:last-of-type": { borderBottom: 0 },
              "& tbody td": { px: 0, py: 0.75, borderBottom: 0 },
              "& td[data-label]::before": { content: "attr(data-label)", display: "block", mb: 0.25, color: "text.secondary", fontSize: 12, fontWeight: 600 },
            },
          })}>
            <UiTableHead><UiTableRow><UiTh>Workflow</UiTh><UiTh>Trigger</UiTh><UiTh>Status</UiTh><UiTh>Actions</UiTh></UiTableRow></UiTableHead>
            <UiTableBody>
              {result?.results.length ? result.results.map((workflow) => {
                const count = workflowSteps(workflow).length;
                return (
                  <UiTableRow key={workflow.id} hover>
                    <UiTd>
                      <Typography variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>{workflow.name}</Typography>
                      {workflow.description && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{workflow.description}</Typography>}
                      <Typography variant="caption" color="text.secondary">{count} action{count === 1 ? "" : "s"}</Typography>
                    </UiTd>
                    <UiTd data-label="Trigger">{workflowLabel(workflow.trigger)}</UiTd>
                    <UiTd data-label="Status"><Chip size="small" variant="outlined" color={workflow.is_active ? "success" : "default"} label={workflow.is_active ? "Active" : "Inactive"} /></UiTd>
                    <UiTd>
                      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
                        {canManage && workflow.trigger === "MANUAL" && <Button size="small" startIcon={<Play size={14} />}
                          aria-label={`Run ${workflow.name}`} disabled={!workflow.is_active || updating === workflow.id}
                          onClick={() => { setRunError(""); setRunning({ workflow, key: crypto.randomUUID() }); }}>Run</Button>}
                        {canManage && <Button size="small" startIcon={<Edit size={14} />} aria-label={`Edit ${workflow.name}`}
                          disabled={updating === workflow.id} onClick={() => setEditor({ workflow })}>Edit</Button>}
                        <IconButton size="small" aria-label={`More actions for ${workflow.name}`} aria-haspopup="menu"
                          aria-expanded={menu?.workflow.id === workflow.id ? true : undefined}
                          onClick={(event) => setMenu({ anchor: event.currentTarget, workflow })}><MoreHorizontal size={18} aria-hidden="true" /></IconButton>
                      </Stack>
                    </UiTd>
                  </UiTableRow>
                );
              }) : (
                <UiTableRow><UiTd colSpan={4} sx={{ textAlign: "center", py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    {loading ? "Loading workflows…" : loadError ? "Workflows could not be loaded." : hasFilters ? "No workflows match these filters." : "No workflows yet."}
                  </Typography>
                </UiTd></UiTableRow>
              )}
            </UiTableBody>
          </UiTable>
        </Box>
        {pages > 1 && (
          <Box sx={{ display: "flex", justifyContent: "flex-end", p: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
            <Pagination size="small" count={pages} page={page} onChange={(_, value) => setPage(value)} />
          </Box>
        )}
      </Box>

      <Menu anchorEl={menu?.anchor ?? null} open={Boolean(menu)} onClose={() => setMenu(undefined)}>
        <MenuItem onClick={() => { if (menu) setHistory({ workflow: menu.workflow }); setMenu(undefined); }}>Execution history</MenuItem>
        {canManage && menu?.workflow.trigger === "MANUAL" && (
          <MenuItem disabled={Boolean(updating)} onClick={() => { if (menu) void toggleWorkflow(menu.workflow); setMenu(undefined); }}>
            {menu.workflow.is_active ? "Deactivate" : "Activate"}
          </MenuItem>
        )}
      </Menu>
      {editor && canManage && <WorkflowDialog workflow={editor.workflow} onClose={() => setEditor(undefined)} onSaved={(saved) => {
        setNotice(`${saved.name} was ${editor.workflow ? "updated" : "created"}.`);
        setEditor(undefined);
        setRefresh((version) => version + 1);
      }} />}

      <Dialog open={Boolean(running)} onClose={runBusy ? undefined : () => setRunning(undefined)} aria-labelledby="workflow-run-title" fullWidth maxWidth="xs">
        <DialogTitle id="workflow-run-title">Run {running?.workflow.name}?</DialogTitle>
        <DialogContent>
          {runError && <Alert severity="error" sx={{ mb: 1.5 }}>{runError}</Alert>}
          <Typography variant="body2" color="text.secondary">This creates the configured tasks in this workspace.</Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button disabled={runBusy} onClick={() => setRunning(undefined)}>Cancel</Button>
          <Button disabled={runBusy} onClick={() => void confirmRun()} variant="contained">{runBusy ? "Running…" : "Run workflow"}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(history)} onClose={() => setHistory(undefined)} aria-labelledby="workflow-history-title" fullWidth maxWidth="sm">
        <DialogTitle id="workflow-history-title">Execution history</DialogTitle>
        <DialogContent dividers>
          <Typography variant="subtitle2" sx={{ mb: 1.5 }}>{history?.workflow.name}</Typography>
          {history?.runError && <Alert severity="error" sx={{ mb: 1.5 }}>{history.runError}</Alert>}
          {historyError ? <Alert severity="error">{historyError}</Alert> : historyRows ? historyRows.length ? (
            <Stack component="ul" spacing={1} sx={{ p: 0, m: 0, listStyle: "none" }}>
              {historyRows.map((run) => (
                <Box component="li" key={run.id} sx={{ p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5, overflowWrap: "anywhere" }}>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                    <Chip size="small" variant="outlined" label={workflowLabel(run.status)} color={run.status === "COMPLETED" ? "success" : run.status === "FAILED" ? "error" : "default"} />
                    <Typography component="time" dateTime={run.started_at} variant="caption" color="text.secondary">{new Date(run.started_at).toLocaleString()}</Typography>
                  </Stack>
                  {(run.error_message || run.steps_completed.length > 0) && <Typography variant="body2" sx={{ mt: 0.75 }}>
                    {run.error_message || `Completed: ${run.steps_completed.map((step) => typeof step === "string" ? workflowLabel(step) : JSON.stringify(step)).join(", ")}`}
                  </Typography>}
                </Box>
              ))}
            </Stack>
          ) : <Typography variant="body2" color="text.secondary">This workflow has not run yet.</Typography>
            : <Typography role="status" variant="body2">Loading execution history…</Typography>}
        </DialogContent>
        <DialogActions><Button onClick={() => setHistory(undefined)}>Close</Button></DialogActions>
      </Dialog>
    </Box>
  );
}
