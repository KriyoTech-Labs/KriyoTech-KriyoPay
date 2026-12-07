"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BarChart3, Eye, EyeOff, Layers3, LoaderCircle, Workflow } from "lucide-react";
import { LanguagePicker } from "@/components/language-picker";
import { ProductName, usePartnerBrand } from "@/components/partner-brand";
import { useLanguage } from "@/components/language-provider";
import { ProviderMessage } from "@/components/provider-message";
import "./identity.css";

function ProductPreview() {
  const { t } = useLanguage();
  return <figure className="identity-preview">
    <figcaption><span><BarChart3 size={17} aria-hidden />{t("Enterprise control tower")}</span><small>{t("Illustrative preview")}</small></figcaption>
    <div className="identity-preview-body" aria-hidden="true">
      <div className="identity-preview-labels"><span>{t("Operations")}</span><span>{t("Finance")}</span><span>{t("Approvals")}</span></div>
      <div className="identity-preview-chart">
        {[34, 49, 41, 61, 54, 72, 64, 87, 76, 93].map((height, index) => <div key={height} style={{ height: `${height}%`, opacity: 0.43 + index * 0.061 }} />)}
      </div>
      <div className="identity-preview-key"><span>{t("Operational activity")}</span><span>{t("Reporting periods")}</span></div>
    </div>
  </figure>;
}

export function IdentityFrame({ title, description, showcase = false, children }: {
  title: string; description: string; showcase?: boolean; children: ReactNode;
}) {
  const { t } = useLanguage();
  const brand = usePartnerBrand();
  return <main className={`identity-page${showcase ? " identity-page--split" : ""}`}>
    {showcase && <aside className="identity-story" aria-label={t("KriyoConnect product overview")}>
      <div className="identity-story-copy">
        <div className="identity-story-brand"><Layers3 size={18} aria-hidden />{t("Enterprise ERP")}</div>
        <h2>{t("Your entire enterprise. Connected.")}</h2>
        <p>{t("Manage business operations, finance, and approvals in one workspace.")}</p>
      </div>
      <ProductPreview />
      <div className="identity-capabilities">
        <span><Workflow size={16} aria-hidden />{t("Connected workflows")}</span>
        <span><BarChart3 size={16} aria-hidden />{t("Business analytics")}</span>
      </div>
    </aside>}
    <div className="identity-access">
      <header className="identity-header">
        <Link className="identity-brand" href="/login" aria-label={t("KriyoConnect sign in")}>
          <Image src="/kriyotech-monogram-ivory.jpg" width={36} height={36} alt="" priority />
          <span><strong><ProductName /></strong><small>KriyoTech Labs</small></span>
        </Link>
        <LanguagePicker compact />
      </header>
      <section aria-labelledby="identity-heading" className="identity-content">
        <h1 id="identity-heading" tabIndex={-1}>{title}</h1>
        <p className="identity-description">{description}</p>
        {children}
      </section>
      <footer className="identity-footer">
        <span>© {new Date().getFullYear()} KriyoTech Labs</span>
        <a href={`mailto:${brand.support_email}`}>{t("Contact support")}</a>
      </footer>
    </div>
  </main>;
}

export function IdentityAlert({ children, success = false }: { children: string; success?: boolean }) {
  if (!children) return null;
  return <p role={success ? "status" : "alert"} className={`identity-message ${success ? "identity-message--status" : ""}`}><ProviderMessage message={children} /></p>;
}

export function IdentitySubmit({ busy, label, working, disabled = false }: { busy: boolean; label: string; working: string; disabled?: boolean }) {
  return <button type="submit" className="identity-submit" disabled={busy || disabled}>
    {busy && <LoaderCircle size={17} className="identity-spinner" aria-hidden />}{busy ? working : label}
  </button>;
}

export function IdentityBack({ label }: { label?: string }) {
  const { t } = useLanguage();
  return <Link className="identity-back" href="/login"><ArrowLeft size={16} aria-hidden />{label || t("Back to sign in")}</Link>;
}

export function PasswordField({ label, name, disabled, current = false, hint }: {
  label: string; name: string; disabled?: boolean; current?: boolean; hint?: string;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="identity-field">
    <label htmlFor={id}>{label}</label>
    <div className="identity-password">
      <input id={id} name={name} type={visible ? "text" : "password"} autoComplete={current ? "current-password" : "new-password"}
        minLength={current ? undefined : 12} maxLength={1024} required disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} />
      <button type="button" disabled={disabled} aria-label={t(visible ? "Hide password" : "Show password")} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>;
}

export function useSecretLink(keys: string[]) {
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const captured = useRef(false);
  const list = keys.join(",");
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const data: Record<string, string> = {};
    for (const key of list.split(",")) {
      data[key] = fragment.get(key) || url.searchParams.get(key) || "";
      url.searchParams.delete(key);
      fragment.delete(key);
    }
    url.hash = fragment.toString();
    window.history.replaceState(null, "", url);
    setValues(data);
  }, [list]);
  return values;
}
