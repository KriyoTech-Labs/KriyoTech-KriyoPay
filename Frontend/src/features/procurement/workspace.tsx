"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { ImportControls } from "@/components/import-controls";
import { ProcurementControls } from "@/components/procurement-controls";
import { ServiceAcceptance } from "@/components/service-acceptance";
import {
  WorkspaceRegister,
  type Register,
} from "@/components/workspace-register";
import { Button } from "@/components/ui/button";

const purchaseOrders: Register = {
  name: "Purchase orders",
  endpoint: "/purchase-orders/register",
  dateRange: true,
  numeric: ["revision"],
  columns: [
    ["number", "Purchase order"],
    ["vendor__name", "Supplier"],
    ["order_date", "Order date"],
    ["status", "Status"],
    ["revision", "Revision"],
  ],
  filters: [
    ["DRAFT", "Draft"],
    ["PENDING_APPROVAL", "Pending approval"],
    ["APPROVED", "Approved"],
    ["CANCELLED", "Cancelled"],
  ],
  status: {
    field: "status",
    tones: {
      DRAFT: "neutral",
      PENDING_APPROVAL: "warning",
      APPROVED: "success",
      CANCELLED: "neutral",
    },
  },
};
const goodsReceipts: Register = {
  name: "Goods received notes",
  endpoint: "/grns/register",
  dateRange: true,
  columns: [
    ["number", "Receipt"],
    ["vendor__name", "Supplier"],
    ["received_at", "Received date"],
    ["quality_status", "Quality status"],
    ["service_accepted", "Service accepted"],
  ],
  filters: [
    ["PENDING", "Pending"],
    ["ACCEPTED", "Accepted"],
    ["PARTIAL", "Partial"],
    ["REJECTED", "Rejected"],
  ],
  status: {
    field: "quality_status",
    tones: {
      PENDING: "warning",
      ACCEPTED: "success",
      PARTIAL: "warning",
      REJECTED: "critical",
    },
  },
};

export function ProcurementWorkspace({ kind }: { kind: "po" | "grn" }) {
  const { t } = useLanguage();
  const [recordRequest, setRecordRequest] = useState<{ id: string }>();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsLoaded, setToolsLoaded] = useState(false);
  const purchase = kind === "po";
  const register = purchase ? purchaseOrders : goodsReceipts;
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get(
      purchase ? "order" : "receipt",
    );
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      setToolsLoaded(true);
      setToolsOpen(true);
    }
  }, [purchase]);
  return (
    <WorkspaceRegister
      title={register.name}
      description={
        purchase
          ? "Track supplier orders, approvals, and revisions used in invoice matching."
          : "Review goods received, inspection status, and service acceptance."
      }
      registers={[
        {
          ...register,
          openRecordLabel: purchase ? "Open order" : "Open receipt",
          onOpenRecord: (id) => {
            setRecordRequest({ id });
            setToolsLoaded(true);
            setToolsOpen(true);
          },
        },
      ]}
    >
      <section className="enterprise-panel p-4">
        <Button
          type="button"
          variant="outline"
          aria-expanded={toolsOpen}
          aria-controls="procurement-workflows"
          onClick={() => {
            setToolsLoaded(true);
            setToolsOpen((value) => !value);
          }}
        >
          {t(
            toolsOpen
              ? "Hide procurement tools"
              : purchase
                ? "Manage and import purchase orders"
                : "Manage and import goods receipts",
          )}
        </Button>
        <div id="procurement-workflows" hidden={!toolsOpen}>
          {toolsLoaded && (
            <>
              <ImportControls kind={purchase ? "purchase-orders" : "grns"} />
              <ProcurementControls kind={kind} recordRequest={recordRequest} />
              {!purchase && <ServiceAcceptance />}
            </>
          )}
        </div>
      </section>
    </WorkspaceRegister>
  );
}
