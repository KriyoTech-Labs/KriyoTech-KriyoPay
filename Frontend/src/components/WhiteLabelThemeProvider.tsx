"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { API_URL, workspaceKey } from "@/lib/api";
import { WorkspaceLoading } from "@/components/workspace-loading";
import { iconProducts, iconProductsPath } from "@/lib/icon-products";

interface ThemeConfig {
  primaryColor: string;
  secondaryColor: string;
  companyName: string;
  logoLight?: string;
  logoDark?: string;
  favicon?: string;
  loginBackground?: string;
  supportEmail?: string;
  termsUrl?: string;
  privacyUrl?: string;
}

const defaultTheme: ThemeConfig = {
  primaryColor: "#1F3D2B",
  secondaryColor: "#4A6B3D",
  companyName: "KriyoConnect",
  supportEmail: "support@kriyopay.com",
  termsUrl: "/terms",
  privacyUrl: "/privacy",
};

interface ThemeContextType {
  theme: ThemeConfig;
  loading: boolean;
  refreshTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: defaultTheme,
  loading: true,
  refreshTheme: async () => {},
});

export function WhiteLabelThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [theme, setTheme] = useState<ThemeConfig>(defaultTheme);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();
  const hasProductIcon = iconProducts.some(
    ({ slug }) => pathname === `${iconProductsPath}/${slug}`,
  );
  const hasProductTitle = pathname === iconProductsPath || hasProductIcon;
  const requestedWorkspace = useRef<string | null>(null);
  const sequence = useRef(0);

  const fetchTheme = useCallback(async () => {
    const key = workspaceKey();
    requestedWorkspace.current = key;
    const request = ++sequence.current;
    try {
      const res = await fetch(`${API_URL}/whitelabel/theme`, {
        headers: key ? { "X-Workspace": key } : undefined,
      });

      if (res.ok) {
        const data = await res.json();
        if (request === sequence.current)
          setTheme({ ...defaultTheme, ...data });
      } else if (request === sequence.current) {
        setTheme(defaultTheme);
      }
    } catch (error) {
      if (request === sequence.current) setTheme(defaultTheme);
      console.warn("Failed to fetch theme:", error);
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (requestedWorkspace.current !== workspaceKey()) void fetchTheme();
  }, [pathname, fetchTheme]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === "kriyopay_workspace" &&
        requestedWorkspace.current !== workspaceKey()
      ) {
        void fetchTheme();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [fetchTheme]);

  // Apply CSS variables to document root
  useEffect(() => {
    if (!loading) {
      const root = document.documentElement;
      root.style.setProperty("--color-primary", theme.primaryColor);
      root.style.setProperty("--color-secondary", theme.secondaryColor);
    }
  }, [theme.primaryColor, theme.secondaryColor, loading]);

  useEffect(() => {
    if (loading || hasProductIcon || !theme.favicon) return;
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = theme.favicon;
    document.head.appendChild(link);
    return () => link.remove();
  }, [hasProductIcon, loading, theme.favicon]);

  useEffect(() => {
    if (!loading && !hasProductTitle)
      document.title = `${theme.companyName} - Business Operations`;
  }, [hasProductTitle, loading, theme.companyName]);

  return (
    <>
      {loading ? (
        <WorkspaceLoading />
      ) : (
        <ThemeContext.Provider
          value={{ theme, loading, refreshTheme: fetchTheme }}
        >
          {children}
        </ThemeContext.Provider>
      )}
    </>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within WhiteLabelThemeProvider");
  }
  return context;
}

export function useCompanyName() {
  const { theme } = useTheme();
  return theme.companyName;
}

export function usePrimaryColor() {
  const { theme } = useTheme();
  return theme.primaryColor;
}

export function useSecondaryColor() {
  const { theme } = useTheme();
  return theme.secondaryColor;
}
