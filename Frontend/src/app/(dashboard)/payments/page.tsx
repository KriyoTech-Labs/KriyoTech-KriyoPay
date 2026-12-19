"use client";

import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { useDialogs } from "@/components/dialogs";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { ContentSkeleton, PageSkeleton } from "@/components/content-skeleton";
import { ArrowRight, Search, Wallet } from "lucide-react";
import { useListPagination } from "@/components/list-pagination";
import NextLink from "next/link";
import dayjs from "dayjs";
import { useState, useEffect, useRef, useCallback, FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Autocomplete,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Box,
  Typography,
  TextField as MuiTextField,
} from "@mui/material";
import {
  DataTable,
  MainCard,
  StatusBadge,
  TextField,
  SelectField,
  DateField,
  SearchInput,
  ConfirmDialog,
  EmptyState,
} from "@/mantis";
import { LiveData } from "@/components/live-data";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const holdLabels = {
  missing_supplier: "Supplier missing",
  unapproved_supplier: "Supplier needs approval",
  blocking_exception: "Invoice needs review",
};
const paymentModes = {
  BANK_TRANSFER: "Bank transfer",
  UPI: "UPI",
  CHEQUE: "Cheque",
  CASH: "Cash",
  OTHER: "Other",
};

type Invoice = {
  id: string;
  invoice_number: string;
  branch?: string | null;
  vendor: string | null;
  status: string;
  vendor_name?: string;
  supplier_name?: string;
  due_date?: string;
  outstanding_balance: string;
  payment_hold:
    "missing_supplier" | "unapproved_supplier" | "blocking_exception" | null;
  payment_status: string;
};
type Vendor = { id: string; name: string };
type PayoutInstruction = {
  id: string;
  invoice_id: string;
  invoice_number: string;
  vendor_name: string;
  amount: string;
  currency: string;
  status: "AWAITING_APPROVAL" | "APPROVED" | "REJECTED" | "CANCELLED" | "STALE";
  requested_by: string;
  requested_by_id: string | null;
  reviewed_by: string;
  review_note: string;
  created_at: string;
  execution: string;
};

async function loadPaymentQueue(fresh: boolean): Promise<Invoice[]> {
  const invoices: Invoice[] = [];
  for (let page = 1; ; page++) {
    const response = await apiFetch(
      `/invoices/?status__in=PAYMENT_READY,EXPORTED&payment_status__in=UNPAID,PARTIALLY_PAID&payment_queue=1&page_size=50&page=${page}`,
      fresh ? { cache: "no-store" } : {},
    );
    if (!response.ok)
      throw new Error("Could not load invoices ready for payment.");
    const data = await response.json();
    if (Array.isArray(data)) return data;
    invoices.push(...data.results);
    if (!data.next) return invoices;
  }
}

