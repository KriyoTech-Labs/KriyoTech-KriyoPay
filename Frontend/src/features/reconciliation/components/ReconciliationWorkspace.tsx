"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Box,
  Grid,
  Paper,
  Typography,
  Card,
  CardContent,
  CardActions,
  Button,
  IconButton,
  Tab,
  Tabs,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  InputAdornment,
  MenuItem,
  Select,
  FormControl,
  Alert,
  Divider,
  Tooltip,
  Drawer,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Avatar,
  LinearProgress,
  Skeleton,
  Badge,
  Stack,
} from "@mui/material";
import {
  Search as SearchIcon,
  Refresh as RefreshIcon,
  Add as AddIcon,
  Visibility as ViewIcon,
  CheckCircle as ApprovedIcon,
  Error as ExceptionIcon,
  Pending as PendingIcon,
  Warning as WarningIcon,
  Analytics as AnalyticsIcon,
  Receipt as InvoiceIcon,
  AccountBalance as PaymentIcon,
  ContentCopy as DuplicateIcon,
  Rule as RuleIcon,
  Psychology as MlIcon,
  Gavel as ApprovalIcon,
  Description as DocumentIcon,
  FilterList as FilterIcon,
  Download as DownloadIcon,
  Settings as SettingsIcon,
  ChevronLeft,
  ChevronRight,
} from "@mui/icons-material";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { apiFetch } from "@/lib/api";
import type {
  ReconciliationMatch,
  ReconciliationSession,
  ReconciliationOverview,
  MatchingCandidate,
  ReconciliationMatchItem,
} from "../types";
import { reconciliationApi } from "../services";

// Status tone mapping - match StatusTone type (neutral, information, warning, success, critical)
const outcomeTones: Record<string, StatusTone> = {
  MATCHED: "success",
  EXCEPTION: "critical",
  REVIEW_REQUIRED: "warning",
  REJECTED: "information",
};

const decisionTones: Record<string, StatusTone> = {
  APPROVED: "success",
  REJECTED: "critical",
  SENT_FOR_REVIEW: "warning",
  PENDING: "information",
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
  UNAVAILABLE: "N/A",
};

