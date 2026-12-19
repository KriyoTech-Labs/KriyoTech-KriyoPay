"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CircleAlert,
  CreditCard,
  MailWarning,
  ClipboardCheck,
  AlarmClock,
  Receipt,
} from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { refreshEveryMinute } from "./refresh-every-minute";
import { SystemHealthAttention } from "./system-health";

const categories = {
  past_due: {
    label: "Past-due subscriptions",
    icon: CircleAlert,
    date: "Billing date",
  },
  payments: {
    label: "Failed payments",
    icon: CreditCard,
    date: "Payment created",
  },
  trials: {
    label: "Trials ending in the next 7 days",
    icon: CalendarClock,
    date: "Trial ends",
  },
  invitations: {
    label: "Failed owner invitations",
    icon: MailWarning,
    date: "Last updated",
  },
  overdue_invoices: {
    label: "Overdue billing invoices",
    icon: Receipt,
    date: "Due date",
  },
  follow_ups: {
    label: "Overdue company follow-ups",
    icon: AlarmClock,
    date: "Follow-up date",
  },
  stalled: {
    label: "Stalled onboarding",
    icon: ClipboardCheck,
    date: "Company created",
  },
};

type Category = keyof typeof categories;
type Item = {
  id: string;
  company: string;
  href: string;
  date: string | null;
  detail?: string;
  status?: string;
  amount?: number;
  currency?: string;
};
type Group = {
  category: Category;
  total: number;
  page: number;
  pages: number;
  items: Item[];
};

export function AdminAttentionQueue({ revision }: { revision: number }) {
  const { locale, t } = useLanguage();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [pages, setPages] = useState<Partial<Record<Category, number>>>({});
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    for (const [category, page] of Object.entries(pages))
      params.set(`${category}_page`, String(page));
    const path = `/admin/dashboard/attention${params.size ? `?${params}` : ""}`;
    return refreshEveryMinute(async (signal) => {
      setLoading(true);
      try {
        const response = await apiFetch(path, { signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const result: { groups: Group[] } = await response.json();
        if (!Array.isArray(result.groups)) throw new Error();
        if (!signal.aborted) {
          setGroups(result.groups);
          setError(false);
        }
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    });
  }, [attempt, pages, revision]);

  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  });
  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader className="border-b px-5 py-4">
        <CardTitle className="text-base">{t("Needs attention")}</CardTitle>
      </CardHeader>
      <CardContent className="p-4">
        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 text-sm text-rose-700"
          >
            {t("Could not load the attention queue.")}{" "}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("Retry")}
            </Button>
          </div>
        )}
        {!groups && loading && !error && (
          <p className="mb-3 text-sm text-muted-foreground" role="status">
            {t("Loading records…")}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {!error &&
            groups?.map((group) => {
              const category = categories[group.category];
              const Icon = category.icon;
              return (
                <section
                  key={group.category}
                  className="min-w-0 rounded-lg border"
                >
                  <div className="flex min-h-12 items-center gap-2 border-b px-3 py-2">
                    <Icon
                      size={16}
                      className="shrink-0 text-forest"
                      aria-hidden
                    />
                    <h3 className="flex-1 text-sm font-semibold">
                      {t(category.label)}
                    </h3>
                    <Badge variant="outline">{group.total}</Badge>
                  </div>
                  {group.items.length ? (
                    <ul className="divide-y">
                      {group.items.map((item) => (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            className="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-secondary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest"
                          >
                            <span className="min-w-0 flex-1 break-words">
                              <span className="block text-sm font-medium">
                                {item.company}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {[
                                  item.detail,
                                  item.status && t(item.status),
                                  item.amount != null &&
                                    new Intl.NumberFormat(locale, {
                                      style: "currency",
                                      currency: item.currency || "INR",
                                    }).format(item.amount / 100),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            {item.date && (
                              <span className="shrink-0 text-right text-xs text-muted-foreground">
                                <span className="block">
                                  {t(category.date)}
                                </span>
                                <time dateTime={item.date}>
                                  {date.format(new Date(item.date))}
                                </time>
                              </span>
                            )}
                            <ArrowRight
                              size={14}
                              className="shrink-0 text-forest"
                              aria-hidden
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-3 py-4 text-xs text-muted-foreground">
                      {t("No matching records.")}
                    </p>
                  )}
                  {group.pages > 1 && (
                    <nav
                      aria-label={t(category.label)}
                      className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground"
                    >
                      <span>
                        {t("Page {value1} of {value2}", {
                          value1: String(group.page),
                          value2: String(group.pages),
                        })}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          disabled={loading || group.page <= 1}
                          onClick={() =>
                            setPages((current) => ({
                              ...current,
                              [group.category]: group.page - 1,
                            }))
                          }
                        >
                          {t("Previous")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          type="button"
                          disabled={loading || group.page >= group.pages}
                          onClick={() =>
                            setPages((current) => ({
                              ...current,
                              [group.category]: group.page + 1,
                            }))
                          }
                        >
                          {t("Next")}
                        </Button>
                      </div>
                    </nav>
                  )}
                </section>
              );
            })}
          <SystemHealthAttention revision={revision} />
        </div>
      </CardContent>
    </Card>
  );
}
