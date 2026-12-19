"use client";
import { useLanguage, translateStatus } from "@/components/language-provider";

import React, { type ReactNode } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Paper from "@mui/material/Paper";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import {
  CheckCircle2,
  Clock3,
  CircleAlert,
  Link2,
  Copy,
  CircleX,
  RotateCcw,
} from "lucide-react";
import {
  financialDate,
  formatMoney,
  reconciliationLabels,
} from "@/lib/finance";
import { useDialogs } from "@/components/dialogs";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { paymentStatusColors } from "@/lib/brand-colors";

export { financeTokens } from "@/lib/finance-design";
export function Money({
  value,
  large = false,
  currency = "INR",
}: {
  value: string;
  large?: boolean;
  currency?: string;
}) {
  return (
    <Typography
      component="span"
      sx={{
        fontVariantNumeric: "tabular-nums",
        fontWeight: 700,
        fontSize: large ? { xs: 22, sm: 28 } : "inherit",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
        letterSpacing: large ? "-0.025em" : undefined,
      }}
    >
      {formatMoney(value, currency)}
    </Typography>
  );
}
export function FinancialHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Box sx={{ mb: 3 }}>
      <EnterpriseHeading
        title={title}
        description={description}
        actions={action}
      />
    </Box>
  );
}
export function FinancialMetric({
  label,
  value,
  detail,
  icon,
  tone = "primary",
}: {
  label: string;
  value: ReactNode;
  detail: string;
  icon?: ReactNode;
  tone?: "primary" | "warning" | "success";
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: 2, md: 2.5 },
        minWidth: 0,
        borderRadius: 2,
        borderColor: "divider",
        bgcolor: "background.paper",
        color: "text.primary",
        boxShadow: "none",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
      >
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ fontWeight: 500 }}
        >
          {label}
        </Typography>
        {icon && (
          <Box
            sx={{
              width: 34,
              height: 34,
              display: "grid",
              placeItems: "center",
              borderRadius: 1.5,
              bgcolor: "action.hover",
              color: `${tone}.main`,
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        )}
      </Stack>
      <Typography
        component="div"
        sx={{
          mt: 1.5,
          mb: 0.75,
          fontSize: 32,
          lineHeight: 1.15,
          fontWeight: 600,
          letterSpacing: "-0.04em",
          fontVariantNumeric: "tabular-nums",
          color: "text.primary",
        }}
      >
        {value}
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", lineHeight: 1.6 }}
      >
        {detail}
      </Typography>
    </Paper>
  );
}
export function FinancialStatus({ status }: { status: string }) {
  const { t } = useLanguage();
  const state: Record<
    string,
    {
      tone: keyof typeof paymentStatusColors;
      icon: typeof Clock3;
      label?: string;
    }
  > = {
    UNMATCHED: { tone: "overdue", icon: CircleAlert },
    MATCHED: { tone: "pending", icon: Link2 },
    RECONCILED: { tone: "paid", icon: CheckCircle2 },
    DUPLICATE: { tone: "failed", icon: Copy },
    RECORDED: {
      tone: "pending",
      icon: CheckCircle2,
      label: "Payment recorded",
    },
    PENDING: { tone: "pending", icon: Clock3 },
    PROCESSING: { tone: "pending", icon: Clock3 },
    COMPLETED: { tone: "paid", icon: CheckCircle2 },
    FAILED: { tone: "failed", icon: CircleX },
    REFUNDED: { tone: "cancelled", icon: RotateCcw },
    REVERSED: { tone: "cancelled", icon: RotateCcw },
  };
  const info = state[status] || { tone: "cancelled" as const, icon: Clock3 };
  const Icon = info.icon;
  const label = reconciliationLabels[status] || info.label;
  return (
    <Chip
      size="small"
      icon={<Icon size={14} aria-hidden />}
      label={label ? t(label) : translateStatus(status.toLowerCase(), t)}
      sx={{
        ...paymentStatusColors[info.tone],
        maxWidth: "100%",
        height: "auto",
        minHeight: 26,
        "& .MuiChip-icon": { color: "inherit" },
        "& .MuiChip-label": { whiteSpace: "normal", py: 0.4 },
      }}
    />
  );
}
export function CopyReference({
  value,
  label = "Reference",
}: {
  value?: string | null;
  label?: string;
}) {
  const { t } = useLanguage();
  const { notice } = useDialogs();
  return (
    <Stack
      direction="row"
      spacing={0.5}
      sx={{ alignItems: "center", minWidth: 0 }}
    >
      <Typography
        component="span"
        variant="body2"
        sx={{ fontFamily: "monospace", overflowWrap: "anywhere", minWidth: 0 }}
      >
        {value || t("Not provided")}
      </Typography>
      {value && (
        <Tooltip title={t("Copy {value1}", { value1: String(label) })}>
          <IconButton
            size="small"
            aria-label={t("Copy {value1}", { value1: String(label) })}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                notice(`${label} copied.`, "success");
              } catch {
                notice(
                  "Could not copy. Select the reference and copy it manually.",
                  "error",
                );
              }
            }}
          >
            <Copy size={14} />
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
}
export function DetailGroup({
  title,
  fields,
}: {
  title: string;
  fields: Record<string, ReactNode>;
}) {
  const { t } = useLanguage();
  return (
    <Box
      component="section"
      sx={{ py: 2, borderTop: "1px solid", borderColor: "divider" }}
    >
      <Typography component="h3" variant="subtitle2" sx={{ mb: 2 }}>
        {t(title)}
      </Typography>
      <Box
        component="dl"
        sx={{
          m: 0,
          display: "grid",
          gap: 1.5,
          gridTemplateColumns: {
            xs: "1fr",
            sm: "minmax(100px,0.8fr) minmax(0,1.2fr)",
          },
        }}
      >
        {Object.entries(fields).map(([key, value]) => (
          <React.Fragment key={key}>
            <Typography component="dt" variant="caption" color="text.secondary">
              {t(key)}
            </Typography>
            <Box
              component="dd"
              sx={{ m: 0, overflowWrap: "anywhere", fontSize: 13 }}
            >
              {value ?? t("Not provided")}
            </Box>
          </React.Fragment>
        ))}
      </Box>
    </Box>
  );
}
export { financialDate };
