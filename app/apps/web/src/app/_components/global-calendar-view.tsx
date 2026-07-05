"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n-context";
import type { GoalWithCourse } from "../_hooks/use-plan-hub-data";

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

interface GlobalCalendarViewProps {
  goals: GoalWithCourse[];
  onNavigate: (path: string) => void;
}

export function GlobalCalendarView({ goals, onNavigate }: GlobalCalendarViewProps) {
  const t = useT();
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const { year, month } = currentMonth;
  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

  const dateGoals = useMemo(() => {
    const map = new Map<string, GoalWithCourse[]>();
    for (const goal of goals) {
      if (!goal.target_date) continue;
      const d = new Date(goal.target_date);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const existing = map.get(key) ?? [];
      existing.push(goal);
      map.set(key, existing);
    }
    return map;
  }, [goals]);

  const prevMonth = () => {
    setSelectedDay(null);
    setCurrentMonth((prev) => {
      if (prev.month === 0) return { year: prev.year - 1, month: 11 };
      return { ...prev, month: prev.month - 1 };
    });
  };

  const nextMonth = () => {
    setSelectedDay(null);
    setCurrentMonth((prev) => {
      if (prev.month === 11) return { year: prev.year + 1, month: 0 };
      return { ...prev, month: prev.month + 1 };
    });
  };

  const cells: Array<{ day: number | null; goals: GoalWithCourse[]; isToday: boolean }> = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push({ day: null, goals: [], isToday: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${month}-${d}`;
    cells.push({
      day: d,
      goals: dateGoals.get(key) ?? [],
      isToday: isCurrentMonth && today.getDate() === d,
    });
  }

  const selectedGoals =
    selectedDay != null ? (dateGoals.get(`${year}-${month}-${selectedDay}`) ?? []) : [];

  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-4" data-testid="global-calendar">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={prevMonth}
          className="rounded-lg p-1.5 hover:bg-muted/60 transition-colors"
          aria-label={t("planHub.calendar.prevMonth")}
        >
          <ChevronLeft className="size-4" />
        </button>
        <h3 className="text-sm font-semibold text-foreground">{monthLabel}</h3>
        <button
          type="button"
          onClick={nextMonth}
          className="rounded-lg p-1.5 hover:bg-muted/60 transition-colors"
          aria-label={t("planHub.calendar.nextMonth")}
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted-foreground">
        {(t("planHub.calendar.weekdays") as string).split(",").map((label) => (
          <div key={label}>{label.trim()}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, index) => {
          if (cell.day == null) {
            return <div key={`empty-${index}`} className="aspect-square" />;
          }
          const hasGoals = cell.goals.length > 0;
          const isSelected = selectedDay === cell.day;
          return (
            <button
              key={cell.day}
              type="button"
              onClick={() => setSelectedDay(cell.day)}
              className={`aspect-square rounded-xl text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isSelected
                  ? "bg-brand text-brand-foreground"
                  : cell.isToday
                    ? "ring-1 ring-brand/40 bg-brand-muted text-brand"
                    : hasGoals
                      ? "bg-muted/50 hover:bg-muted"
                      : "hover:bg-muted/30 text-muted-foreground"
              }`}
            >
              <span className="font-medium">{cell.day}</span>
              {hasGoals ? (
                <span className={`size-1 rounded-full ${isSelected ? "bg-brand-foreground" : "bg-brand"}`} />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl bg-muted/30 p-3 min-h-[80px]">
        {selectedDay == null ? (
          <p className="text-xs text-muted-foreground">{t("planHub.calendar.selectDay")}</p>
        ) : selectedGoals.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("planHub.calendar.noGoals")}</p>
        ) : (
          <ul className="space-y-2">
            {selectedGoals.map((goal) => (
              <li key={goal.id}>
                <button
                  type="button"
                  onClick={() => goal.course_id && onNavigate(`/course/${goal.course_id}/plan`)}
                  className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-muted/50 transition-colors"
                >
                  <p className="text-sm font-medium text-foreground">{goal.title}</p>
                  <p className="text-[11px] text-muted-foreground">{goal.courseName}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
