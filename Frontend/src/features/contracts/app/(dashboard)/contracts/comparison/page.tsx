"use client";

import { useState, useEffect, useParams, useNavigate } from "react";
import { Box, Stack, Typography, Card, CardContent, Button, Alert, LinearProgress, Table, TableHeader, TableRow, TableCell, Chip, Drawer, DrawerContent, DrawerHeader, CloseButton } from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge } from "@/components/status-badge";
import { useToast } from "@/components/toast-provider";

export default function ContractComparisonPage() {
  const { id, otherId } = useParams();
  const navigate = useNavigate();
  const [contract1, setContract1] = useState<any>(null);
  const [contract2, setContract2] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState<any>(null);
  const { t, locale } = useLanguage();
  const { addToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // Fetch both contracts
      const [c1Resp, c2Resp] = await Promise.all([
        apiFetch(`/api/v1/contracts/${id}`),
        apiFetch(`/api/v1/contracts/${otherId}`),
      ]);
      setContract1(c1Resp);
      setContract2(c2Resp);
    } catch (reason: any) {
      setError(reason?.message || "Failed to load contracts");
      addToast({
        title: "Error",
        description: reason?.message || "Failed to load contracts",
        severity: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [id, otherId]);

  useEffect(load, [load]);

  if (loading) {
    return (
      <Box>
        <LinearProgress sx={{ mb: 2 }} /> Loading comparison…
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

  if (!contract1 || !contract2) {
    return (
      <Box>
        <Alert severity="error">One or both contracts not found</Alert>
      </Box>
    );
  }

  if (!comparison) {
    return (
      <Box>
        <Alert severity="warning">Comparison data not yet available. Click "Compare" to analyze.</Alert>
      </Box>
    );
  }

  const c1 = comparison.contract_1;
  const c2 = comparison.contract_2;

  return (
    <Box sx={{ pt: 2, pb: 3 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            Contract Comparison
          </Typography>

          {/* Comparison Summary Card */}
          <MainCard sx={{ p: 1, my: 2 }}>
            <Stack direction="row" spacing={2} alignItems="center">
              {/* Contract 1 */}
              <Box sx={{ flex: 1, p: 2, borderRadius: 1, bgcolor: "primary.light", color: "primary.main" }}>
                <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>
                  Contract 1
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {c1.contract_number || "—"}
                </Typography>
              </Box>

              {/* Contract 2 */}
              <Box sx={{ flex: 1, p: 2, borderRadius: 1, bgcolor: "secondary.light", color: "secondary.main" }}>
                <Typography variant="body1" sx={{ fontWeight: 500, mb: 1 }}>
                  Contract 2
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700 }}>
                  {c2.contract_number || "—"}
                </Typography>
              </Box>
            </Stack>
          </MainCard>

          {/* Comparison Details */}
          <MainCard sx={{ my: 2 }}>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              </* CompareIcon *//> Comparison Analysis
            </Typography>
            <Stack direction="column" spacing={1}>
              {/* Value Comparison */}
              <Box sx={{ display: "flex", justifyContent: "space-between", px: 1, py: 0.5, borderRadius: 1, background: "background.default", marginBottom: 0.5 }}>
                <Typography variant="caption" sx={{ flex: 1 }}>Contract 1 Value</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", width: 80 }}>{c1.contract_value ? `${c1.currency || "INR"} ${c1.contract_value:,.0f}` : "—"}</Typography>
              </Box>
              <Box sx={{ display: "flex", justifyContent: "space-between", px: 1, py: 0.5, borderRadius: 1, background: "background.default", marginBottom: 0.5 }}>
                <Typography variant="caption" sx={{ flex: 1 }}>Contract 2 Value</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", width: 80 }}>{c2.contract_value ? `${c2.currency || "INR"} ${c2.contract_value:,.0f}` : "—"}</Typography>
              </Box>

              {/* Risk Comparison */}
              const risk1 = c1.financial_risk_score?.score || 0;
              const risk2 = c2.financial_risk_score?.score || 0;
              <Box sx={{ display: "flex", justifyContent: "space-between", px: 1, py: 0.5, borderRadius: 1, background: "background.default", marginBottom: 0.5 }}>
                <Typography variant="caption" sx={{ flex: 1 }}>Risk Score</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", width: 80, fontWeight: 500 }}>{risk1}/1.0 vs {risk2}/1.0</Typography>
              </Box>

              {/* Status Comparison */}
              <Box sx={{ display: "flex", justifyContent: "space-between", px: 1, py: 0.5, borderRadius: 1, background: "background.default", marginBottom: 0.5 }}>
                <Typography variant="caption" sx={{ flex: 1 }}>Status</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", width: 80 }}>
                  {c1.status} vs {c2.status}
                </Typography>
              </Box>

              {/* Key Details Table */}
              <Table size="small">
                <TableHeader>
                  <TableRow>
                    <TableCell>Attribute</TableCell>
                    <TableContract1>Contract 1</TableContract1>
                    <TableContract2>Contract 2</TableContract2>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell>Title</TableCell>
                    <TableCell>{c1.title || "—"}</TableCell>
                    <TableCell>{c2.title || "—"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Counterparty</TableCell>
                    <TableCell>{c1.counterparty || "—"}</TableCell>
                    <TableCell>{c2.counterparty || "—"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Contract Type</TableCell>
                    <TableCell>{c1.contract_type?.name || "—"}</TableCell>
                    <TableCell>{c2.contract_type?.name || "—"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Value</TableCell>
                    <TableCell>{c1.contract_value ? `${c1.currency} ${c1.contract_value:,.0f}` : "—"}</TableCell>
                    <TableCell>{c2.contract_value ? `${c2.currency} ${c2.contract_value:,.0f}` : "—"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Status</TableCell>
                    <TableCell><StatusBadge tone="success">{c1.status}</StatusBadge></TableCell>
                    <TableCell><StatusBadge tone={c2.status === "EXECUTED" || c2.status === "APPROVED" ? "success" : "default"}>{c2.status}</StatusBadge></TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Expiry Date</TableCell>
                    <TableCell>{c1.expiry_date ? new Date(c1.expiry_date).toLocaleDateString(locale) : "—"}</TableCell>
                    <TableCell>{c2.expiry_date ? new Date(c2.expiry_date).toLocaleDateString(locale) : "—"}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Renewal Date</TableCell>
                    <TableCell>{c1.renewal_date ? new Date(c1.renewal_date).toLocaleDateString(locale) : "—"}</TableCell>
                    <TableCell>{c2.renewal_date ? new Date(c2.renewal_date).toLocaleDateString(locale) : "—"}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Stack>
          </MainCard>

          {/* Action Buttons */}
          <Stack direction="row" spacing={2} sx={{ my: 2 }}>
            <Button component={Link} to="/contracts" variant="outlined">
              {t ? t("Back to Repository") : "Back to Repository"}
            </Button>
            <Button
              component={Link}
              to={`/contracts/${id}/details`}
              variant="contained"
            >
              {t ? t("View Contract 1") : "View Contract 1"}
            </Button>
            <Button
              component={Link}
              to={`/contracts/${otherId}/details`}
              variant="contained"
            >
              {t ? t("View Contract 2") : "View Contract 2"}
            </Button>
          </Stack>
        </Stack>
      </MainCard>
    </Box>
  );
}