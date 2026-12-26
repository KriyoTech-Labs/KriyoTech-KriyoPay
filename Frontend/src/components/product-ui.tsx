"use client";
import { useLanguage, translateLabel } from "@/components/language-provider";

import NextLink from "next/link";
import { ValidatedForm, useFieldFeedback } from "@/components/form-validation";
import { EntitySelect } from "@/components/entity-select";
import {
  Children,
  forwardRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  type HTMLAttributes,
  type AnchorHTMLAttributes,
  type ReactNode,
  type CSSProperties,
  useId,
} from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import TextField from "@mui/material/TextField";
import Checkbox from "@mui/material/Checkbox";
import Switch from "@mui/material/Switch";
import Radio from "@mui/material/Radio";
import InputBase from "@mui/material/InputBase";
import NativeSelect from "@mui/material/NativeSelect";
import FormControl from "@mui/material/FormControl";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Typography, { TypographyProps } from "@mui/material/Typography";
import { MainCard } from "@/mantis/components/main-card";
import type { SxProps } from "@mui/system";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import Link from "@mui/material/Link";
import Dialog from "@mui/material/Dialog";
import Drawer from "@mui/material/Drawer";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import CircularProgress from "@mui/material/CircularProgress";
import TableCell from "@mui/material/TableCell";
import Skeleton from "@mui/material/Skeleton";
import Grid from "@mui/material/Grid";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import { ChevronDown } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
export { default as UiTable } from "@mui/material/Table";
export { default as UiTableHead } from "@mui/material/TableHead";
export { default as UiTableBody } from "@mui/material/TableBody";
export { default as UiTableRow } from "@mui/material/TableRow";
export {
  Tabs as UiTabs,
  TabsList as UiTabList,
  TabsTrigger as UiTab,
  TabsContent as UiTabPanel,
};
// Custom badge component that supports success/error variants and flexible children
export const UiBadge = forwardRef<
  HTMLDivElement,
  {
    variant?: 'outlined' | 'filled' | 'success' | 'error' | 'warning' | 'info';
    size?: 'small' | 'medium';
    color?: 'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning';
    children?: React.ReactNode;
    className?: string;
    sx?: SxProps;
    label?: React.ReactNode;
  }
>((props, ref) => {
  const { variant = 'outlined', size = 'small', color, children, className, sx, label, ...rest } = props;
  
  // Map custom variants to Chip variants
  const chipVariant = variant === 'success' || variant === 'error' || variant === 'warning' || variant === 'info' 
    ? 'outlined' 
    : variant;
  
  // Determine color based on variant
  const chipColor = color || (
    variant === 'success' ? 'success' :
    variant === 'error' ? 'error' :
    variant === 'warning' ? 'warning' :
    variant === 'info' ? 'info' :
    'primary'
  );
  
  return (
    <Chip
      ref={ref}
      variant={chipVariant}
      size={size}
      color={chipColor}
      className={className}
      sx={sx}
      label={label || children}
      {...rest}
    />
  );
});
UiBadge.displayName = 'UiBadge';
export const UiSkeleton = Skeleton;
export const UiCard = Card;
export const UiCardContent = CardContent;
export const UiGrid = Grid;
export const UiGridItem = (props: any) => <Grid {...props} />;
export const FormTextarea = (props: any) => <UiTextarea {...props} />;

// Keep layout utilities; MUI owns control borders, typography, focus and disabled states.
function layoutClasses(value = "") {
  return value
    .split(/\s+/)
    .filter(
      (token) =>
        !/^(?:(?:hover|focus|focus-visible|disabled):)*(?:border(?:-|$)|rounded(?:-|$)|bg-|text-|font-|px-|py-|p-|outline-|ring-|shadow)/.test(
          token,
        ),
    )
    .join(" ");
}

export const UiBox = Box;
export function UiMain(props: HTMLAttributes<HTMLElement>) {
  return <Box component="main" {...props} />;
}
export function UiHeader(props: HTMLAttributes<HTMLElement>) {
  return <Box component="header" {...props} />;
}
export function UiAside(props: HTMLAttributes<HTMLElement>) {
  return <Box component="aside" {...props} />;
}
export function UiFooter(props: HTMLAttributes<HTMLElement>) {
  return <Box component="footer" {...props} />;
}
export function UiNav(props: HTMLAttributes<HTMLElement>) {
  return <Box component="nav" {...props} />;
}
export function UiSection(props: HTMLAttributes<HTMLElement>) {
  return props.className?.includes("bg-white") ? (
    <MainCard component="section" withContent={false} {...props} />
  ) : (
    <Box component="section" {...props} />
  );
}
export function UiArticle(props: HTMLAttributes<HTMLElement>) {
  return <MainCard component="article" withContent={false} {...props} />;
}
export const UiForm = ValidatedForm;
export function UiLabel({
  color: _color,
  className,
  ...props
}: HTMLAttributes<HTMLLabelElement> & { htmlFor?: string }) {
  const color = className?.includes("text-white") ? "#fff" : "text.primary";
  return (
    <FormLabel
      component="label"
      className={className}
      {...props}
      sx={{ color, fontSize: 12, fontWeight: 600, "&.Mui-focused": { color } }}
    />
  );
}

