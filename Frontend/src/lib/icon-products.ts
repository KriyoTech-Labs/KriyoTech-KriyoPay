import {
  ChartNoAxesColumn,
  FileCheck2,
  ReceiptIndianRupee,
  Route,
  Users,
  Wallet,
} from "lucide-react";
import productUrlRedirects from "./product-url-redirects.json";

export const iconProductsPath = "/products";
export const productSectionTitle = "Kriyo Products";
export const productPathAliases = new Map(Object.entries(productUrlRedirects));

export const iconProducts = [
  {
    slug: "kriyobill",
    name: "KriyoBill",
    title: "Simplified Billing System",
    department: "Finance & Billing",
    icon: ReceiptIndianRupee,
    description:
      "Review completed work for billing and manage customer invoices.",
    workflows: [
      { label: "Ready to Bill", href: "/fleet/ready-to-bill" },
      { label: "Customer invoices", href: "/fleet/customer-invoices" },
    ],
  },
  {
    slug: "kriyoroute",
    name: "KriyoRoute",
    title: "Route Profitability System",
    department: "Finance & Planning",
    icon: Route,
    description: "Compare approved trip revenue, costs, and margins by route.",
    workflows: [
      {
        label: "Route profitability",
        href: "/fleet/trip-reports#route-profitability",
      },
    ],
  },
  {
    slug: "kriyoverify",
    name: "KriyoVerify",
    title: "Contract Management & Invoice Verification",
    department: "Procurement & Finance",
    icon: FileCheck2,
    description:
      "Manage transport contracts and rates, then review supplier invoices against purchase and receipt records.",
    workflows: [
      { label: "Contracts & rates", href: "/fleet/contracts" },
      { label: "Supplier invoice verification", href: "/invoices" },
      { label: "Purchase orders", href: "/purchase-orders" },
      { label: "Goods received", href: "/grns" },
    ],
  },
  {
    slug: "kriyobudget",
    name: "KriyoBudget",
    title: "Budget Management System",
    department: "Finance & Management",
    icon: ChartNoAxesColumn,
    description:
      "Set vehicle fuel budgets and compare approved trip costs with recorded budgets.",
    workflows: [
      { label: "Fleet fuel budgets", href: "/fleet/fuel" },
      {
        label: "Trip budget variances",
        href: "/fleet/trip-reports#trip-budget-variances",
      },
    ],
  },
  {
    slug: "kriyocollect",
    name: "KriyoCollect",
    title: "Accounts Receivable Automation",
    department: "Billing & Revenue",
    icon: Wallet,
    description:
      "Monitor receivables, follow up on outstanding invoices, and record collections.",
    workflows: [
      { label: "AR automation", href: "/fleet/ar-automation" },
      {
        label: "Customer invoices & collections",
        href: "/fleet/customer-invoices",
      },
    ],
  },
  {
    slug: "kriyocrm",
    name: "KriyoCRM",
    title: "AI-Powered Sales & CRM",
    department: "Sales & Growth",
    icon: Users,
    description:
      "Discover leads, manage pipelines, and close deals with AI-powered insights.",
    workflows: [
      { label: "Leads & pipeline", href: "/crm/leads" },
      { label: "Companies & contacts", href: "/crm/companies" },
      { label: "Opportunities", href: "/crm/opportunities" },
      { label: "AI Sales Agent", href: "/crm/ai-agent" },
      { label: "Campaigns", href: "/crm/campaigns" },
      { label: "Analytics", href: "/crm/reports" },
    ],
  },
] as const;

export type IconProduct = (typeof iconProducts)[number];
export type ProductSlug = IconProduct["slug"];
export type ProductAccess = Partial<
  Record<
    ProductSlug,
    { enabled: boolean; source: "default" | "plan" | "company" }
  >
> & {
  kriyohr?: { enabled: boolean; source: "product_subscription" };
  kriyocrm?: { enabled: boolean; source: "default" | "plan" | "company" };
};

export function productIconUrl(slug: IconProduct["slug"]) {
  return `/product-icons/${slug}.svg`;
}
