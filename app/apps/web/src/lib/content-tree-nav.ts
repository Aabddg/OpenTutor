import type { ContentNode } from "@/lib/api";
import { isModuleContainerNode, isOutlineNode } from "@/lib/content-node-utils";

/** Categories that are course info/logistics, not learning content */
export const INFO_CATEGORIES = new Set(["assignment", "exam_schedule"]);

export interface ChapterGroup {
  id: string;
  title: string;
  items: ContentNode[];
  isOutline?: boolean;
}

export function filterKnowledgeNodes(nodes: ContentNode[]): ContentNode[] {
  return nodes
    .map((node) => ({
      ...node,
      children: node.children ? filterKnowledgeNodes(node.children) : [],
    }))
    .filter((node) => {
      const isInfoLeaf =
        INFO_CATEGORIES.has(node.content_category ?? "") &&
        node.children.length === 0 &&
        node.content === null;
      if (isInfoLeaf) return false;
      return node.children.length > 0 || node.content !== null || node.level === 0;
    });
}

/** Same grouping logic as the course homepage chapter list. */
export function buildChapterGroups(nodes: ContentNode[]): ChapterGroup[] | null {
  if (nodes.length !== 1) {
    return null;
  }

  const root = nodes[0];
  const children = root.children ?? [];
  if (children.length < 2) {
    return null;
  }

  const outline = children.find(isOutlineNode);
  const modules = children.filter((child) => child !== outline && isModuleContainerNode(child));
  if (!outline && modules.length === 0) {
    return null;
  }

  const groups: ChapterGroup[] = [];
  if (outline) {
    groups.push({
      id: outline.id,
      title: outline.title,
      items: [],
      isOutline: true,
    });
  }

  for (const mod of modules) {
    groups.push({
      id: mod.id,
      title: mod.title,
      items: mod.children ?? [],
    });
  }

  return groups.length > 0 ? groups : null;
}

/** Leaf chapter units that appear in the homepage navigation. */
export function isNavigableChapterUnit(node: ContentNode): boolean {
  if (isOutlineNode(node) || isModuleContainerNode(node)) {
    return false;
  }
  const childCount = node.children?.length ?? 0;
  if (childCount > 0) {
    return false;
  }
  return Boolean(node.content?.trim());
}

function collectFlatChapters(nodes: ContentNode[]): ContentNode[] {
  const chapters: ContentNode[] = [];

  function walk(list: ContentNode[]) {
    for (const node of list) {
      if (isOutlineNode(node)) {
        continue;
      }
      if (isModuleContainerNode(node)) {
        walk(node.children ?? []);
        continue;
      }
      if (isNavigableChapterUnit(node)) {
        chapters.push(node);
        continue;
      }
      if (node.children?.length) {
        walk(node.children);
      }
    }
  }

  walk(nodes);
  return chapters;
}

/** Chapters in sidebar order — aligned with ChapterList, not raw content-tree junk. */
export function collectNavigableChapters(nodes: ContentNode[]): ContentNode[] {
  const filtered = filterKnowledgeNodes(nodes);
  const groups = buildChapterGroups(filtered);
  if (groups) {
    return groups
      .filter((group) => !group.isOutline)
      .flatMap((group) => group.items.filter(isNavigableChapterUnit));
  }
  return collectFlatChapters(filtered);
}
