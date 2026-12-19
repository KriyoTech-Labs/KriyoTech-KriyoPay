"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Plus } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import {
  StatusBadge,
  type StatusBadgeProps,
} from "@/mantis/components/StatusBadge";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  Typography,
  Box,
  IconButton,
  Alert,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@mui/material";
import {
  Download as DownloadIcon,
  Close as CloseIcon,
} from "@mui/icons-material";
import { apiFetch } from "@/lib/api";
import { MainCard, SelectField } from "@/mantis";
import { financialDate, formatMoney } from "@/lib/finance";
import { QuoteEditor } from "@/features/commercial/quote-editor";
import {
  CommercialPage,
  CommercialResults,
  CommercialSearch,
  commercialRequest,
  quoteStatuses,
  useCloseOnBranchChange,
  useCommercialList,
  useCommercialWriteAccess,
  type Quotation,
  type QuoteDetail,
} from "@/features/commercial/workspace";

const transitions = {
  DRAFT: [
    ["SENT", "Mark as sent"],
    ["CANCELLED", "Cancel quotation"],
  ],
  SENT: [
    ["ACCEPTED", "Record acceptance"],
    ["DECLINED", "Record decline"],
    ["CANCELLED", "Cancel quotation"],
  ],
  EXPIRED: [["CANCELLED", "Cancel quotation"]],
} satisfies Partial<Record<Quotation["status"], string[][]>>;

function statusToVariant(
  status: Quotation["status"],
): StatusBadgeProps["variant"] {
  switch (status) {
    case "ACCEPTED":
      return "success";
    case "DECLINED":
      return "error";
    case "CANCELLED":
      return "default";
    case "EXPIRED":
      return "warning";
    case "SENT":
      return "pending";
    case "DRAFT":
    default:
      return "default";
  }
}

