"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useLanguage } from "@/components/language-provider";
import {
  IdentityAlert,
  IdentitySubmit,
  IdentityInput,
} from "@/features/auth/identity-frame";
import { identityRequest, refreshAccessToken } from "@/lib/api";

type Options = Record<string, unknown>;
type CredentialAPI = typeof PublicKeyCredential & {
  parseCreationOptionsFromJSON?: (
    options: Options,
  ) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (
    options: Options,
  ) => PublicKeyCredentialRequestOptions;
};

export type Challenge = {
  pending: string;
  workspace_mfa_setup: boolean;
  authenticator: boolean;
  passkey: boolean;
  workspace?: string;
};
export type TotpSetup = { pending: string; secret: string; uri: string };
export type VerifiedWorkspace = {
  access: string;
  browser_session: true;
  recovery_codes?: string[];
};

export function supportsPasskeys() {
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    !window.PublicKeyCredential
  )
    return false;
  const api = window.PublicKeyCredential as CredentialAPI;
  return (
    typeof api.parseCreationOptionsFromJSON === "function" &&
    typeof api.parseRequestOptionsFromJSON === "function" &&
    typeof api.prototype.toJSON === "function"
  );
}

export async function securityRequest<T>(
  path: string,
  data?: object,
  access?: string,
  workspace?: string,
): Promise<T> {
  let response = await identityRequest(path, data, access, workspace);
  if (access && response.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed)
      response = await identityRequest(path, data, refreshed, workspace);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof result.detail === "string" ? result.detail : undefined;
    throw new Error(
      response.status === 429
        ? "Too many attempts. Wait before trying again."
        : detail || "Could not complete verification.",
    );
  }
  return result;
}

export async function passkeyCeremony(
  path: string,
  operation: "register" | "passkey",
  data: { label?: string } & Record<string, unknown>,
  context?: { access: string; workspace: string },
) {
  const api = window.PublicKeyCredential as CredentialAPI;
  const { pending, options } = await securityRequest<{
    pending: string;
    options: Options;
  }>(`${path}/${operation}/start`, data, context?.access, context?.workspace);
  const credential = (
    operation === "register"
      ? await navigator.credentials.create({
          publicKey: api.parseCreationOptionsFromJSON!(options),
        })
      : await navigator.credentials.get({
          publicKey: api.parseRequestOptionsFromJSON!(options),
        })
  ) as (PublicKeyCredential & { toJSON?: () => object }) | null;
  if (!credential?.toJSON)
    throw new Error("The browser did not return a passkey.");
  return securityRequest<VerifiedWorkspace>(
    `${path}/${operation}/finish`,
    {
      pending,
      credential: credential.toJSON(),
      label: data.label,
    },
    context?.access,
    context?.workspace,
  );
}

export function TotpEnrollment({ setup }: { setup: TotpSetup }) {
  const { t } = useLanguage();
  const [qr, setQr] = useState("");
  useEffect(() => {
    let mounted = true;
    setQr("");
    void import("qrcode")
      .then((module) => module.toDataURL(setup.uri))
      .then((url) => {
        if (mounted) setQr(url);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [setup.uri]);
  return (
    <div className="grid gap-2 text-sm">
      <p>
        {t(
          "Scan this QR code with an authenticator app, or enter the setup key manually.",
        )}
      </p>
      {qr && (
        <Image
          unoptimized
          width={160}
          height={160}
          src={qr}
          alt={t("Authenticator setup QR code")}
        />
      )}
      <details>
        <summary className="cursor-pointer">
          {t("Show manual setup key")}
        </summary>
        <code className="break-all select-all">{setup.secret}</code>
      </details>
    </div>
  );
}

export function VerificationCode({
  recovery = false,
  disabled,
}: {
  recovery?: boolean;
  disabled: boolean;
}) {
  const { t } = useLanguage();
  return (
    <IdentityInput
      label={t(recovery ? "Recovery code" : "Six-digit code")}
      key={recovery ? "recovery" : "totp"}
      id="workspace-verification-code"
      name="code"
      required
      autoComplete={recovery ? "off" : "one-time-code"}
      autoCorrect="off"
      autoCapitalize="characters"
      inputMode={recovery ? "text" : "numeric"}
      minLength={recovery ? 24 : 6}
      maxLength={recovery ? 27 : 6}
      pattern={recovery ? undefined : "[0-9]{6}"}
      disabled={disabled}
    />
  );
}

export function RecoveryCodes({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="grid gap-3" aria-label={t("Recovery codes")}>
      <h2 className="text-lg font-semibold">{t("Save your recovery codes")}</h2>
      <p className="text-sm">
        {t(
          "Store these codes somewhere safe. Each code works once and is only shown now.",
        )}
      </p>
      <ul className="grid gap-x-4 gap-y-1 rounded-md border p-3 font-mono text-sm sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="select-all break-all">
            {code}
          </li>
        ))}
      </ul>
      <button type="button" className="identity-secondary" onClick={onDone}>
        {t("I’ve saved my recovery codes")}
      </button>
    </section>
  );
}

