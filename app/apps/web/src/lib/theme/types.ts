/** User-overridable semantic tokens (layout unchanged — CSS variables only). */

export type ThemeFontId = "default" | "inter" | "noto-sans-sc";

export type ThemeColorToken =
  | "background"
  | "foreground"
  | "card"
  | "brand"
  | "primary"
  | "muted";

export type ThemeModeOverrides = Partial<Record<ThemeColorToken, string>>;

export interface UserThemeConfig {
  version: 1;
  presetId: string;
  fontFamily: ThemeFontId;
  light: ThemeModeOverrides;
  dark: ThemeModeOverrides;
  /** Full tweakcn cssVars per mode (applied before mapped token overrides). */
  importedVars?: { light: Record<string, string>; dark: Record<string, string> };
  /** tweakcn cssVars.theme (radius, shadows, etc.). */
  importedThemeMeta?: Record<string, string>;
  /** Display name from last tweakcn import. */
  importLabel?: string;
  importSlug?: string;
}

export const USER_THEME_STORAGE_KEY = "opentutor-user-theme";
