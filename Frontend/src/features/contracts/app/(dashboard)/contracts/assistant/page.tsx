"use client";

import { useState, useEffect, useRef } from "react";
import { Box, Stack, Typography, Card, CardContent, Button, Alert, LinearProgress, Chip, Drawer, DrawerContent, DrawerHeader, CloseButton } from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge } from "@/components/status-badge";
import { useToast } from "@/components/toast-provider";

export default function AIContractAssistantPage() {
  const { id } = useRouteParams();
  const [contract, setContract] = useState<any>(null);
  const [messages, setMessages] = useState<Array<{ role: string; content: string }>>( [
    { role: "assistant", content: "Hello! I'm your AI contract assistant. Ask me anything about your contracts." }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { t, locale } = useLanguage();
  const { addToast } = useToast();
  const messageEndRef = useRef<HTMLDivElement>(null);

  // Helper to get contract context for the assistant
  const getContractContext = useCallback((): string => {
    if (!contract) return "";
    
    const fm = contract.financial_metrics || {};
    const risks = contract.risks || [];
    const obligations = contract.obligations || [];
    const slas = contract.slas || [];
    const clauses = contract.clauses || [];
    
    let context = `Contract: ${contract.title} (${contract.contract_number})\n`;
    context += `Counterparty: ${contract.counterparty || "N/A"}\n`;
    context += `Status: ${contract.status}\n`;
    context += `Value: ${fm.contract_value || "N/A"} ${fm.currency || "INR"}\n`;
    context += `Risk Score: ${fm.financial_risk_score?.score || 0}/1.0 (${fm.financial_risk_score?.risk_level || "LOW"})\n`;
    context += `\nKey Dates:\n`;
    context += `  Effective: ${contract.effective_date || "N/A"}\n`;
    context += `  Expiry: ${contract.expiry_date || "N/A"}\n`;
    context += `  Renewal: ${contract.renewal_date || "N/A"}\n`;
    context += `\nExtracted Clauses (${clauses.length}):\n`;
    clauses.slice(0, 5).forEach((c: any) => {
      context += `  - [${c.risk_classification || "?"}] ${c.title || "—"} (${c.category || "unknown"})\n`;
    });
    context += `\nIdentified Risks (${risks.length}):\n`;
    risks.slice(0, 5).forEach((r: any) => {
      context += `  - [${r.severity}] ${r.title || "Unknown"}: ${r.description?.substring(0, 100) || "N/A"}\n`;
    });
    context += `\nContractual Obligations (${obligations.length}):\n`;
    obligations.slice(0, 5).forEach((o: any) => {
      context += `  - ${o.description?.substring(0, 80) || "N/A"} (${o.frequency}, due: ${o.due_date || "N/A"})\n`;
    });
    context += `\nSLA Terms (${slas.length}):\n`;
    slas.slice(0, 5).forEach((s: any) => {
      context += `  - ${s.metric || "?"}: ${s.target_value || "N/A"}\n`;
    });
    return context;
  }, [contract]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    
    setError("");
    setLoading(true);
    
    // Add user message to UI
    setMessages(prev => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    
    try {
      // Get contract context
      const context = getContractContext();
      
      // Query the AI assistant API
      const response = await apiFetch("/api/v1/contracts/assistant/query", {
        method: "POST",
        body: JSON.stringify({
          query: trimmed,
          // Include contract context implicitly through the API
        }),
      });
      
      if (response?.response) {
        setMessages(prev => [...prev, { role: "assistant", content: response.response }]);
      } else {
        setMessages(prev => [...prev, { role: "assistant", content: "No response from AI assistant. Please try again." }]);
      }
    } catch (reason: any) {
      const errorMsg = reason?.message || "Failed to get AI response";
      setError(errorMsg);
      addToast({
        title: "Error",
        description: errorMsg,
        severity: "error",
      });
      setMessages(prev => [...prev, { role: "assistant", content: `Error: ${errorMsg}` }]);
    } finally {
      setLoading(false);
      // Scroll to bottom
      if (messageEndRef.current) {
        messageEndRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }
  };

  // Auto-focus input on mount
  useEffect(() => {
    const inputEl = document.getElementById("assistant-input");
    if (inputEl) inputEl.focus();
  }, []);

  // Scroll to bottom helper
  useEffect(() => {
    const container = document.querySelector('[sx*="overflow-y:auto"]') as HTMLDivElement | null;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages.length]);

  if (!contract) {
    return (
      <Box sx={{ pt: 2, pb: 3 }}>
        <Alert severity="warning">
          Contract not found. <Link href="/contracts" variant="text">Go to Repository</Link>
        </Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ pt: 2, pb: 3 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            AI Contract Assistant
          </Typography>
          
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
            Ask me anything about contract "{contract.title}" – I'll analyze clauses, risks, obligations, and financial terms.
          </Typography>
          
          {/* Chat Interface */}
          <MainCard sx={{ flex: 1, overflow: "auto" }}>
            <Drawer
              sx={{
                position: "absolute",
                bottom: 0,
                width: "100%",
                bgcolor: "background.paper",
                borderTop: 1,
                borderColor: "divider",
                p: 1,
              }}
            >
              <Stack direction="row" spacing={2} alignItems="center">
                <Input
                  id="assistant-input"
                  placeholder="Type your question..."
                  sx={{ flex: 1 }}
                  value={input}
                  onChange={(e: any) => setInput(e.target.value)}
                  disabled={loading}
                />
                <Button disabled={loading} onClick={sendMessage}>
                  {loading ? "Sending…" : "Send"}
                </Button>
              </Stack>
            </Drawer>
            
            <Stack direction="column" spacing={1} sx={{ height: "400px", overflow: "auto" }}>
              {messages.map((msg, idx) => (
                <Box
                  key={idx}
                  sx={{
                    display: "flex",
                    alignItems: "flex-start",
                    marginBottom: 1,
                    px: 1,
                    py: 0.5,
                    borderRadius: 1,
                    background: msg.role === "user" ? "primary.light" : "background.default",
                    color: msg.role === "user" ? "primary.main" : "text.primary",
                    maxWidth: "80%",
                  }}
                >
                  <Typography variant="body1" sx={{ marginRight: 1 }}>
                    {msg.role === "user" ? "You" : "Assistant"}: {msg.content}
                  </Typography>
                </Box>
              ))}
              {/* Focus indicator when new message arrives */}
              {loading && (
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", my: 1 }}>
                  <LinearProgress size={24} sx={{ mr: 1 }} />
                  <Typography variant="caption">Thinking...</Typography>
                </Box>
              )}
            </Stack>
          </MainCard>
          
          {/* Error Banner */}
          {error && (
            <Alert severity="error" sx={{ my: 1 }}>{error}</Alert>
          )}
          
          {/* Suggested Questions */}
          <MainCard sx={{ my: 2 }}>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              </* LightbulbIcon *//> Suggested Questions
            </Typography>
            <Stack direction="row" spacing={2} wrap>
              <Chip
                sx={{ fontSize: "0.75rem", px: 0.5, py: 0.25 }}
                onClick={() => setInput("What are the key clauses in this contract?")}
              >
                Key clauses
              </Chip>
              <Chip
                sx={{ fontSize: "0.75rem", px: 0.5, py: 0.25 }}
                onClick={() => setInput("What are the main risks in this contract?")}
              >
                Main risks
              </Chip>
              <Chip
                sx={{ fontSize: "0.75rem", px: 0.5, py: 0.25 }}
                onClick={() => setInput("What are my contractual obligations?")}
              >
                Obligations
              </Chip>
              <Chip
                sx={{ fontSize: "0.75rem", px: 0.5, py: 0.25 }}
                onClick={() => setInput("When does this contract expire?")}
              >
                Expiry date
              </Chip>
            </Stack>
          </MainCard>
        </Stack>
      </MainCard>
    </Box>
  );
}

// Helper hook for URL params
function useRouteParams() {
  const { id } = useParams<{ id: string }>();
  return id ? id : null;
}