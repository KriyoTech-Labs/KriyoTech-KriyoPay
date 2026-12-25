"use client";

import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import type { ReactNode } from "react";
import type { ReconciliationStatus, RuleStatus } from "./api";

const statusColors: Record<string, "default" | "success" | "warning" | "error" | "info" | "primary"> = {
  PASS: "success",
  MATCHED: "success",
  APPROVED: "success",
  FULFILLED: "success",
  PARTIALLY_MATCHED: "warning",
  PARTIAL: "warning",
  WARN: "warning",
  UNDER_REVIEW: "warning",
  PENDING: "info",
  PENDING_RECONCILIATION: "info",
  DRAFT: "default",
  SKIP: "default",
  FAIL: "error",
  MISMATCHED: "error",
  DUPLICATE: "error",
  REJECTED: "error",
  MISSING_EVIDENCE: "error",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <Chip
      size="small"
      label={status.replaceAll("_", " ")}
      color={(statusColors[status] ?? "default") as "success" | "warning" | "error" | "info" | "primary"}
      variant={status === "DRAFT" || status === "SKIP" ? "outlined" : "filled"}
      sx={{}}
    />
  );
}

export function RuleChip({ status }: { status: RuleStatus | string }) {
  return <StatusChip status={status} />;
}

export function RulePageHeader({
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
        alignItems: { xs: "flex-start", md: "center" },
      }}
    >
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      </Box>
      {actions ? <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>{actions}</Stack> : null}
    </Stack>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
}) {
  const content = (
    <Paper variant="outlined" sx={{ p: 2, height: "100%" }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="h5" sx={{ fontWeight: 700, mt: 0.75 }}>
        {value}
      </Typography>
      {hint ? (
        <Typography variant="caption" color="text.secondary" sx={{}}>
          {hint}
        </Typography>
      ) : null}
    </Paper>
  );
  return href ? (
    <Box component={Link} href={href} sx={{ textDecoration: "none", color: "inherit", display: "block" }}>
      {content}
    </Box>
  ) : (
    content
  );
}

export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <Alert severity="error" sx={{ mb: 2 }}>
      {error}
    </Alert>
  ) : null;
}

export function formatMoney(value: string | number | null | undefined) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

export function RuleNav() {
  const links = [
    { label: "Dashboard", href: "/rule-reconciliation" },
    { label: "Invoices", href: "/rule-reconciliation/invoices" },
    { label: "Exceptions", href: "/rule-reconciliation/exceptions" },
    { label: "Approvals", href: "/rule-reconciliation/approvals" },
    { label: "Config", href: "/rule-reconciliation/config" },
    { label: "Audit", href: "/rule-reconciliation/audit" },
  ];
  return (
    <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: "wrap", gap: 1 }}>
      {links.map((link) => (
        <Button key={link.href} component={Link} href={link.href} size="small" variant="outlined" sx={{}}>
          {link.label}
        </Button>
      ))}
    </Stack>
  );
}

export const STATUS_OPTIONS: ReconciliationStatus[] = [
  "DRAFT",
  "PENDING_RECONCILIATION",
  "MATCHED",
  "PARTIALLY_MATCHED",
  "MISMATCHED",
  "DUPLICATE",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
];
