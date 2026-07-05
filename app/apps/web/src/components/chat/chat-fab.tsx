"use client";

import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatFabProps {
  open: boolean;
  onToggle: () => void;
  hasUnread?: boolean;
}

export function ChatFab({ open, onToggle, hasUnread }: ChatFabProps) {
  if (open) return null;

  return (
    <div
      className={cn(
        "group fixed bottom-6 right-0 z-50 flex h-14 items-center justify-end",
        /* Invisible hover bridge so the FAB stays open while the cursor moves onto it */
        "pl-20",
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label="Open chat"
        aria-expanded={false}
        className={cn(
          "relative flex shrink-0 items-center justify-center",
          "w-14 h-14 rounded-full",
          "translate-x-[calc(100%-0.875rem)]",
          "group-hover:translate-x-[-1.5rem] group-focus-within:translate-x-[-1.5rem]",
          "transition-transform duration-300 ease-out motion-reduce:transition-none",
          "hover:scale-105 active:scale-95",
          "bg-brand text-brand-foreground hover:bg-brand/90 shadow-lg hover:shadow-xl",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        )}
      >
        <MessageCircle className="size-5" aria-hidden="true" />
        {hasUnread ? (
          <span className="absolute top-1 right-1 size-3 rounded-full border-2 border-background bg-destructive" />
        ) : null}
      </button>
    </div>
  );
}
