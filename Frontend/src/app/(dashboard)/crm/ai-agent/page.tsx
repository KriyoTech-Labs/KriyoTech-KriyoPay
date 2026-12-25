"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Send, Bot, User, Sparkles, TrendingUp, Search, Building2, Brain, MessageSquare, X, ChevronDown, Copy, ThumbsUp, ThumbsDown, Loader2, ExternalLink } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiH3, UiBadge,
  UiTabs, UiTabList, UiTab, UiTabPanel, UiCard, UiSelect,
  UiTextarea, UiAlert, UiTable, UiTableHead, UiTableBody, UiTableRow, UiTh, UiTd,
} from "@/components/product-ui";
import { apiFetch } from "@/lib/api";
import { format, formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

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
  max_results: number;
}

export default function AIAgentPage() {
  const [activeTab, setActiveTab] = useState<'chat' | 'discovery' | 'research' | 'history'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Discovery state
  const [discoveryCriteria, setDiscoveryCriteria] = useState<DiscoveryCriteria>({
    industry: '',
    location: '',
    business_type: '',
    company_size: '',
    target_profile: '',
    services_offered: '',
    keywords: '',
    max_results: 50,
  });
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryResults, setDiscoveryResults] = useState<Array<{
    first_name: string;
    last_name: string;
    company_name: string;
    email: string;
    phone: string;
    industry: string;
    city: string;
    state: string;
    confidence: number;
    source_urls: string[];
  }>>([]);
  const [discoveryError, setDiscoveryError] = useState('');

  // Research state
  const [researchCompanyId, setResearchCompanyId] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<{
    summary: string;
    industry_classification: string;
    potential_needs: string[];
    evidence_urls: string[];
    verified_facts: Record<string, unknown>;
    ai_hypotheses: Record<string, unknown>;
  } | null>(null);
  const [researchError, setResearchError] = useState('');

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Load execution history
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const res = await apiFetch('/sales/agent/executions');
        if (res.ok) {
          const data = await res.json();
          setExecutions(data.results || data);
        }
      } catch (e) {
        console.error('Failed to load history:', e);
      }
    };
    fetchHistory();
  }, []);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMessage = input.trim();
    setInput('');
    setLoading(true);
    setError('');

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
            ...messages.slice(-6).flatMap(m => [
              { role: m.role, content: m.content },
            ]),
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
      const errorMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
      setTimeout(scrollToBottom, 100);
    }
  };

  const handleDiscovery = async () => {
    if (!discoveryCriteria.industry && !discoveryCriteria.location) {
      setDiscoveryError('Please provide at least industry or location');
      return;
    }
    setDiscoveryLoading(true);
    setDiscoveryError('');
    setDiscoveryResults([]);

    try {
      const res = await apiFetch('/sales/ai/discover', {
        method: 'POST',
        body: JSON.stringify(discoveryCriteria),
      });
      if (!res.ok) throw new Error('Discovery failed');
      const data = await res.json();
      setDiscoveryResults(data.leads || data.results || []);
    } catch (e) {
      setDiscoveryError(e instanceof Error ? e.message : 'Discovery failed');
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const handleResearch = async () => {
    if (!researchCompanyId) {
      setResearchError('Please enter a company ID');
      return;
    }
    setResearchLoading(true);
    setResearchError('');
    setResearchResult(null);

    try {
      const res = await apiFetch(`/sales/ai/research/${researchCompanyId}`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Research failed');
      const data = await res.json();
      setResearchResult(data);
    } catch (e) {
      setResearchError(e instanceof Error ? e.message : 'Research failed');
    } finally {
      setResearchLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
            <UiH1>AI Sales Agent</UiH1>
            <Sparkles size={28} color="primary.main" />
          </UiBox>
          <UiText className="text-base text-secondary">
            Intelligent assistance for lead discovery, research, and sales automation
          </UiText>
        </UiBox>
        <UiBox sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default' }}>
            <Brain size={14} />
            <span>NVIDIA Nemotron 3 Ultra</span>
          </UiBox>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Tabs */}
      <UiTabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'chat' | 'discovery' | 'research' | 'history')} sx={{ mb: 4 }}>
        <UiTabList>
          <UiTab value="chat">
            <MessageSquare size={16} style={{ marginRight: 4 }} />
            Chat Assistant
          </UiTab>
          <UiTab value="discovery">
            <Search size={16} style={{ marginRight: 4 }} />
            Lead Discovery
          </UiTab>
          <UiTab value="research">
            <Building2 size={16} style={{ marginRight: 4 }} />
            Company Research
          </UiTab>
          <UiTab value="history">
            <TrendingUp size={16} style={{ marginRight: 4 }} />
            Execution History
          </UiTab>
        </UiTabList>

        {/* Chat Tab */}
        <UiTabPanel value="chat">
          <UiBox sx={{ display: 'flex', flexDirection: 'column', height: 600, border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bg: 'background.default' }}>
            {/* Messages */}
            <UiBox sx={{ flex: 1, overflowY: 'auto', p: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {messages.length === 0 && (
                <UiBox sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: 'text.secondary' }}>
                  <Sparkles size={48} style={{ marginBottom: 12, color: 'var(--mui-palette-primary-main)' }} />
                  <UiH3>How can I help you today?</UiH3>
                  <UiText variant="body1" sx={{ mt: 1, maxWidth: 400 }}>
                    Ask me about leads, companies, opportunities, or request email drafts. I can search your CRM data and help with sales tasks.
                  </UiText>
                  <UiBox sx={{ mt: 4, display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center' }}>
                    {[
                      'Show my qualified leads',
                      'Find companies in Mumbai needing logistics',
                      'Draft a follow-up email for Acme Corp',
                      'What deals are closing this month?',
                      'Research company TECH123',
                    ].map((suggestion, i) => (
                        <UiButton
                          key={i}
                          className="border"
                          onClick={() => { setInput(suggestion); sendMessage(); }}
                        >
                          {suggestion}
                        </UiButton>
                      ))}
                  </UiBox>
                </UiBox>
              )}
              {messages.map(message => (
                <UiBox
                  key={message.id}
                  sx={{
                    display: 'flex',
                    gap: 2,
                    maxWidth: '85%',
                    alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start',
                  }}
                >
                  <UiBox
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      bg: message.role === 'user' ? 'primary.main' : 'primary.light',
                      color: message.role === 'user' ? 'white' : 'primary.main',
                    }}
                  >
                    {message.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                  </UiBox>
                  <UiBox
                    sx={{
                      maxWidth: '100%',
                      p: 3,
                      borderRadius: message.role === 'user' ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                      bg: message.role === 'user' ? 'primary.main' : 'background.paper',
                      color: message.role === 'user' ? 'white' : 'text.primary',
                      border: message.role === 'assistant' ? '1px solid' : 'none',
                      borderColor: 'divider',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                    }}
                  >
                    <UiText variant="body2" sx={{ mb: 1, whiteSpace: 'pre-wrap' }}>
                      {message.content}
                    </UiText>
                    {message.sources && message.sources.length > 0 && (
                      <UiBox sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                        {message.sources.map((source, i) => (
                          <UiButton
                            key={i}
                            startIcon={<ExternalLink size={12} />}
                            onClick={() => window.open(source.href, '_blank')}
                          >
                            {source.title}
                          </UiButton>
                        ))}
                      </UiBox>
                    )}
                    {message.toolCalls && message.toolCalls.length > 0 && (
                      <UiBox sx={{ mt: 2, padding: 2, bg: 'background.default', borderRadius: 1, fontSize: 12, fontFamily: 'monospace' }}>
                        <UiText weight="bold" sx={{ mb: 1 }}>Tools used:</UiText>
                        {message.toolCalls.map((tc, i) => (
                          <UiBox key={i} sx={{ display: 'flex', gap: 1 }}>
                            <UiText color="text.secondary">{tc.name}:</UiText>
                            <UiText>{JSON.stringify(tc.args)}</UiText>
                          </UiBox>
                        ))}
                      </UiBox>
                    )}
                    <UiBox sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <UiText variant="caption" color="text.secondary">
                        {formatDistanceToNow(message.timestamp, { addSuffix: true })}
                      </UiText>
                      {message.role === 'assistant' && (
                        <UiBox sx={{ display: 'flex', gap: 0.5 }}>
                          <UiButton onClick={() => copyToClipboard(message.content)}>
                            <Copy size={14} />
                          </UiButton>
                          <UiButton>
                            <ThumbsUp size={14} />
                          </UiButton>
                          <UiButton>
                            <ThumbsDown size={14} />
                          </UiButton>
                        </UiBox>
                      )}
                    </UiBox>
                  </UiBox>
                </UiBox>
              ))}
              <div ref={messagesEndRef} />
              {loading && (
                <UiBox sx={{ display: 'flex', justifyContent: 'center', gap: 1, py: 2 }}>
                  <Loader2 size={20} className="animate-spin" color="primary.main" />
                  <UiText variant="body2" color="text.secondary">Thinking…</UiText>
                </UiBox>
              )}
            </UiBox>

            {/* Input */}
            <UiBox sx={{ borderTop: '1px solid', borderColor: 'divider', p: 3, bg: 'background.paper' }}>
              <UiBox sx={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
                <UiTextarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask me anything about your sales pipeline..."
                  rows={1}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <UiButton
                  className="bg-primary"
                  onClick={sendMessage}
                  disabled={!input.trim() || loading}
                  style={{ height: 'fit-content' }}
                >
                  {loading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
                </UiButton>
              </UiBox>
              <UiText variant="caption" color="text.secondary" sx={{ mt: 1 }}>
                Press Enter to send • Shift+Enter for new line
              </UiText>
            </UiBox>
          </UiBox>
        </UiTabPanel>

        {/* Discovery Tab */}
        <UiTabPanel value="discovery">
          <UiBox sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            {/* Criteria Form */}
            <UiCard sx={{ p: 4 }}>
              <UiH3 sx={{ mb: 4 }}>Discover New Leads</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 3 }}>
                <UiBox>
                  <UiInput
                    label="Target Industry"
                    placeholder="Manufacturing, Technology, etc."
                    value={discoveryCriteria.industry}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, industry: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <UiInput
                    label="Geographic Location"
                    placeholder="Pune, Maharashtra, India"
                    value={discoveryCriteria.location}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, location: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <UiInput
                    label="Business Type"
                    placeholder="Manufacturer, Distributor, etc."
                    value={discoveryCriteria.business_type}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, business_type: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <UiSelect
                    label="Company Size"
                    value={discoveryCriteria.company_size}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, company_size: e.target.value }))}
                    options={[
                      { value: '', label: 'Any' },
                      { value: 'STARTUP', label: 'Startup' },
                      { value: 'SMALL', label: 'Small' },
                      { value: 'MEDIUM', label: 'Medium' },
                      { value: 'LARGE', label: 'Large' },
                      { value: 'ENTERPRISE', label: 'Enterprise' },
                    ]}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Target Customer Profile"
                    placeholder="Describe your ideal customer..."
                    value={discoveryCriteria.target_profile}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, target_profile: e.target.value }))}
                    rows={3}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <UiTextarea
                    label="Services You Offer"
                    placeholder="Logistics, transportation, warehousing..."
                    value={discoveryCriteria.services_offered}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, services_offered: e.target.value }))}
                    rows={3}
                  />
                </UiBox>
                <UiBox>
                  <UiInput
                    label="Keywords (comma-separated)"
                    placeholder="freight, shipping, supply chain"
                    value={discoveryCriteria.keywords}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, keywords: e.target.value }))}
                  />
                </UiBox>
                <UiBox>
                  <UiInput
                    type="number"
                    label="Max Results"
                    value={discoveryCriteria.max_results}
                    onChange={(e) => setDiscoveryCriteria(prev => ({ ...prev, max_results: parseInt(e.target.value) || 50 }))}
                    min="1"
                    max="200"
                  />
                </UiBox>
              </UiBox>
              <UiBox sx={{ mt: 4, display: 'flex', gap: 2 }}>
                <UiButton
                  className="bg-primary"
                  onClick={handleDiscovery}
                  disabled={discoveryLoading}
                  startIcon={discoveryLoading ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
                >
                  {discoveryLoading ? 'Discovering…' : 'Discover Leads'}
                </UiButton>
                <UiButton className="border" onClick={() => setDiscoveryCriteria({ industry: '', location: '', business_type: '', company_size: '', target_profile: '', services_offered: '', keywords: '', max_results: 50 })}>
                  Clear
                </UiButton>
              </UiBox>
              {discoveryError && <UiAlert className="rose" sx={{ mt: 3 }}>{discoveryError}</UiAlert>}
            </UiCard>

            {/* Results */}
            <UiCard sx={{ p: 4, minHeight: 500 }}>
              <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <UiH3>Discovered Leads</UiH3>
                <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default' }}>
                  <span>{discoveryResults.length} found</span>
                </UiBox>
              </UiBox>
              {discoveryLoading ? (
                <UiBox sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                  <Loader2 size={32} className="animate-spin" color="primary.main" />
                </UiBox>
              ) : discoveryResults.length === 0 ? (
                <UiBox sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
                  <Search size={48} style={{ marginBottom: 8, color: 'var(--mui-palette-text-secondary)' }} />
                  <UiText>No leads discovered yet</UiText>
                  <UiText variant="body2" sx={{ mt: 1 }}>Fill in criteria and click &ldquo;Discover Leads&rdquo;</UiText>
                </UiBox>
              ) : (
                <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 400, overflowY: 'auto' }}>
                  {discoveryResults.map((lead, i) => (
                    <UiBox
                      key={i}
                      sx={{
                        p: 3,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 1,
                        bg: 'background.paper',
                      }}
                    >
                      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                        <UiBox>
                          <UiText variant="body1" weight="medium">
                            {lead.first_name} {lead.last_name}
                          </UiText>
                          <UiText variant="body2" color="text.secondary">
                            {lead.company_name}
                          </UiText>
                        </UiBox>
                        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <UiBox
                            sx={{
                              px: 1.5,
                              py: 0.5,
                              borderRadius: 1,
                              fontSize: 12,
                              fontWeight: 600,
                              bg: lead.confidence > 0.7 ? 'success.light' : lead.confidence > 0.4 ? 'warning.light' : 'default.light',
                              color: lead.confidence > 0.7 ? 'success.main' : lead.confidence > 0.4 ? 'warning.main' : 'default.main',
                            }}
                          >
                            {Math.round(lead.confidence * 100)}% match
                          </UiBox>
                        </UiBox>
                      </UiBox>
                      <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 1, fontSize: 13, color: 'text.secondary' }}>
                        <span><strong>Email:</strong> {lead.email || '—'}</span>
                        <span><strong>Phone:</strong> {lead.phone || '—'}</span>
                        <span><strong>Industry:</strong> {lead.industry || '—'}</span>
                        <span><strong>Location:</strong> {lead.city}, {lead.state}</span>
                      </UiBox>
                      {lead.source_urls && lead.source_urls.length > 0 && (
                        <UiBox sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                          {lead.source_urls.map((url, j) => (
                            <UiButton
                              key={j}
                              startIcon={<ExternalLink size={12} />}
                              onClick={() => window.open(url, '_blank')}
                            >
                              Source {j + 1}
                            </UiButton>
                          ))}
                        </UiBox>
                      )}
                    </UiBox>
                  ))}
                </UiBox>
              )}
            </UiCard>
          </UiBox>
        </UiTabPanel>

        {/* Research Tab */}
        <UiTabPanel value="research">
          <UiBox sx={{ maxWidth: 800 }}>
            <UiCard sx={{ p: 4, mb: 4 }}>
              <UiH3 sx={{ mb: 4 }}>Company Research</UiH3>
              <UiBox sx={{ display: 'flex', gap: 2, mb: 4 }}>
                <UiInput
                  placeholder="Enter Company ID (UUID)"
                  value={researchCompanyId}
                  onChange={(e) => setResearchCompanyId(e.target.value)}
                  style={{ flex: 1 }}
                />
                <UiButton
                  className="bg-primary"
                  onClick={handleResearch}
                  disabled={researchLoading || !researchCompanyId}
                  startIcon={researchLoading ? <Loader2 size={20} className="animate-spin" /> : <Brain size={20} />}
                >
                  {researchLoading ? 'Researching…' : 'Research Company'}
                </UiButton>
              </UiBox>
              {researchError && <UiAlert className="rose">{researchError}</UiAlert>}
            </UiCard>

            {researchResult && (
              <UiCard sx={{ p: 4 }}>
                <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
                  <UiH3>Research Results</UiH3>
                  <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default' }}>
                    <span>Verified Facts: {Object.keys(researchResult.verified_facts).length} • Hypotheses: {Object.keys(researchResult.ai_hypotheses).length}</span>
                  </UiBox>
                </UiBox>

                <UiBox sx={{ mb: 4 }}>
                  <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>Industry Classification</UiText>
                  <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default' }}>
                    <span>{researchResult.industry_classification || 'Not classified'}</span>
                  </UiBox>
                </UiBox>

                <UiBox sx={{ mb: 4 }}>
                  <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>Business Summary</UiText>
                  <UiText variant="body1" sx={{ lineHeight: 1.7 }}>{researchResult.summary || 'No summary available'}</UiText>
                </UiBox>

                <UiBox sx={{ mb: 4 }}>
                  <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>Potential Needs</UiText>
                  <UiBox sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {researchResult.potential_needs.map((need, i) => (
                      <UiBox key={i} sx={{ px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default', fontSize: 12 }}>
                        {need}
                      </UiBox>
                    ))}
                  </UiBox>
                </UiBox>

                <UiBox sx={{ mb: 4 }}>
                  <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>Verified Facts</UiText>
                  <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 1 }}>
                    {Object.entries(researchResult.verified_facts).map(([key, value], i) => (
                      <UiBox key={i} sx={{ p: 2, bg: 'background.default', borderRadius: 1, fontSize: 13 }}>
                        <UiText variant="caption" color="text.secondary">{key}</UiText>
                        <UiText variant="body2">{String(value)}</UiText>
                      </UiBox>
                    ))}
                  </UiBox>
                </UiBox>

                <UiBox sx={{ mb: 4 }}>
                  <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>AI Hypotheses (Not Verified)</UiText>
                  <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 1 }}>
                    {Object.entries(researchResult.ai_hypotheses).map(([key, value], i) => (
                      <UiBox key={i} sx={{ p: 2, bg: 'warning.light', borderRadius: 1, border: '1px solid', borderColor: 'warning.main', fontSize: 13 }}>
                        <UiText variant="caption" color="warning.dark">{key}</UiText>
                        <UiText variant="body2" color="warning.dark">{String(value)}</UiText>
                      </UiBox>
                    ))}
                  </UiBox>
                </UiBox>

                {researchResult.evidence_urls.length > 0 && (
                  <UiBox>
                    <UiText variant="body2" weight="medium" sx={{ mb: 1, color: 'text.secondary' }}>Evidence Sources</UiText>
                    <UiBox sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                      {researchResult.evidence_urls.map((url, i) => (
                        <UiButton
                          key={i}
                          startIcon={<ExternalLink size={12} />}
                          onClick={() => window.open(url, '_blank')}
                        >
                          Source {i + 1}
                        </UiButton>
                      ))}
                    </UiBox>
                  </UiBox>
                )}
              </UiCard>
            )}
          </UiBox>
        </UiTabPanel>

        {/* History Tab */}
        <UiTabPanel value="history">
          <UiCard sx={{ p: 4 }}>
            <UiH3 sx={{ mb: 4 }}>AI Agent Execution History</UiH3>
            {executions.length === 0 ? (
              <UiBox sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
                <TrendingUp size={48} style={{ marginBottom: 8, color: 'var(--mui-palette-text-secondary)' }} />
                <UiText>No executions yet</UiText>
                <UiText variant="body2" sx={{ mt: 1 }}>Run discovery, research, or qualification to see history</UiText>
              </UiBox>
            ) : (
              <UiBox sx={{ overflowX: 'auto' }}>
                <UiTable>
                  <UiTableHead>
                    <UiTableRow>
                      <UiTh>Type</UiTh>
                      <UiTh>Status</UiTh>
                      <UiTh>Started</UiTh>
                      <UiTh>Completed</UiTh>
                      <UiTh>Leads Created</UiTh>
                      <UiTh>Companies Researched</UiTh>
                      <UiTh>Leads Scored</UiTh>
                      <UiTh>Emails Generated</UiTh>
                    </UiTableRow>
                  </UiTableHead>
                  <UiTableBody>
                    {executions.map(exec => (
                      <UiTableRow key={exec.id} hover>
                         <UiTd sx={{ py: 8 }}>
                          <UiBox sx={{ px: 1.5, py: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bg: 'background.default', fontSize: 12 }}>{exec.type}</UiBox>
                        </UiTd>
                        <UiTd sx={{ py: 8 }}>
                          <UiBox
                            sx={{
                              px: 1.5,
                              py: 0.5,
                              borderRadius: 1,
                              fontSize: 12,
                              fontWeight: 600,
                              bg: exec.status === 'COMPLETED' ? 'success.light' : exec.status === 'FAILED' ? 'error.light' : exec.status === 'RUNNING' ? 'warning.light' : 'default.light',
                              color: exec.status === 'COMPLETED' ? 'success.main' : exec.status === 'FAILED' ? 'error.main' : exec.status === 'RUNNING' ? 'warning.main' : 'default.main',
                            }}
                          >
                            {exec.status}
                          </UiBox>
                        </UiTd>
                        <UiTd>{format(new Date(exec.started_at), 'MMM d, yyyy HH:mm')}</UiTd>
                        <UiTd>{exec.completed_at ? format(new Date(exec.completed_at), 'MMM d, yyyy HH:mm') : '—'}</UiTd>
                        <UiTd>{exec.leads_created}</UiTd>
                        <UiTd>{exec.companies_researched}</UiTd>
                        <UiTd>{exec.leads_scored}</UiTd>
                        <UiTd>{exec.emails_generated}</UiTd>
                      </UiTableRow>
                    ))}
                  </UiTableBody>
                </UiTable>
              </UiBox>
            )}
          </UiCard>
        </UiTabPanel>
      </UiTabs>
    </UiBox>
  );
}