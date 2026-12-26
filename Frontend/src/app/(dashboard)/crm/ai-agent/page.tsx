"use client";

import { useEffect, useState, useRef } from "react";
import { Alert, Autocomplete, Avatar, Box, Button, Chip, CircularProgress, IconButton, Paper, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import { Bot, Building2, Copy, ExternalLink, History, MessageSquare, Search, Send, UsersRound } from "lucide-react";
import Link from "next/link";
import { UiH1, UiInput, UiTextarea } from "@/components/product-ui";
import { apiFetch } from "@/lib/api";
import { companiesApi, type Company } from "@/lib/crm-api";
import { format, formatDistanceToNow } from "date-fns";

const tabs = [
  { id: "chat", label: "Assistant", icon: MessageSquare },
  { id: "discovery", label: "Imported leads", icon: UsersRound },
  { id: "research", label: "Company research", icon: Building2 },
  { id: "history", label: "Run history", icon: History },
] as const;
const prompts = ["Show my qualified leads", "What deals are closing this month?", "Draft a follow-up email for Acme Corp"];
const panel = { minWidth: 0, borderRadius: 2, overflow: "hidden" };
const panelHeader = { px: { xs: 2, sm: 2.5 }, py: 1.5, borderBottom: "1px solid", borderColor: "divider" };
const panelBody = { p: { xs: 2, sm: 2.5 }, minWidth: 0, overflowWrap: "anywhere" };
const split = { display: "grid", alignItems: "start", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(260px, 320px) minmax(0, 1fr)" } };
const fieldStyle = {
  "& label": { display: "block", mb: 0.5, fontSize: 13, fontWeight: 600 },
  "& .MuiFormControl-root": { width: "100%" },
};
const emptyCriteria = { industry: "", location: "", business_type: "", company_size: "", target_profile: "", services_offered: "", keywords: "", max_results: 50 };

function isWebLink(url: string) {
  return /^https?:\/\//i.test(url);
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  sources?: Array<{ title: string; href: string; snippet: string }>;
  toolCalls?: Array<{ name: string; args: unknown; result: unknown }>;
}

interface DiscoveryCriteria {
  industry: string;
  location: string;
  business_type: string;
  company_size: string;
  target_profile: string;
  services_offered: string;
  keywords: string;
  max_results: number | "";
}

export default function AIAgentPage() {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]['id']>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const transcript = useRef<HTMLDivElement>(null);
  const [copyStatus, setCopyStatus] = useState('');

  // Discovery state
  const [discoveryCriteria, setDiscoveryCriteria] = useState<DiscoveryCriteria>(emptyCriteria);
  const [searched, setSearched] = useState(false);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryResults, setDiscoveryResults] = useState<Array<{
    id?: string;
    first_name: string;
    last_name: string;
    company_name: string;
    email: string;
    phone: string;
    industry: string;
    city: string;
    state: string;
    confidence_score?: number;
    source_urls?: string[];
  }>>([]);
  const [discoveryError, setDiscoveryError] = useState('');

  // Research state
  const [researchCompany, setResearchCompany] = useState<Company | null>(null);
  const [researchCompanies, setResearchCompanies] = useState<Company[]>([]);
  const [companyQuery, setCompanyQuery] = useState("");
  const [researchSubject, setResearchSubject] = useState<Company | null>(null);
  const [researchLoading, setResearchLoading] = useState(false);
  const [companyLookupError, setCompanyLookupError] = useState(false);
  const [researchResult, setResearchResult] = useState<{
    summary: string;
    industry_classification: string;
    potential_needs: string[];
    evidence_urls: string[];
    verified_facts: Record<string, unknown>;
    ai_hypotheses: Record<string, unknown>;
  } | null>(null);
  const [researchError, setResearchError] = useState('');

  useEffect(() => {
    if (activeTab !== "research") return;
    let active = true;
    const timer = window.setTimeout(() => {
      companiesApi.list({ search: companyQuery, page_size: 20 }).then(
        ({ results }) => { if (active) { setResearchCompanies(results); setCompanyLookupError(false); } },
        () => { if (active) { setResearchCompanies([]); setCompanyLookupError(true); } },
      );
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [activeTab, companyQuery]);

  // History state
  const [executions, setExecutions] = useState<Array<{
    id: string;
    type: string;
    status: string;
    input_params: Record<string, unknown>;
    output_summary: Record<string, unknown>;
    leads_created: number;
    companies_researched: number;
    leads_scored: number;
    emails_generated: number;
    started_at: string;
    completed_at: string | null;
  }>>([]);

  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    if (activeTab === "chat" && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, loading, activeTab]);

  useEffect(() => {
    if (activeTab !== "history") return;
    let active = true;
    setHistoryLoading(true);
    setHistoryError("");
    apiFetch("/sales/agent/executions").then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) setExecutions(data.results || data);
    }).catch(() => {
      if (active) setHistoryError("Could not load run history.");
    }).finally(() => {
      if (active) setHistoryLoading(false);
    });
    return () => { active = false; };
  }, [activeTab, historyRefresh]);

  const sendMessage = async (text = input) => {
    const userMessage = text.trim();
    if (!userMessage || loading) return;
    setInput('');
    setLoading(true);
    setError('');
    setCopyStatus('');

    const newUserMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: userMessage,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, newUserMessage]);

    try {
      const response = await apiFetch('/sales/ai/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: [
            ...messages.slice(-6).map(({ role, content }) => ({ role, content })),
            { role: 'user', content: userMessage },
          ],
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || 'Failed to get response');
      }

      const data = await response.json();

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.answer,
        timestamp: new Date(),
        sources: data.sources,
        toolCalls: data.tool_calls,
      };
      setMessages(prev => [...prev, assistantMessage]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send message');
      setMessages((previous) => previous.filter(({ id }) => id !== newUserMessage.id));
      setInput((draft) => draft || userMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleDiscovery = async () => {
    if (discoveryLoading) return;
    if (!discoveryCriteria.industry.trim() && !discoveryCriteria.location.trim()) {
      setDiscoveryError('Please provide at least industry or location');
      return;
    }
    const maximum = Number(discoveryCriteria.max_results);
    if (!Number.isInteger(maximum) || maximum < 1 || maximum > 100) {
      setDiscoveryError('Enter a maximum between 1 and 100.');
      return;
    }
    const keywords = discoveryCriteria.keywords.split(',').map((word) => word.trim()).filter(Boolean);
    if (keywords.length > 10 || keywords.some((word) => word.length > 100)) {
      setDiscoveryError('Enter up to 10 keywords, with at most 100 characters each.');
      return;
    }
    setSearched(true);
    setDiscoveryLoading(true);
    setDiscoveryError('');
    setDiscoveryResults([]);

    try {
      const res = await apiFetch('/sales/ai/discover', {
        method: 'POST',
        body: JSON.stringify({ ...discoveryCriteria, industry: discoveryCriteria.industry.trim(), location: discoveryCriteria.location.trim(), keywords, max_results: maximum }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Lead search failed.');
      setDiscoveryResults(data.leads || data.results || []);
    } catch (e) {
      setDiscoveryError(e instanceof Error ? e.message : 'Discovery failed');
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const handleResearch = async () => {
    if (researchLoading) return;
    if (!researchCompany) {
      setResearchError('Choose a company.');
      return;
    }
    setResearchLoading(true);
    setResearchError('');
    setResearchResult(null);
    setResearchSubject(researchCompany);

    try {
      const res = await apiFetch(`/sales/ai/research/${researchCompany.id}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Company research failed.');
      setResearchResult(data);
    } catch (e) {
      setResearchError(e instanceof Error ? e.message : 'Research failed');
    } finally {
      setResearchLoading(false);
    }
  };


  async function copyReply(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Response copied.");
    } catch {
      setCopyStatus("Could not copy the response.");
    }
  }

  return (
    <Box component="main" sx={{ width: "100%", minWidth: 0, px: { xs: 2, md: 3 }, py: 3 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 2.5 }}>
        <Avatar variant="rounded" sx={{ bgcolor: "var(--brand-selected, #f1f8f4)", color: "primary.main" }}>
          <Bot size={21} aria-hidden="true" />
        </Avatar>
        <Box>
          <UiH1>AI Sales Agent</UiH1>
          <Typography variant="body2" color="text.secondary">Ask about your CRM, review imported leads, and research companies.</Typography>
        </Box>
      </Stack>
      <Paper variant="outlined" sx={{ ...panel, mb: 2 }}>
        <Tabs value={activeTab} onChange={(_, value: (typeof tabs)[number]["id"]) => setActiveTab(value)}
          variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Sales agent tools"
          sx={{ minHeight: 48, "& .MuiTab-root": { minHeight: 48, textTransform: "none" } }}>
          {tabs.map(({ id, label, icon: Icon }) => (
            <Tab key={id} value={id} id={`sales-agent-tab-${id}`} aria-controls={`sales-agent-panel-${id}`}
              label={label} icon={<Icon size={16} aria-hidden="true" />} iconPosition="start" />
          ))}
        </Tabs>
      </Paper>

      <Box role="tabpanel" id={`sales-agent-panel-${activeTab}`} aria-labelledby={`sales-agent-tab-${activeTab}`} sx={{ minWidth: 0 }}>
        {activeTab === "chat" && (
          <Paper variant="outlined" sx={panel}>
            <Box sx={panelHeader}>
              <Typography component="h2" variant="subtitle1">CRM assistant</Typography>
              <Typography variant="body2" color="text.secondary">Ask a question or draft a sales follow-up.</Typography>
            </Box>
            <Box ref={transcript} role="log" aria-label="Conversation" sx={{
              ...panelBody, minHeight: { xs: 230, sm: 300 }, maxHeight: { xs: "48dvh", sm: "60dvh" },
              overflowY: "auto", bgcolor: "background.default",
            }}>
              {messages.length === 0 ? (
                <Box sx={{ maxWidth: 680, mx: "auto", py: { xs: 1, sm: 2 } }}>
                  <Typography component="h3" variant="subtitle2" sx={{ mb: 1 }}>Try a prompt</Typography>
                  <Stack spacing={1}>
                    {prompts.map((prompt) => <Button key={prompt} variant="outlined" disabled={loading}
                      onClick={() => void sendMessage(prompt)} sx={{ justifyContent: "space-between", textAlign: "left", bgcolor: "background.paper" }}
                      endIcon={<Send size={14} aria-hidden="true" />}>{prompt}</Button>)}
                  </Stack>
                </Box>
              ) : (
                <Stack spacing={2} sx={{ maxWidth: 940, mx: "auto" }}>
                  {messages.map((message) => (
                    <Box key={message.id} sx={{
                      minWidth: 0, maxWidth: { xs: "100%", sm: message.role === "user" ? "75%" : "90%" },
                      alignSelf: message.role === "user" ? "flex-end" : "flex-start", p: 1.5,
                      bgcolor: message.role === "user" ? "var(--brand-selected, #f1f8f4)" : "background.paper",
                      border: "1px solid", borderColor: "divider", borderRadius: 2,
                    }}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.75 }}>
                        <Typography variant="subtitle2">{message.role === "user" ? "You" : "Sales agent"}</Typography>
                        <Typography variant="caption" color="text.secondary">{formatDistanceToNow(message.timestamp, { addSuffix: true })}</Typography>
                        {message.role === "assistant" && <IconButton size="small" aria-label="Copy response" onClick={() => void copyReply(message.content)}><Copy size={14} aria-hidden="true" /></IconButton>}
                      </Stack>
                      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{message.content}</Typography>
                      {Boolean(message.sources?.some(({ href }) => isWebLink(href))) && (
                        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", mt: 1 }}>
                          {message.sources?.filter(({ href }) => isWebLink(href)).map((source, index) => (
                            <Button key={`${source.href}-${index}`} href={source.href} target="_blank" rel="noreferrer" size="small"
                              endIcon={<ExternalLink size={13} aria-hidden="true" />}>{source.title || `Source ${index + 1}`}</Button>
                          ))}
                        </Stack>
                      )}
                      {!!message.toolCalls?.length && <Box component="details" sx={{ mt: 1, fontSize: 13 }}>
                        <summary>Tools used</summary>
                        <Box component="ul" sx={{ m: 0, pl: 2.5, overflowWrap: "anywhere" }}>
                          {message.toolCalls.map((tool, index) => <li key={index}>{tool.name} <code>{JSON.stringify(tool.args)}</code></li>)}
                        </Box>
                      </Box>}
                    </Box>
                  ))}
                </Stack>
              )}
              {loading && <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Preparing a response…</Typography>}
            </Box>
            <Box component="form" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }} sx={{ ...panelBody, borderTop: "1px solid", borderColor: "divider" }}>
              {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
              <Box sx={{ display: "flex", alignItems: "flex-end", gap: 1, "& .MuiFormControl-root": { flex: 1, minWidth: 0 } }}>
                <UiTextarea aria-label="Message" rows={2} value={input} placeholder="Ask about leads, accounts, or deals"
                  onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void sendMessage();
                    }
                  }} />
                <Button type="submit" variant="contained" startIcon={<Send size={16} aria-hidden="true" />} disabled={!input.trim() || loading}>Send</Button>
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" }, mt: 0.75 }}>Enter to send · Shift+Enter for a new line</Typography>
              {copyStatus && <Typography role="status" variant="caption">{copyStatus}</Typography>}
            </Box>
          </Paper>
        )}

        {activeTab === "discovery" && (
          <Box sx={split}>
            <Paper variant="outlined" sx={panel}>
              <Box sx={panelHeader}>
                <Typography component="h2" variant="subtitle1">Lead filters</Typography>
                <Typography variant="body2" color="text.secondary">Enter an industry or location to search imported leads.</Typography>
              </Box>
              <Box component="form" onSubmit={(event) => { event.preventDefault(); void handleDiscovery(); }} sx={{ ...panelBody, ...fieldStyle, display: "grid", gap: 1.5 }}>
                {([{ key: "industry", label: "Industry", placeholder: "Manufacturing" },
                  { key: "location", label: "Location", placeholder: "Pune, Maharashtra" },
                  { key: "business_type", label: "Business type", placeholder: "Distributor" },
                  { key: "keywords", label: "Keywords", placeholder: "Freight, warehousing" }] as const).map(({ key, label, placeholder }) => (
                  <Box key={key}>
                    <label htmlFor={`agent-discovery-${key}`}>{label}</label>
                    <UiInput id={`agent-discovery-${key}`} value={discoveryCriteria[key]} placeholder={placeholder}
                      onChange={(event) => setDiscoveryCriteria((current) => ({ ...current, [key]: event.target.value }))} />
                  </Box>
                ))}
                <Box>
                  <label htmlFor="agent-discovery-limit">Maximum results</label>
                  <UiInput id="agent-discovery-limit" type="number" min={1} max={100} step={1} value={discoveryCriteria.max_results}
                    onChange={(event) => setDiscoveryCriteria((current) => ({ ...current, max_results: event.target.value === "" ? "" : Number(event.target.value) }))} />
                </Box>
                {discoveryError && <Alert severity="error">{discoveryError}</Alert>}
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                  <Button type="submit" variant="contained" startIcon={<Search size={15} aria-hidden="true" />} disabled={discoveryLoading}>Search imported leads</Button>
                  <Button type="button" disabled={discoveryLoading} onClick={() => { setDiscoveryCriteria(emptyCriteria); setDiscoveryError(""); setDiscoveryResults([]); setSearched(false); }}>Clear</Button>
                </Stack>
              </Box>
            </Paper>
            <Paper variant="outlined" sx={panel}>
              <Box sx={panelHeader}>
                <Typography component="h2" variant="subtitle1">Matching leads</Typography>
                {searched && !discoveryLoading && !discoveryError && <Typography role="status" variant="body2" color="text.secondary">{discoveryResults.length} found</Typography>}
              </Box>
              <Box sx={{ ...panelBody, display: "grid", gap: 1.25 }}>
                {discoveryLoading && <Typography role="status" variant="body2">Searching imported leads…</Typography>}
                {!discoveryLoading && !discoveryResults.length && <Typography variant="body2" color="text.secondary">
                  {discoveryError ? "Results are unavailable." : searched ? "No imported leads match those filters." : "Search to see matching imported leads here."}
                </Typography>}
                {discoveryResults.map((lead, index) => {
                  const name = [lead.first_name, lead.last_name].filter(Boolean).join(" ") || lead.company_name || "Imported lead";
                  return (
                    <Paper key={lead.id ?? index} variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
                      <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                        <Box>
                          {lead.id ? <Typography component={Link} href={`/crm/leads/${encodeURIComponent(lead.id)}`} variant="subtitle2" sx={{ "&:hover": { textDecoration: "underline" } }}>{name}</Typography> :
                            <Typography variant="subtitle2">{name}</Typography>}
                          <Typography variant="body2" color="text.secondary">{[lead.company_name, lead.industry].filter(Boolean).join(" · ")}</Typography>
                        </Box>
                        {Boolean(lead.confidence_score) && <Chip size="small" variant="outlined" label={`${Math.round((lead.confidence_score ?? 0) * 100)}% recorded confidence`} />}
                      </Box>
                      {[lead.city, lead.state, lead.email, lead.phone].some(Boolean) && (
                        <Typography variant="body2" sx={{ mt: 1 }}>{[[lead.city, lead.state].filter(Boolean).join(", "), lead.email, lead.phone].filter(Boolean).join(" · ")}</Typography>
                      )}
                      {lead.source_urls?.filter(isWebLink).map((url, index) => <Button key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" size="small">Source {index + 1}</Button>)}
                    </Paper>
                  );
                })}
              </Box>
            </Paper>
          </Box>
        )}

        {activeTab === "research" && (
          <Box sx={split}>
            <Paper variant="outlined" sx={panel}>
              <Box sx={panelHeader}><Typography component="h2" variant="subtitle1">Choose a company</Typography></Box>
              <Box component="form" onSubmit={(event) => { event.preventDefault(); void handleResearch(); }} sx={{ ...panelBody, ...fieldStyle, display: "grid", gap: 1.5 }}>
                <Box>
                  <label htmlFor="agent-research-company">Company</label>
                  <Autocomplete id="agent-research-company" size="small" options={researchCompanies} value={researchCompany} disabled={researchLoading}
                    onChange={(_, value) => setResearchCompany(value)} filterOptions={(options) => options}
                    isOptionEqualToValue={(option, value) => option.id === value.id} getOptionLabel={(option) => option.name}
                    onInputChange={(_, value, reason) => { if (reason === "input" || reason === "clear") setCompanyQuery(value); }}
                    noOptionsText={companyLookupError ? "Could not load companies" : "No matching companies"}
                    renderInput={(params) => <TextField {...params} placeholder="Search companies" />} />
                </Box>
                {researchError && <Alert severity="error">{researchError}</Alert>}
                <Button type="submit" variant="contained" startIcon={<Building2 size={15} aria-hidden="true" />} disabled={!researchCompany || researchLoading}>Research company</Button>
              </Box>
            </Paper>
            <Paper variant="outlined" sx={panel}>
              <Box sx={panelHeader}><Typography component="h2" variant="subtitle1">{researchSubject?.name || "Research results"}</Typography></Box>
              <Stack spacing={2} sx={panelBody}>
                {researchLoading ? <Stack direction="row" spacing={1} sx={{ alignItems: "center" }} role="status"><CircularProgress size={16} /><Typography variant="body2">Researching company…</Typography></Stack> :
                  !researchResult ? <Typography variant="body2" color="text.secondary">{researchError ? "Results are unavailable." : "Select a company to review its profile and evidence."}</Typography> : (
                    <>
                      {researchResult.industry_classification && <Box><Chip size="small" variant="outlined" label={researchResult.industry_classification} /></Box>}
                      <Box>
                        <Typography component="h3" variant="subtitle2">Business summary</Typography>
                        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{researchResult.summary || "No summary available."}</Typography>
                      </Box>
                      {!!researchResult.potential_needs?.length && <Box>
                        <Typography component="h3" variant="subtitle2" sx={{ mb: 0.75 }}>Potential needs</Typography>
                        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {researchResult.potential_needs.map((need, index) => <Chip key={index} size="small" variant="outlined" label={need} sx={{ maxWidth: "100%", height: "auto", "& .MuiChip-label": { whiteSpace: "normal" } }} />)}
                        </Stack>
                      </Box>}
                      <ResearchFacts title="Company data on record" facts={researchResult.verified_facts} />
                      <ResearchFacts title="AI hypotheses · unverified" facts={researchResult.ai_hypotheses} />
                      {!!researchResult.evidence_urls?.some(isWebLink) && <Box>
                        <Typography component="h3" variant="subtitle2">Evidence sources</Typography>
                        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {researchResult.evidence_urls.filter(isWebLink).map((url, index) => <Button key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" size="small"
                            endIcon={<ExternalLink size={13} aria-hidden="true" />}>Source {index + 1}</Button>)}
                        </Stack>
                      </Box>}
                    </>
                  )}
              </Stack>
            </Paper>
          </Box>
        )}

        {activeTab === "history" && (
          <Paper variant="outlined" sx={panel}>
            <Box sx={{ ...panelHeader, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
              <Typography component="h2" variant="subtitle1">Execution history</Typography>
              <Button size="small" disabled={historyLoading} onClick={() => setHistoryRefresh((version) => version + 1)}>Refresh</Button>
            </Box>
            <Box sx={panelBody}>
              {historyError && <Alert severity="error">{historyError}</Alert>}
              {historyLoading && <Typography role="status" variant="body2" color="text.secondary">Loading run history…</Typography>}
              {!historyLoading && !historyError && !executions.length && <Typography variant="body2" color="text.secondary">No executions yet.</Typography>}
              {!historyLoading && !historyError && !!executions.length && (
                <Stack component="ul" spacing={1} sx={{ listStyle: "none", p: 0, m: 0 }}>
                  {executions.map((run) => (
                    <Paper component="li" variant="outlined" key={run.id} sx={{ p: 1.5, borderRadius: 1.5 }}>
                      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                        <Typography variant="subtitle2" sx={{ textTransform: "capitalize" }}>{run.type.toLowerCase().replaceAll("_", " ")}</Typography>
                        <Chip size="small" variant="outlined" label={run.status.toLowerCase().replaceAll("_", " ")} sx={{ textTransform: "capitalize" }}
                          color={run.status === "FAILED" ? "error" : run.status === "COMPLETED" ? "success" : "default"} />
                      </Box>
                      <Box component="dl" sx={{ m: 0, mt: 1.25, display: "grid", gap: 1.25,
                        gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(6, minmax(0, 1fr))" },
                        "& dt": { fontSize: 12, color: "text.secondary" }, "& dd": { m: 0, fontSize: 13, fontWeight: 600 },
                      }}>
                        <div><dt>Started</dt><dd>{format(new Date(run.started_at), "MMM d, yyyy HH:mm")}</dd></div>
                        <div><dt>Completed</dt><dd>{run.completed_at ? format(new Date(run.completed_at), "MMM d, yyyy HH:mm") : "—"}</dd></div>
                        <div><dt>Leads created</dt><dd>{run.leads_created}</dd></div>
                        <div><dt>Companies researched</dt><dd>{run.companies_researched}</dd></div>
                        <div><dt>Leads scored</dt><dd>{run.leads_scored}</dd></div>
                        <div><dt>Emails generated</dt><dd>{run.emails_generated}</dd></div>
                      </Box>
                    </Paper>
                  ))}
                </Stack>
              )}
            </Box>
          </Paper>
        )}
      </Box>
    </Box>
  );
}

function ResearchFacts({ title, facts }: { title: string; facts?: Record<string, unknown> }) {
  const entries = Object.entries(facts ?? {});
  if (!entries.length) return null;
  return (
    <Box>
      <Typography component="h3" variant="subtitle2">{title}</Typography>
      <Box component="dl" sx={{ m: 0, mt: 0.75, display: "grid", gap: 1, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
        {entries.map(([key, value]) => (
          <Box key={key} sx={{ p: 1.25, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
            <Typography component="dt" variant="caption" color="text.secondary" sx={{ textTransform: "capitalize" }}>{key.replaceAll("_", " ")}</Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0 }}>{typeof value === "object" ? JSON.stringify(value) : String(value)}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
