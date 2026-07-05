"use client";

import Link from "next/link";
import { BookOpen } from "lucide-react";
import { useMemo } from "react";
import { useCourseStore } from "@/store/course";
import { useT } from "@/lib/i18n-context";
import type { QuizProblem } from "@/lib/api/practice";
import { resolvePracticeNavigationContext } from "@/lib/navigation/practice-context";

interface PracticeChapterBarProps {
  courseId: string;
  urlNodeId?: string;
  currentProblem?: QuizProblem | null;
}

export function PracticeChapterBar({
  courseId,
  urlNodeId,
  currentProblem,
}: PracticeChapterBarProps) {
  const t = useT();
  const contentTree = useCourseStore((s) => s.contentTree);

  const nav = useMemo(
    () =>
      resolvePracticeNavigationContext(courseId, contentTree, {
        urlNodeId,
        currentProblem,
      }),
    [courseId, contentTree, urlNodeId, currentProblem],
  );

  if (!nav.chapterNodeId || !nav.unitHref) {
    return null;
  }

  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs"
      data-testid="practice-chapter-bar"
    >
      <div className="flex min-w-0 items-start gap-2">
        <BookOpen className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium text-foreground">{t("practice.chapterContext")}</p>
          <p className="truncate text-muted-foreground">{nav.chapterTitle}</p>
          {nav.modulePath ? (
            <p className="truncate text-[11px] text-muted-foreground/80">{nav.modulePath}</p>
          ) : null}
        </div>
      </div>
      <Link
        href={nav.unitHref}
        className="shrink-0 text-primary hover:underline font-medium"
      >
        {t("practice.backToChapterContent")}
      </Link>
    </div>
  );
}
