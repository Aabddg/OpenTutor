"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useWorkspaceStore } from "@/store/workspace";
import { savePracticeSessionContext } from "@/lib/navigation/practice-context";
import { ContinuePracticeBanner } from "@/components/course/continue-practice-banner";
import { extractQuiz } from "@/lib/api";
import { ChapterHeader } from "@/components/course/chapter-header";
import { ChatFab } from "@/components/chat/chat-fab";
import { ChatDrawer } from "@/components/chat/chat-drawer";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useT, useTF } from "@/lib/i18n-context";

import { ErrorBoundary } from "@/components/shared/error-boundary";
import { useUnitData } from "./_components/use-unit-data";
import { UnitContentPanel } from "./_components/unit-content-panel";
import { UnitLearningSignals } from "./_components/unit-learning-signals";
import { UnitNavigation, SubsectionsNav } from "./_components/unit-navigation";
import { StatsRow } from "./_components/stats-row";
import { supportsChapterPractice } from "@/lib/content-node-utils";

export default function UnitPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;
  const nodeId = params.nodeId as string;
  const t = useT();
  const tf = useTF();
  const triggerRefresh = useWorkspaceStore((s) => s.triggerRefresh);
  const [chatOpen, setChatOpen] = useState(false);
  const [generatingFocusedQuiz, setGeneratingFocusedQuiz] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(`opentutor_last_node_${courseId}`, nodeId);
    } catch (e) {
      console.warn("[UnitPage] Failed to persist last node:", e);
    }
  }, [courseId, nodeId]);

  const {
    course, node, nodePath, parentNode, siblingNodes, focusTerms,
    wrongAnswers, reviewItems, loadingSignals, aiActionsEnabled,
    errorPatterns, masterySummary, errorTrend, difficultyRec, quizModeHint, urgentReviews,
  } = useUnitData(courseId, nodeId);

  const handleGenerateFocusedQuiz = async () => {
    setGeneratingFocusedQuiz(true);
    try {
      const res = await extractQuiz(courseId, nodeId, quizModeHint, difficultyRec.level);
      triggerRefresh("practice");
      toast.success(tf("unit.focusedQuiz.generated", { count: res.problems_created }));
    } catch (error) {
      toast.error((error as Error).message || t("unit.focusedQuiz.failed"));
    } finally {
      setGeneratingFocusedQuiz(false);
    }
  };

  if (!node) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground animate-pulse">{t("general.loading")}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <ChapterHeader courseId={courseId} courseName={course?.name ?? t("course.home")} chapterTitle={node.title} />

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <UnitNavigation
          courseId={courseId}
          nodePath={nodePath}
          parentNode={parentNode}
          siblingNodes={siblingNodes}
          focusTerms={focusTerms}
          wrongAnswerCount={wrongAnswers.length}
          reviewItemCount={reviewItems.length}
          t={t}
          tf={tf}
        />

        <StatsRow
          subsectionCount={node.children?.length ?? 0}
          wrongAnswerCount={wrongAnswers.length}
          urgentReviewCount={urgentReviews}
          t={t}
        />

        <ContinuePracticeBanner courseId={courseId} nodeId={nodeId} />

        <ErrorBoundary section="content">
          <UnitContentPanel courseId={courseId} node={node} />
        </ErrorBoundary>

        <div className="flex flex-wrap gap-2">
          {supportsChapterPractice(node) ? (
            <Button
              onClick={() => {
                savePracticeSessionContext(courseId, {
                  nodeId,
                  title: node.title,
                  enteredAt: Date.now(),
                });
                router.push(`/course/${courseId}/practice?tab=quiz&nodeId=${nodeId}`);
              }}
            >
              {t("unit.practiceThisChapter")}
            </Button>
          ) : null}
          <Button
            variant="outline"
            onClick={() =>
              router.push(
                `/course/${courseId}/graph?nodeId=${encodeURIComponent(nodeId)}&focus=${encodeURIComponent(node.title)}`,
              )
            }
          >
            {t("unit.viewInGraph")}
          </Button>
        </div>

        {supportsChapterPractice(node) ? (
          <ErrorBoundary section="learning signals">
            <UnitLearningSignals
              courseId={courseId}
              nodeId={nodeId}
              wrongAnswers={wrongAnswers}
              errorPatterns={errorPatterns}
              reviewItems={reviewItems}
              masterySummary={masterySummary}
              errorTrend={errorTrend}
              difficultyRec={difficultyRec}
              quizModeHint={quizModeHint}
              aiActionsEnabled={aiActionsEnabled}
              generatingFocusedQuiz={generatingFocusedQuiz}
              loadingSignals={loadingSignals}
              onGenerateFocusedQuiz={() => void handleGenerateFocusedQuiz()}
              onNavigate={(path) => router.push(path)}
              t={t}
              tf={tf}
            />
          </ErrorBoundary>
        ) : null}

        {node.children && node.children.length > 0 ? (
          <SubsectionsNav courseId={courseId} subsections={node.children} t={t} />
        ) : null}
      </main>

      <ChatFab open={chatOpen} onToggle={() => setChatOpen((v) => !v)} />
      <ChatDrawer courseId={courseId} open={chatOpen} onOpenChange={setChatOpen} aiActionsEnabled={aiActionsEnabled} />
    </div>
  );
}
