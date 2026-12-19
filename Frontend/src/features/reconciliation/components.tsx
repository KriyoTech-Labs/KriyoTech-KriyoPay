"use client";

import type { ReactNode } from "react";
import { Box, Chip, Stack, Typography } from "@mui/material";
import { MainCard } from "@/mantis";

export function ReconciliationHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <Stack
      direction={{ xs: "column", md: "row" }}
      spacing={2}
      sx={{
        mb: 3,
        justifyContent: "space-between",
        alignItems: { md: "center" },
      }}
    >
      <Box>
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      </Box>
      {actions}
    </Stack>
  );
}

export function KpiCard({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <MainCard title={label}>
      <Typography variant="h5" sx={{ fontWeight: 700 }}>
        {String(value ?? "0")}
      </Typography>
    </MainCard>
  );
}

export function StatusChip({ value }: { value: string }) {
  const tone = [
    "COMPLETED",
    "MATCHED",
    "APPROVED",
    "ACTIVE",
    "ACCEPTED",
  ].includes(value)
    ? "success"
    : ["FAILED", "EXCEPTION", "REJECTED", "CONFIRMED", "OPEN"].includes(value)
      ? "error"
      : ["RUNNING", "PENDING", "REVIEW_REQUIRED", "TRAINING"].includes(value)
        ? "warning"
        : "default";
  return (
    <Chip
      size="small"
      color={tone as "success" | "error" | "warning" | "default"}
      label={value.replaceAll("_", " ")}
    />
  );
}
