// Weather from Open-Meteo's documented APIs (CC BY 4.0, free non-commercial
// tier): a forecast for trips that start within the forecast window, and
// monthly climate normals computed from ten years of daily history.

import type { ClimateMonth, ClimateNormals, ForecastDay } from "@/lib/pipeline/types";
import { fetchJson, SourceError } from "../http";

const SOURCE = "Open-Meteo";
export const FORECAST_DAYS = 16;

type DailyVariable =
  | "temperature_2m_max"
  | "temperature_2m_min"
  | "precipitation_sum"
  | "snowfall_sum"
  | "sunshine_duration"
  | "precipitation_probability_max"
  | "uv_index_max";

export type DailySeries = { time: string[] } & Partial<Record<DailyVariable, (number | null)[]>>;

type DailyResponse = { daily?: DailySeries; error?: boolean; reason?: string };

const value = (daily: DailySeries, variable: DailyVariable, index: number) => daily[variable]?.[index] ?? null;

export function climateUrl(latitude: number, longitude: number, timezone: string, yearFrom: number, yearTo: number) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    start_date: `${yearFrom}-01-01`,
    end_date: `${yearTo}-12-31`,
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,sunshine_duration",
    timezone,
  });
  return `https://archive-api.open-meteo.com/v1/archive?${params}`;
}

const round = (value: number) => Math.round(value * 10) / 10;

export function computeNormals(daily: DailySeries, yearFrom: number, yearTo: number) {
  const years = yearTo - yearFrom + 1;
  const months: ClimateMonth[] = [];
  for (let month = 1; month <= 12; month++) {
    const highs: number[] = [];
    const lows: number[] = [];
    const sunshine: number[] = [];
    let precipitation = 0;
    let wetDays = 0;
    let snowDays = 0;
    daily.time.forEach((date, index) => {
      if (Number(date.slice(5, 7)) !== month) return;
      const high = value(daily, "temperature_2m_max", index);
      const low = value(daily, "temperature_2m_min", index);
      const rain = value(daily, "precipitation_sum", index);
      const snow = value(daily, "snowfall_sum", index);
      const sun = value(daily, "sunshine_duration", index);
      if (high !== null) highs.push(high);
      if (low !== null) lows.push(low);
      if (rain !== null) {
        precipitation += rain;
        if (rain >= 1) wetDays++;
      }
      if (snow !== null && snow >= 1) snowDays++; // at least 1 cm, not a trace
      if (sun !== null) sunshine.push(sun / 3600);
    });
    if (!highs.length || !lows.length) {
      throw new SourceError(`${SOURCE} returned no temperatures for month ${month}.`, SOURCE);
    }
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    months.push({
      month,
      avgHighC: round(average(highs)),
      avgLowC: round(average(lows)),
      precipitationMm: round(precipitation / years),
      wetDays: round(wetDays / years),
      snowDays: round(snowDays / years),
      sunshineHours: sunshine.length ? round(average(sunshine)) : null,
    });
  }
  return months;
}

// Normals for the last ten complete years.
export async function fetchClimateNormals(
  latitude: number,
  longitude: number,
  timezone: string,
  now = new Date(),
): Promise<ClimateNormals> {
  const yearTo = now.getUTCFullYear() - 1;
  const yearFrom = yearTo - 9;
  const url = climateUrl(latitude, longitude, timezone, yearFrom, yearTo);
  const response = await fetchJson<DailyResponse>(url, { source: SOURCE, kind: "api", timeoutMs: 60_000, minDelayMs: 1000 });
  if (response.error || !response.daily?.time?.length) {
    throw new SourceError(`${SOURCE} did not return climate data: ${response.reason ?? "empty response"}.`, SOURCE);
  }
  return { months: computeNormals(response.daily, yearFrom, yearTo), yearFrom, yearTo, sourceUrl: url };
}

export function forecastUrl(latitude: number, longitude: number, timezone: string) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,snowfall_sum,uv_index_max",
    forecast_days: String(FORECAST_DAYS),
    timezone,
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

// Forecast days that fall inside the trip. Empty when the trip is outside
// the forecast window.
export async function fetchForecast(
  latitude: number,
  longitude: number,
  timezone: string,
  startDate: string,
  endDate: string,
): Promise<{ days: ForecastDay[]; sourceUrl: string }> {
  const url = forecastUrl(latitude, longitude, timezone);
  const response = await fetchJson<DailyResponse>(url, { source: SOURCE, kind: "api", timeoutMs: 20_000, minDelayMs: 500 });
  if (response.error || !response.daily?.time) {
    throw new SourceError(`${SOURCE} did not return a forecast: ${response.reason ?? "empty response"}.`, SOURCE);
  }
  const daily = response.daily;
  const days = daily.time
    .map((date, index) => ({
      date,
      highC: value(daily, "temperature_2m_max", index),
      lowC: value(daily, "temperature_2m_min", index),
      precipitationMm: value(daily, "precipitation_sum", index),
      precipitationProbability: value(daily, "precipitation_probability_max", index),
      snowfallCm: value(daily, "snowfall_sum", index),
      uvIndexMax: value(daily, "uv_index_max", index),
    }))
    .filter((day) => day.date >= startDate && day.date <= endDate);
  return { days, sourceUrl: url };
}
