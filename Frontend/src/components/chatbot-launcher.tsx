"use client";

import Dialog from "@mui/material/Dialog";
import dynamic from "next/dynamic";
import { Sparkles, X } from "lucide-react";
import { useId, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { NavbarButton } from "@/components/navbar-button";

const AssistantChat = dynamic(
  () =>
    import("@/components/assistant-chat").then(
      (module) => module.AssistantChat,
    ),
  {
    loading: () => (
      <p role="status" className="p-4">
        Loading assistant…
      </p>
    ),
  },
);
const ChatbotUnavailable = dynamic(() =>
  import("@/components/assistant-chat").then(
    (module) => module.ChatbotUnavailable,
  ),
);

export function ChatbotLauncher({
  available,
  showLabel,
}: {
  available: boolean;
  showLabel?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const titleId = useId();
  const dialogId = useId();
  const close = () => setOpen(false);

  return (
    <>
      <NavbarButton
        label={t("Kriyo Intelligence")}
        showLabel={showLabel}
        expanded={open}
        onClick={() => {
          setStarted(true);
          setOpen(true);
        }}
      >
        <Sparkles size={19} aria-hidden />
      </NavbarButton>
      {started && (
        <Dialog
          open={open}
          onClose={close}
          keepMounted
          maxWidth={false}
          slotProps={{
            backdrop: { sx: { bgcolor: "rgba(10, 24, 18, .23)" } },
            paper: {
              id: dialogId,
              "aria-label": t("Kriyo Intelligence"),
              sx: {
                position: "fixed",
                insetInlineEnd: {
                  xs: "max(8px, env(safe-area-inset-right))",
                  sm: 24,
                },
                top: {
                  xs: 8,
                  sm: "calc(var(--workspace-navbar-height, 64px) + 8px)",
                },
                width: { xs: "calc(100vw - 16px)", sm: 436 },
                height: available
                  ? {
                      xs: "calc(100dvh - 16px)",
                      sm: "min(720px, calc(100dvh - 84px))",
                    }
                  : "auto",
                maxHeight: "none",
                m: 0,
                borderRadius: 4,
                overflow: "hidden",
                border: "1px solid #adc8b9",
                boxShadow: "0 24px 75px rgba(23, 57, 45, .3)",
              },
            },
          }}
        >
          {available ? (
            <AssistantChat
              compact
              open={open}
              titleId={titleId}
              onClose={close}
              onNavigate={close}
            />
          ) : (
            <>
              <header className="flex shrink-0 items-center justify-between gap-2 bg-[#15372c] px-4 py-3 text-white">
                <h2
                  id={titleId}
                  className="flex items-center gap-2 text-lg font-semibold"
                >
                  <span aria-hidden="true">🤖</span>
                  {t("AI Assistant Chatbot")}
                </h2>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t("Close chatbot")}
                  onClick={close}
                  className="text-white hover:bg-white/15 hover:text-white"
                >
                  <X size={18} aria-hidden="true" />
                </Button>
              </header>
              <div className="p-4">
                <ChatbotUnavailable />
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
