"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField } from "@mui/material";
import { BriefcaseBusiness, X } from "lucide-react";
import { UiForm, UiInput, UiSelect, UiTextarea } from "@/components/product-ui";
import { companiesApi, opportunitiesApi, pipelinesApi, type Company, type Opportunity, type OpportunityStage, type Pipeline } from "@/lib/crm-api";
import { dealStages } from "../components/OpportunityKanban";

const sectionStyle = {
  m: 0, minWidth: 0, px: { xs: 1.5, sm: 2 }, py: 1.5,
  border: "1px solid", borderColor: "divider", borderRadius: 2,
  "& legend": { px: 0.75, fontSize: 14, fontWeight: 700 },
};
const fields = {
  display: "grid", gap: 1.5,
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
  "& .MuiFormControl-root": { width: "100%" },
};
type CompanyOption = Pick<Company, "id" | "name">;

export function OpportunityDialog({ deal, initialStage = "NEW", initialPipeline = "", pipelines, onClose, onSaved }: {
  deal?: Opportunity;
  initialStage?: OpportunityStage;
  initialPipeline?: string;
  pipelines?: Pipeline[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const [company, setCompany] = useState<CompanyOption | null>(() =>
    deal?.company ? { id: deal.company, name: deal.company_name || "Current company" } : null);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyLoading, setCompanyLoading] = useState(true);
  const [companyError, setCompanyError] = useState(false);
  const [loadedPipelines, setLoadedPipelines] = useState<Pipeline[]>([]);
  const [pipelineError, setPipelineError] = useState(false);
  const [pipelineId, setPipelineId] = useState(deal?.pipeline ?? initialPipeline);
  const [stage, setStage] = useState(deal?.stage ?? initialStage);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pipelineOptions = (pipelines ?? loadedPipelines).map(({ id, name }) => ({ value: id, label: name }));
  if (pipelineId && !pipelineOptions.some(({ value }) => value === pipelineId)) {
    pipelineOptions.push({ value: pipelineId, label: deal?.pipeline_name || "Current pipeline" });
  }

  useEffect(() => {
    if (pipelines) return;
    let active = true;
    pipelinesApi.list().then(
      (rows) => { if (active) setLoadedPipelines(rows); },
      () => { if (active) setPipelineError(true); },
    );
    return () => { active = false; };
  }, [pipelines]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setCompanyLoading(true);
      setCompanyError(false);
      companiesApi.list({ search: companyQuery, page_size: 20 }).then(
        ({ results }) => { if (active) setCompanies(results); },
        () => { if (active) { setCompanies([]); setCompanyError(true); } },
      ).finally(() => { if (active) setCompanyLoading(false); });
    }, companyQuery ? 220 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [companyQuery]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const name = field("name");
    const probability = Number(field("probability"));
    if (!name || !company) {
      setError("Enter an opportunity name and select a company.");
      return;
    }
    setSaving(true);
    try {
      const values = {
        name, company: company.id, value: field("value") || "0", probability,
        service_required: field("service_required"), description: field("description"),
      };
      const close = field("expected_close");
      if (deal) {
        await opportunitiesApi.update(deal.id, { ...values, pipeline: pipelineId || null, expected_close: close || null,
          ...(company.id !== deal.company ? { contact: null } : {}),
        });
      } else {
        await opportunitiesApi.create({ ...values, stage, pipeline: pipelineId || undefined, expected_close: close || undefined });
      }
      onSaved();
    } catch {
      setError(deal ? "Could not update the opportunity. Check the details and try again." : "Could not create the opportunity. Check the details and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby={`${id}-title`} onClose={saving ? undefined : onClose}
      slotProps={{ paper: { sx: { m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" }, maxWidth: 700, maxHeight: "calc(100dvh - 32px)", bgcolor: "background.paper" } } }}>
      <UiForm onSubmit={save} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2, px: { xs: 2, sm: 3 }, borderBottom: "1px solid", borderColor: "divider", bgcolor: "var(--brand-selected, #f1f8f4)" }}>
          <Box sx={{ display: "grid", placeItems: "center", flex: "0 0 42px", height: 42, bgcolor: "background.paper", color: "primary.main", border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
            <BriefcaseBusiness size={20} aria-hidden="true" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box component="h2" id={`${id}-title`} sx={{ m: 0, fontSize: 22, lineHeight: 1.2, fontWeight: 700 }}>
              {deal ? "Edit opportunity" : "Add opportunity"}
            </Box>
            <Box component="p" sx={{ m: 0, mt: 0.5, fontSize: 13, color: "text.secondary" }}>{deal ? deal.name : "Enter a name and link the opportunity to a company."}</Box>
          </Box>
          <IconButton type="button" aria-label="Close opportunity form" onClick={onClose} disabled={saving}><X size={20} aria-hidden="true" /></IconButton>
        </DialogTitle>
        <DialogContent sx={{ minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", "&&": { px: { xs: 2, sm: 3 }, py: 2 }, "& > fieldset + fieldset": { mt: 2 } }}>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          {pipelineError && <Alert severity="warning" sx={{ mb: 2 }}>Pipeline options could not be loaded.</Alert>}
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Opportunity details</legend>
            <Box sx={fields}>
              <Box>
                <label htmlFor={`${id}-name`}>Opportunity name <span aria-hidden="true">*</span></label>
                <UiInput id={`${id}-name`} name="name" defaultValue={deal?.name ?? ""} maxLength={200} required autoFocus />
              </Box>
              <Box>
                <label htmlFor={`${id}-company`}>Company <span aria-hidden="true">*</span></label>
                <Autocomplete id={`${id}-company`} size="small" options={companies}
                  value={company} onChange={(_, value) => setCompany(value)} loading={companyLoading}
                  filterOptions={(options) => options} isOptionEqualToValue={(option, value) => option.id === value.id}
                  getOptionLabel={(option) => option.name}
                  onInputChange={(_, value, reason) => { if (reason === "input" || reason === "clear") setCompanyQuery(value); }}
                  noOptionsText={companyError ? "Could not load companies" : "No matching companies"}
                  renderInput={(params) => <TextField {...params} required error={companyError} placeholder="Search companies" />} />
                {deal?.contact && company && company.id !== deal.company && <Box sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>Changing company clears the linked contact.</Box>}
              </Box>
              <Box>
                <label htmlFor={`${id}-pipeline`}>Pipeline</label>
                <UiSelect id={`${id}-pipeline`} value={pipelineId} options={[{ value: "", label: "Unassigned" }, ...pipelineOptions]}
                  onChange={(event) => setPipelineId(event.target.value)} />
              </Box>
              <Box>
                <label htmlFor={`${id}-stage`}>Stage</label>
                {deal ? <UiInput id={`${id}-stage`} value={dealStages.find(({ id }) => id === stage)?.label ?? stage}
                  title="Change stage on the board or opportunity record" readOnly /> :
                  <UiSelect id={`${id}-stage`} value={stage} options={dealStages.map(({ id, label }) => ({ value: id, label }))}
                    onChange={(event) => setStage(event.target.value as OpportunityStage)} />}
              </Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Forecast</legend>
            <Box sx={[fields, { gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" } }]}>
              <Box><label htmlFor={`${id}-value`}>Deal value (₹)</label><UiInput id={`${id}-value`} name="value" type="number" defaultValue={deal?.value ?? ""} min={0} step="0.01" /></Box>
              <Box><label htmlFor={`${id}-probability`}>Probability (%) <span aria-hidden="true">*</span></label><UiInput id={`${id}-probability`} name="probability" type="number" defaultValue={deal?.probability ?? 10} min={0} max={100} step="1" required /></Box>
              <Box><label htmlFor={`${id}-close`}>Expected close</label><UiInput id={`${id}-close`} name="expected_close" type="date" defaultValue={deal?.expected_close ?? ""} /></Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Scope and notes</legend>
            <Box sx={[fields, { gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr)" } }]}>
              <Box><label htmlFor={`${id}-service`}>Service required</label><UiInput id={`${id}-service`} name="service_required" maxLength={200} defaultValue={deal?.service_required ?? ""} /></Box>
              <Box><label htmlFor={`${id}-description`}>Description</label><UiTextarea id={`${id}-description`} name="description" defaultValue={deal?.description ?? ""} rows={3} /></Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider", "& > button": { flex: { xs: 1, sm: "0 0 auto" } } }}>
          <Button type="button" variant="outlined" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button disabled={saving} type="submit" variant="contained">{saving ? "Saving…" : deal ? "Update opportunity" : "Create opportunity"}</Button>
        </DialogActions>
      </UiForm>
    </Dialog>
  );
}
