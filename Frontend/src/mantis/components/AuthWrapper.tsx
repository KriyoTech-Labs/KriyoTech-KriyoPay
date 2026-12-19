"use client";

import Stack from "@mui/material/Stack";
import Box from "@mui/material/Box";
import { AuthCard } from "./AuthCard";
import AuthBackground from "../layout/auth-background";
import type { ReactNode } from "react";

interface AuthWrapperProps {
  children: ReactNode;
  brand?: ReactNode;
}

export function AuthWrapper({ children, brand }: AuthWrapperProps) {
  return (
    <Box sx={{ minHeight: "100vh", position: "relative" }}>
      <AuthBackground />
      {brand && (
        <Box
          component="header"
          sx={{
            position: "absolute",
            zIndex: 2,
            top: { xs: 1.5, sm: 2.5 },
            left: { xs: 1.5, sm: 2.5 },
          }}
        >
          {brand}
        </Box>
      )}
      <Stack sx={{ minHeight: "100vh", justifyContent: "flex-end" }}>
        <Box sx={{ width: "100%" }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              minHeight: {
                xs: "calc(100vh - 210px)",
                sm: "calc(100vh - 134px)",
                md: "calc(100vh - 132px)",
              },
              width: "100%",
            }}
          >
            <Box sx={{ width: "100%", maxWidth: 475 }}>
              <AuthCard>{children}</AuthCard>
            </Box>
          </Box>
        </Box>
        {/* AuthFooter will be added by the page component */}
      </Stack>
    </Box>
  );
}
