"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useT } from "@/lib/i18n-context";
import { getHealthStatus, type HealthStatus } from "@/lib/api";
import { useCourseStore } from "@/store/course";
import { ttlCache } from "@/lib/cache";
import { RuntimeAlert } from "@/components/shared/runtime-alert";
import { DashboardShell } from "../_components/dashboard-shell";
import { CourseCardsSkeleton } from "../_components/dash-section";
import { CourseSpacesGrid, DashboardEmptyState } from "../_components/dashboard-spaces";

export default function SpacesPage() {
  const router = useRouter();
  const t = useT();
  const { locale } = useLocale();
  const { courses, loading, error, fetchCourses } = useCourseStore();
  const [health, setHealth] = useState<HealthStatus | null>(
    () => ttlCache.get<HealthStatus>("dash:health") ?? null,
  );

  useEffect(() => {
    void fetchCourses();
    getHealthStatus()
      .then((data) => {
        ttlCache.set("dash:health", data, 30_000);
        setHealth(data);
      })
      .catch((err) => console.error("[Spaces] health check failed:", err));
  }, [fetchCourses]);

  const navigate = (path: string) => router.push(path);

  return (
    <DashboardShell health={health} t={t} onNavigate={navigate}>
      <RuntimeAlert health={health} />

      {error && (
        <div className="rounded-2xl bg-destructive/5 px-5 py-4 text-sm text-destructive card-shadow">
          {t("dashboard.loadErrorPrefix")}: {error}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("home.yourSpaces")}</h1>
          <p className="text-sm text-muted-foreground">{t("spaces.subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/new")}
          className="h-10 px-6 bg-brand text-brand-foreground rounded-full text-sm font-medium hover:opacity-90 transition-all hover:shadow-md shrink-0 self-start sm:self-auto"
        >
          + {t("dashboard.create")}
        </button>
      </div>

      {loading && <CourseCardsSkeleton />}
      {!loading && courses.length > 0 && (
        <CourseSpacesGrid courses={courses} locale={locale} onNavigate={navigate} t={t} />
      )}
      {!loading && courses.length === 0 && (
        <DashboardEmptyState onNavigate={navigate} t={t} />
      )}
    </DashboardShell>
  );
}
