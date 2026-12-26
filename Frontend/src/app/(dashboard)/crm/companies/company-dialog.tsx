"use client";

import { useId, useState, type FormEvent } from "react";
import { Box, Dialog, DialogActions, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { Building2, X } from "lucide-react";
import { UiAlert, UiButton, UiForm, UiInput, UiSelect, UiTextarea } from "@/components/product-ui";
import type { Company, CompanyCreate } from "@/lib/crm-api";

const COMPANY_SIZES = ["STARTUP", "SMALL", "MEDIUM", "LARGE", "ENTERPRISE"];
const COUNTRIES = ["India", "USA", "UK", "Canada", "Australia", "Germany", "France", "Singapore", "UAE", "Other"];

const sectionStyle = {
  m: 0, minWidth: 0, px: { xs: 1.5, sm: 2 }, pb: 2, pt: 1,
  border: "1px solid", borderColor: "divider", borderRadius: 2,
  "& legend": { px: 0.75, fontSize: 14, fontWeight: 700 },
};

const fieldGrid = {
  display: "grid", gap: 1.5,
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
  "& > div": { minWidth: 0 },
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
  "& .MuiFormControl-root": { width: "100%" },
};

const threeColumns = { gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" } };

function optionsFor(values: string[], current: string | undefined, placeholder: string) {
  const available = current && !values.includes(current) ? [...values, current] : values;
  return [{ value: "", label: placeholder }, ...available.map((value) => ({
    value, label: value === value.toUpperCase() ? value[0] + value.slice(1).toLowerCase() : value,
  }))];
}

export function CompanyDialog({ company, industries, statuses, onSave, onClose }: {
  company: Company | null;
  industries: string[];
  statuses: { value: string; label: string }[];
  onSave: (data: CompanyCreate) => Promise<void>;
  onClose: () => void;
}) {
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    const name = value("name");
    if (!name) {
      setError("Enter the company name.");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name, industry: value("industry"), website: value("website"), gstin: value("gstin"),
        city: value("city"), state: value("state"), country: value("country"),
        company_size: value("company_size"), relationship_status: value("relationship_status"),
        annual_revenue: value("annual_revenue") || null,
        employee_count: value("employee_count") ? Number(value("employee_count")) : null,
        linkedin_url: value("linkedin_url"), description: value("description"), notes: value("notes"),
      });
    } catch {
      setError("Could not save this company. Check the details and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby={`${formId}-title`}
      onClose={saving ? undefined : onClose}
      slotProps={{ paper: { sx: {
        m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" },
        maxWidth: 760, maxHeight: "calc(100dvh - 32px)", bgcolor: "background.paper",
      } } }}>
      <UiForm onSubmit={submit} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle component="div" sx={{
          display: "flex", alignItems: "center", gap: 1.5, py: 2, px: { xs: 2, sm: 3 },
          borderBottom: "1px solid", borderColor: "divider", bgcolor: "var(--brand-selected, #f1f8f4)",
        }}>
          <Box sx={{ display: "grid", placeItems: "center", flex: "0 0 42px", height: 42,
            border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", color: "primary.main" }}>
            <Building2 size={20} aria-hidden="true" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box component="h2" id={`${formId}-title`} sx={{ m: 0, fontWeight: 700, fontSize: 22, lineHeight: 1.2 }}>
              {company ? "Edit company" : "New company"}
            </Box>
            <Box component="p" sx={{ m: 0, mt: 0.5, fontSize: 13, color: "text.secondary" }}>
              {company ? company.name : "Company name is required."}
            </Box>
          </Box>
          <IconButton type="button" aria-label="Close company form" onClick={onClose} disabled={saving}>
            <X size={20} aria-hidden="true" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{
          minHeight: 0, overflowY: "auto", overscrollBehavior: "contain",
          "&&": { px: { xs: 2, sm: 3 }, py: 2 },
          "& > fieldset + fieldset": { mt: 2 },
        }}>
          {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Company profile</legend>
            <Box sx={fieldGrid}>
              <Box>
                <label htmlFor={`${formId}-name`}>Company name<span aria-hidden="true"> *</span></label>
                <UiInput
                  id={`${formId}-name`}
                  name="name"
                  defaultValue={company?.name ?? ''}
                  required
                  autoFocus
                  placeholder="Acme Corporation"
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-industry`}>Industry</label>
                <UiSelect
                  id={`${formId}-industry`}
                  name="industry"
                  defaultValue={company?.industry ?? ''}
                  options={optionsFor(industries, company?.industry, "Select industry")}
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-website`}>Website</label>
                <UiInput
                  id={`${formId}-website`}
                  name="website"
                  defaultValue={company?.website ?? ''}
                  type="url"
                  placeholder="https://example.com"
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-linkedin_url`}>LinkedIn URL</label>
                <UiInput
                  id={`${formId}-linkedin_url`}
                  name="linkedin_url"
                  defaultValue={company?.linkedin_url ?? ''}
                  type="url"
                  placeholder="https://linkedin.com/company/example"
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-gstin`}>GSTIN</label>
                <UiInput
                  id={`${formId}-gstin`}
                  name="gstin"
                  defaultValue={company?.gstin ?? ''}
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-relationship_status`}>Relationship status</label>
                <UiSelect
                  id={`${formId}-relationship_status`}
                  name="relationship_status"
                  defaultValue={company?.relationship_status || 'PROSPECT'}
                  options={statuses}
                />
              </Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Location</legend>
            <Box sx={[fieldGrid, threeColumns]}>
              <Box>
                <label htmlFor={`${formId}-city`}>City</label>
                <UiInput
                  id={`${formId}-city`}
                  name="city"
                  defaultValue={company?.city ?? ''}
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-state`}>State</label>
                <UiInput
                  id={`${formId}-state`}
                  name="state"
                  defaultValue={company?.state ?? ''}
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-country`}>Country</label>
                <UiSelect
                  id={`${formId}-country`}
                  name="country"
                  defaultValue={company?.country ?? 'India'}
                  options={optionsFor(COUNTRIES, company?.country, "Select country")}
                />
              </Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Company size and revenue</legend>
            <Box sx={[fieldGrid, threeColumns]}>
              <Box>
                <label htmlFor={`${formId}-company_size`}>Company size</label>
                <UiSelect
                  id={`${formId}-company_size`}
                  name="company_size"
                  defaultValue={company?.company_size ?? ''}
                  options={optionsFor(COMPANY_SIZES, company?.company_size, "Select size")}
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-employee_count`}>Employee count</label>
                <UiInput
                  id={`${formId}-employee_count`}
                  type="number"
                  name="employee_count"
                  defaultValue={company?.employee_count ?? ''}
                  min="0"
                />
              </Box>
              <Box>
                <label htmlFor={`${formId}-annual_revenue`}>Annual revenue</label>
                <UiInput
                  id={`${formId}-annual_revenue`}
                  type="number"
                  name="annual_revenue"
                  defaultValue={company?.annual_revenue ?? ''}
                  step="0.01"
                  min="0"
                />
              </Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Additional information</legend>
            <Box sx={fieldGrid}>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <label htmlFor={`${formId}-description`}>Description</label>
                <UiTextarea
                  id={`${formId}-description`}
                  name="description"
                  defaultValue={company?.description ?? ''}
                  rows={3}
                  placeholder="Describe what the company does"
                />
              </Box>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <label htmlFor={`${formId}-notes`}>Notes</label>
                <UiTextarea
                  id={`${formId}-notes`}
                  name="notes"
                  defaultValue={company?.notes ?? ''}
                  rows={3}
                  placeholder="Add internal context or next steps"
                />
              </Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider",
          "& > button": { flex: { xs: 1, sm: "0 0 auto" } } }}>
          <UiButton type="button" variant="outlined" onClick={onClose} disabled={saving}>Cancel</UiButton>
          <UiButton type="submit" variant="contained" disabled={saving}>
            {saving ? "Saving…" : company ? "Update Company" : "Create Company"}
          </UiButton>
        </DialogActions>
      </UiForm>
    </Dialog>
  );
}
