"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useContext, useState, type ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import { canOpenWorkspacePage } from "@/lib/navigation-access";
import styles from "./shell.module.css";

const sections = [
  { label: "Workspace", links: [["/crm", "Overview"], ["/crm/activities", "Activities"]] },
  { label: "Sales", links: [["/crm/leads", "Leads"], ["/crm/contacts", "Contacts"], ["/crm/companies", "Companies"], ["/crm/opportunities", "Pipeline"]] },
  { label: "Engagement", links: [["/crm/tasks", "Tasks & follow-ups"], ["/crm/campaigns", "Campaigns"]] },
  { label: "Lead generation", links: [["/crm/ai-agent", "Sales agent"]] },
  { label: "Automation", links: [["/crm/automation", "Workflows"]] },
  { label: "Analytics", links: [["/crm/reports", "Reports"]] },
  { label: "Administration", links: [["/crm/settings", "CRM settings"]] },
];

export default function CrmLayout({ children }: { children: ReactNode }) {
  const access = useContext(WorkspaceAccessContext);
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);

  return (
    <div className={styles.shell} data-nav-open={open}>
      <aside className={styles.sidebar}>
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls="crm-module-navigation" onClick={() => setOpen(!open)}>
          <PanelLeft size={16} aria-hidden="true" /> CRM workspace
        </button>
        {open && (
          <nav id="crm-module-navigation" aria-label="CRM sections">
            {sections.map(({ label, links }) => {
              const visible = links.filter(([href]) => canOpenWorkspacePage(href, access));
              return visible.length > 0 && (
                <section key={label}>
                  <h2>{label}</h2>
                  {visible.map(([href, name]) => (
                    <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={pathname === href || (href !== "/crm" && pathname.startsWith(href + "/")) ? "page" : undefined}>{name}</Link>
                  ))}
                </section>
              );
            })}
          </nav>
        )}
      </aside>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
