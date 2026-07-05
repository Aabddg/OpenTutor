"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useT } from "@/lib/i18n-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QuizSourceHintProps {
  sourceEvidence: string | null;
  unitHref: string | null;
  /** When true (after submit), expand by default. */
  autoExpand?: boolean;
}

export function QuizSourceHint({
  sourceEvidence,
  unitHref,
  autoExpand = false,
}: QuizSourceHintProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(autoExpand);

  useEffect(() => {
    if (autoExpand) setExpanded(true);
  }, [autoExpand]);

  if (!sourceEvidence && !unitHref) {
    return null;
  }

  if (!sourceEvidence && unitHref) {
    return (
      <Link
        href={unitHref}
        className="inline-flex text-xs font-medium text-primary hover:underline"
        data-testid="quiz-view-source-chapter"
      >
        {t("quiz.viewSourceChapter")}
      </Link>
    );
  }

  return (
    <div className="space-y-2" data-testid="quiz-source-hint">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <ChevronDown
          className={cn("mr-1 size-3.5 transition-transform", expanded && "rotate-180")}
          aria-hidden
        />
        {expanded ? t("quiz.hideSourceEvidence") : t("quiz.showSourceEvidence")}
      </Button>
      {expanded ? (
        <div className="space-y-2">
          <p
            className="text-xs text-muted-foreground border-l-2 border-primary/30 pl-3"
            data-testid="quiz-source-evidence"
          >
            {t("quiz.sourceEvidence")}: {sourceEvidence}
          </p>
          {unitHref ? (
            <Link
              href={unitHref}
              className="inline-flex text-xs font-medium text-primary hover:underline"
              data-testid="quiz-view-source-chapter"
            >
              {t("quiz.viewSourceChapter")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
