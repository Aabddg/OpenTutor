"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n-context";
import {
  extractQuiz,
  listProblems,
  submitAnswer,
  type QuizProblem,
  type AnswerResult,
} from "@/lib/api";
import { useWorkspaceStore } from "@/store/workspace";
import type { BlockType } from "@/lib/block-system/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { AiFeatureBlocked } from "@/components/shared/ai-feature-blocked";
import { SkeletonCard } from "@/components/ui/skeleton";
import { updateUnlockContext, getUnlockContext } from "@/lib/block-system/feature-unlock";
import { QuizAnswerPanel } from "./quiz-answer-panel";
import { QuizResult } from "./quiz-result";
import { QuizSourceHint } from "./quiz-source-hint";
import { QuizSessionSummary } from "./quiz-session-summary";
import { useQuizPersistence } from "./use-quiz-persistence";
import { resolveQuizAnswerMode } from "@/lib/quiz-answer-mode";
import {
  buildUnitHrefFromPractice,
  filterProblemsByChapter,
  resolveEffectiveContentNodeId,
  resolvePracticeNavigationContext,
  sourceNodeIdForProblem,
} from "@/lib/navigation/practice-context";
import { PracticeChapterBar } from "./practice-chapter-bar";
import { useCourseStore } from "@/store/course";

interface QuizViewProps {
  courseId: string;
  contentNodeId?: string;
  aiActionsEnabled?: boolean;
  modeHint?: "course_following" | "self_paced" | "exam_prep" | "maintenance";
  difficultyHint?: "easy" | "medium" | "hard";
}

function layerBadgeClass(layer: number): string {
  if (layer >= 3) return "bg-destructive/10 text-destructive";
  if (layer === 2) return "bg-warning/10 text-warning";
  return "bg-success/10 text-success";
}

