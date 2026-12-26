"use client";

import Link from "next/link";
import { useContext, useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import { pipelinesApi, settingsApi, type Pipeline, type PipelineStage } from "@/lib/crm-api";
import { dealStages } from "../components/OpportunityKanban";
import { Plus, Settings2 } from "lucide-react";
import { CrmEditor, CrmFieldset, CrmPage, CrmPanel, crmFields } from "../components/crm-page";

type Settings = Awaited<ReturnType<typeof settingsApi.get>>;
type StageForm = { pipeline: Pipeline; id?: string; name: string; probability: string; order: string };

export default function CrmSettingsPage() {
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access?.workspace_writable && ["OWNER", "FINANCE", "SALES_MANAGER"].includes(access.role));
  const [settings, setSettings] = useState<Settings>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [pipeline, setPipeline] = useState<{ id?: string; name: string; is_default: boolean }>();
  const [stage, setStage] = useState<StageForm>();

  useEffect(() => {
    let active = true;
    settingsApi.get().then(
      (data) => { if (active) setSettings(data); },
      () => { if (active) setError("Could not load CRM settings."); },
    );
    return () => { active = false; };
  }, [refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!writable || busy) return;
    setBusy(true);
    setError("");
    try {
      if (pipeline) {
        const data = { name: pipeline.name.trim(), is_default: pipeline.is_default };
        if (pipeline.id) await pipelinesApi.update(pipeline.id, data);
        else await pipelinesApi.create(data);
        setPipeline(undefined);
      } else if (stage) {
        const data = {
          name: stage.name, order: Number(stage.order), probability: Number(stage.probability),
          is_won: stage.name === "WON", is_lost: stage.name === "LOST",
        };
        if (stage.id) await pipelinesApi.stages.update(stage.pipeline.id, stage.id, data);
        else await pipelinesApi.stages.create(stage.pipeline.id, data);
        setStage(undefined);
      }
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not save. Check for a duplicate stage position or default pipeline.");
    } finally {
      setBusy(false);
    }
  }

  function editStage(parent: Pipeline, item?: PipelineStage) {
    setError("");
    const name = item?.name ?? dealStages.find(({ id }) => !parent.stages.some((entry) => entry.name === id))?.id ?? "NEW";
    setStage({
      pipeline: parent, id: item?.id, name,
      order: String(item?.order ?? Math.max(0, ...parent.stages.map(({ order }) => order)) + 10),
      probability: String(item?.probability ?? 10),
    });
  }

  const agent = settings?.agent_config;
  const closeEditor = () => { setPipeline(undefined); setStage(undefined); setError(""); };

  return (
    <CrmPage title="CRM settings" icon={Settings2} description="Manage pipeline stages and review lead sources, agent settings, and email templates.">
      {error && !pipeline && !stage && <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Retry</Button>}>{error}</Alert>}
      {!settings && !error && <Skeleton variant="rounded" height={240} aria-label="Loading CRM settings" />}
      {settings && (
        <Box sx={{ display: "grid", gap: 2, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 2fr) minmax(280px, 1fr)" } }}>
          <CrmPanel title="Sales pipelines" description="Set the default pipeline and configure stage order and win probability."
            action={writable && <Button size="small" variant="contained" startIcon={<Plus size={15} />} onClick={() => { setError(""); setPipeline({ name: "", is_default: false }); }}>New pipeline</Button>}>
            <Stack spacing={1.5} sx={{ p: 2 }}>
              {settings.pipelines.length ? settings.pipelines.map((item) => (
                <Paper variant="outlined" key={item.id} component="section" aria-label={item.name} sx={{ borderRadius: 1.5, minWidth: 0 }}>
                  <Box sx={{ px: 1.5, py: 1.25, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1, borderBottom: "1px solid", borderColor: "divider" }}>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
                      <Typography component="h3" variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>{item.name}</Typography>
                      {item.is_default && <Chip size="small" color="success" variant="outlined" label="Default" />}
                    </Stack>
                    {writable && <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap" }}>
                      <Button size="small" onClick={() => { setError(""); setPipeline({ id: item.id, name: item.name, is_default: item.is_default }); }}>Edit pipeline</Button>
                      <Button size="small" variant="outlined" disabled={dealStages.every(({ id }) => item.stages.some(({ name }) => name === id))} onClick={() => editStage(item)}>Add stage</Button>
                    </Stack>}
                  </Box>
                  {item.stages.length ? <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0, "& > li + li": { borderTop: "1px solid", borderColor: "divider" } }}>
                    {[...item.stages].sort((left, right) => left.order - right.order).map((entry) => (
                      <Box component="li" key={entry.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 0.75, p: 1.5 }}>
                        <Box>
                          <Typography variant="subtitle2">{dealStages.find(({ id }) => id === entry.name)?.label || entry.name}</Typography>
                          <Typography variant="body2" color="text.secondary">Position {entry.order} · {entry.probability}% probability</Typography>
                        </Box>
                        {writable && <Button size="small" onClick={() => editStage(item, entry)}>Edit stage</Button>}
                      </Box>
                    ))}
                  </Box> : <Typography variant="body2" color="text.secondary" sx={{ p: 1.5 }}>No configured stages.</Typography>}
                </Paper>
              )) : <Typography variant="body2" color="text.secondary">No pipelines configured.</Typography>}
            </Stack>
          </CrmPanel>
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            <CrmPanel title="Sales agent" action={canOpenWorkspacePage("/crm/ai-agent", access) && <Button component={Link} href="/crm/ai-agent" size="small">Open agent</Button>}>
              <Box sx={{ px: 2, py: 1 }}>
                {[["Discovery", agent?.enabled && agent.discovery_enabled], ["Research", agent?.enabled && agent.research_enabled],
                  ["Qualification", agent?.enabled && agent.qualification_enabled], ["Automatic outreach approval", agent?.auto_approve_outreach]].map(([name, enabled]) => (
                    <Box key={String(name)} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, py: 0.65 }}>
                      <Typography variant="body2">{name}</Typography>
                      <Chip size="small" variant="outlined" color={enabled ? "success" : "default"} label={enabled ? "Enabled" : "Off"} />
                    </Box>
                  ))}
              </Box>
            </CrmPanel>
            <CrmPanel title="Lead sources">
              <Stack spacing={1} sx={{ p: 2 }}>
                {settings.lead_sources.length ? settings.lead_sources.map((source) => (
                  <Box key={source.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                    <Typography variant="body2">{source.name}</Typography><Chip size="small" variant="outlined" label={source.category} />
                  </Box>
                )) : <Typography variant="body2" color="text.secondary">No lead sources configured.</Typography>}
              </Stack>
            </CrmPanel>
            <CrmPanel title="Email templates">
              <Stack spacing={1} sx={{ p: 2, overflowWrap: "anywhere" }}>
                {settings.email_templates.length ? settings.email_templates.map((template) => (
                  <Box key={template.id}><Typography variant="subtitle2">{template.name}</Typography><Typography variant="body2" color="text.secondary">{template.subject}</Typography></Box>
                )) : <Typography variant="body2" color="text.secondary">No email templates configured.</Typography>}
              </Stack>
            </CrmPanel>
          </Stack>
        </Box>
      )}
      {(pipeline || stage) && <CrmEditor
        title={pipeline ? (pipeline.id ? "Edit pipeline" : "New pipeline") : stage?.id ? "Edit stage" : "Add stage"}
        description={stage?.pipeline.name} icon={Settings2} onClose={closeEditor} onSubmit={save} busy={busy}
        disabled={Boolean(pipeline && !pipeline.name.trim())} submitLabel="Save">
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {pipeline && <CrmFieldset title="Pipeline details">
          <Stack spacing={1}>
            <TextField label="Pipeline name" required autoFocus value={pipeline.name} onChange={(event) => setPipeline({ ...pipeline, name: event.target.value })} slotProps={{ htmlInput: { maxLength: 120 } }} />
            <FormControlLabel label="Default pipeline" control={<Checkbox checked={pipeline.is_default} onChange={(_, checked) => setPipeline({ ...pipeline, is_default: checked })} />} />
          </Stack>
        </CrmFieldset>}
        {stage && <CrmFieldset title="Stage details">
          <Box sx={{ ...crmFields, "& label": undefined }}>
            <Box sx={{ gridColumn: "1 / -1" }}><TextField fullWidth label="Stage" select value={stage.name} onChange={(event) => setStage({ ...stage, name: event.target.value })}>
              {dealStages.filter(({ id }) => id === stage.name || !stage.pipeline.stages.some(({ name }) => name === id)).map(({ id, label }) => <MenuItem key={id} value={id}>{label}</MenuItem>)}
              {!dealStages.some(({ id }) => id === stage.name) && <MenuItem value={stage.name}>{stage.name}</MenuItem>}
            </TextField></Box>
            <TextField label="Position" required type="number" value={stage.order} onChange={(event) => setStage({ ...stage, order: event.target.value })} slotProps={{ htmlInput: { min: 0, max: 1000000, step: 1 } }} />
            <TextField label="Win probability (%)" required type="number" value={stage.probability} onChange={(event) => setStage({ ...stage, probability: event.target.value })} slotProps={{ htmlInput: { min: 0, max: 100, step: 1 } }} />
          </Box>
        </CrmFieldset>}
      </CrmEditor>}
    </CrmPage>
  );
}
