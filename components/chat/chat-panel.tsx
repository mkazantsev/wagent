"use client";

import { useState, useRef, useEffect, FormEvent, useMemo } from "react";
import { useChat, UIMessage } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useSession } from "@/hooks/use-session";
import { useSessionAdoption } from "@/hooks/use-session-adoption";
import { SignInButton } from "@clerk/nextjs";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MessageBubble, TypingIndicator } from "./message-bubble";
import { WeatherCard } from "./weather-card";

import { Send, AlertCircle, CloudSun, Plus } from "lucide-react";

// =============================================================================
// Chat Panel Component
// =============================================================================

export function ChatPanel() {
  const { sessionId, isLoading: sessionLoading, regenerateSession } = useSession();
  const [showSignIn, setShowSignIn] = useState(false);
  const [usageLimitReached, setUsageLimitReached] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-adopt guest sessions when user signs in
  useSessionAdoption();

  // Get or create chat for this session
  const chat = useQuery(
    api.chats.getChat,
    sessionId ? { sessionId } : "skip"
  );

  const createChat = useMutation(api.chats.getOrCreateChat);
  const saveMessage = useMutation(api.chats.saveMessage);

  // Convex messages are the source of truth
  const convexMessages = useQuery(
    api.chats.listMessages,
    chat?._id ? { chatId: chat._id } : "skip"
  );

  // Convert Convex messages to AI SDK format for context
  const aiMessages = useMemo((): UIMessage[] => {
    if (!convexMessages) return [];

    return convexMessages
      .filter(msg => msg.role !== "tool" && msg.content) // Only user/assistant with content
      .map(msg => ({
        id: msg._id,
        role: msg.role as "user" | "assistant",
        parts: [{ type: "text" as const, text: msg.content || "" }],
      }));
  }, [convexMessages]);

  // Manual input state (AI SDK 5.0 removed managed input)
  const [input, setInput] = useState("");

  // useChat for streaming
  const {
    status,
    error,
    sendMessage,
    setMessages,
  } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
    onError: (err) => {
      // Check if it's a usage limit error
      if (err.message.includes("USAGE_LIMIT_EXCEEDED")) {
        setUsageLimitReached(true);
        setShowSignIn(true);
      }
    },
  });

  // Derive loading state from status
  const isLoading = status === "streaming" || status === "submitted";

  // Sync AI SDK messages with Convex messages
  useEffect(() => {
    if (aiMessages.length > 0) {
      setMessages(aiMessages);
    }
  }, [aiMessages, setMessages]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [convexMessages, isLoading]);

  // Handle form submission
  const submit = async (e: FormEvent) => {
    e.preventDefault();

    if (!input.trim() || !sessionId) return;

    const messageContent = input.trim();
    setInput("");

    // Ensure chat exists
    let chatId = chat?._id;
    if (!chatId) {
      chatId = await createChat({ sessionId });
    }

    // Generate client ID for idempotency
    const clientId = crypto.randomUUID();

    // Optimistically save user message to Convex
    await saveMessage({
      chatId,
      clientId,
      role: "user",
      content: messageContent,
    });

    // Send to API with session info
    sendMessage({
      role: "user",
      parts: [{ type: "text", text: messageContent }],
    }, {
      body: {
        sessionId,
        chatId,
        clientId,
      },
    });
  };

  // Render messages from Convex
  const renderMessages = () => {
    if (!convexMessages || convexMessages.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-8">
          <CloudSun className="h-16 w-16 text-slate-600 mb-4" />
          <h2 className="text-xl font-semibold text-slate-300 mb-2">
            Weather Assistant
          </h2>
          <p className="text-slate-500 max-w-sm">
            Ask me about the weather anywhere in the world. Try "What's the weather in Tokyo?" or "Will it rain in London this week?"
          </p>
        </div>
      );
    }

    // Group tool results with their corresponding tool calls
    const processedMessages: React.ReactNode[] = [];
    const toolResultsMap = new Map<string, unknown>();

    // First pass: collect all tool results
    convexMessages.forEach((msg) => {
      if (msg.role === "tool" && msg.toolCallId) {
        toolResultsMap.set(msg.toolCallId, msg.toolResult);
      }
    });

    // Second pass: render messages
    convexMessages.forEach((msg) => {
      // Skip tool messages - they're rendered with their parent
      if (msg.role === "tool") return;

      // User message
      if (msg.role === "user") {
        processedMessages.push(
          <MessageBubble key={msg._id} role="user" content={msg.content} />
        );
        return;
      }

      // Assistant message with tool calls (show weather card)
      if (msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0) {
        msg.toolCalls.forEach((tc) => {
          const result = toolResultsMap.get(tc.toolCallId);
          const isWeatherTool = tc.toolName === "getWeatherAtLocation";

          if (isWeatherTool) {
            processedMessages.push(
              <MessageBubble key={`${msg._id}-${tc.toolCallId}`} role="assistant">
                <WeatherCard
                  data={result as any}
                  loading={!result}
                />
              </MessageBubble>
            );
          }
        });
        return;
      }

      // Assistant message with text content
      if (msg.role === "assistant" && msg.content) {
        processedMessages.push(
          <MessageBubble
            key={msg._id}
            role="assistant"
            content={msg.content}
          />
        );
      }
    });

    return processedMessages;
  };

  // Loading state
  if (sessionLoading) {
    return (
      <Card className="w-full max-w-2xl h-[600px] bg-slate-900 border-slate-800 flex items-center justify-center">
        <div className="text-slate-500">Loading...</div>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl h-[600px] bg-slate-900 border-slate-800 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CloudSun className="h-5 w-5 text-sky-500" />
          <span className="font-medium text-slate-200">Weather Chat</span>
        </div>
        <div className="flex items-center gap-2">
          {usageLimitReached && (
            <div className="flex items-center gap-2 text-amber-500 text-sm">
              <AlertCircle className="h-4 w-4" />
              <span>Sign in to continue</span>
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              regenerateSession();
              setMessages([]);
              setUsageLimitReached(false);
              setShowSignIn(false);
            }}
            className="text-slate-400 hover:text-slate-200 hover:bg-slate-800"
          >
            <Plus className="h-4 w-4 mr-1" />
            New Chat
          </Button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 min-h-0">
        <div className="space-y-4">
          {renderMessages()}
          {isLoading && <TypingIndicator />}
          {/* Scroll anchor */}
          <div ref={scrollRef} />
        </div>
      </div>

      {/* Sign In Modal/Banner */}
      {showSignIn && (
        <div className="px-4 py-3 bg-amber-900/20 border-t border-amber-800/30">
          <div className="flex items-center justify-between">
            <p className="text-sm text-amber-200">
              You've reached the free message limit. Sign in to continue chatting.
            </p>
            <SignInButton mode="modal">
              <Button size="sm" variant="secondary">
                Sign In
              </Button>
            </SignInButton>
          </div>
        </div>
      )}

      {/* Input */}
      <form onSubmit={submit} className="p-4 border-t border-slate-800">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about the weather..."
            disabled={isLoading || usageLimitReached}
            className="flex-1 bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500 focus-visible:ring-sky-500"
          />
          <Button
            type="submit"
            disabled={!input.trim() || isLoading || usageLimitReached}
            className="bg-sky-600 hover:bg-sky-700 text-white"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        {error && !usageLimitReached && (
          <p className="mt-2 text-sm text-red-400">
            {error.message || "Something went wrong. Please try again."}
          </p>
        )}
      </form>
    </Card>
  );
}