function Quotations() {
  const { t } = useLanguage();
  const params = useSearchParams();
  const leadId = params?.get("lead") ?? "";
  const startNew = params?.get("new") === "1";
  const canWrite = useCommercialWriteAccess();
  const [search, setSearch] = useState("");
  const requestedStatus = params?.get("status") ?? "";
  const [status, setStatus] = useState(requestedStatus);
  const [modal, setModal] = useState<"new" | "edit" | "detail" | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [quote, setQuote] = useState<QuoteDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const list = useCommercialList<Quotation>(
    "quotations",
    new URLSearchParams({ search, status, lead: leadId }).toString(),
  );

  const { setPage } = list;

  const close = useCallback(() => {
    setModal(null);
    setSelectedId("");
    setQuote(null);
    setPendingStatus(null);
    setError("");
  }, []);
  useCloseOnBranchChange(close);
  useEffect(() => {
    setStatus(requestedStatus);
    setPage(1);
  }, [requestedStatus, setPage]);
  useEffect(() => {
    if (canWrite && startNew) setModal("new");
    if (!startNew) close();
    setPage(1);
  }, [startNew, canWrite, leadId, close, setPage]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    commercialRequest<QuoteDetail>(`quotations/${selectedId}`, {
      signal: controller.signal,
    })
      .then((item) => {
        if (!controller.signal.aborted) setQuote(item);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [selectedId]);

  function open(quotation: Quotation) {
    setError("");
    setNotice("");
    setQuote(null);
    setSelectedId(quotation.id);
    setModal("detail");
  }

  function saved(item: QuoteDetail) {
    setSelectedId("");
    setQuote(item);
    setModal("detail");
    setNotice("Quotation draft saved.");
    list.refresh();
  }

  async function changeStatus() {
    if (!quote || !pendingStatus || busy) return;
    setBusy(true);
    setError("");
    try {
      const changed = await commercialRequest<QuoteDetail>(
        `quotations/${quote.id}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: pendingStatus }),
        },
      );
      setQuote(changed);
      setPendingStatus(null);
      setNotice("Quotation status updated.");
      list.refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not update the quotation.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!quote || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(`/commercial/quotations/${quote.id}/pdf`);
      if (!response.ok)
        throw new Error("Could not download the quotation PDF.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${quote.reference}.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not download the quotation PDF.",
      );
    } finally {
      setBusy(false);
    }
  }

  const actions = quote
    ? (transitions[quote.status as keyof typeof transitions] ?? [])
    : [];
  return (
    <CommercialPage
      title="Quotations"
      description="Create draft quotations, share the PDF, and record customer decisions."
      actions={
        <>
          <Button variant="outlined" component={Link} href="/crm">
            {t("CRM sales pipeline")}
          </Button>
          {canWrite && (
            <Button
              onClick={() => {
                setError("");
                setNotice("");
                setModal("new");
              }}
            >
              <Plus size={16} />
              {t("New quotation")}
            </Button>
          )}
        </>
      }
    >
      <CommercialSearch
        onSearch={(value) => {
          setSearch(value);
          setPage(1);
        }}
        onClear={
          status
            ? () => {
                setStatus("");
                setPage(1);
              }
            : undefined
        }
      >
        <SelectField
          name="status"
          label={t("Quotation status")}
          native
          value={status}
          onChange={(event) => {
            setStatus((event.target as HTMLSelectElement).value);
            setPage(1);
          }}
          options={[
            { value: "", label: t("All statuses") },
            ...Object.entries(quoteStatuses).map(([value, label]) => ({
              value,
              label: t(label),
            })),
          ]}
          size="small"
          sx={{ minWidth: 180 }}
        />
        {leadId && (
          <Button variant="outlined" component={Link} href="/quotations">
            {t("Show all quotations")}
          </Button>
        )}
      </CommercialSearch>
      {notice && (
        <p role="status" className="text-sm text-forest">
          {t(notice)}
        </p>
      )}
      <CommercialResults
        {...list}
        filtered={Boolean(search || status || leadId)}
      >
        {(items) => (
          <MainCard
            component="section"
            withContent={false}
            sx={{ overflow: "hidden" }}
          >
            {items.map((item) => (
              <article
                key={item.id}
                className="grid min-w-0 gap-3 border-b border-line p-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
              >
                <div className="min-w-0 break-words">
                  <h2 className="font-semibold">{item.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    {item.company_name} · {item.branch_name}
                  </p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    {item.reference}
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
                  <StatusBadge
                    label={t(quoteStatuses[item.status])}
                    variant={statusToVariant(item.status)}
                    size="small"
                  />
                  <strong className="break-all text-sm tabular-nums">
                    {formatMoney(item.total)}
                  </strong>
                </div>
                <Button
                  type="button"
                  size="small"
                  variant="outlined"
                  onClick={() => open(item)}
                  aria-label={`${t("View quotation")} ${item.title}`}
                >
                  {t("View quotation")}
                </Button>
              </article>
            ))}
          </MainCard>
        )}
      </CommercialResults>
      <Dialog
        open={modal !== null}
        onClose={() => {
          if (!busy) close();
        }}
        maxWidth="lg"
        fullWidth
        slotProps={{ paper: { sx: { maxHeight: "90dvh", overflow: "auto" } } }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            px: 3,
            py: 2,
          }}
        >
          <Box>
            <Typography variant="h6">
              {modal === "new"
                ? t("New quotation")
                : modal === "edit"
                  ? t("Edit draft quotation")
                  : (quote?.title ?? t("Quotation details"))}
            </Typography>
            {quote && modal !== "new" && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {quote.reference}
              </Typography>
            )}
            {!quote && modal === "new" && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {t("Prepare a quotation for a lead and save it as a draft.")}
              </Typography>
            )}
          </Box>
          <IconButton
            onClick={() => {
              if (!busy) close();
            }}
            size="small"
            aria-label={t("Close")}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ px: 3, pb: 2 }}>
          {(modal === "new" || (modal === "edit" && quote)) && (
            <QuoteEditor
              key={modal === "new" ? "new" : quote?.id}
              quotation={modal === "edit" ? (quote ?? undefined) : undefined}
              initialLeadId={leadId}
              onCancel={modal === "edit" ? () => setModal("detail") : close}
              onSave={saved}
              onBusy={setBusy}
            />
          )}
          {modal === "detail" && (
            <>
              {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {t(error)}
                </Alert>
              )}
              {quote ? (
                <>
                  <Stack
                    direction="row"
                    spacing={2}
                    sx={{ flexWrap: "wrap", alignItems: "center", mb: 3 }}
                  >
                    <StatusBadge
                      label={t(quoteStatuses[quote.status])}
                      variant={statusToVariant(quote.status)}
                      size="small"
                    />
                    <Typography
                      variant="h5"
                      sx={{
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatMoney(quote.total)}
                    </Typography>
                  </Stack>
                  <Box sx={{ mb: 3 }}>
                    <dl className="grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">
                          {t("Company")}
                        </dt>
                        <dd>{quote.company_name}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          {t("Valid until")}
                        </dt>
                        <dd>{financialDate(quote.valid_until)}</dd>
                      </div>
                      {quote.sent_at && (
                        <div>
                          <dt className="text-muted-foreground">
                            {t("Marked as sent")}
                          </dt>
                          <dd>{financialDate(quote.sent_at, true)}</dd>
                        </div>
                      )}
                      {quote.decided_at && (
                        <div>
                          <dt className="text-muted-foreground">
                            {t("Decision recorded")}
                          </dt>
                          <dd>{financialDate(quote.decided_at, true)}</dd>
                        </div>
                      )}
                    </dl>
                  </Box>
                  <Box
                    sx={{
                      overflowX: "auto",
                      borderRadius: 1,
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                    role="region"
                    tabIndex={0}
                    aria-label={t("Quotation line items")}
                  >
                    <Table sx={{ minWidth: 600 }}>
                      <TableHead>
                        <TableRow>
                          {[
                            "Description",
                            "Quantity",
                            "Unit price",
                            "Amount",
                          ].map((label, index) => (
                            <TableCell
                              key={label}
                              align={index ? "right" : "left"}
                              sx={{ fontWeight: 600, bgcolor: "action.hover" }}
                            >
                              {t(label)}
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {quote.lines.map((line, index) => (
                          <TableRow
                            key={index}
                            sx={{ "&:last-child td": { borderBottom: 0 } }}
                          >
                            <TableCell>{line.description}</TableCell>
                            <TableCell align="right">{line.quantity}</TableCell>
                            <TableCell align="right">
                              {formatMoney(line.unit_price)}
                            </TableCell>
                            <TableCell align="right">
                              {formatMoney(line.amount)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                  {quote.terms && (
                    <Typography
                      variant="body2"
                      sx={{
                        mt: 3,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                      }}
                    >
                      {quote.terms}
                    </Typography>
                  )}
                  {pendingStatus ? (
                    <Alert severity="info" sx={{ mb: 2 }}>
                      {t(
                        pendingStatus === "SENT"
                          ? "Use this after sharing the quotation with the customer. This action records the sent status."
                          : pendingStatus === "ACCEPTED"
                            ? "Record the customer's acceptance and move the linked lead to Won?"
                            : "Confirm this change to the quotation status?",
                      )}
                    </Alert>
                  ) : null}
                </>
              ) : (
                !error && (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    role="status"
                  >
                    {t("Loading quotation...")}
                  </Typography>
                )
              )}
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {pendingStatus && (
            <>
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() => {
                  setPendingStatus(null);
                  setError("");
                }}
              >
                {t("Back")}
              </Button>
              <Button
                variant="contained"
                disabled={busy}
                onClick={() => void changeStatus()}
              >
                {t("Confirm status change")}
              </Button>
            </>
          )}
          {!pendingStatus && quote && (
            <>
              <Button
                variant="outlined"
                disabled={busy}
                startIcon={<DownloadIcon />}
                onClick={() => void download()}
              >
                {t("Download PDF")}
              </Button>
              {quote.transport_order ? (
                <Button
                  component={Link}
                  href={`/fleet/orders?order=${quote.transport_order.id}`}
                >
                  {t("Track transport order")}
                </Button>
              ) : (
                canWrite &&
                quote.status === "ACCEPTED" && (
                  <Button
                    component={Link}
                    href={`/fleet/orders?quotation=${quote.id}`}
                  >
                    {t("Create transport order")}
                  </Button>
                )
              )}
              {canWrite && quote.state === "DRAFT" && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setError("");
                    setModal("edit");
                  }}
                >
                  {t("Edit draft")}
                </Button>
              )}
              {canWrite &&
                actions.map(([value, label]) => (
                  <Button
                    key={value}
                    variant="outlined"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setPendingStatus(value);
                    }}
                  >
                    {t(label)}
                  </Button>
                ))}
            </>
          )}
        </DialogActions>
      </Dialog>
    </CommercialPage>
  );
}

export default function QuotationsPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6">
          Loading quotations…
        </p>
      }
    >
      <Quotations />
    </Suspense>
  );
}