export const UiButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { 
    startIcon?: React.ReactNode; 
    endIcon?: React.ReactNode;
    variant?: 'text' | 'outlined' | 'contained';
    color?: 'inherit' | 'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning';
    size?: 'small' | 'medium' | 'large';
  }
>(function UiButton(
  { className = "", type = "submit", children, color, variant, size = "small", ...props },
  ref,
) {
  // Infer from className if not explicitly provided (backward compatibility)
  const inferredColor = color || (
    /rose|red-/.test(className) ? "error"
    : /emerald/.test(className) ? "success"
    : "primary"
  );
  const inferredVariant = variant || (
    /bg-(?:forest|emerald-[6789]|rose-[6789]|slate-[789])/.test(className) ? "contained"
    : /border/.test(className) ? "outlined"
    : "text"
  );
  return (
    <Button
      ref={ref}
      type={type}
      color={inferredColor}
      variant={inferredVariant}
      size={size}
      disableElevation
      className={layoutClasses(className)}
      {...props}
    >
      {children}
    </Button>
  );
});
export const UiIconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement>
>(function UiIconButton(
  { className = "", type = "submit", color: _nativeColor, ...props },
  ref,
) {
  return (
    <IconButton
      ref={ref}
      type={type}
      size="small"
      color="inherit"
      className={layoutClasses(className)}
      {...props}
    />
  );
});

export const UiInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & {
    helperText?: ReactNode;
    error?: boolean;
    label?: ReactNode;
    startIcon?: ReactNode;
    endIcon?: ReactNode;
  }
>(function UiInput(
  {
    className,
    type = "text",
    onChange,
    value,
    defaultValue,
    disabled,
    required,
    name,
    id,
    size: _size,
    helperText,
    error,
    onInvalid,
    onBlur,
    ...props
  },
  ref,
) {
  const { t } = useLanguage();
  const feedback = useFieldFeedback(name);
  if (type === "hidden")
    return (
      <input
        type="hidden"
        ref={ref}
        name={name}
        id={id}
        disabled={disabled}
        value={value}
        defaultValue={defaultValue}
        {...props}
      />
    );
  if (type === "checkbox" || type === "radio") {
    const Component =
      type === "checkbox"
        ? /^(enabled|active|trial_enabled)$/.test(name || "")
          ? Switch
          : Checkbox
        : Radio;
    return (
      <Component
        size="small"
        disabled={disabled}
        required={required}
        name={name}
        id={id}
        value={value}
        onChange={onChange}
        checked={props.checked}
        defaultChecked={props.defaultChecked}
        className={layoutClasses(className)}
        slotProps={{ input: { ...props, ref } }}
      />
    );
  }
  if (type === "file")
    return (
      <InputBase
        type="file"
        disabled={disabled}
        required={required}
        name={name}
        id={id}
        inputRef={ref}
        onChange={onChange}
        className={className}
        slotProps={{ input: props }}
        sx={{
          display: className?.split(/\s+/).includes("hidden")
            ? "none"
            : undefined,
          fontSize: 12,
          maxWidth: "100%",
          "& input::file-selector-button": {
            border: 0,
            borderRadius: 6,
            padding: "8px 12px",
            marginRight: 8,
            background: "#e5f2ec",
            color: "#1F3D2B",
            cursor: "pointer",
          },
        }}
      />
    );
  return (
    <TextField
      type={type}
      size="small"
      variant="outlined"
      disabled={disabled}
      required={required}
      name={name}
      id={id}
      inputRef={ref}
      onChange={(event) => {
        feedback.clear();
        onChange?.(event as React.ChangeEvent<HTMLInputElement>);
      }}
      onBlur={(event) => {
        if (!event.target.validity.valid)
          feedback.invalid(event.target as HTMLInputElement);
        onBlur?.(event as React.FocusEvent<HTMLInputElement>);
      }}
      error={Boolean(error || feedback.error)}
      helperText={feedback.error || translateLabel(helperText, t)}
      value={value}
      defaultValue={defaultValue}
      className={layoutClasses(className)}
      slotProps={{
        htmlInput: {
          ...props,
          onInvalid: (event: React.InvalidEvent<HTMLInputElement>) => {
            event.preventDefault();
            feedback.invalid(event.currentTarget);
            onInvalid?.(event);
          },
        },
      }}
      sx={{ minWidth: 0, verticalAlign: "middle" }}
    />
  );
});

