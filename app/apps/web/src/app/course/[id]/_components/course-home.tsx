"use client";

import Link from "next/link";
import { BookOpen, Brain, CalendarDays, ClipboardList, GitBranch, RotateCcw } from "lucide-react";
import type { ContentNode } from "@/lib/api";
import { ContinueLearningCta } from "@/components/course/continue-learning-cta";
import { ChapterList } from "@/components/course/chapter-list";
import { ProgressView } from "@/components/sections/analytics/progress-view";
import { useT } from "@/lib/i18n-context";
import { cn } from "@/lib/utils";

interface CourseHomeProps {
  courseId: string;
  nodes: ContentNode[];
  onOpenAdvancedLayout?: () => void;
}

const QUICK_LINKS = [
  { key: "practice", href: (id: string) => `/course/${id}/practice`, icon: ClipboardList },
  { key: "review", href: (id: string) => `/course/${id}/review`, icon: RotateCcw },
  { key: "graph", href: (id: string) => `/course/${id}/graph`, icon: GitBranch },
  { key: "plan", href: (id: string) => `/course/${id}/plan`, icon: CalendarDays },
  { key: "notes", href: (id: string) => `/course/${id}/notes`, icon: BookOpen },
  { key: "insights", href: (id: string) => `/course/${id}/profile`, icon: Brain },
] as const;

export function CourseHome({ courseId, nodes, onOpenAdvancedLayout }: CourseHomeProps) {
  const t = useT();

  return (
    <div className="space-y-6">
      <ContinueLearningCta courseId={courseId} nodes={nodes} />

      <section className="rounded-2xl bg-card card-shadow p-5">
        <h2 className="text-sm font-semibold text-foreground mb-3">{t("courseHome.progress")}</h2>
        <ProgressView courseId={courseId} />
      </section>

      <section className="rounded-2xl bg-card card-shadow p-5">
        <h2 className="text-sm font-semibold text-foreground mb-3">{t("courseHome.chapters")}</h2>
        <ChapterList courseId={courseId} nodes={nodes} />
      </section>

      <section>
        <h2 className="text-sm font-semibold text-muted-foreground mb-2 px-1">{t("courseHome.quickLinks")}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {QUICK_LINKS.map(({ key, href, icon: Icon }) => (
            <Link
              key={key}
              href={href(courseId)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border border-border/60 bg-muted/20",
                "px-3 py-2.5 text-sm font-medium text-foreground",
                "hover:bg-muted/40 transition-colors",
              )}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              {t(`courseHome.link.${key}`)}
            </Link>
          ))}
        </div>
      </section>

      {onOpenAdvancedLayout ? (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={onOpenAdvancedLayout}
            className="text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
          >
            {t("courseHome.advancedLayout")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
