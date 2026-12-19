"use client";

import { useEffect, useState } from "react";
import { authStorage } from "@/lib/partner";
import { productPathAliases } from "@/lib/icon-products";

type Preferences = {
  collapsed: boolean;
  groups: Record<string, boolean>;
  favorites: string[];
  recent: string[];
};

const empty: Preferences = {
  collapsed: false,
  groups: {},
  favorites: [],
  recent: [],
};

function readPreferences(key: string): Preferences {
  try {
    const value = JSON.parse(
      authStorage.getItem(key) || "{}",
    ) as Partial<Preferences>;
    const paths = (items: unknown) =>
      Array.isArray(items)
        ? [
            ...new Set(
              items
                .filter((item): item is string => typeof item === "string")
                .map((path) => productPathAliases.get(path) ?? path),
            ),
          ].slice(0, 50)
        : [];
    return {
      collapsed:
        typeof value.collapsed === "boolean"
          ? value.collapsed
          : authStorage.getItem("kriyopay_sidebar_collapsed") === "true",
      groups:
        value.groups && typeof value.groups === "object" ? value.groups : {},
      favorites: paths(value.favorites),
      recent: paths(value.recent).slice(0, 8),
    };
  } catch {
    return empty;
  }
}

export function useNavigationPreferences(scope: string, currentPage?: string) {
  const key = scope ? `kriyoconnect_navigation_v1:${scope}` : "";
  const [state, setState] = useState({ key: "", value: empty });
  const preferences = state.key === key ? state.value : empty;

  useEffect(() => {
    setState({ key, value: key ? readPreferences(key) : empty });
  }, [key]);

  useEffect(() => {
    if (key && state.key === key) {
      try {
        authStorage.setItem(key, JSON.stringify(state.value));
      } catch {
        /* Storage is optional. */
      }
    }
  }, [key, state]);

  useEffect(() => {
    if (!key || state.key !== key || !currentPage) return;
    setState((current) => {
      if (current.key !== key || current.value.recent[0] === currentPage)
        return current;
      const recent = [
        currentPage,
        ...current.value.recent.filter((path) => path !== currentPage),
      ].slice(0, 8);
      return { key, value: { ...current.value, recent } };
    });
  }, [key, state.key, currentPage]);

  function update(change: (current: Preferences) => Preferences) {
    if (key)
      setState((current) =>
        current.key === key ? { key, value: change(current.value) } : current,
      );
  }

  return {
    preferences,
    toggleCollapsed: () =>
      update((value) => ({ ...value, collapsed: !value.collapsed })),
    setGroup: (href: string, open: boolean) =>
      update((value) => ({
        ...value,
        groups: { ...value.groups, [href]: open },
      })),
    toggleFavorite: (href: string) =>
      update((value) => ({
        ...value,
        favorites: value.favorites.includes(href)
          ? value.favorites.filter((path) => path !== href)
          : [...value.favorites, href].slice(0, 50),
      })),
    moveFavorite: (
      href: string,
      direction: -1 | 1,
      visiblePaths: Set<string>,
    ) =>
      update((value) => {
        const favorites = [...value.favorites];
        const from = favorites.indexOf(href);
        const to =
          direction === -1
            ? favorites.findLastIndex(
                (path, index) => index < from && visiblePaths.has(path),
              )
            : favorites.findIndex(
                (path, index) => index > from && visiblePaths.has(path),
              );
        if (from < 0 || to < 0) return value;
        [favorites[from], favorites[to]] = [favorites[to], favorites[from]];
        return { ...value, favorites };
      }),
  };
}
