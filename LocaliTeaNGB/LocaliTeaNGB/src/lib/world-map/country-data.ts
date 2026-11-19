import countryIndex from "./country-index.json";
import type { CountrySummary } from "./types";

export const countries: CountrySummary[] = countryIndex;
export const countryById = new Map(countries.map((country) => [country.id, country]));

export function normalizeCountryQuery(query: string): string {
  return query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const searchIndex = new Map<string, CountrySummary | null>();
for (const country of countries) {
  for (const alias of [country.name, country.id, country.iso3, ...country.aliases]) {
    if (!alias) continue;
    const key = normalizeCountryQuery(alias);
    const previous = searchIndex.get(key);
    searchIndex.set(key, previous !== undefined && previous?.id !== country.id ? null : country);
  }
}

/** Exact normalized aliases avoid silently selecting an ambiguous country. */
export function findCountry(query: string): CountrySummary | undefined {
  return searchIndex.get(normalizeCountryQuery(query)) ?? undefined;
}
