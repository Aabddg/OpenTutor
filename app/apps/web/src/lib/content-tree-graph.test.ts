import { describe, expect, it } from "vitest";
import type { ContentNode } from "@/lib/api";
import { buildContentTreeGraph, collectNavigableChapters } from "@/lib/content-tree-graph";

const tree: ContentNode[] = [
  {
    id: "root",
    title: "Course",
    type: "section",
    content: null,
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
            content: "x".repeat(120),
            level: 2,
            order_index: 0,
            source_type: "url",
            children: [],
          },
          {
            id: "ch2",
            title: "功能概览（Features）",
            type: "section",
            content: "y".repeat(120),
            level: 2,
            order_index: 1,
            source_type: "url",
            children: [],
          },
        ],
      },
    ],
  },
];

describe("content-tree-graph", () => {
  it("collects chapters in module order and skips outline", () => {
    const chapters = collectNavigableChapters(tree);
    expect(chapters.map((node) => node.id)).toEqual(["ch1", "ch2"]);
  });

  it("builds module hubs, hierarchy edges, and sequential chapter links", () => {
    const graph = buildContentTreeGraph(tree);
    expect(graph.nodes).toHaveLength(3);
    expect(graph.nodes.map((node) => node.id)).toEqual(["mod1", "ch1", "ch2"]);
    expect(graph.edges).toEqual([
      { source: "mod1", target: "ch1", type: "hierarchy" },
      { source: "mod1", target: "ch2", type: "hierarchy" },
      { source: "ch1", target: "ch2", type: "sequence" },
    ]);
    expect(graph.nodes[0].contentNodeId).toBe("mod1");
    expect(graph.nodes[1].contentNodeId).toBe("ch1");
  });

  it("ignores junk wrapper roots and only uses module chapters from navigation", () => {
    const wrappedTree: ContentNode[] = [
      {
        id: "junk-root",
        title: "v2.0 新特性（What's New in v2.0）",
        type: "section",
        content: "GitHub scrape junk ".repeat(20),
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
                content: "x".repeat(120),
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

    const chapters = collectNavigableChapters(wrappedTree);
    expect(chapters.map((node) => node.id)).toEqual(["ch1"]);
    expect(chapters.some((node) => node.title.includes("v2.0"))).toBe(false);

    const graph = buildContentTreeGraph(wrappedTree);
    expect(graph.nodes).toHaveLength(2);
    expect(graph.nodes.some((node) => node.label.includes("Examples"))).toBe(true);
  });
});
