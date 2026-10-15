// Lookup tables (interests, activities, allergens, traveller safety
// preferences) and destinations, as used by forms and validation.

import { pool } from "@/lib/db";
import type { CountryDTO, Options } from "@/lib/dto";
import type { Labels } from "@/lib/recommend/types";

type LookupRow = { id: number; key: string; label: string };

export type Lookups = Options & {
  ids: {
    interests: Map<string, number>;
    activities: Map<string, number>;
    allergens: Map<string, number>;
    safety: Map<string, number>;
  };
  labels: Labels;
};

async function rows(sql: string) {
  return (await pool.query<LookupRow>(sql)).rows;
}

export async function getLookups(): Promise<Lookups> {
  const [interests, activities, allergens, safety] = await Promise.all([
    rows("select id, key, name as label from interests where isActive order by sortOrder, name"),
    rows("select activityId as id, key, name as label from activities where isActive order by sortOrder, name"),
    rows("select allergenId as id, key, type as label from allergens where isActive order by sortOrder, type"),
    rows("select id, key, label from safetyTopics where isActive and kind = 'traveler' order by sortOrder, label"),
  ]);
  const toOptions = (list: LookupRow[]) => list.map(({ key, label }) => ({ key, label }));
  const toIds = (list: LookupRow[]) => new Map(list.map((row) => [row.key, row.id]));
  return {
    interests: toOptions(interests),
    activities: toOptions(activities),
    allergens: toOptions(allergens),
    safety: toOptions(safety),
    ids: {
      interests: toIds(interests),
      activities: toIds(activities),
      allergens: toIds(allergens),
      safety: toIds(safety),
    },
    labels: Object.fromEntries([...interests, ...activities, ...allergens, ...safety].map((row) => [row.key, row.label])),
  };
}

export async function listDestinations(): Promise<CountryDTO[]> {
  const { rows: list } = await pool.query<{
    destinationid: number;
    slug: string;
    name: string;
    kind: string;
    parentid: number | null;
  }>(
    `select destinationId, slug, name, kind, parentId
       from destinations
      where isSupported
      order by sortOrder, name`,
  );
  return list
    .filter((row) => row.kind === "country")
    .map((country) => ({
      id: country.destinationid,
      slug: country.slug,
      name: country.name,
      cities: list
        .filter((row) => row.parentid === country.destinationid)
        .map((city) => ({ id: city.destinationid, slug: city.slug, name: city.name })),
    }));
}

export async function findCountry(slug: string) {
  return (await listDestinations()).find((country) => country.slug === slug) ?? null;
}
