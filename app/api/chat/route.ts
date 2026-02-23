import { groq } from "@ai-sdk/groq";
import { streamText, tool, stepCountIs, convertToModelMessages } from "ai";
import { z } from "zod";
import { convex } from "@/lib/convex";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

// =============================================================================
// System Prompt
// =============================================================================

const SYSTEM_PROMPT = `You are a helpful weather assistant. You can look up weather information for any location worldwide.

IMPORTANT TOOL USAGE RULES:
1. To get weather for a location, you MUST first call "searchLocation" with the location name
2. Use the coordinates returned by searchLocation to call "getWeatherAtLocation"
3. NEVER try to guess coordinates - always use searchLocation first
4. If searchLocation returns ambiguous results, inform the user which location you're using

When presenting weather information:
- Always mention the full location name for clarity
- Present temperatures in a readable format
- Describe conditions in natural language
- Include the 3-day forecast if asked about upcoming weather
- If data is cached, you don't need to mention it unless relevant`;

// =============================================================================
// Zod Schemas for Tool Validation
// =============================================================================

const SearchLocationSchema = z.object({
  query: z
    .string()
    .describe(
      "The location to search for (city name, address, or place). Examples: 'London', 'New York City', 'Tokyo, Japan'"
    ),
});

const GetWeatherSchema = z.object({
  lat: z
    .number()
    .min(-90)
    .max(90)
    .describe("Latitude coordinate (obtained from searchLocation tool)"),
  lon: z
    .number()
    .min(-180)
    .max(180)
    .describe("Longitude coordinate (obtained from searchLocation tool)"),
});

// =============================================================================
// Tool Definitions
// =============================================================================

const weatherTools = {
  /**
   * TOOL: searchLocation
   * Geocodes a location string to coordinates.
   * MUST be called before getWeatherAtLocation to get lat/lon.
   */
  searchLocation: tool({
    description: `Search for a location by name and get its coordinates. 
This tool MUST be called first to convert a location name (like "London" or "New York") 
into latitude/longitude coordinates before fetching weather data.
Returns the normalized location name and coordinates.`,
    inputSchema: SearchLocationSchema,
    execute: async ({ query }: z.infer<typeof SearchLocationSchema>) => {
      const startTime = Date.now();

      try {
        const result = await convex.action(api.weather.searchLocation, {
          query,
        });

        const latencyMs = Date.now() - startTime;
        console.log(`[searchLocation] "${query}" completed in ${latencyMs}ms`);

        if (!result.success) {
          return {
            success: false,
            error: result.error,
            latencyMs,
          };
        }

        // Include ambiguity info if present
        if (result.ambiguous) {
          return {
            success: true,
            location: result.result,
            note: result.ambiguous.message,
            alternatives: result.ambiguous.options,
            latencyMs,
          };
        }

        return {
          success: true,
          location: result.result,
          latencyMs,
        };
      } catch (error) {
        console.error("[searchLocation] Error:", error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : "Unknown error occurred",
          latencyMs: Date.now() - startTime,
        };
      }
    },
  }),

  /**
   * TOOL: getWeatherAtLocation
   * Fetches weather data for specific coordinates.
   * REQUIRES lat/lon from searchLocation - does NOT accept location strings.
   */
  getWeatherAtLocation: tool({
    description: `Get current weather and 3-day forecast for specific coordinates.
IMPORTANT: This tool only accepts latitude and longitude coordinates. 
You MUST call searchLocation first to convert a location name to coordinates.
Do NOT pass location names like "London" - only pass numeric lat/lon values.`,
    inputSchema: GetWeatherSchema,
    execute: async ({ lat, lon }: z.infer<typeof GetWeatherSchema>) => {
      const startTime = Date.now();

      try {
        const result = await convex.action(api.weather.getWeatherAtLocation, {
          lat,
          lon,
        });

        const latencyMs = Date.now() - startTime;
        console.log(
          `[getWeatherAtLocation] (${lat}, ${lon}) completed in ${latencyMs}ms, cached: ${result.cached}`
        );

        if (!result.success) {
          return {
            success: false,
            error: result.error,
            latencyMs,
          };
        }

        // Return skinny weather data optimized for LLM consumption
        const data = result.data!;
        return {
          success: true,
          weather: {
            current: {
              temperature: `${data.current.temperature}°C`,
              feelsLike: `${data.current.apparentTemperature}°C`,
              wind: `${data.current.windSpeed} km/h`,
              conditions: data.current.weatherDescription,
            },
            forecast: data.daily.map(
              (day: {
                date: string;
                temperatureMax: number;
                temperatureMin: number;
                weatherDescription: string;
              }) => ({
                date: day.date,
                high: `${day.temperatureMax}°C`,
                low: `${day.temperatureMin}°C`,
                conditions: day.weatherDescription,
              })
            ),
          },
          cached: result.cached,
          cacheAge: result.cacheAge,
          latencyMs,
        };
      } catch (error) {
        console.error("[getWeatherAtLocation] Error:", error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : "Unknown error occurred",
          latencyMs: Date.now() - startTime,
        };
      }
    },
  }),
};

