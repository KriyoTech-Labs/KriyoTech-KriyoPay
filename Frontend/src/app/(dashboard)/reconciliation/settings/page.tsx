"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Stack,
  Switch,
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
  type EngineStatus,
  type ModelVersion,
  type Policy,
} from "@/features/reconciliation/api";
import {
  ReconciliationHeader,
  StatusChip,
} from "@/features/reconciliation/components";

export default function ReconciliationSettingsPage() {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [models, setModels] = useState<ModelVersion[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    reconciliationApi
      .policy()
      .then(setPolicy)
      .catch((reason: Error) => setError(reason.message));
    reconciliationApi
      .engineStatus()
      .then(setEngine)
      .catch(() => undefined);
    reconciliationApi
      .models()
      .then(setModels)
      .catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  const save = async () => {
    if (!policy) return;
    setError("");
    setMessage("");
    try {
      const updated = await reconciliationApi.updatePolicy({
        high_confidence_min: policy.high_confidence_min,
        medium_confidence_min: policy.medium_confidence_min,
        require_quality_acceptance: policy.require_quality_acceptance,
        require_human_review_for_low_confidence:
          policy.require_human_review_for_low_confidence,
        max_candidates: policy.max_candidates,
      });
      setPolicy(updated);
      setMessage("Policy saved.");
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const train = async () => {
    setError("");
    setMessage("");
    try {
      const result = await reconciliationApi.trainModel(notes);
      setMessage(
        `Training queued as task ${result.task_id}. Refresh after it completes.`,
      );
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  return (
    <Box>
      <ReconciliationHeader
        title="Reconciliation engine settings"
        description="Confidence bands, quality evidence, and the advisory ML lifecycle. Training requires explicit reviewer feedback and is never automatic."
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
      <Stack spacing={3}>
        <MainCard title="Policy">
          {policy ? (
            <Stack spacing={2}>
              <TextField
                label="High confidence minimum"
                value={policy.high_confidence_min}
                onChange={(event) =>
                  setPolicy({
                    ...policy,
                    high_confidence_min: event.target.value,
                  })
                }
                size="small"
              />
              <TextField
                label="Medium confidence minimum"
                value={policy.medium_confidence_min}
                onChange={(event) =>
                  setPolicy({
                    ...policy,
                    medium_confidence_min: event.target.value,
                  })
                }
                size="small"
              />
              <TextField
                label="Maximum candidates"
                type="number"
                value={policy.max_candidates}
                onChange={(event) =>
                  setPolicy({
                    ...policy,
                    max_candidates: Number(event.target.value),
                  })
                }
                size="small"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={policy.require_quality_acceptance}
                    onChange={(event) =>
                      setPolicy({
                        ...policy,
                        require_quality_acceptance: event.target.checked,
                      })
                    }
                  />
                }
                label="Require quality inspection acceptance"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={policy.require_human_review_for_low_confidence}
                    onChange={(event) =>
                      setPolicy({
                        ...policy,
                        require_human_review_for_low_confidence:
                          event.target.checked,
                      })
                    }
                  />
                }
                label="Require human review for low confidence"
              />
              <Box>
                <Button variant="contained" onClick={save}>
                  Save policy
                </Button>
              </Box>
            </Stack>
          ) : (
            <Typography>Loading…</Typography>
          )}
        </MainCard>
        <MainCard title="Engine status">
          {engine && (
            <Stack spacing={1}>
              <Typography variant="body2">
                Rules version: {engine.rules_version}
              </Typography>
              <Typography variant="body2">
                ML training available:{" "}
                {engine.ml_training_available
                  ? "Yes"
                  : "No — deterministic fallback active"}
              </Typography>
              <Typography variant="body2">
                Recorded candidates: {engine.matching_candidate_count}
              </Typography>
              <Typography variant="body2">
                Model versions: {engine.model_versions}
              </Typography>
            </Stack>
          )}
        </MainCard>
        <MainCard title="Model lifecycle">
          <TextField
            label="Training notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            size="small"
            fullWidth
            sx={{ mb: 2 }}
          />
          <Button
            variant="outlined"
            disabled={!engine?.ml_training_available}
            onClick={train}
          >
            Train from reviewed feedback
          </Button>
          <Table size="small" sx={{ mt: 2 }}>
            <TableHead>
              <TableRow>
                <TableCell>Version</TableCell>
                <TableCell>Algorithm</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Samples</TableCell>
                <TableCell>F1</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {models.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.version_label}</TableCell>
                  <TableCell>{row.algorithm}</TableCell>
                  <TableCell>
                    <StatusChip value={row.status} />
                  </TableCell>
                  <TableCell>{row.training_samples}</TableCell>
                  <TableCell>{String(row.metrics?.f1 ?? "—")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </MainCard>
      </Stack>
    </Box>
  );
}
