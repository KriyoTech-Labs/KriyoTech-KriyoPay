"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useState, useEffect, useCallback } from "react";
import {
  Alert,
  Box,
  Button,
  Grid,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  Chip,
  Drawer,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { reconciliationApi } from "@/features/reconciliation/api";

import { ReconciliationHeader } from "@/features/ap/components";
import { DuplicateWarningBanner } from "@/features/ap/components/DuplicateWarningBanner";

const outcomeTones: Record<string, StatusTone> = {
  MATCHED: "success",
  EXCEPTION: "critical",
  REVIEW_REQUIRED: "warning",
  REJECTED: "information",
};

const methodLabels: Record<string, string> = {
  EXACT: "Exact",
  RULE: "Rule-based",
  FUZZY: "Fuzzy",
  ML: "ML",
  HYBRID: "Hybrid",
};

const confidenceBandLabels: Record<string, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export default function APInvoiceProcessingPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const [invoice, setInvoice] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const { t, locale } = useLanguage();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await apiFetch(`/api/payables/invoices/${id}/`);
      setInvoice(resp);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <Box>
        <LinearProgress sx={{ mb: 2 }} />
        Loading invoice…
      </Box>
    );
  }

  if (error) {
    return (
      <Box>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      </Box>
    );
  }

  if (!invoice) {
    return (
      <Box>
        <Alert severity="error">Invoice not found</Alert>
      </Box>
    );
  }

  // Status tone mapping
  // Method icon mapping
  const methodIcons: Record<string, string> = {
    EXACT: "RuleIcon",
    RULE: "RuleIcon",
    FUZZY: "MlIcon",
    ML: "MlIcon",
    HYBRID: "ApprovalIcon",
  };

  // GL Coding predictions from automation state
  const suggested_gl_account = invoice.automation?.suggested_gl_account;
  const gl_account_confidence = invoice.automation?.gl_account_confidence;
  const gl_account_explanation = invoice.automation?.gl_account_explanation;
  const gl_account_alternatives =
    invoice.automation?.gl_account_alternatives || [];

  // Cost center predictions
  const suggested_cost_center = invoice.automation?.suggested_cost_center;
  const cost_center_confidence = invoice.automation?.cost_center_confidence;
  const cost_center_explanation = invoice.automation?.cost_center_explanation;

  // Duplicate check results
  const duplicate_check = invoice.automation?.duplicate_check;
  const is_duplicate = duplicate_check?.is_duplicate;
  const duplicate_type = duplicate_check?.duplicate_type;
  const duplicate_confidence = duplicate_check?.confidence;
  const duplicate_reasons = duplicate_check?.reasons || [];

  return (
    <Box>
      <ReconciliationHeader
        title={`Invoice — ${invoice.invoice_number}`}
        description={`Vendor: ${invoice.vendor_name || "Unknown"} | Status: ${invoice.status} | Amount: ${invoice.invoice_total}`}
        actions={
          <Stack direction="row" spacing={1}>
            <Button component={Link} href="/ap/invoices" variant="outlined">
              ← Back to Inbox
            </Button>
            <Button component={Link} href="/ap/analytics" variant="contained">
              Analytics
            </Button>
          </Stack>
        }
      />

      {/* Duplicate Warning Banner */}
      {is_duplicate && (
        <DuplicateWarningBanner
          type={duplicate_type}
          confidence={duplicate_confidence}
          reasons={duplicate_reasons}
          candidate_invoice={duplicate_check?.candidate}
          onDismiss={() => {
            /* clear duplicate flag */
          }}
        />
      )}

      <MainCard>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            mb: 3,
            flexWrap: "wrap",
            gap: 2,
          }}
        >
          <Box>
            <Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>
              {invoice.invoice_number}
            </Typography>
            <Typography variant="body1" color="text.secondary">
              {invoice.vendor_name || "Unknown Vendor"}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="body2" color="text.secondary">
              Status
            </Typography>
            <StatusBadge
              status={invoice.status}
              tone={outcomeTones[invoice.status] ?? "neutral"}
            />
          </Box>
        </Box>

        {/* Invoice Details Card */}
        <Box
          sx={{
            p: 2,
            border: 1,
            borderColor: "divider",
            borderRadius: 2,
            my: 2,
          }}
        >
          <Typography
            variant="h6"
            sx={{ display: "flex", alignItems: "center", gap: 1, my: 1 }}
          >
            {t("Invoice Details")}
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("Invoice Number")}
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 500 }}>
                {invoice.invoice_number}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("Version")}
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 500 }}>
                v{invoice.invoice_version}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("Invoice Date")}
              </Typography>
              <Typography variant="body1">
                {invoice.explanation?.invoice_date
                  ? new Date(
                      String(invoice.explanation.invoice_date),
                    ).toLocaleDateString(locale)
                  : "—"}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("Due Date")}
              </Typography>
              <Typography variant="body1">
                {invoice.explanation?.due_date
                  ? new Date(
                      String(invoice.explanation.due_date),
                    ).toLocaleDateString(locale)
                  : "—"}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("PO Number")}
              </Typography>
              <Typography variant="body1">
                {String(invoice.explanation?.po_number || "—")}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="body2" color="text.secondary">
                {t("Currency")}
              </Typography>
              <Typography variant="body1">
                {String(invoice.explanation?.currency || "INR")}
              </Typography>
            </Grid>
          </Grid>
        </Box>

        {/* ML Suggestions Card */}
        <MainCard title="GL Coding & Cost Center" sx={{ mb: 3 }}>
          <Stack spacing={2}>
            {/* GL Account Suggestion */}
            {suggested_gl_account && (
              <Box
                sx={{
                  p: 1,
                  borderRadius: 1,
                  bgcolor: "primary.light",
                  color: "primary.main",
                  my: 1,
                }}
              >
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 500, color: "primary.main" }}
                >
                  Suggested GL Account: {suggested_gl_account}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {gl_account_explanation}
                </Typography>
                {gl_account_alternatives &&
                  gl_account_alternatives.length > 0 && (
                    <Typography variant="caption" color="text.secondary">
                      alternatives:{" "}
                      {gl_account_alternatives
                        .map((a: any, i: number) => `${a.code} (${a.count}×)`)
                        .join(", ")}
                    </Typography>
                  )}
              </Box>
            )}

            {/* Cost Center Suggestion */}
            {suggested_cost_center && (
              <Box
                sx={{
                  p: 1,
                  borderRadius: 1,
                  bgcolor: "secondary.light",
                  color: "secondary.main",
                  my: 1,
                }}
              >
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 500, color: "secondary.main" }}
                >
                  Suggested Cost Center: {suggested_cost_center}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {cost_center_explanation}
                </Typography>
              </Box>
            )}
          </Stack>
        </MainCard>

        {/* Explanation Card */}
        {invoice.explanation && Object.keys(invoice.explanation).length > 0 && (
          <MainCard>
            <Typography
              variant="h6"
              sx={{ display: "flex", alignItems: "center", gap: 1, my: 1 }}
            >
              {t("Match Explanation")}
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, my: 1 }}>
              {(
                (invoice.explanation as Record<string, unknown>)
                  .blocking_codes as string[] | undefined
              )?.map((code, i) => (
                <Chip
                  key={i}
                  label={code}
                  color="error"
                  variant="outlined"
                  size="small"
                />
              ))}
              {(
                (invoice.explanation as Record<string, unknown>)
                  .quality_codes as string[] | undefined
              )?.map((code, i) => (
                <Chip
                  key={i}
                  label={code}
                  color="warning"
                  variant="outlined"
                  size="small"
                />
              ))}
            </Box>
            {invoice.explanation.pending_duplicate_review && (
              <Alert severity="info" sx={{ width: "100%" }}>
                {t("Pending duplicate review")}
              </Alert>
            )}
            {invoice.explanation.note && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ fontStyle: "italic", my: 1 }}
              >
                {String(invoice.explanation.note)}
              </Typography>
            )}
          </MainCard>
        )}

        {/* Action Buttons */}
        <Box sx={{ my: 3, display: "flex", gap: 2, flexWrap: "wrap" }}>
          {invoice.status === "AWAITING_APPROVAL" && (
            <Button
              variant="contained"
              onClick={() => window.alert("Approve clicked")}
            >
              {t("Approve")}
            </Button>
          )}
          {invoice.status === "NEEDS_ATTENTION" && (
            <Button
              variant="outlined"
              color="error"
              onClick={() => window.alert("Reject clicked")}
            >
              {t("Reject")}
            </Button>
          )}
        </Box>
      </MainCard>
    </Box>
  );
}
