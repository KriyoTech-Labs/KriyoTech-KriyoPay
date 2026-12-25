"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
import {
  ruleReconciliationApi,
  type Paginated,
  type ReconciliationException,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
  StatusChip,
} from "@/features/rule-reconciliation/components";

const ACTIONS = ["ACCEPT_VARIANCE", "CORRECT_AND_RERUN", "REJECT", "MARK_FALSE_POSITIVE"];

export default function RuleExceptionsPage() {
  const [rows, setRows] = useState<Paginated<ReconciliationException> | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("OPEN,ASSIGNED");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [resolutionAction, setResolutionAction] = useState(ACTIONS[0]);
  const [resolutionNote, setResolutionNote] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);

  const load = useCallback(() => {
    const params: Record<string, string> = { page: String(page), page_size: "25" };
    if (status) params.status = status;
    if (search) params.search = search;
    ruleReconciliationApi
      .exceptions(params)
      .then(setRows)
      .catch((reason: Error) => setError(reason.message));
  }, [status, search, page]);

  useEffect(load, [load]);

  const resolve = async (id: string) => {
    setError("");
    try {
      await ruleReconciliationApi.resolveException(id, resolutionAction, resolutionNote);
      setActiveId(null);
      setResolutionNote("");
      load();
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  return (
    <Box>
      <RulePageHeader
        title="Rule exceptions"
        description="Review, assign and resolve rule failures with mandatory written justification. Every override is written to the audit trail."
      />
      <RuleNav />
      <ErrorNotice error={error} />

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField
            select
            size="small"
            label="Status"
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            sx={{ minWidth: 220 }}
          >
            <MenuItem value="">All</MenuItem>
            <MenuItem value="OPEN,ASSIGNED">Open & assigned</MenuItem>
            <MenuItem value="OPEN">Open</MenuItem>
            <MenuItem value="ASSIGNED">Assigned</MenuItem>
            <MenuItem value="RESOLVED">Resolved</MenuItem>
            <MenuItem value="OVERRIDDEN">Overridden</MenuItem>
          </TextField>
          <TextField
            size="small"
            label="Search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Code, invoice, description"
            fullWidth
          />
        </Stack>
      </Paper>

      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Invoice</TableCell>
              <TableCell>Exception</TableCell>
              <TableCell>Expected</TableCell>
              <TableCell>Actual</TableCell>
              <TableCell>Severity</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Resolution</TableCell>
              <TableCell align="right">Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(rows?.results ?? []).map((row) => (
              <TableRow key={row.id} hover>
                <TableCell>
                  <Link href={`/rule-reconciliation/invoices/${row.invoice_id}`}>
                    {row.invoice_number || row.invoice_id.slice(0, 8)}
                  </Link>
                </TableCell>
                <TableCell>
                  <strong>{row.code.replaceAll("_", " ")}</strong>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {row.description}
                  </Typography>
                </TableCell>
                <TableCell>{row.expected_value || "—"}</TableCell>
                <TableCell>{row.actual_value || "—"}</TableCell>
                <TableCell>{row.severity}</TableCell>
                <TableCell><StatusChip status={row.status} /></TableCell>
                <TableCell>
                  {row.resolution_action || "—"}
                  {row.resolution_note ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {row.resolution_note}
                    </Typography>
                  ) : null}
                </TableCell>
                <TableCell align="right">
                  {["OPEN", "ASSIGNED"].includes(row.status) ? (
                    <Button size="small" onClick={() => setActiveId(activeId === row.id ? null : row.id)}>
                      Resolve
                    </Button>
                  ) : "—"}
                </TableCell>
              </TableRow>
            ))}
            {activeId ? (
              <TableRow>
                <TableCell colSpan={8}>
                  <Alert severity="info" sx={{ mb: 2 }}>
                    Record an audited resolution for exception {activeId}. Written justification is mandatory.
                  </Alert>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{}}>
                    <TextField
                      select
                      size="small"
                      label="Resolution action"
                      value={resolutionAction}
                      onChange={(e) => setResolutionAction(e.target.value)}
                      sx={{ minWidth: 260 }}
                    >
                      {ACTIONS.map((action) => (
                        <MenuItem key={action} value={action}>{action.replaceAll("_", " ")}</MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      size="small"
                      label="Justification"
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      fullWidth
                    />
                    <Button variant="contained" onClick={() => resolve(activeId)}>Save</Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ) : null}
            {!rows?.results.length ? (
              <TableRow>
                <TableCell colSpan={8} align="center">No exceptions found.</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Paper>

      <Stack direction="row" sx={{ justifyContent: "space-between", mt: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {rows?.count ?? 0} exceptions · Page {rows?.page ?? 1} of {rows?.num_pages ?? 1}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="outlined" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button size="small" variant="outlined" disabled={page >= (rows?.num_pages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </Stack>
      </Stack>
    </Box>
  );
}
