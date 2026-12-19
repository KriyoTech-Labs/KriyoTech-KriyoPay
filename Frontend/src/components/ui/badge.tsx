"use client";

import type { HTMLAttributes } from "react";
import Chip from "@mui/material/Chip";
import { alpha } from "@mui/material/styles";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?:
    | "default"
    | "secondary"
    | "destructive"
    | "success"
    | "warning"
    | "outline"
    | null;
}

export function Badge({
  variant = "default",
  children,
  color: _color,
  ...props
}: BadgeProps) {
  const tone =
    variant === "destructive"
      ? "error"
      : variant === "success" || variant === "warning"
        ? variant
        : "primary";
  return (
    <Chip
      component="span"
      label={children}
      size="small"
      variant={variant === "outline" ? "outlined" : "filled"}
      {...props}
      sx={(theme) => ({
        height: "auto",
        minHeight: 21,
        borderRadius: 1,
        fontSize: "0.75rem",
        fontWeight: 600,
        ...(variant !== "outline" &&
          variant !== "secondary" && {
            bgcolor: alpha(theme.palette[tone].main, 0.1),
            color: theme.palette[tone].dark,
          }),
        "& .MuiChip-label": {
          display: "inline-flex",
          alignItems: "center",
          gap: 0.5,
          px: 1,
          py: 0.25,
        },
      })}
    />
  );
}
