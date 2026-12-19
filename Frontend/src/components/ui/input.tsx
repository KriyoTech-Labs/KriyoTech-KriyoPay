"use client";

import { forwardRef, type ComponentProps } from "react";
import OutlinedInput from "@mui/material/OutlinedInput";

export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(
  function Input(
    {
      className,
      type = "text",
      style,
      id,
      name,
      disabled,
      autoFocus,
      required,
      value,
      defaultValue,
      onChange,
      onBlur,
      onFocus,
      placeholder,
      readOnly,
      ...inputProps
    },
    ref,
  ) {
    return (
      <OutlinedInput
        fullWidth
        size="small"
        className={className}
        style={style}
        type={type}
        id={id}
        name={name}
        disabled={disabled}
        autoFocus={autoFocus}
        required={required}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        onBlur={onBlur}
        onFocus={onFocus}
        placeholder={placeholder}
        readOnly={readOnly}
        inputRef={ref}
        inputProps={inputProps}
      />
    );
  },
);
