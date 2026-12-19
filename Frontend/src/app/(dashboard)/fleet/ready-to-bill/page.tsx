"use client";
import { useLanguage } from "@/components/language-provider";
import { useContext } from "react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

import { Button } from "@mui/material";
import { ArrowRight, FileText } from "lucide-react";
import Link from "next/link";
import { ReadyToBillQueue } from "@/components/ready-to-bill-queue";
import { EnterprisePage } from "@/components/enterprise-page";

export default function ReadyToBillPage() {
  const { t } = useLanguage();
  const access = useContext(WorkspaceAccessContext);
  return (
    <EnterprisePage
      title="Ready to Bill"
      description="Resolve billing holds on delivered trips and review the resulting invoice drafts."
      actions={
        <>
          {canOpenWorkspacePage("/fleet/contracts", access) && (
            <Button
              component={Link}
              href="/fleet/contracts"
              variant="outlined"
              startIcon={<FileText size={16} aria-hidden />}
            >
              {t("Contracts & rates")}
            </Button>
          )}
          {canOpenWorkspacePage("/fleet/customer-invoices", access) && (
            <Button
              component={Link}
              href="/fleet/customer-invoices"
              variant="contained"
              endIcon={<ArrowRight size={16} aria-hidden />}
            >
              {t("Customer invoices")}
            </Button>
          )}
        </>
      }
    >
      <ReadyToBillQueue />
    </EnterprisePage>
  );
}
