import { v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { api, internal } from "./_generated/api";

// =============================================================================
// WMO Weather Code Map
// https://open-meteo.com/en/docs#weathervariables
// =============================================================================

const WMO_CODE_MAP: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

function getWeatherDescription(code: number): string {
  return WMO_CODE_MAP[code] ?? "Unknown";
}

// =============================================================================
// Coordinate Normalization (2 decimal places = ~1.1km accuracy)
// =============================================================================

function normalizeCoordinate(coord: number): number {
  return Math.round(coord * 100) / 100;
}

// =============================================================================
// Validators for weather data
// =============================================================================

const weatherDataValidator = v.object({
  current: v.object({
    temperature: v.number(),
    apparentTemperature: v.number(),
    windSpeed: v.number(),
    weatherCode: v.number(),
    weatherDescription: v.string(),
  }),
  daily: v.array(
    v.object({
      date: v.string(),
      temperatureMax: v.number(),
      temperatureMin: v.number(),
      weatherCode: v.number(),
      weatherDescription: v.string(),
    })
  ),
});

const geocodeResultValidator = v.object({
  lat: v.number(),
  lon: v.number(),
  name: v.string(),
  country: v.optional(v.string()),
  admin1: v.optional(v.string()),
  population: v.optional(v.number()),
});

// =============================================================================
// Type Definitions
// =============================================================================

type WeatherData = {
  current: {
    temperature: number;
    apparentTemperature: number;
    windSpeed: number;
    weatherCode: number;
    weatherDescription: string;
  };
  daily: Array<{
    date: string;
    temperatureMax: number;
    temperatureMin: number;
    weatherCode: number;
    weatherDescription: string;
  }>;
};

type GeocodeResult = {
  lat: number;
  lon: number;
  name: string;
  country?: string;
  admin1?: string;
  population?: number;
};

// =============================================================================
// Cache TTL Configuration
// =============================================================================

const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const GEOCODE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (locations don't change often)

// =============================================================================
// Internal Queries
// =============================================================================

/**
 * Check if we have fresh weather data in the cache
 */
export const checkWeatherCache = internalQuery({
  args: {
    lat: v.number(),
    lon: v.number(),
  },
  returns: v.union(
    v.object({
      data: weatherDataValidator,
      fetchedAt: v.number(),
      isFresh: v.boolean(),
    }),
    v.null()
  ),
  handler: async (ctx, args) => {
    const normalizedLat = normalizeCoordinate(args.lat);
    const normalizedLon = normalizeCoordinate(args.lon);

    const cached = await ctx.db
      .query("weatherCache")
      .withIndex("by_lat_lon", (q) =>
        q.eq("lat", normalizedLat).eq("lon", normalizedLon)
      )
      .order("desc")
      .first();

    if (!cached) {
      return null;
    }

    const now = Date.now();
    const isFresh = now - cached.fetchedAt < WEATHER_CACHE_TTL_MS;

    return {
      data: cached.data,
      fetchedAt: cached.fetchedAt,
      isFresh,
    };
  },
});

/**
 * Check geocoding cache for a location query
 */
export const checkGeocodeCache = internalQuery({
  args: {
    query: v.string(),
  },
  returns: v.union(
    v.object({
      results: v.array(geocodeResultValidator),
      fetchedAt: v.number(),
    }),
    v.null()
  ),
  handler: async (ctx, args) => {
    const normalizedQuery = args.query.toLowerCase().trim();

    const cached = await ctx.db
      .query("geocodeCache")
      .withIndex("by_query", (q) => q.eq("query", normalizedQuery))
      .first();

    if (!cached) {
      return null;
    }

    const now = Date.now();
    if (now - cached.fetchedAt > GEOCODE_CACHE_TTL_MS) {
      // Cache expired, but we can still use it as fallback
      return null;
    }

    return {
      results: cached.results,
      fetchedAt: cached.fetchedAt,
    };
  },
});

// =============================================================================
// Internal Mutations
// =============================================================================

/**
 * Save weather data to cache
 */
export const saveWeatherToCache = internalMutation({
  args: {
    lat: v.number(),
    lon: v.number(),
    data: weatherDataValidator,
    latencyMs: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const normalizedLat = normalizeCoordinate(args.lat);
    const normalizedLon = normalizeCoordinate(args.lon);

    // Delete old cache entry if exists
    const existing = await ctx.db
      .query("weatherCache")
      .withIndex("by_lat_lon", (q) =>
        q.eq("lat", normalizedLat).eq("lon", normalizedLon)
      )
      .first();

    if (existing) {
      await ctx.db.delete(existing._id);
    }

    // Insert new cache entry
    await ctx.db.insert("weatherCache", {
      lat: normalizedLat,
      lon: normalizedLon,
      data: args.data,
      fetchedAt: Date.now(),
      latencyMs: args.latencyMs,
    });

    return null;
  },
});

/**
 * Save geocoding results to cache
 */
export const saveGeocodeToCache = internalMutation({
  args: {
    query: v.string(),
    results: v.array(geocodeResultValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const normalizedQuery = args.query.toLowerCase().trim();

    // Delete old cache entry if exists
    const existing = await ctx.db
      .query("geocodeCache")
      .withIndex("by_query", (q) => q.eq("query", normalizedQuery))
      .first();

    if (existing) {
      await ctx.db.delete(existing._id);
    }

    // Insert new cache entry
    await ctx.db.insert("geocodeCache", {
      query: normalizedQuery,
      results: args.results,
      fetchedAt: Date.now(),
    });

    return null;
  },
});

// =============================================================================
// Public Actions (Tool Implementations)
// =============================================================================

/**
 * TOOL: searchLocation
 * Geocode a location string and return structured coordinates.
 * Handles ambiguity by returning the most populous result or asking for clarification.
 */
export const searchLocation = action({
  args: {
    query: v.string(),
  },
  returns: v.object({
    success: v.boolean(),
    result: v.optional(
      v.object({
        lat: v.number(),
        lon: v.number(),
        normalizedName: v.string(),
      })
    ),
    ambiguous: v.optional(
      v.object({
        message: v.string(),
        options: v.array(
          v.object({
            name: v.string(),
            lat: v.number(),
            lon: v.number(),
          })
        ),
      })
    ),
    error: v.optional(v.string()),
  }),
  handler: async (ctx, args) => {
    const query = args.query.trim();

    if (!query) {
      return {
        success: false,
        error: "Please provide a location to search for.",
      };
    }

    // Check cache first
    const cached = await ctx.runQuery(internal.weather.checkGeocodeCache, {
      query,
    });

    let results: GeocodeResult[];

    if (cached) {
      results = cached.results;
    } else {
      // Fetch from Open-Meteo Geocoding API
      const startTime = Date.now();

      try {
        const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
        url.searchParams.set("name", query);
        url.searchParams.set("count", "10");
        url.searchParams.set("language", "en");
        url.searchParams.set("format", "json");

        const response = await fetch(url.toString());

        if (!response.ok) {
          if (response.status === 503 || response.status === 502) {
            return {
              success: false,
              error:
                "The geocoding service is temporarily unavailable. Please try again later.",
            };
          }
          return {
            success: false,
            error: `Geocoding failed with status ${response.status}`,
          };
        }

        const data = await response.json();
        const latencyMs = Date.now() - startTime;

        console.log(`Geocoding API latency: ${latencyMs}ms for "${query}"`);

        if (!data.results || data.results.length === 0) {
          return {
            success: false,
            error: `No locations found matching "${query}". Please try a different search term.`,
          };
        }

        // Transform API response
        results = data.results.map(
          (r: {
            latitude: number;
            longitude: number;
            name: string;
            country?: string;
            admin1?: string;
            population?: number;
          }) => ({
            lat: r.latitude,
            lon: r.longitude,
            name: r.name,
            country: r.country,
            admin1: r.admin1,
            population: r.population,
          })
        );

        // Cache the results
        await ctx.runMutation(internal.weather.saveGeocodeToCache, {
          query,
          results,
        });
      } catch (error) {
        console.error("Geocoding error:", error);
        return {
          success: false,
          error: "Failed to connect to the geocoding service.",
        };
      }
    }

    // Handle ambiguity
    if (results.length > 1) {
      // Check if there are multiple distinct locations (not just variations)
      const uniqueLocations = results.filter((r, i, arr) => {
        // Consider locations distinct if they're more than ~50km apart
        return !arr.slice(0, i).some((existing) => {
          const latDiff = Math.abs(existing.lat - r.lat);
          const lonDiff = Math.abs(existing.lon - r.lon);
          return latDiff < 0.5 && lonDiff < 0.5;
        });
      });

      if (uniqueLocations.length > 1 && uniqueLocations.length <= 5) {
        // Sort by population (most populous first)
        const sorted = [...uniqueLocations].sort(
          (a, b) => (b.population ?? 0) - (a.population ?? 0)
        );
        const top = sorted[0];

        const formatLocation = (r: GeocodeResult) => {
          const parts = [r.name];
          if (r.admin1) parts.push(r.admin1);
          if (r.country) parts.push(r.country);
          return parts.join(", ");
        };

        // Return the most populous as default, but also provide alternatives
        return {
          success: true,
          result: {
            lat: normalizeCoordinate(top.lat),
            lon: normalizeCoordinate(top.lon),
            normalizedName: formatLocation(top),
          },
          ambiguous: {
            message: `Found multiple locations. Using ${formatLocation(top)} (most populous). Other options:`,
            options: sorted.slice(1, 4).map((r) => ({
              name: formatLocation(r),
              lat: normalizeCoordinate(r.lat),
              lon: normalizeCoordinate(r.lon),
            })),
          },
        };
      }
    }

    // Single result or very similar results - return the first one
    const result = results[0];
    const formatName = (r: GeocodeResult) => {
      const parts = [r.name];
      if (r.admin1) parts.push(r.admin1);
      if (r.country) parts.push(r.country);
      return parts.join(", ");
    };

    return {
      success: true,
      result: {
        lat: normalizeCoordinate(result.lat),
        lon: normalizeCoordinate(result.lon),
        normalizedName: formatName(result),
      },
    };
  },
});

// Type for weather cache query result
type WeatherCacheResult = {
  data: WeatherData;
  fetchedAt: number;
  isFresh: boolean;
} | null;

// Type for weather action result
type WeatherActionResult = {
  success: boolean;
  data?: WeatherData;
  cached?: boolean;
  cacheAge?: string;
  error?: string;
  latencyMs?: number;
};

/**
 * TOOL: getWeatherAtLocation
 * Fetch weather data for specific coordinates. Uses cache-first strategy.
 * Only accepts lat/lon, NOT location strings.
 */
export const getWeatherAtLocation = action({
  args: {
    lat: v.number(),
    lon: v.number(),
  },
  returns: v.object({
    success: v.boolean(),
    data: v.optional(weatherDataValidator),
    cached: v.optional(v.boolean()),
    cacheAge: v.optional(v.string()),
    error: v.optional(v.string()),
    latencyMs: v.optional(v.number()),
  }),
  handler: async (ctx, args): Promise<WeatherActionResult> => {
    const normalizedLat = normalizeCoordinate(args.lat);
    const normalizedLon = normalizeCoordinate(args.lon);

    // Check cache first
    const cached: WeatherCacheResult = await ctx.runQuery(
      internal.weather.checkWeatherCache,
      {
        lat: normalizedLat,
        lon: normalizedLon,
      }
    );

    if (cached?.isFresh) {
      const ageMinutes = Math.round(
        (Date.now() - cached.fetchedAt) / 1000 / 60
      );
      return {
        success: true,
        data: cached.data,
        cached: true,
        cacheAge: `${ageMinutes} minutes ago`,
      };
    }

    // Fetch fresh data from Open-Meteo
    const startTime = Date.now();

    try {
      const url = new URL("https://api.open-meteo.com/v1/forecast");
      url.searchParams.set("latitude", normalizedLat.toString());
      url.searchParams.set("longitude", normalizedLon.toString());
      url.searchParams.set(
        "current",
        "temperature_2m,apparent_temperature,wind_speed_10m,weather_code"
      );
      url.searchParams.set(
        "daily",
        "temperature_2m_max,temperature_2m_min,weather_code"
      );
      url.searchParams.set("forecast_days", "3");
      url.searchParams.set("timezone", "auto");

      const response = await fetch(url.toString());
      const latencyMs = Date.now() - startTime;

      console.log(
        `Weather API latency: ${latencyMs}ms for (${normalizedLat}, ${normalizedLon})`
      );

      if (!response.ok) {
        // API is down - try to return stale cache if available
        if (cached) {
          const ageMinutes = Math.round(
            (Date.now() - cached.fetchedAt) / 1000 / 60
          );
          return {
            success: true,
            data: cached.data,
            cached: true,
            cacheAge: `${ageMinutes} minutes ago (using cached data - weather service temporarily unavailable)`,
            error:
              "Note: Weather service is temporarily unavailable. Showing cached data.",
          };
        }

        return {
          success: false,
          error: `Weather service returned status ${response.status}. Please try again later.`,
        };
      }

      const rawData = await response.json();

      // Transform to skinny JSON
      const weatherData: WeatherData = {
        current: {
          temperature: rawData.current.temperature_2m,
          apparentTemperature: rawData.current.apparent_temperature,
          windSpeed: rawData.current.wind_speed_10m,
          weatherCode: rawData.current.weather_code,
          weatherDescription: getWeatherDescription(
            rawData.current.weather_code
          ),
        },
        daily: rawData.daily.time.slice(0, 3).map(
          (
            date: string,
            i: number
          ): {
            date: string;
            temperatureMax: number;
            temperatureMin: number;
            weatherCode: number;
            weatherDescription: string;
          } => ({
            date,
            temperatureMax: rawData.daily.temperature_2m_max[i],
            temperatureMin: rawData.daily.temperature_2m_min[i],
            weatherCode: rawData.daily.weather_code[i],
            weatherDescription: getWeatherDescription(
              rawData.daily.weather_code[i]
            ),
          })
        ),
      };

      // Save to cache
      await ctx.runMutation(internal.weather.saveWeatherToCache, {
        lat: normalizedLat,
        lon: normalizedLon,
        data: weatherData,
        latencyMs,
      });

      return {
        success: true,
        data: weatherData,
        cached: false,
        latencyMs,
      };
    } catch (error) {
      console.error("Weather fetch error:", error);

      // Try stale cache as fallback
      if (cached) {
        const ageMinutes = Math.round(
          (Date.now() - cached.fetchedAt) / 1000 / 60
        );
        return {
          success: true,
          data: cached.data,
          cached: true,
          cacheAge: `${ageMinutes} minutes ago (using cached data due to connection error)`,
          error: "Note: Could not refresh weather data. Showing cached data.",
        };
      }

      return {
        success: false,
        error: "Failed to connect to the weather service.",
      };
    }
  },
});

// =============================================================================
// Combined convenience action for AI tools
// =============================================================================

// Type for geocode action result
type GeocodeActionResult = {
  success: boolean;
  result?: {
    lat: number;
    lon: number;
    normalizedName: string;
  };
  ambiguous?: {
    message: string;
    options: Array<{
      name: string;
      lat: number;
      lon: number;
    }>;
  };
  error?: string;
};

// Type for combined weather action result
type CombinedWeatherResult = {
  success: boolean;
  location?: {
    name: string;
    lat: number;
    lon: number;
  };
  weather?: WeatherData;
  cached?: boolean;
  error?: string;
  ambiguousLocations?: Array<{
    name: string;
    lat: number;
    lon: number;
  }>;
};

/**
 * Combined action that does geocoding + weather fetch in one call.
 * Useful when you want a simpler tool interface.
 */
export const getWeatherForLocation = action({
  args: {
    location: v.string(),
  },
  returns: v.object({
    success: v.boolean(),
    location: v.optional(
      v.object({
        name: v.string(),
        lat: v.number(),
        lon: v.number(),
      })
    ),
    weather: v.optional(weatherDataValidator),
    cached: v.optional(v.boolean()),
    error: v.optional(v.string()),
    ambiguousLocations: v.optional(
      v.array(
        v.object({
          name: v.string(),
          lat: v.number(),
          lon: v.number(),
        })
      )
    ),
  }),
  handler: async (ctx, args): Promise<CombinedWeatherResult> => {
    // First, geocode the location
    const geocodeResult: GeocodeActionResult = await ctx.runAction(
      api.weather.searchLocation,
      {
        query: args.location,
      }
    );

    if (!geocodeResult.success || !geocodeResult.result) {
      return {
        success: false,
        error: geocodeResult.error ?? "Failed to find location",
      };
    }

    const { lat, lon, normalizedName } = geocodeResult.result;

    // Then fetch weather
    const weatherResult: WeatherActionResult = await ctx.runAction(
      api.weather.getWeatherAtLocation,
      { lat, lon }
    );

    if (!weatherResult.success || !weatherResult.data) {
      return {
        success: false,
        location: { name: normalizedName, lat, lon },
        error: weatherResult.error ?? "Failed to fetch weather",
      };
    }

    return {
      success: true,
      location: { name: normalizedName, lat, lon },
      weather: weatherResult.data,
      cached: weatherResult.cached,
      ambiguousLocations: geocodeResult.ambiguous?.options,
    };
  },
});
