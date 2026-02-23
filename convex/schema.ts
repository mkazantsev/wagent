import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    email: v.optional(v.string()),
    name: v.optional(v.string()),
  }).index("by_token", ["tokenIdentifier"]),

  chats: defineTable({
    userId: v.optional(v.id("users")),
    sessionId: v.string(),
    title: v.string(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_session", ["sessionId"]),

  messages: defineTable({
    chatId: v.id("chats"),
    role: v.union(
      v.literal("user"),
      v.literal("assistant"),
      v.literal("tool")
    ),

    content: v.optional(v.string()),

    // Idempotency key - unique per message
    clientId: v.string(),

    // For assistant messages with tool calls
    toolCalls: v.optional(
      v.array(
        v.object({
          toolName: v.string(),
          toolArgs: v.any(),
          toolCallId: v.string(),
        })
      )
    ),

    // For tool result messages
    toolCallId: v.optional(v.string()),
    toolResult: v.optional(v.any()),

    // Metrics (assistant messages only)
    metrics: v.optional(
      v.object({
        promptTokens: v.number(),
        completionTokens: v.number(),
        latencyMs: v.number(),
      })
    ),

    createdAt: v.number(),
  })
    .index("by_chat", ["chatId"])
    .index("by_clientId", ["clientId"]),

  weatherCache: defineTable({
    // Normalized lat/lon (2 decimal places for ~1.1km accuracy)
    lat: v.number(),
    lon: v.number(),
    // Skinny weather data
    data: v.object({
      current: v.object({
        temperature: v.number(),
        apparentTemperature: v.number(),
        windSpeed: v.number(),
        weatherCode: v.number(),
        weatherDescription: v.string(),
      }),
      daily: v.array(v.object({
        date: v.string(),
        temperatureMax: v.number(),
        temperatureMin: v.number(),
        weatherCode: v.number(),
        weatherDescription: v.string(),
      })),
    }),
    // Metadata
    fetchedAt: v.number(),
    latencyMs: v.number(),
  }).index("by_lat_lon", ["lat", "lon"]),

  // Cache for geocoding results
  geocodeCache: defineTable({
    query: v.string(), // normalized lowercase query
    results: v.array(v.object({
      lat: v.number(),
      lon: v.number(),
      name: v.string(),
      country: v.optional(v.string()),
      admin1: v.optional(v.string()), // state/province
      population: v.optional(v.number()),
    })),
    fetchedAt: v.number(),
  }).index("by_query", ["query"]),

});