"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CircleAlert, CircleCheck } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiFetch } from "@/lib/api";
import { refreshEveryMinute } from "./refresh-every-minute";
import { systemHealthServiceName } from "./system-health";

type HealthAlert = {
  id: number;
  service: string;
  kind: "persisting" | "recovered";
  created_at: string;
  read: boolean;
};
type Inbox = { unread: number; alerts: HealthAlert[] };

const alertsPath = "/admin/operations/system-health/alerts";

export function SystemHealthAlertBell() {
  const { locale, t } = useLanguage();
  const [inbox, setInbox] = useState<Inbox>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(
    () =>
      refreshEveryMinute(async (signal) => {
        try {
          const response = await apiFetch(alertsPath, {
            signal,
            cache: "no-store",
          });
          if (!response.ok) throw new Error();
          const result: Inbox = await response.json();
          if (!Array.isArray(result.alerts)) throw new Error();
          if (!signal.aborted) {
            setInbox(result);
            setFailed(false);
          }
        } catch {
          if (!signal.aborted) setFailed(true);
        }
      }),
    [revision],
  );

  async function markRead(alert: HealthAlert) {
    if (alert.read) return;
    try {
      const response = await apiFetch(`${alertsPath}/${alert.id}/read`, {
        method: "POST",
      });
      if (!response.ok) throw new Error();
      setRevision((value) => value + 1);
    } catch {
      setFailed(true);
    }
  }

  const unread = inbox?.unread ?? 0;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setRevision((value) => value + 1);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative shrink-0"
          aria-label={
            unread
              ? t("System Health alerts ({count} unread)", { count: unread })
              : t("System Health alerts")
          }
        >
          <Bell size={18} aria-hidden />
          {unread > 0 && (
            <span
              className="absolute right-0 top-0 min-w-4 rounded-full bg-rose-700 px-1 text-[10px] font-semibold leading-4 text-white"
              aria-hidden
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-80 max-w-[calc(100vw-1rem)]"
      >
        <DropdownMenuLabel>{t("System Health alerts")}</DropdownMenuLabel>
        {failed && (
          <p role="status" className="px-2 py-2 text-xs text-muted-foreground">
            {t("Could not update System Health alerts.")}
          </p>
        )}
        {!inbox && !failed && (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            {t("Loading alerts…")}
          </p>
        )}
        {inbox?.alerts.length === 0 && (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            {t("No System Health alerts yet.")}
          </p>
        )}
        {inbox?.alerts.map((alert) => {
          const recovered = alert.kind === "recovered";
          const Icon = recovered ? CircleCheck : CircleAlert;
          return (
            <DropdownMenuItem
              key={alert.id}
              asChild
              className={alert.read ? "py-2" : "bg-secondary/60 py-2"}
            >
              <Link
                href="/admin-console/system-health#incident-history"
                onClick={() => {
                  setOpen(false);
                  void markRead(alert);
                }}
              >
                <Icon
                  className={recovered ? "text-emerald-700" : "text-amber-700"}
                  aria-hidden
                />
                <span>
                  <span
                    className={alert.read ? "block" : "block font-semibold"}
                  >
                    {t(
                      recovered
                        ? "{service} recovered"
                        : "{service} issue persists",
                      {
                        service: t(systemHealthServiceName(alert.service)),
                      },
                    )}
                  </span>
                  <time
                    className="block text-xs text-muted-foreground"
                    dateTime={alert.created_at}
                  >
                    {date.format(new Date(alert.created_at))}
                  </time>
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
