"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Filter, Search, User, Mail, Phone, Building2, MoreVertical, TrendingUp, Edit, Trash2, MessageSquare } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiSelect, UiBadge,
  UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd,
  UiAlert, UiSkeleton, UiModal, UiH3, UiForm, UiInput as FormInput,
  UiTextarea, UiSelect as FormSelect,
} from "@/components/product-ui";
import { contactsApi, companiesApi, Contact, ContactCreate, Company } from "@/lib/crm-api";
import { format } from "date-fns";

const TITLE_OPTIONS = [
  'CEO', 'CTO', 'CFO', 'COO', 'President', 'Vice President', 'Director',
  'Manager', 'Head of', 'Lead', 'Senior', 'Junior', 'Executive', 'Other',
];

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
  const [showFilters, setShowFilters] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const fetchContacts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await contactsApi.list(filters);
      setContacts(res.results);
      setTotalCount(res.count);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await companiesApi.list({ page_size: 500, archived: false });
      setCompanies(res.results);
    } catch (e) {
      console.error('Failed to load companies:', e);
    }
  }, []);

  useEffect(() => {
    fetchContacts();
    fetchCompanies();
  }, [fetchContacts, fetchCompanies]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value || undefined, page: 1 }));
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
    setEditingContact(null);
    fetchContacts();
  };

  const handleDelete = async (contact: Contact) => {
    if (!window.confirm(`Delete ${contact.first_name} ${contact.last_name}?`)) return;
    await contactsApi.delete(contact.id);
    fetchContacts();
  };

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiH1>Contacts</UiH1>
          <UiText variant="body1" color="text.secondary">
            Manage your contacts and decision makers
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
            onClick={() => { setEditingContact(null); setShowCreateForm(true); }}
          >
            Add Contact
          </UiButton>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Quick Filters */}
      {showFilters && (
        <UiBox sx={{ p: 3, mb: 4, border: '1px solid', borderColor: 'divider', borderRadius: 2, bg: 'background.default' }}>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 2, mb: 2 }}>
            <UiSelect
              label="Company"
              placeholder="All Companies"
              value={filters.company || ''}
              onChange={(e) => handleFilterChange('company', e.target.value)}
              options={companies.map(c => ({ value: c.id, label: c.name }))}
            />
            <UiInput
              label="Search"
              placeholder="Name, email, title..."
              value={filters.search || ''}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              startIcon={<Search size={16} />}
            />
          </UiBox>
          <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <UiButton variant="outlined" onClick={() => setFilters({ page: 1, page_size: 25 })}>
              Clear All
            </UiButton>
          </UiBox>
        </UiBox>
      )}

      {/* Results Summary */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <UiText variant="body2" color="text.secondary">
          Showing {contacts.length} of {totalCount} contact{totalCount !== 1 ? 's' : ''}
        </UiText>
      </UiBox>

      {/* Contacts Table */}
      <UiBox sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <UiTable sx={{ minWidth: '100%' }}>
          <UiTableHead>
            <UiTableRow>
              <UiTh style={{ width: '20%' }}>Contact</UiTh>
              <UiTh style={{ width: '15%' }}>Title</UiTh>
              <UiTh style={{ width: '15%' }}>Company</UiTh>
              <UiTh style={{ width: '15%' }}>Email</UiTh>
              <UiTh style={{ width: '10%' }}>Phone</UiTh>
              <UiTh style={{ width: '10%' }}>Role</UiTh>
              <UiTh style={{ width: '10%' }}>Last Contacted</UiTh>
              <UiTh style={{ width: '5%' }}>Actions</UiTh>
            </UiTableRow>
          </UiTableHead>
          <UiTableBody>
            {loading ? (
              <UiTableRow>
                <UiTd colSpan={8} style={{ textAlign: 'center', py: 4 }}>
                  <UiText color="text.secondary">Loading contacts…</UiText>
                </UiTd>
              </UiTableRow>
            ) : contacts.length === 0 ? (
              <UiTableRow>
                <UiTd colSpan={8} style={{ textAlign: 'center', py: 4 }}>
                  <UiText color="text.secondary">No contacts found</UiText>
                </UiTd>
              </UiTableRow>
            ) : (
              contacts.map(contact => (
                <UiTableRow key={contact.id} hover>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <User size={20} color="primary.main" />
                      <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                        <UiText variant="body2" weight="medium">
                          {contact.first_name} {contact.last_name}
                        </UiText>
                        {contact.linkedin_url && (
                          <UiButton
                            variant="text"
                            size="small"
                            startIcon={<MessageSquare size={12} />}
                            onClick={(e) => { e.stopPropagation(); window.open(contact.linkedin_url, '_blank'); }}
                          >
                            LinkedIn
                          </UiButton>
                        )}
                      </UiBox>
                    </UiBox>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2">{contact.title || '—'}</UiText>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Building2 size={16} color="text.secondary" />
                      <UiText variant="body2">{contact.company_name || '—'}</UiText>
                      {contact.is_primary && (
                        <UiBadge variant="success" size="small">Primary</UiBadge>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {contact.email && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <Mail size={14} color="text.secondary" />
                          <UiText variant="body2">{contact.email}</UiText>
                        </UiBox>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {contact.phone && (
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <Phone size={14} color="text.secondary" />
                          <UiText variant="body2">{contact.phone}</UiText>
                        </UiBox>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', gap: 0.5 }}>
                      {contact.decision_maker && (
                        <UiBadge variant="success" size="small">
                          <TrendingUp size={10} sx={{ mr: 0.5 }} />
                          Decision Maker
                        </UiBadge>
                      )}
                    </UiBox>
                  </UiTd>
                  <UiTd>
                    <UiText variant="body2" color="text.secondary">
                      {contact.last_contacted_at ? format(new Date(contact.last_contacted_at), 'MMM d, yyyy') : '—'}
                    </UiText>
                  </UiTd>
                  <UiTd>
                    <UiBox sx={{ display: 'flex', gap: 1 }}>
                      <UiButton
                        variant="text"
                        size="small"
                        startIcon={<Edit size={14} />}
                        onClick={(e) => { e.stopPropagation(); setEditingContact(contact); setShowCreateForm(true); }}
                      >
                        Edit
                      </UiButton>
                      <UiButton
                        variant="text"
                        size="small"
                        color="error"
                        startIcon={<Trash2 size={14} />}
                        onClick={(e) => { e.stopPropagation(); handleDelete(contact); }}
                      >
                        Delete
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
      {(showCreateForm || editingContact) && (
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
          onClick={(e) => { if (e.target === e.currentTarget) { setShowCreateForm(false); setEditingContact(null); } }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 600, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiForm onSubmit={editingContact ? handleUpdate : handleCreate}>
              <UiH3>{editingContact ? 'Edit Contact' : 'New Contact'}</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 2, mb: 2 }}>
                <UiBox>
                  <FormSelect
                    label="Company *"
                    placeholder="Select company"
                    value={editingContact?.company || ''}
                    onChange={(e) => { /* handled by form */ }}
                    options={companies.map(c => ({ value: c.id, label: c.name }))}
                    required
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="First Name *"
                    placeholder="John"
                    value={editingContact?.first_name || ''}
                    onChange={(e) => { /* handled by form */ }}
                    required
                    autoFocus
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="Last Name"
                    placeholder="Doe"
                    value={editingContact?.last_name || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Title"
                    placeholder="Select title"
                    value={editingContact?.title || ''}
                    onChange={(e) => { /* handled by form */ }}
                    options={TITLE_OPTIONS.map(t => ({ value: t, label: t }))}
                    allowCustom
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="email"
                    label="Email"
                    placeholder="john@acme.com"
                    value={editingContact?.email || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="Phone"
                    placeholder="+1 234 567 8900"
                    value={editingContact?.phone || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="url"
                    label="LinkedIn URL"
                    placeholder="https://linkedin.com/in/johndoe"
                    value={editingContact?.linkedin_url || ''}
                    onChange={(e) => { /* handled by form */ }}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Decision Maker"
                    value={editingContact?.decision_maker ? 'true' : 'false'}
                    onChange={(e) => { /* handled by form */ }}
                    options={[
                      { value: 'false', label: 'No' },
                      { value: 'true', label: 'Yes' },
                    ]}
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Primary Contact"
                    value={editingContact?.is_primary ? 'true' : 'false'}
                    onChange={(e) => { /* handled by form */ }}
                    options={[
                      { value: 'false', label: 'No' },
                      { value: 'true', label: 'Yes' },
                    ]}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Contact Preferences (JSON)"
                    placeholder='{"email": true, "phone": false, "whatsapp": true}'
                    value={editingContact?.contact_preferences ? JSON.stringify(editingContact.contact_preferences, null, 2) : ''}
                    onChange={(e) => { /* handled by form */ }}
                    rows={3}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Notes"
                    placeholder="Notes about this contact..."
                    value={editingContact?.notes || ''}
                    onChange={(e) => { /* handled by form */ }}
                    rows={3}
                  />
                </UiBox>
              </UiBox>
              <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <UiButton type="button" variant="outlined" onClick={() => { setShowCreateForm(false); setEditingContact(null); }}>
                  Cancel
                </UiButton>
                <UiButton type="submit" variant="contained">
                  {editingContact ? 'Update Contact' : 'Create Contact'}
                </UiButton>
              </UiBox>
            </UiForm>
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}