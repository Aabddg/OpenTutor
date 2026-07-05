import type { ThemeColorToken, ThemeFontId, ThemeModeOverrides, UserThemeConfig } from "./types";
import { DEFAULT_USER_THEME } from "./presets";

/** shadcn registry item / tweakcn export shape (subset). */
export interface TweakcnRegistryItem {
  name?: string;
  cssVars?: {
    theme?: Record<string, string>;
    light?: Record<string, string>;
    dark?: Record<string, string>;
  };
  light?: Record<string, string>;
  dark?: Record<string, string>;
}

export type TweakcnImportResult =
  | { ok: true; config: UserThemeConfig; themeName: string }
  | { ok: false; error: string };

const MAPPED_TOKENS: ThemeColorToken[] = [
  "background",
  "foreground",
  "card",
  "brand",
  "primary",
  "muted",
];

function looksLikeSourceCode(raw: string): boolean {
  return (
    /^\s*(import|export)\s/m.test(raw) ||
    /\bReadonly<\{/.test(raw) ||
    /\bfunction\s+\w+\s*\(/.test(raw) ||
    /\bclassName=/.test(raw)
  );
}

function looksLikeCssTheme(raw: string): boolean {
  return /--background\s*:/.test(raw) && (/:root\s*\{/.test(raw) || /\.dark\s*\{/.test(raw));
}

/** Map tweakcn/shadcn cssVars keys → our semantic tokens (brand is app-specific). */
function mapModeVars(vars: Record<string, string>): ThemeModeOverrides {
  const brand = vars.ring ?? vars["chart-1"] ?? vars["sidebar-primary"] ?? vars.primary;
  const mapped: ThemeModeOverrides = {
    background: vars.background,
    foreground: vars.foreground,
    card: vars.card,
    primary: vars.primary,
    muted: vars.muted,
    brand,
  };
  const out: ThemeModeOverrides = {};
  for (const key of MAPPED_TOKENS) {
    const value = mapped[key];
    if (typeof value === "string" && value.trim()) {
      out[key] = value.trim();
    }
  }
  return out;
}

function normalizeVarRecord(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key === "string" && typeof value === "string" && value.trim()) {
      out[key] = value.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function extractCssVars(parsed: TweakcnRegistryItem): {
  light: Record<string, string>;
  dark: Record<string, string>;
  themeMeta: Record<string, string>;
} | null {
  const fromCssVars = parsed.cssVars;
  const light =
    normalizeVarRecord(fromCssVars?.light) ?? normalizeVarRecord(parsed.light);
  const dark =
    normalizeVarRecord(fromCssVars?.dark) ?? normalizeVarRecord(parsed.dark);
  if (!light && !dark) return null;
  return {
    light: light ?? {},
    dark: dark ?? {},
    themeMeta: normalizeVarRecord(fromCssVars?.theme) ?? {},
  };
}

function parseCssVarDeclarations(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /--([a-zA-Z0-9-_]+)\s*:\s*([^;]+);/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(block)) !== null) {
    const key = match[1];
    const value = match[2]?.trim();
    if (key && value) out[key] = value;
  }
  return out;
}

function extractCssBlock(raw: string, selector: ":root" | ".dark"): string | null {
  const escaped = selector.replace(".", "\\.");
  const re = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m");
  const match = raw.match(re);
  return match?.[1] ?? null;
}

/** Parse tweakcn Code tab CSS (`:root` / `.dark` variable blocks). */
function parseTweakcnCss(raw: string): {
  light: Record<string, string>;
  dark: Record<string, string>;
  themeMeta: Record<string, string>;
} | null {
  const rootBlock = extractCssBlock(raw, ":root");
  const darkBlock = extractCssBlock(raw, ".dark");
  const light = rootBlock ? parseCssVarDeclarations(rootBlock) : {};
  const dark = darkBlock ? parseCssVarDeclarations(darkBlock) : {};
  if (Object.keys(light).length === 0 && Object.keys(dark).length === 0) {
    return null;
  }

  const themeMeta: Record<string, string> = {};
  if (light.radius) {
    themeMeta.radius = light.radius;
    delete light.radius;
  }
  const fontSans = light["font-sans"];
  if (fontSans) {
    themeMeta["font-sans"] = fontSans;
    delete light["font-sans"];
  }

  return { light, dark, themeMeta };
}

function inferFontFamily(themeMeta: Record<string, string>): ThemeFontId {
  const stack = (themeMeta["font-sans"] ?? themeMeta["font-heading"] ?? "").toLowerCase();
  if (stack.includes("noto")) return "noto-sans-sc";
  if (stack.includes("inter")) return "inter";
  return "default";
}

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function buildConfigFromVars(
  light: Record<string, string>,
  dark: Record<string, string>,
  themeMeta: Record<string, string>,
  themeName: string,
): UserThemeConfig {
  return {
    ...DEFAULT_USER_THEME,
    presetId: "custom-import",
    fontFamily: inferFontFamily(themeMeta),
    light: mapModeVars(light),
    dark: mapModeVars(dark),
    importedVars: { light, dark },
    importedThemeMeta: Object.keys(themeMeta).length > 0 ? themeMeta : undefined,
    importLabel: themeName,
    importSlug: slugifyName(themeName) || "custom-import",
  };
}

/**
 * Parse tweakcn / shadcn theme export into UserThemeConfig.
 * Supports: Registry JSON, `{ cssVars: { light, dark } }`, or CSS `:root` / `.dark` blocks.
 */
export function parseTweakcnJson(raw: string): TweakcnImportResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "empty" };
  }

  if (looksLikeSourceCode(trimmed)) {
    return { ok: false, error: "pasted_code" };
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      return { ok: false, error: "invalid_json" };
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "invalid_shape" };
    }

    const item = parsed as TweakcnRegistryItem;
    const extracted = extractCssVars(item);
    if (!extracted) {
      return { ok: false, error: "missing_css_vars" };
    }

    const { light, dark, themeMeta } = extracted;
    if (Object.keys(light).length === 0 && Object.keys(dark).length === 0) {
      return { ok: false, error: "missing_css_vars" };
    }

    const themeName =
      typeof item.name === "string" && item.name.trim()
        ? item.name.trim()
        : "Imported theme";

    return {
      ok: true,
      config: buildConfigFromVars(light, dark, themeMeta, themeName),
      themeName,
    };
  }

  if (looksLikeCssTheme(trimmed)) {
    const extracted = parseTweakcnCss(trimmed);
    if (!extracted) {
      return { ok: false, error: "missing_css_vars" };
    }
    const { light, dark, themeMeta } = extracted;
    const themeName = "Imported theme (CSS)";
    return {
      ok: true,
      config: buildConfigFromVars(light, dark, themeMeta, themeName),
      themeName,
    };
  }

  return { ok: false, error: "invalid_shape" };
}
