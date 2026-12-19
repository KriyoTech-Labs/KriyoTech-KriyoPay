"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput, SelectField, TextField } from "@/mantis";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import { apiFetch } from "@/lib/api";

export const kinds = {
  INBOUND: "Inbound ASN",
  OUTBOUND: "Outbound order",
  RETURN: "Return authorization",
  COUNT: "Cycle count",
  TRANSFER: "Bin transfer",
} as const;
export type Kind = keyof typeof kinds;
export const labels: Record<string, string> = {
  OPEN: "Open",
  RECEIVED: "Received",
  PICKED: "Picked",
  PACKED: "Packed",
  STAGED: "Staged",
  COUNTED: "Counted",
  CLOSED: "Complete",
  CANCELLED: "Cancelled",
  receive: "Receive stock",
  putaway: "Confirm putaway",
  pick: "Confirm picking",
  pack: "Confirm packing",
  stage: "Move to staging",
  dispatch: "Confirm dispatch",
  inspect: "Record inspection",
  count: "Record physical count",
  approve: "Approve count",
  cancel: "Cancel work order",
  transfer: "Confirm bin transfer",
};
const locationNames: Record<string, string> = {
  WAREHOUSE: "Warehouse site",
  ZONE: "Zone",
  BIN: "Storage bin",
  RECEIVING: "Receiving dock",
  PACKING: "Packing station",
  STAGING: "Dispatch staging",
  QUARANTINE: "Quarantine",
};
type Option = { id: string; name: string; code?: string; branch_id?: string };
type Item = Option & {
  track_serial_numbers: boolean;
  track_batch_numbers: boolean;
  expiry_tracking: boolean;
};
export type Setup = {
  branches: Option[];
  sites: Option[];
  clients: Option[];
  items: Item[];
  locations: (Option & {
    location_type: string;
    parent_id: string | null;
    max_capacity: string | number | null;
  })[];
  writable: boolean;
};
export type WorkLine = {
  id: string;
  sku: string;
  name: string;
  quantity: string;
  actual: string | null;
  batch: string;
  expiry: string | null;
  serials: string[];
  bin: string | null;
  bin_code: string;
  destination_code: string;
  suggested_bin: string | null;
  suggested_bin_code: string;
  disposition: string;
  inspection_note: string;
};
export type WorkRow = {
  id: string;
  reference: string;
  site_name: string;
  site: string;
  client: string;
  kind: Kind;
  status: string;
  actions: string[];
  planned_date: string | null;
};
export type Work = WorkRow & {
  lines: WorkLine[];
  notes: string;
  placements: Option[];
  package_count: number | null;
  dispatch_reference: string;
  history: {
    action: string;
    created_at: string;
    actor__username: string | null;
  }[];
};
export type Page<T> = {
  results: T[];
  count: number;
  next: string | null;
  previous: string | null;
};

function firstError(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value.map(firstError).filter(Boolean).join(" ");
  if (value && typeof value === "object")
    return Object.entries(value)
      .map(([field, message]) => {
        const detail = firstError(message);
        return (
          detail &&
          (["detail", "error", "non_field_errors"].includes(field)
            ? detail
            : field.replaceAll("_", " ") + " — " + detail)
        );
      })
      .filter(Boolean)
      .join(" ");
  return "";
}

export async function warehouseRequest<T>(
  path: string,
  data?: object,
  method = "POST",
): Promise<T> {
  const response = await apiFetch(
    "/warehouse/" + path,
    data ? { method, body: JSON.stringify(data) } : { cache: "no-store" },
  );
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(firstError(body) || "Warehouse request failed. Try again.");
  return body as T;
}

