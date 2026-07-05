"use client";

import { useCallback, useEffect, useRef } from "react";
import { listTemplates } from "@/lib/api";
import { syncCourseSpaceLayout } from "@/lib/block-system/layout-sync";
import { useWorkspaceStore } from "@/store/workspace";
import type { LearningMode } from "@/lib/block-system/types";
import { buildLayoutFromMode } from "@/lib/block-system/templates";
import { loadStoredSpaceLayout, parseSpaceLayout } from "@/lib/block-system/layout-storage";
import { resolveBlockTemplateId } from "@/lib/learning-profile/layout-bridge";

interface CourseForLayout {
  metadata?: unknown;
  template_id?: string | null;
}

export function useBlockPersistence(
  courseId: string,
  course: CourseForLayout | null,
) {
  const blocks = useWorkspaceStore((s) => s.spaceLayout.blocks);
  const loadBlocks = useWorkspaceStore((s) => s.loadBlocks);
  const applyBlockTemplate = useWorkspaceStore((s) => s.applyBlockTemplate);
  const blocksInitialized = useRef(false);
  const lastCourseIdRef = useRef<string | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flushLayout = useCallback(() => {
    if (!blocksInitialized.current) return;
    const layout = useWorkspaceStore.getState().spaceLayout;
    syncCourseSpaceLayout(courseId, layout).catch((e) => console.error("[Course] layout persist failed:", e));
  }, [courseId]);

  useEffect(() => {
    if (lastCourseIdRef.current !== courseId) {
      lastCourseIdRef.current = courseId;
      blocksInitialized.current = false;
    }
    if (blocksInitialized.current) return;

    if (!course) return;

    const serverLayout = parseSpaceLayout(
      (course.metadata as Record<string, unknown> | undefined)?.spaceLayout,
    );
    if (serverLayout) {
      blocksInitialized.current = true;
      loadBlocks(serverLayout);
      return;
    }

    const saved = loadStoredSpaceLayout(courseId);
    if (saved) {
      blocksInitialized.current = true;
      loadBlocks(saved);
      return;
    }

    const templateId = course.template_id;
    if (templateId) {
      blocksInitialized.current = true;
      void listTemplates()
        .then((templates) => {
          const tpl = templates.find((item) => item.id === templateId);
          const blockId = resolveBlockTemplateId(
            tpl?.preferences?.layout_preset,
            tpl?.name,
          );
          applyBlockTemplate(blockId);
        })
        .catch(() => {
          applyBlockTemplate("course_home");
        });
      return;
    }

    blocksInitialized.current = true;
    const savedMode = (course.metadata as Record<string, unknown> | undefined)
      ?.learning_mode as LearningMode | undefined;
    if (savedMode) {
      loadBlocks(buildLayoutFromMode(savedMode));
    }
  }, [applyBlockTemplate, courseId, course, loadBlocks]);

  useEffect(() => {
    if (!blocksInitialized.current) return;
    clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      flushLayout();
    }, 2000);
    return () => clearTimeout(persistTimer.current);
  }, [blocks, flushLayout]);

  useEffect(() => {
    const flushNow = () => {
      clearTimeout(persistTimer.current);
      flushLayout();
    };

    window.addEventListener("pagehide", flushNow);
    window.addEventListener("beforeunload", flushNow);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("beforeunload", flushNow);
      flushNow();
    };
  }, [courseId, flushLayout]);

  return { blocks, blocksInitialized };
}
