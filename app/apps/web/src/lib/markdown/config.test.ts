import { describe, expect, it } from "vitest";
import {
  markdownFormatConfig,
  rehypeKatexOptions,
  latexCommandRe,
} from "./config";

describe("markdown format config", () => {
  it("loads shared JSON with remark stack", () => {
    expect(markdownFormatConfig.version).toBe(1);
    expect(markdownFormatConfig.renderStack.remarkPlugins).toContain("remark-gfm");
    expect(markdownFormatConfig.renderStack.remarkPlugins).toContain("remark-math");
    expect(markdownFormatConfig.renderStack.rehypePlugins).toContain("rehype-katex");
  });

  it("compiles latex command pattern from config", () => {
    expect(latexCommandRe.test("\\text{hello}")).toBe(true);
    expect(latexCommandRe.test("plain text")).toBe(false);
  });

  it("exports rehype-katex options aligned with OSS defaults", () => {
    expect(rehypeKatexOptions.trust).toBe(false);
    expect(rehypeKatexOptions.strict).toBe("warn");
  });
});
