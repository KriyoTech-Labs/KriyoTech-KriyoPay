"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useContext, useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import { ArrowLeft, ArrowUpRight, CalendarPlus } from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import { activitiesApi, companiesApi, contactsApi, leadsApi, opportunitiesApi, type Activity, type ActivityKind, type Company, type Contact, type Opportunity, type OpportunityStage } from "@/lib/crm-api";
import { ContactDialog } from "../contacts/contact-dialog";
import { OpportunityDialog } from "../opportunities/opportunity-dialog";
import styles from "../dashboard.module.css";
import recordStyles from "./record-detail.module.css";

type Kind = "lead" | "company" | "contact" | "opportunity";
type Property = [string, string | number | null | undefined];
type Related = { label: string; href: string };
type Editable = { key: string; label: string; value: string; type?: "email" | "number"; required?: boolean };
type RecordData = {
  title: string;
  status: string;
  properties: Property[];
  notes?: string;
  related: Related[];
  editable: Editable[];
  contact?: Contact;
  opportunity?: Opportunity;
};

const sections = {
  lead: { title: "Leads", path: "/crm/leads" },
  company: { title: "Companies", path: "/crm/companies" },
  contact: { title: "Contacts", path: "/crm/contacts" },
  opportunity: { title: "Opportunities", path: "/crm/opportunities" },
};
const stages: OpportunityStage[] = ["NEW", "DISCOVERY", "REQUIREMENTS", "PROPOSAL", "NEGOTIATION", "WON", "LOST"];
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const display = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, (initial) => initial.toUpperCase());

async function loadRecord(kind: Kind, id: string): Promise<RecordData> {
  if (kind === "lead") {
    const lead = await leadsApi.get(id);
    return {
      title: [lead.first_name, lead.last_name].filter(Boolean).join(" ") || lead.company_name || "Lead",
      status: lead.status,
      properties: [["Email", lead.email], ["Phone", lead.phone], ["Company", lead.company_name], ["Industry", lead.industry], ["Source", lead.source && display(lead.source)], ["Score", lead.ai_score ?? lead.score], ["Owner", lead.owner_name]],
      notes: lead.notes,
      editable: [
        { key: "first_name", label: "First name", value: lead.first_name, required: true },
        { key: "last_name", label: "Last name", value: lead.last_name },
        { key: "email", label: "Email", value: lead.email, type: "email" },
        { key: "phone", label: "Phone", value: lead.phone },
      ],
      related: lead.company ? [{ label: lead.company_name || "Company", href: `/crm/companies/${lead.company}` }] : [],
    };
  }
  if (kind === "company") {
    const company = await companiesApi.get(id);
    const [contacts, opportunities] = await Promise.allSettled([
      contactsApi.list({ company: id, page_size: 5 }),
      opportunitiesApi.list({ company: id, page_size: 5 }),
    ]);
    return {
      title: company.name,
      status: company.relationship_status,
      properties: [["Industry", company.industry], ["Website", company.website], ["Company size", company.company_size], ["Employees", company.employee_count], ["GSTIN", company.gstin], ["Location", [company.city, company.state, company.country].filter(Boolean).join(", ")]],
      notes: company.notes || company.description,
      editable: [
        { key: "name", label: "Company name", value: company.name, required: true },
        { key: "industry", label: "Industry", value: company.industry },
        { key: "city", label: "City", value: company.city },
      ],
      related: [
        ...(contacts.status === "fulfilled" ? contacts.value.results.map((contact) => ({ label: `${contact.first_name} ${contact.last_name}`.trim(), href: `/crm/contacts/${contact.id}` })) : []),
        ...(opportunities.status === "fulfilled" ? opportunities.value.results.map((deal) => ({ label: deal.name, href: `/crm/opportunities/${deal.id}` })) : []),
      ],
    };
  }
  if (kind === "contact") {
    const contact = await contactsApi.get(id);
    const opportunities = await opportunitiesApi.list({ contact: id, page_size: 5 }).catch(() => null);
    return {
      contact,
      title: `${contact.first_name} ${contact.last_name}`.trim(),
      status: contact.is_primary ? "Primary contact" : "",
      properties: [["Email", contact.email], ["Phone", contact.phone], ["Job title", contact.title], ["LinkedIn", contact.linkedin_url]],
      editable: [],
      related: [
        ...(contact.company ? [{ label: contact.company_name || "Company", href: `/crm/companies/${contact.company}` }] : []),
        ...(opportunities?.results.map((deal) => ({ label: deal.name, href: `/crm/opportunities/${deal.id}` })) ?? []),
      ],
    };
  }
  const deal = await opportunitiesApi.get(id);
  return {
    opportunity: deal,
    title: deal.name,
    status: deal.stage,
    properties: [["Value", currency.format(Number(deal.value))], ["Weighted value", currency.format(Number(deal.weighted_value ?? 0))], ["Probability", `${deal.probability}%`], ["Expected close", deal.expected_close], ["Owner", deal.owner_name], ["Service", deal.service_required]],
    notes: deal.description,
    editable: [],
    related: [
      { label: deal.company_name || "Company", href: `/crm/companies/${deal.company}` },
      ...(deal.contact ? [{ label: deal.contact_name || "Contact", href: `/crm/contacts/${deal.contact}` }] : []),
    ],
  };
}

