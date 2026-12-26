"use client";

import { useLanguage, translateLabel } from "@/components/language-provider";
import { applyFieldErrors } from "@/components/form-validation";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { InvoiceUploadDialog } from "@/components/invoice-upload-dialog";
import { InvoiceProgress } from "@/components/workflow-progress";
import { useDialogs } from "@/components/dialogs";
import { LiveData } from "@/components/live-data";
import {
  FormEvent,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canQuickCreate } from "@/lib/workspace-navigation";
import { apiFetch } from "@/lib/api";
import {
  Check,
  FilePlus2,
  RefreshCw,
  X,
  ExternalLink,
  ClipboardCheck,
  FileText,
  Wallet,
  TriangleAlert,
  Upload,
  ChevronDown,
} from "lucide-react";
import { Drawer } from "@mui/material";
import {
  Button,
  Box,
  Typography,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Paper,
  Chip,
  Alert,
  CircularProgress,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TableSortLabel,
  Checkbox,
  Tooltip,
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
  AlertDialog,
  EmptyState,
  LoadingSkeleton,
} from "@/mantis";

type InvoiceLine = {
  description: string;
  item_code?: string;
  hsn_sac?: string;
  quantity: string | number;
  uom?: string;
  rate: string | number;
  taxable_value: string | number;
  gst_rate: string | number;
  gst_amount: string | number;
  cgst_rate: string | number;
  cgst_amount: string | number;
  sgst_rate: string | number;
  sgst_amount: string | number;
  igst_rate: string | number;
  igst_amount: string | number;
  tds_amount: string | number;
};

type Invoice = {
  id: string;
  invoice_number: string;
  supplier_name?: string;
  supplier_gstin?: string;
  supplier_address?: string;
  buyer_name?: string;
  buyer_gstin?: string;
  buyer_address?: string;
  vendor_name?: string;
  branch_name?: string | null;
  branch_code?: string | null;
  vendor?: string | null;
  invoice_date?: string;
  invoice_total: string;
  gst_total?: string;
  tds_total?: string;
  status: string;
  exception_codes?: string[];
  lines?: InvoiceLine[];
  document?: string | null;
  extraction_confidence?: Record<string, number>;
  extraction_status?: string;
  extraction_error?: string;
  extraction_warnings?: string[];
  extraction_source_amounts?: Record<string, string>;
  automation?: { status?: string; message?: string; version?: number };
  financial_locked_at?: string | null;
  payment_status?: string;
};

type InvoiceBranch = { id: string; name: string; code: string };

const pretty = (value: string) =>
  value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const canEdit = (row: Invoice) =>
  !row.financial_locked_at &&
  ![
    "APPROVED",
    "PAYMENT_READY",
    "EXPORTED",
    "APPROVAL_PENDING",
    "EXTRACTING",
  ].includes(row.status) &&
  (!row.payment_status || row.payment_status === "UNPAID");
const money = (value: string) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const reviewStatuses = [
  "UPLOADED",
  "EXTRACTION_FAILED",
  "REVIEW_REQUIRED",
  "EXCEPTION",
].join(",");
const queues = [
  {
    value: "",
    label: "All invoices",
    detail: "Browse the full invoice list",
    icon: FileText,
  },
  {
    value: reviewStatuses,
    label: "Needs attention",
    detail: "New invoices, review, or issues",
    icon: TriangleAlert,
  },
  {
    value: "APPROVAL_PENDING",
    label: "Awaiting approval",
    detail: "Invoices sent for approval",
    icon: ClipboardCheck,
  },
  {
    value: "PAYMENT_READY",
    label: "Ready for payment",
    detail: "Approved invoices ready for payment",
    icon: Wallet,
  },
];

const invoiceStatusLabels: Record<string, string> = {
  UPLOADED: "Uploaded",
  EXTRACTING: "Reading invoice",
  EXTRACTION_FAILED: "Could not read invoice",
  REVIEW_REQUIRED: "Needs review",
  MATCHED: "Matched",
  EXCEPTION: "Issue found",
  APPROVAL_PENDING: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PAYMENT_READY: "Ready for payment",
  EXPORTED: "Exported",
};

const statusToVariant = (status: string) => {
  if (
    ["FAILED", "ERROR", "EXTRACTION_FAILED", "REJECTED", "EXCEPTION"].includes(
      status,
    )
  )
    return "error";
  if (
    [
      "QUEUED",
      "PENDING",
      "PROCESSING",
      "EXTRACTING",
      "RUNNING",
      "IMPORTING",
      "EXPORTING",
      "SYNCING",
      "UPLOADING",
    ].includes(status)
  )
    return "processing";
  if (
    [
      "COMPLETED",
      "SUCCESS",
      "SUCCEEDED",
      "EXPORTED",
      "APPROVED",
      "PAYMENT_READY",
    ].includes(status)
  )
    return "success";
  if (["APPROVAL_PENDING", "MATCHED", "REVIEW_REQUIRED"].includes(status))
    return "pending";
  return "default";
};

const statusLabel = (status: string) =>
  invoiceStatusLabels[status] || status.replaceAll("_", " ").toLowerCase();

function InvoiceState({ row }: { row: Invoice }) {
  const { t: translateMessage } = useLanguage();
  const automationStatus = row.automation?.status;
  return (
    <Stack
      spacing={1}
      sx={{ minWidth: 130, width: "100%" }}
      role="status"
      aria-label={statusLabel(row.status)}
    >
      <StatusBadge
        label={statusLabel(row.status)}
        variant={statusToVariant(row.status)}
        size="small"
      />
      {automationStatus && (
        <Typography
          variant="caption"
          color={
            ["NEEDS_ATTENTION", "FAILED"].includes(automationStatus)
              ? "warning.main"
              : "text.secondary"
          }
          sx={{ display: "block", whiteSpace: "normal", mt: 0.5 }}
        >
          {statusLabel(automationStatus)}
          {row.automation?.message
            ? ` · ${translateLabel(row.automation.message, translateMessage)}`
            : ""}
        </Typography>
      )}
      {row.extraction_error && (
        <Typography
          variant="caption"
          color="error"
          sx={{ display: "block", whiteSpace: "normal", mt: 0.5 }}
        >
          {row.extraction_error}
        </Typography>
      )}
    </Stack>
  );
}

export default function InvoiceQueue() {
  return (
    <Suspense fallback={null}>
      <InvoiceRegister />
    </Suspense>
  );
}

