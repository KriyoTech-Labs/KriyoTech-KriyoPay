"use client";

import { useId, useState } from "react";
import { Box, DialogActions, DialogContent, DialogTitle, IconButton } from "@mui/material";
import { UserPlus, X } from "lucide-react";
import { UiButton, UiInput, UiSelect, UiTextarea, UiForm, UiAlert } from "@/components/product-ui";
import { LeadCreate, LeadUpdate, LeadStatus } from "@/lib/crm-api";

interface LeadFormProps {
  initialData?: LeadCreate | LeadUpdate;
  onSubmit: (data: LeadCreate | LeadUpdate) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
  mode: 'create' | 'edit';
}

const STATUS_OPTIONS: { value: LeadStatus; label: string }[] = [
  { value: 'NEW', label: 'New' },
  { value: 'CONTACTED', label: 'Contacted' },
  { value: 'RESPONDED', label: 'Responded' },
  { value: 'QUALIFIED', label: 'Qualified' },
  { value: 'UNQUALIFIED', label: 'Unqualified' },
  { value: 'LOST', label: 'Lost' },
];

const SOURCE_OPTIONS = [
  'WEBSITE', 'REFERRAL', 'COLD_CALL', 'EMAIL', 'LINKEDIN', 'EVENT',
  'TRADE_SHOW', 'PARTNER', 'INBOUND', 'ADVERTISING', 'SOCIAL_MEDIA',
  'AI_DISCOVERY', 'IMPORT', 'OTHER',
];

const INDUSTRY_OPTIONS = [
  'Manufacturing', 'Technology', 'Healthcare', 'Finance', 'Retail',
  'Transportation', 'Logistics', 'Construction', 'Real Estate', 'Education',
  'Hospitality', 'Food & Beverage', 'Automotive', 'Energy', 'Telecommunications',
  'Professional Services', 'Government', 'Non-Profit', 'Other',
];

const BUSINESS_TYPE_OPTIONS = [
  'Manufacturer', 'Distributor', 'Wholesaler', 'Retailer', 'E-commerce',
  'Service Provider', 'Consulting', 'Agency', 'Franchise', 'Startup',
  'SME', 'Enterprise', 'Government', 'Non-Profit',
];

const COUNTRY_OPTIONS = ['India', 'USA', 'UK', 'Canada', 'Australia', 'Germany', 'France', 'Singapore', 'UAE', 'Other'];

const sectionStyle = {
  minWidth: 0, m: 0, px: { xs: 1.5, sm: 2 }, pb: 2, pt: 1.25,
  border: "1px solid", borderColor: "divider", borderRadius: 2,
  "& legend": { px: 0.75, color: "text.primary", fontSize: 14, fontWeight: 700 },
};

const fieldGrid = {
  display: "grid", gap: { xs: 1.25, sm: 1.5 },
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
  "& > div": { minWidth: 0 },
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600, color: "text.primary" },
  "& .MuiFormControl-root": { width: "100%" },
};

const threeColumns = {
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" },
};