export function CrmRecordDetail({ kind }: { kind: Kind }) {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const access = useContext(WorkspaceAccessContext);
  const writable = Boolean(access && access.workspace_writable !== false && access.role !== "AUDITOR");
  const canSchedule = kind !== "company" && canOpenWorkspacePage("/crm/tasks", access);
  const [loaded, setLoaded] = useState<{ id: string; record: RecordData | null }>();
  const [timeline, setTimeline] = useState<{ id: string; entries: Activity[] | null }>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activityKind, setActivityKind] = useState<ActivityKind>("NOTE");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [edit, setEdit] = useState<Editable[]>();
  const [editingContactId, setEditingContactId] = useState<string>();
  const [editingOpportunityId, setEditingOpportunityId] = useState<string>();
  const [contactCompanies, setContactCompanies] = useState<Company[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const section = sections[kind];
  const record = loaded && loaded.id === id ? loaded.record : undefined;
  const entries = timeline && timeline.id === id ? timeline.entries : undefined;

  useEffect(() => {
    if (!editingContactId) return;
    let active = true;
    companiesApi.list({ page_size: 100 }).then(
      ({ results }) => { if (active) setContactCompanies(results); },
      () => { if (active) setContactCompanies([]); },
    );
    return () => { active = false; };
  }, [editingContactId]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    loadRecord(kind, id).then(
      (record) => { if (active) setLoaded({ id, record }); },
      () => { if (active) setLoaded({ id, record: null }); },
    );
    activitiesApi.list({ [kind]: id, page_size: 25 }).then(
      ({ results }) => { if (active) setTimeline({ id, entries: results }); },
      () => { if (active) setTimeline({ id, entries: null }); },
    );
    return () => { active = false; };
  }, [id, kind, retry]);

  async function update(action: () => Promise<unknown>, errors: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      setRetry((value) => value + 1);
    } catch {
      setError(errors);
    } finally {
      setBusy(false);
    }
  }

  function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update(async () => {
      await activitiesApi.create({ [kind]: id, kind: activityKind, subject: subject.trim(), details: details.trim() });
      setSubject("");
      setDetails("");
    }, "Could not save the activity.");
  }

  function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy) return;
    const values = Object.fromEntries(edit.map(({ key, value }) => [key, value.trim()]));
    void update(async () => {
      const api = { lead: leadsApi, company: companiesApi, contact: contactsApi, opportunity: opportunitiesApi }[kind];
      await api.update(id, values);
      setEdit(undefined);
    }, "Could not save the record.");
  }

  return (
    <main className={styles.dashboard}>
      <Link href={section.path} className={styles.textLink}><ArrowLeft size={15} />{section.title}</Link>
      {record === undefined && <p className={styles.message}>Loading record…</p>}
      {record === null && <Alert severity="error">Could not open this record in the current workspace.</Alert>}
      {record && (
        <>
          <header className={styles.heading}>
            <div className={recordStyles.title}><h1>{record.title}</h1>{record.status && <Chip size="small" label={display(record.status)} />}</div>
            <div className={styles.actions}>
              {writable && <Button disabled={busy} onClick={() => {
                setError("");
                if (record.contact) setEditingContactId(record.contact.id);
                else if (record.opportunity) setEditingOpportunityId(record.opportunity.id);
                else setEdit(record.editable);
              }}>Edit details</Button>}
              {writable && kind === "opportunity" && <Button color="error" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete deal</Button>}
              {writable && kind === "lead" && record.status === "QUALIFIED" && <Button variant="contained" disabled={busy} onClick={() => void update(() => leadsApi.convert(id), "Could not convert this lead.")}>Convert lead</Button>}
              {writable && kind === "opportunity" && <TextField size="small" label="Deal stage" select value={record.status} disabled={busy} onChange={(event) => void update(() => opportunitiesApi.changeStage(id, event.target.value as OpportunityStage), "Could not change the deal stage.")}>{stages.map((stage) => <MenuItem key={stage} value={stage}>{display(stage)}</MenuItem>)}</TextField>}
              {writable && canSchedule && (
                <Button component={Link} href={`/crm/tasks?new=1&${kind}=${encodeURIComponent(id)}`} startIcon={<CalendarPlus size={16} />} variant="outlined">Schedule follow-up</Button>
              )}
            </div>
          </header>
          {error && <Alert severity="error">{error}</Alert>}
          <div className={recordStyles.columns}>
            <section className={styles.panel} aria-label="Record properties">
              <header className={styles.panelHeader}><h2>Details</h2></header>
              <dl className={recordStyles.properties}>
                {record.properties.filter(([, value]) => value != null && value !== "").map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
              {record.notes && <p className={recordStyles.notes}>{record.notes}</p>}
            </section>
            <section className={styles.panel}>
              <header className={styles.panelHeader}><h2>Activity timeline</h2></header>
              {writable && (
                <Box component="form" onSubmit={saveActivity} sx={{ display: "grid", gap: 1.25, my: 2 }}>
                  <TextField size="small" label="Activity type" select value={activityKind} onChange={(event) => setActivityKind(event.target.value as ActivityKind)}>
                    <MenuItem value="NOTE">Note</MenuItem><MenuItem value="CALL_MADE">Logged call</MenuItem><MenuItem value="MEETING_HELD">Meeting held</MenuItem>
                  </TextField>
                  <TextField size="small" label="Subject" required value={subject} onChange={(event) => setSubject(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
                  <TextField size="small" label="Details" multiline minRows={2} value={details} onChange={(event) => setDetails(event.target.value)} />
                  <Button type="submit" variant="contained" disabled={busy || !subject.trim()} sx={{ justifySelf: "start" }}>Log activity</Button>
                </Box>
              )}
              {entries?.length ? (
                <ul className={styles.activityList}>
                  {entries.map((entry) => <li key={entry.id}><div><strong>{entry.subject}</strong><span>{display(entry.kind)}</span>{entry.details && <p className={recordStyles.notes}>{entry.details}</p>}</div><time dateTime={entry.created_at}>{date.format(new Date(entry.created_at))}</time></li>)}
                </ul>
              ) : <p className={styles.message}>{entries === undefined ? "Loading activity…" : entries === null ? "Could not load activity." : "No activity logged for this record."}</p>}
            </section>
            <section className={styles.panel}>
              <header className={styles.panelHeader}><h2>Related records</h2></header>
              <div className={styles.shortcutList}>
                {record.related.filter(({ href }) => canOpenWorkspacePage(href, access)).map(({ href, label }) => <Link className={recordStyles.related} key={href} href={href}>{label}<ArrowUpRight size={15} aria-hidden="true" /></Link>)}
              </div>
              {!record.related.length && <p className={styles.message}>No related records.</p>}
            </section>
          </div>
        </>
      )}
      {record?.contact && editingContactId === record.contact.id && (
        <ContactDialog key={editingContactId} contact={record.contact} companies={contactCompanies}
          onClose={() => setEditingContactId(undefined)} onSave={async (data) => {
            await contactsApi.update(id, data);
            setEditingContactId(undefined);
            setRetry((value) => value + 1);
          }} />
      )}
      {record?.opportunity && editingOpportunityId === record.opportunity.id && (
        <OpportunityDialog key={editingOpportunityId} deal={record.opportunity} onClose={() => setEditingOpportunityId(undefined)}
          onSaved={() => { setEditingOpportunityId(undefined); setRetry((value) => value + 1); }} />
      )}
      <Dialog open={Boolean(edit)} onClose={() => { if (!busy) setEdit(undefined); }} fullWidth maxWidth="xs">
        {edit && <Box component="form" onSubmit={saveRecord}>
          <DialogTitle>Edit details</DialogTitle>
          <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
            {error && <Alert severity="error">{error}</Alert>}
            {edit.map((field, index) => <TextField key={field.key} label={field.label} type={field.type} required={field.required} value={field.value ?? ""}
              slotProps={field.type === "number" ? { htmlInput: { min: 0, step: 0.01 } } : undefined}
              onChange={(event) => setEdit(edit.map((item, position) => position === index ? { ...item, value: event.target.value } : item))} />)}
          </DialogContent>
          <DialogActions><Button disabled={busy} onClick={() => setEdit(undefined)}>Cancel</Button><Button type="submit" variant="contained" disabled={busy}>Save details</Button></DialogActions>
        </Box>}
      </Dialog>
      <Dialog open={confirmDelete} onClose={() => { if (!busy) setConfirmDelete(false); }}>
        <DialogTitle>Delete this deal?</DialogTitle>
        <DialogContent>{error && <Alert severity="error">{error}</Alert>}This removes the deal from the pipeline.</DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button color="error" disabled={busy} onClick={() => void update(async () => {
            await opportunitiesApi.delete(id);
            setConfirmDelete(false);
            router.push(section.path);
          }, "Could not delete the deal.")}>Delete deal</Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}
