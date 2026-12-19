"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  accessToken,
  browserSessionKey,
  hasBrowserSession,
  refreshAccessToken,
  refreshToken,
} from "@/lib/api";
import { publicIdentityPath } from "@/features/auth/identity";
import { useLanguage } from "@/components/language-provider";
import { WorkspaceLoading } from "@/components/workspace-loading";

export function IdentityGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { t } = useLanguage();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const isPublic = publicIdentityPath(pathname);

  useEffect(() => {
    if (isPublic) return;
    let active = true;
    if (accessToken()) {
      setReady(true);
      return;
    }
    if (!hasBrowserSession() && !refreshToken()) {
      const next = window.location.pathname + window.location.search;
      window.location.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    setFailed(false);
    void refreshAccessToken().then((token) => {
      if (!active) return;
      if (token) setReady(true);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [isPublic, attempt]);

  useEffect(() => {
    if (isPublic) return;
    const beginSignOut = () => setSigningOut(true);
    const syncSession = (event: StorageEvent) => {
      if (
        event.key !== browserSessionKey ||
        event.newValue ||
        hasBrowserSession()
      )
        return;
      beginSignOut();
      window.location.replace("/login");
    };
    window.addEventListener("kriyo:signing-out", beginSignOut);
    window.addEventListener("storage", syncSession);
    return () => {
      window.removeEventListener("kriyo:signing-out", beginSignOut);
      window.removeEventListener("storage", syncSession);
    };
  }, [isPublic]);

  if (isPublic || (ready && !signingOut)) return children;
  return (
    <WorkspaceLoading
      message={t(
        signingOut
          ? "Signing out…"
          : failed
            ? "KriyoConnect could not reconnect to your session."
            : "Opening your workspace…",
      )}
      retry={
        failed && !signingOut
          ? {
              label: t("Retry"),
              onClick: () => setAttempt((value) => value + 1),
            }
          : undefined
      }
    />
  );
}
