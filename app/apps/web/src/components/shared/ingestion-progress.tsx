"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { Loader2, AlertCircle, AlertTriangle, X, ExternalLink } from "lucide-react";
import { useCourseStore } from "@/store/course";
import { describeIngestionJobPhase } from "@/app/new/types";
import { useT, useTF } from "@/lib/i18n-context";
import type { IngestionJobSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

interface IngestionProgressProps {
  courseId: string;
  onIngestionComplete?: () => void;
}

const PHASE_STEPS = [
  { key: "uploaded", labelKey: "ingestion.step.uploaded" },
  { key: "extracting", labelKey: "ingestion.step.extracting" },
  { key: "classifying", labelKey: "ingestion.step.classifying" },
  { key: "dispatching", labelKey: "ingestion.step.dispatching" },
  { key: "embedding", labelKey: "ingestion.step.embedding" },
] as const;

const PHASE_RANK: Record<string, number> = {
  uploaded: 0,
  extracting: 1,
  classifying: 2,
  dispatching: 3,
  embedding: 4,
  completed: 5,
  failed: 5,
};

function isCanvasSessionError(job: IngestionJobSummary): boolean {
  const msg = job.error_message ?? "";
  return (
    job.status === "failed" &&
    (msg.includes("401") || msg.toLowerCase().includes("session expired") || msg.toLowerCase().includes("re-login"))
  );
}

function extractCanvasDomain(errorMessage: string): string | null {
  const match = errorMessage.match(/401 for ([^\s.]+(?:\.[^\s.]+)+)/);
  return match ? match[1] : null;
}

function describeEmbeddingStatus(
  status: IngestionJobSummary["embedding_status"] | undefined,
  t: (key: string) => string,
): string | null {
  if (status === "pending") return t("ingestion.embeddingStatus.pending");
  if (status === "running") return t("ingestion.embeddingStatus.running");
  if (status === "skipped") return t("ingestion.embeddingStatus.skipped");
  return null;
}

export function IngestionProgress({ courseId, onIngestionComplete }: IngestionProgressProps) {
  const t = useT();
  const tf = useTF();
  const ingestionJobs = useCourseStore((s) => s.ingestionJobs);
  const fetchIngestionJobs = useCourseStore((s) => s.fetchIngestionJobs);
  const fetchContentTree = useCourseStore((s) => s.fetchContentTree);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevActiveCountRef = useRef(0);
  const [canvasAlertDismissed, setCanvasAlertDismissed] = useState(false);

  const activeJobs = ingestionJobs.filter(
    (j) => !["completed", "failed"].includes(j.status),
  );
  const failedJobs = ingestionJobs.filter(
    (j) => j.status === "failed"
      && j.error_message !== "No content could be extracted",
  );

  const canvasSessionErrors = failedJobs.filter(isCanvasSessionError);
  const otherFailedJobs = failedJobs.filter((j) => !isCanvasSessionError(j));

  const avgProgress =
    activeJobs.length > 0
      ? Math.round(
          activeJobs.reduce((sum, j) => sum + (j.progress_percent || 0), 0) /
            activeJobs.length,
        )
      : 0;

  const primaryJob = activeJobs[0];
  const activePhaseRank = primaryJob ? (PHASE_RANK[primaryJob.status] ?? 0) : 0;
  const embeddingDetail = primaryJob
    ? describeEmbeddingStatus(primaryJob.embedding_status, t)
    : null;

  const refreshJobs = useCallback(() => {
    void fetchIngestionJobs(courseId);
  }, [courseId, fetchIngestionJobs]);

  useEffect(() => {
    if (activeJobs.length > 0) {
      if (!intervalRef.current) {
        intervalRef.current = setInterval(refreshJobs, 3000);
      }
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [activeJobs.length, refreshJobs]);

  useEffect(() => {
    if (prevActiveCountRef.current > 0 && activeJobs.length === 0) {
      void fetchContentTree(courseId);
      onIngestionComplete?.();
    }
    prevActiveCountRef.current = activeJobs.length;
  }, [activeJobs.length, courseId, fetchContentTree, onIngestionComplete]);

  // Completed jobs may finish before the first content-tree fetch; reload when tree is still empty.
  useEffect(() => {
    const completedWithNodes = ingestionJobs.some(
      (j) => j.status === "completed" && (j.nodes_created ?? 0) > 0,
    );
    if (completedWithNodes && ingestionJobs.length > 0) {
      void fetchContentTree(courseId);
    }
  }, [courseId, fetchContentTree, ingestionJobs]);

  const recentFailedJobs = otherFailedJobs.slice(0, 3);
  const showCanvasAlert = canvasSessionErrors.length > 0 && !canvasAlertDismissed;

  if (activeJobs.length === 0 && recentFailedJobs.length === 0 && !showCanvasAlert) {
    return null;
  }

  const canvasDomain = canvasSessionErrors.length > 0
    ? extractCanvasDomain(canvasSessionErrors[0].error_message ?? "")
    : null;
  const canvasLoginUrl = canvasDomain ? `https://${canvasDomain}/login` : null;

  return (
    <div className="grid gap-3" role="status" aria-live="polite">
      {showCanvasAlert && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300/60 bg-amber-50/80 px-4 py-3 text-amber-950 card-shadow"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{t("ingestion.canvasExpiredTitle")}</p>
              <p className="text-sm text-amber-900/85">{t("ingestion.canvasExpiredDesc")}</p>
              {canvasLoginUrl && (
                <a
                  href={canvasLoginUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-amber-700"
                >
                  <ExternalLink className="size-3" />
                  {t("ingestion.canvasRelogin")}
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCanvasAlertDismissed(true)}
              className="mt-0.5 shrink-0 text-amber-600 hover:text-amber-900 transition-colors"
              aria-label={t("ingestion.dismissAlert")}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {(activeJobs.length > 0 || recentFailedJobs.length > 0) && (
        <div className="rounded-2xl border border-blue-200/60 bg-blue-50/70 px-4 py-3 text-sm card-shadow space-y-3">
          {activeJobs.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="size-4 shrink-0 animate-spin text-blue-600" />
                  <span className="font-medium text-blue-950 truncate">
                    {tf("ingestion.processing", { count: activeJobs.length })}
                  </span>
                </div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-blue-800">
                  {avgProgress}%
                </span>
              </div>

              <div>
                <div
                  role="progressbar"
                  aria-label={t("ingestion.overallProgress")}
                  aria-valuenow={avgProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2.5 w-full overflow-hidden rounded-full bg-blue-200/80"
                >
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-700 ease-out"
                    style={{ width: `${avgProgress}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PHASE_STEPS.map((step, index) => {
                  const isDone = index < activePhaseRank;
                  const isActive = index === activePhaseRank;
                  return (
                    <span
                      key={step.key}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        isDone && "bg-blue-600/15 text-blue-800",
                        isActive && "bg-blue-600 text-white",
                        !isDone && !isActive && "bg-blue-100/80 text-blue-700/60",
                      )}
                    >
                      {t(step.labelKey)}
                    </span>
                  );
                })}
              </div>

              {embeddingDetail && (
                <p className="text-xs text-blue-800/90">{embeddingDetail}</p>
              )}

              <p className="text-[11px] text-blue-700/70">{t("ingestion.durationNote")}</p>
            </>
          )}

          {activeJobs.length > 0 && activeJobs.length <= 3 && (
            <div className="space-y-2 border-t border-blue-200/60 pt-2">
              {activeJobs.map((job) => (
                <div key={job.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-blue-900/90">
                    <span className="truncate font-medium">{job.filename}</span>
                    <span className="shrink-0 tabular-nums">{job.progress_percent ?? 0}%</span>
                  </div>
                  <p className="text-xs text-blue-800/80">
                    {describeIngestionJobPhase(job, t)}
                    {(job.nodes_created ?? 0) > 0 && (
                      <> · {tf("ingestion.nodesCreated", { count: job.nodes_created ?? 0 })}</>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}

          {activeJobs.length === 0 && recentFailedJobs.length > 0 && (
            <div className="space-y-1" role="alert">
              {recentFailedJobs.map((job) => (
                <div key={job.id} className="flex items-center gap-2 text-red-800">
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span className="truncate">
                    {job.filename}: {job.error_message || t("ingestion.phase.failed")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
