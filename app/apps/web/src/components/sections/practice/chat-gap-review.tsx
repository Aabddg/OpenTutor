"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getChatGapDynamicQuiz,
  getChatGapReviewSession,
  patchChatGap,
  submitChatGapReview,
  type ChatGapReviewSessionItem,
  type DynamicQuizPayload,
} from "@/lib/api";
import { toast } from "sonner";

interface ChatGapReviewProps {
  courseId: string;
  aiActionsEnabled?: boolean;
}

const RATING_MAP = {
  again: 1,
  hard: 2,
  good: 3,
  easy: 4,
} as const;

export function ChatGapReviewSection({
  courseId,
  aiActionsEnabled = true,
}: ChatGapReviewProps) {
  const t = useT();
  const [items, setItems] = useState<ChatGapReviewSessionItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [quiz, setQuiz] = useState<DynamicQuizPayload | null>(null);
  const [userAnswer, setUserAnswer] = useState("");
  const [feynmanText, setFeynmanText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    setLoading(true);
    try {
      const session = await getChatGapReviewSession(courseId, 20);
      setItems(session.items);
      setActiveIndex(0);
      setRevealed(false);
      setQuiz(null);
      setUserAnswer("");
      setFeynmanText("");
      setFeedback(null);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const active = items[activeIndex] ?? null;

  useEffect(() => {
    if (!active || active.review_mode !== "dynamic_quiz" || !aiActionsEnabled) {
      setQuiz(null);
      return;
    }
    let cancelled = false;
    void getChatGapDynamicQuiz(active.id)
      .then((payload) => {
        if (!cancelled) setQuiz(payload);
      })
      .catch(() => {
        if (!cancelled) setQuiz(null);
      });
    return () => {
      cancelled = true;
    };
  }, [active, aiActionsEnabled]);

  const handleFlashcardRating = async (key: keyof typeof RATING_MAP) => {
    if (!active || submitting) return;
    setSubmitting(true);
    try {
      const result = await submitChatGapReview(active.id, {
        review_type: "flashcard",
        rating: RATING_MAP[key],
      });
      setFeedback(result.feedback);
      toast.success(t("chatGap.reviewRecorded"));
      await loadSession();
    } catch (error) {
      toast.error((error as Error).message || t("chatGap.reviewFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuizSubmit = async () => {
    if (!active || !quiz || submitting) return;
    setSubmitting(true);
    try {
      const result = await submitChatGapReview(active.id, {
        review_type: "dynamic_quiz",
        user_answer: userAnswer,
        correct_answer: quiz.correct_answer,
      });
      setFeedback(result.feedback);
      toast.success(result.feedback || t("chatGap.reviewRecorded"));
      await loadSession();
    } catch (error) {
      toast.error((error as Error).message || t("chatGap.reviewFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFeynmanSubmit = async () => {
    if (!active || submitting) return;
    setSubmitting(true);
    try {
      const result = await submitChatGapReview(active.id, {
        review_type: "feynman",
        explanation: feynmanText,
      });
      setFeedback(result.feedback);
      toast.success(result.feedback || t("chatGap.reviewRecorded"));
      await loadSession();
    } catch (error) {
      toast.error((error as Error).message || t("chatGap.reviewFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = async (gapId: string) => {
    try {
      await patchChatGap(gapId, { status: "dismissed" });
      toast.success(t("chatGap.dismissed"));
      await loadSession();
    } catch (error) {
      toast.error((error as Error).message || t("chatGap.reviewFailed"));
    }
  };

  if (loading) {
    return null;
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl card-shadow bg-card p-4" data-testid="chat-gap-review-empty">
        <h3 className="text-sm font-medium">{t("chatGap.title")}</h3>
        <p className="text-xs text-muted-foreground mt-1">{t("chatGap.empty")}</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl card-shadow bg-card p-4 space-y-3" data-testid="chat-gap-review">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">{t("chatGap.title")}</h3>
          <p className="text-xs text-muted-foreground">{t("chatGap.dueCount").replace("{count}", String(items.length))}</p>
        </div>
        <Badge variant="secondary">{active?.review_mode ?? "flashcard"}</Badge>
      </div>

      {active ? (
        <div className="rounded-xl bg-muted/30 p-4 space-y-3">
          <p className="text-sm font-medium">{active.gap_summary}</p>
          <p className="text-xs text-muted-foreground line-clamp-2">{active.user_question}</p>

          {active.review_mode === "flashcard" ? (
            <>
              {!revealed ? (
                <Button size="sm" variant="outline" onClick={() => setRevealed(true)}>
                  {t("chatGap.showAnswer")}
                </Button>
              ) : (
                <p className="text-sm whitespace-pre-wrap">{active.answer_anchor}</p>
              )}
              {revealed ? (
                <div className="flex flex-wrap gap-2">
                  {(["again", "hard", "good", "easy"] as const).map((key) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={key === "again" ? "destructive" : "outline"}
                      disabled={submitting}
                      onClick={() => void handleFlashcardRating(key)}
                    >
                      {t(`chatGap.rating.${key}`)}
                    </Button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {active.review_mode === "dynamic_quiz" ? (
            <div className="space-y-2">
              {!aiActionsEnabled ? (
                <p className="text-xs text-muted-foreground">{t("chatGap.aiRequired")}</p>
              ) : quiz ? (
                <>
                  <p className="text-sm">{quiz.question}</p>
                  {quiz.options && typeof quiz.options === "object" && !Array.isArray(quiz.options) ? (
                    <div className="flex flex-col gap-1">
                      {Object.entries(quiz.options).map(([key, label]) => (
                        <Button
                          key={key}
                          size="sm"
                          variant={userAnswer === key ? "default" : "outline"}
                          onClick={() => setUserAnswer(key)}
                        >
                          {key}. {label}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <textarea
                      className="w-full min-h-[80px] rounded-lg border border-border bg-background px-3 py-2 text-sm"
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      placeholder={t("chatGap.answerPlaceholder")}
                    />
                  )}
                  <Button size="sm" disabled={submitting || !userAnswer.trim()} onClick={() => void handleQuizSubmit()}>
                    {t("chatGap.submitAnswer")}
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">{t("chatGap.loadingQuiz")}</p>
              )}
            </div>
          ) : null}

          {active.review_mode === "feynman" ? (
            <div className="space-y-2">
              <textarea
                className="w-full min-h-[100px] rounded-lg border border-border bg-background px-3 py-2 text-sm"
                value={feynmanText}
                onChange={(e) => setFeynmanText(e.target.value)}
                placeholder={t("chatGap.feynmanPlaceholder")}
              />
              <Button size="sm" disabled={submitting || !feynmanText.trim()} onClick={() => void handleFeynmanSubmit()}>
                {t("chatGap.submitExplanation")}
              </Button>
            </div>
          ) : null}

          {feedback ? <p className="text-xs text-muted-foreground">{feedback}</p> : null}

          <Button size="sm" variant="ghost" onClick={() => void handleDismiss(active.id)}>
            {t("chatGap.dismiss")}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("chatGap.sessionComplete")}</p>
      )}
    </div>
  );
}
