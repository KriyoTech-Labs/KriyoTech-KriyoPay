"use client";

import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";

interface OrderRow {
  tracking_no: number;
  name: string;
  totalOrder: number;
  status: 0 | 1 | 2;
  totalAmount: number;
}

const rows: OrderRow[] = [
  {
    tracking_no: 84564564,
    name: "Camera Lens",
    totalOrder: 40,
    status: 1,
    totalAmount: 40570,
  },
  {
    tracking_no: 98764564,
    name: "Laptop",
    totalOrder: 300,
    status: 1,
    totalAmount: 180139,
  },
  {
    tracking_no: 98756325,
    name: "Mobile",
    totalOrder: 355,
    status: 0,
    totalAmount: 90989,
  },
  {
    tracking_no: 98652366,
    name: "Handset",
    totalOrder: 50,
    status: 2,
    totalAmount: 10239,
  },
  {
    tracking_no: 13286564,
    name: "Computer Accessories",
    totalOrder: 100,
    status: 1,
    totalAmount: 83348,
  },
  {
    tracking_no: 86739658,
    name: "TV",
    totalOrder: 99,
    status: 1,
    totalAmount: 410780,
  },
  {
    tracking_no: 13256498,
    name: "Keyboard",
    totalOrder: 125,
    status: 0,
    totalAmount: 70999,
  },
  {
    tracking_no: 98753263,
    name: "Mouse",
    totalOrder: 89,
    status: 2,
    totalAmount: 10570,
  },
  {
    tracking_no: 98753275,
    name: "Desktop",
    totalOrder: 185,
    status: 1,
    totalAmount: 98063,
  },
  {
    tracking_no: 98753291,
    name: "Chair",
    totalOrder: 100,
    status: 0,
    totalAmount: 14001,
  },
];

const headCells = [
  {
    id: "tracking_no",
    align: "left" as const,
    disablePadding: false,
    label: "Tracking No.",
  },
  {
    id: "name",
    align: "left" as const,
    disablePadding: true,
    label: "Product Name",
  },
  {
    id: "totalOrder",
    align: "right" as const,
    disablePadding: false,
    label: "Total Order",
  },
  {
    id: "status",
    align: "left" as const,
    disablePadding: false,
    label: "Status",
  },
  {
    id: "totalAmount",
    align: "right" as const,
    disablePadding: false,
    label: "Total Amount",
  },
];

function OrderStatus({ status }: { status: 0 | 1 | 2 }) {
  let color: "warning" | "success" | "error" | "primary";
  let title: string;

  switch (status) {
    case 0:
      color = "warning";
      title = "Pending";
      break;
    case 1:
      color = "success";
      title = "Approved";
      break;
    case 2:
      color = "error";
      title = "Rejected";
      break;
    default:
      color = "primary";
      title = "None";
  }

  return (
    <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
      <Typography
        sx={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          bgcolor: `${color}.main`,
          flexShrink: 0,
        }}
      />
      <Typography>{title}</Typography>
    </Stack>
  );
}

export function OrdersTable() {
  const order = "asc";
  const orderBy = "tracking_no";

  return (
    <Box>
      <TableContainer
        sx={{
          width: "100%",
          overflowX: "auto",
          position: "relative",
          display: "block",
          maxWidth: "100%",
          "& td, & th": { whiteSpace: "nowrap" },
        }}
      >
        <Table aria-labelledby="tableTitle">
          <TableHead>
            <TableRow>
              {headCells.map((headCell) => (
                <TableCell
                  key={headCell.id}
                  align={headCell.align}
                  padding={headCell.disablePadding ? "none" : "normal"}
                  sortDirection={orderBy === headCell.id ? order : false}
                >
                  {headCell.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow
                hover
                role="checkbox"
                sx={{ "&:last-child td, &:last-child th": { border: 0 } }}
                tabIndex={-1}
                key={row.tracking_no}
              >
                <TableCell component="th" scope="row">
                  <Link sx={{ color: "secondary.main" }}>
                    {row.tracking_no}
                  </Link>
                </TableCell>
                <TableCell>{row.name}</TableCell>
                <TableCell align="right">{row.totalOrder}</TableCell>
                <TableCell>
                  <OrderStatus status={row.status} />
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2">
                    ${row.totalAmount.toLocaleString()}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
