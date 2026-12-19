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
  Input,
  Select,
  MenuItem,
  Chip,
} from "@mui/material";
import { MainCard } from "@/mantis";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/components/language-provider";

export default function UploadContractPage() {
  const [form, setForm] = useState({
    title: "",
    contract_number: "",
    contract_type: "",
    counterparty: "",
    effective_date: "",
    expiry_date: "",
    renewal_date: "",
    currency: "INR",
    contract_value: "",
    payment_terms: "",
    department: "",
    tags: [] as string[],
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { t, locale } = useLanguage();

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const handleSelectChange = (
    value: string | null,
    name: keyof typeof form,
  ) => {
    setForm({ ...form, [name]: value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch("/api/contracts/upload", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          tags: form.tags,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (response?.status === "created") {
        setForm({
          title: "",
          contract_number: "",
          contract_type: "",
          counterparty: "",
          effective_date: "",
          expiry_date: "",
          renewal_date: "",
          currency: "INR",
          contract_value: "",
          payment_terms: "",
          department: "",
          tags: [],
        });
        setLoading(false);
        // Navigate to the newly created contract
        // In a full app, use router.push
        window.location.href = `/contracts/${response.contract_id}/details`;
      } else {
        setError(response?.message || "Failed to create contract");
        setLoading(false);
      }
    } catch (reason: any) {
      setError(reason?.message || "Failed to create contract");
      setLoading(false);
    }
  };

  return (
    <Box sx={{ pt: 2, pb: 3 }}>
      <MainCard>
        <Stack direction="column" spacing={2}>
          <Typography variant="h4" sx={{ fontWeight: 700, my: 2 }}>
            Upload Contract
          </Typography>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} sx={{ mb: 3 }}>
            <Stack direction="column" spacing={2}>
              <Typography variant="body1">Title</Typography>
              <Input
                name="title"
                value={form.title}
                onChange={handleChange}
                placeholder="Contract title"
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Contract Number</Typography>
              <Input
                name="contract_number"
                value={form.contract_number}
                onChange={handleChange}
                placeholder="INV-2024-001"
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Contract Type</Typography>
              <Select
                value={form.contract_type || ""}
                onChange={(e) =>
                  handleSelectChange(e.target.value, "contract_type")
                }
                sx={{ width: "100%" }}
              >
                <MenuItem value="">
                  <Box sx={{ flex: 1 }}>Select type</Box>
                </MenuItem>
                <MenuItem value="vendor_agreement">
                  <Box sx={{ flex: 1 }}>Vendor Agreement</Box>
                </MenuItem>
                <MenuItem value="purchase_agreement">
                  <Box sx={{ flex: 1 }}>Purchase Agreement</Box>
                </MenuItem>
                <MenuItem value="service_agreement">
                  <Box sx={{ flex: 1 }}>Service Agreement</Box>
                </MenuItem>
                <MenuItem value="lease_agreement">
                  <Box sx={{ flex: 1 }}>Lease Agreement</Box>
                </MenuItem>
                <MenuItem value="nda">
                  <Box sx={{ flex: 1 }}>NDA</Box>
                </MenuItem>
                <MenuItem value="employment">
                  <Box sx={{ flex: 1 }}>Employment Agreement</Box>
                </MenuItem>
                <MenuItem value="software_license">
                  <Box sx={{ flex: 1 }}>Software & Licensing</Box>
                </MenuItem>
              </Select>

              <Typography variant="body1">Counterparty</Typography>
              <Input
                name="counterparty"
                value={form.counterparty}
                onChange={handleChange}
                placeholder="e.g., ABC Logistics Inc."
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Department</Typography>
              <Input
                name="department"
                value={form.department}
                onChange={handleChange}
                placeholder="e.g., Legal, Procurement, Operations"
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Effective Date</Typography>
              <Input
                name="effective_date"
                type="date"
                value={form.effective_date}
                onChange={handleChange}
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Expiry Date</Typography>
              <Input
                name="expiry_date"
                type="date"
                value={form.expiry_date}
                onChange={handleChange}
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Renewal Date</Typography>
              <Input
                name="renewal_date"
                type="date"
                value={form.renewal_date}
                onChange={handleChange}
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Contract Value</Typography>
              <Input
                name="contract_value"
                value={form.contract_value}
                onChange={handleChange}
                placeholder="e.g., 50000.00"
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Currency</Typography>
              <Select
                value={form.currency || "INR"}
                onChange={(e) => handleSelectChange(e.target.value, "currency")}
                sx={{ width: "100%" }}
              >
                <MenuItem value="INR">INR (Indian Rupee)</MenuItem>
                <MenuItem value="USD">USD (US Dollar)</MenuItem>
                <MenuItem value="EUR">EUR (Euro)</MenuItem>
                <MenuItem value="GBP">GBP (British Pound)</MenuItem>
              </Select>

              <Typography variant="body1">Payment Terms</Typography>
              <Input
                name="payment_terms"
                value={form.payment_terms}
                onChange={handleChange}
                placeholder="e.g., Net 30, 2/10 net 30"
                sx={{ width: "100%" }}
              />

              <Typography variant="body1">Tags (comma-separated)</Typography>
              <Input
                name="tags"
                value={form.tags.join(", ")}
                onChange={(e: any) => {
                  const tags = e.target.value
                    .split(",")
                    .map((t: string) => t.trim())
                    .filter((t: string) => t);
                  setForm({ ...form, tags });
                }}
                placeholder="e.g., vendor, renewal, high-risk"
                sx={{ width: "100%" }}
                multiline
                rows={2}
              />

              <FilledButton type="submit" sx={{ my: 2 }}>
                {loading ? "Uploading…" : "Upload Contract"}
              </FilledButton>
            </Stack>
          </form>
        </Stack>
      </MainCard>
    </Box>
  );
}
