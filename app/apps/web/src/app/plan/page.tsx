"use client";

import { useMemo } from "react";
import { RuntimeAlert } from "@/components/shared/runtime-alert";
import { TabbedSection, type TabDef } from "@/components/sections/tabbed-section";
import { DashboardShell } from "../_components/dashboard-shell";
import {
  OverviewStats,
  UpcomingDeadlinesSection,
  PendingApprovalsSection,
  AgentInsightsSection,
} from "../_components/dashboard-sections";
import { GlobalCalendarView } from "../_components/global-calendar-view";
import { usePlanHubData, type GoalWithCourse } from "../_hooks/use-plan-hub-data";
import { getDashboardNowMs } from "../_components/dashboard-utils";

type PlanHubTab = "todos" | "calendar" | "goals";

function GlobalGoalsList({
  goals,
  onNavigate,
  t,
}: {
  goals: GoalWithCourse[];
  onNavigate: (path: string) => void;
  t: (key: string) => string;
}) {
  if (goals.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("planHub.goals.empty")}</p>;
  }

  return (
    <div className="space-y-2">
      {goals.map((goal) => (
        <button
          key={goal.id}
          type="button"
          onClick={() => goal.course_id && onNavigate(`/course/${goal.course_id}/plan`)}
          className="w-full flex items-start gap-3 rounded-xl bg-muted/30 p-3.5 text-left hover:bg-muted/50 transition-colors"
        >
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{goal.title}</p>
            {goal.objective ? (
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{goal.objective}</p>
            ) : null}
            <p className="text-[11px] text-muted-foreground mt-1">{goal.courseName}</p>
          </div>
          {goal.target_date ? (
            <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
              {new Date(goal.target_date).toLocaleDateString()}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export default function PlanHubPage() {
  const {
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
  } = usePlanHubData();

  const navigate = (path: string) => router.push(path);

  const getDeadlineLabel = (daysUntil: number): string => {
    if (daysUntil <= 0) return t("home.deadline.overdue");
    if (daysUntil === 1) return t("home.deadline.tomorrow");
    return tf("home.deadline.inDays", { days: daysUntil });
  };

  const tabs: TabDef<PlanHubTab>[] = useMemo(
    () => [
      { id: "todos", label: t("planHub.tab.todos"), testId: "plan-tab-todos" },
      { id: "calendar", label: t("planHub.tab.calendar"), testId: "plan-tab-calendar" },
      { id: "goals", label: t("planHub.tab.goals"), testId: "plan-tab-goals" },
    ],
    [t],
  );

  return (
    <DashboardShell health={health} t={t} onNavigate={navigate}>
      <RuntimeAlert health={health} />

      {error && (
        <div className="rounded-2xl bg-destructive/5 px-5 py-4 text-sm text-destructive card-shadow">
          {t("dashboard.loadErrorPrefix")}: {error}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("planHub.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("planHub.subtitle")}</p>
      </div>

      {courses.length > 0 && (
        <OverviewStats
          totalActiveGoals={totalActiveGoals}
          totalPendingApprovals={totalPendingApprovals}
          totalRunningTasks={totalRunningTasks}
          t={t}
        />
      )}

      <div className="rounded-2xl bg-card card-shadow overflow-hidden min-h-[420px]">
        <TabbedSection tabs={tabs} defaultTab="todos" testId="plan-hub-section">
          {(activeTab) => (
            <div className="p-4 md:p-5">
              {activeTab === "todos" ? (
                <div className="space-y-6">
                  <AgentInsightsSection
                    notifications={notifications}
                    onNavigate={navigate}
                    t={t}
                  />
                  <PendingApprovalsSection
                    pendingTasks={pendingTasks}
                    actingTasks={actingTasks}
                    onActOnTask={(id, action) => void actOnTask(id, action)}
                    t={t}
                    tf={tf}
                  />
                </div>
              ) : null}

              {activeTab === "calendar" ? (
                <GlobalCalendarView goals={activeGoals} onNavigate={navigate} />
              ) : null}

              {activeTab === "goals" ? (
                <div className="space-y-6">
                  <UpcomingDeadlinesSection
                    upcomingDeadlines={upcomingDeadlines}
                    getDeadlineLabel={getDeadlineLabel}
                    onNavigate={navigate}
                    t={t}
                  />
                  <section>
                    <h2 className="text-sm font-semibold text-foreground mb-3">
                      {t("planHub.goals.allActive")}
                    </h2>
                    <GlobalGoalsList goals={activeGoals} onNavigate={navigate} t={t} />
                  </section>
                </div>
              ) : null}
            </div>
          )}
        </TabbedSection>
      </div>

      {!loading && courses.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("planHub.emptyCourses")}</p>
      )}
    </DashboardShell>
  );
}
