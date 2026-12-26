"use client";

import { useId, useState, type FormEvent } from "react";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Typography } from "@mui/material";
import { Workflow as WorkflowIcon, X } from "lucide-react";
import { UiForm, UiInput, UiTextarea } from "@/components/product-ui";
import { automationsApi } from "@/lib/crm-api";

export type Workflow = Awaited<ReturnType<typeof automationsApi.list>>["results"][number];

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function workflowLabel(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

export function workflowSteps(workflow: Workflow) {
  return Array.isArray(workflow.workflow_definition?.steps) ? workflow.workflow_definition.steps : [];
}

function editableTaskSteps(workflow: Workflow | undefined) {
  const steps = workflow ? workflowSteps(workflow) : [
    { name: "create_follow_up", type: "create_task", config: { title: "", due_in_days: 1, type: "FOLLOW_UP" } },
  ];
  if (workflow && (workflow.trigger !== "MANUAL" || !steps.length || steps.length > 20)) return [];
  const tasks = [];
  for (const item of steps) {
    const step = asRecord(item);
    const config = asRecord(step?.config);
    if (!step || step.type !== "create_task" || (step.delay_seconds ?? 0) !== 0 || !config || typeof config.title !== "string") return [];
    tasks.push({ step, config, title: config.title, days: config.due_in_days == null ? "" : String(config.due_in_days) });
  }
  return tasks;
}

const sectionStyle = {
  m: 0, minWidth: 0, px: { xs: 1.5, sm: 2 }, py: 1.5,
  border: "1px solid", borderColor: "divider", borderRadius: 2,
  "& legend": { px: 0.75, fontSize: 14, fontWeight: 700 },
};
const fieldStyle = {
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
  "& .MuiFormControl-root": { width: "100%" },
};

export function WorkflowDialog({ workflow, onClose, onSaved }: {
  workflow?: Workflow;
  onClose: () => void;
  onSaved: (workflow: Workflow) => void;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const tasks = editableTaskSteps(workflow);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const name = value("name");
    if (!name) {
      setError("Enter a workflow name.");
      return;
    }
    const steps = [];
    for (const [index, task] of tasks.entries()) {
      const title = value(`title-${index}`);
      const days = value(`days-${index}`);
      const dueDays = Number(days);
      if (!title || (days && (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 365))) {
        setError(`Enter a task title and a valid due date offset for action ${index + 1}.`);
        return;
      }
      const config: Record<string, unknown> = { ...task.config, title };
      if (days) config.due_in_days = dueDays;
      else if (task.config.due_in_days != null) delete config.due_in_days;
      steps.push({ ...task.step, config });
    }
    const definition = tasks.length ? { ...workflow?.workflow_definition, steps } : undefined;

    setSaving(true);
    try {
      const details = { name, description: value("description"), ...(definition ? { workflow_definition: definition } : {}) };
      const saved = workflow
        ? await automationsApi.update(workflow.id, details)
        : await automationsApi.create({ ...details, trigger: "MANUAL", is_active: false });
      onSaved(saved);
    } catch {
      setError("Could not save the workflow. Check the details and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby={`${id}-title`} onClose={saving ? undefined : onClose}
      slotProps={{ paper: { sx: { maxWidth: 680, m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" }, maxHeight: "calc(100dvh - 32px)", bgcolor: "background.paper" } } }}>
      <UiForm onSubmit={save} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, sm: 3 }, py: 2, bgcolor: "var(--brand-selected, #f1f8f4)", borderBottom: "1px solid", borderColor: "divider" }}>
          <Box sx={{ display: "grid", placeItems: "center", flex: "0 0 42px", height: 42, bgcolor: "background.paper", color: "primary.main", border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
            <WorkflowIcon size={20} aria-hidden="true" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
            <Typography component="h2" id={`${id}-title`} sx={{ m: 0, fontSize: 22, lineHeight: 1.2, fontWeight: 700 }}>{workflow ? "Edit workflow" : "Add workflow"}</Typography>
            <Typography variant="body2" color="text.secondary">{workflow ? workflow.name : "Create a follow-up task workflow you can run manually."}</Typography>
          </Box>
          <IconButton type="button" aria-label="Close workflow form" onClick={onClose} disabled={saving}><X size={20} aria-hidden="true" /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ minHeight: 0, overflowY: "auto", "&&": { px: { xs: 2, sm: 3 }, py: 2 }, "& > fieldset + fieldset": { mt: 2 } }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Workflow details</legend>
            <Box sx={{ ...fieldStyle, display: "grid", gap: 1.5 }}>
              <Box>
                <label htmlFor={`${id}-name`}>Workflow name <span aria-hidden="true">*</span></label>
                <UiInput id={`${id}-name`} name="name" defaultValue={workflow?.name ?? ""} maxLength={200} required autoFocus />
              </Box>
              <Box>
                <label htmlFor={`${id}-description`}>Description</label>
                <UiTextarea id={`${id}-description`} name="description" defaultValue={workflow?.description ?? ""} rows={2} />
              </Box>
              <Typography variant="body2" color="text.secondary">
                {workflow ? `${workflowLabel(workflow.trigger)} trigger · ${workflow.is_active ? "Active" : "Inactive"}` : "Manual trigger · Saved inactive until you activate it."}
              </Typography>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Task actions</legend>
            {tasks.length === 0 ? (
              <Typography variant="body2" color="text.secondary">This form supports editing immediate task actions in manual workflows.</Typography>
            ) : tasks.map((task, index) => (
              <Box key={index} sx={{ ...fieldStyle, pt: index ? 1.5 : 0 }}>
                {tasks.length > 1 && <Typography component="h3" variant="subtitle2" sx={{ mb: 0.75 }}>Action {index + 1}: Create task</Typography>}
                <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 2fr) minmax(0, 1fr)" } }}>
                  <Box>
                    <label htmlFor={`${id}-title-${index}`}>Task title <span aria-hidden="true">*</span></label>
                    <UiInput id={`${id}-title-${index}`} name={`title-${index}`} defaultValue={task.title} maxLength={200} required />
                  </Box>
                  <Box>
                    <label htmlFor={`${id}-days-${index}`}>Due in days</label>
                    <UiInput id={`${id}-days-${index}`} name={`days-${index}`} type="number" defaultValue={task.days} min={0} max={365} step={1} />
                  </Box>
                </Box>
              </Box>
            ))}
            {tasks.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>Use 0 for the day the workflow runs, or leave blank for no due date.</Typography>}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider", "& > button": { flex: { xs: 1, sm: "0 0 auto" } } }}>
          <Button type="button" variant="outlined" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving}>{saving ? "Saving…" : workflow ? "Save changes" : "Create workflow"}</Button>
        </DialogActions>
      </UiForm>
    </Dialog>
  );
}
