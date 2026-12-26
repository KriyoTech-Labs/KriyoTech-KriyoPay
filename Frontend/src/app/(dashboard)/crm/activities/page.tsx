"use client";

import { useContext, useEffect, useState, type FormEvent } from "react";
import { Alert, Avatar, Box, Button, Chip, TablePagination, TextField, MenuItem, Typography } from "@mui/material";
import { Activity as ActivityIcon, CalendarDays, Mail, Phone, Plus } from "lucide-react";
import { UiInput, UiSelect } from "@/components/product-ui";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { activitiesApi, type ActivityKind } from "@/lib/crm-api";
import { CrmEditor, CrmFieldset, CrmPage, CrmPanel, crmFields } from "../components/crm-page";

const kinds: { value: ActivityKind; label: string }[] = [
  { value: "NOTE", label: "Note" },
  { value: "CALL_MADE", label: "Call made" },
  { value: "CALL_RECEIVED", label: "Call received" },
  { value: "MEETING_SCHEDULED", label: "Meeting scheduled" },
  { value: "MEETING_HELD", label: "Meeting held" },
];
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function ActivitiesPage() {
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== "AUDITOR");
  const [kind, setKind] = useState<ActivityKind | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<Awaited<ReturnType<typeof activitiesApi.list>>>();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ActivityKind>("NOTE");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const url = new URL(window.location.href);
    const search = url.searchParams.get("search");
    if (search) setSearch(search);
    if (!writable || url.searchParams.get("new") !== "1") return;
    setOpen(true);
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, [writable]);

  useEffect(() => {
    let active = true;
    setData(undefined);
    setError("");
    const timer = window.setTimeout(() => {
      activitiesApi.list({ kind: kind || undefined, search, page: page + 1, page_size: pageSize }).then(
        (data) => { if (active) setData(data); },
        () => { if (active) setError("Could not load CRM activities."); },
      );
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [kind, search, page, pageSize, refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !subject.trim()) return;
    setBusy(true);
    setFormError("");
    try {
      await activitiesApi.create({ kind: type, subject: subject.trim(), details: details.trim() });
      setOpen(false);
      setSubject("");
      setDetails("");
      setRefresh((value) => value + 1);
    } catch {
      setFormError("Could not save the activity.");
    } finally {
      setBusy(false);
    }
  }

  const hasFilters = Boolean(search || kind);
  return (
    <CrmPage title="Activities" description="Review CRM notes, calls, meetings, and other recorded interactions." icon={ActivityIcon}
      action={writable && <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => { setFormError(""); setOpen(true); }}>Log activity</Button>}>
      {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={() => setRefresh((value) => value + 1)}>Retry</Button>}>{error}</Alert>}
      <CrmPanel title="Activity timeline" description={data ? `${data.count} activit${data.count === 1 ? "y" : "ies"}` : error ? "Activities unavailable" : "Loading activities…"}
        action={hasFilters && <Button size="small" onClick={() => { setSearch(""); setKind(""); setPage(0); }}>Clear filters</Button>}
        controls={<>
          <Box><label htmlFor="activity-search">Search activities</label><UiInput id="activity-search" type="search" placeholder="Subject or details" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></Box>
          <Box><label htmlFor="activity-filter">Activity type</label><UiSelect id="activity-filter" value={kind}
            options={[{ value: "", label: "All types" }, ...kinds]} onChange={(event) => { setKind(event.target.value as ActivityKind | ""); setPage(0); }} /></Box>
        </>}>
        {data?.results.length ? (
          <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", "& > li + li": { borderTop: "1px solid", borderColor: "divider" } }}>
            {data.results.map((activity) => {
              const Icon = activity.kind.startsWith("CALL") ? Phone : activity.kind.startsWith("MEETING") ? CalendarDays : activity.kind.startsWith("EMAIL") ? Mail : ActivityIcon;
              const label = kinds.find(({ value }) => value === activity.kind)?.label ?? activity.kind.toLowerCase().replaceAll("_", " ");
              return (
                <Box component="li" key={activity.id} sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, p: 2 }}>
                  <Avatar variant="rounded" sx={{ width: 34, height: 34, bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}><Icon size={16} aria-hidden="true" /></Avatar>
                  <Box sx={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
                    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{activity.subject}</Typography>
                      <Chip size="small" variant="outlined" label={label} sx={{ textTransform: "capitalize" }} />
                    </Box>
                    {activity.details && <Typography variant="body2" sx={{ mt: 0.75, whiteSpace: "pre-wrap" }}>{activity.details}</Typography>}
                    <Typography component="time" dateTime={activity.created_at} variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                      {date.format(new Date(activity.created_at))}{activity.created_by_name ? ` · ${activity.created_by_name}` : ""}
                    </Typography>
                  </Box>
                </Box>
              );
            })}
          </Box>
        ) : !error && <Typography role="status" variant="body2" color="text.secondary" sx={{ p: 3 }}>{data ? hasFilters ? "No activities match these filters." : "No activities recorded yet." : "Loading activities…"}</Typography>}
        {data && <TablePagination component="div" count={data.count} rowsPerPage={pageSize} page={page} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50]} sx={{ "& .MuiTablePagination-toolbar": { flexWrap: "wrap" } }} />}
      </CrmPanel>
      {open && <CrmEditor title="Log activity" icon={ActivityIcon} onClose={() => setOpen(false)} onSubmit={save}
        busy={busy} disabled={!subject.trim()} submitLabel="Save activity">
        {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
        <CrmFieldset title="Activity details">
          <Box sx={{ ...crmFields, "& label": undefined }}>
            <TextField label="Subject" required autoFocus value={subject} onChange={(event) => setSubject(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
            <TextField label="Type" select value={type} onChange={(event) => setType(event.target.value as ActivityKind)}>{kinds.map(({ value, label }) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
            <Box sx={{ gridColumn: "1 / -1" }}><TextField label="Details" value={details} onChange={(event) => setDetails(event.target.value)} multiline minRows={3} fullWidth /></Box>
          </Box>
        </CrmFieldset>
      </CrmEditor>}
    </CrmPage>
  );
}
