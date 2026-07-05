"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useChatStore } from "@/store/chat";
import { useWorkspaceStore, type SectionId } from "@/store/workspace";
import { ChatHeader } from "@/components/chat/chat-header";
import { ChapterContextBanner } from "@/components/chat/chapter-context-banner";
import { MessageList } from "@/components/chat/message-list";
import { GeneratedQuizCard } from "@/components/chat/generated-quiz-card";
import { ChatInput } from "@/components/chat/chat-input";
import { ToolStatus } from "@/components/chat/tool-status";
import { AiFeatureBlocked } from "@/components/shared/ai-feature-blocked";
import type { ChatAction } from "@/lib/api";

interface ChatViewProps {
  courseId: string;
  aiActionsEnabled?: boolean;
  onClose?: () => void;
}

/**
 * Main chat container.
 *
 * Sits at the bottom of the workspace (full width, like a VS Code terminal
 * panel). Layout: header + message list + tool-status bar + input bar.
 */
export function ChatView({
  courseId,
  aiActionsEnabled = true,
  onClose,
}: ChatViewProps) {
  const router = useRouter();
  const messages = useChatStore((s) => s.messages);
  const toolStatus = useChatStore((s) => s.toolStatus);
  const setCourseContext = useChatStore((s) => s.setCourseContext);
  const loadSessions = useChatStore((s) => s.loadSessions);
  const registerFallbackOnAction = useChatStore((s) => s.registerFallbackOnAction);
  const setSelectedNodeId = useWorkspaceStore((s) => s.setSelectedNodeId);
  const triggerRefresh = useWorkspaceStore((s) => s.triggerRefresh);

  const sectionToPath = (section: SectionId): string => {
    if (section === "practice") return `/course/${courseId}/practice`;
    if (section === "analytics") return `/course/${courseId}/profile`;
    if (section === "plan") return `/course/${courseId}/plan`;
    return `/course/${courseId}/notes`;
  };

  // Set course context and load sessions on mount / courseId change.
  useEffect(() => {
    setCourseContext(courseId);
    void loadSessions(courseId, { restoreLatest: true });
  }, [courseId, setCourseContext, loadSessions]);

  // Register the onAction handler to bridge chat actions to workspace sections.
  useEffect(() => {
    const blockTypeToSection = (blockType: string): SectionId => {
      if (blockType === "plan") return "plan";
      if (blockType === "progress" || blockType === "forecast") return "analytics";
      if (blockType === "quiz" || blockType === "flashcards" || blockType === "wrong_answers" || blockType === "review") {
        return "practice";
      }
      return "notes";
    };

    const handleAction = (action: ChatAction) => {
      const type = action.action;
      if (type === "data_updated") {
        const section = action.value as SectionId | undefined;
        if (section) {
          triggerRefresh(section);
          router.push(sectionToPath(section));
        }
        return;
      }

      if (type === "focus_topic") {
        const nodeId = action.value;
        if (nodeId) {
          setSelectedNodeId(nodeId);
          router.push(`/course/${courseId}/unit/${nodeId}`);
        }
        return;
      }

      if (type === "set_learning_mode" || type === "suggest_mode") {
        triggerRefresh("plan");
        router.push(`/course/${courseId}/plan`);
        return;
      }

      if (
        type === "add_block"
        || type === "remove_block"
        || type === "resize_block"
        || type === "reorder_blocks"
        || type === "apply_template"
        || type === "agent_insight"
      ) {
        const [blockType] = (action.value ?? "").split(":");
        const section = blockTypeToSection(blockType);
        triggerRefresh(section);
        return;
      }
    };

    return registerFallbackOnAction(handleAction);
  }, [registerFallbackOnAction, setSelectedNodeId, triggerRefresh, router, courseId]);

  return (
    <div role="region" aria-label="Chat" className="flex h-full flex-col bg-background/80">
      <ChatHeader courseId={courseId} onClose={onClose} />

      <ChapterContextBanner courseId={courseId} />

      <MessageList messages={messages} />

      <ToolStatus status={toolStatus} />

      <GeneratedQuizCard courseId={courseId} />

      {!aiActionsEnabled ? <AiFeatureBlocked compact className="mx-3 mb-2" /> : null}

      <ChatInput courseId={courseId} disabled={!aiActionsEnabled} />
    </div>
  );
}
