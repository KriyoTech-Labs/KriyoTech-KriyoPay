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
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";

type MenuState = {
  anchor: HTMLElement | null;
  open: boolean;
  id: string;
  show: (anchor: HTMLElement) => void;
  close: () => void;
};
const MenuContext = createContext<MenuState>({
  anchor: null,
  open: false,
  id: "",
  show: () => {},
  close: () => {},
});

export function DropdownMenu({
  open,
  onOpenChange,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  function show(element: HTMLElement) {
    setAnchor(element);
    onOpenChange?.(true);
  }
  function close() {
    setAnchor(null);
    onOpenChange?.(false);
  }
  return (
    <MenuContext.Provider
      value={{ anchor, open: open ?? Boolean(anchor), id, show, close }}
    >
      {children}
    </MenuContext.Provider>
  );
}

export function DropdownMenuTrigger({
  children,
}: {
  asChild?: boolean;
  children: ReactNode;
}) {
  const { show, open, id } = useContext(MenuContext);
  if (!isValidElement(children)) return null;
  return cloneElement(children, {
    id: id + "-trigger",
    "aria-haspopup": "menu",
    "aria-expanded": open,
    "aria-controls": open ? id : undefined,
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      children.props.onClick?.(event);
      if (!event.defaultPrevented) show(event.currentTarget);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      children.props.onKeyDown?.(event);
      if (
        !event.defaultPrevented &&
        ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)
      ) {
        event.preventDefault();
        show(event.currentTarget);
      }
    },
  });
}

export function DropdownMenuContent({
  align = "start",
  className,
  children,
}: {
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}) {
  const { anchor, open, close, id } = useContext(MenuContext);
  const horizontal = align === "end" ? "right" : "left";
  return (
    <Menu
      anchorEl={anchor}
      open={open && Boolean(anchor)}
      onClose={close}
      anchorOrigin={{ vertical: "bottom", horizontal }}
      transformOrigin={{ vertical: "top", horizontal }}
      slotProps={{
        list: { id, "aria-labelledby": id + "-trigger" },
        paper: { className, sx: { maxWidth: "calc(100vw - 1rem)" } },
      }}
    >
      {children}
    </Menu>
  );
}

type ItemProps = Omit<HTMLAttributes<HTMLElement>, "onSelect"> & {
  asChild?: boolean;
  disabled?: boolean;
  onSelect?: (event: Event) => void;
};

export function DropdownMenuItem({
  asChild,
  children,
  onSelect,
  onClick,
  ...props
}: ItemProps) {
  const { close } = useContext(MenuContext);
  function select(event: React.MouseEvent<HTMLElement>) {
    onClick?.(event);
    onSelect?.(event.nativeEvent);
    if (!event.nativeEvent.defaultPrevented && !event.defaultPrevented) close();
  }
  if (asChild && isValidElement(children)) {
    const {
      children: label,
      onClick: childClick,
      ...childProps
    } = children.props;
    return (
      <MenuItem
        component={children.type as React.ElementType}
        {...props}
        {...childProps}
        onClick={(event: React.MouseEvent<HTMLElement>) => {
          childClick?.(event);
          select(event);
        }}
      >
        {label}
      </MenuItem>
    );
  }
  return (
    <MenuItem {...props} onClick={select}>
      {children}
    </MenuItem>
  );
}

export function DropdownMenuRadioItem({
  selected,
  ...props
}: ItemProps & { selected: boolean }) {
  return (
    <DropdownMenuItem role="menuitemradio" aria-checked={selected} {...props} />
  );
}

export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return (
    <Typography component="li" sx={{ px: 2, py: 1, fontWeight: 600 }}>
      {children}
    </Typography>
  );
}

export const DropdownMenuSeparator = Divider;
