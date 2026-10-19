// Shapes returned by the API and passed to client components. Types only,
// so client code can import them without pulling in server modules.

import type { Reason, PriceRange } from "@/lib/recommend/types";
import type { WeatherSummary } from "@/lib/recommend/packing";
import type { CafeSummary } from "@/lib/recommend/cafes";
import type { CultureGroup } from "@/lib/recommend/culture";
import type { AgeRange } from "@/lib/validation";

export type { Reason, PriceRange, WeatherSummary, CafeSummary, CultureGroup };

export type Option = { key: string; label: string };

export type Options = {
  interests: Option[];
  activities: Option[];
  allergens: Option[];
  safety: Option[];
};

export type CityDTO = { id: number; slug: string; name: string };

export type CountryDTO = { id: number; slug: string; name: string; cities: CityDTO[] };

export type UserDTO = { id: number; name: string | null; email: string };

export type PreferencesDTO = {
  priceRange: PriceRange | null;
  ageRange: AgeRange | null;
  alcohol: boolean | null;
  interests: string[];
  allergies: string[];
  safety: string[];
};

export type TripDTO = PreferencesDTO & {
  id: number;
  cityId: number;
  citySlug: string;
  cityName: string;
  countrySlug: string;
  countryName: string;
  startDate: string;
  endDate: string;
  activities: string[];
  createdAt: string;
  updatedAt: string;
  hasResults: boolean;
};

export type SourceRef = { name: string; url: string | null };

export type CafeResultDTO = {
  cafeId: number;
  rank: number;
  name: string;
  address: string | null;
  website: string | null;
  description: string | null;
  priceLevel: number | null;
  priceText: string | null;
  openingHours: string | null;
  matchStrength: "strong" | "weak";
  reasons: Reason[];
  sources: {
    name: string;
    url: string;
    retrievedAt: string;
    sourceUpdatedAt: string | null;
    lastVerifiedAt: string | null;
  }[];
  mapUrl: string | null;
};

export type PackingItemDTO = {
  itemId: number;
  itemKey: string;
  name: string;
  category: string;
  isChecked: boolean;
  reasons: Reason[];
};

export type FreshnessDTO = {
  kind: string;
  sourceName: string;
  lastRetrievedAt: string | null;
  isStale: boolean;
};

export type ResultsDTO = {
  trip: TripDTO;
  report: {
    generatedAt: string;
    isOutdated: boolean;
    warnings: string[];
    weather: WeatherSummary;
    cafeSummary: CafeSummary;
  } | null;
  cafes: CafeResultDTO[];
  packing: PackingItemDTO[];
  culture: { groups: CultureGroup[]; limitations: string };
  freshness: FreshnessDTO[];
  sources: { name: string; url: string | null; license: string | null; licenseUrl: string | null; attribution: string | null }[];
};
