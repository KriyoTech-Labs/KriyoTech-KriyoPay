"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Box,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  ruleReconciliationApi,
  type AuditEntry,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
} from "@/features/rule-reconciliation/components";

export default function RuleAuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    ruleReconciliationApi
      .auditLogs()
      .then((data) => setEntries(data.results))
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(load, [load]);

  return (
    <Box>
      <RulePageHeader
        title="Reconciliation audit trail"
        description="Append-only audit log of uploads, extraction reviews, rule runs, exception overrides and approval decisions."
      />
      <RuleNav />
      <ErrorNotice error={error} />

      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Timestamp</TableCell>
              <TableCell>Action</TableCell>
              <TableCell>Object</TableCell>
              <TableCell>Actor</TableCell>
              <TableCell>Metadata</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {entries.map((entry) => (
              <TableRow key={entry.id} hover>
                <TableCell>{new Date(entry.created_at).toLocaleString("en-IN")}</TableCell>
                <TableCell><strong>{entry.action.replaceAll("_", " ")}</strong></TableCell>
                <TableCell>
                  {entry.object_type}
                  {entry.object_type === "RuleReconciliation" ? (
                    <> · <Link href={`/rule-reconciliation/invoices/${entry.object_id}`}>Open</Link></>
                  ) : (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {entry.object_id}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{entry.actor_id ?? "System"}</TableCell>
                <TableCell>
                  <Stack spacing={0.25}>
                    {Object.entries(entry.metadata ?? {}).slice(0, 6).map(([key, value]) => (
                      <Typography key={key} variant="caption" color="text.secondary">
                        {key}: {typeof value === "string" ? value : JSON.stringify(value)}
                      </Typography>
                    ))}
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
            {!entries.length ? (
              <TableRow>
                <TableCell colSpan={5} align="center">No audit entries yet.</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}
