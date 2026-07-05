"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n-context";

interface ContinuePracticeBannerProps {
  courseId: string;
  nodeId: string;
}

export function ContinuePracticeBanner({ courseId, nodeId }: ContinuePracticeBannerProps) {
  const t = useT();
  const searchParams = useSearchParams();
  const fromPractice = searchParams.get("from") === "practice";

  if (!fromPractice) return null;

  const href = `/course/${courseId}/practice?tab=quiz&nodeId=${encodeURIComponent(nodeId)}`;

  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
      data-testid="continue-practice-banner"
    >
      <span className="text-foreground">{t("practice.continueQuiz")}</span>
      <Link href={href} className="font-medium text-primary hover:underline">
        {t("practice.continueQuizAction")}
      </Link>
    </div>
  );
}
