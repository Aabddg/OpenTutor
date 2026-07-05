"use client";

import { useRef, useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n-context";
import { THEME_PRESETS, type ThemeColorToken, type ThemeFontId } from "@/lib/theme";
import { useUserTheme } from "@/components/theme/user-theme-provider";

const COLOR_CONTROLS: ThemeColorToken[] = [
  "background",
  "foreground",
  "card",
  "brand",
  "primary",
  "muted",
];

const FONT_OPTIONS: { id: ThemeFontId; labelKey: string }[] = [
  { id: "default", labelKey: "settings.appearance.fontDefault" },
  { id: "inter", labelKey: "settings.appearance.fontInter" },
  { id: "noto-sans-sc", labelKey: "settings.appearance.fontNotoSc" },
];

const IMPORT_ERROR_KEYS: Record<string, string> = {
  empty: "settings.appearance.importErrorEmpty",
  invalid_json: "settings.appearance.importErrorJson",
  invalid_shape: "settings.appearance.importErrorShape",
  missing_css_vars: "settings.appearance.importErrorVars",
  pasted_code: "settings.appearance.importErrorCode",
};

export function ThemeCustomizationSection() {
  const t = useT();
  const { resolvedTheme } = useTheme();
  const { config, setPreset, setFontFamily, setColor, importTweakcnJson, resetTheme } =
    useUserTheme();
  const editMode = resolvedTheme === "dark" ? "dark" : "light";
  const [importText, setImportText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImport = () => {
    const result = importTweakcnJson(importText);
    if (!result.ok) {
      const key = IMPORT_ERROR_KEYS[result.errorKey] ?? "settings.appearance.importErrorJson";
      toast.error(t(key));
      return;
    }
    setImportText("");
    toast.success(t("settings.appearance.importSuccess").replace("{name}", result.themeName));
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setImportText(text);
      const result = importTweakcnJson(text);
      if (result.ok) {
        toast.success(t("settings.appearance.importSuccess").replace("{name}", result.themeName));
        setImportText("");
      } else {
        const key = IMPORT_ERROR_KEYS[result.errorKey] ?? "settings.appearance.importErrorJson";
        toast.error(t(key));
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  return (
    <section className="space-y-4" data-testid="settings-theme-customization">
      <div>
        <h2 className="font-medium text-foreground mb-1">{t("settings.appearance.customize")}</h2>
        <p className="text-xs">
          <a
            href="https://tweakcn.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand underline underline-offset-2 hover:opacity-80"
          >
            https://tweakcn.com
          </a>
        </p>
      </div>

      <div className="rounded-xl border border-border p-3 space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          {t("settings.appearance.importTitle")}
        </p>
        <p className="text-xs text-muted-foreground">{t("settings.appearance.importHint")}</p>
        <textarea
          className="min-h-[88px] w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder={t("settings.appearance.importPlaceholder")}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          spellCheck={false}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={handleImport} disabled={!importText.trim()}>
            {t("settings.appearance.importApply")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            {t("settings.appearance.importFile")}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
        {config.presetId === "custom-import" && config.importLabel ? (
          <p className="text-xs text-muted-foreground">
            {t("settings.appearance.importActive").replace("{name}", config.importLabel)}
          </p>
        ) : null}
      </div>

      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">{t("settings.appearance.preset")}</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(THEME_PRESETS).map(([id, preset]) => (
            <Button
              key={id}
              size="sm"
              variant={config.presetId === id ? "default" : "outline"}
              onClick={() => setPreset(id)}
            >
              {id === "custom-import" && config.importLabel
                ? config.importLabel
                : preset.label}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">{t("settings.appearance.font")}</p>
        <div className="flex flex-wrap gap-2">
          {FONT_OPTIONS.map((opt) => (
            <Button
              key={opt.id}
              size="sm"
              variant={config.fontFamily === opt.id ? "default" : "outline"}
              onClick={() => setFontFamily(opt.id)}
            >
              {t(opt.labelKey)}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">
          {t("settings.appearance.colorsFor").replace("{mode}", t(`settings.appearance.${editMode}Mode`))}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {COLOR_CONTROLS.map((token) => {
            const value = config[editMode][token] ?? "";
            return (
              <label key={token} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                <input
                  type="color"
                  className="size-9 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
                  value={value.startsWith("#") ? value : editMode === "dark" ? "#141414" : "#FAF8F5"}
                  onChange={(e) => setColor(editMode, token, e.target.value)}
                  aria-label={t(`settings.appearance.token.${token}`)}
                />
                <span className="text-sm text-foreground">{t(`settings.appearance.token.${token}`)}</span>
              </label>
            );
          })}
        </div>
      </div>

      <Button size="sm" variant="ghost" onClick={resetTheme}>
        {t("settings.appearance.resetTheme")}
      </Button>
    </section>
  );
}
