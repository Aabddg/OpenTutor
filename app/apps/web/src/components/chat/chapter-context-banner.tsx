"use client";

import { useEffect, useMemo } from "react";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { useCourseStore } from "@/store/course";
import { useWorkspaceStore } from "@/store/workspace";
import { useT } from "@/lib/i18n-context";
import {
  buildChapterTabContext,
  resolveUnitNodeIdFromPath,
} from "@/lib/chapter-context";

interface ChapterContextBannerProps {
  courseId: string;
}

export function ChapterContextBanner({ courseId }: ChapterContextBannerProps) {
  const t = useT();
  const pathname = usePathname();
  const contentTree = useCourseStore((s) => s.contentTree);
  const fetchContentTree = useCourseStore((s) => s.fetchContentTree);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);

  useEffect(() => {
    if (contentTree.length === 0) {
      void fetchContentTree(courseId);
    }
  }, [contentTree.length, courseId, fetchContentTree]);

  const context = useMemo(() => {
    const nodeId = resolveUnitNodeIdFromPath(pathname) ?? selectedNodeId;
    return buildChapterTabContext(contentTree, nodeId);
  }, [contentTree, pathname, selectedNodeId]);

  if (!context) {
    return null;
  }

  return (
    <div
      className="mx-3 mt-2 flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-xs"
      data-testid="chat-chapter-context"
    >
      <BookOpen className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium text-foreground">{t("chat.chapterContext.label")}</p>
        <p className="truncate text-muted-foreground">{context.chapter_title}</p>
        {context.module_path ? (
          <p className="truncate text-[11px] text-muted-foreground/80">{context.module_path}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Build tab_context payload for chat API from current route + workspace selection. */
export function useChapterTabContext(courseId: string): {
  activeTab: string;
  tabContext?: Record<string, unknown>;
} {
  const pathname = usePathname();
  const activeSection = useWorkspaceStore((s) => s.activeSection);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);
  const contentTree = useCourseStore((s) => s.contentTree);
  const fetchContentTree = useCourseStore((s) => s.fetchContentTree);

  useEffect(() => {
    if (contentTree.length === 0) {
      void fetchContentTree(courseId);
    }
  }, [contentTree.length, courseId, fetchContentTree]);

  return useMemo(() => {
    const nodeId = resolveUnitNodeIdFromPath(pathname) ?? selectedNodeId;
    const chapterContext = buildChapterTabContext(contentTree, nodeId);
    const isUnitPage = Boolean(resolveUnitNodeIdFromPath(pathname));

    return {
      activeTab: isUnitPage ? "unit" : activeSection,
      tabContext: chapterContext as Record<string, unknown> | undefined,
    };
  }, [activeSection, contentTree, pathname, selectedNodeId]);
}
