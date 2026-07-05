"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCourseStore } from "@/store/course";
import {
  approveAgentTask,
  getHealthStatus,
  listAgentTasks,
  listStudyGoals,
  listNotifications,
  markTaskNotificationsRead,
  rejectAgentTask,
  type HealthStatus,
  type AppNotification,
  type StudyGoal,
} from "@/lib/api";
import { ttlCache } from "@/lib/cache";
import { useT, useTF } from "@/lib/i18n-context";
import {
  type PendingTaskSummary,
} from "../_components/dashboard-utils";
import { buildGoalDeadlineSnapshots } from "../_components/mode-recommendations";

export type GoalWithCourse = StudyGoal & { courseName: string };

export function usePlanHubData() {
  const router = useRouter();
  const t = useT();
  const tf = useTF();
  const { courses, loading, error, fetchCourses } = useCourseStore();

  const [health, setHealth] = useState<HealthStatus | null>(
    () => ttlCache.get<HealthStatus>("dash:health") ?? null,
  );
  const [pendingTasks, setPendingTasks] = useState<PendingTaskSummary[]>([]);
  const [actingTasks, setActingTasks] = useState<Set<string>>(new Set());
  const [upcomingDeadlines, setUpcomingDeadlines] = useState<GoalWithCourse[]>([]);
  const [activeGoals, setActiveGoals] = useState<GoalWithCourse[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const totalActiveGoals = courses.reduce((sum, c) => sum + (c.active_goal_count ?? 0), 0);
  const totalPendingApprovals = courses.reduce((sum, c) => sum + (c.pending_approval_count ?? 0), 0);
  const totalRunningTasks = courses.reduce((sum, c) => sum + (c.pending_task_count ?? 0), 0);

  useEffect(() => {
    void fetchCourses();
    getHealthStatus()
      .then((data) => {
        ttlCache.set("dash:health", data, 30_000);
        setHealth(data);
      })
      .catch((err) => console.error("[PlanHub] health check failed:", err));
  }, [fetchCourses]);

  useEffect(() => {
    listNotifications({ unreadOnly: false, limit: 20 })
      .then((res) => {
        const all = res?.notifications ?? [];
        setNotifications(all.filter((n) => !n.read).slice(0, 5));
      })
      .catch((e) => console.error("[PlanHub] notifications fetch failed:", e));
  }, []);

  useEffect(() => {
    if (courses.length === 0) {
      setPendingTasks([]);
      setUpcomingDeadlines([]);
      setActiveGoals([]);
      return;
    }

    let cancelled = false;

    const load = async () => {
      const pending: PendingTaskSummary[] = [];
      const deadlineItems: GoalWithCourse[] = [];
      const goalsList: GoalWithCourse[] = [];

      await Promise.all(
        courses.map(async (course) => {
          try {
            const tasks = await listAgentTasks(course.id);
            tasks
              .filter((task) => task.status === "pending_approval")
              .forEach((task) => pending.push({ ...task, courseName: course.name }));
          } catch (e) {
            console.warn("[PlanHub] tasks fetch failed for course %s:", course.id, e);
          }

          try {
            const goals = await listStudyGoals(course.id, "active");
            for (const goal of goals) {
              goalsList.push({ ...goal, courseName: course.name });
            }
            const deadlines = buildGoalDeadlineSnapshots(goals);
            for (const deadline of deadlines) {
              if (deadline.daysLeft >= -1 && deadline.daysLeft <= 30) {
                deadlineItems.push({ ...deadline.goal, courseName: course.name });
              }
            }
          } catch (e) {
            console.warn("[PlanHub] goals fetch failed for course %s:", course.id, e);
          }
        }),
      );

      if (cancelled) return;

      pending.sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
      setPendingTasks(pending);
      deadlineItems.sort((a, b) => new Date(a.target_date!).getTime() - new Date(b.target_date!).getTime());
      setUpcomingDeadlines(deadlineItems);
      goalsList.sort((a, b) => {
        const aTime = a.target_date ? new Date(a.target_date).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.target_date ? new Date(b.target_date).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      });
      setActiveGoals(goalsList);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [courses]);

  const actOnTask = async (taskId: string, action: "approve" | "reject") => {
    setActingTasks((prev) => new Set(prev).add(taskId));
    try {
      if (action === "approve") await approveAgentTask(taskId);
      else await rejectAgentTask(taskId);
      await markTaskNotificationsRead(taskId).catch(() => undefined);
      setPendingTasks((prev) => prev.filter((task) => task.id !== taskId));
    } catch (e) {
      console.warn("[PlanHub] task action failed:", e);
    } finally {
      setActingTasks((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  };

  return {
    router,
    t,
    tf,
    courses,
    loading,
    error,
    health,
    pendingTasks,
    actingTasks,
    upcomingDeadlines,
    activeGoals,
    totalActiveGoals,
    totalPendingApprovals,
    totalRunningTasks,
    actOnTask,
    notifications,
  };
}
