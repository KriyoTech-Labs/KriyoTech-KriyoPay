"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import {
  ruleReconciliationApi,
  type RuleConfigData,
} from "@/features/rule-reconciliation/api";
import {
  ErrorNotice,
  RuleNav,
  RulePageHeader,
} from "@/features/rule-reconciliation/components";

export default function RuleConfigPage() {
  const [config, setConfig] = useState<RuleConfigData | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = useCallback(() => {
    ruleReconciliationApi
      .config()
      .then(setConfig)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(load, [load]);

  const update = (key: keyof RuleConfigData, value: string | boolean) => {
    setConfig((prev) => (prev ? { ...prev, [key]: value } : prev));
    setSaved(false);
  };

  const save = async () => {
    if (!config) return;
    setError("");
    try {
      const { effective: _effective, version: _version, updated_at: _updatedAt, ...payload } = config;
      await ruleReconciliationApi.updateConfig(payload);
      setSaved(true);
      load();
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const numericFields: Array<[keyof RuleConfigData, string]> = [
    ["amount_tolerance_amount", "Amount tolerance (INR)"],
    ["amount_tolerance_percent", "Amount tolerance (%)"],
    ["rate_tolerance_amount", "Rate tolerance (INR)"],
    ["rate_tolerance_percent", "Rate tolerance (%)"],
    ["quantity_tolerance_amount", "Quantity tolerance (absolute)"],
    ["quantity_tolerance_percent", "Quantity tolerance (%)"],
    ["tax_tolerance_amount", "Tax tolerance (INR)"],
    ["tax_tolerance_percent", "Tax tolerance (%)"],
  ];
  const booleanFields: Array<[keyof RuleConfigData, string]> = [
    ["reuse_matching_setting", "Reuse workspace MatchingSetting tolerances"],
    ["allow_partial_delivery", "Allow partial delivery"],
    ["allow_partial_invoicing", "Allow partial invoicing"],
    ["require_grn", "Require GRN for 3-way match"],
    ["require_approved_vendor", "Require approved supplier"],
  ];

  return (
    <Box>
      <RulePageHeader
        title="Rule configuration"
        description="Configurable tolerances and policy for the deterministic engine. Amount variances beyond tolerance are never silently approved."
        actions={<Button variant="contained" onClick={save} disabled={!config}>Save configuration</Button>}
      />
      <RuleNav />
      <ErrorNotice error={error} />
      {saved ? <Alert severity="success" sx={{ mb: 2 }}>Configuration saved.</Alert> : null}

      {config ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>Tolerances</Typography>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, mb: 3 }}>
            {numericFields.map(([key, label]) => (
              <TextField
                key={key}
                size="small"
                label={label}
                value={String(config[key])}
                onChange={(e) => update(key, e.target.value)}
              />
            ))}
          </Box>

          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} gutterBottom>Policy</Typography>
          <Stack spacing={1}>
            {booleanFields.map(([key, label]) => (
              <FormControlLabel
                key={key}
                control={
                  <Switch
                    checked={Boolean(config[key])}
                    onChange={(e) => update(key, e.target.checked)}
                  />
                }
                label={label}
              />
            ))}
          </Stack>

          <Typography variant="subtitle1" sx={{ mt: 3, fontWeight: 700 }} gutterBottom>
            Effective values (version {config.version})
          </Typography>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack spacing={0.5}>
              {Object.entries(config.effective).map(([key, value]) => (
                <Typography key={key} variant="body2">
                  <strong>{key.replaceAll("_", " ")}:</strong> {value}
                </Typography>
              ))}
            </Stack>
          </Paper>
        </Paper>
      ) : null}
    </Box>
  );
}
