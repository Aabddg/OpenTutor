import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { MarkdownRenderer } from "@/components/shared/markdown-renderer";
import { prepareMarkdownForRender } from "./prepare";

const LIST_ITEM_INPUT =
  '- 没有直接使用KaTeX公式，但设计原则可视为一种"映射函数"： ( \\text{最终UI} = f(\\text{行业}, \\text{目标用户}, \\text{品牌调性}) ) ( \\text{色彩搭配最佳实践} \\approx \\frac{\\text{主色占比60%} + \\text{辅色占比30%} + \\text{强调色占比10%}}{1} )';

describe("MarkdownRenderer math in list items", () => {
  it("prepares and escapes backslashes for list math", () => {
    const prepared = prepareMarkdownForRender(LIST_ITEM_INPUT);
    expect(prepared).not.toMatch(/\( \\text\{/);
    expect(prepared).toContain("\\\\text{最终UI}");
  });

  it("renders f(\\text{x}) in list item", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownRenderer, { content: "- $f(\\text{x})$" }),
    );
    expect(html).toContain("katex");
    expect(html).toContain(">x<");
  });

  it("renders full course formula list item", () => {
    const content = prepareMarkdownForRender(LIST_ITEM_INPUT);
    const html = renderToStaticMarkup(
      React.createElement(MarkdownRenderer, { content }),
    );
    expect(html).toContain("katex");
    expect(html).toContain("行业");
    expect(html).toContain("色彩搭配");
  });
});
