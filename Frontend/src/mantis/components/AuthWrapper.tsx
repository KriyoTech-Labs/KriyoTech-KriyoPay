"use client";

import Stack from "@mui/material/Stack";
import Box from "@mui/material/Box";
import { AuthCard } from "./AuthCard";
import AuthBackground from "../layout/auth-background";
import type { ReactNode } from "react";

interface AuthWrapperProps {
  children: ReactNode;
}

export function AuthWrapper({ children }: AuthWrapperProps) {
  return (
    <Box sx={{ minHeight: "100vh" }}>
      <AuthBackground />
      <Stack sx={{ minHeight: "100vh", justifyContent: "flex-end" }}>
        <Box sx={{ px: 3, mt: 3, width: "100%" }}>
          {/* Logo will be added by the page component */}
        </Box>
        <Box sx={{ width: "100%" }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              minHeight: { xs: "calc(100vh - 210px)", sm: "calc(100vh - 134px)", md: "calc(100vh - 132px)" },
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