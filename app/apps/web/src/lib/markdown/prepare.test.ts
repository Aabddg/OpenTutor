import { describe, expect, it } from "vitest";
import {
  normalizeMarkdownMath,
  normalizeMarkdownTables,
  prepareMarkdownForRender,
} from "./prepare";

describe("normalizeMarkdownTables", () => {
  it("splits jammed table rows onto separate lines", () => {
    const input =
      "| 行业 | 模式 | | :--- | :--- | | 科技/SaaS | 价值主张 |";
    const result = normalizeMarkdownTables(input);
    expect(result).toContain("| 行业 | 模式 |");
    expect(result).toContain("| :--- | :--- |");
    expect(result).toContain("| 科技/SaaS | 价值主张 |");
    expect(result.split("\n")).toHaveLength(3);
  });

  it("leaves normal markdown unchanged", () => {
    const input = "# Title\n\nSome paragraph without tables.";
    expect(normalizeMarkdownTables(input)).toBe(input);
  });
});

describe("normalizeMarkdownMath", () => {
  it("wraps parenthesis LaTeX in dollar delimiters", () => {
    const input =
      '映射函数：( \\text{最终UI} = f(\\text{行业}, \\text{目标用户}) ) 结束';
    const result = normalizeMarkdownMath(input);
    expect(result).toContain("$\\text{最终UI} = f(\\text{行业}, \\text{目标用户})$");
    expect(result).not.toContain("( \\text{最终UI}");
  });

  it("handles frac formulas", () => {
    const input =
      "( \\text{色彩} \\approx \\frac{\\text{主色60%}}{1} )";
    const result = normalizeMarkdownMath(input);
    expect(result).toContain("$");
    expect(result).toContain("\\frac");
  });

  it("does not corrupt existing dollar math with nested \\text", () => {
    const result = prepareMarkdownForRender("- $f(\\text{x})$");
    expect(result).toContain("$f(");
    expect(result).toMatch(/\(\\\\text\{x\}/);
  });

  it("handles two jammed formulas from course notes", () => {
    const input =
      '没有直接使用KaTeX公式，但设计原则可视为一种"映射函数"： ( \\text{最终UI} = f(\\text{行业}, \\text{目标用户}, \\text{品牌调性}) ) ( \\text{色彩搭配最佳实践} \\approx \\frac{\\text{主色占比60%} + \\text{辅色占比30%} + \\text{强调色占比10%}}{1} )';
    const result = prepareMarkdownForRender(`- ${input}`);
    expect(result).not.toMatch(/\( \\text\{/);
    expect(result).toContain("\\\\text{最终UI}");
    expect(result).toContain("60\\%");
  });
});
