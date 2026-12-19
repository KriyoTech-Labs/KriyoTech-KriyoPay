"use client";

import { useEffect, useState } from "react";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import { X } from "lucide-react";
import { RegisterState } from "@/components/enterprise-page";
import { ListPagination } from "@/components/list-pagination";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  WorkspaceRegister,
  type Register,
} from "@/components/workspace-register";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";
import { apiError } from "@/lib/finance";
import { activeRegisterFilters } from "@/lib/register-filters";

const accounts: Register = {
  name: "Chart of accounts",
  endpoint: "/accounting/accounts",
  filters: activeRegisterFilters,
  columns: [
    ["code", "Code"],
    ["name", "Account"],
    ["account_type", "Type"],
    ["normal_balance", "Normal balance"],
    ["is_active", "Status"],
  ],
};
const journalTones: Record<string, StatusTone> = {
  DRAFT: "neutral",
  POSTED: "success",
  REVERSED: "information",
  VOIDED: "neutral",
};
const journal: Register = {
  name: "Journal entries",
  endpoint: "/accounting/journal",
  dateRange: true,
  numeric: ["total_debit", "total_credit"],
  status: { field: "status", tones: journalTones },
  filters: [
    ["DRAFT", "Draft"],
    ["POSTED", "Posted"],
    ["REVERSED", "Reversed"],
    ["VOIDED", "Voided"],
  ],
  columns: [
    ["entry_number", "Entry"],
    ["date", "Date"],
    ["description", "Description"],
    ["status", "Status"],
    ["total_debit", "Debit"],
    ["total_credit", "Credit"],
  ],
};
type JournalDetail = {
  count: number;
  entry: {
    number: string;
    date: string;
    description: string;
    reference: string;
    status: string;
    posted_at: string | null;
    total_debit: string;
    total_credit: string;
  };
  results: {
    id: string;
    number: number;
    account_code: string | null;
    account_name: string | null;
    description: string;
    debit: string;
    credit: string;
  }[];
};

export function AccountingWorkspace() {
  const { t, locale } = useLanguage();
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<JournalDetail>();
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [revision, setRevision] = useState(0);

  function open(id: string) {
    setDetail(undefined);
    setError("");
    setPage(0);
    setSelected(id);
  }

  useEffect(() => {
    const closeOnBranchChange = () => {
      setSelected("");
      setDetail(undefined);
    };
    window.addEventListener("kriyopay:branch-change", closeOnBranchChange);
    return () =>
      window.removeEventListener("kriyopay:branch-change", closeOnBranchChange);
  }, []);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setDetail(undefined);
    setError("");
    apiFetch(
      `/accounting/journal/${selected}?page=${page + 1}&page_size=${pageSize}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!controller.signal.aborted) {
          if (!response.ok || !body?.entry)
            throw new Error(
              apiError(body, "Could not load this journal entry."),
            );
          setDetail(body);
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [selected, page, pageSize, revision]);

  function displayDate(value: string) {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      ...(value.length === 10 ? { timeZone: "UTC" } : {}),
    }).format(new Date(value));
  }

  return (
    <WorkspaceRegister
      title="Accounting"
      description="Review your chart of accounts and journal entries."
      registers={[
        accounts,
        {
          ...journal,
          onOpenRecord: open,
          openRecordLabel: "Open journal entry",
        },
      ]}
    >
      <Drawer
        anchor="right"
        open={!!selected}
        onClose={() => setSelected("")}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-modal": true,
            "aria-labelledby": "journal-entry-title",
            sx: { width: { xs: "100%", md: 720 }, p: { xs: 2, sm: 3 } },
          },
        }}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <h2 className="text-xl font-semibold" id="journal-entry-title">
            {detail?.entry.number || t("Journal entry")}
          </h2>
          <IconButton
            onClick={() => setSelected("")}
            aria-label={t("Close details")}
          >
            <X size={20} />
          </IconButton>
        </div>
        <RegisterState
          loading={!detail && !error}
          error={error}
          empty={false}
          onRetry={() => setRevision((value) => value + 1)}
        >
          {detail && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge
                  status={detail.entry.status}
                  tone={journalTones[detail.entry.status] || "neutral"}
                  label={t(
                    journal.filters?.find(
                      ([key]) => key === detail.entry.status,
                    )?.[1] || detail.entry.status,
                  )}
                />
                <span className="text-sm text-muted-foreground">
                  {displayDate(detail.entry.date)}
                </span>
              </div>
              <p className="my-4 whitespace-pre-wrap break-words text-sm">
                {detail.entry.description}
              </p>
              <dl className="mb-4 grid grid-cols-2 gap-3 border-y py-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">{t("Total debit")}</dt>
                  <dd className="font-semibold tabular-nums">
                    {detail.entry.total_debit}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("Total credit")}</dt>
                  <dd className="font-semibold tabular-nums">
                    {detail.entry.total_credit}
                  </dd>
                </div>
                {detail.entry.reference && (
                  <div>
                    <dt className="text-muted-foreground">{t("Reference")}</dt>
                    <dd className="break-words">{detail.entry.reference}</dd>
                  </div>
                )}
                {detail.entry.posted_at && (
                  <div>
                    <dt className="text-muted-foreground">{t("Posted on")}</dt>
                    <dd>{displayDate(detail.entry.posted_at)}</dd>
                  </div>
                )}
              </dl>
              <div className="enterprise-panel overflow-hidden">
                <div
                  className="overflow-x-auto"
                  tabIndex={0}
                  role="region"
                  aria-label={t("Journal lines")}
                >
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="p-3" scope="col">
                          {t("Account")}
                        </th>
                        <th className="p-3" scope="col">
                          {t("Description")}
                        </th>
                        <th className="p-3 text-right" scope="col">
                          {t("Debit")}
                        </th>
                        <th className="p-3 text-right" scope="col">
                          {t("Credit")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.results.map((line) => (
                        <tr key={line.id} className="border-t">
                          <td className="min-w-32 p-3">
                            {[line.account_code, line.account_name]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </td>
                          <td className="min-w-32 p-3">
                            {line.description || "—"}
                          </td>
                          <td className="whitespace-nowrap p-3 text-right tabular-nums">
                            {line.debit}
                          </td>
                          <td className="whitespace-nowrap p-3 text-right tabular-nums">
                            {line.credit}
                          </td>
                        </tr>
                      ))}
                      {!detail.results.length && (
                        <tr>
                          <td colSpan={4} className="p-3 text-muted-foreground">
                            {t("No journal lines")}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <ListPagination
                  count={detail.count}
                  page={page}
                  pageSize={pageSize}
                  label={t("Journal line pagination")}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPage(0);
                    setPageSize(size);
                  }}
                />
              </div>
            </>
          )}
        </RegisterState>
      </Drawer>
    </WorkspaceRegister>
  );
}
