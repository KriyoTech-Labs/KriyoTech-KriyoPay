import {
  iconProducts,
  iconProductsPath,
  type IconProduct,
  type ProductAccess,
  type ProductSlug,
} from "./icon-products";

export type NavigationAccess = {
  role: string;
  entitlements: {
    features: Record<string, { enabled: boolean }>;
    products?: ProductAccess;
  };
  branch_scope_enabled?: boolean;
  workspace_writable?: boolean;
  healthcare_department_scoped?: boolean;
};

export const chatbotPath = "/ai-copilot/chat";

export function canUseChatbot(access: NavigationAccess | null): boolean {
  return (
    canShowNavigation(chatbotPath, access) &&
    access?.entitlements?.features?.ai_copilot?.enabled === true
  );
}

export const controlTowerSections = {
  "live-tracking": "/fleet/live-tracking",
  deliveries: "/fleet/delivery-operations",
  exceptions: "/fleet/exception-center",
  alerts: "/fleet/alerts",
  actions: "/fleet/follow-ups",
  analytics: "/fleet/operational-reports",
} as const;

// Keys are the same catalog keys used by Super Admin and API permissions.
const features: Record<string, string> = {
  "/healthcare": "healthcare",
  "/healthcare/procurement": "po_grn_matching",
  "/healthcare/insurance": "healthcare_claims",
  "/hr/dashboard": "hr_reports",
  "/hr/employees": "employee_management",
  "/hr/organization": "employee_management",
  "/hr/assets": "employee_management",
  "/hr/documents": "employee_management",
  "/hr/forms": "employee_management",
  "/hr/attendance": "attendance_tracking",
  "/hr/timesheets": "attendance_tracking",
  "/hr/overtime": "attendance_tracking",
  "/hr/payroll": "payroll_processing",
  "/hr/reimbursements": "payroll_processing",
  "/hr/tax-declarations": "payroll_processing",
  "/hr/leave": "leave_management",
  "/hr/loans": "leave_management",
  "/hr/recruitment": "recruitment_management",
  "/hr/onboarding": "onboarding",
  "/hr/offboarding": "offboarding",
  "/hr/training": "performance_review",
  "/hr/performance": "performance_review",
  "/hr/goals": "performance_review",
  "/hr/certifications": "performance_review",
  "/hr/surveys": "performance_review",
  "/hr/announcements": "performance_review",
  "/hr/helpdesk": "performance_review",
  "/hr/grievances": "performance_review",
  "/fleet": "fleet_management",
  "/crm": "sales_analytics",
  "/quotations": "fleet_orders",
  "/control-tower": "control_tower",
  "/invoices": "invoice_upload",
  "/email-intake": "email_invoice_intake",
  "/duplicates": "duplicate_detection",
  "/bulk-actions": "bulk_actions",
  "/approvals": "approval_workflow",
  "/approval-rules": "approval_workflow",
  "/payments": "payment_tracking",
  "/settlements": "payment_tracking",
  "/bank-reconciliation": "payment_tracking",
  "/supplier-statements": "payment_tracking",
  "/purchase-orders": "po_grn_matching",
  "/grns": "po_grn_matching",
  "/reconciliation": "po_grn_matching",
  "/rule-reconciliation": "po_grn_matching",
  "/financial-notes": "credit_debit_notes",
  "/reports": "advanced_reports",
  "/ai-review": "ai_extraction",
  "/ai-copilot": "ai_copilot",
  "/integrations": "api_access",
  "/whatsapp": "whatsapp_intake",
  "/custom-fields": "custom_fields",
  "/crm/leads": "lead_management",
  "/crm/companies": "contact_management",
  "/crm/contacts": "contact_management",
  "/crm/opportunities": "opportunity_management",
  "/crm/ai-agent": "ai_sales_assistant",
  "/crm/campaigns": "campaign_management",
  "/crm/activities": "email_tracking",
  "/crm/tasks": "campaign_automation",
  "/crm/automation": "campaign_automation",
  "/crm/reports": "sales_analytics",
  "/crm/settings": "crm_integrations",
};
const financeReaders = ["OWNER", "FINANCE", "AUDITOR"];
const salesRoles = [...financeReaders, "FLEET", "SALES_MANAGER", "SALES_REP"];
const fleetModules: Record<string, string> = {
  "/fleet/live-tracking": "fleet_tracking",
  "/fleet/geofences": "fleet_geofencing",
  "/fleet/dispatch": "fleet_dispatch",
  "/fleet/dispatch-planner": "fleet_dispatch",
  "/fleet/lrs": "fleet_orders",
  "/fleet/trips": "fleet_trips",
  "/fleet/create-trip": "fleet_trips",
  "/fleet/trucks": "fleet_assets",
  "/fleet/drivers": "fleet_assets",
  "/fleet/fuel": "fleet_fuel",
  "/fleet/fuel-monitoring": "fleet_fuel",
  "/fleet/maintenance": "fleet_maintenance",
  "/fleet/reliability": "fleet_maintenance",
  "/fleet/documents": "fleet_documents",
  "/fleet/truck-documents": "fleet_documents",
  "/fleet/orders": "fleet_orders",
  "/fleet/customers": "fleet_orders",
  "/fleet/return-loads": "fleet_return_loads",
  "/fleet/booking-history": "fleet_return_loads",
  "/fleet/dock-schedule": "fleet_docks",
  "/fleet/exception-center": "fleet_exceptions",
  "/fleet/alerts": "fleet_exceptions",
  "/fleet/follow-ups": "fleet_exceptions",
  "/fleet/customer-portal": "fleet_portal",
  "/fleet/customer-notifications": "fleet_notifications",
  "/fleet/operational-reports": "fleet_reports",
  "/fleet/trip-reports": "fleet_reports",
  "/fleet/revenue-leakage": "fleet_reports",
  "/fleet/driver": "fleet_driver_app",
  "/fleet/driver-salaries": "fleet_driver_finance",
  "/fleet/finance-settings": "fleet_driver_finance",
  "/fleet/customer-invoices": "fleet_customer_billing",
  "/fleet/driver-advances": "fleet_driver_finance",
  "/fleet/contracts": "fleet_customer_billing",
  "/fleet/tyres": "tyre_management",
  "/fleet/workshop": "workshop_management",
  "/fleet/incidents": "incident_management",
  "/fleet/driver-scorecard": "driver_scorecards",
  "/fleet/ar-automation": "fleet_customer_billing",
  "/fleet/ready-to-bill": "fleet_customer_billing",
  "/fleet/freight-reconciliation": "fleet_freight_reconciliation",
  "/settlements": "settlement_review",
};
const roles: Record<string, string[]> = {
  "/healthcare": [...financeReaders, "APPROVER", "PURCHASE", "STORE"],
  "/healthcare/revenue": [...financeReaders, "APPROVER"],
  "/healthcare/import": [...financeReaders, "APPROVER"],
  "/healthcare/procurement": [...financeReaders, "APPROVER", "PURCHASE", "STORE"],
  "/healthcare/inventory": [...financeReaders, "PURCHASE", "STORE"],
  "/healthcare/insurance": [...financeReaders, "APPROVER"],
  "/healthcare/settings": ["OWNER"],
  "/hr": ["OWNER", "HR"],
  "/hr/leave": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/attendance": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/timesheets": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/overtime": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/reimbursements": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/loans": ["OWNER", "HR", "EMPLOYEE"],
  "/hr/recruitment": ["OWNER", "HR"],
  "/settlements": financeReaders,
  "/users": ["OWNER"],
  "/branches": ["OWNER"],
  "/invoices": [...financeReaders, "APPROVER", "PURCHASE", "STORE"],
  "/email-intake": ["OWNER", "FINANCE"],
  "/payments": financeReaders,
  "/bank-reconciliation": financeReaders,
  "/supplier-statements": financeReaders,
  "/reports": financeReaders,
  "/audit": financeReaders,
  "/warehouse": [...financeReaders, "PURCHASE", "STORE"],
  "/accounting": financeReaders,
  "/crm": salesRoles,
  "/crm/leads": salesRoles,
  "/crm/companies": salesRoles,
  "/crm/contacts": salesRoles,
  "/crm/opportunities": salesRoles,
  "/crm/ai-agent": salesRoles,
  "/crm/campaigns": salesRoles,
  "/crm/activities": salesRoles,
  "/crm/tasks": salesRoles,
  "/crm/automation": salesRoles,
  "/crm/reports": salesRoles,
  "/crm/settings": salesRoles,
  "/crm/ai-agent/discovery": salesRoles,
  "/crm/ai-agent/research": salesRoles,
  "/quotations": [...financeReaders, "FLEET"],
  "/ai-copilot": ["OWNER", "FINANCE", "FLEET", "PURCHASE"],
  "/purchase-orders": [...financeReaders, "PURCHASE"],
  "/grns": [...financeReaders, "PURCHASE", "STORE"],
  "/reconciliation": [...financeReaders, "PURCHASE", "APPROVER", "STORE"],
  "/rule-reconciliation": [...financeReaders, "PURCHASE", "APPROVER", "STORE"],
  "/fleet/driver": ["DRIVER"],
  "/fleet/create-trip": ["OWNER", "FINANCE", "FLEET", "PURCHASE"],
  "/fleet/driver-salaries": [...financeReaders, "FLEET"],
  "/fleet/driver-advances": [...financeReaders, "FLEET"],
  "/fleet/finance-settings": [...financeReaders, "FLEET"],
  "/fleet/ar-automation": ["OWNER", "FINANCE", "FLEET", "PURCHASE"],
  "/fleet/contracts": ["OWNER", "FINANCE", "FLEET", "PURCHASE"],
  "/fleet/ready-to-bill": ["OWNER", "FINANCE", "FLEET", "PURCHASE", "APPROVER"],
  "/fleet/dock-schedule": [...financeReaders, "FLEET", "PURCHASE", "APPROVER"],
  "/fleet/return-loads": [...financeReaders, "FLEET", "PURCHASE", "APPROVER"],
  "/fleet/freight-reconciliation": [
    ...financeReaders,
    "FLEET",
    "PURCHASE",
    "APPROVER",
  ],
  "/fleet/documents": [...financeReaders, "FLEET", "PURCHASE", "APPROVER"],
  "/fleet/truck-documents": [
    ...financeReaders,
    "FLEET",
    "PURCHASE",
    "APPROVER",
  ],
  "/fleet/maintenance": [...financeReaders, "FLEET", "PURCHASE", "APPROVER"],
  "/fleet/maintenance/work-orders": [
    "OWNER",
    "FINANCE",
    "FLEET",
    "PURCHASE",
    "APPROVER",
  ],
  "/fleet/revenue-leakage": [...financeReaders, "FLEET", "APPROVER"],
  "/fleet/exception-center": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
  "/fleet/booking-history": [
    "OWNER",
    "FINANCE",
    "FLEET",
    "PURCHASE",
    "APPROVER",
  ],
  "/fleet/customer-portal": [
    "OWNER",
    "FINANCE",
    "FLEET",
    "PURCHASE",
    "APPROVER",
  ],
  "/fleet/customer-notifications": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
  "/fleet/reliability": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
  "/fleet/live-tracking": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
  "/fleet/delivery-operations": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
  "/fleet/fuel-monitoring": ["OWNER", "FINANCE", "FLEET"],
  "/fleet/geofences": ["OWNER", "FLEET"],
  "/control-tower": ["OWNER", "FINANCE", "FLEET", "APPROVER"],
};

