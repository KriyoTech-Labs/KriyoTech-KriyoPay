"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { MainCard } from "@/mantis";
import {
  reconciliationApi,
  type ReconciliationMatch,
} from "@/features/reconciliation/api";
import {
  ReconciliationHeader,
  StatusChip,
} from "@/features/reconciliation/components";

export default function ReconciliationMatchesPage() {
  const [matches, setMatches] = useState<ReconciliationMatch[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<ReconciliationMatch | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    reconciliationApi
      .matches()
      .then(setMatches)
      .catch((reason: Error) => setError(reason.message));
  }, []);
  useEffect(load, [load]);

  const decide = async (decision: string) => {
    if (!deciding) return;
    setBusy(true);
    setError("");
    try {
      await reconciliationApi.decideMatch(deciding.id, decision, note);
      setMessage(`Match marked ${decision}. Invoice approval was not changed.`);
      setDeciding(null);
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
      <ReconciliationHeader
        title="Match review"
        description="Inspect deterministic evidence and advisory candidates. Decisions are recorded in the audit log and never approve invoices automatically."
      />
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {message && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {message}
        </Alert>
      )}
      <MainCard title="Reconciliation results">
        {busy && <LinearProgress sx={{ mb: 2 }} />}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Invoice</TableCell>
              <TableCell>Vendor</TableCell>
              <TableCell>Outcome</TableCell>
              <TableCell>Confidence</TableCell>
              <TableCell>Decision</TableCell>
              <TableCell align="right">Details</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {matches.map((row) => (
              <FragmentRow
                key={row.id}
                row={row}
                expanded={expanded === row.id}
                onToggle={() =>
                  setExpanded(expanded === row.id ? null : row.id)
                }
                onDecide={() => setDeciding(row)}
              />
            ))}
          </TableBody>
        </Table>
        {matches.length === 0 && (
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            Run a reconciliation session to see results.
          </Typography>
        )}
      </MainCard>
      <Dialog
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Record match decision</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              This records a reconciliation review decision only. Use the
              invoice approval workflow for payment approval.
            </Typography>
            <TextField
              label="Note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              multiline
              minRows={3}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeciding(null)}>Cancel</Button>
          <Button
            color="warning"
            disabled={busy}
            onClick={() => decide("SENT_FOR_REVIEW")}
          >
            Send for review
          </Button>
          <Button
            color="error"
            disabled={busy}
            onClick={() => decide("REJECTED")}
          >
            Reject
          </Button>
          <Button disabled={busy} onClick={() => decide("APPROVED")}>
            Approve match
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function FragmentRow({
  row,
  expanded,
  onToggle,
  onDecide,
}: {
  row: ReconciliationMatch;
  expanded: boolean;
  onToggle: () => void;
  onDecide: () => void;
}) {
  return (
    <>
      <TableRow hover>
        <TableCell>{row.invoice_number}</TableCell>
        <TableCell>{row.vendor_name}</TableCell>
        <TableCell>
          <StatusChip value={row.outcome} />
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <span>{row.confidence ?? "—"}</span>
            <Chip size="small" label={row.confidence_band} />
          </Stack>
        </TableCell>
        <TableCell>
          <StatusChip value={row.decision} />
        </TableCell>
        <TableCell align="right">
          <Button size="small" onClick={onToggle}>
            {expanded ? "Hide" : "Evidence"}
          </Button>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={6} sx={{ py: 0 }}>
          <Collapse in={expanded} unmountOnExit>
            <Box sx={{ py: 2 }}>
              <Typography variant="subtitle2" gutterBottom>
                Evidence checks
              </Typography>
              <Table size="small" sx={{ mb: 2 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Field</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Expected</TableCell>
                    <TableCell>Actual</TableCell>
                    <TableCell>Source</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {row.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.field_name}</TableCell>
                      <TableCell>{item.status}</TableCell>
                      <TableCell>{item.expected || "—"}</TableCell>
                      <TableCell>{item.actual || "—"}</TableCell>
                      <TableCell>{item.source || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {String(
                  row.explanation?.note ??
                    "Deterministic rule outcome recorded; ML output is advisory only.",
                )}
              </Typography>
              <Button size="small" variant="outlined" onClick={onDecide}>
                Record decision
              </Button>
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}
