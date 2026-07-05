import type { ContentNode } from "@/lib/api";
import { findNodeById, findPathToNode } from "@/lib/content-tree";

const MAX_EXCERPT = 2_400;

export interface ChapterTabContext {
  page: "unit" | "practice" | "course";
  content_node_id: string;
  chapter_title: string;
  module_path?: string;
  content_excerpt?: string;
}

export function buildChapterTabContext(
  contentTree: ContentNode[],
  nodeId: string | null | undefined,
): ChapterTabContext | undefined {
  if (!nodeId) {
    return undefined;
  }
  const node = findNodeById(contentTree, nodeId);
  if (!node) {
    return undefined;
  }

  const path = findPathToNode(contentTree, nodeId);
  const modulePath = path
    .slice(0, -1)
    .filter((item) => item.level > 0)
    .map((item) => item.title)
    .filter(Boolean)
    .join(" › ");

  const raw = node.content?.trim() ?? "";
  const excerpt =
    raw.length > 0
      ? raw.length <= MAX_EXCERPT
        ? raw
        : `${raw.slice(0, MAX_EXCERPT)}…`
      : undefined;

  return {
    page: "unit",
    content_node_id: nodeId,
    chapter_title: node.title,
    module_path: modulePath || undefined,
    content_excerpt: excerpt,
  };
}

export function resolveUnitNodeIdFromPath(pathname: string): string | null {
  const match = pathname.match(/\/course\/[^/]+\/unit\/([^/?#]+)/);
  return match?.[1] ?? null;
}
