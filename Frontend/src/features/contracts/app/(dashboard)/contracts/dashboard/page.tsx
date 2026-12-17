"use client";

import { useState, useEffect } from "react";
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
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { KpiCard } from "@/features/ap/components";
import { StatusBadge } from "@/components/status-badge";

const contractsKpiLabels: Record<string, string> = {
  total_contracts: "Total Contracts",
  active_contracts: "Active",
  expiring_soon: "Expiring Soon",
  expired_contracts: "Expired",
  contracts_under_review: "Under Review",
  high_risk_contracts: "High-Risk",
  pending_obligations: "Pending Obligations",
  pending_approvals: "Pending Approvals",
};

export default function ContractsDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    apiFetch("/api/contracts/").then(setData).catch(
      (reason: Error) => setError(reason.message)
    );
  }, []);

  useEffect(load, [load]);

  if (loading) {
    return <Box><LinearProgress sx={{ mb: 2 }} />Loading…</Box>;
  }

  if (error) {
    return <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>;
  }

  if (!data) {
    return <Box>Loading contracts…</Box>;
  }

  const kpis = data as any;
  const total = kpis?.total_contracts ?? 0;
  const active = kpis?.active_contracts ?? 0;
  const expiring = kpis?.expiring_soon ?? 0;
  const expired = kpis?.expired_contracts ?? 0;
  const underReview = kpis?.contracts_under_review ?? 0;
  const highRisk = kpis?.high_risk_contracts ?? 0;
  const pendingObligations = kpis?.pending_obligations ?? 0;
  const pendingApprovals = kpis?.pending_approvals ?? 0;

  return (
    <Box sx={{ pt: 2 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            Contract Management
          </Typography>

          <Stack direction="row" spacing={2}>
            <Button component={Link} href="/contracts/create" variant="outlined">
              < /* PlusIcon */ /> New Contract
            </Button>
            <Button component={Link} href="/contracts" variant="outlined">
              < /* RefreshIcon */ /> Refresh
            </Button>
          </Stack>

          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" } }}>
            {Object.entries(contractsKpiLabels).map(([key, label]) => (
              <KpiCard
                key={key}
                label={label}
                value={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {key === "expiring_soon" && <Chip label={expiring} color="warning" size="small" />}
                    {key === "expired_contracts" && <Chip label={expired} color="error" size="small" />}
                    {key === "high_risk_contracts" && <Chip label={highRisk} color="error" size="small" />}
                    {key === "pending_obligations" && <Chip label={pendingObligations} color="warning" size="small" />}
                    {key === "pending_approvals" && <Chip label={pendingApprovals} color="warning" size="small" />}
                    {typeof total === "number" && <Chip label={total} size="small" />}
                  </Box>
                }
              />
            ))}
          </Box>

          <MainCard title="Contracts Overview" sx={{ my: 3 }}>
            <Stack spacing={2}>
              {total === 0 && (
                <Typography color="text.secondary">No contracts found. Create your first contract.</Typography>
              )}

              <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap" }}>
                <Box sx={{ flex: 1, minWidth: "250px" }}>
                  <Typography variant="body2" color="text.secondary">Status</Typography>
                  <Stack direction="row" spacing={1}>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "primary.light", color: "primary.main" }}>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>Active</Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "primary.light", color: "primary.main", ml: 1 }}>
                      <Typography variant="body2">{active}</Typography>
                    </Box>
                  </Stack>
                  <Box sx={{ p: 1, borderRadius: 1, bgcolor: "secondary.light", color: "secondary.main", my: 1 }}>
                    <Typography variant="body1">Expired</Typography>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "secondary.light", color: "secondary.main" }}>
                      <Typography variant="body2">{expired}</Typography>
                    </Box>
                  </Box>
                </Box>

                <Box sx={{ flex: 1, minWidth: "250px" }}>
                  <Typography variant="body2" color="text.secondary">Risk</Typography>
                  <Stack direction="row" spacing={1}>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "error.light", color: "error.main" }}>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>High-Risk</Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "error.light", color: "error.main", ml: 1 }}>
                      <Typography variant="body2">{highRisk}</Typography>
                    </Box>
                  </Stack>
                  <Box sx={{ p: 1, borderRadius: 1, bgcolor: "warning.light", color: "warning.main", my: 1 }}>
                    <Typography variant="body1">Expiring Soon</Typography>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "warning.light", color: "warning.main" }}>
                      <Typography variant="body2">{expiring}</Typography>
                    </Box>
                  </Box>
                </Box>

                <Box sx={{ flex: 1, minWidth: "250px" }}>
                  <Typography variant="body2" color="text.secondary">Activity</Typography>
                  <Stack direction="row" spacing={1}>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "warning.light", color: "warning.main" }}>
                      <Typography variant="body1" sx={{ fontWeight: 500 }}>Under Review</Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "warning.light", color: "warning.main", ml: 1 }}>
                      <Typography variant="body2">{underReview}</Typography>
                    </Box>
                  </Stack>
                  <Box sx={{ p: 1, borderRadius: 1, bgcolor: "primary.light", color: "primary.main", my: 1 }}>
                    <Typography variant="body1">Pending Obligations</Typography>
                    <Box sx={{ p: 1, borderRadius: 1, bgcolor: "primary.light", color: "primary.main" }}>
                      <Typography variant="body2">{pendingObligations}</Typography>
                    </Box>
                  </Box>
                </Box>
              </Stack>
            </Stack>
          </MainCard>
        </Stack>
      </MainCard>
    </Box>
  );
}