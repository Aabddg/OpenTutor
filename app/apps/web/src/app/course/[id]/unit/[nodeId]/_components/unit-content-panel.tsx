"use client";

import { useCallback, useEffect, useState } from "react";
import type { ContentNode } from "@/lib/api";
import { getAiNoteForNode, restructureNotes, saveGeneratedNotes } from "@/lib/api";
import { ContentBlock } from "./content-block";
import { MarkdownRenderer } from "@/components/shared/markdown-renderer";
import { useT } from "@/lib/i18n-context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface UnitContentPanelProps {
  courseId: string;
  node: ContentNode;
}

function needsChineseLocalization(content: string): boolean {
  if (!content || content.trim().length < 80) return false;
  const lowered = content.toLowerCase();
  if (
    lowered.includes("skip to content") ||
    lowered.includes("reload to refresh your session") ||
    lowered.includes("you signed in with another tab")
  ) {
    return true;
  }
  const cjk = content.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const asciiWords = content.match(/[a-zA-Z]{3,}/g)?.length ?? 0;
  return asciiWords > 12 && cjk < 12;
}

export function UnitContentPanel({ courseId, node }: UnitContentPanelProps) {
  const t = useT();
  const [tab, setTab] = useState<"source" | "ai">("source");
  const [aiMarkdown, setAiMarkdown] = useState<string | null>(null);
  const [noteBatchId, setNoteBatchId] = useState<string | undefined>();
  const [loadingAi, setLoadingAi] = useState(true);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const loadNotes = useCallback(async () => {
    setLoadingAi(true);
    setGeneratingAi(false);
    try {
      const note = await getAiNoteForNode(courseId, node.id);
      const md = note?.markdown?.trim();
      if (md && md.length > 0) {
        setAiMarkdown(md);
        setNoteBatchId(note?.batch_id);
        setTab("ai");
        return;
      }

      setAiMarkdown(null);
      setNoteBatchId(undefined);
      const source = node.content?.trim() ?? "";
      if (source && needsChineseLocalization(source)) {
        setGeneratingAi(true);
        try {
          const res = await restructureNotes(node.id);
          const generated = res.ai_content?.trim();
          if (generated && generated.length > 50) {
            const saved = await saveGeneratedNotes(courseId, generated, node.title, node.id);
            setAiMarkdown(generated);
            setNoteBatchId(saved.batch_id);
            setTab("ai");
          }
        } catch {
          setTab("source");
        } finally {
          setGeneratingAi(false);
        }
      }
    } catch {
      setAiMarkdown(null);
      setNoteBatchId(undefined);
    } finally {
      setLoadingAi(false);
    }
  }, [courseId, node.content, node.id, node.title]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const handleRegenerate = async () => {
    if (!node.content?.trim()) {
      toast.error(t("unit.content.regenerateNoSource"));
      return;
    }
    setRegenerating(true);
    try {
      const res = await restructureNotes(node.id);
      const generated = res.ai_content?.trim();
      if (!generated || generated.length < 50) {
        throw new Error(t("notes.emptyAiResponse"));
      }
      const saved = await saveGeneratedNotes(
        courseId,
        generated,
        node.title,
        node.id,
        noteBatchId,
      );
      setAiMarkdown(generated);
      setNoteBatchId(saved.batch_id);
      setTab("ai");
      toast.success(t("unit.content.regenerated"));
    } catch (error) {
      toast.error((error as Error).message || t("unit.content.regenerateFailed"));
    } finally {
      setRegenerating(false);
    }
  };

  const showTabs = !loadingAi && !generatingAi && !regenerating && aiMarkdown !== null;
  const busy = loadingAi || generatingAi || regenerating;

  return (
    <section className="rounded-2xl bg-card card-shadow p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold">{t("unit.content.title")}</h2>
        <div className="flex items-center gap-2">
          {showTabs ? (
            <div className="flex rounded-lg border border-border/60 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab("source")}
                className={cn(
                  "px-3 py-1 rounded-md transition-colors",
                  tab === "source" ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                {t("unit.content.tabSource")}
              </button>
              <button
                type="button"
                onClick={() => setTab("ai")}
                className={cn(
                  "px-3 py-1 rounded-md transition-colors",
                  tab === "ai" ? "bg-muted font-medium" : "text-muted-foreground",
                )}
              >
                {t("unit.content.tabAi")}
              </button>
            </div>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleRegenerate()}
          >
            {regenerating ? t("unit.content.regenerating") : t("unit.content.regenerate")}
          </Button>
        </div>
      </div>

      {busy ? (
        <p className="text-sm text-muted-foreground animate-pulse" role="status">
          {regenerating
            ? t("unit.content.regenerating")
            : generatingAi
              ? t("unit.content.generatingZh")
              : t("general.loading")}
        </p>
      ) : tab === "ai" && aiMarkdown ? (
        <MarkdownRenderer
          content={aiMarkdown}
          className="study-note-prose prose prose-sm max-w-none dark:prose-invert leading-relaxed"
        />
      ) : (
        <ContentBlock node={node} />
      )}
    </section>
  );
}
