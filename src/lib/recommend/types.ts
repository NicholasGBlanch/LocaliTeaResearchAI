// Shapes shared by the recommendation modules. Preferences use the stable
// lookup keys from the database (interests.key, activities.key, ...).

export type PriceRange = "budget" | "moderate" | "expensive" | "luxury";

export const PRICE_LEVELS: Record<PriceRange, number> = { budget: 1, moderate: 2, expensive: 3, luxury: 4 };

export type TripPreferences = {
  interests: string[];
  activities: string[];
  allergies: string[];
  safety: string[];
  priceRange: PriceRange | null;
  alcohol: boolean | null;
  ageRange: string | null;
};

export type TripInput = TripPreferences & {
  startDate: string; // YYYY-MM-DD
  endDate: string;
};

// Labels for messages, keyed like the lookup tables.
export type Labels = Record<string, string>;

export type Reason = {
  text: string;
  kind: "match" | "conflict" | "note";
  sourceName?: string;
  sourceUrl?: string;
};
