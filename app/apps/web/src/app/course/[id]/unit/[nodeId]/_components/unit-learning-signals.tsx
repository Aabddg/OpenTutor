"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { ReviewItem, WrongAnswer } from "@/lib/api";
import type {
  ErrorPatternSummary,
  MasterySummary,
  ErrorTrendSummary,
  DifficultyRecommendation,
} from "./unit-utils";
import { ErrorPatternSection } from "./error-analysis";
import { MasteryTimeline, NextActionsSection } from "./mastery-timeline";
import { cn } from "@/lib/utils";

type TranslateFn = (key: string) => string;
type TranslateFormattedFn = (key: string, vars?: Record<string, string | number | null | undefined>) => string;

interface UnitLearningSignalsProps {
  courseId: string;
  nodeId: string;
  wrongAnswers: WrongAnswer[];
  errorPatterns: ErrorPatternSummary;
  reviewItems: ReviewItem[];
  masterySummary: MasterySummary;
  errorTrend: ErrorTrendSummary;
  difficultyRec: DifficultyRecommendation;
  quizModeHint: string;
  aiActionsEnabled: boolean;
  generatingFocusedQuiz: boolean;
  loadingSignals: boolean;
  onGenerateFocusedQuiz: () => void;
  onNavigate: (path: string) => void;
  t: TranslateFn;
  tf: TranslateFormattedFn;
}

export function UnitLearningSignals({
  courseId,
  nodeId,
  wrongAnswers,
  errorPatterns,
  reviewItems,
  masterySummary,
  errorTrend,
  difficultyRec,
  quizModeHint,
  aiActionsEnabled,
  generatingFocusedQuiz,
  loadingSignals,
  onGenerateFocusedQuiz,
  onNavigate,
  t,
  tf,
}: UnitLearningSignalsProps) {
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-2xl bg-card card-shadow overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-muted/20 transition-colors"
        aria-expanded={open}
      >
        <div>
          <h2 className="text-base font-semibold">{t("unit.signals.title")}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{t("unit.signals.desc")}</p>
        </div>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="px-5 pb-5 space-y-4 border-t border-border/40">
          {loadingSignals ? (
            <p className="text-sm text-muted-foreground animate-pulse pt-4">{t("unit.loading.signals")}</p>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4">
                <ErrorPatternSection
                  wrongAnswers={wrongAnswers}
                  errorPatterns={errorPatterns}
                  t={t}
                />
                <NextActionsSection
                  courseId={courseId}
                  nodeId={nodeId}
                  masterySummary={masterySummary}
                  errorTrend={errorTrend}
                  difficultyRec={difficultyRec}
                  quizModeHint={quizModeHint}
                  aiActionsEnabled={aiActionsEnabled}
                  generatingFocusedQuiz={generatingFocusedQuiz}
                  onGenerateFocusedQuiz={onGenerateFocusedQuiz}
                  onNavigate={onNavigate}
                  t={t}
                  tf={tf}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold">{t("unit.masteryTimeline")}</h3>
                  {wrongAnswers.length > 0 ? (
                    <Link
                      href={`/course/${courseId}/wrong-answers`}
                      className="text-xs text-primary hover:underline"
                    >
                      {t("unit.signals.viewWrongAnswers")}
                    </Link>
                  ) : null}
                </div>
                <MasteryTimeline items={reviewItems} t={t} />
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