export const UiTextarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode }
>(function UiTextarea(
  {
    className,
    rows = 3,
    onChange,
    value,
    defaultValue,
    disabled,
    required,
    name,
    id,
    onInvalid,
    ...props
  },
  ref,
) {
  const feedback = useFieldFeedback(name);
  return (
    <TextField
      multiline
      rows={rows}
      size="small"
      disabled={disabled}
      required={required}
      name={name}
      id={id}
      inputRef={ref}
      onChange={(event) => {
        feedback.clear();
        onChange?.(event as React.ChangeEvent<HTMLTextAreaElement>);
      }}
      error={Boolean(feedback.error)}
      helperText={feedback.error || undefined}
      value={value}
      defaultValue={defaultValue}
      className={layoutClasses(className)}
      slotProps={{
        htmlInput: {
          ...props,
          onInvalid: (event: React.InvalidEvent<HTMLTextAreaElement>) => {
            event.preventDefault();
            feedback.invalid(event.currentTarget);
            onInvalid?.(event);
          },
        },
      }}
    />
  );
});

type UiSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  allowCustom?: boolean;
  label?: ReactNode;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
};

export const UiSelect = forwardRef<
  HTMLSelectElement,
  UiSelectProps
>(function UiSelect(
  {
    className,
    children,
    onChange,
    value,
    defaultValue,
    disabled,
    required,
    allowCustom,
    options,
    ...props
  },
  ref,
) {
  // The native select cannot accept arbitrary values; keep this compatibility
  // prop out of the DOM while callers migrate to a custom input where needed.
  void allowCustom;
  const { t } = useLanguage();
  const feedback = useFieldFeedback(props.name);
  if (
    !props.multiple &&
    /vendor|supplier|customer|driver|vehicle|truck|purchase_order|^po_id$|transport_order/.test(
      `${props.name || ""} ${props["aria-label"] || ""}`.toLowerCase(),
    )
  )
    return (
      <EntitySelect
        ref={ref}
        {...props}
        className={layoutClasses(className)}
        onChange={onChange}
        value={value}
        defaultValue={defaultValue}
        disabled={disabled}
        required={required}
      >
        {children}
      </EntitySelect>
    );
  return (
    <FormControl
      size="small"
      error={Boolean(feedback.error)}
      disabled={disabled}
      required={required}
      className={layoutClasses(className)}
      sx={{ minWidth: 0, verticalAlign: "middle" }}
    >
      <NativeSelect
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => {
          feedback.clear();
          onChange?.(event);
        }}
        disableUnderline
        inputProps={{
          ...props,
          "aria-label": translateLabel(props["aria-label"], t),
          inputRef: ref,
          onInvalid: (event: React.InvalidEvent<HTMLSelectElement>) => {
            event.preventDefault();
            feedback.invalid(event.currentTarget);
            props.onInvalid?.(event);
          },
        }}
        sx={(theme) => ({
          fontSize: 13,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          "& select": { px: 1.5, py: 1.1, minHeight: "1.45em" },
          "&:focus-within": {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: -1,
          },
          "&.Mui-disabled": { opacity: 0.6 },
        })}
      >
        {options?.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {children}
      </NativeSelect>
      {feedback.error && <FormHelperText>{t(feedback.error)}</FormHelperText>}
    </FormControl>
  );
});

type TextProps = HTMLAttributes<HTMLElement> & { children?: ReactNode; variant?: TypographyProps['variant']; sx?: SxProps; weight?: CSSProperties['fontWeight'] };
export function UiText({ className, variant = 'body2', sx, weight, ...props }: TextProps) {
  return (
    <Typography
      component="p"
      variant={variant}
      className={className}
      sx={{ ...sx, fontWeight: weight }}
      {...props}
    />
  );
}
export function UiSpan({
  className = "",
  children,
  color: _color,
  variant,
  weight,
  ...props
}: TextProps) {
  if (className.includes("rounded-full") && !/\bgrid\b|\bh-\d/.test(className))
    return (
      <Chip
        component="span"
        size="small"
        label={children}
        color={
          /rose|red-/.test(className)
            ? "error"
            : /emerald|green|mint|forest/.test(className)
              ? "success"
              : /amber|orange/.test(className)
                ? "warning"
                : /blue|sky/.test(className)
                  ? "info"
                  : "default"
        }
        className={layoutClasses(className)}
        {...props}
        sx={{
          height: "auto",
          minHeight: 22,
          fontSize: 11,
          fontWeight: weight ?? 600,
          "& .MuiChip-label": { px: 1, py: 0.3 },
        }}
      />
    );
  return (
    <Typography
      component="span"
      variant={variant ?? "inherit"}
      className={className}
      {...props}
    >
      {children}
    </Typography>
  );
}
export function UiH1(props: TextProps) {
  return <Typography component="h1" variant="h4" {...props} />;
}
export function UiH2(props: TextProps) {
  return <Typography component="h2" variant="h6" {...props} />;
}
export function UiH3(props: TextProps) {
  return <Typography component="h3" variant="subtitle1" {...props} />;
}
export function UiH4(props: TextProps) {
  return <Typography component="h4" variant="subtitle2" {...props} />;
}
export function UiStrong(props: TextProps) {
  return (
    <Typography
      component="strong"
      variant="inherit"
      sx={{ fontWeight: 700 }}
      {...props}
    />
  );
}
export function UiSmall(props: TextProps) {
  return <Typography component="small" variant="caption" {...props} />;
}
export function UiAlert({
  className = "",
  role,
  color: _color,
  sx,
  ...props
}: HTMLAttributes<HTMLDivElement> & { sx?: object }) {
  return (
    <Alert
      severity={
        /rose|red/.test(className)
          ? "error"
          : /amber|yellow/.test(className)
            ? "warning"
            : /emerald|green/.test(className)
              ? "success"
              : "info"
      }
      className={layoutClasses(className)}
      role={role || "status"}
      {...props}
    />
  );
}
export const UiLink = forwardRef<
  HTMLAnchorElement,
  AnchorHTMLAttributes<HTMLAnchorElement>
