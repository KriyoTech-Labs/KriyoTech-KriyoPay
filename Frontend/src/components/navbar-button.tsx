"use client";

import type { MouseEventHandler, ReactNode } from "react";
import { Box, ButtonBase, Tooltip } from "@mui/material";

export const navbarControl = {
  height: { xs: 44, md: 38 },
  minWidth: { xs: 44, md: 38 },
  flexShrink: 0,
  borderRadius: 1.5,
  color: "var(--brand-text)",
  "&:hover, &[aria-expanded='true']": { bgcolor: "var(--brand-subtle)" },
  "&.Mui-focusVisible": {
    outline: "2px solid var(--brand-green)",
    outlineOffset: -2,
  },
};

export function NavbarButton({
  label,
  description,
  expanded,
  showLabel = false,
  onClick,
  children,
}: {
  label: string;
  description?: string;
  expanded?: boolean;
  showLabel?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
  children?: ReactNode;
}) {
  return (
    <Tooltip title={showLabel ? "" : label}>
      <ButtonBase
        aria-label={label}
        aria-description={description}
        aria-haspopup={expanded === undefined ? undefined : "dialog"}
        aria-expanded={expanded}
        type="button"
        onClick={onClick}
        sx={{ ...navbarControl, gap: 0.75, px: showLabel ? 1 : 0 }}
      >
        {children}
        {showLabel && (
          <Box component="span" sx={{ fontSize: 13, fontWeight: 650 }}>
            {label}
          </Box>
        )}
      </ButtonBase>
    </Tooltip>
  );
}