function InvoiceRegister() {
  const { t } = useLanguage();
  const { notice, confirm } = useDialogs();
  const params = useSearchParams();
  const access = useContext(WorkspaceAccessContext);
  const createRequested = params?.get("create") === "1";
  const canStartCreate = canQuickCreate("/invoices", access);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [ruleEvidence, setRuleEvidence] = useState<
    { rule_code: string; status: string; message: string }[]
  >([]);
  const editingId = editing?.id;
  useEffect(() => {
    const controller = new AbortController();
    setRuleEvidence([]);
    if (editingId) {
      apiFetch(`/invoices/${editingId}/matching-evidence/`, {
        signal: controller.signal,
      })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (!controller.signal.aborted) {
            setRuleEvidence(data?.last_run?.rule_results ?? []);
          }
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [editingId]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [branches, setBranches] = useState<InvoiceBranch[]>([]);
  const [editingLines, setEditingLines] = useState<InvoiceLine[]>([]);
  const [selectedInvoices, setSelectedInvoices] = useState<Set<string>>(
    new Set(),
  );

  function setEditingField(key: keyof Invoice, value: string) {
    setEditing((prev) => (prev ? { ...prev, [key]: value } : null));
  }
  const [workflowEnabled, setWorkflowEnabled] = useState(false);
  const [extractionEnabled, setExtractionEnabled] = useState(false);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [ordering, setOrdering] = useState("-created_at");
  const [linkedInvoice, setLinkedInvoice] = useState("");
  const invoiceParam = params?.get("invoice") || "";
  useEffect(() => {
    setLinkedInvoice(invoiceParam);
    setPage(0);
  }, [invoiceParam]);
  useEffect(() => {
    if (!createRequested || !canStartCreate) return;
    setUploadOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("create");
    window.history.replaceState(null, "", url);
  }, [canStartCreate, createRequested]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(0);
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);
  const requestSequence = useRef(0);
  const load = useCallback(
    async (silent = false) => {
      const sequence = ++requestSequence.current;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page + 1),
          page_size: String(pageSize),
          search,
          ordering,
        });
        if (linkedInvoice) params.set("id", linkedInvoice);
        if (statusFilter)
          params.set(
            statusFilter === reviewStatuses ? "status__in" : "status",
            statusFilter,
          );
        const [response, settingsResponse, branchesResponse] =
          await Promise.all([
            apiFetch(`/invoices/?${params}`),
            apiFetch("/settings"),
            apiFetch("/branches"),
          ]);
        if (sequence !== requestSequence.current) return;
        if (response.status === 404 && page > 0) {
          setPage(0);
          return;
        }
        if (!response.ok)
          throw new Error(
            response.status === 401
              ? "Sign in and choose your workspace to see invoices."
              : "Could not load invoices.",
          );
        const [data, settings] = await Promise.all([
          response.json(),
          settingsResponse.ok ? settingsResponse.json() : Promise.resolve({}),
        ]);
        if (sequence !== requestSequence.current) return;
        setTotal(data.count || 0);
        setRows(data.results || []);
        if (branchesResponse.ok) {
          const branchData = await branchesResponse.json();
          setBranches(
            Array.isArray(branchData.branches) ? branchData.branches : [],
          );
        }
        setExtractionEnabled(Boolean(settings.automatic_extraction_enabled));
        setWorkflowEnabled(
          settings.automatic_invoice_workflow_enabled === true,
        );
      } catch (error) {
        if (sequence !== requestSequence.current) return;
        if (silent) throw error;
        setMessage(
          error instanceof Error ? error.message : "Could not load invoices.",
        );
      } finally {
        if (sequence === requestSequence.current && !silent) setLoading(false);
      }
    },
    [page, pageSize, search, statusFilter, ordering, linkedInvoice],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    function refreshBranch() {
      if (page > 0) setPage(0);
      else void load();
    }
    window.addEventListener("kriyopay:branch-change", refreshBranch);
    return () =>
      window.removeEventListener("kriyopay:branch-change", refreshBranch);
  }, [load, page]);

  async function upload(file: File, branchId: string): Promise<boolean> {
    setBusy("upload");
    setMessage("");
    const form = new FormData();
    form.append("file", file);
    if (branchId) form.append("branch", branchId);
    try {
      const response = await apiFetch("/invoices/", {
        method: "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Upload failed");
      const extractionFailed = data.status === "EXTRACTION_FAILED";
      const uploadMessage = extractionFailed
        ? "Invoice uploaded, but extraction failed. Open Review to enter fields or retry extraction."
        : data.status === "EXTRACTING"
          ? "Invoice uploaded. Extraction is in progress."
          : extractionEnabled
            ? "Invoice uploaded. Review the extracted fields before processing."
            : "Invoice uploaded. Review its fields manually.";
      notice(uploadMessage, extractionFailed ? "error" : "success");
      setMessage(uploadMessage);
      if (page === 0) await load();
      else setPage(0);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function action(invoice: Invoice, name: string, method = "POST") {
    if (
      ["approve", "reject"].includes(name) &&
      !(await confirm(
        `Record your ${name === "approve" ? "approval" : "rejection"} for invoice ${invoice.invoice_number || invoice.id}?`,
      ))
    )
      return;
    setBusy(invoice.id);
    setMessage("");
    try {
      const response = await apiFetch(`/invoices/${invoice.id}/${name}/`, {
        method,
        body: method === "POST" ? JSON.stringify({}) : undefined,
      });
      if (!response.ok) {
        const contentType = response.headers.get("content-type") || "";
        if (contentType.includes("json")) {
          const data = await response.json();
          throw new Error(
            data.error?.message ||
              (typeof data.detail === "string"
                ? data.detail
                : Array.isArray(data.detail)
                  ? data.detail.join(" ")
                  : "This action could not be completed."),
          );
        }
        throw new Error(
          `This action could not be completed (HTTP ${response.status}). The server returned an unexpected response; check the backend log for details.`,
        );
      }
      notice(
        name === "extract"
          ? "Extraction request accepted. Watch the invoice status for its result."
          : "Invoice action completed.",
        "success",
      );
      setMessage(
        `Invoice ${invoice.invoice_number || "record"}: ${pretty(name.replaceAll("-", "_"))} completed.`,
      );
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setBusy("");
    }
  }

  async function openSource(invoice: Invoice) {
    const tab = window.open("about:blank", "_blank");
    setBusy(invoice.id);
    try {
      const response = await apiFetch(`/invoices/${invoice.id}/source/`);
      if (!response.ok) throw new Error("Source document could not be opened.");
      const url = URL.createObjectURL(await response.blob());
      if (tab) tab.location.href = url;
      else {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.target = "_blank";
        anchor.rel = "noopener";
        anchor.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      tab?.close();
      setMessage(
        error instanceof Error
          ? error.message
          : "Source document could not be opened.",
      );
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    if (!editing) return;
    let active = true;
    apiFetch("/vendors")
      .then(async (response) => {
        if (response.ok) {
          const data = await response.json();
          if (active)
            setSuppliers(Array.isArray(data) ? data : data.results || []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editing]);

  async function saveReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(editing.id);
    try {
      const lines = editingLines
        .filter((line) => line.description.trim())
        .map((line) => ({
          ...line,
          quantity: Number(line.quantity),
          rate: Number(line.rate),
          taxable_value: Number(line.taxable_value),
          gst_rate: Number(line.gst_rate),
          gst_amount: Number(line.gst_amount),
          cgst_rate: Number(line.cgst_rate),
          cgst_amount: Number(line.cgst_amount),
          sgst_rate: Number(line.sgst_rate),
          sgst_amount: Number(line.sgst_amount),
          igst_rate: Number(line.igst_rate),
          igst_amount: Number(line.igst_amount),
          tds_amount: Number(line.tds_amount),
        }));
      const response = await apiFetch(`/invoices/${editing.id}/`, {
        method: "PATCH",
        body: JSON.stringify({
          vendor: editing.vendor || null,
          supplier_name: editing.supplier_name,
          supplier_gstin: editing.supplier_gstin,
          supplier_address: editing.supplier_address,
          buyer_name: editing.buyer_name,
          buyer_gstin: editing.buyer_gstin,
          buyer_address: editing.buyer_address,
          invoice_number: editing.invoice_number,
          invoice_date: editing.invoice_date || null,
          invoice_total: editing.invoice_total,
          lines,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        applyFieldErrors(event.currentTarget, data);
        throw new Error(
          data.error?.message ||
            data.detail ||
            "Could not save invoice fields.",
        );
      }
      setEditing(null);
      setMessage(
        "Invoice fields saved. Automatic processing will validate, match and route approval when enabled. Any issue will appear beside the invoice.",
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy("");
    }
  }

  async function deleteInvoice(invoice: Invoice) {
    if (
      !(await confirm(
        `Delete invoice ${invoice.invoice_number || invoice.id}? This cannot be undone.`,
      ))
    )
      return;
    setBusy(invoice.id);
    setMessage("");
    try {
      const response = await apiFetch(`/invoices/${invoice.id}/`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(
          data.error?.message || data.detail || "Could not delete invoice.",
        );
      }
      setMessage("Invoice deleted.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setBusy("");
    }
  }

  async function bulkDeleteInvoices() {
    const ids = Array.from(selectedInvoices);
    if (ids.length === 0) return;
    if (
      !(await confirm(
        `Delete ${ids.length} selected invoice${ids.length > 1 ? "s" : ""}? This cannot be undone.`,
      ))
    )
      return;
    setBusy("bulk-delete");
    setMessage("");
    try {
      let deleted = 0;
      for (const id of ids) {
        const response = await apiFetch(`/invoices/${id}/`, {
          method: "DELETE",
        });
        if (response.ok) deleted++;
      }
      setSelectedInvoices(new Set());
      setMessage(`${deleted} invoice${deleted > 1 ? "s" : ""} deleted.`);
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Bulk delete failed.",
      );
    } finally {
      setBusy("");
    }
  }

  function setLine(index: number, key: keyof InvoiceLine, value: string) {
    setEditingLines((lines) =>
      lines.map((line, i) => (i === index ? { ...line, [key]: value } : line)),
    );
  }
  function addLine() {
    setEditingLines((lines) => [
      ...lines,
      {
        description: "",
        item_code: "",
        hsn_sac: "",
        quantity: 1,
        uom: "",
        rate: 0,
        taxable_value: 0,
        gst_rate: 0,
        gst_amount: 0,
        cgst_rate: 0,
        cgst_amount: 0,
        sgst_rate: 0,
        sgst_amount: 0,
        igst_rate: 0,
        igst_amount: 0,
        tds_amount: 0,
      },
    ]);
  }
  const editingTotals = editingLines.reduce(
    (totals, line) => {
      const cgst = Number(line.cgst_amount) || 0;
      const sgst = Number(line.sgst_amount) || 0;
      const igst = Number(line.igst_amount) || 0;
      const componentTax = cgst + sgst + igst;
      const hasComponentTax = componentTax !== 0;
      const unsplitGst = hasComponentTax ? 0 : Number(line.gst_amount) || 0;
      return {
        taxable: totals.taxable + (Number(line.taxable_value) || 0),
        cgst: totals.cgst + cgst,
        sgst: totals.sgst + sgst,
        igst: totals.igst + igst,
        unsplitGst: totals.unsplitGst + unsplitGst,
        tax: totals.tax + (hasComponentTax ? componentTax : unsplitGst),
        tds: totals.tds + (Number(line.tds_amount) || 0),
      };
    },
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, unsplitGst: 0, tax: 0, tds: 0 },
  );
  const headerGst = Number(editing?.gst_total) || 0;
  const headerTds = Number(editing?.tds_total) || 0;
  const reviewGst = editingTotals.tax || headerGst;
  const reviewTds = editingTotals.tds || headerTds;
  const sourceAmounts = editing?.extraction_source_amounts;
  const printedAdjustments = [
    ["discount_total", "Printed discount"],
    ["freight_total", "Printed freight"],
    ["other_charges_total", "Printed other charges"],
    ["cess_total", "Printed cess"],
    ["round_off", "Printed rounding"],
  ].filter(([key]) => sourceAmounts?.[key] !== undefined);
  const calculatedInvoiceTotal = Math.round((editingTotals.taxable + reviewGst) * 100) / 100;
  const netPayableAfterTds = Math.round((calculatedInvoiceTotal - reviewTds) * 100) / 100;
  const invoiceTotalForComparison = Number(editing?.invoice_total) || 0;
  const invoiceTotalDifference =
    invoiceTotalForComparison - netPayableAfterTds;
  const hasInvoiceTotalMismatch = Math.abs(invoiceTotalDifference) > 0.01;
  const hasGstComponentBreakdown =
    editingTotals.cgst > 0 || editingTotals.sgst > 0 || editingTotals.igst > 0;
  const gstBreakdownParts = [
    editingTotals.cgst > 0 ? "CGST" : "",
    editingTotals.sgst > 0 ? "SGST" : "",
    editingTotals.igst > 0 ? "IGST" : "",
    editingTotals.unsplitGst > 0 ? "Unsplit GST" : "",
  ].filter(Boolean);
  const hasMissingTaxBreakdown = editingLines.some(
    (line) =>
      Number(line.gst_amount) > 0 &&
      Number(line.cgst_amount || 0) +
        Number(line.sgst_amount || 0) +
        Number(line.igst_amount || 0) ===
        0,
  );
  const reviewWarnings: string[] = [];
  const moneyMismatches: {
    id: string;
    label: string;
    leftLabel: string;
    leftValue: number;
    rightLabel: string;
    rightValue: number;
    diff: number;
  }[] = [];
  const seenWarningPairs = new Set<string>();
  if (editing) {
    if (editingLines.length > 0 && hasInvoiceTotalMismatch) {
      const diff = Math.abs(invoiceTotalDifference);
      moneyMismatches.push({
        id: "header-vs-lines",
        label: t("Header invoice total vs calculated net payable"),
        leftLabel: t("Entered total"),
        leftValue: invoiceTotalForComparison,
        rightLabel: t("Calculated"),
        rightValue: netPayableAfterTds,
        diff,
      });
      reviewWarnings.push(
        `${t("Invoice total")} (${money(invoiceTotalForComparison.toFixed(2))}) ${t("differs from calculated net payable")} (${money(netPayableAfterTds.toFixed(2))}). ${t("Money mismatch")}: ${money(diff.toFixed(2))}.`,
      );
    }
    editingLines.forEach((line, index) => {
      const lineLabel = `${t("Line")} ${index + 1}${line.description?.trim() ? ` (${line.description.trim()})` : ""}`;
      const qty = Number(line.quantity);
      const rate = Number(line.rate);
      const taxable = Number(line.taxable_value);
      if (
        Number.isFinite(qty) &&
        Number.isFinite(rate) &&
        qty > 0 &&
        rate >= 0 &&
        Number.isFinite(taxable) &&
        line.taxable_value !== ""
      ) {
        const expectedTaxable = qty * rate;
        const diff = Math.abs(expectedTaxable - taxable);
        if (diff > 0.01) {
          moneyMismatches.push({
            id: `line-${index}-taxable`,
            label: `${lineLabel} — ${t("Qty × Rate vs taxable value")}`,
            leftLabel: t("Qty × Rate"),
            leftValue: expectedTaxable,
            rightLabel: t("Taxable"),
            rightValue: taxable,
            diff,
          });
          reviewWarnings.push(
            `${lineLabel}: ${t("Qty × Rate")} (${money(expectedTaxable.toFixed(2))}) ${t("differs from taxable value")} (${money(taxable.toFixed(2))}). ${t("Mismatch")}: ${money(diff.toFixed(2))}.`,
          );
        }
      }
      const gstAmount = Number(line.gst_amount || 0);
      const componentTax =
        Number(line.cgst_amount || 0) +
        Number(line.sgst_amount || 0) +
        Number(line.igst_amount || 0);
      if (componentTax > 0 && gstAmount > 0) {
        const diff = Math.abs(componentTax - gstAmount);
        if (diff > 0.01) {
          moneyMismatches.push({
            id: `line-${index}-gst-split`,
            label: `${lineLabel} — ${t("GST components vs GST amount")}`,
            leftLabel: t("CGST+SGST+IGST"),
            leftValue: componentTax,
            rightLabel: t("GST amount"),
            rightValue: gstAmount,
            diff,
          });
          reviewWarnings.push(
            `${lineLabel}: ${t("CGST + SGST + IGST")} (${money(componentTax.toFixed(2))}) ${t("differs from GST amount")} (${money(gstAmount.toFixed(2))}). ${t("Mismatch")}: ${money(diff.toFixed(2))}.`,
          );
        }
      }
      const gstRate = Number(line.gst_rate || 0);
      const actualTax = componentTax > 0 ? componentTax : gstAmount;
      if (taxable > 0 && gstRate > 0 && actualTax >= 0) {
        const expectedTax = (taxable * gstRate) / 100;
        const diff = Math.abs(expectedTax - actualTax);
        if (diff > 0.05) {
          moneyMismatches.push({
            id: `line-${index}-gst-rate`,
            label: `${lineLabel} — ${t("Expected GST vs line GST")} (${gstRate}%)`,
            leftLabel: t("Expected GST"),
            leftValue: expectedTax,
            rightLabel: t("Line GST"),
            rightValue: actualTax,
            diff,
          });
          reviewWarnings.push(
            `${lineLabel}: ${t("Expected GST at")} ${gstRate}% (${money(expectedTax.toFixed(2))}) ${t("differs from line GST")} (${money(actualTax.toFixed(2))}). ${t("Mismatch")}: ${money(diff.toFixed(2))}.`,
          );
        }
      }
    });
    const conflictRegex =
      /(?:₹\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)[^0-9A-Za-z]{0,20}\b(?:vs\.?|conflicts?\s+with|differs?\s+from)\b[^0-9]{0,45}(?:₹\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
    for (const warning of editing.extraction_warnings || []) {
      const text = String(warning || "").trim();
      if (!text) continue;
      if (/(invoice total|grand total|net payable|printed total.*tax|footer)/i.test(text)) {
        const match = text.match(conflictRegex);
        if (match) {
          const leftVal = Number(match[1].replaceAll(",", ""));
          const rightVal = Number(match[2].replaceAll(",", ""));
          const diff = Math.abs(leftVal - rightVal);
          const pairKey = [
            Math.min(leftVal, rightVal).toFixed(2),
            Math.max(leftVal, rightVal).toFixed(2),
          ].join(":");
          if (
            Number.isFinite(leftVal) &&
            Number.isFinite(rightVal) &&
            diff > 0.01 &&
            !seenWarningPairs.has(pairKey)
          ) {
            seenWarningPairs.add(pairKey);
            const matchesHeaderPair =
              editingLines.length > 0 &&
              hasInvoiceTotalMismatch &&
              Math.abs(diff - Math.abs(invoiceTotalDifference)) <= 0.01;
            if (!matchesHeaderPair) {
              moneyMismatches.push({
                id: `document-conflict-${pairKey}`,
                label: t(
                  "Source invoice total conflict (footer vs calculated)",
                ),
                leftLabel: t("Printed"),
                leftValue: leftVal,
                rightLabel: t("Calculated"),
                rightValue: rightVal,
                diff,
              });
            }
          }
        }
      }
      if (!reviewWarnings.includes(text)) {
        reviewWarnings.push(text);
      }
    }
  }
  const hasAnyMoneyMismatch = moneyMismatches.length > 0;
  const primaryDocumentConflict =
    moneyMismatches.find((item) => item.id.startsWith("document-conflict-")) ||
    null;
  const printedSourceValue = sourceAmounts?.printed_payable_total ?? sourceAmounts?.printed_invoice_total;
  const printedCalculatedReference = sourceAmounts?.printed_payable_total != null
    ? netPayableAfterTds : calculatedInvoiceTotal;
  const printedDocumentTotal = printedSourceValue !== undefined && Number.isFinite(Number(printedSourceValue))
    ? Number(printedSourceValue) : primaryDocumentConflict
    ? Math.abs(primaryDocumentConflict.rightValue - calculatedInvoiceTotal) <=
      0.01
      ? primaryDocumentConflict.leftValue
      : primaryDocumentConflict.rightValue
    : null;
  const printedVsCalculatedDiff =
    printedDocumentTotal !== null
      ? printedDocumentTotal - printedCalculatedReference
      : 0;
  const printedTotalAppearsToRepeatGst = sourceAmounts?.printed_invoice_total != null
    && sourceAmounts.printed_payable_total == null
    && editingLines.length > 0
    && printedAdjustments.length === 0
    && reviewGst > 0
    && Math.abs(printedVsCalculatedDiff - reviewGst) <= 0.01;
  const headlineMismatchAmount = hasAnyMoneyMismatch
    ? hasInvoiceTotalMismatch
      ? Math.abs(invoiceTotalDifference)
      : Math.max(...moneyMismatches.map((item) => item.diff))
    : 0;

  function actionsFor(invoice: Invoice) {
    if (
      ["QUEUED", "RUNNING", "RETRY"].includes(invoice.automation?.status || "")
    )
      return [];
    const actions: { label: string; key: string; className?: string }[] = [];
    if (invoice.status === "EXTRACTING" && extractionEnabled && invoice.document) {
      actions.push({ label: "Retry extraction", key: "extract", className: "text-blue-700" });
    }
    if (
      canEdit(invoice) &&
      [
        "UPLOADED",
        "EXTRACTION_FAILED",
        "REVIEW_REQUIRED",
        "EXCEPTION",
      ].includes(invoice.status)
    ) {
      if (extractionEnabled && invoice.document)
        actions.push({
          label:
            invoice.status === "EXTRACTION_FAILED"
              ? "Retry extraction"
              : "Extract fields",
          key: "extract",
          className: "text-blue-700",
        });
      actions.push(
        { label: "Review", key: "review" },
        {
          label: "Run match",
          key: "confirm-extraction",
          className: "text-forest",
        },
      );
      // Delete is allowed for editable invoices that aren't financially locked
      actions.push({
        label: "Delete",
        key: "delete",
        className: "text-rose-700",
      });
    }
    if (invoice.status === "MATCHED" && !invoice.financial_locked_at) {
      actions.push({ label: "Review", key: "review" });
      actions.push({
        label: "Submit approval",
        key: "submit-for-approval",
        className: "text-forest",
      });
      actions.push({
        label: "Delete",
        key: "delete",
        className: "text-rose-700",
      });
    }
    if (invoice.status === "APPROVAL_PENDING")
      actions.push(
        { label: "Approve", key: "approve", className: "text-emerald-700" },
        { label: "Reject", key: "reject", className: "text-rose-700" },
      );
    if (
      workflowEnabled &&
      canEdit(invoice) &&
      ["REVIEW_REQUIRED", "EXCEPTION", "MATCHED"].includes(invoice.status)
    )
      actions.push({
        label: "Resume automation",
        key: "resume-automation",
        className: "text-forest",
      });
    return actions;
  }

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatusFilter("");
    setPage(0);
    if (linkedInvoice) {
      setLinkedInvoice("");
      const url = new URL(window.location.href);
      url.searchParams.delete("invoice");
      window.history.replaceState(null, "", url);
    }
  };

  const queueTitle = linkedInvoice
    ? "Linked invoice"
    : queues.find((item) => item.value === statusFilter)?.label ||
      invoiceStatusLabels[statusFilter] ||
      "Invoices";

  // Transform rows for DataTable
  const tableRows = rows.map((row) => ({
    ...row,
    supplier: row.vendor_name || row.supplier_name || "Supplier to review",
    amount: Number(row.invoice_total),
    date: row.invoice_date,
    branch: row.branch_name || "Unassigned",
  }));

  const columns = [
    {
      id: "select",
      label: "",
      minWidth: 50,
      render: (row: any) => (
        <Checkbox
          checked={selectedInvoices.has(row.id)}
          onChange={(e) => {
            const next = new Set(selectedInvoices);
            if (e.target.checked) next.add(row.id);
            else next.delete(row.id);
            setSelectedInvoices(next);
          }}
          size="small"
        />
      ),
    },
    {
      id: "supplier",
      label: t("Supplier"),
      minWidth: 180,
      render: (row: any) => row.supplier,
    },
    {
      id: "invoice_number",
      label: t("Invoice number"),
      minWidth: 135,
      render: (row: any) => row.invoice_number || "Not recorded",
    },
    {
      id: "status",
      label: t("Status"),
      minWidth: 185,
      render: (row: any) => <InvoiceState row={row} />,
    },
    {
      id: "amount",
      label: t("Amount"),
      minWidth: 125,
      align: "right" as const,
      format: (value: unknown) => money(String(value)),
    },
    { id: "date", label: t("Date"), minWidth: 105 },
    { id: "branch", label: t("Branch"), minWidth: 125 },
    {
      id: "actions",
      label: t("Next actions"),
      minWidth: 185,
      render: (row: any) => {
        const invoice = rows.find((r) => r.id === row.id);
        if (!invoice) return null;
        return (
          <Box
            aria-busy={busy === invoice.id}
            sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, py: 1 }}
          >
            {actionsFor(invoice).map((item) => (
              <Button
                key={item.key}
                size="small"
                disabled={busy === invoice.id}
                variant={
                  ["review", "approve", "submit-for-approval"].includes(
                    item.key,
                  )
                    ? "outlined"
                    : "text"
                }
                onClick={() => {
                  if (item.key === "review") {
                    setEditing(invoice);
                    setEditingLines(invoice.lines || []);
                  } else if (item.key === "delete") {
                    void deleteInvoice(invoice);
                  } else void action(invoice, item.key);
                }}
              >
                {translateLabel(item.label, t)}
              </Button>
            ))}
            {invoice.document && (
              <Button
                size="small"
                disabled={busy === invoice.id}
                onClick={() => void openSource(invoice)}
                startIcon={<ExternalLink size={13} />}
              >
                {t("Source")}
              </Button>
            )}
          </Box>
        );
      },
    },
  ];

  return (
    <Box
      component="main"
      sx={{
        display: "grid",
        gap: { xs: 2, sm: 3 },
        width: "100%",
        minWidth: 0,
        maxWidth: "96rem",
        mx: "auto",
        p: "clamp(16px, 2.25vw, 28px)",
      }}
    >
      <Box
        component="header"
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: "12px 24px",
          minWidth: 0,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            variant="h3"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              overflowWrap: "anywhere",
            }}
          >
            {t("Supplier invoices")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            {t(
              "Find invoices that need review, approval, or payment preparation.",
            )}
          </Typography>
        </Box>
        {canStartCreate && (
          <Stack
            direction="row"
            sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}
          >
            <Button
              variant="contained"
              startIcon={<FilePlus2 size={17} />}
              disabled={Boolean(busy)}
              onClick={() => setUploadOpen(true)}
            >
              {t("Upload invoice")}
            </Button>
          </Stack>
        )}
      </Box>

      {selectedInvoices.size > 0 && (
        <Box
          sx={{
            mt: 2,
            p: 2,
            bgcolor: "warning.light",
            border: "1px solid",
            borderColor: "warning.main",
            borderRadius: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Typography variant="body2" color="warning.dark">
            {t("{count} invoice{plural} selected", {
              count: selectedInvoices.size,
              plural: selectedInvoices.size > 1 ? "s" : "",
            })}
          </Typography>
          <Button
            variant="contained"
            color="error"
            size="small"
            onClick={bulkDeleteInvoices}
            disabled={busy === "bulk-delete"}
            startIcon={
              busy === "bulk-delete" ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <FilePlus2 size={14} />
              )
            }
          >
            {busy === "bulk-delete" ? t("Deleting...") : t("Delete selected")}
          </Button>
        </Box>
      )}

      {message && !editing && (
        <WorkflowFeedback message={message} onRefresh={() => load()} />
      )}
      <LiveData
        onRefresh={() => load(true)}
        interval={30000}
        paused={Boolean(uploadOpen || editing || busy || loading)}
      />

      <MainCard
        component="section"
        withContent={false}
        aria-label={t("Invoice queues")}
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {queues.map(({ value, label, detail, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={statusFilter === value}
            onClick={() => {
              setPage(0);
              setStatusFilter(value);
            }}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest ${statusFilter === value ? "border-forest bg-emerald-50" : "border-line bg-white hover:bg-slate-50"}`}
          >
            <Icon
              size={18}
              className="mt-0.5 shrink-0 text-forest"
              aria-hidden="true"
            />
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="mt-1 block text-xs text-slate-600">
                {detail}
              </span>
            </span>
          </button>
        ))}
      </MainCard>

      <MainCard
        component="section"
        withContent={false}
        className="overflow-hidden rounded-xl border border-line bg-white"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line p-4">
          <div>
            <Typography variant="h6" className="text-base font-bold">
              {t(queueTitle)}
            </Typography>
            <Typography
              variant="body2"
              sx={{ mt: 0.5 }}
              aria-live="polite"
              className="text-xs text-slate-600"
            >
              {loading
                ? t("Loading invoices…")
                : t("{value1} matching {value2}", {
                    value1: String(total),
                    value2: String(total === 1 ? "invoice" : "invoices"),
                  })}
            </Typography>
          </div>
          <div className="flex w-full flex-wrap items-end gap-2 lg:w-auto">
            <Box className="min-w-0 flex-1" sx={{ minWidth: 280 }}>
              <Typography variant="caption" className="text-xs">
                {t("Search invoices")}
              </Typography>
              <SearchInput
                value={searchInput}
                onChange={(value) => setSearchInput(value)}
                placeholder={t("Invoice number, supplier, or PO")}
                size="small"
                style={{ minWidth: 0, width: "100%" }}
              />
            </Box>
            <Box className="text-xs" sx={{ minWidth: 160 }}>
              <Typography variant="caption">{t("Status")}</Typography>
              <SelectField
                name="status_filter"
                label={t("Status")}
                value={statusFilter}
                onChange={(event) => {
                  setPage(0);
                  setStatusFilter((event.target as HTMLSelectElement).value);
                }}
                native
                options={[
                  { value: "", label: t("All statuses") },
                  { value: reviewStatuses, label: t("Needs attention") },
                  ...Object.entries(invoiceStatusLabels).map(
                    ([value, label]) => ({ value, label }),
                  ),
                ]}
                size="small"
              />
            </Box>
            {(searchInput || statusFilter || linkedInvoice) && (
              <Button size="small" onClick={clearFilters}>
                {t("Clear filters")}
              </Button>
            )}
            <IconButton
              disabled={loading || Boolean(busy)}
              onClick={() => void load()}
              aria-label={t("Refresh invoices")}
            >
              <RefreshCw size={16} />
            </IconButton>
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton variant="table" />
        ) : rows.length === 0 ? (
          <EmptyState
            variant={search || statusFilter ? "search" : "empty"}
            description={
              search || statusFilter
                ? t("Try another search or status.")
                : t("Upload a supplier invoice to start extraction and review.")
            }
            onAction={
              search || statusFilter
                ? clearFilters
                : canStartCreate
                  ? () => setUploadOpen(true)
                  : undefined
            }
            actionLabel={
              search || statusFilter ? t("Clear filters") : t("Upload invoice")
            }
            fullHeight
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={tableRows}
              getRowId={(row) => row.id}
              pagination={{
                page,
                pageSize,
                total,
                onPageChange: setPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setPage(0);
                },
                pageSizeOptions: [10, 25, 50, 100],
              }}
              emptyMessage={t("No matching invoices")}
              stickyHeader
            />
            {total > 10 && (
              <TablePagination
                component="div"
                count={total}
                page={page}
                onPageChange={(_, page) => setPage(page)}
                rowsPerPage={pageSize}
                onRowsPerPageChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(0);
                }}
                rowsPerPageOptions={[10, 25, 50, 100]}
                labelDisplayedRows={(info) =>
                  `${info.from}–${info.to} of ${info.count}`
                }
                labelRowsPerPage={t("Rows per page")}
                sx={{ px: 2, pb: 1 }}
              />
            )}
          </>
        )}
      </MainCard>

      {editing && (
        <Drawer
          open
          anchor="right"
          onClose={() => setEditing(null)}
          slotProps={{
            paper: {
              role: "dialog",
              "aria-label": "Review invoice",
              "aria-modal": true,
              sx: { width: { xs: "100%", md: 820 }, maxWidth: "100%", p: 0 },
            },
          }}
        >
          <Box
            sx={{
              minWidth: 0,
              "& > form": {
                maxHeight: "none",
                minHeight: "100vh",
                maxWidth: "none",
                borderRadius: 0,
              },
            }}
          >
            <form
              onSubmit={saveReview}
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
            >
              <Box className="flex items-start justify-between">
                <Box>
                  <Typography variant="h6" className="text-lg font-bold">
                    {t("Review invoice fields")}
                  </Typography>
                  <Typography
                    variant="body2"
                    className="mt-1 text-xs text-slate-500"
                  >
                    {t(
                      "Check the extracted header and line items against the source. AI never approves or pays invoices.",
                    )}
                  </Typography>
                </Box>
                <IconButton
                  type="button"
                  onClick={() => setEditing(null)}
                  aria-label={t("Close")}
                  className="text-slate-400"
                >
                  <X size={18} />
                </IconButton>
              </Box>
              <InvoiceProgress status={editing.status} />
              <WorkflowFeedback message={message} />
              {ruleEvidence.length > 0 && (
                <Paper variant="outlined" sx={{ p: 2, mt: 2 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {t("Latest matching checks")}
                  </Typography>
                  {ruleEvidence.map((rule) => (
                    <Stack key={rule.rule_code} direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
                      <Chip size="small" label={rule.status} color={rule.status === "PASS" ? "success" : rule.status === "FAIL" ? "error" : "warning"} />
                      <Typography variant="body2">{rule.message || pretty(rule.rule_code)}</Typography>
                    </Stack>
                  ))}
                </Paper>
              )}
              {reviewWarnings.length > 0 && (
                <Alert severity="warning" className="mt-4" role="alert">
                  <Box className="flex flex-wrap items-center justify-between gap-2">
                    <Typography variant="subtitle2" className="font-semibold">
                      {t(
                        "Warnings & mismatches detected — review before saving",
                      )}
                    </Typography>
                    {hasAnyMoneyMismatch && (
                      <Chip
                        size="small"
                        color="warning"
                        label={`${t("Money mismatch")}: ${money(headlineMismatchAmount.toFixed(2))}`}
                        sx={{ fontWeight: 700 }}
                      />
                    )}
                  </Box>
                  <Box
                    component="ul"
                    className="mt-1 list-disc space-y-1 pl-5 text-xs"
                  >
                    {reviewWarnings.map((warning, idx) => (
                      <li key={idx}>{warning}</li>
                    ))}
                  </Box>
                </Alert>
              )}
              {Object.keys(editing.extraction_confidence || {}).length > 0 && (
                <Box className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <Typography
                    variant="caption"
                    className="text-xs font-semibold text-amber-900"
                  >
                    {t("Model-reported confidence (uncalibrated)")}
                  </Typography>
                  <Box className="mt-2 flex flex-wrap gap-2">
                    {Object.entries(editing.extraction_confidence || {}).map(
                      ([field, score]) => (
                        <Chip
                          key={field}
                          size="small"
                          label={`${pretty(field)} · ${Math.round(Number(score) * 100)}%${Number(score) < 0.9 ? t(" · verify") : ""}`}
                          className={`rounded px-2 py-1 text-[11px] ${Number(score) < 0.9 ? "bg-rose-100 font-semibold text-rose-800" : "bg-white text-slate-700"}`}
                          sx={{
                            height: "auto",
                            minHeight: 22,
                            fontSize: 11,
                            fontWeight: 600,
                            "& .MuiChip-label": { px: 1, py: 0.3 },
                          }}
                        />
                      ),
                    )}
                  </Box>
                </Box>
              )}
              <Box className="mt-5 grid gap-4 sm:grid-cols-2">
                <Box className="text-xs font-semibold">
                  {t("Linked supplier")}
                  <SelectField
                    name="vendor"
                    label={t("Linked supplier")}
                    // required
                    value={editing.vendor || ""}
                    onChange={(e) =>
                      setEditingField(
                        "vendor",
                        (e.target as HTMLSelectElement).value,
                      )
                    }
                    size="small"
                    native
                    options={[
                      { value: "", label: t("Select supplier…") },
                      ...suppliers.map((supplier) => ({
                        value: supplier.id,
                        label: supplier.name,
                      })),
                    ]}
                  />
                  <Typography
                    variant="caption"
                    className="mt-1 text-xs text-slate-500"
                  >
                    {t(
                      "Choose the supplier record used for approvals and payment.",
                    )}
                  </Typography>
                </Box>
                <Box key="supplier_name" className="text-xs font-semibold">
                  <TextField
                    name="supplier_name"
                    label={t("Supplier")}
                    type="text"
                    value={editing.supplier_name || editing.vendor_name || ""}
                    required={true}
                    size="small"
                    onChange={(e) =>
                      setEditingField("supplier_name", e.target.value)
                    }
                    sx={{ mt: 2, width: "100%" }}
                  />
                </Box>
                {(
                  [
                    ["supplier_gstin", "Supplier GSTIN"],
                    ["supplier_address", "Supplier address"],
                    ["buyer_name", "Buyer name"],
                    ["buyer_gstin", "Buyer GSTIN"],
                    ["buyer_address", "Buyer address"],
                  ] as const
                ).map(([key, label]) => (
                  <Box key={key} className="text-xs font-semibold">
                    <TextField
                      name={key}
                      label={t(label)}
                      type="text"
                      value={editing[key] || ""}
                      size="small"
                      multiline={key.endsWith("address")}
                      minRows={key.endsWith("address") ? 2 : undefined}
                      onChange={(event) =>
                        setEditingField(key, event.target.value)
                      }
                      sx={{ mt: 2, width: "100%" }}
                    />
                  </Box>
                ))}
                <Box key="invoice_number" className="text-xs font-semibold">
                  <TextField
                    name="invoice_number"
                    label={t("Invoice number")}
                    type="text"
                    value={editing.invoice_number}
                    required={true}
                    size="small"
                    onChange={(e) =>
                      setEditingField("invoice_number", e.target.value)
                    }
                    sx={{ mt: 2, width: "100%" }}
                  />
                </Box>
                <Box key="invoice_date" className="text-xs font-semibold">
                  {t("Invoice date")}
                  <DateField
                    name="invoice_date"
                    label={t("Invoice date")}
                    value={editing.invoice_date || ""}
                    onChange={(val) => setEditingField("invoice_date", val)}
                    size="small"
                    sx={{ mt: 2, width: "100%" }}
                  />
                </Box>
                <Box key="invoice_total" className="text-xs font-semibold">
                  <TextField
                    name="invoice_total"
                    label={t("Invoice total")}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={editing.invoice_total}
                    required
                    size="small"
                    onChange={(e) =>
                      setEditingField("invoice_total", e.target.value)
                    }
                    sx={{ mt: 2, width: "100%" }}
                  />
                </Box>
              </Box>
              <Box className="mt-6 flex items-center justify-between">
                <Box>
                  <Typography variant="subtitle2" className="text-sm font-bold">
                    {t("Invoice line items")}
                  </Typography>
                  <Typography
                    variant="caption"
                    className="mt-1 text-[11px] text-slate-500"
                  >
                    {t(
                      "Add reviewed lines so matching can compare quantities, rates, and GST.",
                    )}
                  </Typography>
                </Box>
                <Button
                  type="button"
                  onClick={addLine}
                  className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-forest"
                >
                  {t("Add line")}
                </Button>
              </Box>
              {hasMissingTaxBreakdown &&
                editing.document &&
                extractionEnabled && (
                  <Alert
                    severity="warning"
                    className="mt-3"
                    action={
                      <Button
                        color="inherit"
                        size="small"
                        disabled={busy === editing.id}
                        onClick={() => {
                          const invoice = editing;
                          setEditing(null);
                          void action(invoice, "extract");
                        }}
                      >
                        {t("Retry extraction")}
                      </Button>
                    }
                  >
                    {t(
                      "GST component amounts are missing from this extraction. Retry extraction to read the CGST, SGST, or IGST breakdown from the source invoice.",
                    )}
                  </Alert>
                )}
              <Box className="mt-3 space-y-3">
                {editingLines.map((line, index) => (
                  <Box
                    key={index}
                    className="rounded-lg border border-line p-3"
                  >
                    <Box className="grid gap-2 sm:grid-cols-4">
                      {(
                        [
                          ["description", "Description", "text"],
                          ["item_code", "Item code", "text"],
                          ["quantity", "Quantity", "number"],
                          ["uom", "UOM", "text"],
                          ["rate", "Rate", "number"],
                          ["taxable_value", "Taxable value", "number"],
                          ["gst_rate", "GST %", "number"],
                          ["gst_amount", "GST amount", "number"],
                          ["cgst_rate", "CGST %", "number"],
                          ["cgst_amount", "CGST amount", "number"],
                          ["sgst_rate", "SGST %", "number"],
                          ["sgst_amount", "SGST amount", "number"],
                          ["igst_rate", "IGST %", "number"],
                          ["igst_amount", "IGST amount", "number"],
                        ] as const
                      ).map(([key, label, type]) => (
                        <Box
                          key={key}
                          className="text-[10px] font-semibold text-slate-600"
                        >
                          {label}
                          <TextField
                            name={`lines.${index}.${key}`}
                            label={label}
                            min={
                              type === "number"
                                ? key === "quantity"
                                  ? "0.000001"
                                  : "0"
                                : undefined
                            }
                            type={type}
                            step={type === "number" ? "0.000001" : undefined}
                            value={String(line[key] ?? "")}
                            required={[
                              "description",
                              "quantity",
                              "rate",
                            ].includes(key)}
                            onChange={(event) =>
                              setLine(index, key, event.target.value)
                            }
                            size="small"
                            sx={{ mt: 1, width: "100%" }}
                          />
                        </Box>
                      ))}
                    </Box>
                    <Button
                      type="button"
                      onClick={() =>
                        setEditingLines((lines) =>
                          lines.filter((_, i) => i !== index),
                        )
                      }
                      className="mt-2 text-[10px] font-semibold text-rose-700"
                    >
                      {t("Remove line")}
                    </Button>
                  </Box>
                ))}
                {editingLines.length === 0 && (
                  <EmptyState
                    description={t(
                      "Add at least one reviewed line before matching.",
                    )}
                    onAction={addLine}
                    actionLabel={t("Add line item")}
                  />
                )}
              </Box>
              <Box className="mt-4 rounded-lg border border-line bg-slate-50 p-4">
                <Box className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                  <Box>
                    <Typography
                      variant="subtitle2"
                      className="text-sm font-bold text-slate-900"
                    >
                      {t("Calculation summary")}
                    </Typography>
                    <Typography
                      variant="caption"
                      className="text-[11px] text-slate-500"
                    >
                      {editingLines.length}{" "}
                      {editingLines.length === 1
                        ? t("line item")
                        : t("line items")}
                    </Typography>
                  </Box>
                  {editingLines.length === 0 && !hasAnyMoneyMismatch ? (
                    <Chip
                      size="small"
                      label={t("No line items")}
                      color="default"
                      variant="outlined"
                    />
                  ) : hasAnyMoneyMismatch ? (
                    <Chip
                      size="small"
                      label={`${t("Mismatch")}: ${money(headlineMismatchAmount.toFixed(2))}`}
                      color="warning"
                      sx={{ fontWeight: 700 }}
                    />
                  ) : (
                    <Chip
                      size="small"
                      label={t("Totals match")}
                      color="success"
                    />
                  )}
                </Box>
                <Box className="mt-3 space-y-1.5 text-xs">
                  <Box className="flex items-center justify-between gap-4">
                    <Typography
                      variant="body2"
                      className="text-xs text-slate-600"
                    >
                      {t("Taxable subtotal (sum of line taxable values)")}
                    </Typography>
                    <Typography
                      variant="body2"
                      className="font-mono text-xs font-medium text-slate-900"
                    >
                      {money(editingTotals.taxable.toFixed(2))}
                    </Typography>
                  </Box>
                  {editingTotals.cgst > 0 && (
                    <Box className="flex items-center justify-between gap-4 pl-3">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-500"
                      >
                        {t("CGST total")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className="font-mono text-xs text-slate-700"
                      >
                        {money(editingTotals.cgst.toFixed(2))}
                      </Typography>
                    </Box>
                  )}
                  {editingTotals.sgst > 0 && (
                    <Box className="flex items-center justify-between gap-4 pl-3">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-500"
                      >
                        {t("SGST total")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className="font-mono text-xs text-slate-700"
                      >
                        {money(editingTotals.sgst.toFixed(2))}
                      </Typography>
                    </Box>
                  )}
                  {editingTotals.igst > 0 && (
                    <Box className="flex items-center justify-between gap-4 pl-3">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-500"
                      >
                        {t("IGST total")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className="font-mono text-xs text-slate-700"
                      >
                        {money(editingTotals.igst.toFixed(2))}
                      </Typography>
                    </Box>
                  )}
                  {editingTotals.unsplitGst > 0 && (
                    <Box className="flex items-center justify-between gap-4 pl-3">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-500"
                      >
                        {t("GST (unsplit lines)")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className="font-mono text-xs text-slate-700"
                      >
                        {money(editingTotals.unsplitGst.toFixed(2))}
                      </Typography>
                    </Box>
                  )}
                  <Box className="flex items-center justify-between gap-4">
                    <Typography
                      variant="body2"
                      className="text-xs text-slate-600"
                    >
                      {hasGstComponentBreakdown && gstBreakdownParts.length > 0
                        ? `${t("Total GST")} (${gstBreakdownParts.join(" + ")})`
                        : t("Total GST")}
                    </Typography>
                    <Typography
                      variant="body2"
                      className="font-mono text-xs font-medium text-slate-900"
                    >
                      {money(reviewGst.toFixed(2))}
                    </Typography>
                  </Box>
                  <Box className="my-2 border-t border-line pt-2 flex items-center justify-between gap-4">
                    <Typography
                      variant="body2"
                      className="text-xs font-semibold text-slate-900"
                    >
                      {t("Calculated grand total (Taxable + GST)")}
                    </Typography>
                    <Typography
                      variant="subtitle2"
                      className="font-mono text-sm font-bold text-forest"
                    >
                      {money(calculatedInvoiceTotal.toFixed(2))}
                    </Typography>
                  </Box>
                  {reviewTds !== 0 && (
                    <>
                      <Box className="flex items-center justify-between gap-4">
                        <Typography
                          variant="body2"
                          className="text-xs text-slate-600"
                        >
                          {t("Less: TDS deducted")}
                        </Typography>
                        <Typography
                          variant="body2"
                          className="font-mono text-xs font-medium text-slate-700"
                        >
                          {money((-reviewTds).toFixed(2))}
                        </Typography>
                      </Box>
                    </>
                  )}
                  <Box className="flex items-center justify-between gap-4 rounded-md bg-slate-100 px-3 py-2">
                    <Typography variant="body2" className="text-xs font-semibold text-slate-800">
                      {t("Calculated payable")}
                    </Typography>
                    <Typography variant="body2" className="font-mono text-sm font-semibold text-slate-900">
                      {money(netPayableAfterTds.toFixed(2))}
                    </Typography>
                  </Box>
                  <Box className="mt-2 rounded-md border border-slate-200 bg-white px-3 py-2 space-y-1">
                    <Box className="flex items-center justify-between gap-4">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-600"
                      >
                        {t("Entered invoice total (header field)")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className="font-mono text-xs font-semibold text-slate-900"
                      >
                        {money(invoiceTotalForComparison.toFixed(2))}
                      </Typography>
                    </Box>
                    <Box className="flex items-center justify-between gap-4">
                      <Typography
                        variant="body2"
                        className="text-xs text-slate-600"
                      >
                        {t("Entered total vs calculated net payable")}
                      </Typography>
                      <Typography
                        variant="body2"
                        className={`font-mono text-xs font-semibold ${hasInvoiceTotalMismatch || hasAnyMoneyMismatch ? "text-amber-700" : "text-emerald-700"}`}
                      >
                        {editingLines.length === 0
                          ? "—"
                          : !hasInvoiceTotalMismatch
                            ? hasAnyMoneyMismatch
                              ? `${money("0")} (${t("Header matches lines; conflict found")})`
                              : `${money("0")} (${t("Exact match")})`
                            : `${invoiceTotalDifference > 0 ? "+" : "-"}${money(Math.abs(invoiceTotalDifference).toFixed(2))} (${invoiceTotalDifference > 0 ? t("Header higher") : t("Header lower")})`}
                      </Typography>
                    </Box>
                    {printedDocumentTotal !== null && (
                      <Box className="mt-1.5 border-t border-slate-200 pt-1.5 space-y-1">
                        <Box className="flex items-center justify-between gap-4">
                          <Typography
                            variant="body2"
                            className="text-xs text-slate-600"
                          >
                            {t(sourceAmounts?.printed_payable_total != null ? "Printed net payable" : "Printed total on source invoice")}
                          </Typography>
                          <Typography
                            variant="body2"
                            className="font-mono text-xs font-semibold text-slate-900"
                          >
                            {money(printedDocumentTotal.toFixed(2))}
                          </Typography>
                        </Box>
                        <Box className="flex items-center justify-between gap-4">
                          <Typography
                            variant="body2"
                            className="text-xs font-semibold text-slate-700"
                          >
                            {t("Difference (Printed − Calculated)")}
                          </Typography>
                          <Typography
                            variant="body2"
                            className="font-mono text-xs font-bold text-rose-700"
                          >
                            {`${printedVsCalculatedDiff >= 0 ? "+" : "-"}${money(Math.abs(printedVsCalculatedDiff).toFixed(2))} (${printedVsCalculatedDiff >= 0 ? t("Document higher") : t("Document lower")})`}
                          </Typography>
                        </Box>
                        {printedTotalAppearsToRepeatGst && (
                          <Typography variant="body2" className="text-xs text-amber-800">
                            {t("The printed total exceeds the calculated total by exactly the GST amount. The source appears to add GST twice.")}
                          </Typography>
                        )}
                      </Box>
                    )}
                  </Box>
                  {printedAdjustments.length > 0 && (
                    <dl className="mt-2 text-xs">
                      {printedAdjustments.map(([key, label]) => (
                        <div key={key} className="flex justify-between gap-3">
                          <dt>{t(label)}</dt>
                          <dd className="font-mono">{money(sourceAmounts?.[key] ?? "0")}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {hasAnyMoneyMismatch && (
                    <Box className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5">
                      <Box className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-200">
                        <Typography
                          variant="caption"
                          className="font-bold text-amber-950"
                        >
                          {t("Money mismatch breakdown")}
                        </Typography>
                        <Typography
                          variant="caption"
                          className="font-mono font-bold text-amber-900"
                        >
                          {t("Largest mismatch")}:{" "}
                          {money(headlineMismatchAmount.toFixed(2))}
                        </Typography>
                      </Box>
                      <Box className="mt-1.5 space-y-1.5">
                        {moneyMismatches.map((item) => (
                          <Box
                            key={item.id}
                            className="flex items-baseline justify-between gap-4 text-xs"
                          >
                            <Box className="text-amber-900">
                              <Typography
                                variant="body2"
                                className="text-xs font-semibold text-amber-950"
                              >
                                {item.label}
                              </Typography>
                              <Typography
                                variant="caption"
                                className="block text-[11px] text-amber-800"
                              >
                                {`${item.leftLabel}: ${money(item.leftValue.toFixed(2))} vs ${item.rightLabel}: ${money(item.rightValue.toFixed(2))}`}
                              </Typography>
                            </Box>
                            <Typography
                              variant="body2"
                              className="font-mono text-xs font-bold text-rose-700 shrink-0"
                            >
                              {money(item.diff.toFixed(2))}
                            </Typography>
                          </Box>
                        ))}
                      </Box>
                    </Box>
                  )}
                </Box>
              </Box>
              {hasInvoiceTotalMismatch && (
                <Alert severity="warning" className="mt-2">
                  {t("Entered invoice total")}:{" "}
                  {money(invoiceTotalForComparison.toFixed(2))};{" "}
                  {t("calculated net payable (Taxable + GST − TDS)")}:{" "}
                  {money(netPayableAfterTds.toFixed(2))}. {t("Difference")}:{" "}
                  {invoiceTotalDifference > 0 ? "+" : "-"}
                  {money(Math.abs(invoiceTotalDifference).toFixed(2))}.{" "}
                  {t("Review the source invoice before approval.")}
                </Alert>
              )}
              <Box className="mt-6 flex justify-end gap-2">
                <Button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-line px-4 py-2 text-xs font-semibold"
                >
                  {t("Cancel")}
                </Button>
                <Button
                  disabled={busy === editing.id}
                  className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-xs font-semibold text-white"
                >
                  {busy === editing.id ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <Check size={14} />
                  )}
                  {t("Save corrections")}
                </Button>
              </Box>
            </form>
          </Box>
        </Drawer>
      )}
      <InvoiceUploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={upload}
        branches={branches}
        busy={busy === "upload"}
        automatic={extractionEnabled}
      />
    </Box>
  );
}