export const fieldsStyle = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const content = Children.toArray(children);
  if (
    content.some(
      (child) =>
        isValidElement(child) && (child.type === Select || child.type === Edit),
    )
  ) {
    return (
      <div className="min-w-0">
        {content.map((child, index) =>
          isValidElement(child) &&
          (child.type === Select || child.type === Edit)
            ? cloneElement(child as ReactElement<{ label?: string }>, {
                label,
                key: child.key ?? index,
              })
            : child,
        )}
      </div>
    );
  }
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  required,
  label = placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder: string;
  required?: boolean;
  label?: string;
}) {
  return (
    <SelectField
      name={label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
      label={label}
      value={value}
      onChange={(event) => onChange((event.target as HTMLSelectElement).value)}
      options={[
        { value: "", label: placeholder },
        ...options.map((option) => ({
          value: option.id,
          label: (option.code ? option.code + " · " : "") + option.name,
        })),
      ]}
      required={required}
      native
      size="small"
    />
  );
}

function Edit({
  values,
  name,
  onChange,
  type = "text",
  required = false,
  min,
  step,
  maxLength,
  label = name,
}: {
  values: Record<string, string>;
  name: string;
  onChange: (name: string, value: string) => void;
  type?: "text" | "date" | "number";
  required?: boolean;
  min?: string;
  step?: string;
  maxLength?: number;
  label?: string;
}) {
  return (
    <TextField
      name={name}
      label={label}
      type={type}
      size="small"
      value={values[name] || ""}
      onChange={(event) => onChange(name, event.target.value)}
      required={required}
      min={min}
      step={step}
      inputProps={{ maxLength }}
    />
  );
}

function serials(value: string) {
  return value
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}
function clean(values: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== ""),
  );
}
function formError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The warehouse request failed.";
}

type EntryLine = Record<string, string> & { key: string };
const newLine = (): EntryLine => ({ key: crypto.randomUUID(), quantity: "1" });
type StockChoice = {
  id: string;
  bin: string;
  code: string;
  quantity: string;
  batch: string;
  expiry: string | null;
  serial: string;
};

function StockChoices({
  site,
  item,
  client,
  onSelect,
}: {
  site: string;
  item: string;
  client: string;
  onSelect: (choice: StockChoice) => void;
}) {
  const [available, setAvailable] = useState<{
    stock: StockChoice[];
    truncated: boolean;
  } | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    warehouseRequest<{ stock: StockChoice[]; truncated: boolean }>(
      "availability?" + new URLSearchParams({ site, item, client }),
    )
      .then((result) => {
        if (active) setAvailable(result);
      })
      .catch((error) => {
        if (active) setError(formError(error));
      });
    return () => {
      active = false;
    };
  }, [site, item, client]);

  return (
    <Field label="Available stock">
      <Select
        value={value}
        placeholder={
          available?.stock.length
            ? "Choose stock to fill the line"
            : "No stock choices loaded"
        }
        options={(available?.stock || []).map((row) => ({
          id: row.id,
          code: row.code,
          name: [
            row.batch,
            row.serial,
            row.expiry,
            row.quantity.replace(/\.0+$/, "") + " available",
          ]
            .filter(Boolean)
            .join(" · "),
        }))}
        onChange={(id) => {
          const row = available?.stock.find((option) => option.id === id);
          setValue(id);
          if (row) onSelect(row);
        }}
      />
      {error ? (
        <span className="text-xs font-normal text-destructive">{error}</span>
      ) : (
        available?.truncated && (
          <span className="text-xs font-normal text-muted-foreground">
            Showing the first 100 stock choices. Use Traceability to find
            another lot or serial.
          </span>
        )
      )}
    </Field>
  );
}

