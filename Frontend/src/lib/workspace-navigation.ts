import {
  Activity,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  CircleAlert,
  CreditCard,
  Clock3,
  FileCheck2,
  FilePlus2,
  FileText,
  Files,
  FolderOpen,
  Fuel,
  LayoutDashboard,
  Mail,
  MapPin,
  Plug,
  ReceiptIndianRupee,
  MessageCircle,
  ScrollText,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Tags,
  Truck,
  UsersRound,
  Workflow,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  iconProducts,
  iconProductsPath,
  productIconUrl,
  productPathAliases,
  productSectionTitle,
} from "./icon-products";
import {
  canOpenWorkspacePage,
  chatbotPath,
  controlTowerSections,
  filterNavigation,
  type NavigationAccess,
} from "./navigation-access";

export type NavigationSummary = {
  exceptions: number;
};

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  iconSrc?: string;
  children?: NavigationItem[];
  keywords?: string;
  detailLabel?: string;
  count?: keyof NavigationSummary;
  alert?: boolean;
  exact?: boolean;
  action?: {
    label: string;
    query?: string;
    roles: string[];
    keywords?: string;
  };
};

type NavigationGroup = { title: string; items: NavigationItem[] };
const dispatchWriters = ["OWNER", "FINANCE", "FLEET", "PURCHASE"];
const crmWriters = ["OWNER", "FINANCE", "FLEET", "SALES_MANAGER", "SALES_REP"];

