"use client";

import { Box, Typography, Button, Alert } from "@mui/material";
import { Inbox, Search, Add, Refresh } from "@mui/icons-material";
import type { ReactNode } from "react";
import type { SxProps, Theme } from "@mui/material/styles";

export interface EmptyStateProps {
  variant?: "empty" | "search" | "error" | "loading";
  title?: string;
  description?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  sx?: SxProps<Theme>;
  fullHeight?: boolean;
}

export function EmptyState({
  variant = "empty",
  title,
  description,
  actionLabel,
  onAction,
  icon,
  sx,
  fullHeight = false,
}: EmptyStateProps) {
  const defaultTitles = {
    empty: "No data available",
    search: "No results found",
    error: "Something went wrong",
    loading: "Loading…",
  };

  const defaultDescriptions = {
    empty: "There's nothing here yet. Get started by adding your first item.",
    search:
      "Try adjusting your search or filters to find what you're looking for.",
    error: "We couldn't load the data. Please try again.",
    loading: "Please wait while we load the data.",
  };

  const defaultIcons = {
    empty: <Inbox fontSize="large" sx={{ color: "text.disabled" }} />,
    search: <Search fontSize="large" sx={{ color: "text.disabled" }} />,
    error: (
      <Alert severity="error" sx={{ width: "100%" }}>
        An error occurred
      </Alert>
    ),
    loading: null,
  };

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: 4,
        minHeight: fullHeight ? "300px" : "auto",
        ...sx,
      }}
    >
      {icon || defaultIcons[variant]}
      <Typography variant="h6" sx={{ mt: 2, color: "text.primary" }}>
        {title || defaultTitles[variant]}
      </Typography>
      {description && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1, maxWidth: 400 }}
        >
          {description}
        </Typography>
      )}
      {actionLabel && onAction && (
        <Button
          variant="contained"
          startIcon={<Add fontSize="small" />}
          onClick={onAction}
          sx={{ mt: 3 }}
        >
          {actionLabel}
        </Button>
      )}
      {variant === "search" && (
        <Button
          variant="outlined"
          startIcon={<Refresh fontSize="small" />}
          onClick={() => window.location.reload()}
          sx={{ mt: 2 }}
        >
          Clear filters
        </Button>
      )}
    </Box>
  );
}
