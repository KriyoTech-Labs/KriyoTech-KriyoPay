"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { MainCard } from "@/mantis";
import {
  KpiCard,
  ReconciliationHeader,
  StatusChip,
} from "@/features/ap/components";
import {
  reconciliationApi,
  type ReconciliationOverview,
} from "@/features/reconciliation/api";

const kpiLabels: Record<string, string> = {
  total_invoices_processed: "Invoices in scope",
  total_reconciled: "Reconciled",
  auto_reconciliation_rate: "Auto-reconciliation rate (%)",
  pending_reconciliation: "Pending review",
  total_exceptions: "Open exceptions",
  blocking_exceptions: "Blocking exceptions",
  potential_duplicate_amount: "Potential duplicate value",
  total_discrepancy_value: "Discrepancy value",
  outstanding_payables: "Outstanding payables",
};

export default function APInvoiceInboxPage() {
  const [data, setData] = useState<ReconciliationOverview | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    reconciliationApi
      .overview()
      .then(setData)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(load, [load]);

  const monthly = data?.charts.monthly_processing ?? [];
  const peak = Math.max(1, ...monthly.map((row) => row.processed));

  return (
    <Box>
      <ReconciliationHeader
        title="Accounts Payable Inbox"
        description="Centralized invoice intake with intelligent processing, GL coding, and duplicate detection."
        actions={
          <Stack direction="row" spacing={1}>
            <Button
              component={Link}
              href="/ap/invoices/upload"
              variant="outlined"
            >
              Upload Invoice
            </Button>
            <Button
              component={Link}
              href="/ap/invoices/pending"
              variant="contained"
            >
              Process
            </Button>
            <Button component={Link} href="/ap/analytics" variant="contained">
              Analytics
            </Button>
          </Stack>
        }
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {!data && !error && <LinearProgress />}
      {data && (
        <Stack spacing={3}>
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                lg: "repeat(3, 1fr)",
              },
            }}
          >
            {Object.entries(data.kpis).map(([key, value]) => (
              <KpiCard key={key} label={kpiLabels[key] ?? key} value={value} />
            ))}
          </Box>
          <MainCard title="Monthly processing">
            <Stack spacing={1.5}>
              {monthly.length === 0 && (
                <Typography color="text.secondary">
                  No invoices in the selected scope.
                </Typography>
              )}
              {monthly.map((row) => (
                <Box key={row.month}>
                  <Stack
                    direction="row"
                    sx={{ justifyContent: "space-between" }}
                  >
                    <Typography variant="body2">{row.month}</Typography>
                    <Typography variant="body2">
                      {row.reconciled} / {row.processed} reconciled ·{" "}
                      {row.value}
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={(row.processed / peak) * 100}
                    sx={{ mt: 0.5 }}
                  />
                </Box>
              ))}
            </Stack>
          </MainCard>
          <MainCard title="Exception categories">
            <Table size="small">
              <TableBody>
                {data.charts.exception_categories.map((row) => (
                  <TableRow key={row.code}>
                    <TableCell>{row.code.replaceAll("_", " ")}</TableCell>
                    <TableCell align="right">{row.count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </MainCard>
          <MainCard title="Spend leakage signals">
            <Table size="small">
              <TableBody>
                {data.charts.spend_leakage.map((row) => (
                  <TableRow key={row.code}>
                    <TableCell>{row.code.replaceAll("_", " ")}</TableCell>
                    <TableCell align="right">
                      {row.count} · {row.amount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </MainCard>
          <MainCard
            title="Vendor discrepancies"
            secondary={<StatusChip value="REVIEW_REQUIRED" />}
          >
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Vendor</TableCell>
                  <TableCell align="right">Exceptions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.charts.vendor_discrepancies.map((row, index) => (
                  <TableRow key={`${row.vendor}-${index}`}>
                    <TableCell>{row.vendor}</TableCell>
                    <TableCell align="right">{row.count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </MainCard>
          <MainCard title="Potential duplicates">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Invoice</TableCell>
                  <TableCell>Vendor</TableCell>
                  <TableCell>Dupe Type</TableCell>
                  <TableCell>Confidence</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.charts.potential_duplicates?.map((row, index) => (
                  <TableRow key={`${row.id}-${index}`}>
                    <TableCell>{row.invoice_number}</TableCell>
                    <TableCell>{row.vendor_name}</TableCell>
                    <TableCell>
                      <StatusChip value={row.dupe_type} />
                    </TableCell>
                    <TableCell align="right">
                      {row.confidence?.toFixed(2) ?? "—"}
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        onClick={() =>
                          (window.location.href = `/ap/invoices/${row.id}`)
                        }
                      >
                        Review
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </MainCard>
        </Stack>
      )}
    </Box>
  );
}
