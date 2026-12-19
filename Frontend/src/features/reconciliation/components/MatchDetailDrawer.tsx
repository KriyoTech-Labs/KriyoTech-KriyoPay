"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Chip,
  Divider,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  IconButton,
  Button,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  Avatar,
  Badge,
  Tooltip,
  Stack,
  Drawer,
} from "@mui/material";
import {
  ChevronLeft,
  CheckCircle as ApprovedIcon,
  Error as RejectedIcon,
  Pending as PendingIcon,
  Send as SendIcon,
  Gavel as ApprovalIcon,
  Description as DocumentIcon,
  Receipt as InvoiceIcon,
  LocalShipping as GrnIcon,
  Assignment as PoIcon,
  Verified as QualityIcon,
  Psychology as MlIcon,
  Rule as RuleIcon,
  Info as InfoIcon,
  Warning as WarnIcon,
  Block as FailIcon,
  Check as PassIcon,
} from "@mui/icons-material";
import { useLanguage } from "@/components/language-provider";
import { reconciliationApi } from "../services";
import type {
  ReconciliationMatch,
  MatchingCandidate,
  ReconciliationMatchItem,
} from "../types";

interface MatchDetailDrawerProps {
  match: ReconciliationMatch | null;
  open: boolean;
  onClose: () => void;
  onDecision: (
    matchId: string,
    decision: ReconciliationMatch["decision"],
    note?: string,
  ) => void;
}

