/**
 * Driver More Page - Settings, documents, incidents, maintenance, etc.
 */

"use client";

import { useState, type ComponentType } from "react";
import { useDriver } from "@/components/driver/DriverProvider";
import { useDriverTrips } from "@/hooks/driver/useTrip";
import { useOfflineStatus } from "@/hooks/driver/useOfflineStatus";
import Link from "next/link";

type MenuItem = {
  label: string;
  href: string;
  icon: ComponentType<{ active: boolean }>;
  badge?: number;
  variant?: "danger";
  action?: "logout";
};

const menuSections: { title: string; items: MenuItem[] }[] = [
  {
    title: "Trip Management",
    items: [
      {
        label: "Trip History",
        href: "/driver/trips/history",
        icon: HistoryIcon,
      },
      {
        label: "Upcoming Trips",
        href: "/driver/trips?filter=upcoming",
        icon: CalendarIcon,
      },
      {
        label: "Completed Trips",
        href: "/driver/trips/history?filter=completed",
        icon: CheckCircleIcon,
      },
    ],
  },
  {
    title: "Operations",
    items: [
      {
        label: "Incidents",
        href: "/driver/incidents",
        icon: AlertTriangleIcon,
        badge: 0,
      },
      {
        label: "Maintenance",
        href: "/driver/maintenance",
        icon: WrenchIcon,
        badge: 0,
      },
      {
        label: "Documents",
        href: "/driver/documents",
        icon: FileTextIcon,
        badge: 0,
      },
      {
        label: "Geofences",
        href: "/driver/geofences",
        icon: MapPinIcon,
        badge: 0,
      },
    ],
  },
  {
    title: "Finance",
    items: [
      { label: "Earnings", href: "/driver/earnings", icon: DollarSignIcon },
      {
        label: "Advances",
        href: "/driver/advances",
        icon: CreditCardIcon,
        badge: 0,
      },
      {
        label: "Deductions",
        href: "/driver/deductions",
        icon: MinusCircleIcon,
      },
      { label: "Tax Documents", href: "/driver/tax", icon: FileIcon },
    ],
  },
  {
    title: "Vehicle",
    items: [
      {
        label: "Vehicle Documents",
        href: "/driver/vehicle/documents",
        icon: ShieldIcon,
      },
      {
        label: "Insurance",
        href: "/driver/vehicle/insurance",
        icon: ShieldCheckIcon,
      },
      {
        label: "Permits",
        href: "/driver/vehicle/permits",
        icon: ClipboardIcon,
      },
      {
        label: "Fitness Certificate",
        href: "/driver/vehicle/fitness",
        icon: ClipboardCheckIcon,
      },
    ],
  },
  {
    title: "Support",
    items: [
      { label: "Help Center", href: "/driver/help", icon: HelpCircleIcon },
      {
        label: "Contact Dispatcher",
        href: "/driver/contact",
        icon: MessageSquareIcon,
      },
      {
        label: "Emergency SOS",
        href: "/driver/sos",
        icon: AlertCircleIcon,
        variant: "danger",
      },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/driver/profile", icon: UserIcon },
      { label: "Security", href: "/driver/account-security", icon: LockIcon },
      {
        label: "Notifications",
        href: "/driver/notifications",
        icon: BellIcon,
        badge: 0,
      },
      { label: "Language", href: "/driver/language", icon: GlobeIcon },
      {
        label: "Logout",
        href: "#",
        icon: LogOutIcon,
        variant: "danger",
        action: "logout",
      },
    ],
  },
];

function HistoryIcon({ active }: { active: boolean }) {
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
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function CalendarIcon({ active }: { active: boolean }) {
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
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function CheckCircleIcon({ active }: { active: boolean }) {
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
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11" />
    </svg>
  );
}

function AlertTriangleIcon({ active }: { active: boolean }) {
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
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function WrenchIcon({ active }: { active: boolean }) {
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
      <path d="M14.7 16.2l4.6-4.6a5 5 0 0 0-7-7l-4.6 4.6a5 5 0 0 0 7 7l1.8-1.8" />
      <line x1="18" y1="6" x2="22" y2="10" />
    </svg>
  );
}

function FileTextIcon({ active }: { active: boolean }) {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function MapPinIcon({ active }: { active: boolean }) {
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
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function DollarSignIcon({ active }: { active: boolean }) {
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
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  );
}

function CreditCardIcon({ active }: { active: boolean }) {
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
      <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
      <line x1="1" y1="10" x2="23" y2="10" />
    </svg>
  );
}

function MinusCircleIcon({ active }: { active: boolean }) {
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
      <circle cx="12" cy="12" r="10" />
      <line x1="8" y1="12" x2="16" y2="12" />
    </svg>
  );
}

function FileIcon({ active }: { active: boolean }) {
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
      <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <polyline points="13 2 13 9 20 9" />
    </svg>
  );
}

function ShieldIcon({ active }: { active: boolean }) {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3 7 17z" />
    </svg>
  );
}

function ShieldCheckIcon({ active }: { active: boolean }) {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3 7 17z" />
      <polyline points="16 11 12 15 8 11" />
    </svg>
  );
}

function ClipboardIcon({ active }: { active: boolean }) {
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
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
    </svg>
  );
}

