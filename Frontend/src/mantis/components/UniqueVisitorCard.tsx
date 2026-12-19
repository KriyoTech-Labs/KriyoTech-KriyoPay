"use client";

import { useState } from "react";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";
import { IncomeAreaChart } from "./IncomeAreaChart";

export function UniqueVisitorCard() {
  const [view, setView] = useState<"monthly" | "weekly">("monthly");

  return (
    <>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h5">Unique Visitor</Typography>
        </Box>
        <Box>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <Button
              size="small"
              onClick={() => setView("monthly")}
              color={view === "monthly" ? "primary" : "secondary"}
              variant={view === "monthly" ? "outlined" : "text"}
            >
              Month
            </Button>
            <Button
              size="small"
              onClick={() => setView("weekly")}
              color={view === "weekly" ? "primary" : "secondary"}
              variant={view === "weekly" ? "outlined" : "text"}
            >
              Week
            </Button>
          </Stack>
        </Box>
      </Box>
      <MainCard withContent={false} sx={{ mt: 1.5 }}>
        <Box sx={{ pt: 1, pr: 2 }}>
          <IncomeAreaChart view={view} />
        </Box>
      </MainCard>
    </>
  );
}