export function NewWork({
  setup,
  onSave,
  onClose,
}: {
  setup: Setup;
  onSave: (work: Work) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>("INBOUND");
  const [values, setValues] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<EntryLine[]>(() => [newLine()]);
  const [siteSetup, setSiteSetup] = useState<Setup | null>(null);
  const [itemSearch, setItemSearch] = useState("");
  const [savedItems, setSavedItems] = useState<Item[]>([]);
  const [shipments, setShipments] = useState<WorkRow[]>([]);
  const [shipmentSearch, setShipmentSearch] = useState("");
  const [shipment, setShipment] = useState<Work | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function change(name: string, value: string) {
    if (name === "site") {
      setSiteSetup(null);
      setSavedItems([]);
      setValues((current) => ({
        reference: current.reference || "",
        notes: current.notes || "",
        planned_date: current.planned_date || "",
        site: value,
      }));
      setLines([newLine()]);
      setShipment(null);
      return;
    }
    if (name === "client") {
      setShipment(null);
      if (kind === "RETURN") setLines([newLine()]);
    }
    setValues((current) => ({ ...current, [name]: value }));
  }

  useEffect(() => {
    if (!values.site) return;
    let active = true;
    const timer = window.setTimeout(
      () => {
        warehouseRequest<Setup>(
          "setup?" +
            new URLSearchParams({ site: values.site, search: itemSearch }),
        )
          .then((result) => {
            if (active) setSiteSetup(result);
          })
          .catch((error) => {
            if (active) setError(formError(error));
          });
      },
      itemSearch ? 220 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [values.site, itemSearch]);

  useEffect(() => {
    if (kind !== "RETURN" || !values.site) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({
        kind: "OUTBOUND",
        status: "CLOSED",
        client: values.client || "",
        search: shipmentSearch,
      });
      warehouseRequest<Page<WorkRow>>("work?" + query)
        .then((page) => {
          if (active) setShipments(page.results);
        })
        .catch((error) => {
          if (active) setError(formError(error));
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [kind, values.site, values.client, shipmentSearch]);

  const locations = siteSetup?.locations || [];
  const area = (type: string) =>
    locations.filter((location) => location.location_type === type);
  const itemOptions = [
    ...new Map(
      [...(siteSetup?.items || []), ...savedItems].map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ];
  const shipmentOptions = [
    ...new Map(
      [...shipments, ...(shipment ? [shipment] : [])].map((row) => [
        row.id,
        row,
      ]),
    ).values(),
  ];
  function changeLine(key: string, name: string, value: string) {
    if (name === "item") {
      const item = itemOptions.find((entry) => entry.id === value);
      if (item)
        setSavedItems((items) => [
          ...items.filter((entry) => entry.id !== value),
          item,
        ]);
    }
    setLines((current) =>
      current.map((line) =>
        line.key === key ? { ...line, [name]: value } : line,
      ),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        ...clean(values),
        kind,
        lines: lines.map(({ key: _key, serials: numbers, ...line }) => ({
          ...clean(line),
          quantity: kind === "COUNT" ? "0" : line.quantity,
          serials: serials(numbers || ""),
        })),
      };
      onSave(await warehouseRequest<Work>("work", payload));
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className={fieldsStyle}>
        <Field label="Work type">
          <Select
            value={kind}
            options={Object.entries(kinds).map(([id, name]) => ({ id, name }))}
            onChange={(value) => {
              if (value) {
                setKind(value as Kind);
                setLines([newLine()]);
                setShipment(null);
              }
            }}
            required
            placeholder="Choose work type"
          />
        </Field>
        <Field label="Warehouse site">
          <Select
            value={values.site || ""}
            onChange={(value) => change("site", value)}
            options={setup.sites}
            placeholder="Choose warehouse"
            required
          />
        </Field>
        <Field label="Stock owner">
          <Select
            value={values.client || ""}
            onChange={(value) => change("client", value)}
            options={siteSetup?.clients || []}
            placeholder="Company stock"
          />
        </Field>
        <Field label="Reference">
          <Edit
            values={values}
            name="reference"
            onChange={change}
            required
            maxLength={80}
          />
        </Field>
        <Field label="Planned date">
          <Edit
            values={values}
            name="planned_date"
            onChange={change}
            type="date"
          />
        </Field>
        {kind === "INBOUND" || kind === "RETURN" ? (
          <Field
            label={kind === "RETURN" ? "Quarantine area" : "Receiving dock"}
          >
            <Select
              value={values.receiving || ""}
              onChange={(value) => change("receiving", value)}
              options={area(kind === "RETURN" ? "QUARANTINE" : "RECEIVING")}
              placeholder="Choose receiving location"
              required
            />
          </Field>
        ) : null}
        {kind === "OUTBOUND" && (
          <>
            <Field label="Packing station">
              <Select
                value={values.packing || ""}
                onChange={(value) => change("packing", value)}
                options={area("PACKING")}
                placeholder="Choose station"
                required
              />
            </Field>
            <Field label="Dispatch staging">
              <Select
                value={values.staging || ""}
                onChange={(value) => change("staging", value)}
                options={area("STAGING")}
                placeholder="Choose staging area"
                required
              />
            </Field>
          </>
        )}
        <Field label="Notes">
          <Edit
            values={values}
            name="notes"
            onChange={change}
            maxLength={2000}
          />
        </Field>
        {kind !== "RETURN" && values.site && (
          <SearchInput
            ariaLabel="Find an item by code or name"
            placeholder="Find an item by code or name"
            value={itemSearch}
            onChange={setItemSearch}
            size="small"
          />
        )}
        {kind === "RETURN" && values.site && (
          <>
            <SearchInput
              ariaLabel="Find a dispatched order"
              placeholder="Find a dispatched order"
              value={shipmentSearch}
              onChange={setShipmentSearch}
              size="small"
            />
            <Field label="Dispatched order">
              <Select
                value={shipment?.id || ""}
                options={shipmentOptions.map((row) => ({
                  id: row.id,
                  name: row.reference,
                }))}
                placeholder="Choose dispatched order"
                required
                onChange={async (id) => {
                  setShipment(null);
                  setLines([newLine()]);
                  if (!id) return;
                  setBusy(true);
                  try {
                    setShipment(await warehouseRequest<Work>("work/" + id));
                  } catch (error) {
                    setError(formError(error));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </Field>
          </>
        )}
      </div>
      {lines.map((line, index) => {
        const update = (name: string, value: string) =>
          changeLine(line.key, name, value);
        const item = itemOptions.find((item) => item.id === line.item);
        const returned = shipment?.lines.find(
          (source) => source.id === line.origin_line,
        );
        return (
          <fieldset key={line.key} className="min-w-0 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              Item {index + 1}
            </legend>
            <div className={fieldsStyle}>
              {kind === "RETURN" ? (
                <Field label="Dispatched item">
                  <Select
                    value={line.origin_line || ""}
                    onChange={(value) => update("origin_line", value)}
                    options={(shipment?.lines || []).map((row) => ({
                      id: row.id,
                      name: row.name + " (" + row.quantity + ")",
                      code: row.sku,
                    }))}
                    placeholder="Choose shipped item"
                    required
                  />
                </Field>
              ) : (
                <Field label="Item">
                  <Select
                    value={line.item || ""}
                    onChange={(value) => update("item", value)}
                    options={itemOptions}
                    placeholder="Choose item"
                    required
                  />
                </Field>
              )}
              {kind !== "COUNT" && (
                <Field label="Quantity">
                  <Edit
                    values={line}
                    name="quantity"
                    onChange={update}
                    type="number"
                    min="0.000001"
                    step="0.000001"
                    required
                  />
                </Field>
              )}
              {(kind === "OUTBOUND" || kind === "TRANSFER") &&
                values.site &&
                line.item && (
                  <StockChoices
                    key={[values.site, values.client, line.item].join("/")}
                    site={values.site}
                    item={line.item}
                    client={values.client || ""}
                    onSelect={(stock) =>
                      setLines((rows) =>
                        rows.map((row) =>
                          row.key === line.key
                            ? {
                                ...row,
                                bin: stock.bin,
                                batch: stock.batch,
                                expiry: stock.expiry || "",
                                serials: stock.serial,
                                quantity: stock.serial ? "1" : row.quantity,
                              }
                            : row,
                        ),
                      )
                    }
                  />
                )}
              <Field
                label={
                  kind === "INBOUND" || kind === "RETURN"
                    ? "Putaway bin"
                    : "Storage bin"
                }
              >
                <Select
                  value={line.bin || ""}
                  onChange={(value) => update("bin", value)}
                  options={area("BIN")}
                  placeholder={
                    kind === "INBOUND" || kind === "RETURN"
                      ? "Suggest a bin automatically"
                      : "Choose bin"
                  }
                  required={
                    kind === "COUNT" ||
                    kind === "OUTBOUND" ||
                    kind === "TRANSFER"
                  }
                />
              </Field>
              {kind === "TRANSFER" && (
                <Field label="Destination bin">
                  <Select
                    value={line.destination_bin || ""}
                    onChange={(value) => update("destination_bin", value)}
                    options={area("BIN").filter(
                      (location) => location.id !== line.bin,
                    )}
                    placeholder="Choose destination"
                    required
                  />
                </Field>
              )}
              {kind === "INBOUND" && (
                <Field label="Unit cost">
                  <Edit
                    values={line}
                    name="unit_cost"
                    onChange={update}
                    type="number"
                    min="0"
                    step="0.01"
                  />
                </Field>
              )}
              {kind !== "RETURN" && (
                <>
                  <Field label="Batch">
                    <Edit
                      values={line}
                      name="batch"
                      onChange={update}
                      required={item?.track_batch_numbers}
                      maxLength={100}
                    />
                  </Field>
                  <Field label="Expiry">
                    <Edit
                      values={line}
                      name="expiry"
                      onChange={update}
                      type="date"
                      required={item?.expiry_tracking}
                    />
                  </Field>
                </>
              )}
              <Field label="Serial numbers, comma separated">
                <Edit
                  values={line}
                  name="serials"
                  onChange={update}
                  required={
                    kind !== "INBOUND" &&
                    Boolean(
                      item?.track_serial_numbers || returned?.serials.length,
                    )
                  }
                />
              </Field>
            </div>
            {returned?.serials.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Dispatched serials {returned.serials.join(", ")}
              </p>
            ) : null}
            {lines.length > 1 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="mt-2"
                onClick={() =>
                  setLines((current) =>
                    current.filter((row) => row.key !== line.key),
                  )
                }
              >
                <Trash2 /> Remove item {index + 1}
              </Button>
            )}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={lines.length >= 100}
          onClick={() => setLines((rows) => [...rows, newLine()])}
        >
          <Plus /> Add item
        </Button>
        <Button type="submit" disabled={busy || !siteSetup}>
          {busy ? "Saving…" : "Create work order"}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          Close
        </Button>
      </div>
    </form>
  );
}

export function WorkStep({
  work,
  action,
  onSave,
  onClose,
}: {
  work: Work;
  action: string;
  onSave: (work: Work) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<
    Record<string, Record<string, string>>
  >({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const receive = action === "receive";
  const count = action === "count";
  const inspect = action === "inspect";
  const putaway = action === "putaway";
  const visibleLines =
    inspect || putaway
      ? work.lines.filter(
          (line) =>
            line.actual &&
            !/^0(?:\.0+)?$/.test(line.actual) &&
            !["RESTOCK", "SCRAP"].includes(line.disposition),
        )
      : work.lines;
  const change = (name: string, value: string) =>
    setValues((current) => ({ ...current, [name]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const lines =
        receive || count || inspect || putaway
          ? visibleLines.map((line) => {
              const input = changes[line.id] || {};
              return {
                id: line.id,
                ...clean(input),
                ...(receive
                  ? {
                      quantity: input.quantity || line.quantity,
                      serials: serials(input.serials ?? line.serials.join(",")),
                    }
                  : {}),
                ...(inspect || putaway
                  ? {
                      disposition:
                        input.disposition || (putaway ? "RESTOCK" : undefined),
                      bin: (input.bin ?? line.suggested_bin) || undefined,
                    }
                  : {}),
              };
            })
          : undefined;
      onSave(
        await warehouseRequest<Work>("work/" + work.id, {
          action,
          ...clean(values),
          lines,
        }),
      );
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border bg-background p-3"
    >
      <h3 className="text-sm font-semibold">{labels[action]}</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {action === "pack" && (
        <Field label="Packed parcels">
          <Edit
            values={values}
            name="package_count"
            onChange={change}
            type="number"
            min="1"
            step="1"
            required
          />
        </Field>
      )}
      {action === "dispatch" && (
        <Field label="Shipment, carrier, or waybill reference">
          <Edit
            values={values}
            name="dispatch_reference"
            onChange={change}
            maxLength={100}
            required
          />
        </Field>
      )}
      {action === "cancel" && (
        <p className="text-sm text-muted-foreground">
          Confirm cancellation. Picked stock will return to its original bin.
        </p>
      )}
      {(receive || count || inspect || putaway) &&
        visibleLines.map((line) => {
          const input = changes[line.id] || {};
          const update = (name: string, value: string) =>
            setChanges((current) => ({
              ...current,
              [line.id]: { ...current[line.id], [name]: value },
            }));
          return (
            <fieldset className="min-w-0 rounded-md border p-3" key={line.id}>
              <legend className="px-1 text-sm">
                {line.sku} · {line.name}
              </legend>
              <div className={fieldsStyle}>
                {(receive || count) && (
                  <Field
                    label={receive ? "Received quantity" : "Physical quantity"}
                  >
                    <Edit
                      values={{
                        quantity: receive ? line.quantity : "",
                        ...input,
                      }}
                      name="quantity"
                      onChange={update}
                      type="number"
                      min="0"
                      step="0.000001"
                      required
                    />
                  </Field>
                )}
                {receive && (
                  <Field label="Received serials, comma separated">
                    <Edit
                      values={{ serials: line.serials.join(", "), ...input }}
                      name="serials"
                      onChange={update}
                    />
                  </Field>
                )}
                {(inspect || putaway) && (
                  <>
                    <Field label="Disposition">
                      <Select
                        value={input.disposition || (putaway ? "RESTOCK" : "")}
                        onChange={(value) => update("disposition", value)}
                        options={[
                          { id: "RESTOCK", name: "Move to available stock" },
                          { id: "QUARANTINE", name: "Hold in quarantine" },
                          { id: "SCRAP", name: "Write off" },
                        ]}
                        placeholder="Choose disposition"
                        required
                      />
                    </Field>
                    <Field label="Putaway bin">
                      <Select
                        value={
                          input.bin ?? line.bin ?? line.suggested_bin ?? ""
                        }
                        onChange={(value) => update("bin", value)}
                        options={work.placements}
                        placeholder="Suggest a bin automatically"
                      />
                      {line.suggested_bin_code && (
                        <span className="text-xs font-normal text-muted-foreground">
                          Suggested bin {line.suggested_bin_code}
                        </span>
                      )}
                    </Field>
                  </>
                )}
                <Field
                  label={
                    inspect || putaway ? "Inspection note" : "Discrepancy note"
                  }
                >
                  <Edit
                    values={input}
                    name="note"
                    onChange={update}
                    maxLength={300}
                    required={
                      inspect ||
                      (putaway &&
                        Boolean(
                          input.disposition && input.disposition !== "RESTOCK",
                        ))
                    }
                  />
                </Field>
              </div>
            </fieldset>
          );
        })}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant={action === "cancel" ? "destructive" : "default"}
          disabled={busy}
        >
          {busy ? "Saving…" : labels[action]}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
          Back
        </Button>
      </div>
    </form>
  );
}

export function SetupForm({
  setup,
  onSave,
}: {
  setup: Setup;
  onSave: () => void;
}) {
  const [type, setType] = useState("WAREHOUSE");
  const [data, setData] = useState<Record<string, string>>({
    branch: setup.branches.length === 1 ? setup.branches[0].id : "",
  });
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const change = (name: string, value: string) =>
    setData((current) => ({
      ...current,
      [name]: value,
      ...(name === "branch" ? { parent: "" } : {}),
    }));
  const parent = setup.locations.filter(
    (location) =>
      location.branch_id === data.branch &&
      (location.location_type === "WAREHOUSE" ||
        (type !== "ZONE" && location.location_type === "ZONE")),
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const core = { branch: data.branch, name: data.name, code: data.code };
      const payload =
        type === "ITEM"
          ? { ...core, base_unit: data.base_unit || "PCS", ...flags }
          : {
              ...core,
              location_type: type,
              ...clean({
                parent: data.parent || "",
                max_capacity: data.max_capacity || "",
              }),
            };
      await warehouseRequest("setup", payload);
      setData((current) => ({
        branch: current.branch,
        parent: current.parent,
      }));
      onSave();
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className={fieldsStyle}>
        <Field label="Record type">
          <Select
            value={type}
            onChange={(value) => {
              if (value) setType(value);
            }}
            required
            placeholder="Choose type"
            options={[
              ...Object.entries(locationNames).map(([id, name]) => ({
                id,
                name,
              })),
              { id: "ITEM", name: "Item" },
            ]}
          />
        </Field>
        <Field label="Branch">
          <Select
            value={data.branch || ""}
            onChange={(value) => change("branch", value)}
            options={setup.branches}
            required
            placeholder="Choose branch"
          />
        </Field>
        <Field label="Code">
          <Edit
            values={data}
            name="code"
            onChange={change}
            maxLength={30}
            required
          />
        </Field>
        <Field label="Name">
          <Edit
            values={data}
            name="name"
            onChange={change}
            maxLength={100}
            required
          />
        </Field>
        {type !== "WAREHOUSE" && type !== "ITEM" && (
          <Field label="Parent location">
            <Select
              value={data.parent || ""}
              options={parent}
              onChange={(value) => change("parent", value)}
              required
              placeholder="Choose site or zone"
            />
          </Field>
        )}
        {type !== "WAREHOUSE" && type !== "ZONE" && type !== "ITEM" && (
          <Field label="Capacity in stock units">
            <Edit
              values={data}
              name="max_capacity"
              onChange={change}
              type="number"
              min="0"
              step="0.01"
            />
          </Field>
        )}
        {type === "ITEM" && (
          <Field label="Base unit">
            <Select
              value={data.base_unit || "PCS"}
              onChange={(value) => change("base_unit", value)}
              options={Object.entries({
                PCS: "Pieces",
                LTR: "Litres",
                KG: "Kilograms",
                MTR: "Metres",
                SET: "Sets",
                BOX: "Boxes",
                ROLL: "Rolls",
              }).map(([id, name]) => ({ id, name }))}
              placeholder="Choose unit"
              required
            />
          </Field>
        )}
      </div>
      {type === "ITEM" && (
        <div className="flex flex-wrap gap-4">
          {Object.entries({
            track_batch_numbers: "Track batches",
            track_serial_numbers: "Track serials",
            expiry_tracking: "Track expiry",
          }).map(([id, label]) => (
            <FormControlLabel
              key={id}
              control={
                <Checkbox
                  size="small"
                  checked={Boolean(flags[id])}
                  onChange={(event) =>
                    setFlags((current) => ({
                      ...current,
                      [id]: event.target.checked,
                    }))
                  }
                />
              }
              label={label}
            />
          ))}
        </div>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Create " + (type === "ITEM" ? "item" : "location")}
      </Button>
    </form>
  );
}

export function LocationForm({
  setup,
  onSave,
}: {
  setup: Setup;
  onSave: () => void;
}) {
  const [data, setData] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (name: string, value: string) =>
    setData((current) => ({ ...current, [name]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await warehouseRequest(
        "setup",
        {
          location: data.location,
          name: data.name,
          max_capacity: data.capacity || null,
        },
        "PATCH",
      );
      onSave();
    } catch (error) {
      setError(formError(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3 border-t pt-4" onSubmit={submit}>
      <h3 className="text-sm font-semibold">Edit a location</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className={fieldsStyle}>
        <Field label="Existing location">
          <Select
            value={data.location || ""}
            options={setup.locations}
            required
            placeholder="Choose location"
            onChange={(id) => {
              const location = setup.locations.find((row) => row.id === id);
              setData({
                location: id,
                name: location?.name || "",
                capacity:
                  location?.max_capacity == null
                    ? ""
                    : String(location.max_capacity),
              });
            }}
          />
        </Field>
        <Field label="Location name">
          <Edit
            values={data}
            name="name"
            onChange={update}
            required
            maxLength={100}
          />
        </Field>
        <Field label="Capacity in stock units">
          <Edit
            values={data}
            name="capacity"
            onChange={update}
            type="number"
            min="0"
            step="0.01"
          />
        </Field>
      </div>
      <Button type="submit" disabled={busy || !data.location} variant="outline">
        {busy ? "Saving…" : "Save location"}
      </Button>
    </form>
  );
}
