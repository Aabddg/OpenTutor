import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@/test-utils";
import { GraphView } from "./graph-view";
import type { ContentNode } from "@/lib/api";

const getFeatureFlags = vi.fn();
const getKnowledgeGraph = vi.fn();

vi.mock("@/lib/api", () => ({
  getFeatureFlags: (...args: unknown[]) => getFeatureFlags(...args),
  getKnowledgeGraph: (...args: unknown[]) => getKnowledgeGraph(...args),
}));

vi.mock("@/lib/error-telemetry", () => ({
  trackApiFailure: vi.fn(),
}));

vi.mock("@/lib/i18n-context", () => ({
  useT: () => (key: string) => key,
  useTF: () => (key: string, vars?: Record<string, string | number>) =>
    `${key}:${JSON.stringify(vars ?? {})}`,
}));

const sampleTree: ContentNode[] = [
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
        id: "ch1",
        title: "示例（Examples）",
        type: "section",
        content: "x".repeat(120),
        level: 1,
        order_index: 0,
        source_type: "url",
        children: [],
      },
    ],
  },
];

describe("GraphView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falls back to content-tree graph when LOOM is disabled", async () => {
    getFeatureFlags.mockResolvedValue({ loom: false });

    render(
      <GraphView
        courseId="course-1"
        contentTree={sampleTree}
        focusNodeId="ch1"
        focusLabel="示例（Examples）"
      />,
    );

    await screen.findByText("graph.sourceContentTree");
    expect(getKnowledgeGraph).not.toHaveBeenCalled();
    expect(screen.getByText("graph.focusContext:{\"title\":\"示例（Examples）\"}")).toBeTruthy();
  });

  it("renders empty state when no LOOM data and no chapters", async () => {
    getFeatureFlags.mockResolvedValue({ loom: true });
    getKnowledgeGraph.mockResolvedValue({ nodes: [], edges: [] });

    render(<GraphView courseId="course-1" contentTree={[]} />);

    await screen.findByText("graph.emptyHint");
  });
});
