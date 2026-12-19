"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
  type LeakageSignal,
} from "@/features/reconciliation/api";
import {
  ReconciliationHeader,
  StatusChip,
} from "@/features/reconciliation/components";

export default function ReconciliationLeakagePage() {
  const [signals, setSignals] = useState<LeakageSignal[]>([]);
  const [active, setActive] = useState<LeakageSignal | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    reconciliationApi
      .leakage()
      .then(setSignals)
      .catch((reason: Error) => setError(reason.message));
  }, []);
  useEffect(load, [load]);

  const decide = async (status: string) => {
    if (!active) return;
    try {
      await reconciliationApi.decideLeakage(active.id, status, note);
      setMessage(`Signal marked ${status}.`);
      setActive(null);
      setNote("");
      load();
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  return (
    <Box>
      <ReconciliationHeader
        title="Spend leakage"
        description="Confirmed signals come from blocking accounting rules. Potential signals are review indicators and are never labelled fraud."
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
      <MainCard title="Detected signals">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Invoice</TableCell>
              <TableCell>Signal</TableCell>
              <TableCell>Class</TableCell>
              <TableCell>Amount</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {signals.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.invoice_number}</TableCell>
                <TableCell>{row.code.replaceAll("_", " ")}</TableCell>
                <TableCell>
                  <StatusChip value={row.classification} />
                </TableCell>
                <TableCell>{row.amount}</TableCell>
                <TableCell>
                  <StatusChip value={row.status} />
                </TableCell>
                <TableCell align="right">
                  <Button size="small" onClick={() => setActive(row)}>
                    Review
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {signals.length === 0 && (
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            No leakage signals in the current scope.
          </Typography>
        )}
      </MainCard>
      <Dialog
        open={Boolean(active)}
        onClose={() => setActive(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{active?.code.replaceAll("_", " ")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {String(
                active?.evidence?.basis ??
                  "Evidence captured from reconciliation rules.",
              )}
            </Typography>
            <Typography variant="body2">
              {JSON.stringify(active?.evidence ?? {})}
            </Typography>
            <TextField
              label="Review note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              multiline
              minRows={3}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActive(null)}>Cancel</Button>
          <Button color="error" onClick={() => decide("DISMISSED")}>
            Dismiss
          </Button>
          <Button color="success" onClick={() => decide("RESOLVED")}>
            Resolve
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
