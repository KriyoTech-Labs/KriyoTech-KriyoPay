"use client";

import { Chip, type ChipProps } from "@mui/material";

export interface StatusBadgeProps {
  label: string;
  variant?:
    | "default"
    | "success"
    | "warning"
    | "error"
    | "info"
    | "pending"
    | "processing"
    | "completed"
    | "failed";
  size?: "small" | "medium";
  clickable?: boolean;
  onClick?: () => void;
  icon?: React.ReactElement;
}

const variantColors: Record<
  NonNullable<StatusBadgeProps["variant"]>,
  ChipProps["color"]
> = {
  default: "default",
  success: "success",
  warning: "warning",
  error: "error",
  info: "info",
  pending: "warning",
  processing: "info",
  completed: "success",
  failed: "error",
};

export function StatusBadge({
  label,
  variant = "default",
  size = "small",
  clickable = false,
  onClick,
  icon,
}: StatusBadgeProps) {
  const color = variantColors[variant] || "default";

  return (
    <Chip
      label={label}
      icon={icon}
      size={size}
      color={color}
      variant={variant === "default" ? "outlined" : "filled"}
      clickable={clickable}
      onClick={onClick}
      sx={{
        fontWeight: 600,
        fontSize: size === "small" ? "0.6875rem" : "0.75rem",
        height: size === "small" ? 20 : 24,
        borderRadius: 1,
        cursor: clickable ? "pointer" : "default",
        "&:hover": clickable ? { opacity: 0.85 } : undefined,
        "& .MuiChip-label": { px: 1 },
      }}
    />
  );
}
