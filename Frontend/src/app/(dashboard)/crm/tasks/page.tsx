"use client";

import { useContext, useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, MenuItem, Stack, TablePagination, TextField, Typography } from "@mui/material";
import { Check, ClipboardList, Plus } from "lucide-react";
import { UiInput, UiSelect, UiTable, UiTableBody, UiTableHead, UiTableRow, UiTd, UiTh } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { tasksApi, type Task, type TaskPriority, type TaskType } from "@/lib/crm-api";
import { CrmEditor, CrmFieldset, CrmPage, CrmPanel, crmFields, crmTable } from "../components/crm-page";

const priorities: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const types: TaskType[] = ["FOLLOW_UP", "CALL", "MEETING", "EMAIL", "RESEARCH", "PROPOSAL", "CONTRACT", "OTHER"];
const names = { CALL: "Call", FOLLOW_UP: "Follow-up", MEETING: "Meeting", EMAIL: "Email", RESEARCH: "Research", PROPOSAL: "Proposal", CONTRACT: "Contract", OTHER: "Other" };
const label = (value: string) => value.slice(0, 1) + value.slice(1).toLowerCase();
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
type Form = { title: string; type: TaskType; priority: TaskPriority; due: string; id?: string };
const emptyForm: Form = { title: "", type: "FOLLOW_UP", priority: "MEDIUM", due: "" };

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function CrmTasksPage() {
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== "AUDITOR");
  const [status, setStatus] = useState<"pending" | "completed">("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [result, setResult] = useState<Awaited<ReturnType<typeof tasksApi.list>>>();
  const [error, setError] = useState("");
  const [form, setForm] = useState<Form>();
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [related, setRelated] = useState<{ lead?: string; contact?: string; opportunity?: string }>({});

  useEffect(() => {
    const query = new URL(window.location.href).searchParams.get("search");
    if (query) setSearch(query);
  }, []);

  useEffect(() => {
    if (!writable) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    const source = ["lead", "contact", "opportunity"].find((key) => url.searchParams.has(key));
    if (source) setRelated({ [source]: url.searchParams.get(source) });
    const type = url.searchParams.get("type");
    setForm({ ...emptyForm, type: types.find((item) => item === type) ?? emptyForm.type });
    for (const key of ["new", "type", "lead", "contact", "opportunity"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url);
  }, [writable]);

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError("");
    const timer = window.setTimeout(() => {
      tasksApi.list({ status, search, page: page + 1, page_size: pageSize }).then(
        (result) => { if (active) setResult(result); },
        () => { if (active) setError("Could not load tasks."); },
      );
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [status, search, page, pageSize, refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const { id, title, priority, type, due } = form;
      const payload = { title: title.trim(), priority, type, due_at: due ? new Date(due).toISOString() : null };
      if (id) await tasksApi.update(id, payload);
      else await tasksApi.create({ ...payload, ...related });
      setRelated({});
      setForm(undefined);
      setRefresh((value) => value + 1);
    } catch {
      setFormError("Could not save the task. Check the details and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function complete(task: Task) {
    setBusy(true);
    setError("");
    try {
      await tasksApi.complete(task.id);
      if (result?.results.length === 1 && page > 0) setPage(page - 1);
      else setRefresh((value) => value + 1);
    } catch {
      setError("Could not complete the task. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }

  const hasFilters = Boolean(search || status !== "pending");
  return (
    <CrmPage title="Tasks & follow-ups" description="Track next steps, due dates, and completed work." icon={ClipboardList}
      action={writable && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => { setRelated({}); setFormError(""); setForm(emptyForm); }}>New task</Button>}>
      {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={() => setRefresh((value) => value + 1)}>Retry</Button>}>{error}</Alert>}
      <CrmPanel title="Task list" description={result ? `${result.count} ${status === "completed" ? "completed" : "open"} task${result.count === 1 ? "" : "s"}` : error ? "Tasks unavailable" : "Loading tasks…"}
        action={hasFilters && <Button size="small" onClick={() => { setSearch(""); setStatus("pending"); setPage(0); }}>Clear filters</Button>}
        controls={<>
          <Box><label htmlFor="task-search">Search tasks</label><UiInput id="task-search" type="search" placeholder="Task title" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></Box>
          <Box><label htmlFor="task-status">Status</label><UiSelect id="task-status" value={status} options={[{ value: "pending", label: "Open" }, { value: "completed", label: "Completed" }]}
            onChange={(event) => { setStatus(event.target.value === "completed" ? "completed" : "pending"); setPage(0); }} /></Box>
        </>}>
        <Box role="region" aria-label="Task results" sx={{ overflowX: "auto" }}>
          <UiTable sx={crmTable}>
            <UiTableHead><UiTableRow><UiTh>Task</UiTh><UiTh>Priority</UiTh><UiTh>Due date</UiTh>{writable && <UiTh>Actions</UiTh>}</UiTableRow></UiTableHead>
            <UiTableBody>
              {result?.results.length ? result.results.map((task) => {
                const overdue = !task.completed_at && Boolean(task.due_at) && new Date(task.due_at!).getTime() < Date.now();
                return (
                  <UiTableRow key={task.id} hover>
                    <UiTd><Typography variant="subtitle2" sx={{ overflowWrap: "anywhere", fontWeight: 700 }}>{task.title}</Typography>
                      <Typography variant="body2" color="text.secondary">{names[task.type]}{task.assigned_to_name ? ` · ${task.assigned_to_name}` : ""}</Typography></UiTd>
                    <UiTd data-label="Priority"><Chip size="small" variant="outlined" label={label(task.priority)} color={task.priority === "URGENT" ? "error" : task.priority === "HIGH" ? "warning" : "default"} /></UiTd>
                    <UiTd data-label="Due date"><Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
                      {task.due_at ? <Typography variant="body2" component="time" dateTime={task.due_at}>{dateTime.format(new Date(task.due_at))}</Typography> : <Typography variant="body2" color="text.secondary">No due date</Typography>}
                      {overdue && <Chip size="small" variant="outlined" color="error" label="Overdue" />}
                    </Stack></UiTd>
                    {writable && <UiTd><Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                      <Button size="small" aria-label={`Edit ${task.title}`} onClick={() => { setFormError(""); setForm({ id: task.id, title: task.title, type: task.type, priority: task.priority, due: localDateTime(task.due_at) }); }}>Edit</Button>
                      {!task.completed_at && <Button size="small" disabled={busy} startIcon={<Check size={15} />} aria-label={`Complete ${task.title}`} onClick={() => void complete(task)}>Complete</Button>}
                    </Stack></UiTd>}
                  </UiTableRow>
                );
              }) : <UiTableRow><UiTd colSpan={writable ? 4 : 3} sx={{ textAlign: "center", py: 3 }}>
                <Typography role="status" variant="body2" color="text.secondary">{error ? "Tasks are unavailable." : result ? "No tasks match these filters." : "Loading tasks…"}</Typography>
              </UiTd></UiTableRow>}
            </UiTableBody>
          </UiTable>
        </Box>
        {result && <TablePagination component="div" count={result.count} rowsPerPage={pageSize} page={page} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50]} sx={{ "& .MuiTablePagination-toolbar": { flexWrap: "wrap" } }} />}
      </CrmPanel>
      {form && <CrmEditor title={form.id ? "Edit task" : "New task"} icon={ClipboardList} onClose={() => setForm(undefined)}
        onSubmit={save} busy={busy} disabled={!form.title.trim()} submitLabel="Save task">
        {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
        <CrmFieldset title="Task details">
          <Box sx={{ ...crmFields, "& label": undefined }}>
            <Box sx={{ gridColumn: "1 / -1" }}><TextField label="Title" required autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} slotProps={{ htmlInput: { maxLength: 200 } }} /></Box>
            <TextField label="Type" select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as TaskType })}>{types.map((type) => <MenuItem key={type} value={type}>{names[type]}</MenuItem>)}</TextField>
            <TextField label="Priority" select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as TaskPriority })}>{priorities.map((priority) => <MenuItem key={priority} value={priority}>{label(priority)}</MenuItem>)}</TextField>
          </Box>
        </CrmFieldset>
        <CrmFieldset title="Schedule">
          <TextField label="Due date" type="datetime-local" fullWidth slotProps={{ inputLabel: { shrink: true } }} value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} />
        </CrmFieldset>
      </CrmEditor>}
    </CrmPage>
  );
}
