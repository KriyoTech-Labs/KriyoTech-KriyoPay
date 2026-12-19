"use client";

import { forwardRef, useState, useEffect } from "react";
import {
  TextField as MuiTextField,
  InputAdornment,
  IconButton,
} from "@mui/material";
import { Search, Close } from "@mui/icons-material";

export interface SearchInputProps {
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  onSearch?: () => void;
  debounceMs?: number;
  size?: "small" | "medium";
  ariaLabel?: string;
  style?: React.CSSProperties;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    {
      placeholder = "Search...",
      value,
      onChange,
      onClear,
      onSearch,
      debounceMs = 300,
      size = "medium",
      ariaLabel,
      style,
      ...props
    },
    ref,
  ) {
    const [debouncedValue, setDebouncedValue] = useState(value);

    useEffect(() => {
      const timer = setTimeout(() => {
        setDebouncedValue(value);
        if (onSearch) onSearch();
      }, debounceMs);
      return () => clearTimeout(timer);
    }, [value, debounceMs, onSearch]);

    return (
      <MuiTextField
        ref={ref}
        size={size}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        slotProps={{
          htmlInput: { "aria-label": ariaLabel },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <Search color="action" sx={{ fontSize: 18 }} />
              </InputAdornment>
            ),
            endAdornment: value ? (
              <InputAdornment position="end">
                <IconButton
                  onClick={() => {
                    onChange("");
                    onClear?.();
                  }}
                  edge="end"
                  color="secondary"
                  size="small"
                  aria-label="Clear search"
                >
                  <Close fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          },
        }}
        style={style}
        {...props}
      />
    );
  },
);
