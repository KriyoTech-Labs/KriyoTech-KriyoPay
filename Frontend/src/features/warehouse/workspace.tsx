"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ClipboardList,
  PackageOpen,
  Plus,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { MainCard, SearchInput } from "@/mantis";
import MuiTable from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import {
  WorkspaceRegister,
  type Register,
} from "@/components/workspace-register";
import {
  Field,
  LocationForm,
  NewWork,
  Select,
  SetupForm,
  WorkStep,
  kinds,
  labels,
  warehouseRequest,
  type Page,
  type Setup,
  type Work,
  type WorkRow,
} from "./forms";

const workStatuses = [
  "OPEN",
  "RECEIVED",
  "PICKED",
  "PACKED",
  "STAGED",
  "COUNTED",
  "CLOSED",
  "CANCELLED",
];
const panel = "rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5";
const readable = (value: string) =>
  value.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
const standardError = (error: unknown) =>
  error instanceof Error ? error.message : "Could not load warehouse records.";

function Table({
  columns,
  children,
}: {
  columns: string[];
  children: ReactNode;
}) {
  return (
    <TableContainer
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        maxWidth: "100%",
      }}
    >
      <MuiTable size="small" aria-label={columns.join(", ")}>
        <TableHead>
          <TableRow>
            {columns.map((label) => (
              <TableCell
                key={label}
                component="th"
                scope="col"
                sx={{ whiteSpace: "nowrap" }}
              >
                {label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </MuiTable>
    </TableContainer>
  );
}

function Pager({
  page,
  result,
  setPage,
}: {
  page: number;
  result: Page<unknown>;
  setPage: (n: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-3 text-sm text-muted-foreground">
      <span className="mr-auto">
        {result.count} records · Page {page}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!result.previous}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!result.next}
        onClick={() => setPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

function WorkDetail({
  work,
  writable,
  onSave,
  onClose,
}: {
  work: Work;
  writable: boolean;
  onSave: (work: Work) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState("");
  const onChange = (next: Work) => {
    setStep("");
    onSave(next);
  };
  return (
    <MainCard
      component="section"
      withContent={false}
      className={panel}
      aria-label="Selected warehouse work order"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {kinds[work.kind]} · {work.site_name}
          </p>
          <h2 className="text-xl font-semibold">{work.reference}</h2>
          <p className="text-sm text-muted-foreground">
            {work.client}
            {work.planned_date ? " · Planned " + work.planned_date : ""}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={onClose}>
          Close details
        </Button>
      </div>
      {work.notes && (
        <p className="mb-3 whitespace-pre-wrap text-sm">{work.notes}</p>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge
          status={work.status}
          label={labels[work.status]}
          tone={
            work.status === "CLOSED"
              ? "success"
              : work.status === "CANCELLED"
                ? "neutral"
                : "information"
          }
        />
        {work.package_count !== null && (
          <span>{work.package_count} parcels</span>
        )}
        {work.dispatch_reference && (
          <span>Dispatch reference {work.dispatch_reference}</span>
        )}
      </div>
      <Table
        columns={[
          "Item",
          "Bin",
          "Planned / system",
          "Actual",
          "Batch / serial",
          "Disposition",
        ]}
      >
        {work.lines.map((line) => (
          <TableRow key={line.id}>
            <TableCell>
              <strong>{line.sku}</strong>
              <div className="text-muted-foreground">{line.name}</div>
            </TableCell>
            <TableCell>
              {line.bin_code || "—"}
              {line.destination_code ? " → " + line.destination_code : ""}
            </TableCell>
            <TableCell>{readable(line.quantity)}</TableCell>
            <TableCell>
              {line.actual === null ? "—" : readable(line.actual)}
            </TableCell>
            <TableCell>
              {[line.batch, line.expiry, ...line.serials]
                .filter(Boolean)
                .join(" · ") || "—"}
            </TableCell>
            <TableCell>
              {(
                {
                  RESTOCK: "In storage",
                  QUARANTINE: "On hold",
                  SCRAP: "Written off",
                } as Record<string, string>
              )[line.disposition] || "—"}
              {line.inspection_note && (
                <div className="text-muted-foreground">
                  {line.inspection_note}
                </div>
              )}
            </TableCell>
          </TableRow>
        ))}
      </Table>
      {writable && (
        <div className="mt-4">
          {step && work.actions.includes(step) ? (
            <WorkStep
              work={work}
              action={step}
              onSave={onChange}
              onClose={() => setStep("")}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {work.actions.map((action) => (
                <Button
                  key={action}
                  type="button"
                  variant={action === "cancel" ? "outline" : "default"}
                  onClick={() => setStep(action)}
                >
                  {labels[action]}
                  {action !== "cancel" && <ArrowRight />}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Activity history
        </summary>
        <ol className="mt-2 space-y-1 text-muted-foreground">
          {work.history.map((entry) => (
            <li key={entry.created_at + entry.action}>
              {entry.action
                .replace("WAREHOUSE_", "")
                .replaceAll("_", " ")
                .toLowerCase()}
              {" · "}
              {entry.actor__username || "Former user"}
              {" · "}
              {new Date(entry.created_at).toLocaleString()}
            </li>
          ))}
        </ol>
      </details>
    </MainCard>
  );
}

function Trace({ branchRevision }: { branchRevision: number }) {
  const [register, setRegister] = useState("lots");
  const [value, setValue] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<
    Record<string, string | number | null>
  > | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    warehouseRequest<Page<Record<string, string | number | null>>>(
      register + "?" + new URLSearchParams({ page: String(page), search }),
    )
      .then((data) => {
        if (active) {
          setResult(data);
          setError("");
        }
      })
      .catch((error) => {
        if (active) setError(standardError(error));
      });
    return () => {
      active = false;
    };
  }, [register, page, search, refresh, branchRevision]);
  const lot = register === "lots";
  const fields = lot
    ? ["sku", "client", "location", "quantity", "batch", "serial", "expiry"]
    : [
        "sku",
        "client",
        "reference",
        "type",
        "quantity",
        "batch",
        "serials",
        "from",
        "to",
        "date",
      ];
  return (
    <MainCard
      component="section"
      withContent={false}
      className={panel}
      aria-label="Stock traceability"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Traceability</h2>
        <div className="flex gap-2">
          {[
            ["lots", "Lots and serials"],
            ["movements", "Stock movements"],
          ].map(([id, label]) => (
            <Button
              type="button"
              key={id}
              variant={register === id ? "default" : "outline"}
              aria-pressed={register === id}
              onClick={() => {
                if (id !== register) {
                  setResult(null);
                  setPage(1);
                  setRegister(id);
                }
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <form
        className="mb-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(value);
        }}
      >
        <SearchInput
          ariaLabel="Search traceability"
          placeholder="Search traceability"
          value={value}
          onChange={setValue}
          size="small"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label="Refresh traceability"
          onClick={() => setRefresh((n) => n + 1)}
        >
          <RefreshCw />
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !result ? (
        <p role="status">Loading traceability…</p>
      ) : !result.count ? (
        <p className="text-sm text-muted-foreground">
          No matching {lot ? "lots or serials" : "stock movements"}.
        </p>
      ) : (
        <>
          <Table
            columns={
              lot
                ? [
                    "Item",
                    "Stock owner",
                    "Location",
                    "Quantity",
                    "Batch",
                    "Serial",
                    "Expiry",
                  ]
                : [
                    "Item",
                    "Stock owner",
                    "Reference",
                    "Movement",
                    "Quantity",
                    "Batch",
                    "Serials",
                    "From",
                    "To",
                    "Date",
                  ]
            }
          >
            {result.results.map((row) => (
              <TableRow key={row.id}>
                {fields.map((field) => (
                  <TableCell key={field}>
                    {field === "quantity"
                      ? readable(String(row[field]))
                      : row[field] || "—"}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </Table>
          <Pager page={page} result={result} setPage={setPage} />
        </>
      )}
    </MainCard>
  );
}

const tabs = [
  ["operations", "Operations"],
  ["stock", "Stock registers"],
  ["trace", "Traceability"],
  ["setup", "Warehouse setup"],
] as const;
type Tab = (typeof tabs)[number][0];

export function WarehouseWorkspace({
  registers,
}: {
  registers: readonly [Register, ...Register[]];
}) {
  const [tab, setTab] = useState<Tab>("operations");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [result, setResult] = useState<Page<WorkRow> | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [creating, setCreating] = useState(false);
  const [loadingWork, setLoadingWork] = useState(false);
  const [filter, setFilter] = useState({ kind: "", status: "", search: "" });
  const [searchValue, setSearchValue] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [branchRevision, setBranchRevision] = useState(0);
  const branchGeneration = useRef(0);
  const [error, setError] = useState("");
  const [setupError, setSetupError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const syncTab = () => {
      const query = new URLSearchParams(window.location.search);
      const selected = tabs.find(([id]) => query.get("view") === id)?.[0];
      setTab(
        selected ||
          (query.has("register") || query.has("record")
            ? "stock"
            : "operations"),
      );
    };
    const branchChanged = () => {
      setWork(null);
      setCreating(false);
      setSetup(null);
      setResult(null);
      setPage(1);
      setLoadingWork(false);
      setFeedback("");
      setError("");
      setSetupError("");
      branchGeneration.current += 1;
      setBranchRevision(branchGeneration.current);
    };
    syncTab();
    window.addEventListener("popstate", syncTab);
    window.addEventListener("kriyopay:branch-change", branchChanged);
    return () => {
      window.removeEventListener("popstate", syncTab);
      window.removeEventListener("kriyopay:branch-change", branchChanged);
    };
  }, []);

  useEffect(() => {
    let active = true;
    warehouseRequest<Setup>("setup")
      .then((data) => {
        if (active) {
          setSetup(data);
          setSetupError("");
        }
      })
      .catch((error) => {
        if (active) setSetupError(standardError(error));
      });
    return () => {
      active = false;
    };
  }, [branchRevision, revision]);

  useEffect(() => {
    if (tab !== "operations") return;
    let active = true;
    warehouseRequest<Page<WorkRow>>(
      "work?" + new URLSearchParams({ ...filter, page: String(page) }),
    )
      .then((data) => {
        if (active) {
          setResult(data);
          setError("");
        }
      })
      .catch((error) => {
        if (active) setError(standardError(error));
      });
    return () => {
      active = false;
    };
  }, [tab, page, filter, revision, branchRevision]);

  function switchTab(next: Tab) {
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    for (const key of ["register", "search", "record", "filter", "ordering"])
      url.searchParams.delete(key);
    window.history.pushState(window.history.state, "", url);
    setTab(next);
    setFeedback("");
  }
  function updateFilter(key: keyof typeof filter, value: string) {
    setPage(1);
    setFilter((state) => ({ ...state, [key]: value }));
  }
  function search(event: FormEvent) {
    event.preventDefault();
    updateFilter("search", searchValue);
  }
  function refresh() {
    setRevision((value) => value + 1);
  }
  function saved(record: Work) {
    if (branchGeneration.current !== branchRevision) return;
    setWork(record);
    setCreating(false);
    setFeedback(record.reference + " updated.");
    refresh();
  }
  async function open(row: WorkRow) {
    setLoadingWork(true);
    setWork(null);
    setCreating(false);
    setError("");
    try {
      const loaded = await warehouseRequest<Work>("work/" + row.id);
      if (branchGeneration.current === branchRevision) setWork(loaded);
    } catch (error) {
      if (branchGeneration.current === branchRevision)
        setError(standardError(error));
    } finally {
      if (branchGeneration.current === branchRevision) setLoadingWork(false);
    }
  }

  return (
    <main className="enterprise-page space-y-4">
      <EnterpriseHeading
        title="Warehouse"
        description="Receive, store, pick, and dispatch stock across your warehouse sites."
        actions={
          tab === "operations" && setup?.writable ? (
            <Button
              onClick={() => {
                setCreating(!creating);
                setWork(null);
                setFeedback("");
              }}
            >
              <Plus /> New work order
            </Button>
          ) : undefined
        }
      />
      <nav
        aria-label="Warehouse sections"
        className="flex flex-wrap gap-2 rounded-xl border bg-card p-2"
      >
        {tabs.map(([id, name]) => (
          <Button
            type="button"
            key={id}
            variant={id === tab ? "default" : "ghost"}
            aria-current={id === tab ? "page" : undefined}
            onClick={() => {
              if (id !== tab) switchTab(id);
            }}
          >
            {name}
          </Button>
        ))}
      </nav>
      {feedback && (
        <p role="status" className="text-sm font-medium text-primary">
          {feedback}
        </p>
      )}
      {tab === "setup" && (
        <MainCard
          component="section"
          withContent={false}
          className={panel}
          aria-label="Warehouse setup"
        >
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Settings2 size={18} /> Site, location and item setup
          </h2>
          {setupError ? (
            <p role="alert" className="text-sm text-destructive">
              {setupError}
            </p>
          ) : !setup ? (
            <p role="status">Loading setup…</p>
          ) : !setup.writable ? (
            <p className="text-sm text-muted-foreground">
              Your role can review warehouse records.
            </p>
          ) : (
            <div className="space-y-5">
              <SetupForm
                setup={setup}
                key={branchRevision}
                onSave={() => {
                  setFeedback("Warehouse setup record created.");
                  refresh();
                }}
              />
              {setup.locations.length > 0 && (
                <LocationForm
                  setup={setup}
                  key={"location-" + branchRevision}
                  onSave={() => {
                    setFeedback("Warehouse location updated.");
                    refresh();
                  }}
                />
              )}
            </div>
          )}
        </MainCard>
      )}
      {tab === "stock" && (
        <WorkspaceRegister
          title="Stock registers"
          description="Review stock by item, location and owner."
          registers={registers}
          embedded
        />
      )}
      {tab === "trace" && (
        <Trace key={branchRevision} branchRevision={branchRevision} />
      )}
      {tab === "operations" && (
        <>
          {setupError && (
            <p role="alert" className="text-sm text-destructive">
              {setupError}
            </p>
          )}
          {setup && !setup.sites.length && (
            <MainCard component="section" withContent={false} className={panel}>
              <h2 className="flex items-center gap-2 font-semibold">
                <PackageOpen size={18} /> No warehouse sites in this branch
              </h2>
              {setup.writable && (
                <Button
                  type="button"
                  variant="link"
                  className="px-0"
                  onClick={() => switchTab("setup")}
                >
                  Set up a warehouse
                </Button>
              )}
            </MainCard>
          )}
          {creating && setup && (
            <MainCard
              component="section"
              withContent={false}
              className={panel}
              aria-label="New warehouse work order"
            >
              <h2 className="mb-4 text-base font-semibold">New work order</h2>
              <NewWork
                setup={setup}
                onSave={saved}
                onClose={() => setCreating(false)}
              />
            </MainCard>
          )}
          {loadingWork && <p role="status">Loading work order…</p>}
          {work && (
            <WorkDetail
              key={work.id}
              work={work}
              writable={Boolean(setup?.writable)}
              onSave={saved}
              onClose={() => setWork(null)}
            />
          )}
          <MainCard
            component="section"
            withContent={false}
            className={panel}
            aria-label="Warehouse register"
          >
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
              <ClipboardList size={18} /> Work orders
            </h2>
            <form
              onSubmit={search}
              className="mb-3 flex flex-wrap items-end gap-2"
            >
              <SearchInput
                ariaLabel="Search by reference or client"
                placeholder="Search by reference or client"
                value={searchValue}
                onChange={setSearchValue}
                size="small"
                style={{ minWidth: 240 }}
              />
              <Field label="Work type">
                <Select
                  value={filter.kind}
                  onChange={(value) => updateFilter("kind", value)}
                  placeholder="All types"
                  options={Object.entries(kinds).map(([id, name]) => ({
                    id,
                    name,
                  }))}
                />
              </Field>
              <Field label="Status">
                <Select
                  value={filter.status}
                  onChange={(value) => updateFilter("status", value)}
                  placeholder="All statuses"
                  options={workStatuses.map((id) => ({ id, name: labels[id] }))}
                />
              </Field>
              <Button type="submit" variant="outline">
                Search
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-label="Refresh work orders"
                onClick={refresh}
              >
                <RefreshCw />
              </Button>
            </form>
            {error && (
              <p role="alert" className="mb-2 text-sm text-destructive">
                {error}
              </p>
            )}
            {!result && !error && <p role="status">Loading work orders…</p>}
            {result && !result.count && (
              <p className="text-sm text-muted-foreground">
                No matching work orders.
              </p>
            )}
            {result && result.count > 0 && (
              <>
                <Table
                  columns={[
                    "Reference",
                    "Type",
                    "Warehouse",
                    "Stock owner",
                    "Planned",
                    "Status",
                  ]}
                >
                  {result.results.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Button
                          size="sm"
                          type="button"
                          variant="link"
                          className="px-0"
                          disabled={loadingWork}
                          onClick={() => void open(row)}
                        >
                          {row.reference}
                        </Button>
                      </TableCell>
                      <TableCell>{kinds[row.kind]}</TableCell>
                      <TableCell>{row.site_name}</TableCell>
                      <TableCell>{row.client}</TableCell>
                      <TableCell>{row.planned_date || "—"}</TableCell>
                      <TableCell>
                        <StatusBadge
                          status={row.status}
                          label={labels[row.status]}
                          tone={
                            row.status === "CLOSED"
                              ? "success"
                              : row.status === "CANCELLED"
                                ? "neutral"
                                : "information"
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
                <Pager page={page} result={result} setPage={setPage} />
              </>
            )}
          </MainCard>
        </>
      )}
    </main>
  );
}
