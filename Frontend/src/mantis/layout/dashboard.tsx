"use client";

import AppBar from "@mui/material/AppBar";
import Drawer from "@mui/material/Drawer";
import { alpha, styled } from "@mui/material/styles";

// Adapted from Mantis v2.2.0 Dashboard/AppBarStyled and MiniDrawerStyled.
export const DashboardAppBar = styled(AppBar)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderBottom: `1px solid ${theme.palette.divider}`,
  color: theme.palette.text.primary,
  transition: theme.transitions.create(["width", "margin"], {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  "@media (prefers-reduced-motion: reduce)": { transition: "none" },
}));

export const MiniDrawer = styled(Drawer, {
  shouldForwardProp: (prop) => prop !== "railWidth" && prop !== "expanded",
})<{ railWidth: string; expanded: boolean }>(
  ({ theme, railWidth, expanded }) => ({
    flexShrink: 0,
    boxSizing: "border-box",
    "& .MuiDrawer-paper": {
      width: railWidth,
      boxSizing: "border-box",
      borderInlineEnd: `1px solid ${theme.palette.divider}`,
      overflow: "hidden",
      boxShadow: expanded
        ? "none"
        : `0 1px 4px ${alpha(theme.palette.grey[900], 0.08)}`,
      transition: theme.transitions.create("width", {
        easing: theme.transitions.easing.sharp,
        duration: expanded
          ? theme.transitions.duration.enteringScreen
          : theme.transitions.duration.leavingScreen,
      }),
      "@media (prefers-reduced-motion: reduce)": { transition: "none" },
    },
  }),
);
