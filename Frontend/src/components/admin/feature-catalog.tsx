"use client";
import { ProviderMessage } from "@/components/provider-message";
import { useLanguage, translateLabel } from "@/components/language-provider";
import Image from "next/image";
import { useState, useMemo, useEffect } from "react";
import { apiFetch } from "@/lib/api";
import { useAdminIdentity } from "@/components/admin/admin-context";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CircleDollarSign,
  Search,
  ChevronDown,
  ChevronUp,
  Info,
  AlertTriangle,
  CheckCircle,
  XCircle,
  HelpCircle,
  Tag,
  Zap,
  Shield,
  Truck,
  UserCheck,
  CreditCard,
  Package,
  Brain,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { iconProducts, productIconUrl } from "@/lib/icon-products";
import { workspacePageFeatureKeys } from "@/lib/navigation-access";

export type CatalogFeature = {
  key: string;
  name: string;
  description: string;
  solution_name?: string;
  monthly_price?: number | null;
  price_basis?: string;
  dependencies?: string[];
  tags?: string[];
};

export const featurePrice = (price?: number | null, priceBasis?: string) => {
  if (price == null) return "Not priced";
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(price / 100);
  const basis = priceBasis === "VEHICLE" ? "/vehicle/mo" : "/company/mo";
  return `${formatted} ${basis}`;
};

const SOLUTION_ICONS: Record<string, React.ElementType> = {
  InvoiceFlow: FileText,
  Transport: Truck,
  DriverFinance: UserCheck,
  Finance: CreditCard,
  KriyoHR: UserCheck,
  Procure: Package,
  Reconcile: Shield,
  SettleView: CheckCircle,
  Other: Tag,
};

const SOLUTION_DESCRIPTIONS: Record<string, string> = {
  InvoiceFlow:
    "Core AP automation — invoice capture, extraction, approval workflows, and vendor management.",
  Procure:
    "Procurement & PO/GRN matching — purchase orders, goods receipts, and 3-way matching.",
  Reconcile:
    "Bank reconciliation & payment tracking — match payments, reconcile statements, track settlements.",
  SettleView:
    "Settlement review — shared payment workspace for reconciliation evidence and vendor collaboration.",
  Transport:
    "Fleet operations — tracking, dispatch, trips, fuel, maintenance, compliance, and driver app.",
  DriverFinance:
    "Driver & freight finance — salaries, advances, customer billing, freight reconciliation.",
  Finance:
    "Payments & banking — FASTag, fuel cards, UPI virtual accounts, bank payouts, reconciliation.",
  KriyoHR:
    "People operations — employee records, attendance, leave, payroll, recruitment, and performance.",
};

const catalogCategories = {
  InvoiceFlow: "Supplier invoice operations",
  Procure: "Procurement",
  Reconcile: "Payment reconciliation",
  SettleView: "Settlement review",
  Transport: "Fleet operations",
  DriverFinance: "Driver and freight finance",
  Finance: "Payments and banking",
  KriyoHR: "KriyoHR",
  Other: "Other features",
} as const;

const editableCategories = [
  "InvoiceFlow",
  "Procure",
  "Reconcile",
  "SettleView",
  "Transport",
  "DriverFinance",
  "KriyoHR",
] as const;
const productGroups: Array<{
  name: string;
  label: string;
  description?: string;
  iconSrc?: string;
  featureKeys: Set<string>;
}> = iconProducts.map((product) => ({
  name: product.slug,
  label: product.name,
  description: product.description,
  iconSrc: productIconUrl(product.slug),
  featureKeys: new Set(
    product.workflows.flatMap((workflow) =>
      workspacePageFeatureKeys(workflow.href),
    ),
  ),
}));
const kriyohrFeatureKeys = new Set([
  "employee_management", "payroll_processing", "attendance_tracking",
  "performance_review", "leave_management", "hr_reports", "onboarding",
  "offboarding", "compensation_management", "employee_self_service",
  "recruitment_management",
]);
productGroups.push({
  name: "kriyohr",
  label: "KriyoHR",
  description: SOLUTION_DESCRIPTIONS.KriyoHR,
  iconSrc: "/product-icons/kriyohr.svg",
  featureKeys: kriyohrFeatureKeys,
});
// Keep the HR controls near the top of the company access panel.
productGroups.unshift(...productGroups.splice(productGroups.findIndex(group => group.name === "kriyohr"), 1));
const productFeatureKeys = new Set(
  productGroups.flatMap((group) => [...group.featureKeys]),
);

type FeatureGroup<T> = {
  name: string;
  label: string;
  description?: string;
  iconSrc?: string;
  features: T[];
};

export function groupFeatures<
  T extends Pick<CatalogFeature, "key" | "solution_name">,
>(features: T[]): FeatureGroup<T>[] {
  const groups: FeatureGroup<T>[] = productGroups.map(
    ({ featureKeys, ...group }) => ({
      ...group,
      features: features.filter((feature) => featureKeys.has(feature.key)),
    }),
  );
  const remaining = features.filter(
    (feature) => !productFeatureKeys.has(feature.key),
  );
  for (const [name, label] of Object.entries(catalogCategories)) {
    const members = remaining.filter(({ solution_name }) => {
      const category =
        solution_name && Object.hasOwn(catalogCategories, solution_name)
          ? solution_name
          : "Other";
      return category === name;
    });
    if (members.length)
      groups.push({
        name,
        label,
        description: SOLUTION_DESCRIPTIONS[name],
        features: members,
      });
  }
  return groups;
}

