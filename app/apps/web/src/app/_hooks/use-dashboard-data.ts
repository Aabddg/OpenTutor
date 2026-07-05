"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCourseStore } from "@/store/course";
import {
  getHealthStatus,
  getCourseProgress,
  getKnowledgeGraph,
  getReviewSession,
  getChatGapStats,
  listAgentTasks,
  approveAgentTask,
  rejectAgentTask,
  logAgentDecision,
  markTaskNotificationsRead,
  listNotifications,
  getLearningOverview,
  type HealthStatus,
  type AppNotification,
  type LearningOverview,
  listStudyGoals,
  type StudyGoal,
} from "@/lib/api";
import { ttlCache } from "@/lib/cache";
import { runWithConcurrency, retryOnRateLimit } from "@/lib/async-utils";
import { syncCourseSpaceLayout } from "@/lib/block-system/layout-sync";
import { useT, useTF } from "@/lib/i18n-context";
import { buildLayoutFromMode } from "@/lib/block-system/templates";
import { initStudyNotifications } from "@/lib/study-notifications";
import {
  getCourseMode,
  isModeRecommendationSnoozed,
  snoozeModeRecommendation,
  normalizeConceptLabel,
  type ReviewSummary,
  type PendingTaskSummary,
  type KnowledgeDensitySummary,
  type ModeRecommendation,
} from "../_components/dashboard-utils";
import {
  buildGoalDeadlineSnapshots,
  evaluateModeSuggestion,
} from "../_components/mode-recommendations";

