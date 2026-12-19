"use client";

import { useState } from "react";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { SalesChart } from "./SalesChart";

const status = [
  {
    value: "today",
    label: "Today",
  },
  {
    value: "month",
    label: "This Month",
  },
  {
    value: "year",
    label: "This Year",
  },
];

export function SaleReportCard() {
  const [value, setValue] = useState<"today" | "month" | "year">("today");

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h5">Sales Report</Typography>
        </Box>
        <Box>
          <TextField
            id="standard-select-currency"
            size="small"
            select
            value={value}
            onChange={(e) =>
              setValue(e.target.value as "today" | "month" | "year")
            }
            slotProps={{
              htmlInput: { sx: { py: 0.75, fontSize: "0.875rem" } },
            }}
          >
            {status.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </Box>
      <SalesChart filter={value} />
    </>
  );
}
