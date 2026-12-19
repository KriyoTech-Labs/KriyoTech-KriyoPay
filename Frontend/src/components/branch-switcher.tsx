"use client";
import { useLanguage } from "@/components/language-provider";
/**
 * BranchSwitcher — compact navbar dropdown that lets multi-branch users
 * scope the entire app to a specific branch.
 *
 * Renders nothing when the workspace has only one branch or when the branch
 * list cannot be fetched (e.g. offline / insufficient role).
 */

import { useEffect, useState } from "react";
import ButtonBase from "@mui/material/ButtonBase";
import Divider from "@mui/material/Divider";
import MenuItem from "@mui/material/MenuItem";
import { GitBranch, ChevronDown, Check } from "lucide-react";

import { apiFetch, activeBranchId, setActiveBranchId } from "@/lib/api";
import MenuListPopover from "@mui/material/Menu";
import { UiBox } from "@/components/product-ui";
import { navbarControl } from "@/components/navbar-button";

interface Branch {
  id: string;
  name: string;
  code: string;
  active: boolean;
  is_default: boolean;
}

export function BranchSwitcher({
  onLabelChange,
  showLabel,
}: {
  onLabelChange?: (label: string) => void;
  showLabel?: boolean;
}) {
  const { t } = useLanguage();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [currentId, setCurrentId] = useState<string>(() => activeBranchId());
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menuId = "branch-switcher-menu";

  // Load branch list once
  useEffect(() => {
    let active = true;
    apiFetch("/branches")
      .then((r) =>
        r.ok ? (r.json() as Promise<{ branches: Branch[] }>) : null,
      )
      .then((data) => {
        if (!active || !data) return;
        const list = (data.branches ?? []).filter((branch) => branch.active);
        setBranches(list);
        // If stored branch is no longer in the list, reset it
        const storedBranch = activeBranchId();
        if (storedBranch && !list.find((b) => b.id === storedBranch)) {
          setActiveBranchId("");
          setCurrentId("");
        }
      })
      .catch(() => {}); // graceful degradation
    return () => {
      active = false;
    };
  }, []);

  // Sync state when another component calls setActiveBranchId()
  useEffect(() => {
    const handler = (e: Event) => {
      setCurrentId(activeBranchId());
    };
    window.addEventListener("kriyopay:branch-change", handler);
    return () => window.removeEventListener("kriyopay:branch-change", handler);
  }, []);

  const current = branches.find((b) => b.id === currentId);
  const label = current ? `${current.code} — ${current.name}` : "All Branches";
  useEffect(() => {
    onLabelChange?.(branches.length ? (current ? label : t(label)) : "");
  }, [branches.length, current, label, onLabelChange, t]);

  if (!branches.length) return null;

  function selectBranch(id: string) {
    setCurrentId(id);
    setActiveBranchId(id);
    setAnchor(null);
  }

  return (
    <>
      <ButtonBase
        type="button"
        id={`${menuId}-button`}
        aria-label={t("Switch branch")}
        title={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-controls={anchor ? menuId : undefined}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          ...navbarControl,
          gap: 0.75,
          px: 1,
          py: 0.5,
          fontFamily: "inherit",
          fontSize: 13,
          fontWeight: 650,
        }}
      >
        <GitBranch size={18} aria-hidden />
        <UiBox
          component="span"
          sx={{
            display: showLabel ? "block" : { xs: "none", xl: "block" },
            maxWidth: 130,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </UiBox>
        <UiBox
          component="span"
          sx={{ display: showLabel ? "flex" : { xs: "none", xl: "flex" } }}
        >
          <ChevronDown size={13} aria-hidden />
        </UiBox>
      </ButtonBase>

      <MenuListPopover
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          list: {
            id: menuId,
            "aria-labelledby": `${menuId}-button`,
            sx: { p: 0.75 },
          },
          paper: {
            sx: {
              minWidth: 220,
              maxWidth: 300,
              mt: 0.75,
              border: "1px solid var(--brand-border)",
              borderRadius: 2,
              boxShadow: "0 12px 32px rgba(31, 61, 43, .12)",
            },
          },
        }}
      >
        <UiBox
          sx={{
            px: 1.25,
            py: 0.75,
            fontSize: ".75rem",
            fontWeight: 700,
            color: "#526659",
            textTransform: "uppercase",
            letterSpacing: ".06em",
          }}
        >
          {t("Branch")}
        </UiBox>
        <Divider sx={{ mb: 0.5 }} />

        {/* Clearing the selection shows the branches allowed by the membership. */}
        <MenuItem
          selected={!currentId}
          onClick={() => selectBranch("")}
          sx={{ borderRadius: 1, fontSize: ".875rem", gap: 1 }}
        >
          <UiBox sx={{ flex: 1 }}>{t("All Branches")}</UiBox>
          {!currentId && <Check size={14} aria-hidden />}
        </MenuItem>

        {branches.map((branch) => (
          <MenuItem
            key={branch.id}
            selected={branch.id === currentId}
            onClick={() => selectBranch(branch.id)}
            sx={{ borderRadius: 1, fontSize: ".875rem", gap: 1 }}
          >
            <UiBox sx={{ flex: 1 }}>
              <UiBox component="strong" sx={{ display: "block" }}>
                {branch.name}
              </UiBox>
              <UiBox
                component="span"
                sx={{ fontSize: ".75rem", color: "#526659" }}
              >
                {branch.code}
              </UiBox>
            </UiBox>
            {branch.id === currentId && <Check size={14} aria-hidden />}
          </MenuItem>
        ))}
      </MenuListPopover>
    </>
  );
}
