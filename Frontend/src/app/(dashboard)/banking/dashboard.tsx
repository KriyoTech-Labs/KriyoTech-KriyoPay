"use client";
import { useLanguage } from "@/components/language-provider";
import { useDialogs } from "@/components/dialogs";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  CreditCard,
  Truck,
  Fuel,
  QrCode,
  Send,
  Eye,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  Banknote,
  Wallet,
  Zap,
  Clock,
  Download,
  Filter,
  Search,
} from "lucide-react";
import {
  MainCard,
  TextField,
  SelectField,
  DateField,
  SearchInput,
  EmptyState,
  LoadingSkeleton,
  StatusBadge,
  DataTable,
} from "@/mantis";
import {
  Button,
  Box,
  Typography,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableContainer,
  Chip,
} from "@mui/material";

type PayoutRow = {
  id: string;
  instruction_id: string;
  invoice_number: string;
  vendor: string;
  amount: number;
  currency: string;
  mode: string;
  status: "PENDING" | "PROCESSING" | "SUCCESS" | "FAILED" | "REJECTED";
  provider_ref: string;
  created_at: string;
  processed_at: string | null;
};

type FastagRow = {
  id: string;
  vehicle_number: string;
  tag_id: string;
  provider: string;
  balance: number;
  last_synced: string;
  unmatched_count: number;
  status: "ACTIVE" | "SYNCING" | "ERROR";
};

type FuelCardRow = {
  id: string;
  card_number: string;
  vehicle_number: string;
  provider: string;
  balance: number;
  last_synced: string;
  anomalies_count: number;
  status: "ACTIVE" | "SYNCING" | "ERROR";
};

type UPIRow = {
  id: string;
  invoice_number: string;
  customer: string;
  vpa: string;
  amount: number;
  currency: string;
  status: "ACTIVE" | "PAID" | "EXPIRED" | "PENDING";
  expires_at: string;
  paid_at: string | null;
  qr_code_url: string;
};

