"use client";

import type { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";
import { EmptyState } from "@/components/empty-state";
import { ContentSkeleton } from "@/components/content-skeleton";
import { useLanguage } from "@/components/language-provider";

export function EnterpriseHeading({
  eyebrow,
  title,
  titleIcon,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  titleIcon?: ReactNode;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  const { t } = useLanguage();
  return (
    <Box
      component="header"
      className={className}
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: "12px 24px",
        minWidth: 0,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        {eyebrow && (
          <Typography variant="overline" color="text.secondary">
            {t(eyebrow)}
          </Typography>
        )}
        <Typography
          component="h1"
          variant="h4"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            overflowWrap: "anywhere",
            fontWeight: 700,
          }}
        >
          {titleIcon}
          {t(title)}
        </Typography>
        {description && (
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            {t(description)}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack
          direction="row"
          sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}
        >
          {actions}
        </Stack>
      )}
    </Box>
  );
}

export function EnterprisePage({
  title,
  titleIcon,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  titleIcon?: ReactNode;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Box
      component="main"
      className={className}
      sx={{
        display: "grid",
        gap: { xs: 2, sm: 3 },
        width: "100%",
        minWidth: 0,
        maxWidth: "96rem",
        mx: "auto",
        p: "clamp(16px, 2.25vw, 28px)",
      }}
    >
      <EnterpriseHeading
        title={title}
        titleIcon={titleIcon}
        description={description}
        actions={actions}
      />
      {children}
    </Box>
  );
}

export function RegisterState({
  loading,
  error,
  empty,
  filtered,
  onRetry,
  onClear,
  children,
}: {
  loading: boolean;
  error?: string;
  empty: boolean;
  filtered?: boolean;
  onRetry: () => void;
  onClear?: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  if (loading) return <ContentSkeleton />;
  if (error)
    return (
      <EmptyState kind="error" description={t(error)} onAction={onRetry} />
    );
  if (empty)
    return (
      <EmptyState
        kind={filtered ? "search" : "empty"}
        onAction={filtered ? onClear : undefined}
      />
    );
  return <>{children}</>;
}
