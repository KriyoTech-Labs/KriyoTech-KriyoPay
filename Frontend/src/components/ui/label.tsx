"use client";

import { forwardRef, type ComponentProps } from "react";
import FormLabel from "@mui/material/FormLabel";

export const Label = forwardRef<HTMLLabelElement, ComponentProps<"label">>(
  function Label({ color: _color, ...props }, ref) {
    return (
      <FormLabel
        component="label"
        ref={ref}
        sx={{ fontWeight: 600, fontSize: 13 }}
        {...props}
      />
    );
  },
);
