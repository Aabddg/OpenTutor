import { describe, expect, it } from "vitest";
import type { ContentNode } from "@/lib/api";
import { buildChapterGroups, collectNavigableChapters } from "@/lib/content-tree-nav";

const wrappedTree: ContentNode[] = [
  {
    id: "junk-root",
    title: "v2.0 新特性（What's New in v2.0）",
    type: "section",
    content: "scrape junk ".repeat(30),
    level: 0,
    order_index: 0,
    source_type: "url",
    children: [
      {
        id: "outline",
        title: "课程大纲",
        type: "section",
        content: "## Outline",
        level: 1,
        order_index: 0,
        source_type: "url",
        children: [],
      },
      {
        id: "mod1",
        title: "模块一：概述",
        type: "section",
        content: null,
        level: 1,
        order_index: 1,
        source_type: "url",
        children: [
          {
            id: "ch1",
            title: "示例（Examples）",
            type: "section",
            content: "content ".repeat(40),
            level: 2,
            order_index: 0,
            source_type: "url",
            children: [],
          },
          {
            id: "ch2",
            title: "功能概览（Features）",
            type: "section",
            content: "content ".repeat(40),
            level: 2,
            order_index: 1,
            source_type: "url",
            children: [],
          },
        ],
      },
      {
        id: "orphan",
        title: "v2.0 新特性（What's New in v2.0）",
        type: "section",
        content: "duplicate orphan section",
        level: 1,
        order_index: 2,
        source_type: "url",
        children: [
          {
            id: "orphan-child",
            title: "1. 克隆仓库",
            type: "section",
            content: "git clone ...",
            level: 2,
            order_index: 0,
            source_type: "url",
            children: [],
          },
        ],
      },
    ],
  },
];

describe("content-tree-nav", () => {
  it("builds module groups from a single wrapped root", () => {
    const groups = buildChapterGroups(wrappedTree);
    expect(groups?.filter((group) => !group.isOutline)).toHaveLength(1);
    expect(groups?.[1]?.items.map((item) => item.id)).toEqual(["ch1", "ch2"]);
  });

  it("collects only homepage-visible chapters", () => {
    const chapters = collectNavigableChapters(wrappedTree);
    expect(chapters.map((node) => node.id)).toEqual(["ch1", "ch2"]);
    expect(chapters.every((node) => !node.title.includes("克隆仓库"))).toBe(true);
  });
});
