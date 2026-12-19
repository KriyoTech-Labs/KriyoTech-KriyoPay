"use client";

import { ReactNode } from "react";
import {
  render as rtlRender,
  RenderOptions,
  RenderResult,
} from "@testing-library/react";
import { DialogProvider } from "@/components/dialogs";
import { LanguageProvider } from "@/components/language-provider";

interface DialogProviderProps {
  children: ReactNode;
}

export function renderWithDialogProvider(
  ui: ReactNode,
  options?: Omit<RenderOptions, "wrapper">,
): RenderResult {
  return rtlRender(ui, {
    wrapper: ({ children }) => (
      <LanguageProvider>
        <DialogProvider>{children}</DialogProvider>
      </LanguageProvider>
    ),
    ...options,
  });
}

export { renderWithDialogProvider as render };
export * from "@testing-library/react";