export function LeadForm({
  initialData,
  onSubmit,
  onCancel,
  loading = false,
  mode,
}: LeadFormProps) {
  const [formData, setFormData] = useState<LeadCreate | LeadUpdate>({
    first_name: '',
    last_name: '',
    company_name: '',
    email: '',
    phone: '',
    website: '',
    industry: '',
    city: '',
    state: '',
    country: '',
    source: 'WEBSITE',
    business_type: '',
    status: 'NEW',
    estimated_value: '',
    notes: '',
    ...initialData,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');

  const fieldId = useId();

  const validate = (data: LeadCreate | LeadUpdate): boolean => {
    const newErrors: Record<string, string> = {};
    if (!data.first_name?.trim()) newErrors.first_name = 'First name is required';
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      newErrors.email = 'Invalid email format';
    }
    if (data.website && !/^https?:\/\/.+/.test(data.website)) {
      newErrors.website = 'Website must start with http:// or https://';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!validate(formData)) return;
    try {
      await onSubmit({ ...formData, estimated_value: formData.estimated_value === "" ? null : formData.estimated_value });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Failed to save lead');
    }
  };

  const handleChange = (field: string, value: string | number) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: '' }));
  };

  return (
    <UiForm onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
      <DialogTitle component="div" sx={{
        display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, sm: 3 }, py: 2,
        borderBottom: "1px solid", borderColor: "divider", bgcolor: "var(--brand-selected, #f1f8f4)",
      }}>
        <Box sx={{
          display: "grid", placeItems: "center", flex: "0 0 42px", height: 42,
          bgcolor: "background.paper", color: "primary.main", border: "1px solid", borderColor: "divider", borderRadius: 2,
        }}>
          <UserPlus size={20} aria-hidden="true" />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box component="h2" id="lead-form-title" sx={{ m: 0, fontSize: 22, lineHeight: 1.2, fontWeight: 700 }}>
            {mode === "create" ? "New lead" : "Edit lead"}
          </Box>
          <Box component="p" sx={{ mt: 0.5, mb: 0, fontSize: 13, color: "text.secondary" }}>
            First name is the only required field.
          </Box>
        </Box>
        <IconButton type="button" aria-label="Close lead form" onClick={onCancel} disabled={loading}>
          <X size={20} aria-hidden="true" />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{
        minHeight: 0, overflowY: "auto", overscrollBehavior: "contain",
        "&&": { px: { xs: 2, sm: 3 }, py: 2 },
        "& > fieldset + fieldset": { mt: 2 },
      }}>
        {submitError && <UiAlert className="rose" sx={{ mb: 2 }}>{submitError}</UiAlert>}

        <Box component="fieldset" sx={sectionStyle}>
          <legend>Contact information</legend>
          <Box sx={fieldGrid}>
            <div>
              <label htmlFor={`${fieldId}-first_name`}>First name<span aria-hidden="true"> *</span></label>
              <UiInput
                id={`${fieldId}-first_name`}
                name="first_name"
                placeholder="John"
                value={formData.first_name}
                onChange={(e) => handleChange('first_name', e.target.value)}
                error={!!errors.first_name}
                helperText={errors.first_name}
                required
                autoFocus
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-last_name`}>Last name</label>
              <UiInput
                id={`${fieldId}-last_name`}
                name="last_name"
                placeholder="Doe"
                value={formData.last_name}
                onChange={(e) => handleChange('last_name', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-email`}>Email</label>
              <UiInput
                id={`${fieldId}-email`}
                name="email"
                type="email"
                placeholder="john@acme.com"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                error={!!errors.email}
                helperText={errors.email}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-phone`}>Phone</label>
              <UiInput
                id={`${fieldId}-phone`}
                name="phone"
                type="tel"
                placeholder="+1 234 567 8900"
                value={formData.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
              />
            </div>
          </Box>
        </Box>
        <Box component="fieldset" sx={sectionStyle}>
          <legend>Company details</legend>
          <Box sx={fieldGrid}>
            <div>
              <label htmlFor={`${fieldId}-company_name`}>Company name</label>
              <UiInput
                id={`${fieldId}-company_name`}
                name="company_name"
                placeholder="Acme Corporation"
                value={formData.company_name}
                onChange={(e) => handleChange('company_name', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-website`}>Website</label>
              <UiInput
                id={`${fieldId}-website`}
                name="website"
                type="url"
                placeholder="https://acme.com"
                value={formData.website}
                onChange={(e) => handleChange('website', e.target.value)}
                error={!!errors.website}
                helperText={errors.website}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-industry`}>Industry</label>
              <UiSelect
                id={`${fieldId}-industry`}
                name="industry"
                value={formData.industry}
                onChange={(e) => handleChange('industry', e.target.value)}
                options={optionalOptions(INDUSTRY_OPTIONS, "Select industry", formData.industry)}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-business_type`}>Business type</label>
              <UiSelect
                id={`${fieldId}-business_type`}
                name="business_type"
                value={formData.business_type}
                onChange={(e) => handleChange('business_type', e.target.value)}
                options={optionalOptions(BUSINESS_TYPE_OPTIONS, "Select business type", formData.business_type)}
              />
            </div>
          </Box>
          <Box sx={[fieldGrid, threeColumns, { mt: 1.5 }]}>
            <div>
              <label htmlFor={`${fieldId}-city`}>City</label>
              <UiInput
                id={`${fieldId}-city`}
                name="city"
                placeholder="Mumbai"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-state`}>State/province</label>
              <UiInput
                id={`${fieldId}-state`}
                name="state"
                placeholder="Maharashtra"
                value={formData.state}
                onChange={(e) => handleChange('state', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-country`}>Country</label>
              <UiSelect
                id={`${fieldId}-country`}
                name="country"
                value={formData.country}
                onChange={(e) => handleChange('country', e.target.value)}
                options={optionalOptions(COUNTRY_OPTIONS, "Select country", formData.country)}
              />
            </div>
          </Box>
        </Box>
        <Box component="fieldset" sx={sectionStyle}>
          <legend>Lead details</legend>
          <Box sx={[fieldGrid, threeColumns]}>
            <div>
              <label htmlFor={`${fieldId}-source`}>Lead source</label>
              <UiSelect
                id={`${fieldId}-source`}
                name="source"
                placeholder="Select source"
                value={formData.source}
                onChange={(e) => handleChange('source', e.target.value)}
                options={SOURCE_OPTIONS.map(s => ({ value: s, label: s.toLowerCase().replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase()) }))}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-status`}>Status</label>
              <UiSelect
                id={`${fieldId}-status`}
                name="status"
                placeholder="Select status"
                value={formData.status}
                onChange={(e) => handleChange('status', e.target.value as LeadStatus)}
                options={STATUS_OPTIONS}
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-estimated_value`}>Estimated deal value</label>
              <UiInput
                id={`${fieldId}-estimated_value`}
                name="estimated_value"
                type="number"
                placeholder="50000"
                value={formData.estimated_value ?? ""}
                onChange={(e) => handleChange('estimated_value', e.target.value)}
                step="0.01"
                min="0"
              />
            </div>
            <Box sx={{ gridColumn: "1 / -1" }}>
              <label htmlFor={`${fieldId}-notes`}>Notes</label>
              <UiTextarea
                id={`${fieldId}-notes`}
                name="notes"
                placeholder="Add context or next steps"
                value={formData.notes}
                onChange={(e) => handleChange('notes', e.target.value)}
                rows={3}
              />
            </Box>
          </Box>
        </Box>
      </DialogContent>

      <DialogActions sx={{
        px: { xs: 2, sm: 3 }, py: 1.75, borderTop: "1px solid", borderColor: "divider",
        bgcolor: "background.paper", "& > button": { flex: { xs: 1, sm: "0 0 auto" } },
      }}>
        <UiButton type="button" variant="outlined" onClick={onCancel} disabled={loading}>
          Cancel
        </UiButton>
        <UiButton type="submit" variant="contained" disabled={loading}>
          {loading ? 'Saving…' : mode === 'create' ? 'Create Lead' : 'Update Lead'}
        </UiButton>
      </DialogActions>
    </UiForm>
  );
}

function optionalOptions(values: string[], placeholder: string, current?: string) {
  const options = current && !values.includes(current) ? [...values, current] : values;
  return [{ value: "", label: placeholder }, ...options.map((value) => ({ value, label: value }))];
}
