"use client";

import { useId, useState, type FormEvent } from "react";
import { Box, Checkbox, FormControlLabel, Dialog, DialogActions, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { UserRound, X } from "lucide-react";
import { UiAlert, UiButton, UiForm, UiInput, UiSelect, UiTextarea } from "@/components/product-ui";
import type { Company, Contact, ContactCreate } from "@/lib/crm-api";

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

const preferenceOptions = [
  { value: "", label: "Not specified" },
  { value: "true", label: "Allowed" },
  { value: "false", label: "Do not use" },
];
const preferenceChannels = [["email", "Email preference"], ["phone", "Phone preference"], ["whatsapp", "WhatsApp preference"]] as const;

export function ContactDialog({ contact, companies, onSave, onClose }: {
  contact: Contact | null;
  companies: Company[];
  onSave: (data: ContactCreate) => Promise<void>;
  onClose: () => void;
}) {
  const formId = useId();
  const [companyId, setCompanyId] = useState(contact?.company ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const companyRequired = !contact || Boolean(contact.company);
  const extraPreferences = Object.fromEntries(Object.entries(contact?.contact_preferences ?? {}).filter(([key, value]) =>
    typeof value !== "boolean" || !preferenceChannels.some(([channel]) => key === channel),
  ));
  const companyOptions = companies.map(({ id, name }) => ({ value: id, label: name }));
  if (contact?.company && !companyOptions.some(({ value }) => value === contact.company)) {
    companyOptions.push({ value: contact.company, label: contact.company_name || "Current company" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    const firstName = value("first_name");
    if (!firstName || (companyRequired && !companyId)) {
      setError(companyRequired ? "Enter a first name and select a company." : "Enter a first name.");
      return;
    }
    let preferences: Record<string, unknown>;
    try {
      const extra: unknown = JSON.parse(value("extra_preferences") || "{}");
      if (!extra || typeof extra !== "object" || Array.isArray(extra)) throw new TypeError();
      preferences = { ...extra };
    } catch {
      setError("Enter additional preferences as a valid JSON object.");
      return;
    }
    for (const [channel] of preferenceChannels) {
      const selected = value(`preference_${channel}`);
      if (selected) preferences[channel] = selected === "true";
    }
    setSaving(true);
    try {
      await onSave({
        company: companyId || undefined, first_name: firstName, last_name: value("last_name"), title: value("title"),
        email: value("email"), phone: value("phone"), linkedin_url: value("linkedin_url"),
        decision_maker: fields.has("decision_maker"), is_primary: fields.has("is_primary"),
        contact_preferences: preferences,
      });
    } catch {
      setError("Could not save this contact. Check the details and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="md" aria-labelledby={`${formId}-title`}
      onClose={saving ? undefined : onClose}
      slotProps={{ paper: { sx: {
        m: { xs: 1.5, sm: 3 }, width: { xs: "calc(100% - 24px)", sm: "100%" },
        maxWidth: 680, maxHeight: "calc(100dvh - 32px)", bgcolor: "background.paper",
      } } }}>
      <UiForm onSubmit={submit} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle component="div" sx={{
          display: "flex", alignItems: "center", gap: 1.5, py: 2, px: { xs: 2, sm: 3 },
          borderBottom: "1px solid", borderColor: "divider", bgcolor: "var(--brand-selected, #f1f8f4)",
        }}>
          <Box sx={{ display: "grid", placeItems: "center", flex: "0 0 42px", height: 42,
            border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", color: "primary.main" }}>
            <UserRound size={20} aria-hidden="true" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box component="h2" id={`${formId}-title`} sx={{ m: 0, fontWeight: 700, fontSize: 22, lineHeight: 1.2 }}>
              {contact ? "Edit contact" : "New contact"}
            </Box>
            <Box component="p" sx={{ m: 0, mt: 0.5, fontSize: 13, color: "text.secondary" }}>
              {contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "First name and company are required."}
            </Box>
          </Box>
          <IconButton type="button" aria-label="Close contact form" onClick={onClose} disabled={saving}>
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
            <legend>Contact details</legend>
            <Box sx={fieldGrid}>
              <Box>
                <label htmlFor={`${formId}-first`}>First name <span aria-hidden="true">*</span></label>
                <UiInput id={`${formId}-first`} name="first_name" defaultValue={contact?.first_name ?? ""} autoComplete="given-name" required autoFocus />
              </Box>
              <Box>
                <label htmlFor={`${formId}-last`}>Last name</label>
                <UiInput id={`${formId}-last`} name="last_name" defaultValue={contact?.last_name ?? ""} autoComplete="family-name" />
              </Box>
              <Box>
                <label htmlFor={`${formId}-organization`}>Company{companyRequired && <span aria-hidden="true"> *</span>}</label>
                <UiSelect id={`${formId}-organization`} name="organization" value={companyId} required={companyRequired}
                  onChange={(event) => setCompanyId(event.target.value)}
                  options={[{ value: "", label: "Select company" }, ...companyOptions]} />
              </Box>
              <Box>
                <label htmlFor={`${formId}-title-field`}>Job title</label>
                <UiInput id={`${formId}-title-field`} name="title" defaultValue={contact?.title ?? ""} autoComplete="organization-title" />
              </Box>
            </Box>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1 }}>
              <FormControlLabel control={<Checkbox name="is_primary" defaultChecked={contact?.is_primary} size="small" />} label="Primary contact" />
              <FormControlLabel control={<Checkbox name="decision_maker" defaultChecked={contact?.decision_maker} size="small" />} label="Decision maker" />
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Contact channels</legend>
            <Box sx={fieldGrid}>
              <Box>
                <label htmlFor={`${formId}-email`}>Email</label>
                <UiInput id={`${formId}-email`} name="email" type="email" defaultValue={contact?.email ?? ""} autoComplete="email" />
              </Box>
              <Box>
                <label htmlFor={`${formId}-phone`}>Phone</label>
                <UiInput id={`${formId}-phone`} name="phone" type="tel" defaultValue={contact?.phone ?? ""} autoComplete="tel" />
              </Box>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <label htmlFor={`${formId}-linkedin`}>LinkedIn URL</label>
                <UiInput id={`${formId}-linkedin`} name="linkedin_url" type="url" defaultValue={contact?.linkedin_url ?? ""} />
              </Box>
            </Box>
          </Box>
          <Box component="fieldset" sx={sectionStyle}>
            <legend>Communication preferences</legend>
            <Box sx={[fieldGrid, threeColumns]}>
              {preferenceChannels.map(([key, label]) => {
                const current = contact?.contact_preferences?.[key];
                return (
                  <Box key={key}>
                    <label htmlFor={`${formId}-preference-${key}`}>{label}</label>
                    <UiSelect id={`${formId}-preference-${key}`} name={`preference_${key}`}
                      defaultValue={typeof current === "boolean" ? String(current) : ""} options={preferenceOptions} />
                  </Box>
                );
              })}
            </Box>
            <Box component="details" sx={{ mt: 1.5, "& summary": { cursor: "pointer", fontSize: 13 }, "& .MuiFormControl-root": { width: "100%", mt: 0.75 } }}>
              <summary>Additional preference data (JSON)</summary>
              <UiTextarea name="extra_preferences" aria-label="Additional preference data (JSON)" rows={3}
                defaultValue={Object.keys(extraPreferences).length ? JSON.stringify(extraPreferences, null, 2) : ""} />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider",
          "& > button": { flex: { xs: 1, sm: "0 0 auto" } } }}>
          <UiButton type="button" variant="outlined" onClick={onClose} disabled={saving}>Cancel</UiButton>
          <UiButton type="submit" variant="contained" disabled={saving}>
            {saving ? "Saving…" : contact ? "Update Contact" : "Create Contact"}
          </UiButton>
        </DialogActions>
      </UiForm>
    </Dialog>
  );
}
