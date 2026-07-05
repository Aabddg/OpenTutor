import type { ContentNode, KnowledgeGraphEdge, KnowledgeGraphNode } from "@/lib/api";

import {
  buildChapterGroups,
  collectNavigableChapters,
  filterKnowledgeNodes,
  isNavigableChapterUnit,
} from "@/lib/content-tree-nav";

/** Collect leaf chapters in sidebar order (modules → sections). */
export { collectNavigableChapters } from "@/lib/content-tree-nav";

function chapterNode(chapter: ContentNode): KnowledgeGraphNode {
  return {
    id: chapter.id,
    label: chapter.title,
    type: "chapter",
    level: chapter.level,
    size: 11,
    color: "#94A3B8",
    status: "not_started",
    mastery: 0,
    contentNodeId: chapter.id,
  };
}

function moduleNode(module: { id: string; title: string }): KnowledgeGraphNode {
  return {
    id: module.id,
    label: module.title,
    type: "module",
    level: 1,
    size: 20,
    color: "#64748B",
    status: "not_started",
    mastery: 0,
    contentNodeId: module.id,
  };
}

function buildGroupedGraph(
  nodes: ContentNode[],
): { nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] } {
  const filtered = filterKnowledgeNodes(nodes);
  const groups = buildChapterGroups(filtered);
  if (!groups) {
    return buildFlatGraph(collectNavigableChapters(nodes));
  }

  const graphNodes: KnowledgeGraphNode[] = [];
  const edges: KnowledgeGraphEdge[] = [];
  const moduleGroups = groups.filter((group) => !group.isOutline);
  let previousChapterId: string | null = null;

  for (const group of moduleGroups) {
    const chapters = group.items.filter(isNavigableChapterUnit);
    if (chapters.length === 0) continue;

    if (chapters.length > 1 || group.title.trim().length > 0) {
      graphNodes.push(moduleNode(group));
    }

    for (const chapter of chapters) {
      graphNodes.push(chapterNode(chapter));
      if (graphNodes.some((node) => node.id === group.id && node.type === "module")) {
        edges.push({
          source: group.id,
          target: chapter.id,
          type: "hierarchy",
        });
      }
      if (previousChapterId) {
        edges.push({
          source: previousChapterId,
          target: chapter.id,
          type: "sequence",
        });
      }
      previousChapterId = chapter.id;
    }
  }

  return { nodes: graphNodes, edges };
}

function buildFlatGraph(chapters: ContentNode[]): {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
} {
  if (chapters.length === 0) {
    return { nodes: [], edges: [] };
  }

  const graphNodes = chapters.map(chapterNode);
  const edges: KnowledgeGraphEdge[] = [];
  for (let i = 0; i < chapters.length - 1; i += 1) {
    edges.push({
      source: chapters[i].id,
      target: chapters[i + 1].id,
      type: "sequence",
    });
  }
  return { nodes: graphNodes, edges };
}

export function buildContentTreeGraph(
  nodes: ContentNode[],
): { nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] } {
  if (nodes.length === 0) {
    return { nodes: [], edges: [] };
  }
  return buildGroupedGraph(nodes);
}
