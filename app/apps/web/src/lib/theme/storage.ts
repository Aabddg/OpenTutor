import { DEFAULT_USER_THEME, THEME_PRESETS } from "./presets";
import type { ThemeFontId, UserThemeConfig } from "./types";
import { USER_THEME_STORAGE_KEY } from "./types";

function isThemeFontId(value: unknown): value is ThemeFontId {
  return value === "default" || value === "inter" || value === "noto-sans-sc";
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

function normalizeImportedVars(
  raw: unknown,
): { light: Record<string, string>; dark: Record<string, string> } | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as { light?: unknown; dark?: unknown };
  const light = normalizeVarRecord(obj.light) ?? {};
  const dark = normalizeVarRecord(obj.dark) ?? {};
  if (Object.keys(light).length === 0 && Object.keys(dark).length === 0) return undefined;
  return { light, dark };
}

export function loadUserTheme(): UserThemeConfig {
  if (typeof window === "undefined") return { ...DEFAULT_USER_THEME };
  try {
    const raw = localStorage.getItem(USER_THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_THEME };
    const parsed = JSON.parse(raw) as Partial<UserThemeConfig>;
    if (parsed.version !== 1) return { ...DEFAULT_USER_THEME };
    const presetId =
      typeof parsed.presetId === "string" && parsed.presetId in THEME_PRESETS
        ? parsed.presetId
        : DEFAULT_USER_THEME.presetId;
    return {
      version: 1,
      presetId,
      fontFamily: isThemeFontId(parsed.fontFamily) ? parsed.fontFamily : "default",
      light: parsed.light && typeof parsed.light === "object" ? parsed.light : {},
      dark: parsed.dark && typeof parsed.dark === "object" ? parsed.dark : {},
      importedVars: normalizeImportedVars(parsed.importedVars),
      importedThemeMeta: normalizeVarRecord(parsed.importedThemeMeta) ?? undefined,
      importLabel: typeof parsed.importLabel === "string" ? parsed.importLabel : undefined,
      importSlug: typeof parsed.importSlug === "string" ? parsed.importSlug : undefined,
    };
  } catch {
    return { ...DEFAULT_USER_THEME };
  }
}

export function saveUserTheme(config: UserThemeConfig): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(USER_THEME_STORAGE_KEY, JSON.stringify(config));
}