function catalogCategoryLabel(value: string) {
  return Object.hasOwn(catalogCategories, value)
    ? catalogCategories[value as keyof typeof catalogCategories]
    : value;
}

export const FEATURE_DETAILS: Record<
  string,
  {
    description: string;
    useCase: string;
    dependencies?: string[];
    tags?: string[];
    solution_name?: string;
    price_basis?: string;
    monthly_price?: number;
  }
> = {
  // InvoiceFlow
  invoice_upload: {
    description: "Upload supplier invoices via drag-drop, email, or API.",
    useCase: "Digitize paper invoices for processing.",
  },
  ai_extraction: {
    description:
      "AI-powered OCR extracts header, line items, and tax details from PDFs/images.",
    useCase: "Eliminate manual data entry; 95%+ accuracy on standard invoices.",
  },
  email_invoice_intake: {
    description:
      "Dedicated email inbox auto-forwards invoices to processing pipeline.",
    useCase: "Vendors email invoices directly; no portal login needed.",
  },
  po_grn_matching: {
    description:
      "3-way match: PO ↔ GRN ↔ Invoice. Flags quantity/price mismatches.",
    useCase: "Prevent overbilling; auto-approve matched invoices.",
  },
  duplicate_detection: {
    description:
      "Detects duplicate invoices by vendor, number, date, and amount.",
    useCase: "Block duplicate payments automatically.",
  },
  approval_workflow: {
    description:
      "Configurable multi-step approval chains with amount-based routing.",
    useCase:
      "Route high-value invoices to finance head; auto-approve low-value.",
  },
  multi_level_approval: {
    description:
      "Support for parallel and sequential approvers with delegation.",
    useCase: "Complex org structures with department + finance approvals.",
  },
  auto_approval: {
    description:
      "Rules to auto-approve invoices matching PO/GRN within tolerance.",
    useCase: "Straight-through processing for matched, low-risk invoices.",
  },
  credit_debit_notes: {
    description:
      "Create and track credit/debit notes against original invoices.",
    useCase: "Handle returns, discounts, and post-invoice adjustments.",
  },
  custom_fields: {
    description:
      "Add custom metadata fields to invoices, vendors, and workflows.",
    useCase: "Capture project codes, cost centers, or compliance tags.",
  },
  bulk_actions: {
    description:
      "Bulk approve, reject, export, or assign multiple invoices at once.",
    useCase: "Month-end processing of hundreds of invoices.",
  },
  api_access: {
    description:
      "REST API for invoice submission, status queries, and webhook callbacks.",
    useCase: "Integrate with ERP, custom portals, or RPA bots.",
  },
  advanced_reports: {
    description:
      "AP aging, vendor performance, cash flow forecasts, and audit trails.",
    useCase: "Monthly finance reviews and audit compliance.",
  },
  whatsapp_intake: {
    description:
      "Vendors submit invoices via WhatsApp; bot extracts and validates.",
    useCase: "MSME vendors without email/API access.",
  },
  sso: {
    description:
      "SAML/OIDC single sign-on with Azure AD, Google Workspace, Okta.",
    useCase: "Enterprise identity management and access control.",
  },
  priority_support: {
    description:
      "Dedicated Slack/email channel with 4-hour SLA during business hours.",
    useCase: "Critical issue resolution for high-volume AP teams.",
  },
  documents: {
    description:
      "Centralized document storage with versioning and access controls.",
    useCase:
      "Attach contracts, certificates, and supporting docs to vendors/invoices.",
  },
  invoices: {
    description: "Invoice lifecycle management — create, track, and reconcile.",
    useCase: "End-to-end invoice visibility from receipt to payment.",
  },
  vendor_management: {
    description:
      "Vendor master data, onboarding, compliance checks, and performance scores.",
    useCase: "Single source of truth for vendor information.",
  },
  eway_bill: {
    description: "Generate E-way bills directly from validated invoices/GRNs.",
    useCase: "Compliance for inter-state goods movement (₹50K+).",
  },
  einvoice: {
    description: "IRN generation via GSP; auto-populate invoice with QR code.",
    useCase: "Mandatory for B2B >₹5Cr; auto-compliance.",
  },
  gstr2b_matcher: {
    description: "Auto-match purchase invoices against GSTR-2B for ITC claims.",
    useCase: "Maximize input tax credit; reduce manual reconciliation.",
  },
  vahan_sarathi: {
    description: "Verify vehicle RC and driver license via VAHAN/SARATHI APIs.",
    useCase: "Compliance for fleet onboarding and trip authorization.",
  },
  erp: {
    description:
      "Pre-built connectors for Tally, SAP, Oracle, NetSuite, Zoho Books.",
    useCase: "Sync invoices, payments, and vendor data to ERP.",
  },
  whitelabel: {
    description:
      "Custom domain, branding, email templates, and white-label mobile app.",
    useCase: "Offer KriyoConnect as your own branded product.",
  },
  approvals: {
    description:
      "Approval engine with rules, delegation, and escalation timers.",
    useCase: "Governance for spend approvals across departments.",
  },
  approvals_rules: {
    description:
      "Rule builder for auto-routing based on amount, vendor, project, or custom fields.",
    useCase: "Dynamic approval paths without code changes.",
  },
  exports: {
    description:
      "Scheduled CSV/Excel/PDF exports of invoices, payments, and reports.",
    useCase: "Feed data to BI tools or external auditors.",
  },
  audit: {
    description:
      "Immutable audit log of all invoice actions, approvals, and changes.",
    useCase: "SOX/compliance audit trail with timestamps and user IDs.",
  },
  notifications: {
    description:
      "Real-time in-app, email, and WhatsApp notifications for status changes.",
    useCase: "Keep approvers and vendors informed automatically.",
  },
  communications: {
    description:
      "Threaded comments, @mentions, and vendor communication history per invoice.",
    useCase: "Resolve discrepancies without leaving the platform.",
  },
  phase3: {
    description:
      "Advanced AI features: predictive coding, anomaly detection, smart routing.",
    useCase: "Next-gen AP automation with ML-driven insights.",
  },
  analytics: {
    description:
      "Dashboard widgets: AP aging, cash flow, vendor risk, team productivity.",
    useCase: "Real-time visibility for CFO and AP managers.",
  },
  approvals_delegation: {
    description: "Temporary approval delegation during leave or travel.",
    useCase: "Business continuity for approval workflows.",
  },

  // Transport
  fleet_management: {
    description:
      "Master gate for all fleet features. Enables vehicle/driver master data.",
    useCase: "Required parent feature for any fleet functionality.",
    dependencies: [],
  },
  control_tower: {
    description:
      "Logistics Control Tower: live fleet tracking, exception management, alerts, actions, predictive analytics.",
    useCase: "Centralized command center for transportation operations.",
    solution_name: "Transport",
    dependencies: ["fleet_management"],
  },
  fleet_tracking: {
    description:
      "Real-time GPS tracking, location history, geofence alerts, route deviation.",
    useCase: "Live visibility of all vehicles; trip replay for disputes.",
  },
  fleet_geofencing: {
    description:
      "Create geofences (yards, client sites, fuel stations) with entry/exit alerts.",
    useCase: "Automate arrival/departure logging; prevent unauthorized use.",
  },
  fleet_dispatch: {
    description:
      "AI-powered dispatch recommendations, load-vehicle matching, route optimization.",
    useCase: "Reduce empty runs; maximize vehicle utilization.",
  },
  fleet_trips: {
    description:
      "End-to-end trip lifecycle: planning, execution, POD, billing, settlement.",
    useCase: "Complete trip management from order to invoice.",
  },
  fleet_assets: {
    description:
      "Vehicle & driver registry: specs, documents, insurance, fitness, permits.",
    useCase: "Centralized asset master; expiry alerts for compliance.",
  },
  fleet_fuel: {
    description:
      "Fuel logs, efficiency analysis, theft detection, fuel card integration.",
    useCase: "Control fuel costs (30-40% of fleet opex); detect anomalies.",
  },
  fleet_maintenance: {
    description:
      "Preventive schedules, work orders, parts consumption, vendor management.",
    useCase: "Reduce breakdowns; extend asset life; compliance records.",
  },
  fleet_documents: {
    description:
      "Vehicle docs (RC, insurance, fitness, permit, PUC) with expiry tracking.",
    useCase: "Never miss a renewal; digital docs for roadside checks.",
  },
  fleet_orders: {
    description:
      "CRM sales pipeline, quotation tracking, customer rates and contracts, and transport orders.",
    useCase:
      "Turn an accepted quotation into a transport order and track it through dispatch and delivery.",
  },
  fleet_return_loads: {
    description: "Return load marketplace, booking, and backhaul optimization.",
    useCase: "Monetize empty return trips; 15-20% revenue uplift.",
  },
  fleet_docks: {
    description: "Dock scheduling, appointment management, detention tracking.",
    useCase: "Reduce wait times; bill detention charges accurately.",
  },
  fleet_exceptions: {
    description:
      "Alerts for overspeed, harsh braking, idling, route deviation, geofence breach.",
    useCase: "Driver behavior monitoring; safety compliance.",
  },
  fleet_portal: {
    description:
      "Customer shipment tracking portal with live ETA, POD, and documents.",
    useCase: "Self-service visibility for shippers; reduce support calls.",
  },
  fleet_notifications: {
    description:
      "Automated WhatsApp/SMS/email for trip events, delays, delivery confirmation.",
    useCase: "Proactive communication with customers and drivers.",
  },
  fleet_reports: {
    description:
      "Utilization, profitability, fuel efficiency, maintenance cost per km, driver scorecards.",
    useCase: "Data-driven fleet optimization decisions.",
  },
  fleet_driver_app: {
    description:
      "Driver mobile app: trips, navigation, POD capture, expenses, chat.",
    useCase: "Paperless driver workflow; real-time field data.",
  },
  fleet_fastag: {
    description:
      "FASTag recharge, balance monitoring, toll expense allocation per trip.",
    useCase: "Automate toll payments; allocate costs to trips/customers.",
  },
  tyre_management: {
    description:
      "Tyre lifecycle: fitment, rotation, retread tracking, cost per km analysis.",
    useCase:
      "Extend tyre life (2nd largest cost after fuel); safety compliance.",
  },
  tyre_rotation: {
    description:
      "Automated rotation schedules based on km/axle position; history tracking.",
    useCase: "Even wear; maximize tyre investment.",
  },
  tyre_retread: {
    description:
      "Retread management: casing tracking, vendor, cost, warranty, performance.",
    useCase: "50% cost of new tyre; track retread quality.",
  },
  tyre_analytics: {
    description:
      "Cost per km, brand comparison, premature failure analysis, budget forecasting.",
    useCase: "Data-driven tyre procurement decisions.",
  },
  workshop_management: {
    description:
      "In-house workshop: work orders, technician scheduling, bay management, time tracking.",
    useCase: "Control maintenance quality and cost; technician productivity.",
  },
  spare_parts_inventory: {
    description:
      "Parts master, stock levels, reorder points, consumption tracking, valuation.",
    useCase: "Prevent stockouts; optimize inventory carrying cost.",
  },
  stock_alerts: {
    description:
      "Low stock, expiry, and slow-moving alerts with auto-PO suggestions.",
    useCase: "Just-in-time parts availability.",
  },
  stock_movements: {
    description:
      "GRN, issue, transfer, adjustment, and physical count with audit trail.",
    useCase: "Complete inventory visibility and accountability.",
  },
  incident_management: {
    description:
      "Accident/breakdown reporting, claims workflow, root cause analysis, corrective actions.",
    useCase: "Reduce incident recurrence; insurance claim support.",
  },
  roadside_assistance: {
    description:
      "Vendor network for towing, repair, tyre service; SLA tracking and cost control.",
    useCase: "Minimize downtime; negotiated rates with providers.",
  },
  incident_timeline: {
    description:
      "Chronological incident timeline with photos, notes, approvals, and documents.",
    useCase: "Complete incident record for insurance and compliance.",
  },
  ai_route_estimator: {
    description:
      "AI predicts trip cost: fuel, toll, driver, maintenance, margin. Learns from history.",
    useCase: "Accurate quoting; protect margins on new lanes.",
  },
  ai_fuel_anomaly: {
    description:
      "ML detects fuel theft, siphoning, card misuse, efficiency drops. Real-time alerts.",
    useCase: "Save 3-5% fuel cost; deter pilferage.",
  },
  ai_copilot: {
    description:
      "NVIDIA-powered chat in the AI Assistant sidebar and bottom-right launcher.",
    useCase:
      "Look up live transport orders, trips, and vehicle availability when the respective modules are enabled. Role and branch permissions apply.",
  },
  whatsapp_bot_driver: {
    description:
      "Driver WhatsApp bot: trip updates, expense submit, leave request, document upload.",
    useCase: "Drivers without app; vernacular support.",
  },
  whatsapp_bot_vendor: {
    description:
      "Vendor bot: load offers, bid submission, status updates, payment tracking.",
    useCase: "Transparent vendor collaboration; reduce calls.",
  },
  whatsapp_bot_customer: {
    description:
      "Customer bot: book loads, track shipments, get POD, raise queries.",
    useCase: "Self-service customer experience; reduce support load.",
  },

  // DriverFinance
  fleet_driver_finance: {
    description:
      "Driver salary structures: fixed, per-km, per-trip, incentives, deductions.",
    useCase: "Flexible pay models; accurate payslip generation.",
  },
  fleet_customer_billing: {
    description:
      "Customer invoicing: trip-based, contract, detention, fuel surcharge, GST.",
    useCase: "Automated billing from trip completion; reduce revenue leakage.",
  },
  fleet_freight_reconciliation: {
    description:
      "Match vendor freight bills against trips; flag short/excess payments.",
    useCase: "Control 3rd-party transport spend; vendor accountability.",
  },
  driver_scorecards: {
    description:
      "Safety, efficiency, compliance, and utilization scores with rankings.",
    useCase: "Performance-based incentives; identify training needs.",
  },
  driver_safety_events: {
    description:
      "Harsh driving, fatigue, overspeed, seatbelt — from telematics/camera.",
    useCase: "Proactive safety coaching; reduce accidents.",
  },
  driver_bonuses: {
    description:
      "Bonus schemes: fuel efficiency, on-time, safety, utilization, referral.",
    useCase: "Align driver incentives with fleet KPIs.",
  },
  driver_analytics: {
    description:
      "Driver P&L: revenue, cost (fuel, salary, maintenance), profit per driver/month.",
    useCase: "Identify top/bottom performers; optimize crew allocation.",
  },

  // Finance
  payment_tracking: {
    description:
      "Track payment status: scheduled, sent, received, reconciled, failed.",
    useCase: "Cash flow visibility; follow up on overdue payments.",
  },
  bank_reconciliation: {
    description:
      "Auto-match bank statements to payments; handle fees, FX, partial payments.",
    useCase: "Close books faster; 90%+ auto-match rate.",
  },
  payments: {
    description:
      "Payment initiation: UPI, NEFT, RTGS, IMPS; batch payments; approval workflow.",
    useCase: "Secure vendor payments with dual authorization.",
  },
  settlements: {
    description:
      "Vendor/driver settlement statements: trips, deductions, advances, net payable.",
    useCase: "Transparent weekly/monthly settlements; reduce disputes.",
  },
  fastag_reconciliation: {
    description:
      "Match FASTag toll transactions to trips; detect personal use, missing tolls.",
    useCase: "Control toll costs; allocate accurately to trips.",
  },
  fuel_card_integration: {
    description:
      "IOCL/HPCL/BPCL fuel card API: transactions, limits, vehicle/driver mapping.",
    useCase: "Eliminate fuel reimbursement fraud; real-time controls.",
  },
  bank_payouts: {
    description:
      "RazorpayX/ICICI direct bank transfers to vendors/drivers; bulk payouts.",
    useCase: "Same-day settlements; reduce payment ops overhead.",
  },
  upi_virtual_accounts: {
    description:
      "Dynamic UPI VPA per vendor/customer; auto-reconcile incoming payments.",
    useCase: "Instant payment confirmation; zero manual matching.",
  },

  // Procure
  procurement: {
    description: "Purchase requisition → PO → GRN → Invoice matching workflow.",
    useCase: "Controlled procurement with budget checks.",
  },
  matching: {
    description:
      "2-way (PO↔Invoice) and 3-way (PO↔GRN↔Invoice) matching with tolerances.",
    useCase: "Auto-approve matched; route exceptions for review.",
  },
  exceptions: {
    description:
      "Exception queue for price/quantity mismatches, missing GRN, duplicate PO.",
    useCase: "Collaborative resolution with requester and vendor.",
  },
  vendor_portal: {
    description:
      "Vendor self-service: PO acknowledgment, ASN, invoice submission, payment status.",
    useCase: "Reduce vendor emails; improve data accuracy.",
  },
  ai_review: {
    description:
      "AI reviews invoices for compliance, duplicates, policy violations, tax errors.",
    useCase: "Pre-approval quality gate; reduce auditor findings.",
  },

  // Reconcile / SettleView
  settlement_review: {
    description:
      "Collaborative settlement workspace: shared docs, comments, approval chain.",
    useCase: "Resolve payment disputes with vendors transparently.",
  },

  // KriyoHR
  employee_management: {
    description:
      "Manage employee records, profiles, departments, and organizational structure.",
    useCase: "Track employee information and organizational hierarchy.",
    price_basis: "COMPANY",
    monthly_price: 49900,
  },
  payroll_processing: {
    description:
      "Process monthly salary cycles, generate payslips, and handle tax calculations.",
    useCase: "Automate salary disbursement and tax compliance.",
    price_basis: "COMPANY",
    monthly_price: 99900,
  },
  attendance_tracking: {
    description:
      "Track employee attendance, leaves, overtime, and shift schedules.",
    useCase: "Monitor work hours and manage leave requests.",
    price_basis: "COMPANY",
    monthly_price: 24900,
  },
  performance_review: {
    description:
      "Conduct performance reviews, set goals, and track employee achievements.",
    useCase: "Evaluate employee performance and development.",
    price_basis: "COMPANY",
    monthly_price: 14900,
  },
  leave_management: {
    description:
      "Manage employee leave types, approvals, and accrual balances.",
    useCase: "Handle sick leave, vacation, and other absence types.",
    price_basis: "COMPANY",
    monthly_price: 19900,
  },
  hr_reports: {
    description:
      "Generate HR reports: headcount, turnover, department stats, and compliance.",
    useCase: "Provide HR analytics for decision-making.",
    price_basis: "COMPANY",
    monthly_price: 9900,
  },
  onboarding: {
    description:
      "Manage new hire onboarding: documentation, orientation, and setup.",
    useCase: "Streamline the process of bringing new employees onboard.",
    price_basis: "COMPANY",
    monthly_price: 4990,
  },
  offboarding: {
    description:
      "Manage employee offboarding: exit formalities, documentation, and clearance.",
    useCase: "Handle employee offboarding processes professionally.",
    price_basis: "COMPANY",
    monthly_price: 4990,
  },
  compensation_management: {
    description:
      "Manage salary structures, bonuses, incentives, and compensation reviews.",
    useCase: "Control compensation budget and ensure equity.",
    price_basis: "COMPANY",
    monthly_price: 29900,
  },
  employee_self_service: {
    description:
      "Employee portal for viewing payslips, applying leave, updating personal info.",
    useCase: "Empower employees to manage their own HR data.",
    price_basis: "COMPANY",
    monthly_price: 9900,
  },
  recruitment_management: {
    description:
      "Manage job postings, candidates, applications, interviews, and offers.",
    useCase: "Coordinate hiring from opening a role through an accepted offer.",
  },
};

