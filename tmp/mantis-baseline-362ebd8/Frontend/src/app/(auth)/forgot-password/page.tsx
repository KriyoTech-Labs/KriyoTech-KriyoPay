"use client";

import { useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { IdentityAlert, IdentityBack, IdentityFrame, IdentitySubmit } from "@/features/auth/identity-frame";
import { identityRequest } from "@/lib/api";

export default function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const email = String(new FormData(event.currentTarget).get("email") || "").trim();
      const response = await identityRequest("/auth/password-reset/request", { email });
      if (response.status === 429) { setError("Too many recovery requests. Wait before trying again."); return; }
      if (!response.ok) throw new Error();
      setSent(true);
    } catch {
      setError("Password recovery is temporarily unavailable. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <IdentityFrame title={t("Forgot your password?")} description={t("Enter the work email you use to sign in to KriyoConnect.")}>
    {sent ? <IdentityAlert success>{t("If an account exists for this email address, password reset instructions will be sent.")}</IdentityAlert>
      : <form className="identity-form" onSubmit={submit} aria-busy={busy}>
        <div className="identity-field"><label htmlFor="recovery-email">{t("Work email")}</label>
          <input id="recovery-email" name="email" type="email" autoComplete="username" autoCapitalize="none"
            spellCheck={false} maxLength={254} required disabled={busy} /></div>
        <IdentityAlert>{error}</IdentityAlert>
        <IdentitySubmit label={t("Send reset link")} working={t("Sending…")} busy={busy} />
      </form>}
    <IdentityBack />
  </IdentityFrame>;
}
