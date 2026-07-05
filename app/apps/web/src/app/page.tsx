"use client";



import { RuntimeAlert } from "@/components/shared/runtime-alert";

import { useDashboardData } from "./_hooks/use-dashboard-data";

import { CourseCardsSkeleton } from "./_components/dash-section";

import { LearningRhythm } from "./_components/digest-fallback";

import { DashboardShell } from "./_components/dashboard-shell";

import {

  TodayDigestSection,

  UrgentReviewsSection,

  KnowledgeDensitySection,

  ModeRecommendationsSection,

  MasteryOverviewSection,

} from "./_components/dashboard-sections";

import { DashboardEmptyState } from "./_components/dashboard-spaces";



export default function DashboardPage() {

  const {

    router, t, tf, courses, loading, error, health,

    reviewSummaries,

    modeRecommendations, actingModeCourses, upcomingDeadlines,

    dailyDigest, knowledgeDensity, masteryOverview,

    totalUrgentReviews,

    applyModeRecommendation, dismissModeRecommendation,

  } = useDashboardData();



  const navigate = (path: string) => router.push(path);



  return (

    <DashboardShell health={health} t={t} onNavigate={navigate}>

      <RuntimeAlert health={health} />



      {error && (

        <div className="rounded-2xl bg-destructive/5 px-5 py-4 text-sm text-destructive card-shadow">

          {t("dashboard.loadErrorPrefix")}:{" "}
          {/rate limit/i.test(error) ? t("dashboard.rateLimitError") : error}

        </div>

      )}



      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">

        <div className="flex flex-col gap-1.5">

          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("dashboard.title")}</h1>

          <p className="text-sm text-muted-foreground">{t("dashboard.subtitle")}</p>

        </div>

        <button

          type="button"

          onClick={() => router.push("/new")}

          className="h-10 px-6 bg-brand text-brand-foreground rounded-full text-sm font-medium hover:opacity-90 transition-all hover:shadow-md shrink-0 self-start sm:self-auto"

        >

          + {t("dashboard.create")}

        </button>

      </div>



      {courses.length > 0 && <LearningRhythm t={t} />}

      {courses.length > 1 && <MasteryOverviewSection masteryOverview={masteryOverview} onNavigate={navigate} />}



      {courses.length > 0 && (

        <TodayDigestSection

          courses={courses}

          dailyDigest={dailyDigest}

          reviewSummaries={reviewSummaries}

          upcomingDeadlines={upcomingDeadlines}

          t={t}

          tf={tf}

        />

      )}



      {courses.length > 0 && (

        <UrgentReviewsSection

          reviewSummaries={reviewSummaries}

          totalUrgentReviews={totalUrgentReviews}

          onNavigate={navigate}

          t={t}

          tf={tf}

        />

      )}



      {courses.length > 1 && <KnowledgeDensitySection knowledgeDensity={knowledgeDensity} t={t} />}



      {courses.length > 0 && (

        <ModeRecommendationsSection

          modeRecommendations={modeRecommendations}

          actingModeCourses={actingModeCourses}

          onApply={(item) => void applyModeRecommendation(item)}

          onDismiss={dismissModeRecommendation}

          onNavigate={navigate}

          t={t}

        />

      )}



      {loading && <CourseCardsSkeleton />}

      {!loading && courses.length === 0 && (

        <DashboardEmptyState onNavigate={navigate} t={t} />

      )}

    </DashboardShell>

  );

}


