"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Box,
  Button,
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
import {
  ruleReconciliationApi,
  type Paginated,
  type ReconciliationSummary,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
  StatusChip,
  formatMoney,
} from "@/features/rule-reconciliation/components";

export default function RuleApprovalsPage() {
  const [rows, setRows] = useState<Paginated<ReconciliationSummary> | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    ruleReconciliationApi
      .invoices({ approval_status: "PENDING", page_size: "50" })
      .then(setRows)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setNote("");
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <RulePageHeader
        title="Reconciliation approvals"
        description="Only invoices with all blocking exceptions resolved can be submitted and approved. Approved invoices become eligible for payment in the separate payment workflow."
      />
      <RuleNav />
      <ErrorNotice error={error} />

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <TextField
          size="small"
          label="Approval / rejection note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          fullWidth
        />
      </Paper>

      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Invoice</TableCell>
              <TableCell>Supplier</TableCell>
              <TableCell>PO</TableCell>
              <TableCell align="right">Total</TableCell>
              <TableCell>Reconciliation</TableCell>
              <TableCell>Approval</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(rows?.results ?? []).map((row) => (
              <TableRow key={row.id} hover>
                <TableCell>
                  <Link href={`/rule-reconciliation/invoices/${row.id}`}>{row.invoice_number}</Link>
                </TableCell>
                <TableCell>{row.vendor_name || row.supplier_name}</TableCell>
                <TableCell>{row.po_number || "—"}</TableCell>
                <TableCell align="right">{formatMoney(row.invoice_total)}</TableCell>
                <TableCell><StatusChip status={row.status} /></TableCell>
                <TableCell><StatusChip status={row.approval_status} /></TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                    <Button
                      size="small"
                      color="success"
                      variant="contained"
                      disabled={busy}
                      onClick={() => act(() => ruleReconciliationApi.approve(row.id, note))}
                    >
                      Approve
                    </Button>
                    <Button
                      size="small"
                      color="error"
                      variant="outlined"
                      disabled={busy}
                      onClick={() => act(() => ruleReconciliationApi.reject(row.id, note || "Rejected by approver"))}
                    >
                      Reject
                    </Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
            {!rows?.results.length ? (
              <TableRow>
                <TableCell colSpan={7} align="center">No invoices are pending approval.</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}
