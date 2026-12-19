"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type GridColDef } from "@mui/x-data-grid";
import { LocalizedDataGrid } from "@/components/localized-data-grid";
import { RefreshCw, ArrowUpRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useGridPreferences } from "@/components/grid-preferences";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MainCard, SearchInput, StatusBadge, LoadingSkeleton } from "@/mantis";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import { X } from "lucide-react";
type RecordData = Record<string, unknown>;
const providerMessageFields = new Set([
  "last_error",
  "error_description",
  "failure_reason",
  "last_provider_message",
  "last_provider_error",
  "provider_error",
  "provider_message",
]);
const pretty = (v: unknown): string => {
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString("en-IN");
  if (typeof v === "string" && v.includes("T") && !Number.isNaN(Date.parse(v)))
    return new Date(v).toLocaleString("en-IN");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};
export function AdminDataTable({
  title,
  description,
  endpoint,
  columns,
}: {
  title: string;
  description: string;
  endpoint: string;
  columns: string[];
}) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<RecordData[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [query, setQuery] = useState(""),
    [detail, setDetail] = useState<RecordData | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch(endpoint);
      if (!response.ok)
        throw new Error("Could not load records. Please retry.");
      const data = await response.json();
      setRows(Array.isArray(data) ? data : data.results || []);
      if (data.gateway_configured === false)
        setNotice(
          "Razorpay is not configured. These are payment records; checkout is unavailable.",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load records.");
    } finally {
      setLoading(false);
    }
  }, [endpoint]);
  useEffect(() => {
    void load();
  }, [load]);
  const { ready: _ready, ...preferences } = useGridPreferences(
    `admin:${endpoint}`,
  );
  const signature = columns.join("\u0000");
  const gridColumns = useMemo<GridColDef[]>(
    () => [
      ...signature.split("\u0000").map<GridColDef>((field) => ({
        field,
        headerName: field.replaceAll("_", " "),
        minWidth: 160,
        flex: 1,
        valueGetter: (_: unknown, row: RecordData) => row[field],
        valueFormatter: (value: unknown) => pretty(value),
        ...(providerMessageFields.has(field)
          ? {
              renderCell: ({ row }) => (
                <ProviderMessage
                  message={
                    typeof row[field] === "string"
                      ? row[field]
                      : pretty(row[field])
                  }
                />
              ),
            }
          : field.includes("status")
            ? {
                renderCell: ({ value }) => (
                  <Badge variant="secondary" className="font-medium">
                    {pretty(value)}
                  </Badge>
                ),
              }
            : {}),
      })),
      {
        field: "details",
        headerName: t("Details"),
        width: 100,
        sortable: false,
        filterable: false,
        disableExport: true,
        renderCell: ({ row }) => (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t("View {value1} record", { value1: t(title) })}
            onClick={() => setDetail(row)}
          >
            {t("View")}
            <ArrowUpRight className="ml-1 size-3" />
          </Button>
        ),
      },
    ],
    [signature, title, t],
  );
  const data = useMemo(
    () =>
      rows
        .map((record, index) => ({ ...record, id: String(record.id ?? index) }))
        .filter(
          (row) =>
            !query ||
            columns.some((field) =>
              pretty((row as RecordData)[field])
                .toLowerCase()
                .includes(query.toLowerCase()),
            ),
        ),
    [rows, query, columns],
  );
  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t(title)}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {t(description)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw className="mr-2 size-4" />
          {t("Refresh")}
        </Button>
      </div>
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <ProviderMessage message={notice} />
        </div>
      )}
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <ProviderMessage message={error} />
          <Button variant="outline" onClick={() => void load()}>
            {t("Retry")}
          </Button>
        </div>
      ) : (
        <MainCard withContent={false} sx={{ overflow: "hidden" }}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
            <SearchInput
              placeholder={t("Search loaded records…")}
              value={query}
              onChange={setQuery}
              size="small"
              style={{ width: "min(100%, 320px)" }}
            />
            <StatusBadge
              label={
                loading
                  ? t("Loading…")
                  : t("{value1} loaded records", {
                      value1: String(data.length),
                    })
              }
            />
          </div>
          {loading ? (
            <div
              aria-label={t("Loading {value1}", { value1: t(title) })}
              className="p-4"
            >
              <LoadingSkeleton
                variant="table"
                rows={6}
                columns={Math.min(columns.length, 5)}
              />
            </div>
          ) : (
            <div className="h-[500px] min-w-0">
              <LocalizedDataGrid
                {...preferences}
                rows={data}
                columns={gridColumns}
                showToolbar
                disableRowSelectionOnClick
                pageSizeOptions={[10, 25, 50]}
                initialState={{
                  pagination: { paginationModel: { page: 0, pageSize: 10 } },
                }}
                slotProps={{
                  toolbar: {
                    csvOptions: { disableToolbarButton: true },
                    printOptions: { disableToolbarButton: true },
                  },
                }}
                localeText={{
                  noRowsLabel: query
                    ? t("No matching records. Try another search.")
                    : t("No records yet."),
                }}
                sx={{ border: 0, fontSize: 12 }}
              />
            </div>
          )}
        </MainCard>
      )}
      <Drawer
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        anchor="right"
        slotProps={{
          paper: {
            role: "dialog",
            "aria-label": t("Record details"),
            "aria-modal": true,
            sx: { width: "min(100vw, 512px)", p: 3 },
          },
        }}
      >
        <header>
          <h2>{t("Record details")}</h2>
          <p>
            {t(title)}
            {t(" · Current loaded record")}
          </p>
          <IconButton
            aria-label={t("Close")}
            onClick={() => setDetail(null)}
            sx={{ position: "absolute", top: 12, right: 12 }}
          >
            <X size={18} />
          </IconButton>
        </header>
        <dl className="mt-6 divide-y">
          {detail &&
            Object.entries(detail).map(([key, value]) => (
              <div key={key} className="py-3">
                <dt className="text-xs font-medium capitalize text-muted-foreground">
                  {key.replaceAll("_", " ")}
                </dt>
                <dd className="mt-1 break-words text-sm">
                  {providerMessageFields.has(key) &&
                  typeof value === "string" ? (
                    <ProviderMessage message={value} />
                  ) : (
                    pretty(value)
                  )}
                </dd>
              </div>
            ))}
        </dl>
      </Drawer>
    </section>
  );
}
