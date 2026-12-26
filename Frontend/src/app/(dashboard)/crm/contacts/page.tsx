"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Avatar, Box, Chip, Pagination, Stack } from "@mui/material";
import { Edit, ExternalLink, Mail, Phone, Plus, Trash2, UsersRound } from "lucide-react";
import {
  UiAlert, UiButton, UiH1, UiInput, UiSelect, UiTable, UiTableBody,
  UiTableHead, UiTableRow, UiTd, UiText, UiTh,
} from "@/components/product-ui";
import { companiesApi, contactsApi, type Company, type Contact, type ContactCreate } from "@/lib/crm-api";
import { format } from "date-fns";
import { ContactDialog } from "./contact-dialog";

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    company: '',
    page: 1,
    page_size: 25,
  });
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const requestVersion = useRef(0);

  const fetchContacts = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const res = await contactsApi.list(filters);
      if (version !== requestVersion.current) return;
      setContacts(res.results);
      setTotalCount(res.count);
    } catch (e) {
      if (version === requestVersion.current) setError(e instanceof Error ? e.message : 'Failed to load contacts');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [filters]);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await companiesApi.list({ page_size: 100 });
      setCompanies(res.results);
    } catch (e) {
      console.error('Failed to load companies:', e);
    }
  }, []);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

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

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setFilters(prev => ({ ...prev, page }));
  };

  const handleCreate = async (data: ContactCreate) => {
    await contactsApi.create(data);
    setShowCreateForm(false);
    fetchContacts();
  };

  const handleUpdate = async (data: Partial<ContactCreate>) => {
    if (!editingContact) return;
    await contactsApi.update(editingContact.id, data);
    setShowCreateForm(false);
    setEditingContact(null);
    fetchContacts();
  };

  const handleDelete = async (contact: Contact) => {
    if (!window.confirm(`Delete ${contact.first_name} ${contact.last_name}?`)) return;
    try {
      await contactsApi.delete(contact.id);
      fetchContacts();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete this contact.');
    }
  };

  const hasFilters = Boolean(filters.search || filters.company);
  const pageCount = Math.ceil(totalCount / filters.page_size);

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
            <UsersRound size={21} aria-hidden="true" />
          </Avatar>
          <Box>
            <UiH1>Contacts</UiH1>
            <UiText color="text.secondary">Find people and manage their company relationships.</UiText>
          </Box>
        </Stack>
        <UiButton variant="contained" startIcon={<Plus size={16} />}
          onClick={() => { setEditingContact(null); setShowCreateForm(true); }}>
          Add Contact
        </UiButton>
      </Box>

      {error && <UiAlert className="rose" sx={{ mb: 2 }}>{error}</UiAlert>}

      <Box component="section" aria-labelledby="contact-directory-title"
        sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "background.paper", minWidth: 0 }}>
        <Box sx={{ p: 2, borderBottom: "1px solid", borderColor: "divider" }}>
          <Box component="h2" id="contact-directory-title" sx={{ m: 0, fontSize: 16, fontWeight: 700 }}>Contact directory</Box>
          <UiText color="text.secondary" role="status">
            {loading ? "Loading contacts…" : `${totalCount} ${hasFilters ? "matching " : ""}contact${totalCount === 1 ? "" : "s"}`}
          </UiText>
          <Box sx={{
            display: "grid", alignItems: "end", gap: 1.5, mt: 1.75,
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 360px) minmax(0, 230px) auto" },
            "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
            "& .MuiFormControl-root": { width: "100%" },
          }}>
            <Box>
              <label htmlFor="contact-directory-search">Search contacts</label>
              <UiInput id="contact-directory-search" type="search" placeholder="Name, email or job title"
                value={filters.search} onChange={(event) => handleFilterChange("search", event.target.value)} />
            </Box>
            <Box>
              <label htmlFor="contact-directory-organization">Company</label>
              <UiSelect id="contact-directory-organization" value={filters.company}
                options={[{ value: "", label: "All companies" }, ...companies.map(({ id, name }) => ({ value: id, label: name }))]}
                onChange={(event) => handleFilterChange("company", event.target.value)} />
            </Box>
            {hasFilters && <Box><UiButton variant="text" onClick={() => setFilters({ ...filters, search: "", company: "", page: 1 })}>Clear filters</UiButton></Box>}
          </Box>
        </Box>

        <Box role="region" aria-label="Contact results" tabIndex={0} sx={{ overflowX: "auto" }}>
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
                <UiTh>Contact</UiTh><UiTh>Company</UiTh><UiTh>Contact channels</UiTh><UiTh>Last contacted</UiTh><UiTh>Actions</UiTh>
              </UiTableRow>
            </UiTableHead>
            <UiTableBody>
              {contacts.length === 0 ? (
                <UiTableRow>
                  <UiTd colSpan={5} sx={{ textAlign: "center", py: 4 }}>
                    <UiText color="text.secondary">{loading ? "Loading contacts…" : error ? "Contacts could not be loaded." : hasFilters ? "No contacts match these filters." : "No contacts yet."}</UiText>
                  </UiTd>
                </UiTableRow>
              ) : contacts.map((contact) => {
                const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ");
                const initials = [contact.first_name, contact.last_name].map((part) => part?.[0]).join("").toUpperCase();
                return (
                  <UiTableRow key={contact.id} hover>
                    <UiTd>
                      <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
                        <Avatar sx={{ width: 36, height: 36, fontSize: 13, fontWeight: 700, bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
                          {initials}
                        </Avatar>
                        <Box>
                          <Box component={Link} href={`/crm/contacts/${contact.id}`} sx={{ fontWeight: 700, "&:hover": { textDecoration: "underline" } }}>{name}</Box>
                          {contact.title && <UiText color="text.secondary">{contact.title}</UiText>}
                        </Box>
                      </Stack>
                    </UiTd>
                    <UiTd data-label="Company">
                      {contact.company_name || "—"}
                      {(contact.is_primary || contact.decision_maker) && (
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                          {contact.is_primary && <Chip size="small" label="Primary" color="success" variant="outlined" />}
                          {contact.decision_maker && <Chip size="small" label="Decision maker" variant="outlined" />}
                        </Box>
                      )}
                    </UiTd>
                    <UiTd data-label="Contact channels">
                      <Box sx={{ display: "grid", gap: 0.5, "& a": { display: "flex", alignItems: "center", gap: 0.75, overflowWrap: "anywhere", "&:hover": { textDecoration: "underline" } }, "& svg": { flexShrink: 0 } }}>
                        {contact.email && <a href={`mailto:${contact.email}`}><Mail size={14} aria-hidden="true" />{contact.email}</a>}
                        {contact.phone && <a href={`tel:${contact.phone}`}><Phone size={14} aria-hidden="true" />{contact.phone}</a>}
                        {contact.linkedin_url && /^https?:\/\//i.test(contact.linkedin_url) && <a href={contact.linkedin_url} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden="true" />LinkedIn</a>}
                        {!contact.email && !contact.phone && !contact.linkedin_url && "—"}
                      </Box>
                    </UiTd>
                    <UiTd data-label="Last contacted" sx={{ whiteSpace: "nowrap" }}>
                      {contact.last_contacted_at ? format(new Date(contact.last_contacted_at), "MMM d, yyyy") : "—"}
                    </UiTd>
                    <UiTd>
                      <Stack direction="row" spacing={0.5}>
                        <UiButton size="small" variant="text" startIcon={<Edit size={14} />} aria-label={`Edit ${name}`}
                          onClick={() => { setEditingContact(contact); setShowCreateForm(true); }}>Edit</UiButton>
                        <UiButton size="small" variant="text" color="error" startIcon={<Trash2 size={14} />} aria-label={`Delete ${name}`}
                          onClick={() => void handleDelete(contact)}>Delete</UiButton>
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
      {showCreateForm && (
        <ContactDialog key={editingContact?.id ?? "new"} contact={editingContact} companies={companies}
          onSave={editingContact ? handleUpdate : handleCreate}
          onClose={() => { setShowCreateForm(false); setEditingContact(null); }} />
      )}
    </Box>
  );
}
