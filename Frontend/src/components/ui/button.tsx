"use client";

import {
  forwardRef,
  isValidElement,
  type ButtonHTMLAttributes,
  type ElementType,
} from "react";
import MuiButton from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  variant?:
    | "default"
    | "destructive"
    | "outline"
    | "secondary"
    | "ghost"
    | "link"
    | null;
  size?: "default" | "sm" | "lg" | "icon" | null;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      asChild,
      variant = "default",
      size = "default",
      type,
      children,
      color: _color,
      ...props
    },
    ref,
  ) {
    const muiVariant =
      variant === "outline"
        ? "outlined"
        : variant === "ghost" || variant === "link"
          ? "text"
          : "contained";
    const muiSize =
      size === "sm" ? "small" : size === "lg" ? "large" : "medium";
    const color =
      variant === "destructive"
        ? "error"
        : variant === "secondary"
          ? "secondary"
          : variant === "ghost"
            ? "inherit"
            : "primary";
    const sx = {
      gap: 1,
      whiteSpace: "nowrap",
      "& svg": { flexShrink: 0 },
      ...(variant === "link" && { "&:hover": { textDecoration: "underline" } }),
    } as const;

    if (asChild && isValidElement(children)) {
      const { children: label, className, ...childProps } = children.props;
      return (
        <MuiButton
          component={children.type as ElementType}
          ref={ref}
          color={color}
          variant={muiVariant}
          size={muiSize}
          sx={sx}
          {...props}
          {...childProps}
          className={[props.className, className].filter(Boolean).join(" ")}
        >
          {label}
        </MuiButton>
      );
    }
    if (size === "icon")
      return (
        <IconButton ref={ref} type={type ?? "button"} color={color} {...props}>
          {children}
        </IconButton>
      );
    return (
      <MuiButton
        ref={ref}
        type={type ?? "button"}
        color={color}
        variant={muiVariant}
        size={muiSize}
        sx={sx}
        {...props}
      >
        {children}
      </MuiButton>
    );
  },
);
