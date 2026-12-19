"use client";

import { useContext } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  ChartNoAxesColumn,
  CircleAlert,
  ClipboardList,
  MapPin,
  Truck,
} from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";

const destinations = [
  {
    href: "/control-tower/live-tracking",
    label: "Live Operations",
    description: "Track vehicles and in-progress trips.",
    icon: MapPin,
  },
  {
    href: "/control-tower/deliveries",
    label: "Delivery Operations",
    description:
      "Record failed attempts, schedule redelivery, and track first-attempt success.",
    icon: Truck,
  },
  {
    href: "/control-tower/exceptions",
    label: "Exception Center",
    description: "Review transport incidents and exceptions.",
    icon: CircleAlert,
  },
  {
    href: "/control-tower/alerts",
    label: "Alert Center",
    description: "Review fleet alerts that need attention.",
    icon: Bell,
  },
  {
    href: "/control-tower/actions",
    label: "Action Center",
    description: "Track outstanding trip follow-ups.",
    icon: ClipboardList,
  },
  {
    href: "/control-tower/analytics",
    label: "Analytics",
    description: "Review operational fleet reports.",
    icon: ChartNoAxesColumn,
  },
  {
    href: "/fleet",
    label: "Fleet overview",
    description: "See your fleet and trip activity.",
    icon: Truck,
  },
];

export default function ControlTowerPage() {
  const { t } = useLanguage();
  const access = useContext(WorkspaceAccessContext);

  return (
    <main className="enterprise-page bg-[var(--brand-canvas)]">
      <EnterpriseHeading
        className="control-tower-heading"
        title="Control Tower"
        description="Monitor fleet operations, resolve exceptions, and follow up on trips."
      />
      <nav
        aria-label={t("Control Tower sections")}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {destinations
          .filter(({ href }) => canOpenWorkspacePage(href, access))
          .map(({ href, label, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="enterprise-panel group flex min-w-0 items-start gap-3 p-4 text-[var(--brand-text)] transition-colors hover:border-forest hover:bg-[var(--brand-subtle)]"
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--brand-selected)] text-forest"
                aria-hidden
              >
                <Icon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{t(label)}</h2>
                <p className="mt-1 text-sm text-[var(--brand-muted)]">
                  {t(description)}
                </p>
              </div>
              <ArrowUpRight
                size={16}
                className="mt-0.5 shrink-0 text-[var(--brand-muted)] group-hover:text-forest"
                aria-hidden
              />
            </Link>
          ))}
      </nav>
    </main>
  );
}