function ClipboardCheckIcon({ active }: { active: boolean }) {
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
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <polyline points="10 12 13 15 16 9" />
    </svg>
  );
}

function HelpCircleIcon({ active }: { active: boolean }) {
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
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function MessageSquareIcon({ active }: { active: boolean }) {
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
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function AlertCircleIcon({ active }: { active: boolean }) {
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
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="17" />
    </svg>
  );
}

function UserIcon({ active }: { active: boolean }) {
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
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function LockIcon({ active }: { active: boolean }) {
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
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function BellIcon({ active }: { active: boolean }) {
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
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function GlobeIcon({ active }: { active: boolean }) {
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
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

function LogOutIcon({ active }: { active: boolean }) {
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
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export default function MorePage() {
  const { logout, navigate } = useDriver();
  const { isOnline, pendingCount, failedCount } = useOfflineStatus();
  const { activeTrip } = useDriverTrips();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const handleItemClick = (item: MenuItem) => {
    if (item.action === "logout") {
      setShowLogoutConfirm(true);
    } else if (item.href) {
      navigate(item.href);
    }
  };

  return (
    <div className="driver-p-md">
      {/* Header */}
      <div className="driver-flex driver-items-center driver-justify-between driver-mb-md">
        <div>
          <h1 className="driver-title">More</h1>
          <p className="driver-subtitle">Settings, documents, and account</p>
        </div>
        <div className="driver-flex driver-items-center driver-gap-sm">
          {!isOnline && (
            <span className="driver-btn driver-btn-warning driver-btn-sm">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <line x1="1" y1="1" x2="23" y2="23" />
                <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
                <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
                <line x1="12" y1="20" x2="12.01" y2="20" />
              </svg>
              Offline
            </span>
          )}
        </div>
      </div>

      {/* Active Trip Banner */}
      {activeTrip && (
        <Link
          href="/driver/trips"
          className="driver-card driver-mb-md"
          style={{ borderColor: "#16734A", background: "#E2F0E5" }}
        >
          <div className="driver-flex driver-items-center driver-justify-between driver-flex-wrap driver-gap-sm">
            <div className="driver-flex driver-items-center driver-gap-sm">
              <span className="trip-status trip-status--in-progress">
                ACTIVE TRIP
              </span>
              <span className="driver-body driver-font-medium">
                {activeTrip.tripNumber}
              </span>
            </div>
            <Link
              href="/driver/trips"
              className="driver-btn driver-btn-primary driver-btn-sm"
            >
              View Trip
            </Link>
          </div>
        </Link>
      )}

      {/* Menu Sections */}
      {menuSections.map((section, sectionIndex) => (
        <div key={section.title} className="driver-mb-lg">
          <h3
            className="driver-caption driver-text-uppercase driver-mb-sm"
            style={{
              color: "var(--driver-text-muted)",
              letterSpacing: "0.05em",
            }}
          >
            {section.title}
          </h3>
          <div className="driver-card driver-space-y-1">
            {section.items.map((item, itemIndex) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={(e) => {
                  if (item.action === "logout") {
                    e.preventDefault();
                    setShowLogoutConfirm(true);
                  }
                }}
                className={`driver-list-item ${item.variant === "danger" ? "driver-text-danger" : ""} ${item.variant === "danger" ? "driver-bg-danger-light" : ""}`}
                style={{
                  color:
                    item.variant === "danger"
                      ? "var(--driver-error)"
                      : undefined,
                  background:
                    item.variant === "danger"
                      ? "var(--driver-error-bg)"
                      : undefined,
                }}
              >
                <item.icon active={false} />
                <div className="driver-list-item-content">
                  <div className="driver-list-item-title">{item.label}</div>
                </div>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className="driver-btn driver-btn-primary driver-btn-sm"
                    style={{
                      padding: "2px 8px",
                      fontSize: "0.6875rem",
                      minWidth: "20px",
                      height: "20px",
                    }}
                  >
                    {item.badge}
                  </span>
                )}
                {!item.action && (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                )}
              </Link>
            ))}
          </div>
        </div>
      ))}

      {/* App Info */}
      <div className="driver-card driver-mt-lg driver-text-center">
        <div className="driver-card-body">
          <p className="driver-caption driver-mb-xs">KriyoConnect Driver App</p>
          <p className="driver-caption">Version 1.0.0</p>
          <p className="driver-caption" style={{ marginTop: "8px" }}>
            <Link href="/driver/legal" className="driver-text-primary">
              Terms of Service
            </Link>{" "}
            •
            <Link href="/driver/privacy" className="driver-text-primary">
              Privacy Policy
            </Link>
          </p>
        </div>
      </div>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div
          className="driver-modal-overlay"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div className="driver-modal" onClick={(e) => e.stopPropagation()}>
            <div className="driver-modal-header">
              <h3 className="driver-modal-title">Logout</h3>
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="driver-modal-close"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="driver-modal-body">
              <p className="driver-body driver-mb-md">
                Are you sure you want to logout?
              </p>
              <p className="driver-caption">
                You&apos;ll need to sign in again to access your trips.
              </p>
            </div>
            <div className="driver-modal-footer">
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="driver-btn driver-btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  logout();
                  setShowLogoutConfirm(false);
                }}
                className="driver-btn driver-btn-danger"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