const bySpecificity = (routes: Record<string, unknown>) =>
  Object.keys(routes).sort((a, b) => b.length - a.length);
const roleRoutes = bySpecificity(roles);
const featureRoutes = bySpecificity(features);
const moduleRoutes = bySpecificity(fleetModules);
const matchesRoute = (path: string, route: string) =>
  path === route || path.startsWith(`${route}/`);
const matchFeatureRoute = (path: string) =>
  featureRoutes.find((route) => matchesRoute(path, route));
const matchModuleRoute = (path: string) =>
  moduleRoutes.find((route) => matchesRoute(path, route));

export function workspacePageFeatureKeys(href: string): string[] {
  const path = href.split(/[?#]/, 1)[0];
  const featurePath = matchFeatureRoute(path);
  const modulePath = matchModuleRoute(path);
  return [
    ...(featurePath ? [features[featurePath]] : []),
    ...(modulePath ? [fleetModules[modulePath]] : []),
  ];
}

export function isProductEnabled(
  access: NavigationAccess | null,
  product: ProductSlug,
) {
  return access?.entitlements?.products?.[product]?.enabled !== false;
}

const productWorkflows = iconProducts
  .flatMap((product) =>
    product.workflows.map(({ href }) => ({
      path: href.split("#", 1)[0],
      product: product.slug,
    })),
  )
  .filter((workflow) => workflow.path !== "/fleet/fuel"); // Fuel also covers operating expenses outside the budget workflow.

export function availableProductWorkflows(
  product: IconProduct,
  access: NavigationAccess | null,
) {
  if (!isProductEnabled(access, product.slug)) return [];
  return product.workflows.filter(
    ({ href }) =>
      canOpenWorkspacePage(href, access) &&
      (!href.startsWith("/fleet/") || canShowNavigation("/fleet", access)),
  );
}

// Pages backed by the branch-aware entry points in HasTenantMembership.
const scopedPages = new Set([
  "/",
  "/account-security",
  "/invoices",
  "/crm",
  "/quotations",
  "/purchase-orders",
  "/grns",
  "/vendors",
  "/warehouse",
  "/accounting",
  "/payments",
  "/bank-reconciliation",
  "/supplier-statements",
  "/reconciliation",
  "/rule-reconciliation",
  "/reports",
  "/fleet/orders",
  "/fleet/lrs",
  "/fleet/customers",
  "/fleet/trips",
  "/fleet/ready-to-bill",
  "/fleet/customer-invoices",
  "/fleet/fuel-monitoring",
  chatbotPath,
  "/control-tower",
  "/control-tower/deliveries",
  "/fleet/delivery-operations",
  "/fleet/customer-portal",
  "/fleet/customer-notifications",
]);

export function canOpenWorkspacePage(
  href: string,
  access: NavigationAccess | null,
) {
  const path = href.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  return (
    (!access?.branch_scope_enabled ||
      scopedPages.has(path) ||
      matchesRoute(path, "/healthcare") ||
      matchesRoute(path, "/products")) &&
    canShowNavigation(path, access)
  );
}

export function canShowNavigation(
  href: string,
  access: NavigationAccess | null,
): boolean {
  if (!access) return false;
  const path = href.split(/[?#]/)[0];
  const rolePath = roleRoutes.find((route) => matchesRoute(path, route));
  const featurePath = matchFeatureRoute(path);
  if (path === "/account-security") return true;
  if (matchesRoute(path, "/healthcare")) {
    if (access.entitlements?.features?.healthcare?.enabled !== true) return false;
    if (matchesRoute(path, "/healthcare/settings") && (access.branch_scope_enabled || access.healthcare_department_scoped)) return false;
    if (matchesRoute(path, "/healthcare/inventory") && access.healthcare_department_scoped) return false;
    if (matchesRoute(path, "/healthcare/procurement") && !isProductEnabled(access, "kriyoverify")) return false;
  }
  if (access.role === "DRIVER" && path !== "/fleet/driver") return false;
  if (matchesRoute(path, "/crm") && !isProductEnabled(access, "kriyocrm")) return false;
  if (
    matchesRoute(path, "/hr") &&
    !isProductEnabled(access, "kriyohr" as ProductSlug)
  )
    return false;
  if (rolePath && !roles[rolePath].includes(access.role)) return false;
  const product = iconProducts.find(
    (item) => path === `${iconProductsPath}/${item.slug}`,
  );
  if (product && !isProductEnabled(access, product.slug)) return false;
  const owners = productWorkflows.filter((workflow) =>
    matchesRoute(path, workflow.path),
  );
  if (
    owners.length &&
    !owners.some((workflow) => isProductEnabled(access, workflow.product))
  )
    return false;
  if (path === "/fleet/create-trip" && access.workspace_writable === false)
    return false;
  if (path === chatbotPath) return true;
  if (featurePath === "/control-tower") {
    const allowed =
      access.entitlements?.features?.control_tower?.enabled === true &&
      access.entitlements?.features?.fleet_management?.enabled === true;
    if (!allowed || path === featurePath) return allowed;
    const section = path.slice(
      featurePath.length + 1,
    ) as keyof typeof controlTowerSections;
    const fleetPath = Object.hasOwn(controlTowerSections, section)
      ? controlTowerSections[section]
      : undefined;
    return Boolean(fleetPath && canShowNavigation(fleetPath, access));
  }
  const modulePath = matchModuleRoute(path);
  if (
    modulePath &&
    access.entitlements?.features?.[fleetModules[modulePath]]?.enabled === false
  )
    return false;
  const feature = featurePath ? features[featurePath] : undefined;
  return !feature || access.entitlements?.features?.[feature]?.enabled === true;
}

export function filterNavigation<T extends { href: string; children?: T[] }>(
  items: T[],
  access: NavigationAccess | null,
): T[] {
  return items.flatMap((item) => {
    const children = item.children
      ? filterNavigation(item.children, access)
      : [];
    if (!canOpenWorkspacePage(item.href, access)) return children;
    return [{ ...item, children: children.length ? children : undefined }];
  });
}