>(function UiLink({ className, ...props }, ref) {
  return <Link ref={ref} className={className} underline="hover" {...props} />;
});
export const AppLink = forwardRef<
  HTMLAnchorElement,
  React.ComponentProps<typeof NextLink>
>(function AppLink(
  { className, children, color: _color, href, ...props },
  ref,
) {
  if (
    typeof href === "string" &&
    /bg-forest|bg-emerald-[6789]/.test(className || "")
  )
    return (
      <Button
        component={NextLink}
        ref={ref}
        href={href}
        variant="contained"
        className={layoutClasses(className)}
        {...props}
      >
        {children}
      </Button>
    );
  if (typeof href === "string" && /\bborder(?:\s|-line)/.test(className || ""))
    return (
      <Button
        component={NextLink}
        ref={ref}
        href={href}
        variant="outlined"
        className={layoutClasses(className)}
        {...props}
      >
        {children}
      </Button>
    );
  return (
    <Link
      component={NextLink}
      ref={ref}
      href={href}
      underline="hover"
      className={className}
      {...props}
    >
      {children}
    </Link>
  );
});
export function UiTh({
  align,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <TableCell
      component="th"
      variant="head"
      align={align === "char" ? "left" : align}
      {...props}
    />
  );
}
export function UiTd({
  align,
  sx,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & { sx?: object }) {
  return (
    <TableCell
      component="td"
      align={align === "char" ? "left" : align}
      {...props}
    />
  );
}

export function UiSummary({ children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <AccordionSummary expandIcon={<ChevronDown size={16} />} {...props}>
      {children}
    </AccordionSummary>
  );
}
export function UiDetails({
  children,
  className,
  open,
  ...props
}: React.DetailsHTMLAttributes<HTMLDetailsElement>) {
  const [summary, ...content] = Children.toArray(children);
  return (
    <Accordion
      defaultExpanded={open}
      disableGutters
      className={className}
      sx={{
        boxShadow: "none",
        border: "1px solid",
        borderColor: "divider",
        "&:before": { display: "none" },
      }}
      id={props.id}
    >
      {summary}
      <AccordionDetails>{content}</AccordionDetails>
    </Accordion>
  );
}
type ModalProps = HTMLAttributes<HTMLDivElement> & { onClose?: () => void };
export function UiModal({ children, onClose }: ModalProps) {
  const { t } = useLanguage();
  const id = useId();
  return (
    <Dialog
      open
      fullWidth
      maxWidth="md"
      onClose={onClose}
      aria-label={t("Record details")}
      aria-describedby={id}
    >
      <Box id={id} sx={{ "& > form": { width: "100%", maxWidth: "none" } }}>
        {children}
      </Box>
    </Dialog>
  );
}
export function UiReviewDrawer({ children, onClose }: ModalProps) {
  return (
    <Drawer
      open
      anchor="right"
      onClose={onClose}
      slotProps={{
        paper: {
          role: "dialog",
          "aria-label": "Review invoice",
          "aria-modal": true,
          sx: { width: { xs: "100%", md: 820 }, maxWidth: "100%", p: 0 },
        },
      }}
    >
      <Box
        sx={{
          minWidth: 0,
          "& > form": {
            maxHeight: "none",
            minHeight: "100vh",
            maxWidth: "none",
            borderRadius: 0,
          },
        }}
      >
        {children}
      </Box>
    </Drawer>
  );
}
export function UiSpinner({
  size = 16,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <CircularProgress
      size={size}
      color="inherit"
      className={className?.replace("animate-spin", "")}
    />
  );
}
