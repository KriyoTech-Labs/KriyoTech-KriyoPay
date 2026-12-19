"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  BarChart3,
  Eye,
  EyeOff,
  Layers3,
  Workflow,
} from "lucide-react";
import { LanguagePicker } from "@/components/language-picker";
import { ProductName, usePartnerBrand } from "@/components/partner-brand";
import { useLanguage } from "@/components/language-provider";
import { ProviderMessage } from "@/components/provider-message";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import { MainCard } from "@/mantis/components/main-card";
import AuthBackground from "@/mantis/layout/auth-background";
import "./identity.css";

function ProductPreview() {
  const { t } = useLanguage();
  return (
    <figure className="identity-preview">
      <figcaption>
        <span>
          <BarChart3 size={17} aria-hidden />
          {t("Enterprise control tower")}
        </span>
        <small>{t("Illustrative preview")}</small>
      </figcaption>
      <div className="identity-preview-body" aria-hidden="true">
        <div className="identity-preview-labels">
          <span>{t("Operations")}</span>
          <span>{t("Finance")}</span>
          <span>{t("Approvals")}</span>
        </div>
        <div className="identity-preview-chart">
          {[34, 49, 41, 61, 54, 72, 64, 87, 76, 93].map((height, index) => (
            <div
              key={height}
              style={{ height: `${height}%`, opacity: 0.43 + index * 0.061 }}
            />
          ))}
        </div>
        <div className="identity-preview-key">
          <span>{t("Operational activity")}</span>
          <span>{t("Reporting periods")}</span>
        </div>
      </div>
    </figure>
  );
}

export function IdentityFrame({
  title,
  description,
  showcase = false,
  children,
}: {
  title: string;
  description: string;
  showcase?: boolean;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const brand = usePartnerBrand();
  return (
    <main className={`identity-page${showcase ? " identity-page--split" : ""}`}>
      {showcase && (
        <aside
          className="identity-story"
          aria-label={t("KriyoConnect product overview")}
        >
          <div className="identity-story-copy">
            <div className="identity-story-brand">
              <Layers3 size={18} aria-hidden />
              {t("Enterprise ERP")}
            </div>
            <h2>{t("Your entire enterprise. Connected.")}</h2>
            <p>
              {t(
                "Manage business operations, finance, and approvals in one workspace.",
              )}
            </p>
          </div>
          <ProductPreview />
          <div className="identity-capabilities">
            <span>
              <Workflow size={16} aria-hidden />
              {t("Connected workflows")}
            </span>
            <span>
              <BarChart3 size={16} aria-hidden />
              {t("Business analytics")}
            </span>
          </div>
        </aside>
      )}
      <Box
        className="identity-access"
        sx={{ position: "relative", isolation: "isolate", overflow: "clip" }}
      >
        <AuthBackground />
        <header className="identity-header">
          <Link
            className="identity-brand"
            href="/login"
            aria-label={t("KriyoConnect sign in")}
          >
            <Image
              src="/kriyotech-monogram-ivory.jpg"
              width={36}
              height={36}
              alt=""
              priority
            />
            <span>
              <strong>
                <ProductName />
              </strong>
              <small>KriyoTech Labs</small>
            </span>
          </Link>
          <LanguagePicker compact />
        </header>
        <MainCard
          component="section"
          aria-labelledby="identity-heading"
          className="identity-content"
          withContent={false}
          boxShadow
          sx={{
            m: 2,
            width: "min(calc(100% - 32px), 475px)",
            p: { xs: 2.5, sm: 4 },
          }}
        >
          <Typography
            component="h1"
            variant="h3"
            id="identity-heading"
            tabIndex={-1}
          >
            {title}
          </Typography>
          <Typography variant="body2" className="identity-description">
            {description}
          </Typography>
          {children}
        </MainCard>
        <footer className="identity-footer">
          <span>© {new Date().getFullYear()} KriyoTech Labs</span>
          <a href={`mailto:${brand.support_email}`}>{t("Contact support")}</a>
        </footer>
      </Box>
    </main>
  );
}

export function IdentityAlert({
  children,
  success = false,
}: {
  children: string;
  success?: boolean;
}) {
  if (!children) return null;
  return (
    <Alert
      severity={success ? "success" : "error"}
      role={success ? "status" : "alert"}
    >
      <ProviderMessage message={children} />
    </Alert>
  );
}

export function IdentitySubmit({
  busy,
  label,
  working,
  disabled = false,
}: {
  busy: boolean;
  label: string;
  working: string;
  disabled?: boolean;
}) {
  return (
    <Button
      type="submit"
      variant="contained"
      fullWidth
      disabled={busy || disabled}
      sx={{ minHeight: 46 }}
      startIcon={
        busy ? (
          <CircularProgress size={16} color="inherit" aria-hidden />
        ) : undefined
      }
    >
      {busy ? working : label}
    </Button>
  );
}

export function IdentityBack({ label }: { label?: string }) {
  const { t } = useLanguage();
  return (
    <Button
      component={Link}
      href="/login"
      startIcon={<ArrowLeft size={16} aria-hidden />}
    >
      {label || t("Back to sign in")}
    </Button>
  );
}

export function IdentityInput({
  label,
  id,
  name,
  type,
  value,
  defaultValue,
  required,
  disabled,
  autoComplete,
  onChange,
  ...inputProps
}: ComponentProps<"input"> & { label: string }) {
  return (
    <TextField
      label={label}
      id={id}
      name={name}
      type={type}
      value={value}
      defaultValue={defaultValue}
      required={required}
      disabled={disabled}
      autoComplete={autoComplete}
      fullWidth
      onChange={(event) =>
        onChange?.(event as React.ChangeEvent<HTMLInputElement>)
      }
      slotProps={{ htmlInput: inputProps }}
    />
  );
}

export function PasswordField({
  label,
  name,
  disabled,
  current = false,
  hint,
}: {
  label: string;
  name: string;
  disabled?: boolean;
  current?: boolean;
  hint?: string;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      id={id}
      name={name}
      label={label}
      type={visible ? "text" : "password"}
      autoComplete={current ? "current-password" : "new-password"}
      fullWidth
      required
      disabled={disabled}
      helperText={hint}
      slotProps={{
        htmlInput: { minLength: current ? undefined : 12, maxLength: 1024 },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                type="button"
                edge="end"
                disabled={disabled}
                aria-label={t(visible ? "Hide password" : "Show password")}
                aria-pressed={visible}
                onClick={() => setVisible((value) => !value)}
              >
                {visible ? (
                  <EyeOff size={18} aria-hidden />
                ) : (
                  <Eye size={18} aria-hidden />
                )}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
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
