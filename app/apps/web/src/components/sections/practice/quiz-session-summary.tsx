"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useT, useTF } from "@/lib/i18n-context";
import type { AnswerResult, QuizProblem } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface QuizSessionSummaryProps {
  courseId: string;
  problems: QuizProblem[];
  answeredMap: Record<string, string>;
  resultsMap: Record<string, AnswerResult>;
  score: { correct: number; total: number };
  unitHref: string | null;
  onRetry: () => void;
  onReviewWrong: () => void;
}

function truncate(text: string, max = 80): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

export function QuizSessionSummary({
  courseId,
  problems,
  answeredMap,
  resultsMap,
  score,
  unitHref,
  onRetry,
  onReviewWrong,
}: QuizSessionSummaryProps) {
  const t = useT();
  const tf = useTF();

  const accuracy =
    score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0;

  const wrongItems = useMemo(
    () =>
      problems
        .map((problem, index) => {
          const result = resultsMap[problem.id];
          if (!result || result.is_correct) return null;
          const userAnswer = answeredMap[problem.id] ?? "";
          const metadata = (problem.problem_metadata ?? {}) as Record<string, unknown>;
          const coreConcept =
            typeof metadata.core_concept === "string" ? metadata.core_concept : null;
          return {
            index: index + 1,
            problem,
            userAnswer,
            correctAnswer: result.correct_answer,
            coreConcept,
          };
        })
        .filter(Boolean) as Array<{
        index: number;
        problem: QuizProblem;
        userAnswer: string;
        correctAnswer: string | null;
        coreConcept: string | null;
      }>,
    [problems, resultsMap, answeredMap],
  );

  const weakConcepts = useMemo(() => {
    const set = new Set<string>();
    for (const item of wrongItems) {
      if (item.coreConcept) set.add(item.coreConcept);
    }
    return [...set];
  }, [wrongItems]);

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden"
      data-testid="quiz-session-summary"
      role="region"
      aria-label={t("quiz.sessionComplete.title")}
    >
      <div className="flex-1 overflow-y-auto scrollbar-thin p-6 space-y-6">
        <div className="text-center space-y-2">
          <h2 className="text-lg font-semibold">{t("quiz.sessionComplete.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("quiz.sessionComplete.subtitle")}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
          <div className="rounded-xl bg-muted/30 p-4 text-center">
            <p className="text-xs text-muted-foreground">{t("quiz.sessionComplete.score")}</p>
            <p className="text-2xl font-semibold mt-1">
              {score.correct}/{score.total}
            </p>
          </div>
          <div className="rounded-xl bg-muted/30 p-4 text-center">
            <p className="text-xs text-muted-foreground">{t("quiz.sessionComplete.accuracy")}</p>
            <p className="text-2xl font-semibold mt-1">{accuracy}%</p>
          </div>
        </div>

        {weakConcepts.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              {t("quiz.sessionComplete.weakConcepts")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {weakConcepts.map((concept) => (
                <Badge key={concept} variant="outline" className="text-[10px]">
                  {concept}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        {wrongItems.length > 0 ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">{t("quiz.sessionComplete.wrongList")}</p>
            <ul className="space-y-2">
              {wrongItems.map((item) => (
                <li
                  key={item.problem.id}
                  className="rounded-xl border border-border/60 bg-muted/20 p-3 text-xs space-y-1"
                >
                  <p className="font-medium text-foreground">
                    {tf("quiz.sessionComplete.questionLabel", { n: item.index })}{" "}
                    {truncate(item.problem.question)}
                  </p>
                  <p className="text-muted-foreground">
                    {t("quiz.sessionComplete.yourAnswer")}: {item.userAnswer || "—"}
                  </p>
                  {item.correctAnswer ? (
                    <p className="text-muted-foreground">
                      {t("quiz.correctAnswerLabel")} {item.correctAnswer.toUpperCase()}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-center text-muted-foreground">
            {t("quiz.sessionComplete.allCorrect")}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-3 border-t border-border/60 shrink-0">
        <Button type="button" size="sm" onClick={onRetry}>
          {t("quiz.sessionComplete.retry")}
        </Button>
        {wrongItems.length > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={onReviewWrong}>
            {t("quiz.sessionComplete.reviewWrong")}
          </Button>
        ) : null}
        {unitHref ? (
          <Button type="button" variant="outline" size="sm" asChild>
            <Link href={unitHref}>{t("quiz.sessionComplete.backToChapter")}</Link>
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm" asChild>
            <Link href={`/course/${courseId}`}>{t("quiz.sessionComplete.backToCourse")}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
