"use client";

import MuiSwitch from "@mui/material/Switch";
import type { ComponentProps } from "react";

type SwitchProps = Omit<ComponentProps<typeof MuiSwitch>, "onChange"> & {
  onCheckedChange?: (checked: boolean) => void;
};

export function Switch({
  checked,
  onCheckedChange,
  "aria-label": label,
  "aria-labelledby": labelledBy,
  ...props
}: SwitchProps) {
  return (
    <MuiSwitch
      size="small"
      checked={checked}
      {...props}
      onChange={(event) => onCheckedChange?.(event.target.checked)}
      slotProps={{
        input: {
          role: "switch",
          "aria-checked": checked,
          "aria-label": label,
          "aria-labelledby": labelledBy,
        },
      }}
    />
  );
}
