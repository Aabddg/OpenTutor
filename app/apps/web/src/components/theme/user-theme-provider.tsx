"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import {
  applyUserTheme,
  DEFAULT_USER_THEME,
  loadUserTheme,
  parseTweakcnJson,
  saveUserTheme,
  type ThemeColorToken,
  type ThemeFontId,
  type UserThemeConfig,
} from "@/lib/theme";

interface UserThemeContextValue {
  config: UserThemeConfig;
  setPreset: (presetId: string) => void;
  setFontFamily: (font: ThemeFontId) => void;
  setColor: (mode: "light" | "dark", token: ThemeColorToken, value: string) => void;
  importTweakcnJson: (raw: string) => { ok: true; themeName: string } | { ok: false; errorKey: string };
  resetTheme: () => void;
}

const UserThemeContext = createContext<UserThemeContextValue | null>(null);

export function UserThemeProvider({ children }: { children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const [config, setConfig] = useState<UserThemeConfig>(DEFAULT_USER_THEME);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setConfig(loadUserTheme());
    setHydrated(true);
  }, []);

  const resolvedMode = resolvedTheme === "dark" ? "dark" : "light";

  useEffect(() => {
    if (!hydrated) return;
    applyUserTheme(config, resolvedMode);
    saveUserTheme(config);
  }, [config, hydrated, resolvedMode]);

  const updateConfig = useCallback((updater: (prev: UserThemeConfig) => UserThemeConfig) => {
    setConfig((prev) => updater(prev));
  }, []);

  const value = useMemo<UserThemeContextValue>(
    () => ({
      config,
      setPreset: (presetId) => {
        updateConfig((prev) => ({
          ...prev,
          presetId,
          light: {},
          dark: {},
          importedVars: undefined,
          importedThemeMeta: undefined,
          importLabel: undefined,
          importSlug: undefined,
        }));
      },
      setFontFamily: (fontFamily) => {
        updateConfig((prev) => ({ ...prev, fontFamily }));
      },
      setColor: (mode, token, value) => {
        updateConfig((prev) => ({
          ...prev,
          [mode]: { ...prev[mode], [token]: value },
        }));
      },
      importTweakcnJson: (raw) => {
        const result = parseTweakcnJson(raw);
        if (!result.ok) {
          return { ok: false, errorKey: result.error };
        }
        setConfig(result.config);
        return { ok: true, themeName: result.themeName };
      },
      resetTheme: () => {
        setConfig({ ...DEFAULT_USER_THEME });
      },
    }),
    [config, updateConfig],
  );

  return <UserThemeContext.Provider value={value}>{children}</UserThemeContext.Provider>;
}

export function useUserTheme(): UserThemeContextValue {
  const ctx = useContext(UserThemeContext);
  if (!ctx) {
    throw new Error("useUserTheme must be used within UserThemeProvider");
  }
  return ctx;
}
