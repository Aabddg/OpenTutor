"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import { BarChart3, BookOpen, ClipboardList, Home, RefreshCw, Search, Settings } from "lucide-react";
import { HierarchyBackLink } from "@/components/navigation/hierarchy-back-link";
import { NotificationBell } from "./notification-bell";
import { ModeSelector } from "@/components/course/mode-selector";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n-context";
import { syncCourse } from "@/lib/api";
import { useCourseStore } from "@/store/course";
import { useWorkspaceStore } from "@/store/workspace";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

interface WorkspaceHeaderProps {
  courseName: string;
  courseId?: string;
}

export function WorkspaceHeader({
  courseName,
  courseId,
}: WorkspaceHeaderProps) {
  const t = useT();
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const fetchContentTree = useCourseStore((s) => s.fetchContentTree);
  const fetchIngestionJobs = useCourseStore((s) => s.fetchIngestionJobs);
  const cognitiveState = useWorkspaceStore((s) => s.cognitiveState);

  const handleSync = useCallback(async () => {
    if (!courseId || syncing) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const result = await syncCourse(courseId);
      const parts: string[] = [];
      if (result.new_files > 0) parts.push(`${result.new_files} new`);
      if (result.updated_files > 0) parts.push(`${result.updated_files} updated`);
      if (result.unchanged_files > 0) parts.push(`${result.unchanged_files} unchanged`);
      setSyncMessage(parts.length > 0 ? parts.join(", ") : t("header.syncUpToDate"));

      void fetchContentTree(courseId);
      void fetchIngestionJobs(courseId);

      setTimeout(() => setSyncMessage(null), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("header.syncFailed");
      setSyncMessage(msg);
      setTimeout(() => setSyncMessage(null), 5000);
    } finally {
      setSyncing(false);
    }
  }, [courseId, syncing, fetchContentTree, fetchIngestionJobs, t]);

  const cognitiveLabel =
    cognitiveState?.level === "high"
      ? t("header.cognitiveOverloaded")
      : cognitiveState?.level === "medium"
        ? t("header.cognitiveModerate")
        : t("header.cognitiveFocused");

  return (
    <header
      role="banner"
      aria-label="Workspace header"
      className="flex h-12 shrink-0 items-center gap-2 border-b border-border/60 px-4 glass"
    >
      <div className="flex items-center gap-2 min-w-0">
        <HierarchyBackLink courseId={courseId} />

        <Link
          href="/"
          prefetch
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-xs" }),
            "shrink-0 text-muted-foreground hover:text-foreground rounded-lg",
          )}
          title={t("nav.dashboard")}
          aria-label={t("nav.dashboard")}
        >
          <Home className="size-3.5" />
        </Link>

        <span className="truncate text-sm font-semibold text-foreground">
          {courseName}
        </span>

        {courseId && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="shrink-0 text-muted-foreground hover:text-foreground rounded-lg"
            title={syncing ? t("header.syncing") : t("header.syncCourse")}
            aria-label={syncing ? t("header.syncing") : t("header.syncCourse")}
            onClick={handleSync}
            disabled={syncing}
          >
            <RefreshCw className={`size-3.5 ${syncing ? "animate-spin" : ""}`} />
          </Button>
        )}

        {syncMessage && (
          <span role="status" aria-live="polite" className="text-[11px] text-muted-foreground truncate max-w-[200px] animate-fade-in">
            {syncMessage}
          </span>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1">
        {cognitiveState && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
              cognitiveState.level === "high"
                ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                : cognitiveState.level === "medium"
                  ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                  : "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
            }`}
            title={`Cognitive load: ${Math.round(cognitiveState.score * 100)}%`}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {cognitiveLabel}
          </span>
        )}

        <ModeSelector />

        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground hover:text-foreground rounded-lg"
          title={t("header.search")}
          aria-label={t("header.search")}
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
        >
          <Search className="size-3.5" />
        </Button>

        <NotificationBell />

        {courseId && (
          <>
            <Link
              href={`/course/${courseId}`}
              className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title={t("header.learn")}
              aria-label={t("header.learn")}
            >
              <BookOpen className="size-4" />
            </Link>
            <Link
              href={`/course/${courseId}/practice`}
              className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title={t("header.practice")}
              aria-label={t("header.practice")}
            >
              <ClipboardList className="size-4" />
            </Link>
            <Link
              href={`/course/${courseId}/profile`}
              className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title={t("header.insights")}
              aria-label={t("header.insights")}
            >
              <BarChart3 className="size-4" />
            </Link>
          </>
        )}

        <Link
          href="/settings"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-xs" }),
            "text-muted-foreground hover:text-foreground rounded-lg",
          )}
          title={t("nav.settings")}
          aria-label={t("nav.settings")}
        >
          <Settings className="size-3.5" />
        </Link>
      </div>
    </header>
  );
}