export default function PaymentsPage() {
  const { t } = useLanguage();
  const { confirm, notice } = useDialogs();
  const [initialLoading, setInitialLoading] = useState(true);
  const [canRecord, setCanRecord] = useState(false);
  const [canReviewPayout, setCanReviewPayout] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [payouts, setPayouts] = useState<PayoutInstruction[]>([]);
  const [payoutInvoiceId, setPayoutInvoiceId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [invoiceId, setInvoiceId] = useState("");
  const [query, setQuery] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [reference, setReference] = useState("");
  const [mode, setMode] = useState("BANK_TRANSFER");
  const [sourceAccount, setSourceAccount] = useState("");
  const [bankAccounts, setBankAccounts] = useState<
    {
      id: string;
      name: string;
      currency: string;
      branch_id: string | null;
      branch_dedicated: boolean;
    }[]
  >([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const paymentKeys = useRef(new Map<string, string>());
  const paymentInFlight = useRef(false);
  const loadVersion = useRef(0);
  const [supplierId, setSupplierId] = useState("");
  const [supplierReason, setSupplierReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<() => Promise<void>>();

  const selectedInvoice = invoices.find((row) => row.id === invoiceId);
  const invoiceBankAccounts = bankAccounts.filter(
    (account) =>
      !account.branch_dedicated ||
      account.branch_id === selectedInvoice?.branch,
  );
  const supplierName = (invoice: Invoice) =>
    invoice.vendor_name ||
    vendors.find((vendor) => vendor.id === invoice.vendor)?.name ||
    invoice.supplier_name ||
    "Supplier missing";
  const invoiceNumber = (invoice: Invoice) =>
    invoice.invoice_number || invoice.id.slice(0, 8);
  const search = query.trim().toLowerCase();
  const filtered = invoices
    .filter((invoice) =>
      [invoiceNumber(invoice), supplierName(invoice)].some((value) =>
        value.toLowerCase().includes(search),
      ),
    )
    .sort(
      (a, b) =>
        Number(Boolean(a.payment_hold)) - Number(Boolean(b.payment_hold)),
    );
  const pagination = useListPagination(filtered, search, "Payment queue pages");
  const { setPage, setPageSize } = pagination;
  const readyCount = invoices.filter((invoice) => !invoice.payment_hold).length;

  function openPayment(invoice: Invoice) {
    setInvoiceId(invoice.id);
    setAmount(invoice.outstanding_balance);
    setPaidAt(dayjs().format("YYYY-MM-DD"));
    setReference("");
    setMode("BANK_TRANSFER");
    setSourceAccount("");
    setDialogError("");
  }

  useEffect(() => {
    setSupplierId("");
    setSupplierReason("");
  }, [invoiceId]);

  async function correctSupplier() {
    if (
      busy ||
      !selectedInvoice ||
      selectedInvoice.vendor ||
      !supplierId ||
      supplierReason.trim().length < 8
    )
      return;
    setBusy(true);
    setDialogError("");
    try {
      if (
        !(await confirm(
          "Link this supplier and return the invoice for matching and approval?",
        ))
      )
        return;
      const response = await apiFetch(
        `/invoices/${selectedInvoice.id}/resolve-missing-supplier/`,
        {
          method: "POST",
          body: JSON.stringify({
            vendor: supplierId,
            reason: supplierReason.trim(),
          }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message ||
            data.detail ||
            "Could not correct the supplier.",
        );
      setInvoiceId("");
      setInvoices((previous) =>
        previous.filter((invoice) => invoice.id !== selectedInvoice.id),
      );
      await load();
      setMessage(
        "Supplier linked. Go to Invoices → Review → Save corrections → Run match → Submit approval. A separate approver must approve it again before you record payment.",
      );
    } catch (error) {
      setDialogError(
        error instanceof Error
          ? error.message
          : "Could not correct the supplier.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function load(silent = false) {
    const version = ++loadVersion.current;
    try {
      const [queue, vr, profileResponse, payoutResponse, accountResponse] =
        await Promise.all([
          loadPaymentQueue(!silent),
          apiFetch("/vendors"),
          apiFetch("/auth/me"),
          apiFetch("/payments/instructions"),
          apiFetch("/bank-reconciliation?accounts=1"),
        ]);
      if (!vr.ok) throw new Error("Could not load suppliers.");
      const [supplierRows, profile, instructions, banks] = await Promise.all([
        vr.json(),
        profileResponse.ok ? profileResponse.json() : null,
        payoutResponse.ok ? payoutResponse.json() : null,
        accountResponse.ok ? accountResponse.json() : null,
      ]);
      if (version !== loadVersion.current) return;
      setInvoices(queue);
      setLoadError("");
      setVendors(supplierRows);
      setBankAccounts(
        (banks?.accounts || []).filter(
          (account: { currency: string }) => account.currency === "INR",
        ),
      );
      if (instructions) setPayouts(instructions.results || []);
      setRefreshVersion((value) => value + 1);
      setCurrentUserId(profile?.id || "");
      setCanRecord(["OWNER", "FINANCE"].includes(profile?.role));
      setCanReviewPayout(
        ["OWNER", "FINANCE", "APPROVER"].includes(profile?.role),
      );
    } catch (e) {
      if (version !== loadVersion.current) return;
      if (silent) throw e;
      setLoadError(
        e instanceof Error ? e.message : "Could not load payment register.",
      );
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canRecord ||
      busy ||
      paymentInFlight.current ||
      !selectedInvoice?.vendor ||
      selectedInvoice.payment_hold
    )
      return;
    const invoice = selectedInvoice;
    paymentInFlight.current = true;
    setBusy(true);
    setDialogError("");
    try {
      if (
        !(await confirm(
          `Record a payment of ${currency.format(Number(amount))} for ${invoiceNumber(invoice)}?`,
        ))
      )
        return;
      const response = await apiFetch(`/invoices/${invoice.id}/payment`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(amount),
          paid_at: paidAt,
          reference: reference,
          mode,
          source_account: sourceAccount || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message || data.detail || "Could not record payment.",
        );
      setInvoiceId("");
      await load();
      notice(t("Payment recorded."), "success");
    } catch (error) {
      setDialogError(
        error instanceof Error ? error.message : "Could not record payment.",
      );
    } finally {
      paymentInFlight.current = false;
      setBusy(false);
    }
  }

  async function requestPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRecord || busy || !payoutInvoiceId || !payoutAmount) return;
    setBusy(true);
    try {
      if (
        !(await confirm(
          `Request payout approval for ${currency.format(Number(payoutAmount))}?`,
        ))
      )
        return;
      const response = await apiFetch("/payments/instructions", {
        method: "POST",
        body: JSON.stringify({
          invoice_id: payoutInvoiceId,
          amount: Number(payoutAmount),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message || data.detail || "Could not request payout.",
        );
      setPayoutInvoiceId("");
      setPayoutAmount("");
      await load();
      notice(t("Payout requested for approval."), "success");
    } catch (error) {
      notice(
        error instanceof Error ? error.message : "Could not request payout.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decidePayout(
    row: PayoutInstruction,
    decision: "APPROVE" | "REJECT",
  ) {
    if (!canReviewPayout || busy || row.requested_by_id === currentUserId)
      return;
    setBusy(true);
    try {
      const action = decision === "APPROVE" ? "approve" : "reject";
      if (!(await confirm(`${decision} this payout request?`))) return;
      const response = await apiFetch(
        `/payments/instructions/${row.id}/${action}`,
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message ||
            data.detail ||
            `Could not ${decision.toLowerCase()} payout.`,
        );
      await load();
      notice(t(`Payout ${decision.toLowerCase()}d.`), "success");
    } catch (error) {
      notice(
        error instanceof Error
          ? error.message
          : `Could not ${decision.toLowerCase()} payout.`,
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load().finally(() => setInitialLoading(false));
  }, []);

  if (initialLoading)
    return (
      <PageSkeleton variant="table" label={t("Loading payment workspace")} />
    );

  const columns = [
    {
      id: "invoice",
      label: t("Invoice / Supplier"),
      minWidth: 250,
      render: (invoice: Invoice) => (
        <div>
          <div className="font-bold text-slate-900">
            {invoiceNumber(invoice)}
          </div>
          <div className="mt-0.5 text-slate-600 text-sm">
            {supplierName(invoice)}
          </div>
        </div>
      ),
    },
    {
      id: "dueDate",
      label: t("Due date"),
      minWidth: 120,
      align: "center" as const,
      render: (invoice: Invoice) =>
        invoice.due_date ? dateFormat.format(new Date(invoice.due_date)) : "—",
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 150,
      align: "center" as const,
      render: (invoice: Invoice) => (
        <StatusBadge
          label={
            invoice.payment_hold
              ? holdLabels[invoice.payment_hold]
              : invoice.payment_status === "PARTIALLY_PAID"
                ? t("Partially paid")
                : t("Ready to pay")
          }
          variant={
            invoice.payment_hold
              ? "warning"
              : invoice.payment_status === "PARTIALLY_PAID"
                ? "info"
                : "success"
          }
          size="small"
        />
      ),
    },
    {
      id: "balance",
      label: t("Balance due"),
      minWidth: 140,
      align: "right" as const,
      render: (invoice: Invoice) => (
        <>
          <span className="sr-only">{t("Balance due ")}</span>
          {currency.format(Number(invoice.outstanding_balance))}
        </>
      ),
    },
    {
      id: "actions",
      label: "",
      minWidth: 180,
      align: "right" as const,
      render: (invoice: Invoice) => (
        <div className="flex gap-1 justify-end">
          {canRecord && !invoice.payment_hold && (
            <Button
              size="small"
              variant="contained"
              endIcon={<ArrowRight size={15} />}
              disabled={busy}
              onClick={() => openPayment(invoice)}
              aria-label={t("Record payment for invoice {value1}", {
                value1: String(invoiceNumber(invoice)),
              })}
            >
              {t("Record payment")}
            </Button>
          )}
          {canRecord &&
            invoice.payment_hold === "missing_supplier" &&
            invoice.status === "PAYMENT_READY" &&
            invoice.payment_status === "UNPAID" && (
              <Button
                size="small"
                variant="outlined"
                disabled={busy}
                onClick={() => openPayment(invoice)}
              >
                {t("Link supplier")}
              </Button>
            )}
          {invoice.payment_hold === "unapproved_supplier" && (
            <Button size="small" component={NextLink} href="/vendors">
              {t("View suppliers")}
            </Button>
          )}
          {(invoice.payment_hold === "blocking_exception" ||
            (invoice.payment_hold === "missing_supplier" &&
              (invoice.status !== "PAYMENT_READY" ||
                invoice.payment_status !== "UNPAID"))) && (
            <Button size="small" component={NextLink} href="/invoices">
              {t("Open invoices")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const showConfirm = (
    action: () => Promise<void>,
    title: string,
    message: string,
    variant: "danger" | "warning" | "primary" = "primary",
  ) => {
    setConfirmAction(() => action);
    setConfirmOpen(true);
  };

  return (
    <>
      <LiveData
        compact
        onRefresh={() => load(true)}
        paused={busy || Boolean(invoiceId)}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => load()} />
      )}
      {loadError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" onClick={() => void load()}>
              {t("Retry")}
            </Button>
          }
        >
          <ProviderMessage message={loadError} />
        </Alert>
      )}

      {/* Payment Queue */}
      <MainCard variant="outlined">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-800">
              <Wallet size={20} />
            </span>
            <div>
              <Typography
                variant="h6"
                id="payment-queue"
                className="font-bold text-slate-900"
              >
                {t("Invoices to pay")}
              </Typography>
              {!loadError && (
                <Typography variant="body2" color="text.secondary">
                  {readyCount}
                  {t(" ready")}
                  {invoices.length > readyCount &&
                    t(" · {value1} need attention", {
                      value1: String(invoices.length - readyCount),
                    })}
                </Typography>
              )}
            </div>
          </div>
          <SearchInput
            placeholder={t("Invoice number or supplier")}
            value={query}
            onChange={setQuery}
            onSearch={() => {
              setPage(0);
            }}
            size="small"
            style={{ minWidth: 280 }}
          />
        </div>

        {pagination.rows.length ? (
          <>
            <DataTable
              columns={columns}
              rows={pagination.rows}
              selectable={false}
              getRowId={(invoice) => invoice.id}
              pagination={{
                page: pagination.page,
                pageSize: pagination.pageSize,
                total: pagination.total,
                onPageChange: (page) => setPage(page),
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setPage(0);
                },
                pageSizeOptions: [10, 25, 50, 100],
              }}
              emptyMessage={t("No matching invoices")}
              emptyAction={
                <Button
                  variant="outlined"
                  onClick={() => {
                    setQuery("");
                    setPage(0);
                  }}
                >
                  {t("Clear filters")}
                </Button>
              }
            />
          </>
        ) : (
          !loadError && (
            <EmptyState
              variant={invoices.length ? "search" : "empty"}
              title={
                invoices.length
                  ? t("No matching invoices")
                  : t("No invoices to pay")
              }
              description={
                invoices.length
                  ? t("Try a different invoice number or supplier.")
                  : t(
                      "Approved invoices with an outstanding balance will appear here.",
                    )
              }
              actionLabel={
                invoices.length ? t("Clear filters") : t("Upload invoice")
              }
              onAction={
                invoices.length
                  ? () => {
                      setQuery("");
                      setPage(0);
                    }
                  : () => {
                      /* upload action */
                    }
              }
            />
          )
        )}
      </MainCard>

      {/* Payment Dialog */}
      <Dialog
        open={Boolean(invoiceId && selectedInvoice && canRecord)}
        onClose={busy ? undefined : () => setInvoiceId("")}
        fullWidth
        maxWidth="sm"
        aria-labelledby="payment-dialog-title"
      >
        {selectedInvoice && (
          <form onSubmit={submit}>
            <DialogTitle id="payment-dialog-title">
              {selectedInvoice.vendor
                ? t("Record payment")
                : t("Link supplier")}
            </DialogTitle>
            <DialogContent dividers>
              <Box
                sx={{
                  mb: 3,
                  p: 2,
                  borderRadius: 1,
                  bgcolor: "grey.50",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 2,
                }}
              >
                <Box className="min-w-0 break-words">
                  <Typography
                    variant="h6"
                    className="font-semibold text-slate-900"
                  >
                    {invoiceNumber(selectedInvoice)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {supplierName(selectedInvoice)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {t("Balance due")}
                  </Typography>
                  <Typography
                    variant="h5"
                    className="font-bold tabular-nums text-slate-900"
                  >
                    {currency.format(
                      Number(selectedInvoice.outstanding_balance),
                    )}
                  </Typography>
                </Box>
              </Box>
              {selectedInvoice.vendor ? (
                <>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mb: 2 }}
                  >
                    {t(
                      "Enter the details of a payment already made to this supplier.",
                    )}
                  </Typography>
                  <fieldset
                    disabled={busy}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <TextField
                      name="amount"
                      label={t("Amount paid (INR)")}
                      required
                      type="number"
                      size="small"
                      value={amount}
                      min="0.01"
                      max={selectedInvoice.outstanding_balance}
                      step="0.01"
                      onChange={(event) => setAmount(event.target.value)}
                    />
                    <DateField
                      name="paid_at"
                      label={t("Payment date")}
                      required
                      value={paidAt}
                      onChange={setPaidAt}
                      disabled={busy}
                    />
                    <SelectField
                      name="payment_method"
                      label={t("Payment method")}
                      size="small"
                      value={mode}
                      onChange={(event) =>
                        setMode((event.target as HTMLSelectElement).value)
                      }
                      native
                      options={Object.entries(paymentModes).map(
                        ([value, label]) => ({ value, label }),
                      )}
                    />
                    {mode !== "CASH" && invoiceBankAccounts.length > 0 && (
                      <SelectField
                        name="source_account"
                        label={t("Bank account (optional)")}
                        size="small"
                        value={sourceAccount}
                        onChange={(event) =>
                          setSourceAccount(
                            (event.target as HTMLSelectElement).value,
                          )
                        }
                        native
                        options={[
                          { value: "", label: t("Choose an account") },
                          ...invoiceBankAccounts.map((account) => ({
                            value: account.id,
                            label: account.name,
                          })),
                        ]}
                      />
                    )}
                    <TextField
                      name="reference_number"
                      label={t("Reference (optional)")}
                      placeholder={t("Bank UTR or cheque number")}
                      size="small"
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                    />
                  </fieldset>
                </>
              ) : (
                <>
                  <Alert severity="warning" sx={{ mb: 2 }}>
                    {t(
                      "Linking a supplier sends this invoice back for matching and approval.",
                    )}
                  </Alert>
                  <div className="grid gap-4">
                    <Autocomplete
                      options={vendors}
                      value={
                        vendors.find((vendor) => vendor.id === supplierId) ||
                        null
                      }
                      isOptionEqualToValue={(a, b) => a.id === b.id}
                      getOptionLabel={(vendor) => vendor.name}
                      onChange={(_, vendor) => setSupplierId(vendor?.id || "")}
                      disabled={busy}
                      renderInput={(params) => (
                        <MuiTextField
                          {...params}
                          label={t("Correct supplier")}
                        />
                      )}
                    />
                    <TextField
                      name="supplier_reason"
                      label={t("Reason for correction")}
                      value={supplierReason}
                      onChange={(event) =>
                        setSupplierReason(event.target.value)
                      }
                      disabled={busy}
                      helperText={t(
                        "At least 8 characters. Saved to the audit log.",
                      )}
                    />
                    <NextLink
                      href="/vendors"
                      className="text-sm font-semibold text-forest"
                    >
                      {t("Manage suppliers")}
                    </NextLink>
                  </div>
                </>
              )}
              {dialogError && (
                <Alert severity="error" sx={{ mt: 2 }}>
                  <ProviderMessage message={dialogError} />
                </Alert>
              )}
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 2 }}>
              <Button
                type="button"
                disabled={busy}
                onClick={() => setInvoiceId("")}
              >
                {t("Cancel")}
              </Button>
              {selectedInvoice.vendor ? (
                <Button
                  type="submit"
                  variant="contained"
                  disabled={busy || Boolean(selectedInvoice.payment_hold)}
                >
                  {busy ? t("Saving…") : t("Record payment")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="contained"
                  disabled={
                    busy || !supplierId || supplierReason.trim().length < 8
                  }
                  onClick={() => void correctSupplier()}
                >
                  {t("Link and return to review")}
                </Button>
              )}
            </DialogActions>
          </form>
        )}
      </Dialog>

      {/* Recorded Payments */}
      <MainCard variant="outlined">
        <Box className="border-b border-line px-5 py-4">
          <Typography variant="h6" className="font-bold">
            {t("Recorded payments")}
          </Typography>
        </Box>
        {/* PaymentRegisterGrid would go here - keeping as dynamic import for now */}
        <div className="p-4">Payment Register Grid (dynamic import)</div>
      </MainCard>

      {/* Supplier Payout Instructions */}
      <MainCard variant="outlined">
        <Typography variant="h6" className="font-bold">
          {t("Supplier payout instructions")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t(
            "Request a separate approval for a ready invoice. Approval is internal only; no bank or PSP transfer is connected yet.",
          )}
        </Typography>
        {canRecord && (
          <form
            onSubmit={requestPayout}
            className="mt-4 grid gap-3 md:grid-cols-[minmax(260px,2fr)_1fr_auto]"
          >
            <Autocomplete
              options={invoices.filter((invoice) => !invoice.payment_hold)}
              value={
                invoices.find((invoice) => invoice.id === payoutInvoiceId) ||
                null
              }
              isOptionEqualToValue={(a, b) => a.id === b.id}
              getOptionLabel={(invoice) =>
                `${invoice.invoice_number || invoice.id.slice(0, 8)} · ${invoice.vendor_name || vendors.find((vendor) => vendor.id === invoice.vendor)?.name || "Supplier"}`
              }
              onChange={(_, invoice) => {
                setPayoutInvoiceId(invoice?.id || "");
                setPayoutAmount("");
              }}
              renderInput={(params) => (
                <MuiTextField
                  {...params}
                  label={t("Approved invoice")}
                  size="small"
                  helperText={t(
                    "Choose an invoice with an approved supplier; enter the amount to request.",
                  )}
                />
              )}
            />
            <TextField
              name="payout_amount"
              label={t("Amount (INR)")}
              required
              type="number"
              min="0.01"
              step="0.01"
              value={payoutAmount}
              onChange={(event) => setPayoutAmount(event.target.value)}
              size="small"
            />
            <Button
              disabled={busy || !payoutInvoiceId || !payoutAmount}
              variant="contained"
              color="primary"
              className="bg-forest px-4 text-white"
            >
              {t("Request approval")}
            </Button>
          </form>
        )}
        {payouts.length > 0 && (
          <Box className="mt-5 space-y-2">
            {payouts.map((row) => (
              <Box
                key={row.id}
                className="flex flex-col gap-3 rounded-lg border border-line p-3 md:flex-row md:items-center md:justify-between"
              >
                <Box>
                  <Typography variant="body2" className="font-semibold">
                    {row.invoice_number} · {row.vendor_name} · {row.currency}{" "}
                    {row.amount}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ mt: 0.5 }}
                  >
                    {row.status.replaceAll("_", " ")}
                    {t(" · requested by ")}
                    {row.requested_by} · {row.execution}
                  </Typography>
                  {row.review_note && (
                    <Typography variant="caption" sx={{ mt: 0.5 }}>
                      {t("Review note: ")}
                      {row.review_note}
                    </Typography>
                  )}
                </Box>
                {canReviewPayout &&
                  row.status === "AWAITING_APPROVAL" &&
                  row.requested_by_id !== currentUserId && (
                    <Box className="flex gap-2">
                      <Button
                        size="small"
                        variant="contained"
                        color="primary"
                        disabled={busy}
                        onClick={() => decidePayout(row, "APPROVE")}
                        className="bg-forest px-3 text-white"
                      >
                        {t("Approve")}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={busy}
                        onClick={() => decidePayout(row, "REJECT")}
                        className="border border-line px-3"
                      >
                        {t("Reject")}
                      </Button>
                    </Box>
                  )}
              </Box>
            ))}
          </Box>
        )}
      </MainCard>

      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setConfirmAction(undefined);
        }}
        onConfirm={async () => {
          await confirmAction?.();
          setConfirmOpen(false);
          setConfirmAction(undefined);
        }}
        title={t("Confirm action")}
        message={t("Are you sure you want to proceed?")}
        confirmLabel={t("Confirm")}
        cancelLabel={t("Cancel")}
        variant="primary"
      />
    </>
  );
}
