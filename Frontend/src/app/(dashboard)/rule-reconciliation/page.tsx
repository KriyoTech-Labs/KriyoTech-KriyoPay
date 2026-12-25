"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Box,
  Button,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { BarChart } from "@mui/x-charts/BarChart";
import { LineChart } from "@mui/x-charts/LineChart";
import {
  ruleReconciliationApi,
  type DashboardData,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  KpiCard,
  RuleNav,
  RulePageHeader,
  formatMoney,
} from "@/features/rule-reconciliation/components";

export default function RuleReconciliationDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [supplier, setSupplier] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const load = useCallback(() => {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    if (supplier) params.supplier = supplier;
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    ruleReconciliationApi
      .dashboard(params)
      .then(setData)
      .catch((reason: Error) => setError(reason.message));
  }, [status, supplier, dateFrom, dateTo]);

  useEffect(load, [load]);

  const kpis = data?.kpis;
  const trend = data?.charts.monthly_trend ?? [];
  const statusBreakdown = data?.charts.status_breakdown ?? [];
  const suppliers = data?.charts.supplier_breakdown ?? [];

  return (
    <Box>
      <RulePageHeader
        title="Rule-Based Reconciliation"
        description="Deterministic invoice verification against supplier, PO, GRN, GST and configured tolerances. No AI or model score is involved."
        actions={
          <Button component={Link} href="/rule-reconciliation/invoices" variant="contained">
            Open invoice register
          </Button>
        }
      />
      <RuleNav />
      <ErrorNotice error={error} />

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField
            select
            size="small"
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {statusBreakdown.map((row) => (
              <MenuItem key={row.status} value={row.status}>
                {row.status.replaceAll("_", " ")} ({row.count})
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Supplier"
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder="Name or GSTIN"
          />
          <TextField
            size="small"
            type="date"
            label="Invoice date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            type="date"
            label="Invoice date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Button variant="outlined" onClick={() => { setStatus(""); setSupplier(""); setDateFrom(""); setDateTo(""); }}>
            Clear
          </Button>
        </Stack>
      </Paper>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "repeat(1, 1fr)", sm: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
          gap: 2,
          mb: 3,
        }}
      >
        <KpiCard label="Total invoices" value={kpis?.total_invoices ?? 0} hint={formatMoney(kpis?.total_value)} />
        <KpiCard label="Matched" value={kpis?.matched ?? 0} href="/rule-reconciliation/invoices?status=MATCHED" />
        <KpiCard label="Partially matched" value={kpis?.partially_matched ?? 0} href="/rule-reconciliation/invoices?status=PARTIALLY_MATCHED" />
        <KpiCard label="Mismatched" value={kpis?.mismatched ?? 0} hint={formatMoney(kpis?.mismatched_value)} href="/rule-reconciliation/invoices?status=MISMATCHED" />
        <KpiCard label="Duplicates" value={kpis?.duplicates ?? 0} href="/rule-reconciliation/invoices?status=DUPLICATE" />
        <KpiCard label="Pending approvals" value={kpis?.pending_approvals ?? 0} href="/rule-reconciliation/approvals" />
        <KpiCard label="Reconciled value" value={formatMoney(kpis?.reconciled_value)} hint="Approved for payment" />
        <KpiCard label="Outstanding value" value={formatMoney(kpis?.outstanding_value)} />
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2, mb: 3 }}>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>
            Monthly invoice trend
          </Typography>
          <BarChart
            height={260}
            xAxis={[{ scaleType: "band", data: trend.map((row) => row.month) }]}
            series={[
              { label: "Matched", data: trend.map((row) => row.matched), color: "#16734a" },
              { label: "Mismatched", data: trend.map((row) => row.mismatched), color: "#c0392b" },
              { label: "Other", data: trend.map((row) => row.total - row.matched - row.mismatched), color: "#d99b26" },
            ]}
          />
        </Paper>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>
            Monthly invoice value (INR)
          </Typography>
          <LineChart
            height={260}
            xAxis={[{ scaleType: "point", data: trend.map((row) => row.month) }]}
            series={[{ label: "Invoice value", data: trend.map((row) => Number(row.amount)), color: "#16734a", area: true }]}
          />
        </Paper>
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>
            Status distribution
          </Typography>
          <BarChart
            height={280}
            layout="horizontal"
            yAxis={[{ scaleType: "band", data: statusBreakdown.map((row) => row.status.replaceAll("_", " ")) }]}
            series={[{ label: "Invoices", data: statusBreakdown.map((row) => row.count), color: "#16734a" }]}
          />
        </Paper>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>
            Supplier-wise discrepancies
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Supplier</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Matched</TableCell>
                <TableCell align="right">Mismatched</TableCell>
                <TableCell align="right">Value</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {suppliers.map((row) => (
                <TableRow key={row.supplier}>
                  <TableCell>{row.supplier}</TableCell>
                  <TableCell align="right">{row.total}</TableCell>
                  <TableCell align="right">{row.matched}</TableCell>
                  <TableCell align="right">{row.mismatched}</TableCell>
                  <TableCell align="right">{formatMoney(row.amount)}</TableCell>
                </TableRow>
              ))}
              {!suppliers.length ? (
                <TableRow>
                  <TableCell colSpan={5} align="center">No invoices in scope.</TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </Paper>
      </Box>
    </Box>
  );
}
