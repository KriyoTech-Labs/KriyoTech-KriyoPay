"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import {
  IdentityAlert,
  IdentityFrame,
  IdentitySubmit,
  IdentityInput,
} from "@/features/auth/identity-frame";
import { adminLanding, safeReturnPath } from "@/features/auth/identity";
import { applyIdentity, identityRequest } from "@/lib/api";
import { authSessionStorage } from "@/lib/partner";

type Challenge = {
  mode: "setup" | "verify";
  pendingToken: string;
  remember?: boolean;
  next?: string;
};
const challengeKey = "kriyopay_admin_mfa";

export default function AdminMfaPage() {
  const { t } = useLanguage();
  const [pending, setPending] = useState<Challenge>();
  const [secret, setSecret] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const value = authSessionStorage.getItem(challengeKey);
        const challenge: Challenge | undefined = value
          ? JSON.parse(value)
          : undefined;
        if (
          !challenge ||
          !["setup", "verify"].includes(challenge.mode) ||
          typeof challenge.pendingToken !== "string" ||
          !challenge.pendingToken
        ) {
          throw new Error();
        }
        if (!active) return;
        setPending(challenge);
        if (challenge.mode !== "setup") return;
        const response = await identityRequest("/admin/auth/mfa/setup", {
          mfa_pending_token: challenge.pendingToken,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (
          !active ||
          typeof data.secret !== "string" ||
          typeof data.uri !== "string" ||
          !data.uri.startsWith("otpauth://totp/")
        )
          return;
        setSecret(data.secret);
        try {
          const qr = await import("qrcode");
          const image = await qr.toDataURL(data.uri, {
            errorCorrectionLevel: "M",
            margin: 4,
            scale: 4,
          });
          if (active) setQrImage(image);
        } catch {
          /* Manual setup remains available. */
        }
      } catch {
        if (active)
          setError(
            "The verification session is unavailable. Return to sign-in and try again.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || inFlight.current || code.length !== 6) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const operation = pending.mode === "setup" ? "enable" : "verify";
      const response = await identityRequest(`/admin/auth/mfa/${operation}`, {
        code,
        mfa_pending_token: pending.pendingToken,
        remember: pending.remember === true,
      });
      if (response.status === 429) {
        setError("Too many verification attempts. Wait before trying again.");
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          data?.detail === "Invalid two-factor authentication code."
            ? "The six-digit code was not accepted. Enter a current code."
            : "The verification session is unavailable. Return to sign-in and try again.",
        );
        setCode("");
        return;
      }
      if (
        data?.browser_session !== true ||
        typeof data.access !== "string" ||
        !data.access
      )
        throw new Error();
      applyIdentity(data.access);
      window.location.replace(
        adminLanding(safeReturnPath(pending.next || null)),
      );
    } catch {
      setError(
        "Verification could not be completed. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  const setup = pending?.mode === "setup";
  return (
    <IdentityFrame
      title={t(setup ? "Set up two-factor access" : "Verify your sign-in")}
      description={t(
        setup
          ? "Add this account to your authenticator app, then enter its six-digit code."
          : "Enter the current six-digit code from your authenticator app.",
      )}
    >
      {loading && (
        <IdentityAlert success>
          {t("Preparing secure verification…")}
        </IdentityAlert>
      )}
      {setup && secret && (
        <div className="mb-4 rounded-lg border border-line p-3">
          {qrImage && (
            <Image
              unoptimized
              src={qrImage}
              width={172}
              height={172}
              alt={t("Scan this QR code with your authenticator app")}
              className="mx-auto h-auto max-w-full [image-rendering:pixelated]"
            />
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-forest">
              {t("Show manual setup key")}
            </summary>
            <code className="mt-2 block break-all rounded bg-[var(--brand-subtle)] p-2">
              {secret}
            </code>
          </details>
        </div>
      )}
      <form
        className="identity-form"
        onSubmit={submit}
        aria-busy={busy || loading}
      >
        <IdentityInput
          label={t("Six-digit code")}
          id="identity-mfa-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
          value={code}
          onChange={(event) =>
            setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
          }
          disabled={loading || busy || !pending}
        />
        <IdentityAlert>{error}</IdentityAlert>
        <IdentitySubmit
          label={t(setup ? "Enable two-factor access" : "Verify and continue")}
          working={t("Verifying…")}
          busy={busy}
          disabled={
            loading ||
            !pending ||
            code.length !== 6 ||
            Boolean(setup && !secret)
          }
        />
      </form>
      <button
        type="button"
        className="identity-back"
        onClick={() => {
          authSessionStorage.removeItem(challengeKey);
          window.location.replace("/login");
        }}
      >
        {t("Return to sign in")}
      </button>
    </IdentityFrame>
  );
}
