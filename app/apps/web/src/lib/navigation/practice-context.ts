/** Practice navigation context — Learn ↔ Practice loop. */

import type { ContentNode } from "@/lib/api";
import type { QuizProblem } from "@/lib/api/practice";
import { buildChapterTabContext } from "@/lib/chapter-context";

const STORAGE_PREFIX = "opentutor_practice_ctx_";

export interface PracticeSessionContext {
  nodeId: string;
  title: string;
  enteredAt: number;
}

export interface PracticeNavigationContext {
  chapterNodeId: string | null;
  chapterTitle: string | null;
  modulePath: string | null;
  returnHref: string;
  unitHref: string | null;
}

export function savePracticeSessionContext(
  courseId: string,
  ctx: PracticeSessionContext,
): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${courseId}`, JSON.stringify(ctx));
  } catch {
    /* quota */
  }
}

export function loadPracticeSessionContext(
  courseId: string,
): PracticeSessionContext | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${courseId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PracticeSessionContext;
    if (parsed?.nodeId) return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

export function sourceNodeIdForProblem(problem: QuizProblem): string | null {
  const metadata = problem.problem_metadata ?? {};
  const fromMeta =
    typeof metadata.source_node_id === "string" ? metadata.source_node_id : null;
  return problem.content_node_id ?? fromMeta ?? null;
}

/** Chapter scope for quiz fetch: URL nodeId wins, then persisted session from unit → practice. */
export function resolveEffectiveContentNodeId(
  courseId: string,
  urlNodeId?: string | null,
): string | undefined {
  if (urlNodeId) return urlNodeId;
  return loadPracticeSessionContext(courseId)?.nodeId ?? undefined;
}

export function filterProblemsByChapter(
  problems: QuizProblem[],
  chapterNodeId: string,
): QuizProblem[] {
  return problems.filter(
    (problem) => sourceNodeIdForProblem(problem) === chapterNodeId,
  );
}

export function resolvePracticeNavigationContext(
  courseId: string,
  contentTree: ContentNode[],
  options: {
    urlNodeId?: string | null;
    currentProblem?: QuizProblem | null;
  },
): PracticeNavigationContext {
  const courseRoot = `/course/${courseId}`;
  const session = loadPracticeSessionContext(courseId);
  const problemNodeId = options.currentProblem
    ? sourceNodeIdForProblem(options.currentProblem)
    : null;

  const chapterNodeId =
    options.urlNodeId ?? session?.nodeId ?? problemNodeId ?? null;

  const tabCtx = chapterNodeId
    ? buildChapterTabContext(contentTree, chapterNodeId)
    : undefined;

  const chapterTitle =
    tabCtx?.chapter_title ?? session?.title ?? null;
  const modulePath = tabCtx?.module_path ?? null;

  const unitHref = chapterNodeId
    ? `/course/${courseId}/unit/${chapterNodeId}`
    : null;

  const returnHref = unitHref ?? courseRoot;

  return {
    chapterNodeId,
    chapterTitle,
    modulePath,
    returnHref,
    unitHref,
  };
}

export function buildUnitHrefFromPractice(
  courseId: string,
  nodeId: string,
  problemId?: string,
): string {
  const params = new URLSearchParams({ from: "practice" });
  if (problemId) params.set("problemId", problemId);
  return `/course/${courseId}/unit/${nodeId}?${params.toString()}`;
}
