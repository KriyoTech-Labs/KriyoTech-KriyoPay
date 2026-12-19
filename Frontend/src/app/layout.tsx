import "./globals.css";
import type { Metadata, Viewport } from "next";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v14-appRouter";
import { FormNavigationGuard } from "@/components/form-navigation-guard";
import { LanguageProvider } from "@/components/language-provider";
import { MuiProvider } from "@/components/mui-provider";
import { PartnerBrandProvider } from "@/components/partner-brand";
import { DialogProvider } from "@/components/dialogs";
import { WhiteLabelThemeProvider } from "@/components/WhiteLabelThemeProvider";
import { WorkspaceLayout } from "@/components/WorkspaceLayout";
import { IdentityGate } from "@/features/auth/identity-gate";
import { brandColors } from "@/lib/brand-colors";
import { productName, productTagline } from "@/lib/product-brand";

export const metadata: Metadata = {
  title: `${productName} · Business Operations`,
  description: productTagline,
};

export const viewport: Viewport = { themeColor: brandColors.green };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <WhiteLabelThemeProvider>
          <LanguageProvider>
            <AppRouterCacheProvider>
              <PartnerBrandProvider>
                <MuiProvider>
                  <DialogProvider>
                    <FormNavigationGuard>
                      <IdentityGate>
                        <WorkspaceLayout>{children}</WorkspaceLayout>
                      </IdentityGate>
                    </FormNavigationGuard>
                  </DialogProvider>
                </MuiProvider>
              </PartnerBrandProvider>
            </AppRouterCacheProvider>
          </LanguageProvider>
        </WhiteLabelThemeProvider>
      </body>
    </html>
  );
}
