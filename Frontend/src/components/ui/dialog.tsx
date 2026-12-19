"use client";

import {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useId,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import MuiDialog from "@mui/material/Dialog";
import MuiDialogTitle from "@mui/material/DialogTitle";
import DialogActions from "@mui/material/DialogActions";
import DialogContentText from "@mui/material/DialogContentText";
import Stack from "@mui/material/Stack";
import IconButton from "@mui/material/IconButton";
import { X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

const DialogContext = createContext({
  open: false,
  setOpen: (_value: boolean) => {},
  titleId: "",
  descriptionId: "",
});

export function Dialog({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [internal, setInternal] = useState(defaultOpen);
  const id = useId();
  function setOpen(next: boolean) {
    if (open === undefined) setInternal(next);
    onOpenChange?.(next);
  }
  return (
    <DialogContext.Provider
      value={{
        open: open ?? internal,
        setOpen,
        titleId: id + "-title",
        descriptionId: id + "-description",
      }}
    >
      {children}
    </DialogContext.Provider>
  );
}

export function DialogTrigger({
  asChild,
  children,
}: {
  asChild?: boolean;
  children: ReactNode;
}) {
  const { setOpen } = useContext(DialogContext);
  if (asChild && isValidElement(children))
    return cloneElement(children, {
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        children.props.onClick?.(event);
        if (!event.defaultPrevented) setOpen(true);
      },
      "aria-haspopup": "dialog",
    });
  return (
    <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {children}
    </button>
  );
}

export function DialogContent({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  const { open, setOpen, titleId, descriptionId } = useContext(DialogContext);
  const { t } = useLanguage();
  const width = className?.match(/\bmax-w-(xl|lg|md|sm|[2-7]xl)\b/)?.[1];
  const maxWidth =
    width && /^(?:lg|md|sm|xl)$/.test(width)
      ? (width as "lg" | "md" | "sm" | "xl")
      : width
        ? "md"
        : "sm";
  return (
    <MuiDialog
      open={open}
      onClose={() => setOpen(false)}
      fullWidth
      maxWidth={maxWidth}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      slotProps={{
        paper: {
          ...props,
          className,
          sx: {
            position: "relative",
            display: "grid",
            gap: 2,
            p: 3,
            overflowY: "auto",
          },
        },
      }}
    >
      {children}
      <IconButton
        aria-label={t("Close")}
        onClick={() => setOpen(false)}
        size="small"
        sx={{ position: "absolute", insetInlineEnd: 12, top: 12 }}
      >
        <X size={18} aria-hidden />
      </IconButton>
    </MuiDialog>
  );
}

export function DialogHeader(props: HTMLAttributes<HTMLDivElement>) {
  return <Stack spacing={0.75} sx={{ pr: 3 }} {...props} />;
}
export function DialogFooter(props: HTMLAttributes<HTMLDivElement>) {
  return <DialogActions {...props} />;
}
export function DialogTitle({
  color: _color,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  const { titleId } = useContext(DialogContext);
  return (
    <MuiDialogTitle
      id={titleId}
      sx={{ p: 0, fontSize: "1.125rem", fontWeight: 600 }}
      {...props}
    />
  );
}
export function DialogDescription({
  color: _color,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  const { descriptionId } = useContext(DialogContext);
  return <DialogContentText id={descriptionId} variant="body2" {...props} />;
}
