import type { ContentNode } from "@/lib/api";

export function isOutlineNode(node: Pick<ContentNode, "title">): boolean {
  const title = node.title?.trim() ?? "";
  return title.includes("课程大纲") || title === "大纲";
}

export function isModuleContainerNode(
  node: Pick<ContentNode, "title" | "children" | "content">,
): boolean {
  const title = node.title?.trim() ?? "";
  if (!title.startsWith("模块")) {
    return false;
  }
  const childCount = node.children?.length ?? 0;
  const contentLen = node.content?.trim().length ?? 0;
  return childCount > 0 && contentLen < 120;
}

/** True for leaf chapters that should offer practice / quiz actions. */
export function supportsChapterPractice(node: ContentNode): boolean {
  return !isOutlineNode(node) && !isModuleContainerNode(node);
}
