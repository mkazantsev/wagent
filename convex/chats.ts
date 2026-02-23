import {
  query,
  mutation,
} from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";

// =============================================================================
// Constants
// =============================================================================

const GUEST_MESSAGE_LIMIT = 5;

// =============================================================================
// Validators
// =============================================================================

const toolCallValidator = v.object({
  toolName: v.string(),
  toolArgs: v.any(),
  toolCallId: v.string(),
});

const metricsValidator = v.object({
  promptTokens: v.number(),
  completionTokens: v.number(),
  latencyMs: v.number(),
});

// =============================================================================
// Queries
// =============================================================================

/**
 * List all messages for a chat, ordered by creation time.
 * This is the source of truth for the frontend.
 */
export const listMessages = query({
  args: {
    chatId: v.id("chats"),
  },
  returns: v.array(
    v.object({
      _id: v.id("messages"),
      _creationTime: v.number(),
      chatId: v.id("chats"),
      role: v.union(
        v.literal("user"),
        v.literal("assistant"),
        v.literal("tool")
      ),
      content: v.optional(v.string()),
      clientId: v.string(),
      toolCalls: v.optional(v.array(toolCallValidator)),
      toolCallId: v.optional(v.string()),
      toolResult: v.optional(v.any()),
      metrics: v.optional(metricsValidator),
      createdAt: v.number(),
    })
  ),
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_chat", (q) => q.eq("chatId", args.chatId))
      .order("asc")
      .collect();

    return messages;
  },
});

/**
 * Get the current user based on Clerk authentication.
 */
export const getCurrentUser = query({
  args: {},
  returns: v.union(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      tokenIdentifier: v.string(),
      email: v.optional(v.string()),
      name: v.optional(v.string()),
    }),
    v.null()
  ),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return null;
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier)
      )
      .unique();

    return user;
  },
});

/**
 * Get or create a chat for a session.
 */
export const getChat = query({
  args: {
    sessionId: v.string(),
  },
  returns: v.union(
    v.object({
      _id: v.id("chats"),
      _creationTime: v.number(),
      userId: v.optional(v.id("users")),
      sessionId: v.string(),
      title: v.string(),
      createdAt: v.number(),
    }),
    v.null()
  ),
  handler: async (ctx, args) => {
    const chat = await ctx.db
      .query("chats")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .first();

    return chat ?? null;
  },
});

/**
 * Check whether a session is allowed to make another query.
 * Authenticated users are always allowed. Guest users are limited to
 * GUEST_MESSAGE_LIMIT messages, counted from the messages table.
 */
export const checkUsageLimit = query({
  args: {
    sessionId: v.string(),
  },
  returns: v.object({
    allowed: v.boolean(),
    count: v.number(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity) {
      return { allowed: true, count: 0 };
    }

    const chat = await ctx.db
      .query("chats")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .first();

    if (!chat) {
      return { allowed: true, count: 0 };
    }

    const allMessages = await ctx.db
      .query("messages")
      .withIndex("by_chat", (q) => q.eq("chatId", chat._id))
      .collect();

    const count = allMessages.filter((m) => m.role === "user").length;
    return {
      allowed: count < GUEST_MESSAGE_LIMIT,
      count,
    };
  },
});

// =============================================================================
// Mutations
// =============================================================================

/**
 * Get or create a chat for a session.
 * Links to user if authenticated.
 */
export const getOrCreateChat = mutation({
  args: {
    sessionId: v.string(),
  },
  returns: v.id("chats"),
  handler: async (ctx, args) => {
    // Get current user if authenticated
    const identity = await ctx.auth.getUserIdentity();
    let userId: Id<"users"> | undefined;

    if (identity) {
      const user = await ctx.db
        .query("users")
        .withIndex("by_token", (q) =>
          q.eq("tokenIdentifier", identity.tokenIdentifier)
        )
        .unique();
      userId = user?._id;
    }

    // Check for existing chat
    const existing = await ctx.db
      .query("chats")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .first();

    if (existing) {
      // If user is authenticated and chat was a guest chat, link it
      if (userId && existing.userId === undefined) {
        await ctx.db.patch(existing._id, { userId });
      }
      return existing._id;
    }

    // Create new chat
    const chatId = await ctx.db.insert("chats", {
      userId,
      sessionId: args.sessionId,
      title: "New Chat",
      createdAt: Date.now(),
    });

    return chatId;
  },
});

/**
 * Save a message with idempotency via clientId.
 * If a message with the same clientId exists, returns the existing ID.
 */
export const saveMessage = mutation({
  args: {
    chatId: v.id("chats"),
    clientId: v.string(),
    role: v.union(v.literal("user"), v.literal("assistant"), v.literal("tool")),
    content: v.optional(v.string()),
    toolCalls: v.optional(v.array(toolCallValidator)),
    toolCallId: v.optional(v.string()),
    toolResult: v.optional(v.any()),
    metrics: v.optional(metricsValidator),
  },
  returns: v.id("messages"),
  handler: async (ctx, args) => {
    // Idempotency check - return existing if found
    const existing = await ctx.db
      .query("messages")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .unique();

    if (existing) {
      return existing._id;
    }

    // Insert new message
    const messageId = await ctx.db.insert("messages", {
      chatId: args.chatId,
      clientId: args.clientId,
      role: args.role,
      content: args.content,
      toolCalls: args.toolCalls,
      toolCallId: args.toolCallId,
      toolResult: args.toolResult,
      metrics: args.metrics,
      createdAt: Date.now(),
    });

    return messageId;
  },
});

/**
 * Link the chat for this session to the authenticated user.
 * Called when a guest signs in so their chat history is preserved.
 */
export const adoptGuestSession = mutation({
  args: {
    sessionId: v.string(),
  },
  returns: v.object({
    adopted: v.number(),
  }),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { adopted: 0 };

    const user = await ctx.db
      .query("users")
      .withIndex("by_token", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier)
      )
      .unique();

    if (!user) return { adopted: 0 };

    const chat = await ctx.db
      .query("chats")
      .withIndex("by_session", (q) => q.eq("sessionId", args.sessionId))
      .first();

    if (chat && chat.userId === undefined) {
      await ctx.db.patch(chat._id, { userId: user._id });
      return { adopted: 1 };
    }

    return { adopted: 0 };
  },
});

/**
 * Update chat title (e.g., after first message).
 */
export const updateChatTitle = mutation({
  args: {
    chatId: v.id("chats"),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.chatId, { title: args.title });
    return null;
  },
});
