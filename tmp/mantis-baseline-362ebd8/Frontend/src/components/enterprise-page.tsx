"use client";

import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { ContentSkeleton } from "@/components/content-skeleton";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function EnterpriseHeading({ title, titleIcon, description, actions, className }: {
  title: string; titleIcon?: ReactNode; description?: string; actions?: ReactNode; className?: string;
}) {
  const { t } = useLanguage();
  return <header className={cn("enterprise-heading", className)}>
    <div className="min-w-0">
      <h1 className={titleIcon ? "flex items-center gap-3" : undefined}>{titleIcon}{t(title)}</h1>
      {description && <p>{t(description)}</p>}
    </div>
    {actions && <div className="enterprise-actions">{actions}</div>}
  </header>;
}

export function EnterprisePage({ title, titleIcon, description, actions, children, className }: {
  title: string; titleIcon?: ReactNode; description?: string; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return <main className={cn("enterprise-page", className)}>
    <EnterpriseHeading title={title} titleIcon={titleIcon} description={description} actions={actions} />
    {children}
  </main>;
}

export function RegisterState({ loading, error, empty, filtered, onRetry, onClear, children }: {
  loading: boolean; error?: string; empty: boolean; filtered?: boolean;
  onRetry: () => void; onClear?: () => void; children: ReactNode;
}) {
  const { t } = useLanguage();
  if (loading) return <ContentSkeleton />;
  if (error) return <EmptyState kind="error" description={t(error)} onAction={onRetry} />;
  if (empty) return <EmptyState kind={filtered ? "search" : "empty"} onAction={filtered ? onClear : undefined} />;
  return <>{children}</>;
}
