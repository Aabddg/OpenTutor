"use client";

import Link from "next/link";
import { FileText, FolderOpen, ChevronRight, Map } from "lucide-react";
import type { ContentNode } from "@/lib/api";
import { useT, useTF } from "@/lib/i18n-context";
import { getLocalizedContentNodeTitle } from "@/lib/content-node-i18n";
import { buildChapterGroups, INFO_CATEGORIES } from "@/lib/content-tree-nav";
import { isOutlineNode } from "@/lib/content-node-utils";

interface ChapterListProps {
  courseId: string;
  nodes: ContentNode[];
}

function collectLearningUnits(nodes: ContentNode[]): ContentNode[] {
  const units: ContentNode[] = [];

  function walk(node: ContentNode) {
    const contentLen = node.content?.length ?? 0;
    const childCount = node.children?.length ?? 0;

    if (contentLen > 150 && childCount === 0) {
      units.push({ ...node, children: [] });
      return;
    }

    for (const child of node.children ?? []) {
      walk(child);
    }
  }

  for (const node of nodes) {
    walk(node);
  }

  return units;
}

function flattenDisplayRoots(nodes: ContentNode[]): ContentNode[] {
  if (nodes.length === 1) {
    const root = nodes[0];
    const childCount = root.children?.length ?? 0;

    if (buildChapterGroups(nodes)) {
      return nodes;
    }

    const units = collectLearningUnits([root]);
    if (units.length >= 3) {
      return units;
    }

    if (childCount > 0 && !root.content && units.length === 0) {
      return [root];
    }

    if (childCount > 0 && !root.content) {
      return root.children;
    }
  }
  return nodes;
}

/**
 * Recursively filter out info-type leaf nodes, keeping structural containers
 * (which may carry a "syllabus" category) as long as they have knowledge
 * children beneath them.
 */
function filterKnowledgeNodes(nodes: ContentNode[]): ContentNode[] {
  return nodes
    .map((n) => ({
      ...n,
      children: n.children ? filterKnowledgeNodes(n.children) : [],
    }))
    .filter((n) => {
      const isInfoLeaf =
        INFO_CATEGORIES.has(n.content_category ?? "") &&
        n.children.length === 0 &&
        n.content === null;
      if (isInfoLeaf) return false;
      return n.children.length > 0 || n.content !== null || n.level === 0;
    });
}

function ChapterLink({
  courseId,
  node,
  t,
  tf,
  nested = false,
}: {
  courseId: string;
  node: ContentNode;
  t: (key: string) => string;
  tf: (key: string, vars?: Record<string, string | number | null | undefined>) => string;
  nested?: boolean;
}) {
  const childCount = node.children?.length ?? 0;
  const isFolder = node.level === 0 || node.type === "week" || node.type === "module" || childCount > 0;

  return (
    <Link
      href={`/course/${courseId}/unit/${node.id}`}
      className={
        nested
          ? "group flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-muted/40 transition-colors"
          : "group flex items-center gap-4 p-4 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors"
      }
    >
      <div
        className={
          nested
            ? "flex items-center justify-center w-8 h-8 rounded-lg bg-muted/40 shrink-0"
            : "flex items-center justify-center w-10 h-10 rounded-xl bg-muted/50 shrink-0"
        }
      >
        {isFolder ? (
          <FolderOpen className="size-4 text-muted-foreground" />
        ) : (
          <FileText className="size-4 text-muted-foreground" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3
          className={
            nested
              ? "text-sm text-foreground truncate group-hover:text-primary transition-colors"
              : "text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors"
          }
        >
          {getLocalizedContentNodeTitle(node.title, t)}
        </h3>
        {childCount > 0 && !nested ? (
          <p className="text-xs text-muted-foreground mt-0.5">
            {tf("chapter.sections", { count: childCount })}
          </p>
        ) : null}
      </div>

      <ChevronRight className="size-4 text-muted-foreground shrink-0 group-hover:text-foreground transition-colors" />
    </Link>
  );
}

export function ChapterList({ courseId, nodes }: ChapterListProps) {
  const t = useT();
  const tf = useTF();

  const filtered = filterKnowledgeNodes(nodes);
  const groups = buildChapterGroups(filtered);
  const knowledgeNodes = groups ? [] : filterKnowledgeNodes(flattenDisplayRoots(nodes));

  if (!groups && knowledgeNodes.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <FileText className="size-8 mx-auto mb-3 opacity-40" />
        <p className="text-sm">{t("chapter.empty")}</p>
      </div>
    );
  }

  const treeLabel = t("chapter.navLabel") !== "chapter.navLabel" ? t("chapter.navLabel") : "Course chapters";

  if (groups) {
    return (
      <nav aria-label={treeLabel} className="space-y-6">
        {groups.map((group) =>
          group.isOutline ? (
            <Link
              key={group.id}
              href={`/course/${courseId}/unit/${group.id}`}
              className="group flex items-center gap-4 p-4 rounded-xl border border-primary/20 bg-primary/5 hover:bg-primary/10 transition-colors"
            >
              <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 shrink-0">
                <Map className="size-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                  {getLocalizedContentNodeTitle(group.title, t)}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("chapter.outlineHint") !== "chapter.outlineHint"
                    ? t("chapter.outlineHint")
                    : "了解课程目标、学习路径与各模块关系"}
                </p>
              </div>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </Link>
          ) : (
            <div key={group.id}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 px-1">
                {group.title}
              </h3>
              <div className="flex flex-col gap-1 rounded-xl border border-border/50 bg-muted/10 p-1">
                {group.items.map((item) => (
                  <ChapterLink key={item.id} courseId={courseId} node={item} t={t} tf={tf} nested />
                ))}
              </div>
            </div>
          ),
        )}
      </nav>
    );
  }

  return (
    <nav aria-label={treeLabel}>
      <div role="tree" aria-label={treeLabel} className="flex flex-col gap-2">
        {knowledgeNodes.map((node) => (
          <div key={node.id} role="treeitem" aria-selected="false">
            <ChapterLink courseId={courseId} node={node} t={t} tf={tf} />
          </div>
        ))}
      </div>
    </nav>
  );
}
