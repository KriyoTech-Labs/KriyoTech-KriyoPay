"use client";

import Divider, { type DividerProps } from "@mui/material/Divider";

export function Separator({
  decorative = true,
  ...props
}: DividerProps & { decorative?: boolean }) {
  return (
    <Divider
      sx={{ flexShrink: 0 }}
      aria-hidden={decorative || undefined}
      {...props}
    />
  );
}
