"use client";

import { forwardRef, type HTMLAttributes } from "react";
import MuiSkeleton from "@mui/material/Skeleton";

export const Skeleton = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function Skeleton(props, ref) {
  return <MuiSkeleton component="div" variant="rounded" ref={ref} {...props} />;
});