export function ReconciliationWorkspace() {
  const { t, locale } = useLanguage();
  const [selectedTab, setSelectedTab] = useState(0);
  const [overview, setOverview] = useState<ReconciliationOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({
    outcome: "",
    confidence_band: "",
    decision: "",
    date_from: "",
    date_to: "",
    vendor_id: "",
  });
  const [matches, setMatches] = useState<ReconciliationMatch[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [selectedMatch, setSelectedMatch] =
    useState<ReconciliationMatch | null>(null);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [revision, setRevision] = useState(0);

  // Load overview on mount
  useEffect(() => {
    loadOverview();
  }, []);

  const loadOverview = async () => {
    try {
      setLoading(true);
      const data = await reconciliationApi.getOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview");
    } finally {
      setLoading(false);
    }
  };

  const loadMatches = useCallback(async () => {
    setMatchesLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page + 1));
      params.set("page_size", String(pageSize));
      if (filters.outcome) params.set("outcome", filters.outcome);
      if (filters.confidence_band)
        params.set("confidence_band", filters.confidence_band);
      if (filters.decision) params.set("decision", filters.decision);
      if (filters.vendor_id) params.set("invoice__vendor", filters.vendor_id);
      if (search) params.set("search", search);

      const data = await reconciliationApi.listMatches(params);
      setMatches(data.results);
      setTotalMatches(data.results.length); // API doesn't return count
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load matches");
    } finally {
      setMatchesLoading(false);
    }
  }, [page, pageSize, filters, search]);

  // Load matches when filters/page change
  useEffect(() => {
    loadMatches();
  }, [loadMatches, revision]);

  const handleOpenMatch = (match: ReconciliationMatch) => {
    setSelectedMatch(match);
    setDetailDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setDetailDrawerOpen(false);
    setSelectedMatch(null);
  };

  const handleMatchDecision = async (
    matchId: string,
    decision: "APPROVED" | "REJECTED" | "SENT_FOR_REVIEW",
    note?: string,
  ) => {
    try {
      await reconciliationApi.decideMatch(matchId, decision, note);
      setRevision((v) => v + 1);
      if (selectedMatch?.id === matchId) {
        const updated = await reconciliationApi.getMatch(matchId);
        setSelectedMatch(updated);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update decision",
      );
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

  const formatNumber = (value: number) => {
    return new Intl.NumberFormat(locale).format(value);
  };

  const KPICard = ({
    title,
    value,
    subtitle,
    icon: Icon,
    color = "primary",
  }: {
    title: string;
    value: string | number;
    subtitle?: string;
    icon: React.ComponentType<{ sx?: object }>;
    color?: "primary" | "secondary" | "success" | "error" | "warning" | "info";
  }) => (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
          <Box
            sx={{
              p: 1,
              borderRadius: 2,
              bgcolor: `${color}.light`,
              color: `${color}.main`,
            }}
          >
            <Icon sx={{ fontSize: 28 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="h6"
              component="div"
              sx={{ fontWeight: 700, lineHeight: 1.2 }}
            >
              {typeof value === "number" ? formatNumber(value) : value}
            </Typography>
            <Typography variant="body2" color="text.secondary" component="div">
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="caption" color="text.secondary">
                {subtitle}
              </Typography>
            )}
          </Box>
        </Box>
      </CardContent>
    </Card>
  );

  if (loading && !overview) {
    return (
      <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 3 }}>
        <Grid container spacing={3}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 3 }}>
              <Skeleton variant="rectangular" height={120} />
            </Grid>
          ))}
        </Grid>
        <Skeleton variant="rectangular" height={400} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 3 }}>
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
            {t("Reconciliation Workspace")}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {t(
              "Monitor and manage invoice reconciliation across your organization",
            )}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 2 }}>
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={() => {
              loadOverview();
              setRevision((v) => v + 1);
            }}
          >
            {t("Refresh")}
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => {
              /* Create new session */
            }}
          >
            {t("New Session")}
          </Button>
        </Box>
      </Box>

      {/* Error Alert */}
      {error && (
        <Alert severity="error" onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      {/* KPI Cards */}
      {overview && (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Invoices Processed")}
              value={overview.kpis.total_invoices_processed}
              icon={InvoiceIcon}
              color="primary"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Reconciled")}
              value={overview.kpis.total_reconciled}
              subtitle={`${overview.kpis.auto_reconciliation_rate.toFixed(1)}% auto`}
              icon={ApprovedIcon}
              color="success"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Pending")}
              value={overview.kpis.pending_reconciliation}
              icon={PendingIcon}
              color="warning"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Exceptions")}
              value={overview.kpis.total_exceptions}
              subtitle={`${overview.kpis.blocking_exceptions} blocking`}
              icon={ExceptionIcon}
              color="error"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Potential Duplicates")}
              value={overview.kpis.potential_duplicate_amount}
              icon={DuplicateIcon}
              color="warning"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Discrepancy Value")}
              value={overview.kpis.total_discrepancy_value}
              icon={AnalyticsIcon}
              color="error"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <KPICard
              title={t("Outstanding Payables")}
              value={overview.kpis.outstanding_payables}
              icon={PaymentIcon}
              color="info"
            />
          </Grid>
        </Grid>
      )}

      {/* Tabs */}
      <Paper sx={{ p: 1 }}>
        <Tabs
          value={selectedTab}
          onChange={(_, v) => setSelectedTab(v)}
          variant="fullWidth"
          aria-label="Reconciliation tabs"
        >
          <Tab label={t("Matches")} icon={<RuleIcon />} />
          <Tab label={t("Exceptions")} icon={<ExceptionIcon />} />
          <Tab label={t("Duplicates")} icon={<DuplicateIcon />} />
          <Tab label={t("Vendor Statements")} icon={<DocumentIcon />} />
          <Tab label={t("Payments")} icon={<PaymentIcon />} />
          <Tab label={t("Analytics")} icon={<AnalyticsIcon />} />
          <Tab label={t("Approvals")} icon={<ApprovalIcon />} />
        </Tabs>
      </Paper>

      {/* Tab Panels */}
      {selectedTab === 0 && (
        <ReconciliationMatchesPanel
          matches={matches}
          total={totalMatches}
          loading={matchesLoading}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          filters={filters}
          onFiltersChange={setFilters}
          search={search}
          onSearchChange={setSearch}
          onOpenMatch={handleOpenMatch}
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}

      {selectedTab === 1 && (
        <ExceptionsPanel
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}

      {selectedTab === 2 && (
        <DuplicatesPanel
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}

      {selectedTab === 3 && (
        <VendorStatementsPanel
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}

      {selectedTab === 4 && (
        <PaymentsPanel
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}

      {selectedTab === 5 && (
        <AnalyticsPanel
          overview={overview}
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
          formatNumber={formatNumber}
        />
      )}

      {selectedTab === 6 && (
        <ApprovalsPanel
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          t={t}
        />
      )}
    </Box>
  );
}

// ============================================================
// Sub-components
// ============================================================

function ReconciliationMatchesPanel({
  matches,
  total,
  loading,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  filters,
  onFiltersChange,
  search,
  onSearchChange,
  onOpenMatch,
  formatDate,
  formatCurrency,
  t,
}: {
  matches: ReconciliationMatch[];
  total: number;
  loading: boolean;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  filters: Record<string, string>;
  onFiltersChange: (filters: Record<string, string>) => void;
  search: string;
  onSearchChange: (search: string) => void;
  onOpenMatch: (match: ReconciliationMatch) => void;
  formatDate: (value: string) => string;
  formatCurrency: (value: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {/* Toolbar */}
      <Box
        sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}
      >
        <Box sx={{ flex: 1, minWidth: 200 }}>
          <TextField
            placeholder={t("Search invoices, vendors...")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            size="small"
            sx={{ width: "100%" }}
          />
        </Box>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <Select
            value={filters.outcome}
            onChange={(e) =>
              onFiltersChange({ ...filters, outcome: e.target.value })
            }
            label={t("Outcome")}
          >
            <MenuItem value="">{t("All Outcomes")}</MenuItem>
            <MenuItem value="MATCHED">{t("Matched")}</MenuItem>
            <MenuItem value="EXCEPTION">{t("Exception")}</MenuItem>
            <MenuItem value="REVIEW_REQUIRED">{t("Review Required")}</MenuItem>
            <MenuItem value="REJECTED">{t("Rejected")}</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <Select
            value={filters.confidence_band}
            onChange={(e) =>
              onFiltersChange({ ...filters, confidence_band: e.target.value })
            }
            label={t("Confidence")}
          >
            <MenuItem value="">{t("All")}</MenuItem>
            <MenuItem value="HIGH">{t("High")}</MenuItem>
            <MenuItem value="MEDIUM">{t("Medium")}</MenuItem>
            <MenuItem value="LOW">{t("Low")}</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <Select
            value={filters.decision}
            onChange={(e) =>
              onFiltersChange({ ...filters, decision: e.target.value })
            }
            label={t("Decision")}
          >
            <MenuItem value="">{t("All")}</MenuItem>
            <MenuItem value="PENDING">{t("Pending")}</MenuItem>
            <MenuItem value="APPROVED">{t("Approved")}</MenuItem>
            <MenuItem value="REJECTED">{t("Rejected")}</MenuItem>
            <MenuItem value="SENT_FOR_REVIEW">{t("Sent for Review")}</MenuItem>
          </Select>
        </FormControl>
      </Box>

      {/* Table */}
      <TableContainer>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>{t("Invoice")}</TableCell>
              <TableCell>{t("Vendor")}</TableCell>
              <TableCell>{t("Date")}</TableCell>
              <TableCell align="right">{t("Amount")}</TableCell>
              <TableCell>{t("Outcome")}</TableCell>
              <TableCell>{t("Method")}</TableCell>
              <TableCell>{t("Confidence")}</TableCell>
              <TableCell>{t("Decision")}</TableCell>
              <TableCell>{t("Actions")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton variant="text" width="60%" />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="text" width="80%" />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="text" width="60%" />
                  </TableCell>
                  <TableCell align="right">
                    <Skeleton variant="text" width="50%" />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="circular" width={24} height={24} />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="text" width="60%" />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="text" width="40%" />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="circular" width={24} height={24} />
                  </TableCell>
                  <TableCell>
                    <Skeleton variant="circular" width={32} height={32} />
                  </TableCell>
                </TableRow>
              ))
            ) : matches.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  align="center"
                  sx={{ py: 4, color: "text.secondary" }}
                >
                  {t("No matches found")}
                </TableCell>
              </TableRow>
            ) : (
              matches.map((match) => (
                <TableRow
                  key={match.id}
                  hover
                  onClick={() => onOpenMatch(match)}
                  sx={{ cursor: "pointer" }}
                >
                  <TableCell>
                    <Box sx={{ display: "flex", flexDirection: "column" }}>
                      <Typography
                        variant="body2"
                        component="span"
                        sx={{ fontWeight: 600 }}
                      >
                        {match.invoice_number}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        v{match.invoice_version}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>{match.vendor_name || "—"}</TableCell>
                  <TableCell>
                    {formatDate(
                      (match.explanation?.invoice_date as string) || "",
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {match.explanation?.invoice_total
                      ? formatCurrency(
                          match.explanation.invoice_total as string,
                        )
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      status={match.outcome}
                      tone={outcomeTones[match.outcome] || "information"}
                      label={t(match.outcome.replace(/_/g, " "))}
                    />
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={methodLabels[match.method] || match.method}
                      size="small"
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      {match.confidence && (
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 0.5,
                          }}
                        >
                          <LinearProgress
                            variant="determinate"
                            value={Math.round(Number(match.confidence) * 100)}
                            sx={{ width: 80, height: 6, borderRadius: 1 }}
                            color={
                              match.confidence_band === "HIGH"
                                ? "success"
                                : match.confidence_band === "MEDIUM"
                                  ? "warning"
                                  : "error"
                            }
                          />
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 500, minWidth: 45 }}
                          >
                            {(Number(match.confidence) * 100).toFixed(1)}%
                          </Typography>
                        </Box>
                      )}
                      <Chip
                        label={
                          confidenceBandLabels[match.confidence_band] ||
                          match.confidence_band
                        }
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
                      />
                    </Box>
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      status={match.decision}
                      tone={decisionTones[match.decision] || "information"}
                      label={t(match.decision.replace(/_/g, " "))}
                    />
                  </TableCell>
                  <TableCell>
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenMatch(match);
                      }}
                      aria-label="View details"
                    >
                      <ViewIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Pagination */}
      <TablePagination
        component="div"
        count={total}
        page={page}
        onPageChange={(_: unknown, p: number) => onPageChange(p)}
        rowsPerPage={pageSize}
        onRowsPerPageChange={(e) => onPageSizeChange(Number(e.target.value))}
        labelRowsPerPage={t("Rows per page")}
        labelDisplayedRows={({ from, to, count }) =>
          `${from}–${to} ${t("of")} ${count}`
        }
      />
    </Box>
  );
}

function ExceptionsPanel({
  formatDate,
  formatCurrency,
  t,
}: {
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Alert severity="info">
      {t(
        "Exceptions panel - to be implemented with full exception management UI",
      )}
    </Alert>
  );
}

function DuplicatesPanel({
  formatDate,
  formatCurrency,
  t,
}: {
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Alert severity="info">
      {t("Duplicates panel - to be implemented with cluster review UI")}
    </Alert>
  );
}

function VendorStatementsPanel({
  formatDate,
  formatCurrency,
  t,
}: {
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Alert severity="info">
      {t("Vendor Statements panel - to be implemented")}
    </Alert>
  );
}

function PaymentsPanel({
  formatDate,
  formatCurrency,
  t,
}: {
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Alert severity="info">{t("Payments panel - to be implemented")}</Alert>
  );
}

function AnalyticsPanel({
  overview,
  formatDate,
  formatCurrency,
  t,
  formatNumber,
}: {
  overview: ReconciliationOverview | null;
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
  formatNumber: (value: number) => string;
}) {
  if (!overview) return null;

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              {t("Monthly Processing")}
            </Typography>
            <TableContainer sx={{ maxHeight: 300 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("Month")}</TableCell>
                    <TableCell align="right">{t("Processed")}</TableCell>
                    <TableCell align="right">{t("Reconciled")}</TableCell>
                    <TableCell align="right">{t("Rate")}</TableCell>
                    <TableCell align="right">{t("Value")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {overview.charts.monthly_processing
                    .slice(-12)
                    .map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>{row.month}</TableCell>
                        <TableCell align="right">
                          {formatNumber(row.processed)}
                        </TableCell>
                        <TableCell align="right">
                          {formatNumber(row.reconciled)}
                        </TableCell>
                        <TableCell align="right">
                          {row.processed > 0
                            ? ((row.reconciled / row.processed) * 100).toFixed(
                                1,
                              ) + "%"
                            : "—"}
                        </TableCell>
                        <TableCell align="right">
                          {formatCurrency(row.value)}
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              {t("Exception Categories")}
            </Typography>
            <TableContainer sx={{ maxHeight: 300 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("Category")}</TableCell>
                    <TableCell align="right">{t("Count")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {overview.charts.exception_categories.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{t(row.code)}</TableCell>
                      <TableCell align="right">
                        {formatNumber(row.count)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              {t("Vendor Discrepancies")}
            </Typography>
            <TableContainer sx={{ maxHeight: 300 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("Vendor")}</TableCell>
                    <TableCell align="right">{t("Exceptions")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {overview.charts.vendor_discrepancies.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{row.vendor || "Unknown"}</TableCell>
                      <TableCell align="right">
                        {formatNumber(row.count)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 6 }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              {t("Spend Leakage")}
            </Typography>
            <TableContainer sx={{ maxHeight: 300 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("Code")}</TableCell>
                    <TableCell align="right">{t("Count")}</TableCell>
                    <TableCell align="right">{t("Amount")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {overview.charts.spend_leakage.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{t(row.code)}</TableCell>
                      <TableCell align="right">
                        {formatNumber(row.count)}
                      </TableCell>
                      <TableCell align="right">
                        {formatCurrency(row.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}

function ApprovalsPanel({
  formatDate,
  formatCurrency,
  t,
}: {
  formatDate: (v: string) => string;
  formatCurrency: (v: string) => string;
  t: (key: string) => string;
}) {
  return (
    <Alert severity="info">
      {t("Approvals panel - to be implemented with workflow management UI")}
    </Alert>
  );
}