// =============================================================================
// API Route Handler
// =============================================================================

export async function POST(req: Request) {
  const { messages, sessionId, chatId, clientId } = await req.json();
  const startTime = Date.now();

  // Validate required fields
  if (!sessionId || !chatId || !clientId) {
    return new Response(
      JSON.stringify({
        error: "MISSING_FIELDS",
        message: "sessionId, chatId, and clientId are required",
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  // Single usage check - API is the enforcer
  try {
    const usage = await convex.query(api.chats.checkUsageLimit, { sessionId });
    if (!usage.allowed) {
      return new Response(
        JSON.stringify({
          error: "USAGE_LIMIT_EXCEEDED",
          message: `Guest users are limited to ${usage.count} messages. Please sign in to continue.`,
          count: usage.count,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
  } catch (error) {
    console.error("[checkUsageLimit] Error:", error);
    // Allow request to proceed if usage check fails
  }

  // Convert UIMessage[] from client to ModelMessage[] for the LLM
  const modelMessages = await convertToModelMessages(messages);

  const result = streamText({
    model: groq("llama-3.3-70b-versatile"),
    system: SYSTEM_PROMPT,
    messages: modelMessages,
    tools: weatherTools,
    stopWhen: stepCountIs(5),

    // Persist tool calls and results when detected
    onStepFinish: async ({ toolCalls, toolResults }) => {
      try {
        // Save assistant messages with tool call intent
        // toolCalls are present when the model decides to call tools
        if (toolCalls && toolCalls.length > 0) {
          for (const tc of toolCalls) {
            // Save assistant message with this tool call
            await convex.mutation(api.chats.saveMessage, {
              chatId: chatId as Id<"chats">,
              clientId: `${clientId}-toolcall-${tc.toolCallId}`,
              role: "assistant",
              toolCalls: [
                {
                  toolName: tc.toolName,
                  toolArgs: tc.input,
                  toolCallId: tc.toolCallId,
                },
              ],
            });
          }
        }

        // Save tool results
        // toolResults are present after tools have executed
        if (toolResults && toolResults.length > 0) {
          for (const toolResult of toolResults) {
            await convex.mutation(api.chats.saveMessage, {
              chatId: chatId as Id<"chats">,
              clientId: `${clientId}-toolresult-${toolResult.toolCallId}`,
              role: "tool",
              toolCallId: toolResult.toolCallId,
              toolResult: toolResult.output,
            });
          }
        }
      } catch (error) {
        console.error("[onStepFinish] Error saving message:", error);
      }
    },

    // Save final assistant response with metrics
    onFinish: async ({ text, usage: tokenUsage }) => {
      try {
        // Only save if there's actual text content (not just tool calls)
        if (text && text.trim()) {
          await convex.mutation(api.chats.saveMessage, {
            chatId: chatId as Id<"chats">,
            clientId: `${clientId}-final`,
            role: "assistant",
            content: text,
            metrics: {
              promptTokens: tokenUsage?.inputTokens ?? 0,
              completionTokens: tokenUsage?.outputTokens ?? 0,
              latencyMs: Date.now() - startTime,
            },
          });
        }
      } catch (error) {
        console.error("[onFinish] Error saving message:", error);
      }
    },
  });

  return result.toUIMessageStreamResponse();
}
