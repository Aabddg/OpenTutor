import type { ThemeColorToken, UserThemeConfig } from "./types";

/** Default palette — matches globals.css :root / .dark (Scandinavian sage). */
export const DEFAULT_USER_THEME: UserThemeConfig = {
  version: 1,
  presetId: "scandinavian-sage",
  fontFamily: "default",
  light: {},
  dark: {},
};

/** Optional presets (import tweakcn / ui.shadcn.com/themes exports here). */
export const THEME_PRESETS: Record<string, { label: string; light: Partial<Record<ThemeColorToken, string>>; dark: Partial<Record<ThemeColorToken, string>> }> = {
  "scandinavian-sage": {
    label: "Scandinavian Sage",
    light: {},
    dark: {},
  },
  ocean: {
    label: "Ocean",
    light: {
      background: "#F4F8FB",
      foreground: "#0F172A",
      card: "#FFFFFF",
      brand: "#3B82F6",
      primary: "#1E3A5F",
      muted: "#E2E8F0",
    },
    dark: {
      background: "#0B1220",
      foreground: "#E2E8F0",
      card: "#111827",
      brand: "#60A5FA",
      primary: "#93C5FD",
      muted: "#1F2937",
    },
  },
  "warm-paper": {
    label: "Warm Paper",
    light: {
      background: "#FBF7F0",
      foreground: "#292524",
      card: "#FFFCF7",
      brand: "#B45309",
      primary: "#44403C",
      muted: "#F5EDE3",
    },
    dark: {
      background: "#1C1917",
      foreground: "#F5EDE3",
      card: "#292524",
      brand: "#F59E0B",
      primary: "#F5EDE3",
      muted: "#44403C",
    },
  },
  "custom-import": {
    label: "Custom (imported)",
    light: {},
    dark: {},
  },
};
