"use client";

import { useState } from "react";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";
import { OrdersTable } from "./OrdersTable";
import { MoreVert } from "@mui/icons-material";

export function RecentOrdersCard() {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h5">Recent Orders</Typography>
        </Box>
        <Box>
          <IconButton onClick={handleMenuClick}>
            <MoreVert style={{ fontSize: "1.25rem" }} />
          </IconButton>
          <Menu
            id="fade-menu"
            slotProps={{ list: { "aria-labelledby": "fade-button" } }}
            anchorEl={anchorEl}
            onClose={handleMenuClose}
            open={Boolean(anchorEl)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            <MenuItem onClick={handleMenuClose}>Export as CSV</MenuItem>
            <MenuItem onClick={handleMenuClose}>Export as Excel</MenuItem>
            <MenuItem onClick={handleMenuClose}>Print Table</MenuItem>
          </Menu>
        </Box>
      </Box>
      <MainCard sx={{ mt: 2 }} withContent={false} border>
        <OrdersTable />
      </MainCard>
    </>
  );
}
