"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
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
  type Paginated,
  type ReconciliationDetail,
  type ReconciliationSummary,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
  STATUS_OPTIONS,
  StatusChip,
  formatMoney,
} from "@/features/rule-reconciliation/components";

const emptyLine = { item_code: "", description: "", quantity: "1", rate: "0", taxable_value: "0" };

export default function RuleInvoicesPage() {
  const [rows, setRows] = useState<Paginated<ReconciliationSummary> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [ordering, setOrdering] = useState("-created_at");
  const [page, setPage] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<{
    invoice_id: string;
    reconciliation: ReconciliationDetail;
    extraction: { fields: Record<string, string>; lines: unknown[]; warnings: string[]; provider: string };
  } | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({
    supplier_name: "",
    supplier_gstin: "",
    invoice_number: "",
    invoice_date: new Date().toISOString().slice(0, 10),
    due_date: "",
    po_number: "",
    taxable_total: "0.00",
    cgst_total: "0.00",
    sgst_total: "0.00",
    igst_total: "0.00",
    gst_total: "0.00",
    tds_total: "0.00",
    invoice_total: "0.00",
  });
  const [lines, setLines] = useState([{ ...emptyLine }]);
  const [reviewFields, setReviewFields] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    const params: Record<string, string> = {
      page: String(page),
      page_size: "25",
      ordering,
    };
    if (status) params.status = status;
    if (search) params.search = search;
    if (supplier) params.supplier = supplier;
    ruleReconciliationApi
      .invoices(params)
      .then(setRows)
      .catch((reason: Error) => setError(reason.message));
  }, [page, ordering, status, search, supplier]);

  useEffect(load, [load]);

  const handleUpload = async () => {
    if (!uploadFile) return;
    setBusy(true);
    setError("");
    try {
      const result = await ruleReconciliationApi.uploadInvoice(uploadFile);
      setUploadResult(result);
      setReviewFields(result.extraction.fields);
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmExtraction = async () => {
    if (!uploadResult) return;
    setBusy(true);
    setError("");
    try {
      const payload = { ...reviewFields };
      if (payload.taxable_total && payload.gst_total) {
        payload.invoice_total = (
          Number(payload.taxable_total) + Number(payload.gst_total) - Number(payload.tds_total || 0)
        ).toFixed(2);
      }
      await ruleReconciliationApi.reviewInvoice(uploadResult.reconciliation.id, payload);
      setUploadOpen(false);
      setUploadResult(null);
      setUploadFile(null);
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleManualRegister = async () => {
    setBusy(true);
    setError("");
    try {
      await ruleReconciliationApi.registerInvoice({ ...manual, lines });
      setManualOpen(false);
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRun = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      await ruleReconciliationApi.runRules(id);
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
        title="Invoice register"
        description="Upload PDF or Excel invoices, verify extracted fields, then execute the deterministic 7-rule engine."
        actions={
          <>
            <Button variant="contained" onClick={() => { setUploadOpen(true); setUploadResult(null); setUploadFile(null); }}>
              Upload PDF / Excel
            </Button>
            <Button variant="outlined" onClick={() => setManualOpen(true)}>
              Manual entry
            </Button>
          </>
        }
      />
      <RuleNav />
      <ErrorNotice error={error} />

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <TextField
            size="small"
            label="Search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Invoice no, PO no, supplier, GSTIN"
            sx={{ minWidth: 240 }}
          />
          <TextField
            select
            size="small"
            label="Status"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {STATUS_OPTIONS.map((option) => (
              <MenuItem key={option} value={option}>{option.replaceAll("_", " ")}</MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label="Supplier"
            value={supplier}
            onChange={(e) => { setSupplier(e.target.value); setPage(1); }}
          />
          <TextField
            select
            size="small"
            label="Sort by"
            value={ordering}
            onChange={(e) => setOrdering(e.target.value)}
            sx={{ minWidth: 190 }}
          >
            <MenuItem value="-created_at">Newest first</MenuItem>
            <MenuItem value="created_at">Oldest first</MenuItem>
            <MenuItem value="-invoice__invoice_date">Invoice date (desc)</MenuItem>
            <MenuItem value="invoice__invoice_date">Invoice date (asc)</MenuItem>
            <MenuItem value="-invoice__invoice_total">Amount (desc)</MenuItem>
            <MenuItem value="invoice__invoice_total">Amount (asc)</MenuItem>
            <MenuItem value="status">Status</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Invoice</TableCell>
              <TableCell>Supplier / GSTIN</TableCell>
              <TableCell>PO</TableCell>
              <TableCell align="right">Taxable</TableCell>
              <TableCell align="right">Total</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Approval</TableCell>
              <TableCell>Exceptions</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(rows?.results ?? []).map((row) => (
              <TableRow key={row.id} hover>
                <TableCell>
                  <Link href={`/rule-reconciliation/invoices/${row.id}`} style={{ fontWeight: 600 }}>
                    {row.invoice_number || "(unnumbered)"}
                  </Link>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {row.invoice_date ?? "—"}
                  </Typography>
                </TableCell>
                <TableCell>
                  {row.vendor_name || row.supplier_name || "—"}
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {row.supplier_gstin || "—"}
                  </Typography>
                </TableCell>
                <TableCell>{row.po_number || "—"}</TableCell>
                <TableCell align="right">{formatMoney(row.taxable_total)}</TableCell>
                <TableCell align="right">{formatMoney(row.invoice_total)}</TableCell>
                <TableCell><StatusChip status={row.status} /></TableCell>
                <TableCell><StatusChip status={row.approval_status} /></TableCell>
                <TableCell>
                  {row.open_exceptions ? <Chip size="small" color="error" label={row.open_exceptions} /> : "—"}
                </TableCell>
                <TableCell align="right">
                  <Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end" }}>
                    <Button size="small" onClick={() => handleRun(row.id)} disabled={busy}>
                      Run rules
                    </Button>
                    <IconButton size="small" component={Link} href={`/rule-reconciliation/invoices/${row.id}`} aria-label="View details">
                      →
                    </IconButton>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
            {!rows?.results.length ? (
              <TableRow>
                <TableCell colSpan={9} align="center">No invoices found.</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Paper>

      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mt: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {rows?.count ?? 0} invoices · Page {rows?.page ?? 1} of {rows?.num_pages ?? 1}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="outlined" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button size="small" variant="outlined" disabled={page >= (rows?.num_pages ?? 1)} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </Stack>
      </Stack>

      <Dialog open={uploadOpen} onClose={() => setUploadOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Upload invoice (PDF or Excel)</DialogTitle>
        <DialogContent>
          {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
          <Typography variant="body2" color="text.secondary" gutterBottom>
            Conventional text/table parsing only (pypdfium2 and openpyxl, optional Tesseract OCR). No AI extraction is used.
          </Typography>
          <Button variant="outlined" component="label" sx={{ my: 2 }}>
            Choose PDF or XLSX file
            <input
              type="file"
              hidden
              accept=".pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
            />
          </Button>
          {uploadFile ? <Typography variant="body2">Selected: {uploadFile.name}</Typography> : null}
          {uploadResult ? (
            <Box sx={{ mt: 2 }}>
              <Alert severity="info" sx={{ mb: 2 }}>
                Parsed by {uploadResult.extraction.provider}. Review and correct the fields below before running rules.
              </Alert>
              {uploadResult.extraction.warnings.map((warning) => (
                <Alert key={warning} severity="warning" sx={{ mb: 1 }}>{warning}</Alert>
              ))}
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                {["invoice_number", "supplier_name", "supplier_gstin", "po_number", "invoice_date", "due_date", "taxable_total", "cgst_total", "sgst_total", "igst_total", "gst_total", "tds_total", "invoice_total"].map((key) => (
                  <TextField
                    key={key}
                    size="small"
                    label={key.replaceAll("_", " ")}
                    value={reviewFields[key] ?? ""}
                    onChange={(e) => setReviewFields((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                ))}
              </Box>
              <Typography variant="subtitle2" sx={{ mt: 2 }}>
                Extracted line items: {uploadResult.extraction.lines.length}
              </Typography>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUploadOpen(false)}>Cancel</Button>
          {!uploadResult ? (
            <Button variant="contained" onClick={handleUpload} disabled={!uploadFile || busy}>
              Parse invoice
            </Button>
          ) : (
            <Button variant="contained" onClick={handleConfirmExtraction} disabled={busy}>
              Confirm extraction
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog open={manualOpen} onClose={() => setManualOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Register invoice manually</DialogTitle>
        <DialogContent>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, mt: 1 }}>
            {Object.entries(manual).map(([key, value]) => (
              <TextField
                key={key}
                size="small"
                type={key.endsWith("_date") ? "date" : "text"}
                label={key.replaceAll("_", " ")}
                value={value}
                slotProps={key.endsWith("_date") ? { inputLabel: { shrink: true } } : undefined}
                onChange={(e) => setManual((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            ))}
          </Box>
          <Typography variant="subtitle1" sx={{ mt: 3, fontWeight: 600 }}>
            Line items
          </Typography>
          {lines.map((line, index) => (
            <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 1 }}>
              {Object.keys(line).map((key) => (
                <TextField
                  key={key}
                  size="small"
                  label={key.replaceAll("_", " ")}
                  value={line[key as keyof typeof line]}
                  onChange={(e) =>
                    setLines((prev) => prev.map((item, i) => (i === index ? { ...item, [key]: e.target.value } : item)))
                  }
                />
              ))}
              {lines.length > 1 ? (
                <Button color="error" onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}>
                  Remove
                </Button>
              ) : null}
            </Stack>
          ))}
          <Button size="small" onClick={() => setLines((prev) => [...prev, { ...emptyLine }])}>
            Add line
          </Button>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setManualOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleManualRegister} disabled={busy}>
            Register invoice
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