const NAV_GROUPS: NavigationGroup[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      {
        label: productSectionTitle,
        href: iconProductsPath,
        icon: BriefcaseBusiness,
        children: iconProducts.map((product) => ({
          label: product.name,
          href: `${iconProductsPath}/${product.slug}`,
          icon: product.icon,
          iconSrc: productIconUrl(product.slug),
          keywords: `${product.title} ${product.department}`,
        })),
      },
      {
        label: "Control Tower",
        href: "/control-tower",
        icon: LayoutDashboard,
        keywords: "operations command center",
      },
      { label: "Needs attention", href: "/attention", icon: CircleAlert },
      {
        label: "Approvals",
        href: "/approvals",
        icon: FileCheck2,
        keywords: "pending review sign off",
      },
      { label: "Notifications", href: "/notifications", icon: Bell },
      {
        label: "Healthcare",
        href: "/healthcare",
        icon: Activity,
        children: [
          { label: "Overview", href: "/healthcare", icon: LayoutDashboard },
          { label: "Revenue & Exceptions", href: "/healthcare/revenue", icon: CircleAlert },
          { label: "Insurance & Claims", href: "/healthcare/insurance", icon: FileCheck2 },
          { label: "Procurement", href: "/healthcare/procurement", icon: FileCheck2 },
          { label: "Inventory Intelligence", href: "/healthcare/inventory", icon: BriefcaseBusiness },
          { label: "Data Import", href: "/healthcare/import", icon: Files },
          { label: "Reports", href: "/healthcare/reports", icon: ChartNoAxesColumn },
          { label: "Department Access", href: "/healthcare/settings", icon: ShieldCheck },
        ],
      },
    ],
  },
  {
    title: "Sales & Customer Management",
    items: [
      {
        label: "CRM & Sales",
        href: "/crm",
        icon: UsersRound,
        children: [
          { label: "Sales Dashboard", href: "/crm", icon: LayoutDashboard },
          { label: "Leads", href: "/crm/leads", icon: UsersRound, action: { label: "New lead", query: "?new=1", roles: crmWriters } },
          { label: "Companies", href: "/crm/companies", icon: BriefcaseBusiness, action: { label: "New company", query: "?new=1", roles: crmWriters } },
          { label: "Contacts", href: "/crm/contacts", icon: UsersRound, action: { label: "New contact", query: "?new=1", roles: crmWriters } },
          { label: "Opportunities", href: "/crm/opportunities", icon: ChartNoAxesColumn, action: { label: "New deal", query: "?new=1", roles: crmWriters } },
          { label: "AI Sales Agent", href: "/crm/ai-agent", icon: Sparkles },
          { label: "Campaigns", href: "/crm/campaigns", icon: Send },
          { label: "Activities", href: "/crm/activities", icon: Clock3, action: { label: "Log CRM activity", query: "?new=1", roles: crmWriters } },
          { label: "Tasks & Follow-ups", href: "/crm/tasks", icon: Check, action: { label: "New CRM task", query: "?new=1", roles: crmWriters } },
          { label: "CRM Workflows", href: "/crm/automation", icon: Workflow },
          { label: "Reports & Analytics", href: "/crm/reports", icon: ChartNoAxesColumn },
          { label: "Sales Settings", href: "/crm/settings", icon: Settings2 },
          {
            label: "Customer accounts",
            href: "/fleet/customers",
            icon: UsersRound,
          },
          {
            label: "Customer shipment portal",
            href: "/fleet/customer-portal",
            icon: Files,
          },
          {
            label: "Customer notifications",
            href: "/fleet/customer-notifications",
            icon: Bell,
          },
        ],
      },
      {
        label: "Quotations & Contracts",
        href: "/quotations",
        icon: ScrollText,
        children: [
          {
            label: "Contracts & rates",
            href: "/fleet/contracts",
            icon: FileCheck2,
          },
        ],
      },
      {
        label: "Transport Orders",
        href: "/fleet/orders",
        icon: FilePlus2,
        action: {
          label: "Create transport order",
          query: "?create=1",
          roles: dispatchWriters,
          keywords: "new shipment booking",
        },
        children: [
          { label: "LR management", href: "/fleet/lrs", icon: ScrollText },
          {
            label: "Booking history",
            href: "/fleet/booking-history",
            icon: Truck,
          },
        ],
      },
    ],
  },
  {
    title: "Supply Chain & Operations",
    items: [
      {
        label: "Transportation",
        href: "/fleet",
        icon: Truck,
        exact: true,
        children: [
          { label: "Return loads", href: "/fleet/return-loads", icon: Truck },
          {
            label: "Dock schedule",
            href: "/fleet/dock-schedule",
            icon: Clock3,
          },
          {
            label: "Fleet exception center",
            href: "/fleet/exception-center",
            icon: CircleAlert,
            keywords: "control tower exceptions",
          },
        ],
      },
      {
        label: "Trips & Dispatch",
        href: "/fleet/dispatch",
        icon: Workflow,
        children: [
          {
            label: "Dispatch planner",
            href: "/fleet/dispatch-planner",
            icon: Workflow,
          },
          {
            label: "Create a trip",
            href: "/fleet/create-trip",
            icon: FilePlus2,
            action: { label: "Create a trip", roles: dispatchWriters },
            keywords: "new trip dispatch assign truck",
          },
          { label: "Trip register", href: "/fleet/trips", icon: Files },
          {
            label: "Trip follow-ups",
            href: "/fleet/follow-ups",
            icon: Bell,
            keywords: "action center",
          },
        ],
      },
      {
        label: "Live Tracking",
        href: "/fleet/live-tracking",
        icon: MapPin,
        keywords: "live operations GPS",
        children: [
          {
            label: "Sites & geofences",
            href: "/fleet/geofences",
            icon: MapPin,
          },
          {
            label: "Trip alerts",
            href: "/fleet/alerts",
            icon: Bell,
            keywords: "alert center",
          },
          {
            label: "Delivery Operations",
            href: "/control-tower/deliveries",
            icon: Truck,
            keywords: "failed delivery redelivery first attempt",
          },
        ],
      },
      {
        label: "Fleet Management",
        href: "/fleet/trucks",
        icon: Truck,
        children: [
          { label: "Maintenance", href: "/fleet/maintenance", icon: Wrench },
          {
            label: "Work orders",
            href: "/fleet/maintenance/work-orders",
            icon: FileCheck2,
          },
          {
            label: "Reliability",
            href: "/fleet/reliability",
            icon: ChartNoAxesColumn,
          },
          {
            label: "Fuel management",
            href: "/fleet/fuel",
            icon: Fuel,
            detailLabel: "Fuel cost explanations",
          },
          {
            label: "Live fuel monitoring",
            href: "/fleet/fuel-monitoring",
            icon: Fuel,
          },
          { label: "Tyres", href: "/fleet/tyres", icon: Wrench },
          { label: "Workshop", href: "/fleet/workshop", icon: Wrench },
          { label: "Incidents", href: "/fleet/incidents", icon: CircleAlert },
        ],
      },
      {
        label: "Driver Management",
        href: "/fleet/drivers",
        icon: UsersRound,
        children: [
          {
            label: "Driver scorecard",
            href: "/fleet/driver-scorecard",
            icon: ChartNoAxesColumn,
          },
          { label: "Driver phone view", href: "/fleet/driver", icon: Truck },
        ],
      },
      {
        label: "Vendor Management",
        href: "/vendors",
        icon: Truck,
        children: [
          { label: "Vendor aliases", href: "/vendor-aliases", icon: Tags },
          { label: "Vendor portal", href: "/vendor-portal", icon: UsersRound },
        ],
      },
      {
        label: "Procurement",
        href: "/purchase-orders",
        icon: BriefcaseBusiness,
        keywords: "purchase orders suppliers",
        children: [
          {
            label: "Goods received",
            href: "/grns",
            icon: Check,
            keywords: "GRN goods receipt",
          },
        ],
      },
      { label: "Warehouse", href: "/warehouse", icon: FolderOpen },
    ],
  },
  {
    title: "Finance & Accounting",
    items: [
      {
        label: "Invoices & Billing",
        href: "/invoices",
        icon: Files,
        keywords: "supplier accounts payable upload invoices",
        action: {
          label: "Upload invoice",
          query: "?create=1",
          roles: ["OWNER", "FINANCE"],
          keywords: "create invoice new invoice supplier bill",
        },
        children: [
          { label: "Supplier invoices", href: "/invoices", icon: FileText },
          {
            label: "Customer invoices",
            href: "/fleet/customer-invoices",
            icon: ReceiptIndianRupee,
          },
          {
            label: "Ready to Bill",
            href: "/fleet/ready-to-bill",
            icon: FileCheck2,
          },
          {
            label: "AR Automation",
            href: "/fleet/ar-automation",
            icon: ReceiptIndianRupee,
          },
          { label: "Email intake", href: "/email-intake", icon: Mail },
          { label: "Duplicate review", href: "/duplicates", icon: Files },
          { label: "Bulk actions", href: "/bulk-actions", icon: Check },
          { label: "Matching rules", href: "/invoices/rules", icon: Settings2 },
          {
            label: "Invoice exceptions",
            href: "/exceptions",
            icon: CircleAlert,
            count: "exceptions",
            alert: true,
          },
          { label: "Follow-up drafts", href: "/follow-ups", icon: Send },
          {
            label: "Financial notes",
            href: "/financial-notes",
            icon: ScrollText,
            keywords: "credit debit notes",
          },
          {
            label: "Accounts Payable",
            href: "/ap",
            icon: Workflow,
            keywords:
              "ap automation invoice processing gl coding duplicate detection",
            children: [
              {
                label: "Invoice Inbox",
                href: "/ap/invoices/inbox",
                icon: Files,
              },
              {
                label: "Processing Workspace",
                href: "/ap/invoices/pending",
                icon: FileText,
              },
              {
                label: "Analytics",
                href: "/ap/analytics",
                icon: ChartNoAxesColumn,
              },
            ],
          },
        ],
      },
      {
        label: "Expenses & Advances",
        href: "/fleet/driver-advances",
        icon: ReceiptIndianRupee,
        children: [
          {
            label: "Freight reconciliation",
            href: "/fleet/freight-reconciliation",
            icon: Files,
          },
        ],
      },
      { label: "Settlements", href: "/settlements", icon: ReceiptIndianRupee },
      { label: "Accounting", href: "/accounting", icon: ScrollText },
      {
        label: "Banking & Payments",
        href: "/payments",
        icon: CreditCard,
        children: [
          {
            label: "Bank reconciliation",
            href: "/bank-reconciliation",
            icon: ReceiptIndianRupee,
          },
          {
            label: "Supplier statements",
            href: "/supplier-statements",
            icon: Files,
          },
        ],
      },
      {
        label: "Profitability",
        href: "/fleet/revenue-leakage",
        icon: ChartNoAxesColumn,
        children: [
          {
            label: "Trip profitability",
            href: "/fleet/trip-reports",
            icon: ChartNoAxesColumn,
          },
        ],
      },
    ],
  },
  {
    title: "People & Compliance",
    items: [
      {
        label: "Documents",
        href: "/fleet/documents",
        icon: FolderOpen,
        children: [
          {
            label: "Truck documents",
            href: "/fleet/truck-documents",
            icon: FileCheck2,
            detailLabel: "Truck document details",
          },
        ],
      },
      { label: "Compliance", href: "/compliance", icon: ShieldCheck },
      {
        label: "HR & Payroll",
        href: "/fleet/driver-salaries",
        icon: UsersRound,
        children: [
          {
            label: "Driver pay setup",
            href: "/fleet/finance-settings",
            icon: Settings2,
          },
        ],
      },
      {
        label: "People & HR",
        href: "/hr/dashboard",
        icon: UsersRound,
        children: [
          {
            label: "HR dashboard",
            href: "/hr/dashboard",
            icon: LayoutDashboard,
          },
          { label: "Attendance", href: "/hr/attendance", icon: Clock3 },
          { label: "Timesheets", href: "/hr/timesheets", icon: Clock3 },
          { label: "Overtime requests", href: "/hr/overtime", icon: Clock3 },
          {
            label: "Employee payroll",
            href: "/hr/payroll",
            icon: BriefcaseBusiness,
          },
          {
            label: "Reimbursements",
            href: "/hr/reimbursements",
            icon: ReceiptIndianRupee,
          },
          { label: "Loans & advances", href: "/hr/loans", icon: CreditCard },
          {
            label: "Recruitment",
            href: "/hr/recruitment",
            icon: BriefcaseBusiness,
          },
          {
            label: "Onboarding",
            href: "/hr/onboarding",
            icon: BriefcaseBusiness,
          },
          { label: "Offboarding", href: "/hr/offboarding", icon: BriefcaseBusiness },
          { label: "KriyoConnect integration", href: "/hr/kriyoconnect", icon: Workflow },
          { label: "AI overview", href: "/hr/ai", icon: Workflow },
          { label: "Voice assistant", href: "/hr/voice", icon: Workflow },
          { label: "Workflow builder", href: "/hr/workflows", icon: Workflow },
          { label: "Training", href: "/hr/training", icon: BriefcaseBusiness },
          { label: "Forms", href: "/hr/forms", icon: Workflow },
          { label: "Employee assets", href: "/hr/assets", icon: FolderOpen },
          {
            label: "Tax declarations",
            href: "/hr/tax-declarations",
            icon: ReceiptIndianRupee,
          },
          {
            label: "Performance reviews",
            href: "/hr/performance",
            icon: BriefcaseBusiness,
          },
          { label: "Goals & KPIs", href: "/hr/goals", icon: BriefcaseBusiness },
          {
            label: "Certifications",
            href: "/hr/certifications",
            icon: BriefcaseBusiness,
          },
          { label: "Surveys", href: "/hr/surveys", icon: BriefcaseBusiness },
          {
            label: "Employee documents",
            href: "/hr/documents",
            icon: FileCheck2,
          },
          {
            label: "Announcements",
            href: "/hr/announcements",
            icon: BriefcaseBusiness,
          },
          {
            label: "HR helpdesk",
            href: "/hr/helpdesk",
            icon: BriefcaseBusiness,
          },
          {
            label: "Gate passes",
            href: "/hr/gate-passes",
            icon: BriefcaseBusiness,
          },
          {
            label: "Grievances",
            href: "/hr/grievances",
            icon: BriefcaseBusiness,
          },
          { label: "Leave & approvals", href: "/hr/leave", icon: CalendarDays },
          {
            label: "Holiday calendar",
            href: "/hr/holidays",
            icon: CalendarDays,
          },
          {
            label: "Employee directory",
            href: "/hr/employees",
            icon: UsersRound,
          },
          {
            label: "Departments & designations",
            href: "/hr/organization",
            icon: BriefcaseBusiness,
          },
        ],
      },
    ],
  },
  {
    title: "Intelligence & Analytics",
    items: [
      {
        label: "Reports & Analytics",
        href: "/reports",
        icon: ChartNoAxesColumn,
        children: [
          {
            label: "Operational reports",
            href: "/fleet/operational-reports",
            icon: ChartNoAxesColumn,
            keywords: "control tower operational analytics metrics",
          },
        ],
      },
      {
        label: "AI Assistant",
        href: "/ai-copilot",
        icon: Sparkles,
        children: [
          { label: "Chatbot", href: chatbotPath, icon: MessageCircle },
          { label: "AI review", href: "/ai-review", icon: Sparkles },
        ],
      },
    ],
  },
  {
    title: "Administration",
    items: [
      {
        label: "Master Data",
        href: "/branches",
        icon: BriefcaseBusiness,
        children: [
          { label: "Users & roles", href: "/users", icon: UsersRound },
          { label: "Custom fields", href: "/custom-fields", icon: Files },
        ],
      },
      {
        label: "Integrations",
        href: "/integrations",
        icon: Plug,
        children: [
          { label: "WhatsApp", href: "/whatsapp", icon: MessageCircle },
        ],
      },
      {
        label: "Settings",
        href: "/settings",
        icon: Settings2,
        children: [
          { label: "Billing & plan", href: "/billing", icon: CreditCard },
          { label: "Approval rules", href: "/approval-rules", icon: Workflow },
          { label: "SLA rules", href: "/sla-rules", icon: Clock3 },
          { label: "Fleet reminders", href: "/fleet/settings", icon: Clock3 },
        ],
      },
      { label: "Audit Logs", href: "/audit", icon: Activity },
    ],
  },
];

