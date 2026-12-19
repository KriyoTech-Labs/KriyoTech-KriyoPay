"use client";

import {
  forwardRef,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import {
  TextField as MuiTextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  FormHelperText,
  InputAdornment,
} from "@mui/material";
import type { TextFieldProps as MuiTextFieldProps } from "@mui/material/TextField";
import { CalendarMonth, Visibility, VisibilityOff } from "@mui/icons-material";
import { useState } from "react";
import { IconButton } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";

export interface FormFieldProps {
  label: string;
  name: string;
  required?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  size?: "small" | "medium";
  sx?: SxProps<Theme>;
}

export interface TextFieldProps extends FormFieldProps {
  type?:
    | "text"
    | "email"
    | "password"
    | "number"
    | "tel"
    | "url"
    | "search"
    | "date"
    | "datetime-local";
  multiline?: boolean;
  minRows?: number;
  maxRows?: number;
  placeholder?: string;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  slotProps?: MuiTextFieldProps["slotProps"];
  value?: string;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  sx?: SxProps<Theme>;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField(
    {
      label,
      name,
      required,
      disabled,
      error,
      helperText,
      fullWidth = true,
      size = "medium",
      type = "text",
      multiline,
      minRows,
      maxRows,
      placeholder,
      min,
      max,
      step,
      inputProps,
      slotProps,
      value,
      onChange,
      sx,
      ...props
    },
    ref,
  ) {
    return (
      <MuiTextField
        ref={ref}
        label={label}
        name={name}
        required={required}
        disabled={disabled}
        error={error}
        helperText={error ? undefined : helperText}
        fullWidth={fullWidth}
        size={size}
        type={type}
        multiline={multiline}
        minRows={minRows}
        maxRows={maxRows}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        slotProps={{
          ...slotProps,
          htmlInput: { min, max, step, ...inputProps, ...slotProps?.htmlInput },
        }}
        sx={sx}
        {...props}
      />
    );
  },
);

export interface SelectFieldProps {
  label: string;
  name: string;
  required?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  size?: "small" | "medium";
  options: { value: string; label: string }[];
  placeholder?: string;
  native?: boolean;
  multiple?: boolean;
  value?: string;
  onChange?: (
    event:
      | React.ChangeEvent<HTMLSelectElement>
      | React.ChangeEvent<HTMLInputElement>
      | React.SyntheticEvent,
  ) => void;
  sx?: SxProps<Theme>;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(
  function SelectField(
    {
      label,
      name,
      required,
      disabled,
      error,
      helperText,
      fullWidth = true,
      size = "medium",
      options,
      placeholder,
      native = false,
      multiple,
      value,
      onChange,
      sx,
      ...props
    },
    ref,
  ) {
    return (
      <FormControl
        fullWidth={fullWidth}
        size={size}
        error={error}
        sx={sx}
        {...props}
      >
        <InputLabel shrink required={required}>
          {label}
        </InputLabel>
        <Select
          ref={ref}
          name={name}
          required={required}
          disabled={disabled}
          multiple={multiple}
          native={native}
          displayEmpty
          value={value}
          // @ts-expect-error - MUI Select onChange type varies with native prop
          onChange={onChange}
          sx={{ minWidth: fullWidth ? "100%" : undefined }}
        >
          {native && placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {native &&
            options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          {!native && placeholder && (
            <MenuItem value="" disabled>
              {placeholder}
            </MenuItem>
          )}
          {!native &&
            options.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
        </Select>
        {error && helperText && (
          <FormHelperText error>{helperText}</FormHelperText>
        )}
      </FormControl>
    );
  },
);

export interface DateFieldProps {
  label: string;
  name: string;
  required?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  size?: "small" | "medium";
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  sx?: SxProps<Theme>;
}

export function DateField({
  label,
  name,
  required,
  disabled,
  error,
  helperText,
  fullWidth = true,
  size = "medium",
  value,
  onChange,
  min,
  max,
  sx,
  ...props
}: DateFieldProps) {
  return (
    <MuiTextField
      label={label}
      name={name}
      required={required}
      disabled={disabled}
      error={error}
      helperText={error ? undefined : helperText}
      fullWidth={fullWidth}
      size={size}
      type="date"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      sx={sx}
      {...props}
      slotProps={{
        htmlInput: { min, max },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <CalendarMonth color="action" />
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

export interface PasswordFieldProps {
  label: string;
  name: string;
  required?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  size?: "small" | "medium";
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  showToggle?: boolean;
  sx?: SxProps<Theme>;
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  function PasswordField(
    {
      label,
      name,
      required,
      disabled,
      error,
      helperText,
      fullWidth = true,
      size = "medium",
      value,
      onChange,
      placeholder,
      showToggle = true,
      sx,
      ...props
    },
    ref,
  ) {
    const [show, setShow] = useState(false);

    return (
      <MuiTextField
        ref={ref}
        label={label}
        name={name}
        required={required}
        disabled={disabled}
        error={error}
        helperText={error ? undefined : helperText}
        fullWidth={fullWidth}
        size={size}
        type={show ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        sx={sx}
        {...props}
        slotProps={{
          input: {
            endAdornment: showToggle ? (
              <InputAdornment position="end">
                <IconButton
                  onClick={() => setShow(!show)}
                  onMouseDown={(event) => event.preventDefault()}
                  edge="end"
                  color="secondary"
                  size="small"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? (
                    <VisibilityOff fontSize="small" />
                  ) : (
                    <Visibility fontSize="small" />
                  )}
                </IconButton>
              </InputAdornment>
            ) : undefined,
          },
        }}
      />
    );
  },
);