export function WorkspaceVerification({
  challenge,
  passkeys,
  onVerified,
  onBack,
}: {
  challenge: Challenge;
  passkeys: boolean;
  onVerified: (value: VerifiedWorkspace) => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState<TotpSetup>();
  const [recovery, setRecovery] = useState(!challenge.authenticator);
  const [verified, setVerified] = useState<VerifiedWorkspace>();

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not complete verification.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function complete(result: VerifiedWorkspace) {
    if (result.recovery_codes?.length) setVerified(result);
    else await onVerified(result);
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void perform(async () => {
      const result = await securityRequest<VerifiedWorkspace>(
        setup ? "/auth/mfa/totp/finish" : "/auth/mfa/verify",
        {
          pending: setup?.pending || challenge.pending,
          code,
          method: recovery && !setup ? "recovery" : "totp",
        },
      );
      await complete(result);
    });
  }

  return (
    <div className="identity-form">
      <IdentityAlert>{error}</IdentityAlert>
      {verified?.recovery_codes ? (
        <RecoveryCodes
          codes={verified.recovery_codes}
          onDone={() => void perform(() => onVerified(verified))}
        />
      ) : challenge.workspace_mfa_setup && !setup ? (
        <>
          <button
            type="button"
            className="identity-secondary"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                setSetup(
                  await securityRequest<TotpSetup>("/auth/mfa/totp/start", {
                    pending: challenge.pending,
                  }),
                );
              })
            }
          >
            {t("Set up an authenticator app")}
          </button>
          {passkeys && (
            <button
              type="button"
              className="identity-secondary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await complete(
                    await passkeyCeremony("/auth/mfa", "register", {
                      pending: challenge.pending,
                    }),
                  );
                })
              }
            >
              {t("Create a passkey")}
            </button>
          )}
        </>
      ) : (
        <>
          {setup && <TotpEnrollment setup={setup} />}
          <form className="identity-form" onSubmit={verify} aria-busy={busy}>
            <VerificationCode recovery={recovery && !setup} disabled={busy} />
            <IdentitySubmit
              label={t("Verify and continue")}
              working={t("Verifying…")}
              busy={busy}
            />
          </form>
          {!setup && challenge.authenticator && (
            <button
              type="button"
              className="identity-back"
              disabled={busy}
              onClick={() => {
                setRecovery((value) => !value);
                setError("");
              }}
            >
              {t(
                recovery ? "Use an authenticator code" : "Use a recovery code",
              )}
            </button>
          )}
          {!setup && challenge.passkey && passkeys && (
            <button
              type="button"
              className="identity-secondary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await complete(
                    await passkeyCeremony("/auth/mfa", "passkey", {
                      pending: challenge.pending,
                    }),
                  );
                })
              }
            >
              {t("Verify with a passkey")}
            </button>
          )}
        </>
      )}
      {!verified && (
        <button
          type="button"
          className="identity-back"
          disabled={busy}
          onClick={onBack}
        >
          {t("Back to sign in")}
        </button>
      )}
    </div>
  );
}
