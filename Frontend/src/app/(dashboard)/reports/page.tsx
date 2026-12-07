"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { PageSkeleton } from "@/components/content-skeleton";
import { requestConfirmation, showNotice } from "@/components/product-dialogs";
import { LiveData } from "@/components/live-data";
import { useState, useCallback, useEffect, FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { MainCard, SelectField, DateField, SearchInput, EmptyState, LoadingSkeleton, StatusBadge, DataTable } from "@/mantis";
import { Box, Typography, Stack, Chip, Alert, Button } from "@mui/material";

const reports = ["invoice-aging", "vendor-outstanding", "exception-summary", "payment-forecast", "month-end-readiness"];

export default function ReportsPage() {
    const { t } = useLanguage();
    const [report, setReport] = useState("invoice-aging");
    const [reportResult, setReportResult] = useState<unknown>(null);
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [initialLoading, setInitialLoading] = useState(true);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");

    const load = useCallback(async () => {
        setMessage("");
        try {
            // No initial data loading for reports
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not load workspace data.");
        } finally {
            setInitialLoading(false);
        }
    }, []);
    useEffect(() => { setInitialLoading(true); void load().finally(() => setInitialLoading(false)); }, [load]);

    async function runReport() {
        setBusy(true);
        setMessage("");
        setReportResult(null);
        const params = new URLSearchParams();
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        try {
            const r = await apiFetch(`/reports/${report}?${params}`);
            const d = await r.json();
            if (!r.ok)
                setMessage(d.error?.message || "Report failed");
            else
                setReportResult(d);
        } catch (e) {
            setMessage("Report failed");
        } finally {
            setBusy(false);
        }
    }

    async function exportReport() {
        const params = new URLSearchParams({ export: "csv" });
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        try {
            const r = await apiFetch(`/reports/${report}?${params}`);
            if (!r.ok) {
                setMessage("Report export failed.");
                return;
            }
            const blob = await r.blob();
            const href = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = href;
            a.download = `kriyopay-${report}.csv`;
            a.click();
            URL.revokeObjectURL(href);
        } catch (e) {
            setMessage("Report export failed.");
        }
    }

    if (initialLoading) return <PageSkeleton label={t("Loading reports")} />;

    return (
        <Box component="main" className="w-full min-w-0 px-5 py-8 md:px-8">
            <Box component="header" sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: "12px 24px", minWidth: 0 }}>
                <Box sx={{ minWidth: 0 }}>
                    <Typography component="h1" variant="h3"
                        sx={{ display: "flex", alignItems: "center", gap: 1.5, overflowWrap: "anywhere" }}>
                        {t("Operational reports")}
                    </Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.75 }}>
                        {t("View date-filterable payable, aging, exception, forecast, and month-end readiness reports.")}
                    </Typography>
                </Box>
            </Box>

            {message && <WorkflowFeedback message={message} onRefresh={load}/>}
            <LiveData onRefresh={() => runReport()} paused={busy} interval={30000} />

            <MainCard variant="outlined" className="p-4">
                <Box className="flex flex-wrap items-end gap-3">
                    <Box className="text-xs font-semibold">
                        {t("Report")}
                        <SelectField
                            name="report"
                            label={t("Report")}
                            value={report}
                            onChange={e => setReport((e.target as HTMLSelectElement).value)}
                            native
                            size="small"
                            sx={{ mt: 2, display: "block" }}
                            options={reports.map(x => ({ value: x, label: x }))}
                        />
                    </Box>
                    <Box className="text-xs font-semibold">
                        {t("From")}
                        <DateField name="from" label={t("From")} value={from} onChange={setFrom} size="small" sx={{ mt: 2, display: "block" }} />
                    </Box>
                    <Box className="text-xs font-semibold">
                        {t("To")}
                        <DateField name="to" label={t("To")} value={to} onChange={setTo} size="small" sx={{ mt: 2, display: "block" }} />
                    </Box>
                    <Button variant="contained" color="primary" disabled={busy} onClick={runReport} className="rounded-lg bg-forest px-4 py-2 text-xs font-semibold text-white">
                        {busy ? t("Running…") : t("Run report")}
                    </Button>
                    <Button variant="outlined" disabled={busy} onClick={exportReport} className="rounded-lg border border-line px-4 py-2 text-xs font-semibold">
                        {t("Export CSV")}
                    </Button>
                </Box>
            </MainCard>

            {reportResult !== null && (
                <MainCard variant="outlined" className="mt-4 p-5 overflow-auto">
                    <Typography variant="body2" component="pre" className="overflow-auto rounded-xl border border-line bg-white p-5 text-xs">
                        {JSON.stringify(reportResult, null, 2)}
                    </Typography>
                </MainCard>
            )}
        </Box>
    );
}