"use client";

import { forwardRef, type ComponentProps } from "react";
import MuiTable from "@mui/material/Table";
import TableContainer from "@mui/material/TableContainer";
import TableCellMui from "@mui/material/TableCell";

export { default as TableHeader } from "@mui/material/TableHead";
export { default as TableBody } from "@mui/material/TableBody";
export { default as TableFooter } from "@mui/material/TableFooter";
export { default as TableRow } from "@mui/material/TableRow";

export const Table = forwardRef<HTMLTableElement, ComponentProps<"table">>(
  function Table(props, ref) {
    return (
      <TableContainer>
        <MuiTable ref={ref} size="small" {...props} />
      </TableContainer>
    );
  },
);
export const TableHead = forwardRef<HTMLTableCellElement, ComponentProps<"th">>(
  function TableHead({ align, ...props }, ref) {
    return (
      <TableCellMui
        ref={ref}
        component="th"
        variant="head"
        align={align === "char" ? "left" : align}
        {...props}
      />
    );
  },
);
export const TableCell = forwardRef<HTMLTableCellElement, ComponentProps<"td">>(
  function TableCell({ align, ...props }, ref) {
    return (
      <TableCellMui
        ref={ref}
        component="td"
        align={align === "char" ? "left" : align}
        {...props}
      />
    );
  },
);
export const TableCaption = forwardRef<
  HTMLTableCaptionElement,
  ComponentProps<"caption">
>(function TableCaption(props, ref) {
  return <caption ref={ref} {...props} />;
});