export function MatchDetailDrawer({
  match,
  open,
  onClose,
  onDecision,
}: MatchDetailDrawerProps) {
  const { t, locale } = useLanguage();
  const [candidates, setCandidates] = useState<MatchingCandidate[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [decisionDialog, setDecisionDialog] = useState<{
    open: boolean;
    decision: ReconciliationMatch["decision"];
  }>({ open: false, decision: "APPROVED" });
  const [decisionNote, setDecisionNote] = useState("");

  const loadCandidates = useCallback(async () => {
    if (!match?.invoice) return;
    setCandidatesLoading(true);
    try {
      const data = await reconciliationApi.listCandidates(
        new URLSearchParams({ invoice_id: match.invoice }),
      );
      setCandidates(data.results);
    } catch (err) {
      console.error("Failed to load candidates:", err);
    } finally {
      setCandidatesLoading(false);
    }
  }, [match?.invoice]);

  useEffect(() => {
    if (match?.id && open) {
      loadCandidates();
    }
  }, [match?.id, open, loadCandidates]);

  const handleDecision = (decision: ReconciliationMatch["decision"]) => {
    setDecisionDialog({ open: true, decision });
    setDecisionNote("");
  };

  const confirmDecision = async () => {
    if (!match) return;
    try {
      await onDecision(match.id, decisionDialog.decision, decisionNote);
      setDecisionDialog({ open: false, decision: "APPROVED" });
    } catch (err) {
      console.error("Decision failed:", err);
    }
  };

  const formatDate = (value: string) => {
    if (!value) return "—";
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
        new Date(value),
      );
    } catch {
      return value;
    }
  };

  const formatCurrency = (value: string) => {
    if (!value) return "—";
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "INR",
      }).format(Number(value));
    } catch {
      return value;
    }
  };

  if (!match) return null;

  const methodIcons: Record<string, React.ComponentType<{ sx?: object }>> = {
    EXACT: RuleIcon,
    RULE: RuleIcon,
    FUZZY: MlIcon,
    ML: MlIcon,
    HYBRID: ApprovalIcon,
  };

  const MethodIcon = methodIcons[match.method] || RuleIcon;

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      sx={{
        width: { xs: "100%", md: 900 },
        "& .MuiDrawer-paper": {
          p: { xs: 2, md: 3 },
          overflowY: "auto",
          maxHeight: "100vh",
        },
      }}
    >
      {/* Header */}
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
            {match.invoice_number}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {match.vendor_name || "Unknown Vendor"}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Tooltip title={t("Close")}>
            <IconButton onClick={onClose} aria-label="Close">
              <ChevronLeft />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* Top Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box
                  sx={{
                    p: 1,
                    borderRadius: 2,
                    bgcolor: "primary.light",
                    color: "primary.main",
                  }}
                >
                  <MethodIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("Match Method")}
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 600 }}>
                    {t(match.method)}
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box
                  sx={{
                    p: 1,
                    borderRadius: 2,
                    bgcolor: "secondary.light",
                    color: "secondary.main",
                  }}
                >
                  <InvoiceIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("Outcome")}
                  </Typography>
                  <Typography
                    variant="h6"
                    sx={{ fontWeight: 600, textTransform: "capitalize" }}
                  >
                    {match.outcome.replace(/_/g, " ")}
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box
                  sx={{
                    p: 1,
                    borderRadius: 2,
                    bgcolor:
                      (match.confidence_band === "HIGH"
                        ? "success"
                        : match.confidence_band === "MEDIUM"
                          ? "warning"
                          : "error") + ".light",
                    color:
                      (match.confidence_band === "HIGH"
                        ? "success"
                        : match.confidence_band === "MEDIUM"
                          ? "warning"
                          : "error") + ".main",
                  }}
                >
                  <InfoIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("Confidence")}
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 600 }}>
                    {match.confidence
                      ? (Number(match.confidence) * 100).toFixed(1) + "%"
                      : "—"}
                    <Chip
                      label={match.confidence_band}
                      size="small"
                      color={
                        match.confidence_band === "HIGH"
                          ? "success"
                          : match.confidence_band === "MEDIUM"
                            ? "warning"
                            : match.confidence_band === "LOW"
                              ? "error"
                              : "default"
                      }
                      variant="outlined"
                      sx={{ ml: 1, fontSize: "0.7rem" }}
                    />
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box
                  sx={{
                    p: 1,
                    borderRadius: 2,
                    bgcolor:
                      (match.decision === "APPROVED"
                        ? "success"
                        : match.decision === "REJECTED"
                          ? "error"
                          : match.decision === "SENT_FOR_REVIEW"
                            ? "warning"
                            : "default") + ".light",
                    color:
                      (match.decision === "APPROVED"
                        ? "success"
                        : match.decision === "REJECTED"
                          ? "error"
                          : match.decision === "SENT_FOR_REVIEW"
                            ? "warning"
                            : "default") + ".main",
                  }}
                >
                  <ApprovalIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("Decision")}
                  </Typography>
                  <Typography
                    variant="h6"
                    sx={{ fontWeight: 600, textTransform: "capitalize" }}
                  >
                    {match.decision.replace(/_/g, " ")}
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Action Buttons */}
      {match.decision === "PENDING" && (
        <Box sx={{ display: "flex", gap: 2, mb: 3, flexWrap: "wrap" }}>
          <Button
            variant="contained"
            startIcon={<ApprovedIcon />}
            onClick={() => handleDecision("APPROVED")}
          >
            {t("Approve")}
          </Button>
          <Button
            variant="outlined"
            color="error"
            startIcon={<RejectedIcon />}
            onClick={() => handleDecision("REJECTED")}
          >
            {t("Reject")}
          </Button>
          <Button
            variant="outlined"
            startIcon={<SendIcon />}
            onClick={() => handleDecision("SENT_FOR_REVIEW")}
          >
            {t("Send for Review")}
          </Button>
        </Box>
      )}

      <Divider sx={{ mb: 3 }} />

      {/* Main Content Grid */}
      <Grid container spacing={3}>
        {/* Left Panel - Invoice & Linked Documents */}
        <Grid size={{ xs: 12, md: 7 }}>
          {/* Invoice Details */}
          <Card sx={{ mb: 2 }}>
            <CardContent>
              <Typography
                variant="h6"
                gutterBottom
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <InvoiceIcon sx={{ color: "primary.main" }} />
                {t("Invoice Details")}
              </Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("Invoice Number")}
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    {match.invoice_number}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("Version")}
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 500 }}>
                    v{match.invoice_version}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("Invoice Date")}
                  </Typography>
                  <Typography variant="body1">
                    {match.explanation?.invoice_date
                      ? formatDate(String(match.explanation.invoice_date))
                      : "—"}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("Due Date")}
                  </Typography>
                  <Typography variant="body1">
                    {match.explanation?.due_date
                      ? formatDate(String(match.explanation.due_date))
                      : "—"}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("PO Number")}
                  </Typography>
                  <Typography variant="body1">
                    {String(match.explanation?.po_number || "—")}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography variant="body2" color="text.secondary">
                    {t("Currency")}
                  </Typography>
                  <Typography variant="body1">
                    {String(match.explanation?.currency || "INR")}
                  </Typography>
                </Grid>
              </Grid>
            </CardContent>
          </Card>

          {/* Linked Documents */}
          <Card sx={{ mb: 2 }}>
            <CardContent>
              <Typography
                variant="h6"
                gutterBottom
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <DocumentIcon sx={{ color: "secondary.main" }} />
                {t("Linked Documents")}
              </Typography>
              <Grid container spacing={2}>
                {match.purchase_order && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box
                      sx={{
                        p: 2,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 2,
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          p: 1,
                          borderRadius: 1,
                          bgcolor: "primary.light",
                          color: "primary.main",
                        }}
                      >
                        <PoIcon />
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          {t("Purchase Order")}
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                          {String(
                            match.explanation?.po_number ||
                              match.purchase_order,
                          )}
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>
                )}
                {match.grn && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box
                      sx={{
                        p: 2,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 2,
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          p: 1,
                          borderRadius: 1,
                          bgcolor: "success.light",
                          color: "success.main",
                        }}
                      >
                        <GrnIcon />
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          {t("Goods Receipt Note")}
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                          {match.grn}
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>
                )}
                {match.quality_inspection && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box
                      sx={{
                        p: 2,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 2,
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          p: 1,
                          borderRadius: 1,
                          bgcolor: "info.light",
                          color: "info.main",
                        }}
                      >
                        <QualityIcon />
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          {t("Quality Inspection")}
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                          {match.quality_inspection}
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>
                )}
                {match.payment && (
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box
                      sx={{
                        p: 2,
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 2,
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <Box
                        sx={{
                          p: 1,
                          borderRadius: 1,
                          bgcolor: "warning.light",
                          color: "warning.main",
                        }}
                      >
                        <InvoiceIcon />
                      </Box>
                      <Box>
                        <Typography variant="caption" color="text.secondary">
                          {t("Payment")}
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                          {match.payment}
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>
                )}
                {!match.purchase_order &&
                  !match.grn &&
                  !match.quality_inspection &&
                  !match.payment && (
                    <Grid size={12}>
                      <Typography color="text.secondary">
                        {t("No linked documents")}
                      </Typography>
                    </Grid>
                  )}
              </Grid>
            </CardContent>
          </Card>

          {/* Explanation */}
          {Boolean(
            match.explanation && Object.keys(match.explanation).length > 0,
          ) && (
            <Card>
              <CardContent>
                <div>{t("Match Explanation")}</div>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                  {(
                    (match.explanation as Record<string, unknown>)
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
                    (match.explanation as Record<string, unknown>)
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
                {Boolean(match.explanation.pending_duplicate_review) && (
                  <Alert severity="info" sx={{ width: "100%" }}>
                    {t("Pending duplicate review")}
                  </Alert>
                )}
                {Boolean(match.explanation.note) && (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontStyle: "italic" }}
                  >
                    {String(match.explanation.note)}
                  </Typography>
                )}
              </CardContent>
            </Card>
          )}
        </Grid>

        {/* Right Panel - Candidates & Field Comparison */}
        <Grid size={{ xs: 12, md: 5 }}>
          {/* Candidates */}
          <Card sx={{ mb: 2 }}>
            <CardContent>
              <Typography
                variant="h6"
                gutterBottom
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <MlIcon sx={{ color: "purple.main" }} />
                {t("ML Candidates")} ({candidates.length})
              </Typography>
              {candidatesLoading ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
                  <LinearProgress variant="indeterminate" />
                </Box>
              ) : candidates.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  {t("No candidates generated")}
                </Typography>
              ) : (
                <List dense>
                  {candidates.slice(0, 5).map((candidate, i) => (
                    <ListItem
                      key={candidate.id}
                      sx={{
                        py: 1,
                        borderBottom: i < candidates.length - 1 ? 1 : 0,
                        borderColor: "divider",
                      }}
                    >
                      <ListItemText
                        primary={candidate.candidate_label}
                        secondary={
                          <Box
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 1,
                              mt: 0.5,
                            }}
                          >
                            {candidate.score && (
                              <>
                                <LinearProgress
                                  variant="determinate"
                                  value={Math.round(
                                    Number(candidate.score) * 100,
                                  )}
                                  sx={{
                                    width: 100,
                                    height: 4,
                                    borderRadius: 1,
                                  }}
                                  color={
                                    candidate.probability
                                      ? "primary"
                                      : "secondary"
                                  }
                                />
                                <Typography
                                  variant="caption"
                                  sx={{ fontWeight: 500, minWidth: 45 }}
                                >
                                  {(Number(candidate.score) * 100).toFixed(1)}%
                                </Typography>
                              </>
                            )}
                            <Chip
                              label={candidate.candidate_type}
                              size="small"
                              variant="outlined"
                              sx={{ fontSize: "0.65rem" }}
                            />
                            {candidate.probability && (
                              <Chip
                                label="ML"
                                size="small"
                                color="primary"
                                variant="outlined"
                                sx={{ fontSize: "0.65rem" }}
                              />
                            )}
                          </Box>
                        }
                      />
                      <ListItemSecondaryAction>
                        <Tooltip
                          title={
                            (
                              candidate.explanation?.reasons as
                                string[] | undefined
                            )?.join(", ") || "View reasons"
                          }
                        >
                          <IconButton size="small">
                            <InfoIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </ListItemSecondaryAction>
                    </ListItem>
                  ))}
                </List>
              )}
            </CardContent>
          </Card>

          {/* Field-by-field Comparison */}
          {match.items && match.items.length > 0 && (
            <Card>
              <CardContent>
                <Typography
                  variant="h6"
                  gutterBottom
                  sx={{ display: "flex", alignItems: "center", gap: 1 }}
                >
                  <RuleIcon sx={{ color: "primary.main" }} />
                  {t("Field Comparison")}
                </Typography>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t("Field")}</TableCell>
                      <TableCell>{t("Expected")}</TableCell>
                      <TableCell>{t("Actual")}</TableCell>
                      <TableCell>{t("Status")}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {match.items.map(
                      (item: ReconciliationMatchItem, i: number) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 500 }}
                            >
                              {item.field_name}
                            </Typography>
                            {item.source && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {item.source}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">
                              {item.expected || "—"}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">
                              {item.actual || "—"}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={t(item.status)}
                              size="small"
                              icon={
                                item.status === "PASS" ? (
                                  <PassIcon fontSize="small" />
                                ) : item.status === "FAIL" ? (
                                  <FailIcon fontSize="small" color="error" />
                                ) : item.status === "WARN" ? (
                                  <WarnIcon fontSize="small" color="warning" />
                                ) : item.status === "MISSING" ? (
                                  <DocumentIcon fontSize="small" color="info" />
                                ) : (
                                  <InfoIcon fontSize="small" />
                                )
                              }
                              color={
                                item.status === "PASS"
                                  ? "success"
                                  : item.status === "FAIL"
                                    ? "error"
                                    : item.status === "WARN"
                                      ? "warning"
                                      : item.status === "MISSING"
                                        ? "info"
                                        : "default"
                              }
                              variant="outlined"
                            />
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </Grid>
      </Grid>

      {/* Decision Dialog */}
      <Dialog
        open={decisionDialog.open}
        onClose={() => setDecisionDialog({ open: false, decision: "APPROVED" })}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {t(
            decisionDialog.decision === "APPROVED"
              ? "Approve Match"
              : decisionDialog.decision === "REJECTED"
                ? "Reject Match"
                : "Send for Review",
          )}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mt: 1 }}>
            {t("Are you sure you want to")}{" "}
            <strong>
              {t(decisionDialog.decision.toLowerCase().replace(/_/g, " "))}
            </strong>{" "}
            {t("this match?")}
          </Typography>
          <TextField
            fullWidth
            multiline
            rows={4}
            label={t("Note (required for rejection)")}
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            placeholder={t("Enter rationale for this decision...")}
            required={decisionDialog.decision === "REJECTED"}
            error={
              decisionDialog.decision === "REJECTED" && !decisionNote.trim()
            }
            helperText={
              decisionDialog.decision === "REJECTED" && !decisionNote.trim()
                ? t("A note is required when rejecting")
                : undefined
            }
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() =>
              setDecisionDialog({ open: false, decision: "APPROVED" })
            }
          >
            {t("Cancel")}
          </Button>
          <Button
            variant="contained"
            color={
              decisionDialog.decision === "REJECTED"
                ? "error"
                : decisionDialog.decision === "APPROVED"
                  ? "success"
                  : "primary"
            }
            onClick={confirmDecision}
            disabled={
              decisionDialog.decision === "REJECTED" && !decisionNote.trim()
            }
          >
            {t(decisionDialog.decision)}
          </Button>
        </DialogActions>
      </Dialog>
    </Drawer>
  );
}
