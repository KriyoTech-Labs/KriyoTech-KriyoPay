"use client";

import { useState, useEffect, useMemo, type ReactNode } from "react";
import { forwardRef } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TablePagination,
  Checkbox,
  IconButton,
  Tooltip,
  Paper,
  Box,
  Typography,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

const EMPTY_SELECTION = new Set<string>();

function sameSelection(left: Set<string>, right: Set<string>) {
  return left.size === right.size && [...left].every((id) => right.has(id));
}

export interface DataTableColumn<T> {
  id: string;
  label: string;
  minWidth?: number;
  align?: "left" | "center" | "right" | "inherit" | "justify";
  sortable?: boolean;
  render?: (row: T, index: number) => ReactNode;
  format?: (value: unknown) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  loading?: boolean;
  loadingRows?: number;
  selectable?: boolean;
  selected?: Set<string>;
  onSelectionChange?: (selected: Set<string>) => void;
  getRowId: (row: T) => string;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
    pageSizeOptions?: number[];
  };
  emptyMessage?: ReactNode;
  emptyAction?: ReactNode;
  stickyHeader?: boolean;
  stickyFirstColumn?: boolean;
  sx?: SxProps<Theme>;
  rowSx?: (row: T, index: number) => SxProps<Theme>;
  onRowClick?: (row: T, event: React.MouseEvent<HTMLTableRowElement>) => void;
  serverSort?: { column: string; direction: "asc" | "desc"; onChange: (column: string, direction: "asc" | "desc") => void };
}

