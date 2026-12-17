"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Box,
  Stack,
  Typography,
  Card,
  CardContent,
  Button,
  Alert,
  LinearProgress,
  Table,
  TableHeader,
  TableRow,
  TableCell,
  Select,
  MenuItem,
  FilledButton,
  OutlinedButton,
  Tab,
  Tabs,
  Chip,
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { KpiCard } from "@/features/ap/components";
import { StatusBadge } from "@/components/status-badge";
import { useSearchParams } from "next/navigation";

export default function ContractRepositoryPage() {
  const [contracts, setContracts] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [params, setParams] = useState<URLSearchParams>(new URLSearchParams());

  const { push } = useSearchParams();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/api/contracts/", {
        method: "GET",
        headers: {},
      });
      setContracts(response || []);
    } catch (reason: any) {
      setError(reason?.message || "Failed to load contracts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(load, [load]);

  const filteredContracts = contracts.filter((c) => {
    const matchesStatus =
      !filterStatus || c.status === filterStatus;
    const matchesType =
      !filterType || (c.contract_type?.name || "") === filterType;
    const matchesSearch =
      !searchQuery ||
      c.title?.toLowerCase()?.includes(searchQuery?.toLowerCase()) ||
      c.contract_number?.toLowerCase()?.includes(searchQuery?.toLowerCase()) ||
      c.counterparty?.toLowerCase()?.includes(searchQuery?.toLowerCase());
    return matchesStatus && matchesType && matchesSearch;
  });

  const handleFilterChange = (e: any) => {
    const value = e.target.value;
    if (e.target.name === "status") {
      setFilterStatus(value);
    } else if (e.target.name === "type") {
      setFilterType(value);
    }
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    params.set("q", value);
    params.delete("status");
    params.delete("type");
    params.delete("page");
    push(params);
  };

  return (
    <Box sx={{ pt: 2 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            Contract Repository
          </Typography>

          <MainCard sx={{ p: 1 }} sx={{ my: 2 }}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Typography variant="body2" sx={{ mr: 1 }}>

                Status:
                <Select
                  name="status"
                  value={filterStatus || ""}
                  onChange={handleFilterChange}
                  inputProps={{
                    "aria-label": "Select contract status",
                  }}
                >
                  <MenuItem value="">
                    <Box sx={{ flex: 1 }}>All</Box>
                  </MenuItem>
                  <MenuItem value="ACTIVE">
                    <Box sx={{ flex: 1 }}>Active</Box>
                  </MenuItem>
                  <MenuItem value="EXPIRED">
                    <Box sx={{ flex: 1 }}>Expired</Box>
                  </MenuItem>
                  <MenuItem value="EXPIRING_SOON">
                    <Box sx={{ flex: 1 }}>Expiring Soon</Box>
                  </MenuItem>
                  <MenuItem value="REVIEW_REQUIRED">
                    <Box sx={{ flex: 1 }}>Review Required</Box>
                  </MenuItem>
                </Select>
              </Typography>

              <Typography variant="body2" sx={{ mr: 1 }}>Type:</Typography>
              <Select
                name="type"
                value={filterType || ""}
                onChange={handleFilterChange}
                inputProps={{
                  "aria-label": "Select contract type",
                }}
              >
                <MenuItem value="">
                  <Box sx={{ flex: 1 }}>All Types</Box>
                </MenuItem>
                {/* Types would be populated from the API */}
              </Select>

              <Typography variant="body2" sx={{ mr: 1 }}>Search:</Typography>
              <Box sx={{ flex: 1, pr: 1 }}>
                <input
                  type="text"
                  value={searchQuery || ""}
                  onChange={(e: any) => handleSearchChange(e.target.value)}
                  placeholder="Search contracts..."
                  style={{ borderRadius: 1, border: "1px solid #ddd" }}
                />
              </Box>

              <FilledButton
                onClick={() => push(null)}
                disabled={loading}
                sx={{ mr: 1 }}
                variant="contained">
                Refresh
              </FilledButton>
            </Stack>
          </MainCard>

          {/* Contracts Table */}
          <MainCard>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              < /* TableIcon */ /> Contracts {contracts.length}
            </Typography>

            {loading && <LinearProgress sx={{ my: 2 }} />}

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

            {filteredContracts.length === 0 && (
              <Typography color="text.secondary">
                No contracts match the current filters. <Button component={Link} href="/contracts/create">Create your first contract</Button>.
              </Typography>
            )}

            <Table size="small" sx={{ my: 1 }}>
              <TableHeader>
                <TableRow>
                  <TableCell>Contract #</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Counterparty</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Value</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Expiry</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHeader>

              {filteredContracts.length > 0 && (
                <TableBody>
                  {filteredContracts.map((c: any, index: number) => (
                    <TableRow key={c.id} sx={{ height: 44 }}>
                      <TableCell>
                        <Box sx={{ fontWeight: 500 }}>{c.contract_number || "—"}</Box>
                      </TableCell>
                      <TableCell>
                        <Box component={Link} to={`/contracts/${c.id}/details`}>
                          {c.title || "—"}
                        </Box>
                      </TableCell>
                      <TableCell>{c.counterparty || "—"}</TableCell>
                      <TableCell>
                        {c.contract_type?.name || "—"}
                      </TableCell>
                      <TableCell>
                        {c.contract_value ? `${c.currency} ${c.contract_value}` : "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={{
                            ACTIVE: "success",
                            EXECUTED: "success",
                            EXPIRED: "error",
                            TERMINATED: "error",
                            REVIEW_REQUIRED: "warning",
                          }[c.status as keyof StatusTone] || "default"}
                        >
                          {c.status}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1}>
                          <OutlinedButton
                            component={Link}
                            to={`/contracts/${c.id}/details`}
                            sx={{ fontSize: "0.75rem" }}
                          >
                            Details
                          </OutlinedButton>
                          <Button
                            component={Link}
                            to={`/contracts/${c.id}/analysis`}
                            sx={{ fontSize: "0.75rem", ml: 1 }}
                          >
                            Analyze
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              )}

              {filteredContracts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8}>
                    <Typography color="text.secondary">
                      No contracts match the current filters.
                  </Typography>
                </TableRow>
              )}
            </Table>
          </MainCard>
        </Stack>
      </MainCard>
    </Box>
  );
}