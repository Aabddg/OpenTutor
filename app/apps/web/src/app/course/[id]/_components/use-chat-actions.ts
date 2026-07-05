"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useWorkspaceStore } from "@/store/workspace";
import { useChatStore } from "@/store/chat";
import { toast } from "sonner";
import type { ChatAction } from "@/lib/api";
import type { BlockType, BlockSize, LearningMode } from "@/lib/block-system/types";
import { updateUnlockContext } from "@/lib/block-system/feature-unlock";
import { useT, useTF } from "@/lib/i18n-context";

const MODE_SUGGESTION_COOLDOWN_MS = 12 * 60 * 60 * 1000;

export function useQueueModeSuggestion(courseId: string) {
  return useCallback((payload: {
    suggestedMode: LearningMode;
    reason: string;
    approvalCta: string;
    cooldownKey: string;
    signals?: string[];
  }): boolean => {
    const store = useWorkspaceStore.getState();
    const hasPendingModeSuggestion = store.spaceLayout.blocks.some(
      (b) =>
        b.type === "agent_insight" &&
        b.config.insightType === "mode_suggestion" &&
        b.agentMeta?.needsApproval,
    );
    if (hasPendingModeSuggestion) return false;

    const key = `opentutor_mode_suggestion_${courseId}_${payload.suggestedMode}_${payload.cooldownKey}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const lastTs = Number(raw);
        if (!Number.isNaN(lastTs) && Date.now() - lastTs < MODE_SUGGESTION_COOLDOWN_MS) {
          return false;
        }
      }
    } catch {
      // ignore localStorage parse issues
    }

    store.agentAddBlock(
      "agent_insight",
      {
        insightType: "mode_suggestion",
        suggestedMode: payload.suggestedMode,
        reason: payload.reason,
        suggestionSignals: payload.signals ?? [],
      },
      {
        reason: payload.reason,
        dismissible: true,
        needsApproval: true,
        approvalCta: payload.approvalCta,
      },
    );

    try {
      localStorage.setItem(key, String(Date.now()));
    } catch {
      // ignore localStorage write issues
    }
    return true;
  }, [courseId]);
}

export function useChatActions(courseId: string, options?: { layoutLocked?: boolean }) {
  const router = useRouter();
  const t = useT();
  const tf = useTF();
  const layoutLocked = options?.layoutLocked ?? false;

  const rejectLayoutMutation = () => {
    toast.info(t("courseHome.advancedLayout"));
  };

  const handleAction = useCallback((action: ChatAction) => {
    const store = useWorkspaceStore.getState();
    const parseSize = (raw?: string): BlockSize | undefined =>
      raw === "small" || raw === "medium" || raw === "large" || raw === "full"
        ? raw
        : undefined;
    const normalizeTemplateId = (raw?: string): string | undefined =>
      raw
        ? raw.trim().toLowerCase().replace(/\s+/g, "_")
        : undefined;

    if (action.action === "data_updated") {
      const section = action.value as string;
      if (section) {
        store.triggerRefresh(section as "notes" | "practice" | "analytics" | "plan");
        const path =
          section === "practice" ? `/course/${courseId}/practice`
          : section === "analytics" ? `/course/${courseId}/profile`
          : section === "plan" ? `/course/${courseId}/plan`
          : `/course/${courseId}/notes`;
        router.push(path);
      }
    } else if (action.action === "focus_topic") {
      const nodeId = action.value as string | undefined;
      if (nodeId) {
        store.setSelectedNodeId(nodeId);
        router.push(`/course/${courseId}/unit/${nodeId}`);
      }
    } else if (action.action === "add_block") {
      if (layoutLocked) {
        rejectLayoutMutation();
        return;
      }
      const [typeFromValue, inlineSize] = (action.value ?? "").split(":");
      const type = typeFromValue as BlockType | undefined;
      const size = parseSize(action.extra) ?? parseSize(inlineSize);
      if (type) store.addBlock(type, {}, "agent", size);
    } else if (action.action === "remove_block") {
      if (layoutLocked) {
        rejectLayoutMutation();
        return;
      }
      if (action.value) store.removeBlockByType(action.value as BlockType);
    } else if (action.action === "reorder_blocks") {
      if (layoutLocked) {
        rejectLayoutMutation();
        return;
      }
      const types = (action.value ?? "").split(",").filter(Boolean) as BlockType[];
      if (types.length) store.reorderBlocks(types);
    } else if (action.action === "resize_block") {
      if (layoutLocked) {
        rejectLayoutMutation();
        return;
      }
      const [typeFromValue, inlineSize] = (action.value ?? "").split(":");
      const targetType = (typeFromValue || action.value) as BlockType | undefined;
      const nextSize = parseSize(action.extra) ?? parseSize(inlineSize);
      const blocks = store.spaceLayout.blocks;
      const target = targetType ? blocks.find((b) => b.type === targetType) : undefined;
      if (target && nextSize) {
        store.resizeBlock(target.id, nextSize);
      }
    } else if (action.action === "apply_template") {
      if (layoutLocked) {
        rejectLayoutMutation();
        return;
      }
      const templateId = normalizeTemplateId(action.value);
      if (templateId) store.applyBlockTemplate(templateId);
    } else if (action.action === "agent_insight") {
      if (layoutLocked) {
        toast.info(action.extra || t("courseHome.advancedLayout"));
        return;
      }
      store.agentAddBlock(
        "agent_insight",
        { insightType: action.value },
        { reason: action.extra || "", dismissible: true },
      );
    } else if (action.action === "set_learning_mode") {
      const mode = action.value as LearningMode;
      if (mode) {
        store.setLearningMode(mode);
        updateUnlockContext(courseId, { mode });
      }
    } else if (action.action === "suggest_mode") {
      if (layoutLocked) {
        toast.info(action.extra || tf("course.modeSuggestion.generic", { mode: action.value }));
        return;
      }
      const mode = action.value as LearningMode;
      if (mode) {
        store.agentAddBlock(
          "agent_insight",
          { insightType: "mode_suggestion", suggestedMode: mode, reason: action.extra || "" },
          {
            reason: action.extra || tf("course.modeSuggestion.generic", { mode }),
            dismissible: true,
            needsApproval: true,
            approvalCta: t("course.modeSuggestion.switch"),
          },
        );
      }
    }
  }, [courseId, router, t, tf, layoutLocked]);

  useEffect(() => {
    const unregister = useChatStore.getState().registerOnAction(handleAction);
    return unregister;
  }, [handleAction]);

  return handleAction;
}
