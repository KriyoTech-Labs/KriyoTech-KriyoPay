/**
 * Driver Bottom Navigation
 */

"use client";

import { useDriver } from "@/components/driver/DriverProvider";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useOfflineStatus } from "@/hooks/driver/useOfflineStatus";
import { usePendingActions } from "@/hooks/driver/useOfflineStatus";

const navItems = [
  { href: "/driver/trips", label: "Trips", icon: TripsIcon },
  { href: "/driver/scan", label: "Scan", icon: ScanIcon },
  { href: "/driver/fuel", label: "Fuel", icon: FuelIcon },
  { href: "/driver/tolls", label: "Tolls", icon: TollsIcon },
  { href: "/driver/more", label: "More", icon: MoreIcon },
] as const;

function TripsIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v20M17 5H7" />
      <circle cx="12" cy="17" r="3" />
      <circle cx="12" cy="7" r="3" />
    </svg>
  );
}

function ScanIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </svg>
  );
}

function FuelIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v20M17 5H7" />
      <path d="M12 17v3M12 4v3" />
    </svg>
  );
}

function TollsIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="9" y1="9" x2="15" y2="15" />
      <line x1="15" y1="9" x2="9" y2="15" />
    </svg>
  );
}

function MoreIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  );
}

export function DriverBottomNav() {
  const pathname = usePathname() || "/driver/trips";
  const { pendingCount, failedCount } = usePendingActions();
  const { isOnline } = useOfflineStatus();

  return (
    <nav
      className="driver-bottom-nav"
      role="navigation"
      aria-label="Main navigation"
    >
      {navItems.map(({ href, label, icon: Icon }) => {
        const isActive =
          pathname === href ||
          (href !== "/driver/trips" && pathname.startsWith(href));
        const badgeCount = (() => {
          if (href === "/driver/trips") return 0;
          return 0;
        })();

        return (
          <Link
            key={href}
            href={href}
            className={`driver-nav-item ${isActive ? "active" : ""}`}
            aria-current={isActive ? "page" : undefined}
            aria-label={label}
          >
            <Icon active={isActive} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
