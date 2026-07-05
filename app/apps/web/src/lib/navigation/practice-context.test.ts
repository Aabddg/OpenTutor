import { describe, it, expect, beforeEach } from "vitest";
import {
  filterProblemsByChapter,
  loadPracticeSessionContext,
  resolveEffectiveContentNodeId,
  resolvePracticeNavigationContext,
  savePracticeSessionContext,
  sourceNodeIdForProblem,
} from "./practice-context";
import type { ContentNode } from "@/lib/api";
import type { QuizProblem } from "@/lib/api/practice";

const tree: ContentNode[] = [
  {
    id: "mod-1",
    title: "Module 1",
    type: "week",
    content: null,
    level: 0,
    order_index: 0,
    source_type: "manual",
    children: [
      {
        id: "chapter-1",
        title: "Chapter Alpha",
        type: "section",
        content: "Body",
        level: 1,
        order_index: 0,
        source_type: "manual",
        children: [],
      },
    ],
  },
];

describe("practice-context", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists and loads session context", () => {
    savePracticeSessionContext("course-1", {
      nodeId: "chapter-1",
      title: "Chapter Alpha",
      enteredAt: Date.now(),
    });
    expect(loadPracticeSessionContext("course-1")?.nodeId).toBe("chapter-1");
  });

  it("resolves chapter from URL nodeId", () => {
    const nav = resolvePracticeNavigationContext("course-1", tree, {
      urlNodeId: "chapter-1",
    });
    expect(nav.chapterNodeId).toBe("chapter-1");
    expect(nav.returnHref).toBe("/course/course-1/unit/chapter-1");
    expect(nav.chapterTitle).toBe("Chapter Alpha");
  });

  it("falls back to problem content_node_id for full-course quiz", () => {
    const problem = {
      id: "p1",
      content_node_id: "chapter-1",
      problem_metadata: {},
    } as QuizProblem;

    const nav = resolvePracticeNavigationContext("course-1", tree, {
      currentProblem: problem,
    });
    expect(nav.chapterNodeId).toBe("chapter-1");
  });

  it("sourceNodeIdForProblem prefers content_node_id", () => {
    const problem = {
      id: "p1",
      content_node_id: "chapter-1",
      problem_metadata: { source_node_id: "other" },
    } as QuizProblem;
    expect(sourceNodeIdForProblem(problem)).toBe("chapter-1");
  });

  it("resolveEffectiveContentNodeId prefers URL over session", () => {
    savePracticeSessionContext("course-1", {
      nodeId: "chapter-1",
      title: "Chapter Alpha",
      enteredAt: Date.now(),
    });
    expect(resolveEffectiveContentNodeId("course-1", "chapter-2")).toBe("chapter-2");
  });

  it("resolveEffectiveContentNodeId falls back to session", () => {
    savePracticeSessionContext("course-1", {
      nodeId: "chapter-1",
      title: "Chapter Alpha",
      enteredAt: Date.now(),
    });
    expect(resolveEffectiveContentNodeId("course-1")).toBe("chapter-1");
  });

  it("filterProblemsByChapter keeps only matching node", () => {
    const problems = [
      { id: "p1", content_node_id: "chapter-1", problem_metadata: {} },
      { id: "p2", content_node_id: "chapter-2", problem_metadata: {} },
      {
        id: "p3",
        content_node_id: null,
        problem_metadata: { source_node_id: "chapter-1" },
      },
    ] as QuizProblem[];

    const filtered = filterProblemsByChapter(problems, "chapter-1");
    expect(filtered.map((p) => p.id)).toEqual(["p1", "p3"]);
  });
});