export type NavigationEntry = {
  item: NavigationItem;
  category: string;
  parent?: NavigationItem;
};

export function workspaceNavigation(access: NavigationAccess | null) {
  const groups = NAV_GROUPS.flatMap((group) => {
    const items = filterNavigation(group.items, access);
    return items.length ? [{ ...group, items }] : [];
  });
  const entries: NavigationEntry[] = groups.flatMap((group) =>
    group.items.flatMap((item) => [
      { item, category: group.title },
      ...(item.children ?? []).map((child) => ({
        item: child,
        category: group.title,
        parent: item,
      })),
    ]),
  );
  const byPath = new Map<string, NavigationEntry>();
  for (const entry of entries) {
    const previous = byPath.get(entry.item.href);
    const action = entry.item.action ?? previous?.item.action;
    byPath.set(entry.item.href, action ? { ...entry, item: { ...entry.item, action } } : entry);
  }
  return { groups, entries: [...byPath.values()], byPath };
}

export type WorkspaceNavigation = ReturnType<typeof workspaceNavigation>;

const aliases = new Map([
  ...productPathAliases,
  ["/fleet/vehicles", "/fleet/trucks"],
  ...Object.entries(controlTowerSections).map(
    ([section, href]): [string, string] => [`/control-tower/${section}`, href],
  ),
]);

