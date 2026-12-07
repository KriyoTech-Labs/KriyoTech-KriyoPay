"use client";

import ListItemButton from "@mui/material/ListItemButton";
import { alpha, styled } from "@mui/material/styles";

// Adapted from Mantis v2.2.0 Dashboard/Drawer/DrawerContent/Navigation/NavItem.
export const NavItem = styled(ListItemButton)(({ theme }) => ({
  borderInlineEnd: "2px solid transparent",
  "&:hover": { backgroundColor: alpha(theme.palette.primary.main, 0.07) },
  "&.Mui-selected, &.Mui-selected:hover": {
    backgroundColor: alpha(theme.palette.primary.main, 0.1),
    color: theme.palette.primary.dark,
    borderInlineEndColor: theme.palette.primary.main,
  },
})) as typeof ListItemButton;