export default function BankingDashboard() {
  const { t } = useLanguage();
  const { notice } = useDialogs();
  const [activeTab, setActiveTab] = useState<
    "payouts" | "fastag" | "fuel" | "upi"
  >("payouts");

  // Payouts state
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [payoutsFilter, setPayoutsFilter] = useState<
    "all" | "pending" | "success" | "failed"
  >("all");

  // FASTag state
  const [fastagAccounts, setFastagAccounts] = useState<FastagRow[]>([]);
  const [fastagLoading, setFastagLoading] = useState(false);

  // Fuel card state
  const [fuelCards, setFuelCards] = useState<FuelCardRow[]>([]);
  const [fuelLoading, setFuelLoading] = useState(false);

  // UPI state
  const [upiAccounts, setUpiAccounts] = useState<UPIRow[]>([]);
  const [upiLoading, setUpiLoading] = useState(false);

  const loadPayouts = useCallback(async () => {
    setPayoutsLoading(true);
    try {
      const res = await apiFetch(`/banking/payouts?status=${payoutsFilter}`);
      if (res.ok) {
        const data = await res.json();
        setPayouts(data.results || []);
      }
    } catch (e) {
      console.error("Failed to load payouts:", e);
    } finally {
      setPayoutsLoading(false);
    }
  }, [payoutsFilter]);

  const loadFastagAccounts = useCallback(async () => {
    setFastagLoading(true);
    try {
      const res = await apiFetch("/banking/fastag/accounts");
      if (res.ok) {
        const data = await res.json();
        setFastagAccounts(data.results || []);
      }
    } catch (e) {
      console.error("Failed to load FASTag accounts:", e);
    } finally {
      setFastagLoading(false);
    }
  }, []);

  const loadFuelCards = useCallback(async () => {
    setFuelLoading(true);
    try {
      const res = await apiFetch("/banking/fuel-cards");
      if (res.ok) {
        const data = await res.json();
        setFuelCards(data.results || []);
      }
    } catch (e) {
      console.error("Failed to load fuel cards:", e);
    } finally {
      setFuelLoading(false);
    }
  }, []);

  const loadUpiAccounts = useCallback(async () => {
    setUpiLoading(true);
    try {
      const res = await apiFetch("/banking/upi/accounts");
      if (res.ok) {
        const data = await res.json();
        setUpiAccounts(data.results || []);
      }
    } catch (e) {
      console.error("Failed to load UPI accounts:", e);
    } finally {
      setUpiLoading(false);
    }
  }, []);

  useEffect(() => {
    switch (activeTab) {
      case "payouts":
        void loadPayouts();
        break;
      case "fastag":
        void loadFastagAccounts();
        break;
      case "fuel":
        void loadFuelCards();
        break;
      case "upi":
        void loadUpiAccounts();
        break;
    }
  }, [
    activeTab,
    loadPayouts,
    loadFastagAccounts,
    loadFuelCards,
    loadUpiAccounts,
  ]);

  async function triggerPayout(instructionId: string) {
    try {
      const res = await apiFetch(`/banking/payouts/${instructionId}/process`, {
        method: "POST",
      });
      if (res.ok) {
        notice("Payout processed successfully", "success");
        await loadPayouts();
      } else {
        notice("Payout processing failed", "error");
      }
    } catch (e) {
      notice("Payout processing failed", "error");
    }
  }

  async function syncFastag(accountId: string) {
    try {
      const res = await apiFetch(`/banking/fastag/accounts/${accountId}/sync`, {
        method: "POST",
      });
      if (res.ok) {
        notice("FASTag sync completed", "success");
        await loadFastagAccounts();
      } else {
        notice("FASTag sync failed", "error");
      }
    } catch (e) {
      notice("FASTag sync failed", "error");
    }
  }

  async function syncFuelCard(cardId: string) {
    try {
      const res = await apiFetch(`/banking/fuel-cards/${cardId}/sync`, {
        method: "POST",
      });
      if (res.ok) {
        notice("Fuel card sync completed", "success");
        await loadFuelCards();
      } else {
        notice("Fuel card sync failed", "error");
      }
    } catch (e) {
      notice("Fuel card sync failed", "error");
    }
  }

  async function regenerateUpi(invoiceId: string) {
    try {
      const res = await apiFetch(`/banking/upi/accounts/regenerate`, {
        method: "POST",
        body: JSON.stringify({ invoice_id: invoiceId }),
      });
      if (res.ok) {
        notice("UPI account regenerated", "success");
        await loadUpiAccounts();
      } else {
        notice("UPI regeneration failed", "error");
      }
    } catch (e) {
      notice("UPI regeneration failed", "error");
    }
  }

  function getStatusBadge(status: string) {
    const variants: Record<
      string,
      | "default"
      | "error"
      | "warning"
      | "success"
      | "info"
      | "pending"
      | "processing"
      | "completed"
      | "failed"
    > = {
      PENDING: "pending",
      PROCESSING: "processing",
      SUCCESS: "success",
      FAILED: "failed",
      REJECTED: "failed",
      ACTIVE: "success",
      SYNCING: "processing",
      ERROR: "failed",
      PAID: "success",
      EXPIRED: "failed",
    };
    return (
      <StatusBadge
        label={t(status)}
        variant={variants[status] || "default"}
        size="small"
      />
    );
  }

  function formatAmount(amount: number, currency: string = "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  }

  function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const tabs = [
    {
      value: "payouts",
      label: t("Bank Payouts"),
      icon: Send,
      badge: payouts.filter(
        (p) => p.status === "PENDING" || p.status === "PROCESSING",
      ).length,
    },
    {
      value: "fastag",
      label: t("FASTag Reconciliation"),
      icon: Truck,
      badge: fastagAccounts.filter(
        (f) => f.status === "ERROR" || f.unmatched_count > 0,
      ).length,
    },
    {
      value: "fuel",
      label: t("Fuel Card Integration"),
      icon: Fuel,
      badge: fuelCards.filter(
        (f) => f.status === "ERROR" || f.anomalies_count > 0,
      ).length,
    },
    {
      value: "upi",
      label: t("UPI Virtual Accounts"),
      icon: QrCode,
      badge: upiAccounts.filter(
        (u) => u.status === "EXPIRED" || u.status === "PENDING",
      ).length,
    },
  ];

  // Payouts DataTable columns
  const payoutColumns = [
    {
      id: "invoice_number",
      label: t("Invoice"),
      minWidth: 150,
      render: (row: PayoutRow) => row.invoice_number,
    },
    {
      id: "vendor",
      label: t("Vendor"),
      minWidth: 150,
      render: (row: PayoutRow) => row.vendor,
    },
    {
      id: "amount",
      label: t("Amount"),
      minWidth: 140,
      align: "right" as const,
      render: (row: PayoutRow) => formatAmount(row.amount, row.currency),
    },
    {
      id: "mode",
      label: t("Mode"),
      minWidth: 100,
      render: (row: PayoutRow) => (
        <Chip size="small" variant="outlined" label={row.mode} />
      ),
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 120,
      render: (row: PayoutRow) => getStatusBadge(row.status),
    },
    {
      id: "provider_ref",
      label: t("Provider Ref"),
      minWidth: 140,
      render: (row: PayoutRow) => row.provider_ref || "-",
    },
    {
      id: "created_at",
      label: t("Created"),
      minWidth: 160,
      render: (row: PayoutRow) => formatDate(row.created_at),
    },
    {
      id: "processed_at",
      label: t("Processed"),
      minWidth: 160,
      render: (row: PayoutRow) =>
        row.processed_at ? formatDate(row.processed_at) : "-",
    },
    {
      id: "actions",
      label: t("Actions"),
      minWidth: 140,
      render: (row: PayoutRow) => (
        <Stack direction="row" spacing={1}>
          {row.status === "PENDING" && (
            <Button
              size="small"
              onClick={() => triggerPayout(row.instruction_id)}
              disabled={payoutsLoading}
              startIcon={<Send size={12} />}
            >
              {t("Process")}
            </Button>
          )}
          {row.provider_ref && (
            <Button
              size="small"
              startIcon={<Eye size={12} />}
              sx={{
                background: "transparent",
                border: "none",
                color: "inherit",
                p: 0,
              }}
            ></Button>
          )}
        </Stack>
      ),
    },
  ];

  // FASTag columns
  const fastagColumns = [
    {
      id: "vehicle_number",
      label: t("Vehicle"),
      minWidth: 140,
      render: (row: FastagRow) => (
        <Typography
          variant="body2"
          component="span"
          className="font-mono text-sm"
        >
          {row.vehicle_number}
        </Typography>
      ),
    },
    {
      id: "tag_id",
      label: t("Tag ID"),
      minWidth: 140,
      render: (row: FastagRow) => (
        <Typography
          variant="caption"
          component="span"
          className="font-mono text-xs"
        >
          {row.tag_id}
        </Typography>
      ),
    },
    {
      id: "provider",
      label: t("Provider"),
      minWidth: 120,
      render: (row: FastagRow) => (
        <Chip size="small" variant="outlined" label={row.provider} />
      ),
    },
    {
      id: "balance",
      label: t("Balance"),
      minWidth: 120,
      align: "right" as const,
      render: (row: FastagRow) => formatAmount(row.balance),
    },
    {
      id: "last_synced",
      label: t("Last Sync"),
      minWidth: 160,
      render: (row: FastagRow) => formatDate(row.last_synced),
    },
    {
      id: "unmatched",
      label: t("Unmatched"),
      minWidth: 120,
      render: (row: FastagRow) =>
        row.unmatched_count > 0 ? (
          <Chip
            size="small"
            color="error"
            variant="filled"
            label={`${row.unmatched_count} ${t("unmatched")}`}
          />
        ) : (
          <Chip size="small" variant="outlined" label={t("All matched")} />
        ),
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 100,
      render: (row: FastagRow) => getStatusBadge(row.status),
    },
    {
      id: "actions",
      label: t("Actions"),
      minWidth: 100,
      render: (row: FastagRow) => (
        <Button
          size="small"
          onClick={() => syncFastag(row.id)}
          disabled={fastagLoading}
          startIcon={<RefreshCw size={12} />}
        >
          {t("Sync")}
        </Button>
      ),
    },
  ];

  // Fuel Card columns
  const fuelColumns = [
    {
      id: "card_number",
      label: t("Card No"),
      minWidth: 140,
      render: (row: FuelCardRow) => (
        <Typography
          variant="caption"
          component="span"
          className="font-mono text-xs"
        >
          {row.card_number}
        </Typography>
      ),
    },
    {
      id: "vehicle_number",
      label: t("Vehicle"),
      minWidth: 140,
      render: (row: FuelCardRow) => (
        <Typography
          variant="body2"
          component="span"
          className="font-mono text-sm"
        >
          {row.vehicle_number}
        </Typography>
      ),
    },
    {
      id: "provider",
      label: t("Provider"),
      minWidth: 120,
      render: (row: FuelCardRow) => (
        <Chip size="small" variant="outlined" label={row.provider} />
      ),
    },
    {
      id: "balance",
      label: t("Balance"),
      minWidth: 120,
      align: "right" as const,
      render: (row: FuelCardRow) => formatAmount(row.balance),
    },
    {
      id: "last_synced",
      label: t("Last Sync"),
      minWidth: 160,
      render: (row: FuelCardRow) => formatDate(row.last_synced),
    },
    {
      id: "anomalies",
      label: t("Anomalies"),
      minWidth: 120,
      render: (row: FuelCardRow) =>
        row.anomalies_count > 0 ? (
          <Chip
            size="small"
            color="error"
            variant="filled"
            label={`${row.anomalies_count} ${t("anomaly")}`}
          />
        ) : (
          <Chip size="small" variant="outlined" label={t("Clean")} />
        ),
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 100,
      render: (row: FuelCardRow) => getStatusBadge(row.status),
    },
    {
      id: "actions",
      label: t("Actions"),
      minWidth: 100,
      render: (row: FuelCardRow) => (
        <Button
          size="small"
          onClick={() => syncFuelCard(row.id)}
          disabled={fuelLoading}
          startIcon={<RefreshCw size={12} />}
        >
          {t("Sync")}
        </Button>
      ),
    },
  ];

  // UPI columns
  const upiColumns = [
    {
      id: "invoice_number",
      label: t("Invoice"),
      minWidth: 150,
      render: (row: UPIRow) => row.invoice_number,
    },
    {
      id: "customer",
      label: t("Customer"),
      minWidth: 140,
      render: (row: UPIRow) => row.customer,
    },
    {
      id: "vpa",
      label: t("VPA"),
      minWidth: 140,
      render: (row: UPIRow) => (
        <Typography
          variant="caption"
          component="span"
          className="font-mono text-xs"
        >
          {row.vpa}
        </Typography>
      ),
    },
    {
      id: "amount",
      label: t("Amount"),
      minWidth: 120,
      align: "right" as const,
      render: (row: UPIRow) => formatAmount(row.amount, row.currency),
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 100,
      render: (row: UPIRow) => getStatusBadge(row.status),
    },
    {
      id: "expires_at",
      label: t("Expires"),
      minWidth: 140,
      render: (row: UPIRow) => formatDate(row.expires_at),
    },
    {
      id: "paid_at",
      label: t("Paid At"),
      minWidth: 160,
      render: (row: UPIRow) => (row.paid_at ? formatDate(row.paid_at) : "-"),
    },
    {
      id: "qr_code",
      label: t("QR Code"),
      minWidth: 100,
      render: (row: UPIRow) =>
        row.qr_code_url && (
          <Button
            size="small"
            startIcon={<QrCode size={12} />}
            sx={{
              background: "transparent",
              border: "none",
              color: "text.forest",
              p: 0,
            }}
          ></Button>
        ),
    },
    {
      id: "actions",
      label: t("Actions"),
      minWidth: 140,
      render: (row: UPIRow) => (
        <Stack direction="row" spacing={1}>
          {row.status === "EXPIRED" && (
            <Button
              size="small"
              onClick={() => regenerateUpi(row.id)}
              startIcon={<RefreshCw size={12} />}
            >
              {t("Regenerate")}
            </Button>
          )}
          {row.qr_code_url && (
            <Button
              size="small"
              startIcon={<Eye size={12} />}
              sx={{
                background: "transparent",
                border: "none",
                color: "text.slate-400",
                p: 0,
              }}
            ></Button>
          )}
        </Stack>
      ),
    },
  ];

  return (
    <Box component="main" className="w-full min-w-0 space-y-6 px-5 py-8">
      <Box>
        <Typography
          variant="caption"
          className="text-xs font-bold uppercase tracking-[.14em] text-forest"
        >
          {t("Connected Banking & Expense Automation")}
        </Typography>
        <Typography variant="h3" className="mt-2 text-2xl font-bold">
          {t("Banking Automation Dashboard")}
        </Typography>
        <Typography variant="body2" className="mt-1 text-sm text-slate-500">
          {t(
            "Direct payouts, FASTag reconciliation, fuel cards, and UPI virtual accounts",
          )}
        </Typography>
      </Box>

      <Box className="w-full">
        <div
          role="tablist"
          aria-label={t("Banking Tabs")}
          className="mb-6 border-b border-line"
        >
          <Stack direction="row" spacing={2} useFlexGap>
            {tabs.map((tab) => (
              <Button
                key={tab.value}
                variant={activeTab === tab.value ? "contained" : "text"}
                color={activeTab === tab.value ? "primary" : "inherit"}
                onClick={() =>
                  setActiveTab(
                    tab.value as "payouts" | "fastag" | "fuel" | "upi",
                  )
                }
                className="flex items-center gap-2 whitespace-nowrap"
              >
                <tab.icon size={16} />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <Chip
                    size="small"
                    color="error"
                    variant="filled"
                    label={String(tab.badge)}
                  />
                )}
              </Button>
            ))}
          </Stack>
        </div>

        {/* Bank Payouts Tab */}
        {activeTab === "payouts" && (
          <MainCard className="p-5">
            <Box className="flex items-center justify-between flex-wrap gap-3">
              <Typography variant="h6" className="text-sm font-bold">
                {t("Payout Instructions")}
              </Typography>
              <Box className="flex items-center gap-2">
                <Box className="text-xs font-semibold">
                  {t("Status")}
                  <SelectField
                    name="payout_status"
                    label={t("Status")}
                    value={payoutsFilter}
                    onChange={(e) =>
                      setPayoutsFilter(
                        (e.target as HTMLSelectElement).value as any,
                      )
                    }
                    native
                    size="small"
                    sx={{ minWidth: 140, mt: 1.5 }}
                    options={[
                      { value: "all", label: t("All") },
                      { value: "pending", label: t("Pending") },
                      { value: "success", label: t("Success") },
                      { value: "failed", label: t("Failed") },
                    ]}
                  />
                </Box>
                <Button
                  onClick={loadPayouts}
                  disabled={payoutsLoading}
                  size="small"
                  startIcon={
                    <RefreshCw
                      size={14}
                      className={payoutsLoading ? "animate-spin mr-1" : "mr-1"}
                    />
                  }
                >
                  {t("Refresh")}
                </Button>
              </Box>
            </Box>
            <Typography
              variant="caption"
              className="mt-1 text-xs text-slate-500"
            >
              {t(
                "Direct NEFT/RTGS/IMPS/UPI payouts via RazorpayX or ICICI CIB. No manual CSV uploads.",
              )}
            </Typography>

            <Box className="mt-4" sx={{ overflowX: "auto" }}>
              {payoutsLoading ? (
                <LoadingSkeleton variant="table" rows={5} />
              ) : payouts.length === 0 ? (
                <EmptyState
                  variant="empty"
                  title={t("No payout instructions found")}
                  fullHeight
                />
              ) : (
                <DataTable
                  columns={payoutColumns}
                  rows={payouts}
                  getRowId={(row) => row.id}
                  emptyMessage={t("No payout instructions found")}
                />
              )}
            </Box>
          </MainCard>
        )}

        {/* FASTag Tab */}
        {activeTab === "fastag" && (
          <MainCard className="p-5">
            <Box className="flex items-center justify-between">
              <Typography variant="h6" className="text-sm font-bold">
                {t("FASTag Accounts")}
              </Typography>
              <Button
                onClick={loadFastagAccounts}
                disabled={fastagLoading}
                size="small"
                startIcon={
                  <RefreshCw
                    size={14}
                    className={fastagLoading ? "animate-spin mr-1" : "mr-1"}
                  />
                }
              >
                {t("Refresh All")}
              </Button>
            </Box>
            <Typography
              variant="caption"
              className="mt-1 text-xs text-slate-500"
            >
              {t(
                "Auto-sync with ICICI, IDFC, Paytm FASTag. Route deviation detection and auto-reconciliation.",
              )}
            </Typography>

            <Box className="mt-4" sx={{ overflowX: "auto" }}>
              {fastagLoading ? (
                <LoadingSkeleton variant="table" rows={5} />
              ) : fastagAccounts.length === 0 ? (
                <EmptyState
                  variant="empty"
                  title={t("No FASTag accounts configured")}
                  fullHeight
                />
              ) : (
                <DataTable
                  columns={fastagColumns}
                  rows={fastagAccounts}
                  getRowId={(row) => row.id}
                  emptyMessage={t("No FASTag accounts configured")}
                />
              )}
            </Box>
          </MainCard>
        )}

        {/* Fuel Card Tab */}
        {activeTab === "fuel" && (
          <MainCard className="p-5">
            <Box className="flex items-center justify-between">
              <Typography variant="h6" className="text-sm font-bold">
                {t("Fuel Cards")}
              </Typography>
              <Button
                onClick={loadFuelCards}
                disabled={fuelLoading}
                size="small"
                startIcon={
                  <RefreshCw
                    size={14}
                    className={fuelLoading ? "animate-spin mr-1" : "mr-1"}
                  />
                }
              >
                {t("Refresh All")}
              </Button>
            </Box>
            <Typography
              variant="caption"
              className="mt-1 text-xs text-slate-500"
            >
              {t(
                "Real-time HPCL DriveTrack, IOCL XTRAPOWER, BPCL SmartFleet integration. Fraud detection enabled.",
              )}
            </Typography>

            <Box className="mt-4" sx={{ overflowX: "auto" }}>
              {fuelLoading ? (
                <LoadingSkeleton variant="table" rows={5} />
              ) : fuelCards.length === 0 ? (
                <EmptyState
                  variant="empty"
                  title={t("No fuel cards configured")}
                  fullHeight
                />
              ) : (
                <DataTable
                  columns={fuelColumns}
                  rows={fuelCards}
                  getRowId={(row) => row.id}
                  emptyMessage={t("No fuel cards configured")}
                />
              )}
            </Box>
          </MainCard>
        )}

        {/* UPI Virtual Accounts Tab */}
        {activeTab === "upi" && (
          <MainCard className="p-5">
            <Box className="flex items-center justify-between">
              <Typography variant="h6" className="text-sm font-bold">
                {t("UPI Virtual Accounts")}
              </Typography>
              <Button
                onClick={loadUpiAccounts}
                disabled={upiLoading}
                size="small"
                startIcon={
                  <RefreshCw
                    size={14}
                    className={upiLoading ? "animate-spin mr-1" : "mr-1"}
                  />
                }
              >
                {t("Refresh")}
              </Button>
            </Box>
            <Typography
              variant="caption"
              className="mt-1 text-xs text-slate-500"
            >
              {t(
                "Dynamic UPI QR codes and Virtual Accounts per invoice. Instant settlement tracking.",
              )}
            </Typography>

            <Box className="mt-4" sx={{ overflowX: "auto" }}>
              {upiLoading ? (
                <LoadingSkeleton variant="table" rows={5} />
              ) : upiAccounts.length === 0 ? (
                <EmptyState
                  variant="empty"
                  title={t("No UPI virtual accounts created yet")}
                  fullHeight
                />
              ) : (
                <DataTable
                  columns={upiColumns}
                  rows={upiAccounts}
                  getRowId={(row) => row.id}
                  emptyMessage={t("No UPI virtual accounts created yet")}
                />
              )}
            </Box>
          </MainCard>
        )}
      </Box>
    </Box>
  );
}
