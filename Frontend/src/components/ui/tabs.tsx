"use client";

import {
  createContext,
  forwardRef,
  useContext,
  useId,
  useState,
  type HTMLAttributes,
} from "react";
import Box from "@mui/material/Box";
import MuiTabs from "@mui/material/Tabs";
import MuiTab from "@mui/material/Tab";
import type { SxProps } from "@mui/system";

const TabContext = createContext({
  value: "",
  id: "",
  change: (_value: string) => {},
});

type RootProps = HTMLAttributes<HTMLDivElement> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  sx?: SxProps;
  variant?: string; // Accept variant for MUI compatibility (ignored)
};

export function Tabs({
  value,
  defaultValue = "",
  onValueChange,
  ...props
}: RootProps) {
  const [internalValue, setValue] = useState(defaultValue);
  const id = useId();
  function change(next: string) {
    if (value === undefined) setValue(next);
    onValueChange?.(next);
  }
  return (
    <TabContext.Provider value={{ value: value ?? internalValue, id, change }}>
      <Box {...props} />
    </TabContext.Provider>
  );
}

export const TabsList = forwardRef<
  HTMLDivElement,
  Omit<HTMLAttributes<HTMLDivElement>, "onChange">
>(function TabsList(props, ref) {
  const { value, change } = useContext(TabContext);
  return (
    <MuiTabs
      ref={ref}
      value={value || false}
      onChange={(_, next: string) => change(next)}
      variant="scrollable"
      scrollButtons="auto"
      allowScrollButtonsMobile
      sx={{ borderBottom: 1, borderColor: "divider" }}
      {...props}
    />
  );
});

type TriggerProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "value"
> & { value: string };
export const TabsTrigger = forwardRef<HTMLButtonElement, TriggerProps>(
  function TabsTrigger({ children, value, color: _color, ...props }, ref) {
    const { id } = useContext(TabContext);
    return (
      <MuiTab
        component="button"
        ref={ref}
        value={value}
        id={id + "-tab-" + value}
        aria-controls={id + "-panel-" + value}
        label={
          <Box
            component="span"
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}
          >
            {children}
          </Box>
        }
        {...props}
      />
    );
  },
);

export const TabsContent = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & { value: string }
>(function TabsContent({ children, value, ...props }, ref) {
  const tabs = useContext(TabContext);
  const active = tabs.value === value;
  return (
    <Box
      ref={ref}
      role="tabpanel"
      id={tabs.id + "-panel-" + value}
      aria-labelledby={tabs.id + "-tab-" + value}
      hidden={!active}
      tabIndex={0}
      sx={{ mt: 1 }}
      {...props}
    >
      {active ? children : null}
    </Box>
  );
});
