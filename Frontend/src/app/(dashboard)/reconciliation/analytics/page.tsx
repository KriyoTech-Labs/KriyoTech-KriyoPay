"use client";

import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { MainCard } from "@/mantis";
import {
  reconciliationApi,
  type ReportRow,
} from "@/features/reconciliation/api";
import { ReconciliationHeader } from "@/features/reconciliation/components";

const reports = [
  ["vendor-spend", "Vendor spend"],
  ["price-variance", "Price variance"],
  ["quantity-variance", "Quantity variance"],
  ["duplicate-invoice", "Duplicate invoices"],
  ["gst-discrepancy", "GST discrepancy"],
  ["unmatched-transactions", "Unmatched bank transactions"],
  ["pending-approval", "Pending approval"],
  ["reconciliation-summary", "Reconciliation summary"],
] as const;

export default function ReconciliationAnalyticsPage() {
  const [name, setName] = useState<string>("vendor-spend");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [error, setError] = useState("");

  const payload = (format: string) => ({
    name,
    format,
    from_date: from || null,
    to_date: to || null,
  });

  const preview = async () => {
    setError("");
    try {
      const response = await reconciliationApi.report(payload("json"));
      const body = await response.json();
      setRows(body.rows ?? []);
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const download = async (format: string) => {
    setError("");
    try {
      await reconciliationApi.downloadReport(payload(format));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  return (
    <Box>
      <ReconciliationHeader
        title="Reconciliation analytics"
        description="Build and export controlled, tenant-scoped reconciliation reports."
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <MainCard title="Report builder" sx={{ mb: 3 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <TextField
            select
            label="Report"
            value={name}
            onChange={(event) => setName(event.target.value)}
            size="small"
            sx={{ minWidth: 240 }}
          >
            {reports.map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="From"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            size="small"
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="To"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            size="small"
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Button variant="contained" onClick={preview}>
            Preview
          </Button>
        </Stack>
      </MainCard>
      <MainCard
        title="Report rows"
        secondary={
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => download("csv")}>
              CSV
            </Button>
            <Button size="small" onClick={() => download("xlsx")}>
              Excel
            </Button>
            <Button size="small" onClick={() => download("pdf")}>
              PDF
            </Button>
          </Stack>
        }
      >
        <Table size="small">
          <TableHead>
            <TableRow>
              {rows.length ? (
                Object.keys(rows[0]).map((key) => (
                  <TableCell key={key}>{key.replaceAll("_", " ")}</TableCell>
                ))
              ) : (
                <TableCell>No rows</TableCell>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={index}>
                {Object.values(row).map((value, cellIndex) => (
                  <TableCell key={cellIndex}>{String(value ?? "")}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </MainCard>
    </Box>
  );
}