export function canonicalNavigationPath(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  return aliases.get(path) ?? path;
}

export function matchNavigation(
  pathname: string,
  navigation: WorkspaceNavigation,
) {
  const path = canonicalNavigationPath(pathname);
  const exact = navigation.byPath.get(path);
  if (exact) return exact;
  for (
    let slash = path.lastIndexOf("/");
    slash > 0;
    slash = path.lastIndexOf("/", slash - 1)
  ) {
    const ancestor = navigation.byPath.get(path.slice(0, slash));
    if (ancestor && !ancestor.item.exact) return ancestor;
  }
}

const normalise = (value: string) =>
  value
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1");
const tokens = (value: string) =>
  normalise(value).split(/[^\p{L}\p{N}\p{M}]+/u);

function wordScore(word: string, target: string) {
  if (target.startsWith(word)) return 1;
  if (target.includes(word)) return 2;
  if (word.length < 3) return Infinity;
  let offset = -1;
  for (const letter of word) {
    offset = target.indexOf(letter, offset + 1);
    if (offset < 0) return Infinity;
  }
  return 5;
}

export function searchNavigation(
  query: string,
  entries: NavigationEntry[],
  translate: (label: string) => string,
) {
  const words = tokens(query).filter(Boolean);
  if (!words.length) return [];
  return entries
    .map((entry) => {
      const { item, category, parent } = entry;
      const translated = translate(item.label);
      const label = tokens([translated, item.label].join(" "));
      const context = tokens(
        [
          item.keywords,
          category,
          translate(category),
          parent?.label,
          item.href,
        ].join(" "),
      );
      const score = words.reduce(
        (sum, word) =>
          sum +
          Math.min(
            ...label.map((target) => wordScore(word, target)),
            ...context.map((target) => wordScore(word, target) + 3),
          ),
        normalise(translated).startsWith(words.join(" ")) ? -2 : 0,
      );
      return { entry, score };
    })
    .filter((result) => Number.isFinite(result.score))
    .sort((a, b) => a.score - b.score)
    .map((result) => result.entry);
}

export function quickCreateEntries(
  navigation: WorkspaceNavigation,
  access: NavigationAccess | null,
) {
  return navigation.entries.flatMap((entry) => {
    const { item } = entry;
    if (!item.action || !canQuickCreate(item.href, access)) return [];
    return [
      {
        ...entry,
        item: {
          ...item,
          children: undefined,
          href: item.href + (item.action.query ?? ""),
          label: item.action.label,
          keywords: item.action.keywords ?? item.keywords,
        },
      },
    ];
  });
}

const actions = new Map(
  NAV_GROUPS.flatMap((group) =>
    group.items.flatMap((item) => [item, ...(item.children ?? [])]),
  )
    .filter((item) => item.action)
    .map((item) => [item.href, item.action!]),
);

export function canQuickCreate(path: string, access: NavigationAccess | null) {
  return Boolean(
    access?.workspace_writable &&
    !access.branch_scope_enabled &&
    actions.get(path)?.roles.includes(access.role) &&
    canOpenWorkspacePage(path, access),
  );
}