export function QuizView({
  courseId,
  contentNodeId,
  aiActionsEnabled = true,
  modeHint,
  difficultyHint,
}: QuizViewProps) {
  const t = useT();
  const router = useRouter();
  const contentTree = useCourseStore((s) => s.contentTree);
  const refreshKey = useWorkspaceStore((s) => s.sectionRefreshKey["practice"]);
  const [problems, setProblems] = useState<QuizProblem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState<string | null>(null);
  const [draftAnswer, setDraftAnswer] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [answeredMap, setAnsweredMap] = useState<Record<string, string>>({});
  const [resultsMap, setResultsMap] = useState<Record<string, AnswerResult>>({});
  const [sessionComplete, setSessionComplete] = useState(false);
  const consecutiveWrongRef = useRef(0);
  const questionStartTimeRef = useRef(Date.now());
  const restoredRef = useRef(false);
  const effectiveNodeId = useMemo(
    () => resolveEffectiveContentNodeId(courseId, contentNodeId),
    [courseId, contentNodeId],
  );
  const { save, load, clear } = useQuizPersistence(courseId, effectiveNodeId);

  const chapterMode = Boolean(effectiveNodeId);
  const autoGenerateAttemptedRef = useRef(false);

  const summaryUnitHref = useMemo(() => {
    const nav = resolvePracticeNavigationContext(courseId, contentTree, {
      urlNodeId: effectiveNodeId,
    });
    return nav.unitHref;
  }, [courseId, contentTree, effectiveNodeId]);

  const persistSession = useCallback(
    (
      patch: Partial<{
        currentIdx: number;
        score: { correct: number; total: number };
        answeredMap: Record<string, string>;
        resultsMap: Record<string, AnswerResult>;
        sessionComplete: boolean;
      }>,
    ) => {
      save({
        currentIdx: patch.currentIdx ?? currentIdx,
        score: patch.score ?? score,
        answeredMap: patch.answeredMap ?? answeredMap,
        resultsMap: patch.resultsMap ?? resultsMap,
        sessionComplete: patch.sessionComplete ?? sessionComplete,
        consecutiveWrong: consecutiveWrongRef.current,
      });
    },
    [save, currentIdx, score, answeredMap, resultsMap, sessionComplete],
  );

  const resetSession = useCallback(() => {
    setCurrentIdx(0);
    setScore({ correct: 0, total: 0 });
    setAnsweredMap({});
    setResultsMap({});
    setSessionComplete(false);
    setDraftAnswer(null);
    setResult(null);
    setSubmitError(null);
    consecutiveWrongRef.current = 0;
    clear();
  }, [clear]);

  const handleExtract = useCallback(async () => {
    setExtracting(true);
    setExtractStatus(null);
    try {
      const layoutMode = useWorkspaceStore.getState().spaceLayout.mode ?? undefined;
      const mode = modeHint ?? layoutMode ?? (chapterMode ? "course_following" : undefined);
      const res = await extractQuiz(
        courseId,
        effectiveNodeId,
        mode,
        difficultyHint,
      );
      let status = t("quiz.extract.success").replace("{count}", String(res.problems_created));
      if (res.discarded_count > 0) {
        status += ` (${res.discarded_count} discarded)`;
      }
      if (res.warnings?.length) {
        status += ` (${res.warnings[0]})`;
      }
      setExtractStatus(status);
      resetSession();
      const raw = await listProblems(courseId, effectiveNodeId);
      const items =
        effectiveNodeId != null
          ? filterProblemsByChapter(raw, effectiveNodeId)
          : raw;
      setProblems(items);
    } catch (error) {
      const message = (error as Error).message;
      setExtractStatus(`${t("quiz.extract.failed")} ${message}`);
    } finally {
      setExtracting(false);
    }
  }, [chapterMode, courseId, difficultyHint, effectiveNodeId, modeHint, resetSession, t]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await listProblems(courseId, effectiveNodeId);
      const items =
        effectiveNodeId != null
          ? filterProblemsByChapter(raw, effectiveNodeId)
          : raw;
      setProblems(items);

      if (!restoredRef.current) {
        restoredRef.current = true;
        const saved = load();
        if (saved && saved.currentIdx < items.length) {
          setCurrentIdx(saved.currentIdx);
          setScore(saved.score);
          setAnsweredMap(saved.answeredMap);
          setResultsMap(saved.resultsMap);
          setSessionComplete(saved.sessionComplete);
          consecutiveWrongRef.current = saved.consecutiveWrong;
        }
      }
    } catch {
      setProblems([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, effectiveNodeId, load]);

  useEffect(() => {
    restoredRef.current = false;
    autoGenerateAttemptedRef.current = false;
    resetSession();
  }, [effectiveNodeId, resetSession]);

  useEffect(() => {
    void fetchData();
  }, [fetchData, refreshKey]);

  useEffect(() => {
    if (!chapterMode || !aiActionsEnabled || autoGenerateAttemptedRef.current || loading || extracting) {
      return;
    }
    if (problems.length === 0) {
      autoGenerateAttemptedRef.current = true;
      void handleExtract();
    }
  }, [chapterMode, aiActionsEnabled, extracting, handleExtract, loading, problems.length]);

  useEffect(() => {
    setResult(null);
    setSubmitError(null);
    questionStartTimeRef.current = Date.now();
    const problem = problems[currentIdx];
    const pid = problem?.id;
    const savedAnswer = pid && answeredMap[pid] ? answeredMap[pid] : null;
    const savedResult = pid && resultsMap[pid] ? resultsMap[pid] : null;

    if (savedResult) {
      setResult(savedResult);
      setDraftAnswer(savedAnswer);
      return;
    }

    setResult(null);
    setDraftAnswer(savedAnswer);
  }, [currentIdx, problems, answeredMap, resultsMap]);

  const handleSelect = useCallback((option: string) => {
    const problemId = problems[currentIdx]?.id;
    if (!problemId || answeredMap[problemId] || result || submitting) return;
    setDraftAnswer(option);
    setSubmitError(null);
  }, [answeredMap, currentIdx, problems, result, submitting]);

  const handleTextChange = useCallback((value: string) => {
    const problemId = problems[currentIdx]?.id;
    if (!problemId || answeredMap[problemId] || result || submitting) return;
    setDraftAnswer(value);
    setSubmitError(null);
  }, [answeredMap, currentIdx, problems, result, submitting]);

  const handleSubmitAnswer = useCallback(async () => {
    if (result || submitting || sessionComplete) return;

    const problem = problems[currentIdx];
    if (!problem) return;

    const problemId = problem.id;
    if (answeredMap[problemId]) return;

    const answer = draftAnswer?.trim() ?? "";
    if (!answer) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      const answerTimeMs = Date.now() - questionStartTimeRef.current;
      const res = await submitAnswer(problemId, answer, answerTimeMs);
      setResult(res);

      if (res.warnings && res.warnings.length > 0) {
        toast.warning(t("quiz.progressWarning"));
      } else if (!res.explanation || (!res.is_correct && !res.correct_answer)) {
        toast.warning(t("quiz.feedbackWarning"));
      }

      const newScore = {
        correct: score.correct + (res.is_correct ? 1 : 0),
        total: score.total + 1,
      };
      const newAnswered = { ...answeredMap, [problemId]: answer };
      const newResults = { ...resultsMap, [problemId]: res };
      const allAnswered = problems.every((p) => newAnswered[p.id]);
      const complete = allAnswered;

      setScore(newScore);
      setAnsweredMap(newAnswered);
      setResultsMap(newResults);
      if (complete) {
        setSessionComplete(true);
        toast.success(t("quiz.sessionComplete.title"));
      }

      persistSession({
        currentIdx,
        score: newScore,
        answeredMap: newAnswered,
        resultsMap: newResults,
        sessionComplete: complete,
      });

      const ctx = getUnlockContext(courseId, 0);
      updateUnlockContext(courseId, {
        practiceAttempts: ctx.practiceAttempts + 1,
        hasWrongAnswer: ctx.hasWrongAnswer || !res.is_correct,
      });

      if (!res.is_correct) {
        consecutiveWrongRef.current += 1;
        if (consecutiveWrongRef.current >= 3) {
          const store = useWorkspaceStore.getState();
          const blocks = store.spaceLayout.blocks;
          const hasWrongAnswersBlock = blocks.some((b) => b.type === "wrong_answers");
          if (!hasWrongAnswersBlock) {
            store.addBlock("wrong_answers", {}, "agent");
          } else {
            const wrongFirst = ["wrong_answers", ...blocks.filter((b) => b.type !== "wrong_answers").map((b) => b.type)];
            store.reorderBlocks(wrongFirst as BlockType[]);
          }
          consecutiveWrongRef.current = 0;
        }
      } else {
        consecutiveWrongRef.current = 0;
      }
    } catch {
      setSubmitError(t("quiz.submitFailed"));
    } finally {
      setSubmitting(false);
    }
  }, [
    answeredMap,
    courseId,
    currentIdx,
    draftAnswer,
    persistSession,
    problems,
    result,
    resultsMap,
    score,
    sessionComplete,
    submitting,
    t,
  ]);

  const handleReviewWrong = useCallback(() => {
    useWorkspaceStore.getState().setPracticeTab("review");
    router.push(`/course/${courseId}/practice?tab=review${effectiveNodeId ? `&nodeId=${encodeURIComponent(effectiveNodeId)}` : ""}`);
  }, [courseId, effectiveNodeId, router]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8" data-testid="quiz-panel" role="status" aria-live="polite">
        <SkeletonCard className="w-full max-w-md" />
      </div>
    );
  }

  if (problems.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center" data-testid="quiz-panel">
        <h3 className="text-sm font-medium mb-1">{t("quiz.title")}</h3>
        <p className="text-xs text-muted-foreground max-w-xs">
          {chapterMode ? t("quiz.chapterEmpty") : t("quiz.empty")}
        </p>
        {!aiActionsEnabled ? <AiFeatureBlocked compact className="mt-3 w-full max-w-sm text-left" /> : null}
        <Button className="mt-3" size="sm" onClick={() => void handleExtract()} disabled={!aiActionsEnabled || extracting}>
          {extracting
            ? `${t("quiz.generating")}...`
            : chapterMode
              ? t("quiz.generateChapter")
              : t("quiz.generate")}
        </Button>
        {extractStatus ? (
          <p role="status" aria-live="polite" className="mt-3 text-xs text-muted-foreground" data-testid="quiz-extract-status">
            {extractStatus}
          </p>
        ) : null}
      </div>
    );
  }

  if (sessionComplete) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden" data-testid="quiz-panel">
        <PracticeChapterBar
          courseId={courseId}
          urlNodeId={effectiveNodeId}
          currentProblem={problems[0]}
        />
        <QuizSessionSummary
          courseId={courseId}
          problems={problems}
          answeredMap={answeredMap}
          resultsMap={resultsMap}
          score={score}
          unitHref={summaryUnitHref}
          onRetry={resetSession}
          onReviewWrong={handleReviewWrong}
        />
      </div>
    );
  }

  const problem = problems[currentIdx];
  const optionKeys = problem.options ? Object.keys(problem.options).sort() : [];
  const answerMode = resolveQuizAnswerMode(problem.question_type, optionKeys.length);
  const alreadyAnswered = !!answeredMap[problem.id];
  const accuracy = score.total > 0 ? Math.round((score.correct / score.total) * 100) : null;
  const difficultyLayer = problem.difficulty_layer ?? null;
  const metadata = (problem.problem_metadata ?? {}) as Record<string, unknown>;
  const coreConcept = typeof metadata.core_concept === "string" ? metadata.core_concept : null;
  const bloomLevel = typeof metadata.bloom_level === "string" ? metadata.bloom_level : null;
  const sourceEvidence = typeof metadata.source_evidence === "string" ? metadata.source_evidence : null;
  const sourceNodeId = sourceNodeIdForProblem(problem);
  const unitHref = sourceNodeId
    ? buildUnitHrefFromPractice(courseId, sourceNodeId, problem.id)
    : null;

  const textInputValue =
    answerMode === "text" || answerMode === "textarea" ? (draftAnswer ?? "") : "";
  const selectedOptionValue =
    answerMode === "mc" || answerMode === "tf" ? draftAnswer : null;
  const canSubmit =
    !alreadyAnswered &&
    !result &&
    !submitting &&
    Boolean(draftAnswer?.trim());

  return (
    <div role="form" aria-label={t("quiz.ariaLabel")} className="flex-1 flex flex-col overflow-hidden" data-testid="quiz-panel">
      <PracticeChapterBar
        courseId={courseId}
        urlNodeId={effectiveNodeId}
        currentProblem={problem}
      />
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border/60 shrink-0">
        {accuracy !== null ? <Badge variant="outline">{accuracy}%</Badge> : null}
        {Object.keys(answeredMap).length > 0 ? (
          <Badge variant="outline" className="text-muted-foreground">
            {score.correct}/{Object.keys(answeredMap).length}
          </Badge>
        ) : null}
        <span className="ml-auto text-xs text-muted-foreground">
          {t("quiz.question")} {currentIdx + 1} {t("quiz.of")} {problems.length}
        </span>
        {aiActionsEnabled ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs h-6 px-2"
            disabled={extracting}
            onClick={() => void handleExtract()}
          >
            {extracting ? "..." : "+"}
          </Button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {difficultyHint ? (
            <Badge variant="outline" className="text-[10px]">
              {t("quiz.strategy")}: {t(`quiz.difficulty.${difficultyHint}`)}
            </Badge>
          ) : null}
          {difficultyLayer ? (
            <Badge variant="outline" className={`text-[10px] ${layerBadgeClass(difficultyLayer)}`}>
              {t("quiz.layer").replace("{layer}", String(difficultyLayer))}
            </Badge>
          ) : null}
          {coreConcept ? (
            <Badge variant="outline" className="text-[10px]">
              {coreConcept}
            </Badge>
          ) : null}
          {bloomLevel ? (
            <Badge variant="outline" className="text-[10px]">
              {t("quiz.bloom").replace("{level}", bloomLevel)}
            </Badge>
          ) : null}
        </div>

        <p id="quiz-question-text" className="text-sm font-medium leading-relaxed" data-testid="quiz-question">
          {problem.question}
        </p>

        <QuizSourceHint
          sourceEvidence={sourceEvidence}
          unitHref={unitHref}
          autoExpand={Boolean(result)}
        />

        {answerMode === "coding" ? (
          <textarea
            className="w-full rounded-lg border border-border bg-muted/30 font-mono text-sm p-3 min-h-[140px] resize-y focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
            placeholder={t("quiz.coding.placeholder")}
            value={draftAnswer ?? ""}
            onChange={(e) => handleTextChange(e.target.value)}
            disabled={!!result || submitting || alreadyAnswered}
            aria-label={t("quiz.coding.ariaLabel")}
            spellCheck={false}
          />
        ) : (
          <QuizAnswerPanel
            mode={answerMode}
            optionKeys={optionKeys}
            options={problem.options ?? {}}
            textInput={textInputValue}
            onTextInputChange={handleTextChange}
            selectedOption={selectedOptionValue}
            result={result}
            submitting={submitting}
            answered={alreadyAnswered}
            onSelect={handleSelect}
          />
        )}

        {submitError ? (
          <p role="alert" className="text-xs text-destructive mt-2">{submitError}</p>
        ) : null}

        {result ? <QuizResult result={result} /> : null}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-border/60 shrink-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx((i) => i - 1)}
        >
          {t("quiz.prev")}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!canSubmit}
          onClick={() => void handleSubmitAnswer()}
          data-testid="quiz-submit-answer"
        >
          {submitting ? t("quiz.submitting") : t("quiz.submitAnswer")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentIdx >= problems.length - 1}
          onClick={() => setCurrentIdx((i) => i + 1)}
        >
          {t("quiz.next")}
        </Button>
      </div>
    </div>
  );
}