export function useDashboardData() {
  const router = useRouter();
  const t = useT();
  const tf = useTF();
  const { courses, loading, error } = useCourseStore();

  const [health, setHealth] = useState<HealthStatus | null>(
    () => ttlCache.get<HealthStatus>("dash:health") ?? null,
  );
  const [reviewSummaries, setReviewSummaries] = useState<ReviewSummary[]>([]);
  const [pendingTasks, setPendingTasks] = useState<PendingTaskSummary[]>([]);
  const [actingTasks, setActingTasks] = useState<Set<string>>(new Set());
  const [modeRecommendations, setModeRecommendations] = useState<ModeRecommendation[]>([]);
  const [actingModeCourses, setActingModeCourses] = useState<Set<string>>(new Set());
  const [upcomingDeadlines, setUpcomingDeadlines] = useState<Array<StudyGoal & { courseName: string }>>([]);
  const [dailyDigest, setDailyDigest] = useState<AppNotification | null>(null);
  const [knowledgeDensity, setKnowledgeDensity] = useState<KnowledgeDensitySummary | null>(null);
  const [masteryOverview, setMasteryOverview] = useState<LearningOverview | null>(null);

  const totalActiveGoals = courses.reduce((sum, c) => sum + (c.active_goal_count ?? 0), 0);
  const totalPendingApprovals = courses.reduce((sum, c) => sum + (c.pending_approval_count ?? 0), 0);
  const totalRunningTasks = courses.reduce((sum, c) => sum + (c.pending_task_count ?? 0), 0);
  const totalUrgentReviews = reviewSummaries.reduce(
    (s, r) => s + r.overdueCount + r.urgentCount + r.chatGapDueCount,
    0,
  );

  // Onboarding redirect (only after initial fetch completes)
  const [fetchTriggered, setFetchTriggered] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!fetchTriggered || loading) return; // wait for initial fetch to complete

    // If courses exist, mark onboarded and skip setup
    if (courses.length > 0) {
      try { window.localStorage.setItem("opentutor_onboarded", "true"); } catch { /* quota */ }
      return;
    }

    // No courses after fetch — check onboarded flag
    const onboarded = window.localStorage.getItem("opentutor_onboarded");
    if (!onboarded) {
      router.replace("/setup");
    }
  }, [router, courses, loading, fetchTriggered]);

  // Load courses and health + init study notifications
  useEffect(() => {
    useCourseStore.getState().fetchCourses().then(() => setFetchTriggered(true));
    const refreshHealth = () =>
      getHealthStatus()
        .then((d) => { ttlCache.set("dash:health", d, 30_000); setHealth(d); })
        .catch((e) => console.error("[Dashboard] health check failed:", e));
    refreshHealth();
    const id = setInterval(refreshHealth, 30_000);
    const cleanupNotif = initStudyNotifications();
    return () => { clearInterval(id); cleanupNotif(); };
  }, []);

  // Batched course-scoped dashboard data (limits parallel API burst → avoids 429)
  useEffect(() => {
    if (courses.length === 0) {
      setReviewSummaries([]);
      setPendingTasks([]);
      setUpcomingDeadlines([]);
      setModeRecommendations([]);
      setKnowledgeDensity(null);
      return;
    }

    let cancelled = false;
    const courseIdsKey = courses.map((c) => c.id).sort().join("|");
    const bundleCacheKey = `dash:bundle:${courseIdsKey}`;

    const cachedBundle = ttlCache.get<{
      reviewSummaries: ReviewSummary[];
      pendingTasks: PendingTaskSummary[];
      upcomingDeadlines: Array<StudyGoal & { courseName: string }>;
      modeRecommendations: ModeRecommendation[];
      knowledgeDensity: KnowledgeDensitySummary | null;
    }>(bundleCacheKey);
    if (cachedBundle) {
      setReviewSummaries(cachedBundle.reviewSummaries);
      setPendingTasks(cachedBundle.pendingTasks);
      setUpcomingDeadlines(cachedBundle.upcomingDeadlines);
      setModeRecommendations(cachedBundle.modeRecommendations);
      setKnowledgeDensity(cachedBundle.knowledgeDensity);
      return;
    }

    const loadDashboardBundle = async () => {
      const pending: PendingTaskSummary[] = [];
      const reviewAcc: ReviewSummary[] = [];
      const deadlineItems: Array<StudyGoal & { courseName: string }> = [];
      const modeRecs: ModeRecommendation[] = [];

      await runWithConcurrency(courses, 2, async (course) => {
        if (cancelled) return;

        const gapStats = await retryOnRateLimit(
          () => getChatGapStats(course.id),
          { maxAttempts: 3 },
        ).catch(() => ({ due_count: 0, total_active: 0, mastered: 0, pending: 0 }));

        const session = await retryOnRateLimit(
          () => getReviewSession(course.id, 50),
          { maxAttempts: 3 },
        ).catch(() => ({ items: [] as import("@/lib/api").ReviewItem[] }));

        const items = session?.items ?? [];
        const overdue = items.filter((i) => i.urgency === "overdue").length;
        const urgent = items.filter((i) => i.urgency === "urgent").length;
        const chatDue = gapStats.due_count ?? 0;
        if (overdue > 0 || urgent > 0 || chatDue > 0) {
          reviewAcc.push({
            courseId: course.id,
            courseName: course.name,
            overdueCount: overdue,
            urgentCount: urgent,
            chatGapDueCount: chatDue,
            totalCount: items.length + chatDue,
          });
        }

        const tasks = await retryOnRateLimit(
          () => listAgentTasks(course.id),
          { maxAttempts: 3 },
        ).catch(() => []);
        tasks
          .filter((task) => task.status === "pending_approval")
          .forEach((task) => pending.push({ ...task, courseName: course.name }));

        const goals = await retryOnRateLimit(
          () => listStudyGoals(course.id, "active"),
          { maxAttempts: 3 },
        ).catch(() => [] as StudyGoal[]);

        const deadlines = buildGoalDeadlineSnapshots(goals);
        for (const deadline of deadlines) {
          if (deadline.daysLeft >= -1 && deadline.daysLeft <= 30) {
            deadlineItems.push({ ...deadline.goal, courseName: course.name });
          }
        }

        const currentMode = getCourseMode(course);
        if (currentMode && (currentMode === "course_following" || currentMode === "self_paced")) {
          const progress = await retryOnRateLimit(
            () => getCourseProgress(course.id),
            { maxAttempts: 3 },
          ).catch(() => null);
          const suggestion = evaluateModeSuggestion({
            currentMode,
            deadlines,
            progress,
            t,
            tf,
          });
          if (
            suggestion &&
            !isModeRecommendationSnoozed(course.id, suggestion.recommendationKey)
          ) {
            modeRecs.push({
              courseId: course.id,
              courseName: course.name,
              currentMode,
              ...suggestion,
            });
          }
        } else if (currentMode) {
          const suggestion = evaluateModeSuggestion({
            currentMode,
            deadlines,
            progress: null,
            t,
            tf,
          });
          if (
            suggestion &&
            !isModeRecommendationSnoozed(course.id, suggestion.recommendationKey)
          ) {
            modeRecs.push({
              courseId: course.id,
              courseName: course.name,
              currentMode,
              ...suggestion,
            });
          }
        }
      });

      let density: KnowledgeDensitySummary | null = null;
      if (courses.length >= 2 && !cancelled) {
        const conceptFreq = new Map<string, { count: number; display: string }>();
        await runWithConcurrency(courses, 2, async (course) => {
          const graph = await retryOnRateLimit(
            () => getKnowledgeGraph(course.id),
            { maxAttempts: 2 },
          ).catch(() => null);
          if (!graph?.nodes) return;
          const seenInCourse = new Set<string>();
          for (const node of graph.nodes) {
            const normalized = normalizeConceptLabel(node.label ?? "");
            if (!normalized || seenInCourse.has(normalized)) continue;
            seenInCourse.add(normalized);
            const prev = conceptFreq.get(normalized);
            conceptFreq.set(normalized, {
              count: (prev?.count ?? 0) + 1,
              display: prev?.display ?? node.label,
            });
          }
        });
        const allConcepts = [...conceptFreq.values()];
        const shared = allConcepts.filter((v) => v.count >= 2);
        const totalConcepts = allConcepts.length;
        const sharedConcepts = shared.length;
        density = {
          totalConcepts,
          sharedConcepts,
          densityPct: totalConcepts > 0 ? Math.round((sharedConcepts / totalConcepts) * 100) : 0,
          topSharedConcepts: [...shared]
            .sort((a, b) => b.count - a.count)
            .slice(0, 6)
            .map((v) => v.display),
        };
      }

      if (cancelled) return;

      pending.sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      );
      reviewAcc.sort((a, b) => b.overdueCount - a.overdueCount);
      deadlineItems.sort(
        (a, b) => new Date(a.target_date!).getTime() - new Date(b.target_date!).getTime(),
      );

      const nextPending = pending.slice(0, 8);
      const nextDeadlines = deadlineItems.slice(0, 10);
      const nextModeRecs = modeRecs.slice(0, 6);

      setReviewSummaries(reviewAcc);
      setPendingTasks(nextPending);
      setUpcomingDeadlines(nextDeadlines);
      setModeRecommendations(nextModeRecs);
      setKnowledgeDensity(density);

      ttlCache.set(
        bundleCacheKey,
        {
          reviewSummaries: reviewAcc,
          pendingTasks: nextPending,
          upcomingDeadlines: nextDeadlines,
          modeRecommendations: nextModeRecs,
          knowledgeDensity: density,
        },
        60_000,
      );
    };

    void loadDashboardBundle();
    return () => {
      cancelled = true;
    };
  }, [courses, t, tf]);

  // Notifications (single request)
  useEffect(() => {
    listNotifications({ unreadOnly: false, limit: 20 })
      .then((res) => {
        const all = res?.notifications ?? [];
        const digest = all.find((n) => n.category === "daily_brief");
        if (digest) setDailyDigest(digest);
      })
      .catch((e) => console.error("[Dashboard] notifications fetch failed:", e));
  }, []);

  // Mastery overview (deferred, low priority)
  useEffect(() => {
    if (courses.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void retryOnRateLimit(() => getLearningOverview())
        .then((data) => { if (!cancelled) setMasteryOverview(data); })
        .catch(() => undefined);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [courses.length]);

  // Action handlers
  const actOnTask = async (taskId: string, action: "approve" | "reject") => {
    setActingTasks((prev) => new Set(prev).add(taskId));
    try {
      if (action === "approve") await approveAgentTask(taskId);
      else await rejectAgentTask(taskId);
      await markTaskNotificationsRead(taskId).catch(() => undefined);
      setPendingTasks((prev) => prev.filter((task) => task.id !== taskId));
    } catch (e) { console.warn("[Dashboard] task action failed:", e); } finally {
      setActingTasks((prev) => { const next = new Set(prev); next.delete(taskId); return next; });
    }
  };

  const applyModeRecommendation = async (item: ModeRecommendation) => {
    setActingModeCourses((prev) => new Set(prev).add(item.courseId));
    try {
      const layout = buildLayoutFromMode(item.suggestedMode);
      await syncCourseSpaceLayout(item.courseId, layout);
      await logAgentDecision({
        course_id: item.courseId, action: "apply_mode_recommendation",
        title: `${t("home.modeRecommendations.apply")} · ${item.courseName}`, reason: item.reason,
        decision_type: "mode_suggestion", source: "home_command_center", top_signal_type: "manual_override",
        metadata_json: { recommendation_key: item.recommendationKey, current_mode: item.currentMode, suggested_mode: item.suggestedMode, signals: item.signals },
      }).catch(() => undefined);
      setModeRecommendations((prev) => prev.filter((rec) => rec.courseId !== item.courseId));
    } catch (e) { console.warn("[Dashboard] mode recommendation apply failed:", e); } finally {
      setActingModeCourses((prev) => { const next = new Set(prev); next.delete(item.courseId); return next; });
    }
  };

  const dismissModeRecommendation = (item: ModeRecommendation) => {
    snoozeModeRecommendation(item.courseId, item.recommendationKey);
    void logAgentDecision({
      course_id: item.courseId, action: "snooze_mode_recommendation",
      title: `${t("home.modeRecommendations.snooze")} · ${item.courseName}`, reason: item.reason,
      decision_type: "mode_suggestion", source: "home_command_center", top_signal_type: "manual_override",
      metadata_json: { recommendation_key: item.recommendationKey, current_mode: item.currentMode, suggested_mode: item.suggestedMode, signals: item.signals },
    }).catch(() => undefined);
    setModeRecommendations((prev) =>
      prev.filter((rec) => !(rec.courseId === item.courseId && rec.recommendationKey === item.recommendationKey)),
    );
  };

  return {
    router, t, tf, courses, loading, error, health,
    reviewSummaries, pendingTasks, actingTasks,
    modeRecommendations, actingModeCourses, upcomingDeadlines,
    dailyDigest, knowledgeDensity, masteryOverview,
    totalActiveGoals, totalPendingApprovals, totalRunningTasks, totalUrgentReviews,
    actOnTask, applyModeRecommendation, dismissModeRecommendation,
  };
}
