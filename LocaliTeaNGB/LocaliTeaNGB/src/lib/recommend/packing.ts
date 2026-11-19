// Trip packing lists from explicit rules: weather (forecast for the trip
// dates when available, otherwise typical conditions for those months),
// planned activities, sourced destination evidence and the traveller's own
// relevant preferences. Every item carries the reasons it was added.

import type { ClimateMonth, ForecastDay } from "@/lib/pipeline/types";
import { monthsMentioned } from "@/lib/pipeline/categorize";
import type { Labels, Reason, TripInput } from "./types";

export type WeatherSource = { name: string; url: string; retrievedAt: string };

export type TripWeather = {
  forecast: { days: ForecastDay[]; source: WeatherSource } | null;
  climate: { months: ClimateMonth[]; yearFrom: number; yearTo: number; source: WeatherSource } | null;
  problems: string[];
};

export type DestinationEvidence = {
  itemKey: string;
  note: string | null;
  evidence: string | null;
  sourceName: string;
  sourceUrl: string | null;
  isEditorial: boolean;
};

export type PackingSuggestion = { itemKey: string; reasons: Reason[] };

export type WeatherSummary = {
  basis: "forecast" | "climate" | "forecast+climate" | "unavailable";
  lines: string[];
  sources: WeatherSource[];
  problems: string[];
};

// --- dates -------------------------------------------------------------------

