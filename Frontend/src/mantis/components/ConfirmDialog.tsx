"use client";

import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Alert as MuiAlert,
} from "@mui/material";
import type { ReactNode } from "react";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  confirmLoading?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  confirmLoading = false,
  children,
}: ConfirmDialogProps) {
  const confirmColors = {
    danger: { color: "error" as const, variant: "contained" as const },
    warning: { color: "warning" as const, variant: "contained" as const },
    primary: { color: "primary" as const, variant: "contained" as const },
  };

  const confirmStyle = confirmColors[variant];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body1">{message}</Typography>
        {children}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={confirmLoading} variant="outlined">
          {cancelLabel}
        </Button>
        <Button
          onClick={onConfirm}
          disabled={confirmLoading}
          variant={confirmStyle.variant}
          color={confirmStyle.color}
        >
          {confirmLoading ? "Confirming…" : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export interface AlertDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  message: ReactNode;
  severity: "success" | "error" | "warning" | "info";
  confirmLabel?: string;
}

export function AlertDialog({
  open,
  onClose,
  title,
  message,
  severity = "info",
  confirmLabel = "OK",
}: AlertDialogProps) {
  const severityColors = {
    success: { color: "success" as const, icon: "✓" },
    error: { color: "error" as const, icon: "✕" },
    warning: { color: "warning" as const, icon: "⚠" },
    info: { color: "info" as const, icon: "ℹ" },
  };

  const style = severityColors[severity];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            color: `var(--mui-palette-${style.color}-main)`,
          }}
        >
          {style.icon} {title}
        </span>
      </DialogTitle>
      <DialogContent>
        <MuiAlert severity={severity} sx={{ mb: 2 }}>
          {message}
        </MuiAlert>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} variant="contained" color={style.color}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
