import { describe, it, expect } from "vitest";
import { resolveBlockTemplateId } from "./layout-bridge";

describe("layout-bridge", () => {
  it("maps layout presets to block templates", () => {
    expect(resolveBlockTemplateId("notesFocused")).toBe("humanities_scholar");
    expect(resolveBlockTemplateId("quizFocused")).toBe("quick_reviewer");
  });

  it("prefers template name mapping", () => {
    expect(resolveBlockTemplateId("balanced", "STEM Student")).toBe("stem_student");
  });
});
