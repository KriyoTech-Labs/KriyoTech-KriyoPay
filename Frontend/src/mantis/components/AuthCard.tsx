"use client";

import { useTheme } from "@mui/material/styles";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";
import customShadows from "../theme/custom-shadows";
import type { ReactNode } from "react";

interface AuthCardProps {
  children: ReactNode;
  maxWidth?: {
    xs?: number;
    sm?: number;
    md?: number;
    lg?: number;
    xl?: number;
  };
  margin?: { xs?: number; md?: number };
  border?: boolean;
  boxShadow?: boolean;
  sx?: object;
}

export function AuthCard({
  children,
  maxWidth = { xs: 400, sm: 475 },
  margin = { xs: 2.5, md: 3 },
  border = false,
  boxShadow = true,
  sx,
  ...other
}: AuthCardProps) {
  const theme = useTheme();

  return (
    <MainCard
      sx={{
        maxWidth: maxWidth,
        margin: margin,
        "& > *": { flexGrow: 1, flexBasis: "50%" },
        ...(border && { border: "1px solid", borderColor: "divider" }),
        ...(boxShadow && { boxShadow: customShadows(theme.palette).z1 }),
        ...sx,
      }}
      withContent={false}
      {...other}
    >
      <Box sx={{ p: { xs: 2, sm: 3, md: 4, xl: 5 } }}>{children}</Box>
    </MainCard>
  );
}
