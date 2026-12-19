"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import type { GridSortModel } from "@mui/x-data-grid";
import { EnterprisePage, RegisterState } from "@/components/enterprise-page";
import { ListPagination } from "@/components/list-pagination";
import { RecordDataGrid } from "@/components/record-data-grid";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import { apiError } from "@/lib/finance";
import { MainCard } from "@/mantis/components/main-card";

export type Register = {
  name: string;
  endpoint: string;
  columns: readonly (readonly [string, string])[];
  filters?: readonly (readonly [string, string])[];
  dateRange?: boolean;
  numeric?: readonly string[];
  status?: { field: string; tones: Readonly<Record<string, StatusTone>> };
  onOpenRecord?: (id: string) => void;
  openRecordLabel?: string;
};
type Result = { count: number; results: Record<string, unknown>[] };
const emptyDates = { from: "", to: "" };

export function WorkspaceRegister({
  title,
  description,
  registers,
  children,
  embedded = false,
}: {
  title: string;
  description: string;
  registers: readonly [Register, ...Register[]];
  children?: ReactNode;
  embedded?: boolean;
}) {
  const { t, locale } = useLanguage();
  const [endpoint, setEndpoint] = useState(registers[0].endpoint);
  const register =
    registers.find((item) => item.endpoint === endpoint) || registers[0];
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [dateInput, setDateInput] = useState(emptyDates);
  const [dates, setDates] = useState(emptyDates);
  const [sort, setSort] = useState<GridSortModel>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [record, setRecord] = useState("");
  const [ready, setReady] = useState(false);
  const selectedSort = sort[0];
  const ordering = selectedSort?.sort
    ? `${selectedSort.sort === "desc" ? "-" : ""}${selectedSort.field}`
    : "";

  useEffect(() => {
    function readLocation() {
      const query = new URLSearchParams(window.location.search);
      const view =
        registers.find(
          (item) => item.endpoint.split("/").pop() === query.get("register"),
        ) || registers[0];
      const savedSearch = (query.get("search") || "").slice(0, 200);
      const savedFilter = query.get("filter") || "";
      const savedOrdering = query.get("ordering") || "";
      const field = savedOrdering.replace(/^-/, "");
      const from = query.get("from_date") || "";
      const to = query.get("to_date") || "";
      const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
      const savedDates = view.dateRange
        ? { from: validDate(from) ? from : "", to: validDate(to) ? to : "" }
        : emptyDates;
      setEndpoint(view.endpoint);
      setInput(savedSearch);
      setSearch(savedSearch);
      setDateInput(savedDates);
      setDates(savedDates);
      setFilter(
        view.filters?.some(([key]) => key === savedFilter) ? savedFilter : "",
      );
      setSort(
        view.columns.some(([key]) => field === key)
          ? [{ field, sort: savedOrdering.startsWith("-") ? "desc" : "asc" }]
          : [],
      );
      setRecord((query.get("record") || "").slice(0, 36));
      setPage(0);
      setReady(true);
    }
    readLocation();
    window.addEventListener("popstate", readLocation);
    return () => window.removeEventListener("popstate", readLocation);
    // The route provides a fixed register configuration for this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    const params = {
      register:
        registers.length > 1 && register !== registers[0]
          ? register.endpoint.split("/").pop() || ""
          : "",
      search,
      filter,
      ordering,
      record,
      from_date: dates.from,
      to_date: dates.to,
    };
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== window.location.href)
      window.history.replaceState(window.history.state, "", url);
  }, [registers, register, search, filter, ordering, record, ready, dates]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setResult(null);
    setError("");
    const query = new URLSearchParams({
      page: String(page + 1),
      page_size: String(pageSize),
      search,
      filter,
      ordering,
    });
    if (record) query.set("record", record);
    if (dates.from) query.set("from_date", dates.from);
    if (dates.to) query.set("to_date", dates.to);
    apiFetch(`${register.endpoint}?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !Array.isArray(data.results)) {
          if (response.status === 404 && page && !controller.signal.aborted) {
            setPage(0);
            return;
          }
          throw new Error(apiError(data, "Could not load records."));
        }
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [
    register.endpoint,
    search,
    filter,
    ordering,
    page,
    pageSize,
    revision,
    record,
    ready,
    dates,
  ]);

  useEffect(() => {
    function refreshBranch() {
      setResult(null);
      setPage(0);
      setRevision((current) => current + 1);
    }
    function refreshData() {
      setRevision((current) => current + 1);
    }
    window.addEventListener("kriyopay:branch-change", refreshBranch);
    window.addEventListener("kriyopay:data-changed", refreshData);
    return () => {
      window.removeEventListener("kriyopay:branch-change", refreshBranch);
      window.removeEventListener("kriyopay:data-changed", refreshData);
    };
  }, []);

  function clearFilters() {
    setInput("");
    setSearch("");
    setFilter("");
    setRecord("");
    setPage(0);
    setDateInput(emptyDates);
    setDates(emptyDates);
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(0);
    setSearch(input.trim());
    setDates(dateInput);
  }

  function display(value: unknown, field: string) {
    if (typeof value === "boolean")
      return t(
        field === "is_active"
          ? value
            ? "Active"
            : "Inactive"
          : value
            ? "Yes"
            : "No",
      );
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(value));
    }
    if (
      typeof value === "string" &&
      [
        "status",
        "quality_status",
        "account_type",
        "normal_balance",
        "location_type",
      ].includes(field)
    ) {
      return t(
        value
          .replaceAll("_", " ")
          .toLowerCase()
          .replace(/^./, (first) => first.toUpperCase()),
      );
    }
    return value == null || value === "" ? "—" : String(value);
  }

  const filtered = Boolean(
    search || filter || record || dates.from || dates.to,
  );
  const loading = !result && !error;
  const refresh = () => setRevision((current) => current + 1);
  const refreshAction = (
    <Button
      type="button"
      variant="outline"
      disabled={loading}
      onClick={refresh}
    >
      <RefreshCw size={16} aria-hidden />
      {t("Refresh")}
    </Button>
  );
  const content = (
    <>
      {registers.length > 1 && (
        <div
          role="group"
          aria-label={t("Register view")}
          className="flex flex-wrap gap-2"
        >
          {registers.map((item) => (
            <Button
              key={item.endpoint}
              type="button"
              aria-pressed={item === register}
              variant={item === register ? "default" : "outline"}
              onClick={() => {
                if (item !== register) {
                  setEndpoint(item.endpoint);
                  clearFilters();
                  setSort([]);
                }
              }}
            >
              {t(item.name)}
            </Button>
          ))}
        </div>
      )}
      <MainCard
        component="section"
        withContent={false}
        aria-label={t(register.name)}
        sx={{ overflow: "hidden" }}
      >
        <form onSubmit={submitSearch} className="enterprise-toolbar">
          <Input
            type="search"
            aria-label={t("Search records")}
            placeholder={t("Search records")}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            className="w-full sm:max-w-xs"
            maxLength={200}
          />
          {register.filters && (
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              aria-label={t("Status")}
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setPage(0);
              }}
            >
              <option value="">{t("All statuses")}</option>
              {register.filters.map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          )}
          {register.dateRange && (
            <>
              <label className="self-end text-xs font-medium text-muted-foreground">
                {t("From date")}
                <Input
                  type="date"
                  max={dateInput.to || undefined}
                  value={dateInput.from}
                  onChange={(event) =>
                    setDateInput((current) => ({
                      ...current,
                      from: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="self-end text-xs font-medium text-muted-foreground">
                {t("To date")}
                <Input
                  type="date"
                  min={dateInput.from || undefined}
                  value={dateInput.to}
                  onChange={(event) =>
                    setDateInput((current) => ({
                      ...current,
                      to: event.target.value,
                    }))
                  }
                />
              </label>
            </>
          )}
          <Button type="submit" variant="outline">
            {t(register.dateRange ? "Apply filters" : "Search")}
          </Button>
          {(filtered || input || dateInput.from || dateInput.to) && (
            <Button type="button" variant="ghost" onClick={clearFilters}>
              {t("Clear filters")}
            </Button>
          )}
          {result && (
            <span
              role="status"
              className="ml-auto text-sm text-muted-foreground"
            >
              {t("{value1} records", {
                value1: new Intl.NumberFormat(locale).format(result.count),
              })}
            </span>
          )}
        </form>
        <RegisterState
          loading={loading}
          error={error}
          empty={result?.results.length === 0}
          filtered={filtered}
          onRetry={refresh}
          onClear={clearFilters}
        >
          {result && (
            <>
              <RecordDataGrid
                rows={result.results}
                columns={register.columns.map(([key]) => key)}
                labels={Object.fromEntries(register.columns)}
                numericColumns={register.numeric}
                format={display}
                renderValue={(value, field) =>
                  field === register.status?.field &&
                  typeof value === "string" ? (
                    <StatusBadge
                      status={value}
                      label={display(value, field)}
                      tone={register.status.tones[value] || "neutral"}
                    />
                  ) : undefined
                }
                onOpenRecord={register.onOpenRecord}
                openRecordLabel={register.openRecordLabel}
                serverSort={{
                  model: sort,
                  onChange: (model) => {
                    setSort(model);
                    setPage(0);
                  },
                }}
              />
              <ListPagination
                count={result.count}
                page={page}
                pageSize={pageSize}
                label={t("Register pagination")}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(0);
                }}
              />
            </>
          )}
        </RegisterState>
      </MainCard>
      {children}
    </>
  );
  if (embedded)
    return (
      <section className="space-y-3" aria-label={t(title)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t(title)}</h2>
          {refreshAction}
        </div>
        {content}
      </section>
    );
  return (
    <EnterprisePage
      title={title}
      description={description}
      actions={refreshAction}
    >
      {content}
    </EnterprisePage>
  );
}
