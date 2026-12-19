"use client";
import { useLanguage } from "@/components/language-provider";
import { GridDensityControl } from "@/components/grid-density-control";

import { useMemo, useRef, type ReactNode } from "react";
import { type GridColDef, type GridSortModel } from "@mui/x-data-grid";
import { LocalizedDataGrid } from "@/components/localized-data-grid";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useGridPreferences } from "@/components/grid-preferences";
import { GridNoRows, GridNoResults } from "@/components/grid-overlays";
import { QuickDetails } from "@/components/quick-details";

type Row = { id: string; record: Record<string, unknown> };
export function RecordDataGrid({
  rows,
  columns,
  onOpenRecord,
  openRecordLabel = "Open workflow",
  labels,
  numericColumns = [],
  serverSort,
  loadedPage = false,
  renderValue,
  format = (value) =>
    value == null
      ? "—"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value),
}: {
  rows: Record<string, unknown>[];
  columns: string[];
  format?: (value: unknown, field: string) => string;
  onOpenRecord?: (id: string) => void;
  labels?: Readonly<Record<string, string>>;
  numericColumns?: readonly string[];
  renderValue?: (value: unknown, field: string) => ReactNode;
  openRecordLabel?: string;
  serverSort?: {
    model: GridSortModel;
    onChange: (model: GridSortModel) => void;
  };
  loadedPage?: boolean;
}) {
  const { t } = useLanguage();
  const formatter = useRef(format);
  formatter.current = format;
  const renderer = useRef(renderValue);
  renderer.current = renderValue;
  const openRecord = useRef(onOpenRecord);
  openRecord.current = onOpenRecord;
  const hasOpenRecord = Boolean(onOpenRecord);
  const canSort = !loadedPage || Boolean(serverSort);
  const signature = columns.join("\u0000");
  const numericSignature = numericColumns.join("\u0000");
  const labelSignature = JSON.stringify(labels || {});
  const { ready: _ready, ...preferences } = useGridPreferences(signature);
  const gridColumns = useMemo<GridColDef<Row>[]>(() => {
    const fields = signature.split("\u0000").filter(Boolean);
    const names: Record<string, string> = JSON.parse(labelSignature);
    const numeric = new Set(numericSignature.split("\u0000"));
    const label = (field: string) =>
      names[field] ? t(names[field]) : field.replaceAll("_", " ");
    return [
      ...fields.map((field): GridColDef<Row> => ({
        field,
        headerName: label(field),
        minWidth: 135,
        flex: 1,
        align: numeric.has(field) ? "right" : "left",
        headerAlign: numeric.has(field) ? "right" : "left",
        sortable: canSort,
        valueGetter: (_: unknown, row: Row) =>
          typeof row.record[field] === "number"
            ? row.record[field]
            : formatter.current(row.record[field], field),
        valueFormatter: (value: unknown) =>
          typeof value === "number"
            ? formatter.current(value, field)
            : String(value ?? "—"),
        renderCell: ({ row, formattedValue }) =>
          renderer.current?.(row.record[field], field) ?? formattedValue,
      })),
      {
        field: "recordDetails",
        headerName: t("Details"),
        width: hasOpenRecord ? 230 : 110,
        sortable: false,
        filterable: false,
        disableExport: true,
        renderCell: ({ row, hasFocus }) => (
          <>
            <QuickDetails
              title={t("Record details")}
              tabIndex={hasFocus ? 0 : -1}
              fields={Object.fromEntries(
                fields.map((field) => [
                  label(field),
                  formatter.current(row.record[field], field),
                ]),
              )}
            />
            {openRecord.current && (
              <Button
                size="small"
                tabIndex={hasFocus ? 0 : -1}
                onClick={() => openRecord.current?.(row.id)}
              >
                {t(openRecordLabel)}
              </Button>
            )}
          </>
        ),
      },
    ];
  }, [
    signature,
    numericSignature,
    labelSignature,
    hasOpenRecord,
    openRecordLabel,
    canSort,
    t,
  ]);
  const data = useMemo(
    () =>
      rows.map((record, index) => ({ id: String(record.id ?? index), record })),
    [rows],
  );
  return (
    <Box
      sx={{
        height: 540,
        width: "100%",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <GridDensityControl
        value={preferences.density}
        onChange={preferences.onDensityChange}
      />
      <LocalizedDataGrid
        {...preferences}
        rows={data}
        columns={gridColumns}
        showToolbar={!serverSort && !loadedPage}
        disableRowSelectionOnClick
        slots={{ noRowsOverlay: GridNoRows, noResultsOverlay: GridNoResults }}
        {...(loadedPage || serverSort
          ? {
              paginationModel: { page: 0, pageSize: 50 },
              hideFooter: true,
              disableColumnFilter: true,
            }
          : {})}
        {...(serverSort
          ? {
              sortingMode: "server" as const,
              sortModel: serverSort.model,
              onSortModelChange: serverSort.onChange,
            }
          : loadedPage
            ? { sortModel: [] }
            : {})}
        slotProps={{
          toolbar: {
            csvOptions: { disableToolbarButton: true },
            printOptions: { disableToolbarButton: true },
          },
        }}
        pageSizeOptions={[10, 25, 50]}
        initialState={{
          pagination: { paginationModel: { page: 0, pageSize: 10 } },
        }}
        localeText={{ noRowsLabel: t("No records yet") }}
        sx={{ flex: 1, minHeight: 0, border: 0, fontSize: 12 }}
      />
    </Box>
  );
}
