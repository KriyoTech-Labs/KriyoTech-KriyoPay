"use client";

import { useEffect } from "react";
import { UiBox, UiButton, UiInput, UiSelect, UiTextarea, UiH3, UiText, UiForm, UiAlert } from "@/components/product-ui";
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

  useEffect(() => {
    if (initialData) {
      setFormData(prev => ({ ...prev, ...initialData }));
    }
  }, [initialData]);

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
      await onSubmit(formData);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Failed to save lead');
    }
  };

  const handleChange = (field: string, value: string | number) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: '' }));
  };

  return (
    <UiForm onSubmit={handleSubmit}>
      <UiH3>{mode === 'create' ? 'New Lead' : 'Edit Lead'}</UiH3>
      
      {submitError && (
        <UiAlert className="rose" sx={{ mb: 2 }}>{submitError}</UiAlert>
      )}

      <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 2, mb: 2 }}>
        {/* Row 1: Name */}
        <UiBox>
          <UiInput
            label="First Name *"
            placeholder="John"
            value={formData.first_name}
            onChange={(e) => handleChange('first_name', e.target.value)}
            error={!!errors.first_name}
            helperText={errors.first_name}
            required
            autoFocus
          />
        </UiBox>
        <UiBox>
          <UiInput
            label="Last Name"
            placeholder="Doe"
            value={formData.last_name}
            onChange={(e) => handleChange('last_name', e.target.value)}
          />
        </UiBox>

        {/* Row 2: Company & Email */}
        <UiBox>
          <UiInput
            label="Company Name"
            placeholder="Acme Corporation"
            value={formData.company_name}
            onChange={(e) => handleChange('company_name', e.target.value)}
          />
        </UiBox>
        <UiBox>
          <UiInput
            type="email"
            label="Email"
            placeholder="john@acme.com"
            value={formData.email}
            onChange={(e) => handleChange('email', e.target.value)}
            error={!!errors.email}
            helperText={errors.email}
          />
        </UiBox>

        {/* Row 3: Phone & Website */}
        <UiBox>
          <UiInput
            label="Phone"
            placeholder="+1 234 567 8900"
            value={formData.phone}
            onChange={(e) => handleChange('phone', e.target.value)}
          />
        </UiBox>
        <UiBox>
          <UiInput
            type="url"
            label="Website"
            placeholder="https://acme.com"
            value={formData.website}
            onChange={(e) => handleChange('website', e.target.value)}
            error={!!errors.website}
            helperText={errors.website}
          />
        </UiBox>

        {/* Row 4: Industry & Business Type */}
        <UiBox>
          <UiSelect
            label="Industry"
            placeholder="Select industry"
            value={formData.industry}
            onChange={(e) => handleChange('industry', e.target.value)}
            options={INDUSTRY_OPTIONS.map(i => ({ value: i, label: i }))}
            allowCustom
          />
        </UiBox>
        <UiBox>
          <UiSelect
            label="Business Type"
            placeholder="Select business type"
            value={formData.business_type}
            onChange={(e) => handleChange('business_type', e.target.value)}
            options={BUSINESS_TYPE_OPTIONS.map(b => ({ value: b, label: b }))}
            allowCustom
          />
        </UiBox>

        {/* Row 5: Location */}
        <UiBox>
          <UiInput
            label="City"
            placeholder="Mumbai"
            value={formData.city}
            onChange={(e) => handleChange('city', e.target.value)}
          />
        </UiBox>
        <UiBox>
          <UiInput
            label="State/Province"
            placeholder="Maharashtra"
            value={formData.state}
            onChange={(e) => handleChange('state', e.target.value)}
          />
        </UiBox>
        <UiBox>
          <UiSelect
            label="Country"
            placeholder="Select country"
            value={formData.country}
            onChange={(e) => handleChange('country', e.target.value)}
            options={COUNTRY_OPTIONS.map(c => ({ value: c, label: c }))}
            allowCustom
          />
        </UiBox>

        {/* Row 6: Source & Status */}
        <UiBox>
          <UiSelect
            label="Lead Source"
            placeholder="Select source"
            value={formData.source}
            onChange={(e) => handleChange('source', e.target.value)}
            options={SOURCE_OPTIONS.map(s => ({ value: s, label: s.replace(/_/g, ' ') }))}
          />
        </UiBox>
        <UiBox>
          <UiSelect
            label="Status"
            placeholder="Select status"
            value={formData.status}
            onChange={(e) => handleChange('status', e.target.value as LeadStatus)}
            options={STATUS_OPTIONS}
          />
        </UiBox>

        {/* Row 7: Estimated Value */}
        <UiBox>
          <UiInput
            type="number"
            label="Estimated Deal Value"
            placeholder="50000"
            value={formData.estimated_value}
            onChange={(e) => handleChange('estimated_value', e.target.value)}
            step="0.01"
            min="0"
          />
        </UiBox>

        {/* Row 8: Notes - Full width */}
        <UiBox sx={{ gridColumn: '1 / -1' }}>
          <UiTextarea
            label="Notes"
            placeholder="Add any relevant notes about this lead..."
            value={formData.notes}
            onChange={(e) => handleChange('notes', e.target.value)}
            rows={4}
          />
        </UiBox>
      </UiBox>

      <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
        <UiButton type="button" variant="outlined" onClick={onCancel} disabled={loading}>
          Cancel
        </UiButton>
        <UiButton type="submit" variant="contained" disabled={loading}>
          {loading ? 'Saving…' : mode === 'create' ? 'Create Lead' : 'Update Lead'}
        </UiButton>
      </UiBox>
    </UiForm>
  );
}

import { useState } from "react";