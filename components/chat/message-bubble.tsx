"use client";

import { cn } from "@/lib/utils";
import { User, Bot, Loader2 } from "lucide-react";

// =============================================================================
// Types
// =============================================================================

interface MessageBubbleProps {
  role: "user" | "assistant" | "tool";
  content?: string;
  isStreaming?: boolean;
  children?: React.ReactNode;
}

// =============================================================================
// Message Bubble Component
// =============================================================================

export function MessageBubble({
  role,
  content,
  isStreaming,
  children,
}: MessageBubbleProps) {
  const isUser = role === "user";
  const isAssistant = role === "assistant";

  return (
    <div
      className={cn(
        "flex gap-3 w-full",
        isUser ? "flex-row-reverse" : "flex-row"
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          "flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center",
          isUser
            ? "bg-sky-600"
            : isAssistant
              ? "bg-violet-600"
              : "bg-slate-600"
        )}
      >
        {isUser ? (
          <User className="h-4 w-4 text-white" />
        ) : (
          <Bot className="h-4 w-4 text-white" />
        )}
      </div>

      {/* Content */}
      <div
        className={cn(
          "flex flex-col gap-2 max-w-[80%]",
          isUser ? "items-end" : "items-start"
        )}
      >
        {/* Text content */}
        {content && (
          <div
            className={cn(
              "px-4 py-2.5 rounded-2xl",
              isUser
                ? "bg-sky-600 text-white rounded-br-sm"
                : "bg-slate-800 text-slate-100 rounded-bl-sm"
            )}
          >
            <p className="text-sm leading-relaxed whitespace-pre-wrap">
              {content}
            </p>
            {isStreaming && (
              <span className="inline-block w-1.5 h-4 ml-0.5 bg-current animate-pulse" />
            )}
          </div>
        )}

        {/* Children (for weather cards, etc.) */}
        {children}

        {/* Streaming indicator for assistant without content yet */}
        {isAssistant && !content && isStreaming && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 rounded-2xl rounded-bl-sm">
            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
            <span className="text-sm text-slate-400">Thinking...</span>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Typing Indicator
// =============================================================================

export function TypingIndicator() {
  return (
    <div className="flex gap-3">
      <div className="w-8 h-8 rounded-full bg-violet-600 flex items-center justify-center">
        <Bot className="h-4 w-4 text-white" />
      </div>
      <div className="px-4 py-3 bg-slate-800 rounded-2xl rounded-bl-sm">
        <div className="flex gap-1">
          <span className="w-2 h-2 bg-slate-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
          <span className="w-2 h-2 bg-slate-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
          <span className="w-2 h-2 bg-slate-500 rounded-full animate-bounce" />
        </div>
      </div>
    </div>
  );
}
