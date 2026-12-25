"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Filter, Search, Building2, MapPin, Users, DollarSign, TrendingUp, MoreVertical, Edit, Trash2, Eye, ExternalLink } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiSelect, UiBadge,
  UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd,
  UiAlert, UiSkeleton, UiModal, UiH3, UiForm, UiInput as FormInput,
  UiTextarea, UiSelect as FormSelect,
} from "@/components/product-ui";
import { companiesApi, Company, CompanyCreate } from "@/lib/crm-api";
import { format } from "date-fns";

const RELATIONSHIP_STATUS_OPTIONS = [
  { value: 'PROSPECT', label: 'Prospect' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CHURNED', label: 'Churned' },
  { value: 'PARTNER', label: 'Partner' },
];

const COMPANY_SIZE_OPTIONS = [
  'STARTUP', 'SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE',
];

const INDUSTRY_OPTIONS = [
  'Manufacturing', 'Technology', 'Healthcare', 'Finance', 'Retail',
  'Transportation', 'Logistics', 'Construction', 'Real Estate', 'Education',
  'Hospitality', 'Food & Beverage', 'Automotive', 'Energy', 'Telecommunications',
  'Professional Services', 'Government', 'Non-Profit', 'Other',
];

const COMPANY_STATUS_COLORS: Record<string, string> = {
  PROSPECT: 'bg-blue-50 text-blue-700 ring-blue-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CHURNED: 'bg-rose-50 text-rose-700 ring-rose-200',
  PARTNER: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    industry: '',
    relationship_status: '',
    owner: '',
    city: '',
    state: '',
    page: 1,
    page_size: 25,
  });
  const [showFilters, setShowFilters] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await companiesApi.list(filters);
      setCompanies(res.results);
      setTotalCount(res.count);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setFilters(prev => ({ ...prev, page }));
  };

  const handleCreate = async (data: CompanyCreate) => {
    await companiesApi.create(data);
    setShowCreateForm(false);
    fetchCompanies();
  };

  const handleUpdate = async (data: Partial<CompanyCreate>) => {
    if (!editingCompany) return;
    await companiesApi.update(editingCompany.id, data);
    setEditingCompany(null);
    fetchCompanies();
  };

  const handleDelete = async (company: Company) => {
    if (!window.confirm(`Archive ${company.name}?`)) return;
    await companiesApi.delete(company.id);
    fetchCompanies();
  };

  const handleResearch = async (company: Company) => {
    await companiesApi.research(company.id);
    alert('AI research triggered. Results will appear shortly.');
    fetchCompanies();
  };

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiH1>Companies</UiH1>
          <UiText variant="body1" color="text.secondary">
            Manage your accounts and prospects
          </UiText>
        </UiBox>
        <UiBox sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <UiButton
            variant="outlined"
            startIcon={<Filter size={16} />}
            onClick={() => setShowFilters(!showFilters)}
          >
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </UiButton>
          <UiButton
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={() => { setEditingCompany(null); setShowCreateForm(true); }}
          >
            Add Company
          </UiButton>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Quick Filters */}
      {showFilters && (
        <UiBox sx={{ p: 3, mb: 4, border: '1px solid', borderColor: 'divider', borderRadius: 2, bg: 'background.default' }}>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 2, mb: 2 }}>
            <UiSelect
              label="Relationship Status"
              placeholder="All Statuses"
              value={filters.relationship_status || ''}
              onChange={(e) => handleFilterChange('relationship_status', e.target.value)}
              options={RELATIONSHIP_STATUS_OPTIONS}
            />
            <UiSelect
              label="Industry"
              placeholder="All Industries"
              value={filters.industry || ''}
              onChange={(e) => handleFilterChange('industry', e.target.value)}
              options={INDUSTRY_OPTIONS.map(i => ({ value: i, label: i }))}
            />
            <UiInput
              label="Search"
              placeholder="Name, GSTIN, website..."
              value={filters.search || ''}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              startIcon={<Search size={16} />}
            />
            <UiInput
              label="City"
              placeholder="Filter by city"
              value={filters.city || ''}
              onChange={(e) => handleFilterChange('city', e.target.value)}
            />
            <UiInput
              label="State"
              placeholder="Filter by state"
              value={filters.state || ''}
              onChange={(e) => handleFilterChange('state', e.target.value)}
            />
          </UiBox>
          <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <UiButton variant="outlined" onClick={() => setFilters(prev => ({ ...prev, page: 1, page_size: 25 }))}>
              Clear All
            </UiButton>
          </UiBox>
        </UiBox>
      )}

      {/* Results Summary */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <UiText variant="body2" color="text.secondary">
          Showing {companies.length} of {totalCount} compan{totalCount === 1 ? 'y' : 'ies'}
        </UiText>
      </UiBox>

      {/* Companies Table */}
      <UiBox sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <UiTable sx={{ minWidth: '100%' }}>
          <UiTableHead>
            <UiTableRow>
              <UiTh style={{ width: '25%' }}>Company</UiTh>
              <UiTh style={{ width: '15%' }}>Industry</UiTh>
              <UiTh style={{ width: '15%' }}>Location</UiTh>
              <UiTh style={{ width: '10%' }}>Relationship</UiTh>
              <UiTh style={{ width: '10%' }}>Size</UiTh>
              <UiTh style={{ width: '10%' }}>Revenue</UiTh>
              <UiTh style={{ width: '10%' }}>Owner</UiTh>
              <UiTh style={{ width: '5%' }}>Actions</UiTh>
            </UiTableRow>
          </UiTableHead>
          <UiTableBody>
            {loading && (
              <UiTableRow>
                <UiTd colSpan={8} sx={{ textAlign: 'center', py: 4 }}>
                  <UiText color="text.secondary">Loading companies…</UiText>
                </UiTd>
              </UiTableRow>
            )}
            {!loading && companies.length === 0 && (
              <UiTableRow>
                <UiTd colSpan={8} sx={{ textAlign: 'center', py: 4 }}>
                  <UiText color="text.secondary">No companies found</UiText>
                </UiTd>
              </UiTableRow>
            )}
            {!loading && companies.length > 0 && (
              companies.map(company => (
                  <UiTableRow key={company.id} hover>
                    <UiTd>
                      <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Building2 size={18} color="primary.main" />
                          <UiText variant="body2" weight="medium">{company.name}</UiText>
                          {company.website && (
                            <UiButton
                              variant="text"
                              size="small"
                              startIcon={<ExternalLink size={12} />}
                              onClick={(e) => { e.stopPropagation(); window.open(company.website, '_blank'); }}
                            >
                              Website
                            </UiButton>
                          )}
                        </UiBox>
                        {company.gstin && (
                          <UiText variant="caption" color="text.secondary">
                            GSTIN: {company.gstin}
                          </UiText>
                        )}
                      </UiBox>
                    </UiTd>
                    <UiTd>
                      <UiText variant="body2">{company.industry || '—'}</UiText>
                    </UiTd>
                    <UiTd>
                      <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <MapPin size={14} color="text.secondary" />
                        <UiText variant="body2">
                          {company.city}{company.state && `, ${company.state}`}{company.country && `, ${company.country}`}
                        </UiText>
                      </UiBox>
                    </UiTd>
                    <UiTd>
                      <UiBadge
                        variant="outlined"
                        className={COMPANY_STATUS_COLORS[company.relationship_status] || 'bg-slate-50 text-slate-700 ring-slate-200'}
                      >
                        {company.relationship_status}
                      </UiBadge>
                    </UiTd>
                  <UiTd>
                    <UiText variant="body2">{company.company_size || '—'}</UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2">
                      {company.annual_revenue ? `₹${parseFloat(company.annual_revenue).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : '—'}
                    </UiText>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">—</UiText>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', gap: 1 }}>
                      <UiButton
                        variant="text"
                        size="small"
                        startIcon={<Eye size={14} />}
                        onClick={(e) => { e.stopPropagation(); setEditingCompany(company); setShowCreateForm(true); }}
                      >
                        Edit
                      </UiButton>
                      <UiButton
                        variant="text"
                        size="small"
                        color="primary"
                        startIcon={<TrendingUp size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleResearch(company); }}
                      >
                        Research
                      </UiButton>
                      <UiButton
                        variant="text"
                        size="small"
                        color="error"
                        startIcon={<Trash2 size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleDelete(company); }}
                      >
                        Archive
                      </UiButton>
                    </UiBox>
                  </UiTd>
                </UiTableRow>
              ))
            )}
            </UiTableBody>
        </UiTable>
      </UiBox>

      {/* Pagination */}
      {totalCount > filters.page_size && (
        <UiBox sx={{ display: 'flex', justifyContent: 'center', gap: 1, mt: 4 }}>
          <UiButton
            variant="outlined"
            size="small"
            onClick={() => handlePageChange(filters.page - 1)}
            disabled={filters.page <= 1}
          >
            Previous
          </UiButton>
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {Array.from({ length: Math.ceil(totalCount / filters.page_size) }, (_, i) => i + 1)
              .slice(Math.max(0, filters.page - 3), Math.min(Math.ceil(totalCount / filters.page_size), filters.page + 2))
              .map(page => (
                <UiButton
                  key={page}
                  variant={page === filters.page ? 'contained' : 'outlined'}
                  size="small"
                  onClick={() => handlePageChange(page)}
                >
                  {page}
                </UiButton>
              ))}
          </UiBox>
          <UiButton
            variant="outlined"
            size="small"
            onClick={() => handlePageChange(filters.page + 1)}
            disabled={filters.page >= Math.ceil(totalCount / filters.page_size)}
          >
            Next
          </UiButton>
        </UiBox>
      )}

      {/* Create/Edit Modal */}
      {(showCreateForm || editingCompany) && (
        <UiBox
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            bg: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            p: 2,
            overflow: 'auto',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) { setShowCreateForm(false); setEditingCompany(null); } }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 700, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiForm onSubmit={(e) => {
              e.preventDefault();
              const formData = {} as CompanyCreate;
              editingCompany ? handleUpdate(formData as Partial<CompanyCreate>) : handleCreate(formData);
            }}>
              <UiH3>{editingCompany ? 'Edit Company' : 'New Company'}</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 2, mb: 2 }}>
                <UiBox>
                  <FormInput
                    label="Company Name *"
                    placeholder="Acme Corporation"
                    value={editingCompany?.name || ''}
                    onChange={(e) => { /* handled by form */ }}
                    required
                    autoFocus
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Industry"
                    placeholder="Select industry"
                    value={editingCompany?.industry || ''}
                    onChange={(e) => { /* handled by form */ }}
                    options={INDUSTRY_OPTIONS.map(i => ({ value: i, label: i }))}
                    allowCustom
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="Website"
                    placeholder="https://acme.com"
                    value={editingCompany?.website || ''}
                    onChange={(e) => { /* handled by form */ }}
                    type="url"
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="GSTIN"
                    placeholder="27AABCU9603R1Z5"
                    value={editingCompany?.gstin || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="City"
                    placeholder="Mumbai"
                    value={editingCompany?.city || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="State"
                    placeholder="Maharashtra"
                    value={editingCompany?.state || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Country"
                    placeholder="Select country"
                    value={editingCompany?.country || 'India'}
                    onChange={(e) => { /* handled by form */ }}
                    options={['India', 'USA', 'UK', 'Canada', 'Australia', 'Germany', 'France', 'Singapore', 'UAE', 'Other'].map(c => ({ value: c, label: c }))}
                    allowCustom
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Company Size"
                    placeholder="Select size"
                    value={editingCompany?.company_size || ''}
                    onChange={(e) => { /* handled by form */ }}
                    options={COMPANY_SIZE_OPTIONS.map(s => ({ value: s, label: s }))}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Relationship Status"
                    placeholder="Select status"
                    value={editingCompany?.relationship_status || 'PROSPECT'}
                    onChange={(e) => { /* handled by form */ }}
                    options={RELATIONSHIP_STATUS_OPTIONS}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="number"
                    label="Annual Revenue"
                    placeholder="10000000"
                    value={editingCompany?.annual_revenue || ''}
                    onChange={(e) => { /* handled by form */ }}
                    step="0.01"
                    min="0"
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="number"
                    label="Employee Count"
                    placeholder="50"
                    value={editingCompany?.employee_count || ''}
                    onChange={(e) => { /* handled by form */ }}
                    min="0"
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="LinkedIn URL"
                    placeholder="https://linkedin.com/company/acme"
                    value={editingCompany?.linkedin_url || ''}
                    onChange={(e) => { /* handled by form */ }}
                    type="url"
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Description"
                    placeholder="Company description..."
                    value={editingCompany?.description || ''}
                    onChange={(e) => { /* handled by form */ }}
                    rows={3}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Notes"
                    placeholder="Internal notes..."
                    value={editingCompany?.notes || ''}
                    onChange={(e) => { /* handled by form */ }}
                    rows={3}
                  />
                </UiBox>
              </UiBox>
              <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <UiButton type="button" variant="outlined" onClick={() => { setShowCreateForm(false); setEditingCompany(null); }}>
                  Cancel
                </UiButton>
                <UiButton type="submit" variant="contained">
                  {editingCompany ? 'Update Company' : 'Create Company'}
                </UiButton>
              </UiBox>
            </UiForm>
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}