function matchesFeatureSearch(feature: CatalogFeature, query: string) {
  const details = FEATURE_DETAILS[feature.key];
  return [
    feature.name,
    feature.key,
    feature.description,
    details?.description,
    details?.useCase,
  ].some((value) => value?.toLowerCase().includes(query));
}

export function GroupedFeatureAccess({
  features,
  busy,
  onToggle,
  onEditPrice,
}: {
  features: (CatalogFeature & { enabled: boolean; source?: string })[];
  busy: boolean;
  onToggle: (key: string, enabled: boolean) => void;
  onEditPrice?: (feature: CatalogFeature) => void;
}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const missingHrFeatures = [...kriyohrFeatureKeys].filter(key => !features.some(feature => feature.key === key));
  const [expandedGroups, setExpandedGroups] = useState(
    () => new Set(["kriyobill", "kriyohr", "Transport", "DriverFinance"]),
  );
  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupFeatures(features)
      .map((group) => ({
        ...group,
        features:
          q &&
          ![group.label, group.name].some((name) =>
            name.toLowerCase().includes(q),
          )
            ? group.features.filter((feature) =>
                matchesFeatureSearch(feature, q),
              )
            : group.features,
      }))
      .filter((group) => group.features.length > 0);
  }, [features, search]);
  const matchedCount = new Set(
    grouped.flatMap((group) => group.features.map((feature) => feature.key)),
  ).size;

  const toggleGroup = (name: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const isVehicleBased = (priceBasis?: string) => priceBasis === "VEHICLE";

  return (
    <div className="mt-5 space-y-4">
      {missingHrFeatures.length > 0 && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {t("The KriyoHR feature catalog is incomplete. Apply the backend migrations and reload this page to manage all HR modules.")}
        </p>
      )}
      <div className="flex items-center gap-3 mb-4">
        <Search className="size-4 text-slate-400" />
        <input
          type="text"
          aria-label={t("Search features")}
          placeholder={t("Search by product, feature, or description…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 max-w-md rounded-lg border border-line bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
        />
        <span className="text-xs text-slate-500">
          {matchedCount} {t("features")}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        {t("Changes to a shared feature apply to every product that uses it.")}
      </p>
      {search.trim() && !matchedCount && (
        <p className="py-3 text-sm text-slate-500">
          {t("No features match your search.")}
        </p>
      )}

      {grouped.map((group) => {
        const Icon = SOLUTION_ICONS[group.name] || Tag;
        const enabled = group.features.filter((f) => f.enabled);
        const total = enabled.reduce(
          (sum, f) => sum + (f.monthly_price || 0),
          0,
        );
        const unpriced = enabled.filter((f) => f.monthly_price == null).length;
        const isExpanded = expandedGroups.has(group.name);
        const details = group.description;

        return (
          <details
            key={group.name}
            open={isExpanded}
            className="overflow-hidden rounded-xl border border-line bg-white"
          >
            <summary
              onClick={(e) => {
                e.preventDefault();
                toggleGroup(group.name);
              }}
              className="flex cursor-pointer flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest"
            >
              <div className="flex items-center gap-3">
                {group.iconSrc ? (
                  <Image
                    src={group.iconSrc}
                    alt=""
                    width={20}
                    height={20}
                    className="shrink-0"
                  />
                ) : (
                  <Icon size={18} className="text-forest" aria-hidden />
                )}
                <div>
                  <h3 className="text-sm font-semibold">{t(group.label)}</h3>
                  {details && (
                    <p className="text-[11px] text-slate-500 max-w-[400px]">
                      {t(details)}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500">
                    {enabled.length}
                    {t(" of ")}
                    {group.features.length}
                    {t(" enabled")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <p className="text-right text-xs font-medium">
                  {featurePrice(total)}
                  <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                    {t("Catalog estimate")}
                    {unpriced &&
                      t(" · {value1} unpriced", { value1: String(unpriced) })}
                  </span>
                </p>
                {isExpanded ? (
                  <ChevronUp size={16} className="text-slate-500" />
                ) : (
                  <ChevronDown size={16} className="text-slate-500" />
                )}
              </div>
            </summary>
            <div className="divide-y divide-line">
              {group.features.map((feature) => {
                const detail = FEATURE_DETAILS[feature.key];
                const deps = detail?.dependencies || feature.dependencies || [];
                const depMissing = deps.some(
                  (d) => !features.find((f) => f.key === d)?.enabled,
                );
                const tags = detail?.tags || feature.tags || [];
                const vehicleBased = isVehicleBased(feature.price_basis);

                return (
                  <div
                    key={feature.key}
                    className={cn(
                      "flex flex-col sm:flex-row sm:items-start gap-3 px-4 py-3 transition-colors",
                      depMissing && "bg-amber-50 border-l-2 border-amber-400",
                    )}
                  >
                    <div className="flex items-center gap-3 shrink-0">
                      <Switch
                        aria-label={t("{value1} access", {
                          value1: String(feature.name),
                        })}
                        checked={feature.enabled}
                        disabled={busy || depMissing}
                        onCheckedChange={(enabled) => {
                          if (depMissing && enabled) return;
                          onToggle(feature.key, enabled);
                        }}
                      />
                      {depMissing && (
                        <span
                          className="shrink-0"
                          title={
                            t("Requires: ") +
                            deps
                              .filter(
                                (d) =>
                                  !features.find((f) => f.key === d)?.enabled,
                              )
                              .join(", ")
                          }
                        >
                          <AlertTriangle className="size-4 text-amber-500" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className="text-sm font-medium">{feature.name}</p>
                        {feature.monthly_price != null && (
                          <span className="shrink-0 px-2 py-0.5 text-[10px] font-medium bg-forest/10 text-forest rounded">
                            {featurePrice(
                              feature.monthly_price,
                              feature.price_basis,
                            )}
                          </span>
                        )}
                        {feature.monthly_price == null && (
                          <span className="shrink-0 px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-500 rounded">
                            {t("Free")}
                          </span>
                        )}
                        {vehicleBased && onEditPrice && (
                          <button
                            type="button"
                            onClick={() => onEditPrice(feature)}
                            disabled={busy}
                            className="shrink-0 px-2 py-0.5 text-[10px] font-medium bg-amber/10 text-amber-700 rounded hover:bg-amber/20"
                            title={t("Edit per-vehicle price")}
                          >
                            {t("Edit /vehicle/mo")}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 leading-5">
                        {detail?.description ||
                          feature.description ||
                          feature.key}
                      </p>
                      {detail?.useCase && (
                        <p className="mt-1 text-[11px] text-slate-500 italic leading-5">
                          <span className="font-medium">{t("Use case: ")}</span>
                          {detail.useCase}
                        </p>
                      )}
                      {tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 text-[9px] font-medium bg-forest/10 text-forest rounded"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {depMissing && deps.length > 0 && (
                        <p className="mt-1.5 text-[10px] text-amber-700 flex items-center gap-1">
                          <AlertTriangle size={10} />
                          {t("Requires: ")}
                          {deps
                            .filter(
                              (d) =>
                                !features.find((f) => f.key === d)?.enabled,
                            )
                            .join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 sm:w-40 text-right">
                      {feature.monthly_price != null && (
                        <p className="text-xs tabular-nums text-slate-600">
                          {featurePrice(
                            feature.monthly_price,
                            feature.price_basis,
                          )}
                        </p>
                      )}
                      {feature.monthly_price == null && (
                        <p className="text-xs tabular-nums text-slate-400">—</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}

export function FeatureCatalogPricing({
  features,
  onSaved,
}: {
  features: CatalogFeature[];
  onSaved: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const identity = useAdminIdentity();
  const [editing, setEditing] = useState<CatalogFeature | null>(null);
  const [price, setPrice] = useState("");
  const [solution, setSolution] = useState("");
  const [priceBasis, setPriceBasis] = useState<"COMPANY" | "VEHICLE">(
    "COMPANY",
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [active, setActive] = useState<string>(iconProducts[0].slug);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  // Listen for external requests to open feature pricing editor
  useEffect(() => {
    const handleOpenPricing = (
      event: CustomEvent<{ feature: CatalogFeature }>,
    ) => {
      if (event.detail?.feature) {
        setEditing(event.detail.feature);
        setPrice(
          event.detail.feature.monthly_price != null
            ? (event.detail.feature.monthly_price / 100).toFixed(2)
            : "",
        );
        setSolution(event.detail.feature.solution_name ?? "");
        setPriceBasis(
          (event.detail.feature.price_basis as "COMPANY" | "VEHICLE") ??
            "COMPANY",
        );
        setReason("");
        setOpen(true);
      }
    };
    window.addEventListener(
      "open-feature-pricing",
      handleOpenPricing as EventListener,
    );
    return () =>
      window.removeEventListener(
        "open-feature-pricing",
        handleOpenPricing as EventListener,
      );
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const raw = price.trim();
    if (raw && !/^\d{1,9}(\.\d{1,2})?$/.test(raw)) {
      setMessage(
        "Enter a non-negative rupee amount with at most two decimal places.",
      );
      return;
    }
    const [whole, fraction = ""] = raw.split(".");
    const paise = raw
      ? Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
      : null;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        `/admin/features/${editing.key}/pricing`,
        {
          method: "PATCH",
          body: JSON.stringify({
            ...(solution !== (editing.solution_name ?? "")
              ? { solution_name: solution }
              : {}),
            monthly_price: paise,
            price_basis: priceBasis,
            reason,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || JSON.stringify(body));
      await onSaved();
      setEditing(null);
      setMessage(
        "Catalog price saved. Existing invoices and checkout amounts are unchanged.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save price.",
      );
    } finally {
      setBusy(false);
    }
  }

  const groups = useMemo(() => groupFeatures(features), [features]);
  const activeGroup =
    groups.find((group) => group.name === active) ?? groups[0];
  const query = search.trim().toLowerCase();
  const filteredFeatures = activeGroup.features.filter(
    (feature) => !query || matchesFeatureSearch(feature, query),
  );

  return (
    <>
      <div
        role="group"
        aria-label={t("Open product pricing")}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        {productGroups.map((product) => (
          <button
            key={product.name}
            type="button"
            onClick={() => {
              setActive(product.name);
              setSearch("");
              setOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold hover:bg-mint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
          >
            {product.iconSrc && (
              <Image src={product.iconSrc} alt="" width={18} height={18} />
            )}
            {product.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-forest hover:bg-mint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
        >
          <CircleDollarSign size={15} aria-hidden />
          {t("Product & feature pricing")}
        </button>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-line px-5 py-4 pr-12 text-left">
            <DialogTitle>{t("Product & feature pricing")}</DialogTitle>
            <DialogDescription className="mt-1 text-xs leading-5">
              {t(
                "Monthly catalog estimates per company. Configure access separately; customer checkout uses the subscription plan price.",
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <section>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {t("Monthly catalog prices")}
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {t(
                      "Choose a product or category to manage feature prices. A feature shared by multiple products has one catalog price.",
                    )}
                  </p>
                </div>
                <span className="rounded-full bg-mint px-3 py-1 text-xs font-medium text-forest">
                  {t("INR / company / month")}
                </span>
              </div>
              {message && (
                <p
                  role="status"
                  className="mt-3 rounded-lg border border-line p-3 text-sm"
                >
                  <ProviderMessage message={message} />
                </p>
              )}
              <div
                role="tablist"
                aria-label={t("Product pricing")}
                className="my-4 flex flex-wrap gap-2"
              >
                {groups.map((group) => (
                  <button
                    key={group.name}
                    type="button"
                    role="tab"
                    aria-selected={activeGroup.name === group.name}
                    onClick={() => {
                      setActive(group.name);
                      setSearch("");
                    }}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                      activeGroup.name === group.name
                        ? "border-forest bg-forest text-white"
                        : "border-line text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    {group.iconSrc && (
                      <Image
                        src={group.iconSrc}
                        alt=""
                        width={16}
                        height={16}
                      />
                    )}
                    {t(group.label)}
                    <span className="opacity-70">{group.features.length}</span>
                  </button>
                ))}
              </div>
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                <input
                  type="text"
                  aria-label={t("Search catalog prices")}
                  placeholder={t("Search features in this group…")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-lg border border-line bg-white text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
                />
              </div>
              <div className="divide-y divide-line">
                {filteredFeatures.map((feature) => {
                  const detail = FEATURE_DETAILS[feature.key];
                  return (
                    <div
                      key={feature.key}
                      className="flex flex-wrap items-center gap-3 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{feature.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {translateLabel(
                            detail?.description || feature.description,
                            t,
                          ) || feature.key}
                        </p>
                        {detail?.useCase && (
                          <p className="mt-1 text-[10px] text-slate-400 italic">
                            {detail.useCase}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {featurePrice(
                            feature.monthly_price,
                            feature.price_basis,
                          )}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {t("per company / month")}
                        </p>
                      </div>
                      {identity?.role === "SUPER_ADMIN" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditing(feature);
                            setPrice(
                              feature.monthly_price == null
                                ? ""
                                : (feature.monthly_price / 100).toFixed(2),
                            );
                            setSolution(feature.solution_name ?? "");
                            setReason("");
                          }}
                          className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-forest hover:bg-mint disabled:opacity-50"
                        >
                          {t("Edit price")}
                        </button>
                      )}
                    </div>
                  );
                })}
                {!filteredFeatures.length && (
                  <p className="py-6 text-center text-sm text-slate-500">
                    {t("No features found.")}
                  </p>
                )}
              </div>
            </section>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(next) => {
          if (!next && !busy) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>{t("Update feature pricing")}</DialogTitle>
            <DialogDescription>
              {editing?.price_basis === "VEHICLE" || priceBasis === "VEHICLE"
                ? t(
                    "Review the feature, its catalog category, and its per-vehicle monthly price.",
                  )
                : t(
                    "Review the feature, its catalog category, and its monthly price.",
                  )}
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <form onSubmit={(event) => void save(event)} className="space-y-4">
              <div className="rounded-lg border border-line bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {t("Feature being updated")}
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {editing.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {editing.key}
                </p>
                {editing.description && (
                  <p className="mt-2 text-xs leading-5 text-slate-600">
                    {editing.description}
                  </p>
                )}
                {FEATURE_DETAILS[editing.key]?.useCase && (
                  <p className="mt-2 text-xs leading-5 text-slate-600 italic text-forest">
                    <span className="font-medium">{t("Use case: ")}</span>
                    {FEATURE_DETAILS[editing.key]!.useCase}
                  </p>
                )}
                <p className="mt-2 border-t border-line pt-2 text-xs text-slate-600">
                  {t("Current price: ")}
                  <span className="font-semibold tabular-nums">
                    {featurePrice(editing.monthly_price, editing.price_basis)}
                  </span>
                  {editing.price_basis === "VEHICLE"
                    ? t(" per vehicle / month")
                    : t(" per company / month")}
                </p>
              </div>
              <label className="block text-xs font-medium">
                {t("Catalog category")}
                <select
                  value={solution}
                  onChange={(e) => setSolution(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-line bg-white p-2.5 text-sm"
                >
                  <option value="">{t("Unassigned")}</option>
                  {editing.solution_name &&
                    !editableCategories.some(
                      (name) => name === editing.solution_name,
                    ) && (
                      <option value={editing.solution_name}>
                        {t(catalogCategoryLabel(editing.solution_name))}
                      </option>
                    )}
                  {editableCategories.map((name) => (
                    <option key={name} value={name}>
                      {t(catalogCategoryLabel(name))}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium">
                {t("Pricing basis")}
                <select
                  value={priceBasis}
                  onChange={(e) =>
                    setPriceBasis(e.target.value as "COMPANY" | "VEHICLE")
                  }
                  className="mt-1.5 w-full rounded-lg border border-line bg-white p-2.5 text-sm"
                >
                  <option value="COMPANY">{t("Per company / month")}</option>
                  <option value="VEHICLE">{t("Per vehicle / month")}</option>
                </select>
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  {priceBasis === "VEHICLE"
                    ? t("Price is per vehicle per month.")
                    : t("Price is per company per month.")}
                </span>
              </label>
              <label className="block text-xs font-medium">
                {priceBasis === "VEHICLE"
                  ? t("New monthly price (₹ / vehicle)")
                  : t("New monthly price (₹ / company)")}
                <input
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder={t("Leave blank for not priced")}
                  className="mt-1.5 w-full rounded-lg border border-line bg-white p-2.5 text-sm"
                />
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  {t(
                    "Enter a rupee amount with up to two decimal places, or leave blank to remove pricing.",
                  )}
                </span>
              </label>
              <label className="block text-xs font-medium">
                {t("Price change reason")}
                <input
                  required
                  minLength={8}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t("Explain why this catalog price is changing")}
                  className="mt-1.5 w-full rounded-lg border border-line bg-white p-2.5 text-sm"
                />
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  {t("Required for the pricing audit log (8–500 characters).")}
                </span>
              </label>
              {message && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                >
                  <ProviderMessage message={message} />
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-line px-3 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  {t("Cancel")}
                </button>
                <button
                  disabled={busy}
                  className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {busy ? t("Saving…") : t("Save price")}
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
