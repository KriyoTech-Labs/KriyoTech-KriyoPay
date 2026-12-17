"use client";

import { useState, useEffect, useParams } from "react";
import Link from "next/link";
import {
  Box,
  Stack,
  Typography,
  Card,
  CardContent,
  Button,
  Alert,
  LinearProgress,
  Table,
  TableHeader,
  TableRow,
  TableCell,
  Select,
  MenuItem,
  Chip,
  Drawer,
  DrawerContent,
  DrawerHeader,
  CloseButton,
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge } from "@/components/status-badge";
import { useToast } from "@/components/toast-provider";

export default function ContractFinancialIntelligencePage() {
  const { id } = useParams();
  const [contract, setContract] = useState<any>(null);
  const [financialMetrics, setFinancialMetrics] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [obligations, setObligations] = useState<any[]>([]);
  const [risks, setRisks] = useState<any[]>([]);
  const [slas, setSlas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { t, locale } = useLanguage();
  const { addToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // Fetch contract details
      const contractResp = await apiFetch(`/api/contracts/${id}`);
      setContract(contractResp);

      // Fetch financial metrics
      const metricsResp = await apiFetch(`/api/contracts/${id}/financial-metrics`);
      setFinancialMetrics(metricsResp);

      // Fetch associated invoices
      const invoicesResp = await apiFetch(`/api/contracts/${id}/invoice-integration`);
      setInvoices(invoicesResp.associated_invoices || []);

      // Fetch obligations
      const obligationsResp = await apiFetch(`/api/contracts/${id}/risk-summary`);
      // Note: obligations data would be separate; using risk summary as placeholder
      setObligations([]);

      // Fetch risks
      const risksResp = await apiFetch(`/api/contracts/${id}/risk-summary`);
      setRisks(risksResp.risk_summary_by_severity || []);

      // Fetch SLA terms
      const slasResp = await apiFetch(`/api/contracts/${id}/slas`);
      setSlas(slasResp || []);
    } catch (reason: any) {
      setError(reason?.message || "Failed to load contract financial data");
      addToast({
        title: "Error",
        description: reason?.message || "Failed to load contract financial data",
        severity: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(load, [load]);

  if (loading) {
    return (
      <Box>
        <LinearProgress sx={{ mb: 2 }} /> Loading contract financial data…
      </Box>
    );
  }

  if (error) {
    return (
      <Alert severity="error" sx={{ mb: 2 }}>
        {error}
      </Alert>
    );
  }

  if (!contract) {
    return (
      <Box>
        <Alert severity="error">Contract not found</Alert>
      </Box>
    );
  }

  if (!financialMetrics) {
    return (
      <Box>
        <Alert severity="warning">Financial metrics not yet available. Run AI analysis first.</Alert>
      </Box>
    );
  }

  const fm = financialMetrics as any;
  const kpiValue = fm.contract_value || 0;
  const annualized = fm.cash_flow_impact?.annualized_value || 0;
  const monthlyCashFlow = fm.cash_flow_impact?.monthly_cash_flow || 0;
  const paymentTiming = fm.cash_flow_impact?.payment_timing || "Unknown";
  const cashFlowProfile = fm.cash_flow_impact?.cash_flow_profile || "flat";
  const riskScore = fm.financial_risk_score?.score || 0;
  const riskLevel = fm.financial_risk_score?.risk_level || "LOW";
  const duplicateRisk = fm.duplicate_risk;
  const obligationImpact = fm.obligation_financial_impact;
  const slaPotential = fm.sla_financial_potential;

  // Determine risk level color
  const riskLevelColors = {
    CRITICAL: "error",
    HIGH: "warning",
    MEDIUM: "warning",
    LOW: "success",
    INFO: "info",
  };

  return (
    <Box sx={{ pt: 2, pb: 3 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            {contract.title} – Financial Intelligence
          </Typography>

          {/* KPI Summary Card */}
          <MainCard sx={{ p: 1, my: 2 }}>
            <Stack direction="row" spacing={2} alignItems="center">
              {/* Left: Value KPI */}
              <Box sx={{ flex: 1, p: 2, borderRadius: 1, bgcolor: "primary.light", color: "primary.main" }}>
                <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>
                  {t ? t("contract_value") : "Contract Value"}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {kpiValue ? `${fm.currency || "INR"} ${kpiValue:,.0f}` : "—"}
                </Typography>
              </Box>

              {/* Middle: Annualized KPI */}
              <Box sx={{ flex: 1, p: 2, borderRadius: 1, bgcolor: "secondary.light", color: "secondary.main" }}>
                <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>
                  {t ? t("annualized_value") : "Annualized"}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {annualized ? `${fm.currency || "INR"} {annualized:,.0f}` : "—"}
                </Typography>
              </Box>

              {/* Right: Risk Score KPI */}
              <Box sx={{ flex: 1, p: 2, borderRadius: 1, bgcolor: {
                CRITICAL: "error.light",
                HIGH: "warning.light",
                MEDIUM: "warning.light",
                LOW: "success.light",
                INFO: "info.light",
            }[riskLevel as keyof typeof riskLevelColors] || "default", color: {
                CRITICAL: "error.main",
                HIGH: "warning.main",
                MEDIUM: "warning.main",
                LOW: "success.main",
                INFO: "info.main",
            }[riskLevel as keyof typeof riskLevelColors] || "default" }}>
                <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>
                  {t ? t("financial_risk_score") : "Risk Score"}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {riskScore}/1.0 ({riskLevel})
                </Typography>
              </Box>
            </Stack>
          </MainCard>

          {/* Cash Flow Impact Card */}
          <MainCard sx={{ my: 2 }}>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              </* CashIcon */ /> Cash Flow Impact
            </Typography>
            <Stack direction="column" spacing={1}>
              <Stack direction="row" spacing={2}>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="body2">Monthly Cash Flow</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {monthlyCashFlow ? `${fm.currency || "INR"} ${monthlyCashFlow:,.0f}` : "—"}
                  </Typography>
                </Box>
                <Box sx={{ flex: 1, textAlign: "right" }}>
                  <Typography variant="body2">Payment Timing</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {paymentTiming}
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={2}>
                <Box sx={{ flex: 1, p: 1, borderRadius: 1, bgcolor: {
                  accelerated: "primary.light",
                  standard: "secondary.light",
                  delayed: "error.light",
                }[cashFlowProfile as keyof { accelerated: string; standard: string; delayed: string }] || "default", color: {
                  accelerated: "primary.main",
                  standard: "secondary.main",
                  delayed: "error.main",
                }[cashFlowProfile as keyof { accelerated: string; standard: string; delayed: string }] || "default" }}>
                  {cashFlowProfile}: {t ? t(cashFlowProfile.replace(/[-_]/g, " ")) : cashFlowProfile}
                </Box>
                <Box sx={{ flex: 1, p: 1, borderRadius: 1, bgcolor: "info.light", color: "info.main" }}>
                  <Typography variant="body2">Profile</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {cashFlowProfile}
                  </Typography>
                </Box>
              </Stack>
            </Stack>
          </MainCard>

          {/* Duplicate Risk Card */}
          {duplicateRisk && (
            <MainCard sx={{ my: 2 }}>
              <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
                </* DuplicateIcon */ /> Duplicate Risk Assessment
              </Typography>
              <Stack direction="column" spacing={1}>
                <Box sx={{ p: 1, borderRadius: 1, bgcolor: duplicateRisk.is_duplicate ? "error.light" : "warning.light", color: duplicateRisk.is_duplicate ? "error.main" : "warning.main" }}>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {duplicateRisk.is_duplicate && t ? t("duplicate_risk_high") : duplicateRisk.is_duplicate && "High Risk"}
                  </Typography>
                  <Typography variant="body2">
                    {duplicateRisk.note || "No similar contracts found"}
                  </Typography>
                </Box>
                {duplicateRisk.similar_contracts && duplicateRisk.similar_contracts.length > 0 && (
                  <Stack direction="row" spacing={1}>
                    {duplicateRisk.similar_contracts.slice(0, 3).map((c: any, idx: number) => (
                      <Chip key={idx} label={c.contract_number || "—"} sx={{ fontSize: "0.75rem" }} />
                    ))}
                  </Stack>
                )}
              </Stack>
            </MainCard>
          )}

          {/* Financial Risk Factors Card */}
          <MainCard sx={{ my: 2 }}>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              </* BarChartIcon */ /> Financial Risk Factors
            </Typography>
            <Stack direction="column" spacing={1}>
              {Object.entries(fm.financial_risk_score?.factor_breakdown || {}).map(
                ([factor, score]: [string, number], idx: number) => (
                  <Box
                    key={idx}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      p: 1,
                      borderRadius: 1,
                      bgcolor: "background.default",
                      my: 0.5,
                    }}
                  >
                    <Typography variant="body2" sx={{ flex: 1 }}>
                      {factor.replace("_", " ").title()}
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.secondary", width: 40 }}>
                      {score}/0.3
                    </Typography>
                  </Box>
                ),
              )}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  p: 1,
                  borderRadius: 1,
                  bgcolor: "background.default",
                  my: 0.5,
                }}
              >
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
                  Total Score
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", width: 40, fontWeight: 500 }}>
                  {riskScore}/1.0
                </Typography>
              </Box>
            </Stack>
          </MainCard>

          {/* Obligation Financial Impact Card */}
          {obligationImpact && obligationImpact.obligation_count > 0 && (
            <MainCard sx={{ my: 2 }}>
              <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
                </* ClockIcon */ /> Obligation Financial Impact
              </Typography>
              <Stack direction="column" spacing={1}>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2">Obligations</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {obligationImpact.obligation_count}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2">Est. Annual Impact</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {fm.currency || "INR"} {obligationImpact.estimated_annual_financial_impact:,.0f}
                  </Typography>
                </Box>
                {obligationImpact.frequency_breakdown && Object.entries(obligationImpact.frequency_breakdown).map(
                  ([freq, count]: [string, number], idx: number) => (
                    <Box
                      key={idx}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        px: 1,
                        py: 0.5,
                        borderRadius: 1,
                        bgcolor: "background.default",
                        my: 0.25,
                      }}
                    >
                      <Typography variant="caption" sx={{ flex: 1 }}>
                        {freq}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary", width: 30 }}>
                        {count}
                      </Typography>
                    </Box>
                  ),
                )}
              </Stack>
            </MainCard>
          )}

          {/* SLA Financial Potential Card */}
          {slaPotential && slaPotential.total_potential_financial_impact > 0 && (
            <MainCard sx={{ my: 2 }}>
              <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
                </* DollarSignIcon */ /> SLA Financial Potential
              </Typography>
              <Stack direction="column" spacing={1}>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2">SLA Terms</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {slaPotential.sla_count}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2">Potential Impact</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {fm.currency || "INR"} {slaPotential.total_potential_financial_impact:,.0f}
                  </Typography>
                </Box>
                {slaPotential.sla_details && slaPotential.sla_details.length > 0 && (
                  <Stack direction="row" spacing={1}>
                    {slaPotential.sla_details.slice(0, 3).map((s: any, idx: number) => (
                      <Chip
                        key={idx}
                        label={s.metric || "—"}
                        sx={{ fontSize: "0.75rem" }}
                      />
                    ))
                  </Stack>
                )}
              </Stack>
            </MainCard>
          )}

          {/* Associated Invoices Card */}
          <MainCard sx={{ my: 2 }}>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              </* FileInvoiceIcon */ /> Associated Invoices
            </Typography>
            <Stack direction="column" spacing={1}>
              {invoices.length === 0 && (
                <Typography color="text.secondary">
                  No associated invoices found.
                </Typography>
              )}
              {invoices.length > 0 && (
                <Table size="small">
                  <TableHeader>
                    <TableRow>
                      <TableCell>Invoice #</TableCell>
                      <TableCell>Amount</TableCell>
                      <TableCell>Due Date</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Unpaid</TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((inv: any, idx: number) => (
                      <TableRow key={idx} sx={{ height: 32 }}>
                        <TableComponent>
                          <TableRow key={inv.invoice_id} sx={{ height: 32 }}>
                            <TableCell>{inv.invoice_number || "—"}</TableCell>
                            <TableCell>{inv.amount ? `${fm.currency || "INR"} ${inv.amount:,.2f}` : "—"}</TableCell>
                            <TableCell>{inv.due_date ? new Date(inv.due_date).toLocaleDateString(locale) : "—"}</TableCell>
                            <TableComponent>
                              <TableRow key={inv.id} sx={{ height: 32 }}>
                                <TableCell>
                                  <StatusBadge tone={inv.is_paid ? "success" : "default"}>
                                    {inv.is_paid ? t ? t("paid") : "Paid" : t ? t("unpaid") : "Unpaid"}
                                  </StatusBadge>
                                </TableCell>
                                <TableCell>{inv.is_paid ? "—" : `${fm.currency || "INR"} ${inv.amount - (inv.paid_amount || 0):,.2f}`}</TableCell>
                              </TableRow>
                            </TableComponent>
                          </TableRow>
                        </TableComponent>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <Stack direction="row" spacing={1}>
                <Typography variant="body2">
                  Total: {fm.currency || "INR"} {invoices.reduce((sum: number, inv: any) => sum + inv.amount, 0):,.2f}
                </Typography>
                <Typography variant="body2">
                  Paid: {fm.currency || "INR"} {invoices.filter((inv: any) => inv.is_paid).reduce((sum: number, inv: any) => sum + inv.amount, 0):,.2f}
                </Typography>
                <Typography variant="body2">
                  Unpaid: {fm.currency || "INR"} {invoices.filter((inv: any) => !inv.is_paid).reduce((sum: number, inv: any) => sum + inv.amount, 0):,.2f}
                </Typography>
              </Stack>
            </Stack>
          </MainCard>
        </Stack>
      </MainCard>
    </Box>
  );
}

// Helper component for table rows
function TableComponent(props: any) {
  return (
    <TableRow {...props} sx={{ height: props.sx?.height as number | undefined || 32 }} />
  );
}