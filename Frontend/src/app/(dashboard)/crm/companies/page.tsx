"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Avatar, Box, Chip, IconButton, Menu, MenuItem, Pagination, Stack } from "@mui/material";
import { Building2, Edit, ExternalLink, MapPin, MoreHorizontal, Plus } from "lucide-react";
import {
  UiAlert, UiButton, UiH1, UiInput, UiSelect, UiTable, UiTableBody,
  UiTableHead, UiTableRow, UiTd, UiText, UiTh,
} from "@/components/product-ui";
import { companiesApi, type Company, type CompanyCreate } from "@/lib/crm-api";
import { CompanyDialog } from "./company-dialog";

const RELATIONSHIP_STATUS_OPTIONS = [
  { value: 'PROSPECT', label: 'Prospect' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CHURNED', label: 'Churned' },
  { value: 'PARTNER', label: 'Partner' },
];

const INDUSTRY_OPTIONS = [
  'Manufacturing', 'Technology', 'Healthcare', 'Finance', 'Retail',
  'Transportation', 'Logistics', 'Construction', 'Real Estate', 'Education',
  'Hospitality', 'Food & Beverage', 'Automotive', 'Energy', 'Telecommunications',
  'Professional Services', 'Government', 'Non-Profit', 'Other',
];

const initialFilters = { search: "", industry: "", relationship_status: "", city: "", state: "", page: 1, page_size: 25 };
const statusColors: Record<string, "info" | "success" | "error" | "secondary"> = {
  PROSPECT: "info", ACTIVE: "success", CHURNED: "error", PARTNER: "secondary",
};
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(initialFilters);
  const [showLocation, setShowLocation] = useState(false);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState<{ anchor: HTMLElement; company: Company } | null>(null);
  const requestVersion = useRef(0);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const fetchCompanies = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const res = await companiesApi.list(filters);
      if (version !== requestVersion.current) return;
      setCompanies(res.results);
      setTotalCount(res.count);
    } catch (e) {
      if (version === requestVersion.current) setError(e instanceof Error ? e.message : 'Failed to load companies');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    setShowCreateForm(true);
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  const handleFilterChange = (key: "search" | "industry" | "relationship_status" | "city" | "state", value: string) => {
    setFilters(prev => ({ ...prev, [key]: value, page: 1 }));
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
    setShowCreateForm(false);
    setEditingCompany(null);
    fetchCompanies();
  };

  async function handleArchive(company: Company) {
    if (!window.confirm(`Archive ${company.name}?`)) return;
    setError("");
    setNotice("");
    try {
      await companiesApi.delete(company.id);
      setNotice(`${company.name} was archived.`);
      if (companies.length === 1 && filters.page > 1) handlePageChange(filters.page - 1);
      else void fetchCompanies();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not archive this company.");
    }
  }

  async function handleResearch(company: Company) {
    setError("");
    setNotice("");
    try {
      await companiesApi.research(company.id);
      setNotice(`Research started for ${company.name}.`);
      void fetchCompanies();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start company research.");
    }
  }

  const hasFilters = Boolean(filters.search || filters.industry || filters.relationship_status || filters.city || filters.state);
  const pageCount = Math.ceil(totalCount / filters.page_size);

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
            <Building2 size={21} aria-hidden="true" />
          </Avatar>
          <Box>
            <UiH1>Companies</UiH1>
            <UiText color="text.secondary">Find accounts and prospects by industry, relationship or location.</UiText>
          </Box>
        </Stack>
        <UiButton variant="contained" startIcon={<Plus size={16} />}
          onClick={() => { setEditingCompany(null); setShowCreateForm(true); }}>
          Add Company
        </UiButton>
      </Box>

      {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}
      {notice && <UiAlert sx={{ mb: 2 }}>{notice}</UiAlert>}

      <Box component="section" aria-labelledby="company-directory-title"
        sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", minWidth: 0 }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider",
          "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
          "& .MuiFormControl-root": { width: "100%" },
        }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
            <Box>
              <Box component="h2" id="company-directory-title" sx={{ m: 0, fontSize: 16, fontWeight: 700 }}>Company directory</Box>
              <UiText color="text.secondary" role="status">
                {loading ? "Loading companies…" : `${totalCount} ${hasFilters ? "matching " : ""}compan${totalCount === 1 ? "y" : "ies"}`}
              </UiText>
            </Box>
            <Stack direction="row" spacing={0.5}>
              <UiButton variant="text" size="small" aria-expanded={showLocation} aria-controls="company-location-filters"
                onClick={() => setShowLocation((open) => !open)}>
                {showLocation ? "Hide location filters" : "Location filters"}
              </UiButton>
              {hasFilters && <UiButton variant="text" size="small" onClick={() => setFilters(initialFilters)}>Clear filters</UiButton>}
            </Stack>
          </Box>
          <Box sx={{ display: "grid", gap: 1.5, mt: 1.75,
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) repeat(2, minmax(0, 230px))" },
          }}>
            <Box>
              <label htmlFor="company-directory-search">Search companies</label>
              <UiInput id="company-directory-search" type="search" placeholder="Name or GSTIN"
                value={filters.search} onChange={(event) => handleFilterChange("search", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="company-directory-industry">Industry</label>
              <UiSelect id="company-directory-industry" value={filters.industry}
                options={[{ value: "", label: "All industries" }, ...INDUSTRY_OPTIONS.map((industry) => ({ value: industry, label: industry }))]}
                onChange={(event) => handleFilterChange("industry", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="company-directory-relationship">Relationship</label>
              <UiSelect id="company-directory-relationship" value={filters.relationship_status}
                options={[{ value: "", label: "All relationships" }, ...RELATIONSHIP_STATUS_OPTIONS]}
                onChange={(event) => handleFilterChange("relationship_status", event.target.value)} />
            </Box>
          </Box>
          <Box id="company-location-filters" hidden={!showLocation}
            sx={{ display: showLocation ? "grid" : "none", mt: 1.5, gap: 1.5,
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 230px))" },
            }}>
            <Box>
              <label htmlFor="company-directory-city">City</label>
              <UiInput id="company-directory-city" value={filters.city}
                onChange={(event) => handleFilterChange("city", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="company-directory-state">State or province</label>
              <UiInput id="company-directory-state" value={filters.state}
                onChange={(event) => handleFilterChange("state", event.target.value)} />
            </Box>
          </Box>
        </Box>

        <Box role="region" aria-label="Company results" tabIndex={0} sx={{ overflowX: "auto" }}>
          <UiTable sx={(theme) => ({
            minWidth: { xs: 0, md: 760 },
            [theme.breakpoints.down("md")]: {
              display: "block",
              "& thead": { display: "none" },
              "& tbody, & tbody tr, & tbody td": { display: "block" },
              "& tbody tr": { p: 1.5, borderBottom: "1px solid", borderColor: "divider" },
              "& tbody tr:last-of-type": { borderBottom: 0 },
              "& tbody td": { px: 0, py: 0.75, borderBottom: 0 },
              "& td[data-label]::before": {
                content: "attr(data-label)", display: "block", mb: 0.25,
                color: "text.secondary", fontSize: 12, fontWeight: 600,
              },
            },
          })}>
            <UiTableHead>
              <UiTableRow>
                <UiTh>Company</UiTh><UiTh>Location</UiTh><UiTh>Relationship</UiTh><UiTh>Size and revenue</UiTh><UiTh>Actions</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {companies.length === 0 ? (
                <UiTableRow>
                  <UiTd colSpan={5} sx={{ textAlign: "center", py: 4 }}>
                    <UiText color="text.secondary">{loading ? "Loading companies…" : error ? "Companies could not be loaded." : hasFilters ? "No companies match these filters." : "No companies yet."}</UiText>
                  </UiTd>
                </UiTableRow>
              ) : companies.map((company) => {
                const location = [company.city, company.state, company.country].filter(Boolean).join(", ");
                const status = RELATIONSHIP_STATUS_OPTIONS.find(({ value }) => value === company.relationship_status)?.label ?? company.relationship_status;
                const revenue = company.annual_revenue && Number.isFinite(Number(company.annual_revenue))
                  ? currency.format(Number(company.annual_revenue)) : null;
                return (
                  <UiTableRow key={company.id} hover>
                    <UiTd>
                      <Stack direction="row" spacing={1.25} sx={{ alignItems: "flex-start" }}>
                        <Avatar variant="rounded" sx={{ width: 36, height: 36, bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
                          <Building2 size={18} aria-hidden="true" />
                        </Avatar>
                        <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                          <Box component={Link} href={`/crm/companies/${company.id}`} sx={{ fontWeight: 700, "&:hover": { textDecoration: "underline" } }}>
                            {company.name}
                          </Box>
                          {(company.industry || company.gstin) && (
                            <UiText color="text.secondary">{[company.industry, company.gstin && `GSTIN ${company.gstin}`].filter(Boolean).join(" · ")}</UiText>
                          )}
                          {company.website && /^https?:\/\//i.test(company.website) && (
                            <Box component="a" href={company.website} target="_blank" rel="noreferrer"
                              sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, color: "primary.main", fontSize: 12, "&:hover": { textDecoration: "underline" } }}>
                              Website <ExternalLink size={12} aria-hidden="true" />
                            </Box>
                          )}
                        </Box>
                      </Stack>
                    </UiTd>
                    <UiTd data-label="Location">
                      {location ? <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", "& svg": { flexShrink: 0 } }}><MapPin size={14} aria-hidden="true" /><span>{location}</span></Stack> : "—"}
                    </UiTd>
                    <UiTd data-label="Relationship">
                      {status ? <Chip size="small" variant="outlined" color={statusColors[company.relationship_status] ?? "default"} label={status} /> : "—"}
                    </UiTd>
                    <UiTd data-label="Size and revenue">
                      {company.company_size || "—"}
                      {revenue && <UiText color="text.secondary">{revenue} annual revenue</UiText>}
                    </UiTd>
                    <UiTd>
                      <Stack direction="row" spacing={0.5}>
                        <UiButton variant="text" size="small" startIcon={<Edit size={14} />}
                          onClick={() => { setEditingCompany(company); setShowCreateForm(true); }}>Edit</UiButton>
                        <IconButton size="small" aria-label={`More actions for ${company.name}`} aria-haspopup="menu"
                          aria-expanded={menu?.company.id === company.id ? true : undefined}
                          onClick={(event) => setMenu({ anchor: event.currentTarget, company })}>
                          <MoreHorizontal size={18} aria-hidden="true" />
                        </IconButton>
                      </Stack>
                    </UiTd>
                  </UiTableRow>
                );
              })}
            </UiTableBody>
          </UiTable>
        </Box>
        {pageCount > 1 && (
          <Box sx={{ display: "flex", justifyContent: "flex-end", p: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
            <Pagination size="small" count={pageCount} page={filters.page} onChange={(_, page) => handlePageChange(page)} />
          </Box>
        )}
      </Box>

      <Menu anchorEl={menu?.anchor ?? null} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { if (menu) void handleResearch(menu.company); setMenu(null); }}>Research</MenuItem>
        <MenuItem sx={{ color: "error.main" }} onClick={() => { if (menu) void handleArchive(menu.company); setMenu(null); }}>Archive</MenuItem>
      </Menu>
      {showCreateForm && (
        <CompanyDialog key={editingCompany?.id ?? "new"} company={editingCompany} industries={INDUSTRY_OPTIONS}
          statuses={RELATIONSHIP_STATUS_OPTIONS} onSave={editingCompany ? handleUpdate : handleCreate}
          onClose={() => { setShowCreateForm(false); setEditingCompany(null); }} />
      )}
    </Box>
  );
}
