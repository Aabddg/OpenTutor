import type { ThemeColorToken, ThemeFontId, ThemeModeOverrides, UserThemeConfig } from "./types";
import { DEFAULT_USER_THEME, THEME_PRESETS } from "./presets";

const FONT_STACKS: Record<ThemeFontId, string> = {
  default: 'var(--font-space-grotesk), "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  inter: 'var(--font-inter), "Segoe UI", system-ui, sans-serif',
  "noto-sans-sc": 'var(--font-noto-sans-sc), "PingFang SC", "Microsoft YaHei", sans-serif',
};

/** Tokens that cascade to related surfaces when customized. */
const CASCADE: Partial<Record<ThemeColorToken, string[]>> = {
  background: ["section-header"],
  card: ["popover", "section-bg"],
  brand: ["ring", "chart-1"],
  primary: ["chat-user-bg"],
  muted: ["secondary", "accent", "chat-assistant-bg", "tree-bg"],
};

/** Inline vars from the previous apply — cleared before each re-apply. */
let lastAppliedInlineVars: string[] = [];

function clearUserThemeVars(root: HTMLElement): void {
  for (const prop of lastAppliedInlineVars) {
    root.style.removeProperty(prop);
  }
  lastAppliedInlineVars = [];
}

function trackInlineVar(prop: string): void {
  if (!lastAppliedInlineVars.includes(prop)) {
    lastAppliedInlineVars.push(prop);
  }
}

function setInlineVar(root: HTMLElement, prop: string, value: string): void {
  root.style.setProperty(prop, value);
  trackInlineVar(prop);
}

function applyImportedVars(root: HTMLElement, vars: Record<string, string>): void {
  for (const [key, value] of Object.entries(vars)) {
    if (!value) continue;
    setInlineVar(root, `--${key}`, value);
  }
}

function applyModeOverrides(root: HTMLElement, overrides: ThemeModeOverrides): void {
  for (const [token, value] of Object.entries(overrides) as [ThemeColorToken, string][]) {
    if (!value) continue;
    setInlineVar(root, `--${token}`, value);
    const cascaded = CASCADE[token] ?? [];
    for (const alias of cascaded) {
      setInlineVar(root, `--${alias}`, value);
    }
  }
}

export function resolveThemeConfig(config: UserThemeConfig): UserThemeConfig {
  const preset = THEME_PRESETS[config.presetId];
  if (!preset) return config;
  return {
    ...config,
    light: { ...preset.light, ...config.light },
    dark: { ...preset.dark, ...config.dark },
  };
}

export function applyUserTheme(config: UserThemeConfig, resolvedMode: "light" | "dark"): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  clearUserThemeVars(root);

  const merged = resolveThemeConfig(config);
  const mode = resolvedMode === "dark" ? "dark" : "light";
  const imported = merged.importedVars?.[mode];
  if (imported) {
    applyImportedVars(root, imported);
  }

  const overrides = mode === "dark" ? merged.dark : merged.light;
  applyModeOverrides(root, overrides);
  setInlineVar(root, "--font-geist-sans", FONT_STACKS[merged.fontFamily] ?? FONT_STACKS.default);

  const radius = merged.importedThemeMeta?.radius;
  if (typeof radius === "string" && radius.trim()) {
    setInlineVar(root, "--radius", radius.trim());
  }
}

export function resetUserTheme(): UserThemeConfig {
  applyUserTheme(DEFAULT_USER_THEME, "light");
  return { ...DEFAULT_USER_THEME };
}
