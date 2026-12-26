"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Chip,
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
import {
  ruleReconciliationApi,
  type ReconciliationDetail,
  type RuleRun,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
  RuleChip,
  StatusChip,
  formatMoney,
} from "@/features/rule-reconciliation/components";

const RESOLUTION_ACTIONS = [
  { value: "ACCEPT_VARIANCE", label: "Accept variance (audited override)" },
  { value: "CORRECT_AND_RERUN", label: "Correct data & re-run" },
  { value: "REJECT", label: "Reject invoice" },
  { value: "MARK_FALSE_POSITIVE", label: "Mark false positive" },
];

export default function RuleInvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const [detail, setDetail] = useState<ReconciliationDetail | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [resolutionAction, setResolutionAction] = useState("ACCEPT_VARIANCE");
  const [resolutionNote, setResolutionNote] = useState("");

  const load = useCallback(() => {
    ruleReconciliationApi
      .invoice(id)
      .then((data) => {
        setDetail(data);
        setSelectedRunId((prev) => prev || data.last_run?.id || "");
      })
      .catch((reason: Error) => setError(reason.message));
  }, [id]);

  useEffect(load, [load]);

  const run: RuleRun | undefined =
    detail?.runs.find((entry) => entry.id === selectedRunId) ?? detail?.last_run ?? undefined;

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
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
        title={`Invoice ${detail?.invoice_number ?? ""}`}
        description="Rule-by-rule deterministic comparison across invoice, purchase order and goods receipt."
        actions={
          <>
            <Button component={Link} href="/rule-reconciliation/invoices" variant="outlined">
              Back to register
            </Button>
            <Button variant="contained" disabled={busy} onClick={() => act(() => ruleReconciliationApi.runRules(id))}>
              Re-run rules
            </Button>
            <Button variant="outlined" disabled={busy} onClick={() => act(() => ruleReconciliationApi.submitForApproval(id))}>
              Submit for approval
            </Button>
            <Button color="success" variant="outlined" disabled={busy} onClick={() => act(() => ruleReconciliationApi.approve(id, note))}>
              Approve
            </Button>
            <Button color="error" variant="outlined" disabled={busy} onClick={() => act(() => ruleReconciliationApi.reject(id, note || "Rejected by reviewer"))}>
              Reject
            </Button>
          </>
        }
      />
      <RuleNav />
      <ErrorNotice error={error} />

      {detail ? (
        <>
          <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
              <Box>
                <Typography variant="body2">
                  <strong>Supplier:</strong> {detail.vendor_name || detail.supplier_name || "—"} ·{" "}
                  <strong>GSTIN:</strong> {detail.supplier_gstin || "—"}
                </Typography>
                <Typography variant="body2">
                  <strong>PO:</strong> {detail.po_number || "—"} · <strong>Invoice date:</strong> {detail.invoice_date ?? "—"} ·{" "}
                  <strong>Due:</strong> {detail.due_date ?? "—"}
                </Typography>
                <Typography variant="body2">
                  <strong>Taxable:</strong> {formatMoney(detail.taxable_total)} · <strong>GST:</strong> {formatMoney(detail.gst_total)} ·{" "}
                  <strong>Total:</strong> {formatMoney(detail.invoice_total)}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <StatusChip status={detail.status} />
                <StatusChip status={detail.approval_status} />
                <Typography variant="caption">Run #{detail.run_number}</Typography>
              </Stack>
            </Stack>
            <TextField
              size="small"
              label="Approval / rejection note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              fullWidth
              sx={{ mt: 2 }}
            />
          </Paper>

          <Stack direction="row" spacing={2} sx={{ alignItems: "center", mb: 2 }}>
            <TextField
              select
              size="small"
              label="Run snapshot"
              value={selectedRunId}
              onChange={(e) => setSelectedRunId(e.target.value)}
              sx={{ minWidth: 260 }}
            >
              {detail.runs.map((entry) => (
                <MenuItem key={entry.id} value={entry.id}>
                  Run #{entry.run_number} — {entry.status} ({entry.rules_version})
                </MenuItem>
              ))}
            </TextField>
            {run ? (
              <Typography variant="body2" color="text.secondary">
                {run.summary.rules_passed} passed · {run.summary.rules_failed} failed · {run.summary.rules_warned} warnings · {run.summary.exceptions} exceptions
              </Typography>
            ) : null}
          </Stack>

          {run ? (
            <>
              <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
                Rule-by-rule comparison
              </Typography>
              <Paper variant="outlined" sx={{ mb: 3, overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Field</TableCell>
                      <TableCell>Invoice</TableCell>
                      <TableCell>Purchase Order</TableCell>
                      <TableCell>GRN</TableCell>
                      <TableCell>Result</TableCell>
                      <TableCell>Rule</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {run.comparison_rows.map((row) => (
                      <TableRow key={row.field} hover>
                        <TableCell><strong>{row.field}</strong></TableCell>
                        <TableCell>{row.invoice}</TableCell>
                        <TableCell>{row.purchase_order}</TableCell>
                        <TableCell>{row.grn}</TableCell>
                        <TableCell><RuleChip status={row.result} /></TableCell>
                        <TableCell><Typography variant="caption">{row.rule}</Typography></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Paper>

              <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
                Rule results
              </Typography>
              <Paper variant="outlined" sx={{ mb: 3, overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Rule</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Expected</TableCell>
                      <TableCell>Actual</TableCell>
                      <TableCell>Difference / Tolerance</TableCell>
                      <TableCell>Message</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {run.rule_results.map((result) => (
                      <TableRow key={result.rule_code} hover>
                        <TableCell><strong>{result.rule_code.replaceAll("_", " ")}</strong></TableCell>
                        <TableCell><RuleChip status={result.status} /></TableCell>
                        <TableCell>{result.expected || "—"}</TableCell>
                        <TableCell>{result.actual || "—"}</TableCell>
                        <TableCell>{result.difference || "—"} / {result.tolerance || "—"}</TableCell>
                        <TableCell>{result.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Paper>

              {run.line_comparisons.length ? (
                <>
                  <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
                    Line-level comparison
                  </Typography>
                  <Paper variant="outlined" sx={{ mb: 3, overflowX: "auto" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Status</TableCell>
                          <TableCell>Ordered</TableCell>
                          <TableCell>Received</TableCell>
                          <TableCell>Invoiced</TableCell>
                          <TableCell>PO Rate</TableCell>
                          <TableCell>Invoice Rate</TableCell>
                          <TableCell>Exceptions</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {run.line_comparisons.map((line, idx) => (
                          <TableRow key={idx} hover>
                            <TableCell><StatusChip status={line.status} /></TableCell>
                            <TableCell>{line.values.ordered_quantity ?? "—"}</TableCell>
                            <TableCell>{line.values.received_quantity ?? "—"}</TableCell>
                            <TableCell>{line.values.invoiced_quantity ?? "—"}</TableCell>
                            <TableCell>{line.values.po_rate ?? "—"}</TableCell>
                            <TableCell>{line.values.invoice_rate ?? "—"}</TableCell>
                            <TableCell>{line.exceptions.join(", ") || "—"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Paper>
                </>
              ) : null}
            </>
          ) : (
            <Alert severity="info" sx={{ mb: 3 }}>
              No rule runs recorded yet. Review extracted data and click “Re-run rules” to evaluate all 7 rules.
            </Alert>
          )}

          <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
            Exceptions & manual resolution
          </Typography>
          {detail.exceptions.length ? (
            <Stack spacing={2} sx={{ mb: 3 }}>
              {detail.exceptions.map((exc) => (
                <Paper key={exc.id} variant="outlined" sx={{ p: 2 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
                    <strong>{exc.code.replaceAll("_", " ")}</strong>
                    <StatusChip status={exc.status} />
                    <Chip size="small" color={exc.severity === "HIGH" ? "error" : "warning"} label={exc.severity} />
                  </Stack>
                  <Typography variant="body2">{exc.description}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    Expected: {exc.expected_value || "—"} · Actual: {exc.actual_value || "—"}
                  </Typography>
                  {exc.resolution_note ? (
                    <Alert severity="success" sx={{ mt: 1 }}>
                      {exc.resolution_action}: {exc.resolution_note}
                    </Alert>
                  ) : (
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 2 }}>
                      <TextField
                        select
                        size="small"
                        label="Resolution action"
                        value={resolutionAction}
                        onChange={(e) => setResolutionAction(e.target.value)}
                        sx={{ minWidth: 260 }}
                      >
                        {RESOLUTION_ACTIONS.map((option) => (
                          <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
                        ))}
                      </TextField>
                      <TextField
                        size="small"
                        label="Justification (required)"
                        value={resolutionNote}
                        onChange={(e) => setResolutionNote(e.target.value)}
                        fullWidth
                      />
                      <Button
                        variant="contained"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            await ruleReconciliationApi.resolveException(exc.id, resolutionAction, resolutionNote);
                            setResolutionNote("");
                          })
                        }
                      >
                        Save resolution
                      </Button>
                    </Stack>
                  )}
                </Paper>
              ))}
            </Stack>
          ) : (
            <Alert severity="success" sx={{ mb: 3 }}>No exceptions recorded for this invoice.</Alert>
          )}

          <Typography variant="h6" sx={{ fontWeight: 700 }} gutterBottom>
            Invoice line items
          </Typography>
          <Paper variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>#</TableCell>
                  <TableCell>Item</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="right">Qty</TableCell>
                  <TableCell align="right">Rate</TableCell>
                  <TableCell align="right">Taxable</TableCell>
                  <TableCell align="right">CGST</TableCell>
                  <TableCell align="right">SGST</TableCell>
                  <TableCell align="right">IGST</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {detail.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>{line.line_no}</TableCell>
                    <TableCell>{line.item_code || "—"}</TableCell>
                    <TableCell>{line.description}</TableCell>
                    <TableCell align="right">{line.quantity}</TableCell>
                    <TableCell align="right">{line.rate}</TableCell>
                    <TableCell align="right">{line.taxable_value}</TableCell>
                    <TableCell align="right">{line.cgst_amount}</TableCell>
                    <TableCell align="right">{line.sgst_amount}</TableCell>
                    <TableCell align="right">{line.igst_amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </>
      ) : null}
    </Box>
  );
}
