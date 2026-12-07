import "./globals.css";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Space_Grotesk, JetBrains_Mono, Space_Mono } from "next/font/google";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v14-appRouter";
import { FormNavigationGuard } from "@/components/form-navigation-guard";
import { LanguageProvider } from "@/components/language-provider";
import { MuiProvider } from "@/components/mui-provider";
import { PartnerBrandProvider } from "@/components/partner-brand";
import { ProductDialogs } from "@/components/product-dialogs";
import { WhiteLabelThemeProvider } from "@/components/WhiteLabelThemeProvider";
import { WorkspaceLayout } from "@/components/WorkspaceLayout";
import { IdentityGate } from "@/features/auth/identity-gate";
import { brandColors } from "@/lib/brand-colors";
import { productName, productTagline } from "@/lib/product-brand";

// Self-hosted Google Fonts with automatic SRI via next/font
const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${productName} · Business Operations`,
  description: productTagline,
};

export const viewport: Viewport = { themeColor: brandColors.green };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const fontVariables = [
    ibmPlexSans.variable,
    spaceGrotesk.variable,
    jetbrainsMono.variable,
    spaceMono.variable,
  ].join(" ");

  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body>
        <WhiteLabelThemeProvider>
          <LanguageProvider>
            <AppRouterCacheProvider>
              <PartnerBrandProvider>
                <MuiProvider>
                  <ProductDialogs>
                    <FormNavigationGuard>
                      <IdentityGate><WorkspaceLayout>{children}</WorkspaceLayout></IdentityGate>
                    </FormNavigationGuard>
                  </ProductDialogs>
                </MuiProvider>
              </PartnerBrandProvider>
            </AppRouterCacheProvider>
          </LanguageProvider>
        </WhiteLabelThemeProvider>
      </body>
    </html>
  );
}
