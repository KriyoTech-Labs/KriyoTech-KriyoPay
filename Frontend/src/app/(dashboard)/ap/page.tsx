"use client";

import Link from "next/link";
import { Box, Button, Stack, Typography } from "@mui/material";
import { MainCard } from "@/mantis";

export default function APPage() {
  return (
    <Box>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            Accounts Payable
          </Typography>
          <Stack direction="row" spacing={2}>
            <Button
              component={Link}
              href="/ap/invoices/inbox"
              variant="outlined"
            >
              Invoice Inbox
            </Button>
            <Button component={Link} href="/ap/analytics" variant="outlined">
              Analytics
            </Button>
          </Stack>
          <Typography color="text.secondary" sx={{ my: 1 }}>
            Centralized Accounts Payable automation engine for invoice intake,
            GL coding, approval workflows, and payment management.
          </Typography>
        </Stack>
      </MainCard>
    </Box>
  );
}
