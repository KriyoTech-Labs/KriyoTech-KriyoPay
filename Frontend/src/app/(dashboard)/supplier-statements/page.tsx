"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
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
import { apiFetch, activeBranchId } from "@/lib/api";
import { FinancialHeader } from "@/components/financial-ui";
import { apiError } from "@/lib/finance";
import { useDialogs } from "@/components/dialogs";

type Candidate = {
  target_type: string;
  target_id: string;
  reference: string;
  date: string;
  amount: string;
  amount_difference: string;
  date_difference_days: number;
  exact_amount: boolean;
  note_kind: string | null;
  description: string;
  reference_match: boolean;
  already_linked: boolean;
  reasons: string[];
};
type Line = {
  id: string;
  date: string;
  reference: string;
  description: string;
  amount: string;
  status: string;
  target_type: string;
  target_id: string | null;
  review_note: string;
};
type Statement = {
  id: string;
  vendor: string;
  filename: string;
  imported_at: string;
  line_count: number;
  matched_count: number;
  unmatched_count: number;
  disputed_count: number;
  matched_amount: string;
  unmatched_amount: string;
  disputed_amount: string;
  lines: Line[];
};

export default function SupplierStatementsPage() {
  const { notice } = useDialogs();
  const [statements, setStatements] = useState<Statement[]>([]),
    [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [vendorId, setVendorId] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [columns, setColumns] = useState({
    date: "date",
    reference: "reference",
    description: "description",
    amount: "amount",
  });
  const [selected, setSelected] = useState<Line | null>(null),
    [candidates, setCandidates] = useState<Candidate[]>([]),
    [reason, setReason] = useState("");
  const load = useCallback(async () => {
    const [s, v] = await Promise.all([
      apiFetch("/supplier-statements"),
      apiFetch("/vendors"),
    ]);
    const sd = await s.json(),
      vd = await v.json();
    if (!s.ok) throw new Error(apiError(sd, "Could not load statements"));
    setStatements(sd.statements || []);
    setVendors(Array.isArray(vd) ? vd : vd.results || []);
  }, []);
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [load]);
  async function importFile(event: React.FormEvent) {
    event.preventDefault();
    if (!file || !vendorId) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("vendor_id", vendorId);
      Object.entries(columns).forEach(([key, value]) =>
        form.set(`${key}_column`, value.trim()),
      );
      const branch = activeBranchId();
      if (branch) form.set("branch_id", branch);
      const res = await apiFetch("/supplier-statements", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(apiError(data, "Import failed"));
      notice(
        data.duplicate_import
          ? "This supplier statement was already imported."
          : `${data.imported_rows} supplier statement lines imported.`,
        data.duplicate_import ? "info" : "success",
      );
      setFile(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  async function inspect(line: Line) {
    setSelected(line);
    setCandidates([]);
    setReason("");
    setBusy(true);
    try {
      const res = await apiFetch(
        `/supplier-statements?candidates_for=${line.id}`,
      );
      const data = await res.json();
      if (!res.ok)
        throw new Error(apiError(data, "Could not load match suggestions"));
      setCandidates(data.candidates || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load suggestions");
    } finally {
      setBusy(false);
    }
  }
  async function decide(
    action: "match" | "dispute" | "unmatch" | "reopen",
    candidate?: Candidate,
  ) {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch("/supplier-statements", {
        method: "PATCH",
        body: JSON.stringify({
          line_id: selected.id,
          action,
          target_type: candidate?.target_type,
          target_id: candidate?.target_id,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(apiError(data, "Could not save review"));
      setSelected(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save review");
    } finally {
      setBusy(false);
    }
  }
  async function downloadReport(statement: Statement) {
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch(
        `/supplier-statements?export_for=${statement.id}`,
      );
      if (!res.ok)
        throw new Error(
          apiError(await res.json(), "Could not download report"),
        );
      const url = URL.createObjectURL(await res.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = `supplier-reconciliation-${statement.id}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download report");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack spacing={2} sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
      <FinancialHeader
        title="Supplier statement reconciliation"
        description="Compare supplier statement lines with recorded invoices, approved notes, and payments. Suggestions require finance review; matches do not change accounting balances."
      />
      {error && <Alert severity="error">{error}</Alert>}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Import a supplier statement
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Upload CSV or XLSX with date, description, and amount columns. Amounts
          are matched by absolute value; confirm debit and credit meaning with
          the supplier before accepting.
        </Typography>
        <Box
          component="form"
          onSubmit={importFile}
          sx={{
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            gap: 2,
            alignItems: { md: "center" },
          }}
        >
          <TextField
            select
            size="small"
            label="Supplier"
            value={vendorId}
            onChange={(e) => setVendorId(e.target.value)}
            sx={{ minWidth: 240 }}
          >
            {vendors.map((v) => (
              <MenuItem key={v.id} value={v.id}>
                {v.name}
              </MenuItem>
            ))}
          </TextField>
          <input
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={busy || !file || !vendorId}
          >
            Import statement
          </Button>
        </Box>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ mt: 2 }}
        >
          {Object.entries(columns).map(([key, value]) => (
            <TextField
              key={key}
              size="small"
              label={`${key[0].toUpperCase()}${key.slice(1)} header`}
              value={value}
              onChange={(e) =>
                setColumns((current) => ({ ...current, [key]: e.target.value }))
              }
            />
          ))}
        </Stack>
      </Paper>
      {statements.map((statement) => (
        <Paper
          variant="outlined"
          key={statement.id}
          sx={{ p: 2, overflowX: "auto" }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              mb: 1,
            }}
          >
            <div>
              <Typography variant="h6">
                {statement.vendor} · {statement.filename}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {statement.line_count} lines · {statement.matched_count} matched
                ({statement.matched_amount}) · {statement.unmatched_count}{" "}
                unmatched ({statement.unmatched_amount}) ·{" "}
                {statement.disputed_count} disputed ({statement.disputed_amount}
                )
              </Typography>
            </div>
            <Button
              variant="outlined"
              disabled={busy}
              onClick={() => void downloadReport(statement)}
            >
              Download reconciliation CSV
            </Button>
          </Box>
          <Typography variant="caption" color="text.secondary">
            Totals retain the statement’s signed amounts and currency units.
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                {[
                  "Date",
                  "Reference",
                  "Description",
                  "Amount",
                  "Status",
                  "Review",
                ].map((x) => (
                  <TableCell key={x}>{x}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {statement.lines.map((line) => (
                <TableRow key={line.id} hover>
                  <TableCell>{line.date}</TableCell>
                  <TableCell>{line.reference || "—"}</TableCell>
                  <TableCell>{line.description}</TableCell>
                  <TableCell>{line.amount}</TableCell>
                  <TableCell>{line.status}</TableCell>
                  <TableCell>
                    {line.status === "UNMATCHED" ? (
                      <Button size="small" onClick={() => void inspect(line)}>
                        Review matches
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        onClick={() => {
                          setSelected(line);
                          setCandidates([]);
                          setReason("");
                        }}
                      >
                        {line.status === "MATCHED"
                          ? "Correct / undo match"
                          : "Review dispute"}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      ))}
      {selected && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="h6">
            {selected.status === "MATCHED"
              ? "Correct matched line"
              : selected.status === "DISPUTED"
                ? "Review disputed line"
                : "Review match suggestions"}
            : {selected.description} · {selected.amount}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Statement reference: {selected.reference || "Not provided"}.{" "}
            {selected.status === "MATCHED"
              ? `Current link: ${selected.target_type} ${selected.target_id}.`
              : "Review evidence before linking. The source invoice, note, or payment is not modified."}
          </Typography>
          {selected.status === "UNMATCHED" &&
            (candidates.length === 0 ? (
              <Typography color="text.secondary">
                No likely records found. You can dispute this statement line
                with a reason.
              </Typography>
            ) : (
              candidates.map((candidate) => (
                <Box
                  key={candidate.target_type + candidate.target_id}
                  sx={{
                    display: "flex",
                    flexDirection: { xs: "column", md: "row" },
                    gap: 1,
                    alignItems: { md: "center" },
                    py: 1,
                    borderBottom: "1px solid #eee",
                  }}
                >
                  <Typography sx={{ flex: 1 }}>
                    {candidate.target_type}
                    {candidate.note_kind
                      ? ` (${candidate.note_kind})`
                      : ""} · {candidate.reference || candidate.description} ·{" "}
                    {candidate.date} ({candidate.date_difference_days} days) ·
                    expected {candidate.amount} · difference{" "}
                    {candidate.amount_difference}
                    {candidate.reference_match
                      ? " · Exact reference"
                      : " · Reference differs"}
                    {candidate.exact_amount
                      ? " · Exact amount"
                      : " · Amount differs; review or dispute"}
                    {candidate.already_linked ? " · Already linked" : ""}
                  </Typography>
                  <Button
                    size="small"
                    disabled={
                      busy ||
                      candidate.already_linked ||
                      !candidate.exact_amount
                    }
                    onClick={() => void decide("match", candidate)}
                  >
                    Match
                  </Button>
                </Box>
              ))
            ))}
          <TextField
            fullWidth
            size="small"
            label={
              selected.status === "MATCHED"
                ? "Reason for correcting this match"
                : "Review note / dispute reason"
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            sx={{ my: 1 }}
          />
          <Stack direction="row" spacing={1}>
            {selected.status === "UNMATCHED" && (
              <Button
                color="warning"
                disabled={busy || reason.trim().length < 3}
                onClick={() => void decide("dispute")}
              >
                Mark disputed
              </Button>
            )}
            {selected.status === "MATCHED" && (
              <Button
                color="warning"
                disabled={busy || reason.trim().length < 3}
                onClick={() => void decide("unmatch")}
              >
                Undo match
              </Button>
            )}
            {selected.status === "DISPUTED" && (
              <Button
                disabled={busy || reason.trim().length < 3}
                onClick={() => void decide("reopen")}
              >
                Reopen line
              </Button>
            )}
            <Button onClick={() => setSelected(null)}>Close</Button>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