export function tripDates(startDate: string, endDate: string) {
  const dates: string[] = [];
  const end = new Date(`${endDate}T00:00:00Z`);
  for (let day = new Date(`${startDate}T00:00:00Z`); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const daysInMonth = (month: number) => [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
const formatC = (value: number) => `${Math.round(value)}°C`.replace("-", "−");

// --- weather conditions ---------------------------------------------------------

type Conditions = {
  label: string; // "in the forecast for your dates" / "on average in July"
  source: WeatherSource;
  lowestC: number;
  highestC: number;
  dailyRangeC: number;
  wetShare: number;
  snowDays: number;
  uvMax: number | null;
  sunshineHours: number | null;
};

function forecastConditions(days: ForecastDay[], source: WeatherSource): Conditions | null {
  const usable = days.filter((day) => day.highC !== null && day.lowC !== null);
  if (!usable.length) return null;
  const wet = usable.filter((day) => (day.precipitationMm ?? 0) >= 1 || (day.precipitationProbability ?? 0) >= 60).length;
  const uv = usable.map((day) => day.uvIndexMax).filter((value): value is number => value !== null);
  return {
    label: `in the forecast for ${usable.length === 1 ? usable[0].date : `${usable[0].date} to ${usable.at(-1)!.date}`}`,
    source,
    lowestC: Math.min(...usable.map((day) => day.lowC!)),
    highestC: Math.max(...usable.map((day) => day.highC!)),
    dailyRangeC: usable.reduce((sum, day) => sum + (day.highC! - day.lowC!), 0) / usable.length,
    wetShare: wet / usable.length,
    snowDays: usable.filter((day) => (day.snowfallCm ?? 0) >= 1).length,
    uvMax: uv.length ? Math.max(...uv) : null,
    sunshineHours: null,
  };
}

function climateConditions(
  months: ClimateMonth[],
  dates: string[],
  yearFrom: number,
  yearTo: number,
  source: WeatherSource,
): Conditions | null {
  const daysPerMonth = new Map<number, number>();
  for (const date of dates) {
    const month = Number(date.slice(5, 7));
    daysPerMonth.set(month, (daysPerMonth.get(month) ?? 0) + 1);
  }
  const used = months.filter((month) => daysPerMonth.has(month.month));
  if (!used.length) return null;
  const total = dates.length;
  const weighted = (pick: (month: ClimateMonth) => number) =>
    used.reduce((sum, month) => sum + pick(month) * (daysPerMonth.get(month.month)! / total), 0);
  const sunshine = used.every((month) => month.sunshineHours !== null) ? weighted((month) => month.sunshineHours!) : null;
  const names = used.map((month) => MONTH_NAMES[month.month - 1]);
  return {
    label: `on average in ${names.join(" and ")} (${yearFrom}–${yearTo} data)`,
    source,
    lowestC: Math.min(...used.map((month) => month.avgLowC)),
    highestC: Math.max(...used.map((month) => month.avgHighC)),
    dailyRangeC: weighted((month) => month.avgHighC - month.avgLowC),
    wetShare: weighted((month) => month.wetDays / daysInMonth(month.month)),
    snowDays: used.reduce((sum, month) => sum + (month.snowDays / daysInMonth(month.month)) * daysPerMonth.get(month.month)!, 0),
    uvMax: null,
    sunshineHours: sunshine,
  };
}

type Suggest = (itemKey: string, reason: Reason) => void;

function weatherRules(c: Conditions, suggest: Suggest) {
  const reason = (text: string): Reason => ({ kind: "match", text, sourceName: c.source.name, sourceUrl: c.source.url });
  const lows = `Lows around ${formatC(c.lowestC)} ${c.label}.`;
  if (c.lowestC <= -5) {
    for (const item of ["insulated-jacket", "thermal-layers", "hat-gloves"]) suggest(item, reason(lows));
  } else if (c.lowestC <= 5) {
    for (const item of ["warm-layers", "hat-gloves"]) suggest(item, reason(lows));
  } else if (c.lowestC <= 12) {
    suggest("warm-layers", reason(lows));
  }
  if (c.dailyRangeC >= 12) {
    suggest("warm-layers", reason(`Days are about ${Math.round(c.dailyRangeC)}°C warmer than nights ${c.label}, so layers help.`));
  }
  if (c.highestC >= 25) suggest("light-clothing", reason(`Highs around ${formatC(c.highestC)} ${c.label}.`));
  if (c.highestC >= 28) suggest("sun-hat", reason(`Highs around ${formatC(c.highestC)} ${c.label}.`));
  if (c.wetShare >= 0.25) {
    const rain = `Rain on about ${Math.round(c.wetShare * 10)} of every 10 days ${c.label}.`;
    suggest("rain-jacket", reason(rain));
    if (c.wetShare >= 0.45) suggest("umbrella", reason(rain));
  }
  if (c.snowDays >= 0.5) {
    suggest("waterproof-boots", reason(`Snow (1 cm or more) on about ${Math.max(1, Math.round(c.snowDays))} day${Math.round(c.snowDays) > 1 ? "s" : ""} of your trip ${c.label}.`));
  }
  if (c.uvMax !== null && c.uvMax >= 6) {
    const uv = `UV index up to ${Math.round(c.uvMax)} ${c.label}.`;
    suggest("sunscreen", reason(uv));
    suggest("sunglasses", reason(uv));
  } else if (c.sunshineHours !== null && c.sunshineHours >= 8 && c.highestC >= 18) {
    const sun = `About ${Math.round(c.sunshineHours)} hours of sunshine a day ${c.label}.`;
    suggest("sunscreen", reason(sun));
    suggest("sunglasses", reason(sun));
  }
}

function summarize(c: Conditions, kind: "forecast" | "climate") {
  const parts = [
    `highs up to ${formatC(c.highestC)}`,
    `lows down to ${formatC(c.lowestC)}`,
    `rain on about ${Math.round(c.wetShare * 10)} of every 10 days`,
  ];
  if (c.snowDays >= 0.5) parts.push("some snow");
  if (c.uvMax !== null) parts.push(`UV index up to ${Math.round(c.uvMax)}`);
  const prefix = kind === "forecast" ? "Forecast" : "Typical conditions";
  return `${prefix} ${c.label}: ${parts.join(", ")}.`;
}

// --- activities and preferences -----------------------------------------------

const ACTIVITY_ITEMS: Record<string, { itemKey: string; text: string }[]> = {
  "city-walks": [
    { itemKey: "walking-shoes", text: "For the city walks you have planned." },
    { itemKey: "water-bottle", text: "Handy on long walks." },
  ],
  museums: [{ itemKey: "walking-shoes", text: "Museum visits mean hours on your feet." }],
  hiking: [
    { itemKey: "hiking-boots", text: "For the hiking you have planned." },
    { itemKey: "daypack", text: "To carry water, snacks and layers on hikes." },
    { itemKey: "water-bottle", text: "For the hiking you have planned." },
    { itemKey: "first-aid", text: "For blisters and small injuries on trails." },
  ],
  cycling: [
    { itemKey: "cycling-helmet", text: "For the cycling you have planned. Ask rental shops whether helmets are included." },
    { itemKey: "daypack", text: "To carry essentials while cycling." },
  ],
  "dining-out": [{ itemKey: "smart-outfit", text: "For the meals out you have planned." }],
  beach: [
    { itemKey: "swimwear", text: "For your beach days." },
    { itemKey: "quick-dry-towel", text: "For your beach days." },
    { itemKey: "sandals", text: "For your beach days." },
    { itemKey: "sunscreen", text: "Beach days mean long hours in the sun." },
  ],
};

const RULE = "LocaliTea packing rule";

export function buildPackingList(
  trip: TripInput & { countryName: string; govukSlug: string | null },
  weather: TripWeather,
  evidence: DestinationEvidence[],
  labels: Labels,
): { items: PackingSuggestion[]; weather: WeatherSummary } {
  const items = new Map<string, Reason[]>();
  const suggest: Suggest = (itemKey, reason) => {
    const reasons = items.get(itemKey) ?? [];
    if (!reasons.some((existing) => existing.text === reason.text)) reasons.push(reason);
    items.set(itemKey, reasons);
  };

  const dates = tripDates(trip.startDate, trip.endDate);
  const days = dates.length;

  // Essentials.
  suggest("passport", {
    kind: "match",
    text: `Check the entry requirements for ${trip.countryName} before you go.`,
    sourceName: trip.govukSlug ? "GOV.UK travel advice" : RULE,
    sourceUrl: trip.govukSlug ? `https://www.gov.uk/foreign-travel-advice/${trip.govukSlug}/entry-requirements` : undefined,
  });
  suggest("phone-charger", { kind: "match", text: "Everyday essential.", sourceName: RULE });
  suggest("outfits", {
    kind: "match",
    text: days > 7 ? `For ${days} days away: about 7 outfits, and plan to do laundry.` : `About ${days} outfit${days > 1 ? "s" : ""} for your ${days}-day trip.`,
    sourceName: RULE,
  });

  // Weather: forecast for covered dates, typical conditions for the rest.
  const lines: string[] = [];
  const sources: WeatherSource[] = [];
  const forecastDays = weather.forecast?.days ?? [];
  const covered = new Set(forecastDays.map((day) => day.date));
  const forecast = weather.forecast && forecastDays.length ? forecastConditions(forecastDays, weather.forecast.source) : null;
  if (forecast) {
    weatherRules(forecast, suggest);
    lines.push(summarize(forecast, "forecast"));
    sources.push(weather.forecast!.source);
  }
  const uncovered = dates.filter((date) => !covered.has(date));
  const climate =
    weather.climate && uncovered.length
      ? climateConditions(weather.climate.months, uncovered, weather.climate.yearFrom, weather.climate.yearTo, weather.climate.source)
      : null;
  if (climate) {
    weatherRules(climate, suggest);
    lines.push(summarize(climate, "climate"));
    sources.push(weather.climate!.source);
  }
  const problems = [...weather.problems];
  if (!forecast && !climate) {
    problems.push("No weather data is available for this trip, so the list has no weather-based items. Check a forecast before you pack.");
  } else if (!forecast) {
    lines.push("These are typical conditions, not a forecast. Check the forecast closer to your trip.");
  }
  const basis = forecast && climate ? "forecast+climate" : forecast ? "forecast" : climate ? "climate" : "unavailable";

  // Activities.
  for (const activity of trip.activities) {
    for (const { itemKey, text } of ACTIVITY_ITEMS[activity] ?? []) {
      suggest(itemKey, { kind: "match", text, sourceName: RULE });
    }
  }

  // Sourced destination evidence; seasonal evidence only for matching months.
  const tripMonths = new Set(dates.map((date) => Number(date.slice(5, 7))));
  for (const row of evidence) {
    if (row.isEditorial && !row.note) continue; // a team row without a note adds nothing to explain
    const months = row.evidence ? monthsMentioned(row.evidence) : null;
    if (months && !months.some((month) => tripMonths.has(month))) continue;
    const text = row.isEditorial
      ? `LocaliTea team note for ${trip.countryName}${row.note ? `: ${row.note}` : "."}`
      : `${row.note ?? ""}${row.evidence ? ` “${row.evidence}”` : ""}`.trim();
    suggest(row.itemKey, { kind: "match", text, sourceName: row.sourceName, sourceUrl: row.sourceUrl ?? undefined });
  }

  // Allergies: reminders only.
  if (trip.allergies.length) {
    const list = trip.allergies.map((key) => labels[key] ?? key).join(", ");
    suggest("allergy-card", {
      kind: "match",
      text: `You listed: ${list}. A card in the local language helps you explain this at cafés and restaurants.`,
      sourceName: RULE,
    });
    suggest("allergy-medication", { kind: "match", text: `You listed: ${list}. Bring any medication you normally carry for it.`, sourceName: RULE });
  }

  return {
    items: [...items.entries()].map(([itemKey, reasons]) => ({ itemKey, reasons })),
    weather: { basis, lines, sources, problems },
  };
}
