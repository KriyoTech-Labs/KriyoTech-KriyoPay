"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useEffect,
  ReactNode,
} from "react";
import { ConfirmDialog, AlertDialog } from "@/mantis/components/ConfirmDialog";

interface DialogContextType {
  confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>;
  input: (
    message: string,
    initial?: string,
    options?: InputOptions,
  ) => Promise<string | null>;
  notice: (
    message: string,
    severity?: "success" | "error" | "warning" | "info",
  ) => void;
}

interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
}

interface InputOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface PendingConfirm {
  message: string;
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

interface PendingInput {
  message: string;
  initial: string;
  options: InputOptions;
  resolve: (value: string | null) => void;
}

interface PendingNotice {
  message: string;
  severity: "success" | "error" | "warning" | "info";
  id: number;
}

const DialogContext = createContext<DialogContextType | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null,
  );
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const [notices, setNotices] = useState<PendingNotice[]>([]);
  const noticeIdRef = useRef(0);

  const confirm = useCallback(
    (message: string, options: ConfirmOptions = {}) => {
      return new Promise<boolean>((resolve) => {
        setPendingConfirm({
          message,
          options: {
            title: options.title ?? "Confirm action",
            confirmLabel: options.confirmLabel ?? "Confirm",
            cancelLabel: options.cancelLabel ?? "Cancel",
            variant: options.variant ?? "primary",
          },
          resolve,
        });
      });
    },
    [],
  );

  const input = useCallback(
    (message: string, initial = "", options: InputOptions = {}) => {
      return new Promise<string | null>((resolve) => {
        setPendingInput({
          message,
          initial,
          options: {
            title: options.title ?? "Enter details",
            confirmLabel: options.confirmLabel ?? "Continue",
            cancelLabel: options.cancelLabel ?? "Cancel",
          },
          resolve,
        });
      });
    },
    [],
  );

  const notice = useCallback(
    (
      message: string,
      severity: "success" | "error" | "warning" | "info" = "error",
    ) => {
      const id = ++noticeIdRef.current;
      setNotices((prev) => [...prev, { id, message, severity }]);
      // Auto-remove after 5 seconds
      setTimeout(() => {
        setNotices((prev) => prev.filter((n) => n.id !== id));
      }, 5000);
    },
    [],
  );

  const handleConfirmClose = useCallback(() => {
    setPendingConfirm((prev) => {
      if (prev) prev.resolve(false);
      return null;
    });
  }, []);

  const handleConfirmAction = useCallback(() => {
    setPendingConfirm((prev) => {
      if (prev) prev.resolve(true);
      return null;
    });
  }, []);

  const handleInputClose = useCallback(() => {
    setPendingInput((prev) => {
      if (prev) prev.resolve(null);
      return null;
    });
  }, []);

  const handleInputSubmit = useCallback((value: string) => {
    setPendingInput((prev) => {
      if (prev) prev.resolve(value);
      return null;
    });
  }, []);

  const removeNotice = useCallback((id: number) => {
    setNotices((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return (
    <DialogContext.Provider value={{ confirm, input, notice }}>
      {children}
      {pendingConfirm && (
        <ConfirmDialog
          open
          onClose={handleConfirmClose}
          onConfirm={handleConfirmAction}
          title={pendingConfirm.options.title ?? "Confirm action"}
          message={pendingConfirm.message}
          confirmLabel={pendingConfirm.options.confirmLabel ?? "Confirm"}
          cancelLabel={pendingConfirm.options.cancelLabel ?? "Cancel"}
          variant={pendingConfirm.options.variant ?? "primary"}
        />
      )}
      {pendingInput && (
        <InputDialog
          open
          onClose={handleInputClose}
          onSubmit={handleInputSubmit}
          title={pendingInput.options.title ?? "Enter details"}
          message={pendingInput.message}
          initialValue={pendingInput.initial}
          confirmLabel={pendingInput.options.confirmLabel ?? "Continue"}
          cancelLabel={pendingInput.options.cancelLabel ?? "Cancel"}
        />
      )}
      {notices.map((n) => (
        <AlertDialog
          key={n.id}
          open
          onClose={() => removeNotice(n.id)}
          title={n.severity.charAt(0).toUpperCase() + n.severity.slice(1)}
          message={n.message}
          severity={n.severity}
          confirmLabel="OK"
        />
      ))}
    </DialogContext.Provider>
  );
}

function InputDialog({
  open,
  onClose,
  onSubmit,
  title,
  message,
  initialValue,
  confirmLabel,
  cancelLabel,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void;
  title: string;
  message: string;
  initialValue: string;
  confirmLabel: string;
  cancelLabel: string;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [open]);

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => onSubmit(value)}
      title={title}
      message={message}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      variant="primary"
      // eslint-disable-next-line react/no-children-prop
      children={
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSubmit(value)}
          style={{
            width: "100%",
            marginTop: 16,
            padding: "8px 12px",
            border: "1px solid #ccc",
            borderRadius: 4,
            fontSize: 14,
          }}
          autoFocus
        />
      }
    />
  );
}

export function useDialogs() {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error("useDialogs must be used within a DialogProvider");
  }
  return context;
}

// Re-export Mantis components for direct usage
export { ConfirmDialog, AlertDialog } from "@/mantis/components/ConfirmDialog";
