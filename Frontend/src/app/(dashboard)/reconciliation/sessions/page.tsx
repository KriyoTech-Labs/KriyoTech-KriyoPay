"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  LinearProgress,
  Stack,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { MainCard } from "@/mantis";
import {
  reconciliationApi,
  type ReconciliationSession,
} from "@/features/reconciliation/api";
import {
  ReconciliationHeader,
  StatusChip,
} from "@/features/reconciliation/components";

type InvoiceOption = { id: string; label: string; invoice_number: string };

export default function ReconciliationSessionsPage() {
  const [sessions, setSessions] = useState<ReconciliationSession[]>([]);
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [selected, setSelected] = useState<InvoiceOption[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    reconciliationApi
      .sessions()
      .then(setSessions)
      .catch((reason: Error) => setError(reason.message));
    reconciliationApi
      .invoiceOptions()
      .then(setInvoices)
      .catch(() => undefined);
  }, []);

  useEffect(load, [load]);

  const create = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await reconciliationApi.createSession({
        name: name || `Reconciliation ${new Date().toISOString().slice(0, 10)}`,
        invoice_ids: selected.map((row) => row.id),
      });
      setSelected([]);
      setName("");
      setMessage(
        "Session created. Run it now to generate matches and evidence.",
      );
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const run = async (id: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await reconciliationApi.runSession(id);
      setMessage(`${result.name} finished with status ${result.status}.`);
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
        title="Reconciliation sessions"
        description="Run the hybrid engine across a controlled invoice scope. Every run is tenant-scoped and audited."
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
      <MainCard title="New reconciliation run" sx={{ mb: 3 }}>
        <Stack spacing={2}>
          <TextField
            label="Session name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            size="small"
          />
          <Autocomplete
            multiple
            options={invoices}
            value={selected}
            onChange={(_, value) => setSelected(value)}
            getOptionLabel={(option) => option.label}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Invoices (leave blank for all accessible invoices)"
                size="small"
              />
            )}
          />
          <Box>
            <Button variant="contained" onClick={create} disabled={busy}>
              Create session
            </Button>
          </Box>
        </Stack>
      </MainCard>
      <MainCard title="Sessions">
        {busy && <LinearProgress sx={{ mb: 2 }} />}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Invoices</TableCell>
              <TableCell>Outcomes</TableCell>
              <TableCell>Created</TableCell>
              <TableCell align="right">Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sessions.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.name}</TableCell>
                <TableCell>
                  <StatusChip value={row.status} />
                </TableCell>
                <TableCell>
                  {String(
                    (row.scope as { invoice_ids?: unknown[] }).invoice_ids
                      ?.length ?? "all",
                  )}
                </TableCell>
                <TableCell>
                  {JSON.stringify(row.summary?.outcomes ?? {})}
                </TableCell>
                <TableCell>
                  {new Date(row.created_at).toLocaleString()}
                </TableCell>
                <TableCell align="right">
                  <Button
                    size="small"
                    disabled={busy || row.status === "COMPLETED"}
                    onClick={() => run(row.id)}
                  >
                    Run
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {sessions.length === 0 && (
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            No sessions yet.
          </Typography>
        )}
      </MainCard>
    </Box>
  );
}
