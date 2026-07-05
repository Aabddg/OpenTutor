"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n-context";
import {
  getLearningDailyTasks,
  importVaultTopicAsCourse,
  listVaultTopics,
  syncVault,
  type LearningDailyTask,
  type VaultTopicSummary,
} from "@/lib/api/learning-engine";
import { Button } from "@/components/ui/button";

export function LearningTodaySection() {
  const t = useT();
  const router = useRouter();
  const [tasks, setTasks] = useState<LearningDailyTask[]>([]);
  const [vaultTopics, setVaultTopics] = useState<VaultTopicSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [daily, topics] = await Promise.all([
        getLearningDailyTasks(),
        listVaultTopics(),
      ]);
      setTasks(daily.tasks ?? []);
      setVaultTopics(topics.topics ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("learningEngine.loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async () => {
    setSyncing(true);
    setMessage(null);
    setError(null);
    try {
      await syncVault();
      await load();
      setMessage(t("learningEngine.syncDone"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("learningEngine.syncError"));
    } finally {
      setSyncing(false);
    }
  };

  const handleImport = async (slug: string) => {
    setImporting(slug);
    setError(null);
    try {
      const result = await importVaultTopicAsCourse(slug);
      setMessage(t("learningEngine.importDone"));
      router.push(`/course/${result.course_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("learningEngine.importError"));
    } finally {
      setImporting(null);
    }
  };

  return (
    <section className="rounded-2xl border border-border/60 bg-card p-5 card-shadow">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{t("learningEngine.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("learningEngine.subtitle")}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleSync()}
          disabled={syncing}
          className="rounded-full"
        >
          <RefreshCw className={`mr-1.5 size-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? t("learningEngine.syncing") : t("learningEngine.syncVault")}
        </Button>
      </div>

      {message && (
        <p className="mb-3 text-sm text-muted-foreground" role="status">{message}</p>
      )}
      {error && (
        <p className="mb-3 text-sm text-destructive" role="alert">{error}</p>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("learningEngine.noTasks")}</p>
      ) : (
        <ul className="space-y-2">
          {tasks.map((task, index) => (
            <li
              key={`${task.kind}-${task.topic_id}-${task.concept_id ?? index}`}
              className="flex items-center justify-between rounded-xl bg-muted/40 px-4 py-3 text-sm"
            >
              <span className="font-medium text-foreground">{task.title}</span>
              <span className="text-muted-foreground">
                {task.estimated_minutes} {t("learningEngine.minutes")}
              </span>
            </li>
          ))}
        </ul>
      )}

      {vaultTopics.length > 0 && (
        <div className="mt-5 border-t border-border/60 pt-4">
          <h3 className="mb-2 text-sm font-medium text-foreground">{t("learningEngine.vaultTopics")}</h3>
          <ul className="space-y-2">
            {vaultTopics.map((topic) => (
              <li
                key={topic.slug}
                className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2 text-sm"
              >
                <span className="flex items-center gap-2 truncate">
                  <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
                  {topic.title}
                  <span className="text-xs text-muted-foreground">
                    ({topic.concept_count} {t("learningEngine.concepts")})
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="shrink-0 rounded-full"
                  disabled={importing === topic.slug}
                  onClick={() => void handleImport(topic.slug)}
                >
                  {importing === topic.slug ? t("common.loading") : t("learningEngine.importCourse")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
