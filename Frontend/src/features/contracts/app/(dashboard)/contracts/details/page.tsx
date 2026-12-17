"use client";

import { useState, useEffect, useParams } from "react";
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
  Chip,
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";
import { StatusBadge } from "@/components/status-badge";

export default function ContractDetailsPage() {
  const { id } = useParams();
  const [contract, setContract] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const { t, locale } = useLanguage();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch contract details
      const contractResp = await apiFetch(`/api/contracts/${id}`);
      setContract(contractResp);

      // Fetch documents
      const docsResp = await apiFetch(`/api/contracts/${id}/documents`);
      setDocuments(docsResp || []);
    } catch (reason: any) {
      setError(reason?.message || "Failed to load contract details");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(load, [load]);

  if (loading) {
    return <Box><LinearProgress sx={{ mb: 2 }} />Loading contract…</Box>;
  }

  if (error) {
    return <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>;
  }

  if (!contract) {
    return <Box><Alert severity="error">Contract not found</Alert></Box>;
  }

  return (
    <Box sx={{ pt: 2 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            {contract.title}
          </Typography>

          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ flex: 1 }}>
              <Typography variant="body2">Contract Number</Typography>
              <Typography variant="body1" sx={{ fontWeight: 500 }}>
                {contract.contract_number || "—"}
              </Typography>
            </Box>

            <Box sx={{ flex: 1, textAlign: "right" }}>
              <Typography variant="body2">Status</Typography>
              <StatusBadge tone="success">
                {contract.status}
              </StatusBadge>
            </Box>
          </Stack>

          {/* Key Details Card */}
          <MainCard sx={{ my: 2 }}>
            <Stack direction="row" spacing={2}>
              {/* Left column */}
              <Box sx={{ flex: 1, pr: 2 }}>
                <Typography variant="body2">Counterparty</Typography>
                <Typography variant="body1">{contract.counterparty || "—"}</Typography>

                <Typography variant="body2">Contract Type</Typography>
                <Typography variant="body1">{contract.contract_type?.name || "—"}</Typography>

                <Typography variant="body2">Department</Typography>
                <Typography variant="body1">{contract.department || "—"}</Typography>

                <Typography variant="body2">Owner</Typography>
                <Typography variant="body1">{contract.owner?.email || "—"}</Typography>
              </Box>

              {/* Right column */}
              <Box sx={{ flex: 1, pl: 2 }}>
                <Typography variant="body2">Effective Date</Typography>
                <Typography variant="body1">
                  {contract.effective_date ? new Date(contract.effective_date).toLocaleDateString(locale) : "—"}
                </Typography>

                <Typography variant="body2">Expiry Date</Typography>
                <Typography variant="body1">
                  {contract.expiry_date ? new Date(contract.expiry_date).toLocaleDateString(locale) : "—"}
                </Typography>

                <Typography variant="body2">Renewal Date</Typography>
                <Typography variant="body1">
                  {contract.renewal_date ? new Date(contract.renewal_date).toLocaleDateString(locale) : "—"}
                </Typography>

                <Typography variant="body2">Currency</Typography>
                <Typography variant="body1">{contract.currency || "—"}</Typography>

                <Typography variant="body2">Contract Value</Typography>
                <Typography variant="body1">
                  {contract.contract_value ? `${contract.currency} ${contract.contract_value}` : "—"}
                </Typography>
              </Box>
            </Stack>
          </MainCard>

          {/* Financial Terms Card */}
          {contract.payment_terms || contract.contract_value && (
            <MainCard>
              <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
                < /* PaymentIcon */ /> Financial Terms
              </Typography>
              <Stack direction="column" spacing={1}>
                {contract.payment_terms && (
                  <Typography variant="body2">Payment Terms</Typography>
                  <Typography variant="body1">{contract.payment_terms}</Typography>
                )}
                {contract.contract_value && (
                  <Typography variant="body2">
                    Contract Value: {contract.currency} {contract.contract_value}
                  </Typography>
                )}
              </Stack>
            </MainCard>
          )}

          {/* Documents Card */}
          <MainCard>
            <Typography variant="h6" sx={{ my: 1, display: "flex", alignItems: "center", gap: 1 }}>
              < /* FileIcon */ /> Documents {documents.length}
            </Typography>

            {documents.length === 0 && (
              <Typography color="text.secondary">
                No documents uploaded. <Button component={Link} href="/contracts/upload">
                  Upload Contract
                </Button>
              </Typography>
            )}

            <Table size="small">
              <TableHeader>
                <TableRow>
                  <TableCell>Version</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Extraction</TableCell>
                  <TableCell>AI Analysis</TableCell>
                  <TableCell>Uploaded</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHeader>

              {documents.map((d: any, i: number) => (
                <TableRow key={d.id} sx={{ height: 36 }}>
                  <TableCell>{d.version}</TableCell>
                  <TableCell>
                    <StatusBadge
                      tone={d.extraction_status === "EXTRACTED" ? "success" : d.extraction_status === "FAILED" ? "error" : "default"}
                    >
                      {d.extraction_status}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      tone={d.ai_analysis_status === "ANALYZED" ? "success" : d.ai_analysis_status === "FAILED" ? "error" : "default"}
                    >
                      {d.ai_analysis_status}
                    </StatusBadge>
                  </TableCell>
                  <TableCell>{d.uploaded_at ? new Date(d.uploaded_at).toLocaleDateString() : "—"}</TableCell>
                  <TableCell>
                    <Button
                      component={Link}
                      to={`/contracts/${id}/documents/${d.id}/details`}
                      sx={{ fontSize: "0.75rem" }}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </MainCard>

          {/* Action Buttons */}
          <Stack direction="row" spacing={2} sx={{ my: 2 }}>
            {contract.status === "DRAFT" && (
              <Button component={Link} href="/contracts/upload" variant="outlined">
                {t ? t("Add Document") : "Add Document"}
              </Button>
            )}

            {contract.status !== "EXECUTED" && contract.status !== "TERMINATED" && (
              <Button component={Link} href="/contracts/${id}/analysis" variant="contained">
                {t ? t("AI Analysis") : "AI Analysis"}
              </Button>
            )}

            <Button component={Link} href="/contracts" variant="outlined">
              {t ? t("Back to Repository") : "Back to Repository"}
            </Button>
          </Stack>
        </Stack>
      </MainCard>
    </Box>
  );
}