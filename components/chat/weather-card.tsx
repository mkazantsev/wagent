"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Cloud,
  CloudRain,
  CloudSnow,
  Sun,
  CloudSun,
  CloudFog,
  CloudLightning,
  Wind,
  Thermometer,
} from "lucide-react";

// =============================================================================
// Types
// =============================================================================

interface CurrentWeather {
  temperature: string;
  feelsLike: string;
  wind: string;
  conditions: string;
}

interface ForecastDay {
  date: string;
  high: string;
  low: string;
  conditions: string;
}

interface WeatherData {
  success: boolean;
  weather?: {
    current: CurrentWeather;
    forecast: ForecastDay[];
  };
  cached?: boolean;
  cacheAge?: string;
  latencyMs?: number;
  error?: string;
}

interface WeatherCardProps {
  data?: WeatherData;
  loading?: boolean;
  locationName?: string;
}

// =============================================================================
// Weather Icon Mapping
// =============================================================================

function getWeatherIcon(conditions: string) {
  const lower = conditions.toLowerCase();
  
  if (lower.includes("thunder")) return CloudLightning;
  if (lower.includes("rain") || lower.includes("drizzle") || lower.includes("shower")) return CloudRain;
  if (lower.includes("snow") || lower.includes("sleet")) return CloudSnow;
  if (lower.includes("fog") || lower.includes("mist")) return CloudFog;
  if (lower.includes("overcast") || lower.includes("cloudy")) return Cloud;
  if (lower.includes("partly") || lower.includes("mainly")) return CloudSun;
  if (lower.includes("clear") || lower.includes("sunny")) return Sun;
  
  return Cloud;
}

// =============================================================================
// Loading Skeleton
// =============================================================================

function WeatherCardSkeleton() {
  return (
    <Card className="w-72 bg-gradient-to-br from-slate-800 to-slate-900 border-slate-700">
      <CardHeader className="pb-2">
        <Skeleton className="h-5 w-32 bg-slate-700" />
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Current weather skeleton */}
        <div className="flex items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-full bg-slate-700" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-20 bg-slate-700" />
            <Skeleton className="h-4 w-28 bg-slate-700" />
          </div>
        </div>
        
        {/* Details skeleton */}
        <div className="flex gap-4 text-sm">
          <Skeleton className="h-4 w-20 bg-slate-700" />
          <Skeleton className="h-4 w-24 bg-slate-700" />
        </div>
        
        {/* Forecast skeleton */}
        <div className="border-t border-slate-700 pt-3 space-y-2">
          <Skeleton className="h-4 w-16 bg-slate-700" />
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex justify-between items-center">
              <Skeleton className="h-4 w-12 bg-slate-700" />
              <Skeleton className="h-4 w-4 rounded-full bg-slate-700" />
              <Skeleton className="h-4 w-16 bg-slate-700" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// =============================================================================
// Weather Card Component
// =============================================================================

export function WeatherCard({ data, loading, locationName }: WeatherCardProps) {
  if (loading || !data) {
    return <WeatherCardSkeleton />;
  }

  if (!data.success || !data.weather) {
    return (
      <Card className="w-72 bg-gradient-to-br from-red-900/50 to-slate-900 border-red-800/50">
        <CardContent className="pt-6">
          <p className="text-red-400 text-sm">
            {data.error || "Failed to load weather data"}
          </p>
        </CardContent>
      </Card>
    );
  }

  const { current, forecast } = data.weather;
  const WeatherIcon = getWeatherIcon(current.conditions);

  return (
    <Card className="w-72 bg-gradient-to-br from-slate-800 to-slate-900 border-slate-700 shadow-xl">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-slate-300">
          {locationName || "Weather"}
          {data.cached && (
            <span className="ml-2 text-xs text-slate-500">
              (cached {data.cacheAge})
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Current Weather */}
        <div className="flex items-center gap-4">
          <div className="p-2 bg-slate-700/50 rounded-full">
            <WeatherIcon className="h-10 w-10 text-sky-400" />
          </div>
          <div>
            <div className="text-3xl font-bold text-white">
              {current.temperature}
            </div>
            <div className="text-sm text-slate-400">{current.conditions}</div>
          </div>
        </div>

        {/* Details */}
        <div className="flex gap-4 text-sm text-slate-400">
          <div className="flex items-center gap-1">
            <Thermometer className="h-4 w-4" />
            <span>Feels {current.feelsLike}</span>
          </div>
          <div className="flex items-center gap-1">
            <Wind className="h-4 w-4" />
            <span>{current.wind}</span>
          </div>
        </div>

        {/* Forecast */}
        <div className="border-t border-slate-700 pt-3">
          <div className="text-xs text-slate-500 mb-2 uppercase tracking-wide">
            3-Day Forecast
          </div>
          <div className="space-y-2">
            {forecast.map((day) => {
              const DayIcon = getWeatherIcon(day.conditions);
              const date = new Date(day.date);
              const dayName = date.toLocaleDateString("en-US", {
                weekday: "short",
              });
              
              return (
                <div
                  key={day.date}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-slate-400 w-10">{dayName}</span>
                  <DayIcon className="h-4 w-4 text-slate-500" />
                  <span className="text-slate-300">
                    {day.high} / {day.low}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
