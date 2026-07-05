import { describe, expect, it } from "vitest";
import { parseTweakcnJson } from "./import-tweakcn";

const SAMPLE_REGISTRY = JSON.stringify({
  $schema: "https://ui.shadcn.com/schema/registry-item.json",
  name: "Ocean Breeze",
  type: "registry:style",
  cssVars: {
    theme: {
      radius: "0.625rem",
      "font-sans": "Inter, sans-serif",
    },
    light: {
      background: "oklch(0.99 0.01 240)",
      foreground: "oklch(0.15 0.02 240)",
      card: "oklch(1 0 0)",
      primary: "oklch(0.25 0.05 240)",
      muted: "oklch(0.96 0.01 240)",
      ring: "oklch(0.55 0.12 240)",
      border: "oklch(0.90 0.01 240)",
    },
    dark: {
      background: "oklch(0.14 0.02 240)",
      foreground: "oklch(0.98 0.01 240)",
      card: "oklch(0.18 0.02 240)",
      primary: "oklch(0.85 0.05 240)",
      muted: "oklch(0.22 0.02 240)",
      ring: "oklch(0.60 0.10 240)",
    },
  },
});

describe("parseTweakcnJson", () => {
  it("parses shadcn registry item with cssVars", () => {
    const result = parseTweakcnJson(SAMPLE_REGISTRY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.themeName).toBe("Ocean Breeze");
    expect(result.config.presetId).toBe("custom-import");
    expect(result.config.fontFamily).toBe("inter");
    expect(result.config.light.background).toBe("oklch(0.99 0.01 240)");
    expect(result.config.light.brand).toBe("oklch(0.55 0.12 240)");
    expect(result.config.importedVars?.light.border).toBe("oklch(0.90 0.01 240)");
    expect(result.config.importedThemeMeta?.radius).toBe("0.625rem");
  });

  it("accepts bare cssVars wrapper", () => {
    const result = parseTweakcnJson(
      JSON.stringify({
        cssVars: {
          light: { background: "#fff", foreground: "#000", ring: "#3366ff" },
          dark: { background: "#111", foreground: "#eee", ring: "#6699ff" },
        },
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.light.background).toBe("#fff");
    expect(result.config.dark.brand).toBe("#6699ff");
  });

  it("rejects layout.tsx source code", () => {
    const layoutSnippet = `import type { Metadata } from "next";
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html><body>{children}</body></html>;
}`;
    const result = parseTweakcnJson(layoutSnippet);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("pasted_code");
  });

  it("parses tweakcn CSS :root / .dark blocks", () => {
    const css = `
:root {
  --background: oklch(0.99 0 0);
  --foreground: oklch(0.15 0 0);
  --ring: oklch(0.55 0.1 240);
  --radius: 0.5rem;
}
.dark {
  --background: oklch(0.14 0 0);
  --foreground: oklch(0.98 0 0);
  --ring: oklch(0.6 0.1 240);
}`;
    const result = parseTweakcnJson(css);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.light.background).toBe("oklch(0.99 0 0)");
    expect(result.config.importedThemeMeta?.radius).toBe("0.5rem");
  });

  it("rejects invalid JSON", () => {
    expect(parseTweakcnJson("{ not json").ok).toBe(false);
  });

  it("rejects missing css vars", () => {
    expect(parseTweakcnJson(JSON.stringify({ name: "empty" })).ok).toBe(false);
  });
});
