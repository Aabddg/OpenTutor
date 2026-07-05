import { describe, expect, it } from "vitest";
import type { ContentNode } from "@/lib/api";
import {
  buildChapterTabContext,
  resolveUnitNodeIdFromPath,
} from "@/lib/chapter-context";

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
        id: "mod1",
        title: "模块一：概述",
        type: "section",
        content: null,
        level: 1,
        order_index: 0,
        source_type: "url",
        children: [
          {
            id: "ch1",
            title: "示例（Examples）",
            type: "section",
            content: "Industry style guide content",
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

describe("chapter-context", () => {
  it("parses unit node id from pathname", () => {
    expect(resolveUnitNodeIdFromPath("/course/abc/unit/ch1")).toBe("ch1");
    expect(resolveUnitNodeIdFromPath("/course/abc/graph")).toBeNull();
  });

  it("builds tab context with module path and excerpt", () => {
    const ctx = buildChapterTabContext(tree, "ch1");
    expect(ctx?.content_node_id).toBe("ch1");
    expect(ctx?.chapter_title).toBe("示例（Examples）");
    expect(ctx?.module_path).toBe("模块一：概述");
    expect(ctx?.content_excerpt).toContain("Industry");
  });
});