export const DataTable = forwardRef<HTMLTableElement, DataTableProps<any>>(
  function DataTable(
    {
      columns,
      rows,
      loading = false,
      loadingRows = 5,
      selectable = false,
      selected = EMPTY_SELECTION,
      onSelectionChange,
      getRowId,
      pagination,
      emptyMessage = "No data available",
      emptyAction,
      stickyHeader = true,
      stickyFirstColumn = false,
      sx,
      rowSx,
    onRowClick,
    serverSort,
    },
    ref,
  ) {
    const [localOrder, setOrder] = useState<"asc" | "desc">("asc");
    const [localOrderBy, setOrderBy] = useState<string>(columns[0]?.id || "");
    const order = serverSort?.direction ?? localOrder;
    const orderBy = serverSort?.column ?? localOrderBy;
    const [selectedRows, setSelectedRows] = useState<Set<string>>(selected);

    useEffect(() => {
      setSelectedRows((current) =>
        sameSelection(current, selected) ? current : new Set(selected),
      );
    }, [selected]);

    const handleRequestSort = (property: string) => {
      const isAsc = orderBy === property && order === "asc";
      if (serverSort) {
        serverSort.onChange(property, isAsc ? "desc" : "asc");
        return;
      }
      setOrder(isAsc ? "desc" : "asc");
      setOrderBy(property);
    };

    const handleSelectAllClick = (
      event: React.ChangeEvent<HTMLInputElement>,
    ) => {
      if (event.target.checked) {
        const newSelected = new Set(rows.map(getRowId));
        setSelectedRows(newSelected);
        onSelectionChange?.(newSelected);
      } else {
        setSelectedRows(new Set());
        onSelectionChange?.(new Set());
      }
    };

    const handleRowSelection = (
      rowId: string,
      event: React.ChangeEvent<HTMLInputElement>,
    ) => {
      const newSelected = new Set(selectedRows);
      if (event.target.checked) {
        newSelected.add(rowId);
      } else {
        newSelected.delete(rowId);
      }
      setSelectedRows(newSelected);
      onSelectionChange?.(newSelected);
    };

    const sortedRows = useMemo(() => {
      if (serverSort || !orderBy) return rows;
      return [...rows].sort((a, b) => {
        const column = columns.find((c) => c.id === orderBy);
        if (!column?.sortable) return 0;
        const aValue = column.render
          ? column.render(a, 0)
          : a[orderBy as keyof typeof a];
        const bValue = column.render
          ? column.render(b, 0)
          : b[orderBy as keyof typeof b];
        if (aValue === bValue) return 0;
        if (aValue === null || aValue === undefined) return 1;
        if (bValue === null || bValue === undefined) return -1;
        const comparison = String(aValue).localeCompare(
          String(bValue),
          undefined,
          { numeric: true },
        );
        return order === "asc" ? comparison : -comparison;
      });
    }, [rows, orderBy, order, columns, serverSort]);

    return (
      <>
        <Paper variant="outlined" sx={sx} ref={ref}>
          <TableContainer sx={{ maxHeight: 600, overflow: "auto" }}>
            <Table
              stickyHeader={stickyHeader}
              size="small"
              sx={{ minWidth: 750 }}
            >
              <TableHead>
                <TableRow>
                  {selectable && (
                    <TableCell padding="checkbox" size="small">
                      <Checkbox
                        indeterminate={
                          selectedRows.size > 0 &&
                          selectedRows.size < rows.length
                        }
                        checked={
                          rows.length > 0 && selectedRows.size === rows.length
                        }
                        onChange={handleSelectAllClick}
                        aria-label="select all rows"
                        sx={{ color: "primary.main" }}
                      />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell
                      key={column.id}
                      align={column.align}
                      sortDirection={column.sortable && orderBy === column.id ? order : false}
                      padding={column.align === "right" ? "none" : "normal"}
                      size="small"
                      style={{ minWidth: column.minWidth }}
                      sx={{
                        position:
                          stickyFirstColumn && column.id === columns[0]?.id
                            ? "sticky"
                            : undefined,
                        left:
                          stickyFirstColumn && column.id === columns[0]?.id
                            ? 0
                            : undefined,
                        zIndex:
                          stickyFirstColumn && column.id === columns[0]?.id
                            ? 1
                            : undefined,
                        backgroundColor:
                          stickyFirstColumn && column.id === columns[0]?.id
                            ? "inherit"
                            : undefined,
                      }}
                    >
                      {column.sortable ? (
                        <TableSortLabel
                          active={orderBy === column.id}
                          direction={orderBy === column.id ? order : "asc"}
                          onClick={() => handleRequestSort(column.id)}
                        >
                          {column.label}
                        </TableSortLabel>
                      ) : (
                        <strong>{column.label}</strong>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: loadingRows }).map((_, index) => (
                    <TableRow key={index} hover>
                      {selectable && (
                        <TableCell padding="checkbox" size="small">
                          <Checkbox disabled />
                        </TableCell>
                      )}
                      {columns.map((column) => (
                        <TableCell
                          key={column.id}
                          align={column.align}
                          padding={column.align === "right" ? "none" : "normal"}
                          size="small"
                        >
                          <span style={{ opacity: 0.5 }}>Loading...</span>
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length + (selectable ? 1 : 0)}
                      align="center"
                      size="small"
                      sx={{ py: 4 }}
                    >
                      <Box sx={{ textAlign: "center", py: 3 }}>
                        <Typography variant="body2" color="text.secondary">
                          {emptyMessage}
                        </Typography>
                        {emptyAction && <Box sx={{ mt: 2 }}>{emptyAction}</Box>}
                      </Box>
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {sortedRows.map((row, index) => (
                      <TableRow
                        key={getRowId(row)}
                        hover
                        onClick={
                          onRowClick
                            ? (event) => onRowClick(row, event)
                            : undefined
                        }
                        sx={
                          rowSx
                            ? rowSx(row, index)
                            : {
                                "&:last-child td, &:last-child th": {
                                  border: 0,
                                },
                              }
                        }
                        selected={selectedRows.has(getRowId(row))}
                      >
                        {selectable && (
                          <TableCell padding="checkbox" size="small">
                            <Checkbox
                              checked={selectedRows.has(getRowId(row))}
                              onChange={(event) =>
                                handleRowSelection(getRowId(row), event)
                              }
                              aria-label={`select row ${index + 1}`}
                              sx={{ color: "primary.main" }}
                            />
                          </TableCell>
                        )}
                        {columns.map((column) => (
                          <TableCell
                            key={column.id}
                            data-column={column.id}
                            data-label={column.label}
                            align={column.align}
                            padding={
                              column.align === "right" ? "none" : "normal"
                            }
                            size="small"
                            sx={{
                              position:
                                stickyFirstColumn &&
                                column.id === columns[0]?.id
                                  ? "sticky"
                                  : undefined,
                              left:
                                stickyFirstColumn &&
                                column.id === columns[0]?.id
                                  ? 0
                                  : undefined,
                              zIndex:
                                stickyFirstColumn &&
                                column.id === columns[0]?.id
                                  ? 1
                                  : undefined,
                              backgroundColor:
                                stickyFirstColumn &&
                                column.id === columns[0]?.id
                                  ? "inherit"
                                  : undefined,
                            }}
                          >
                            {column.render
                              ? column.render(row, index)
                              : column.format
                                ? column.format(
                                    row[column.id as keyof typeof row],
                                  )
                                : String(
                                    row[column.id as keyof typeof row] ?? "—",
                                  )}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          {pagination && (
            <TablePagination
              component="div"
              count={pagination.total}
              page={pagination.page}
              onPageChange={(_, page) => pagination.onPageChange(page)}
              rowsPerPage={pagination.pageSize}
              onRowsPerPageChange={(event) =>
                pagination.onPageSizeChange(Number(event.target.value))
              }
              rowsPerPageOptions={
                pagination.pageSizeOptions ?? [10, 25, 50, 100]
              }
              labelDisplayedRows={(paginationInfo) =>
                `${paginationInfo.from}–${paginationInfo.to} of ${paginationInfo.count}`
              }
              labelRowsPerPage="Rows per page"
              sx={{ px: 2, pb: 1 }}
            />
          )}
        </Paper>
      </>
    );
  },
);
