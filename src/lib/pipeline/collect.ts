// Data collection: fetch -> parse/normalize -> store, one unit per
// (destination, source, kind). Units whose data is still fresh are skipped;
// a failing source is logged and the remaining units continue.

import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { findPackingEvidence } from "./categorize";
import {
  finishRun,
  lastSuccessfulRun,
  linkDuplicateCafes,
  startRun,
  storeCafes,
  storeClimate,
  storeCulturalNotes,
  storePackingEvidence,
} from "./store";
import type { CafeRecord, DataKind, PackingEvidenceRecord, SourceKey } from "./types";
import { collectOsmCafes } from "@/lib/scraper/sources/overpass";
import {
  fetchWikivoyageArticle,
  parseCafeListings,
  parseCountryCulture,
  parseStayHealthy,
} from "@/lib/scraper/sources/wikivoyage";
import { fetchTravelAdvice, healthPassages, parseLawsAndCulture } from "@/lib/scraper/sources/govuk";
import { fetchMainsArticle, MAINS_URL, parseMainsRow } from "@/lib/scraper/sources/wikipedia-mains";
import { fetchClimateNormals } from "@/lib/scraper/sources/open-meteo";

// How long collected data counts as fresh before it is fetched again.
export const FRESH_FOR_DAYS: Record<DataKind, number> = { cafes: 14, culture: 30, packing: 30, climate: 180 };

const DAY_MS = 24 * 60 * 60 * 1000;

export type DestinationRow = {
  destinationid: number;
  slug: string;
  name: string;
  kind: "country" | "region" | "city";
  parentid: number | null;
  countrycode: string;
  latitude: string | null;
  longitude: string | null;
  timezone: string | null;
  searchradiusm: number | null;
  wikivoyagepage: string | null;
  wikivoyageextrapages: string[];
  govukslug: string | null;
};

export type UnitResult = {
  destination: string;
  source: SourceKey;
  kind: DataKind;
  status: "succeeded" | "partial" | "failed" | "skipped";
  found: number;
  stored: number;
  rejected: number;
  deactivated: number;
  message?: string;
};

type Parsed<T> = { records: T[]; rejected: number; requestUrl: string; warning?: string };

type Unit<T> = {
  destination: DestinationRow;
  source: SourceKey;
  kind: DataKind;
  fetch: () => Promise<Parsed<T>>;
  store: (client: PoolClient, records: T[], retrievedAt: Date) => Promise<{ stored: number; deactivated: number }>;
};

export type CollectOptions = {
  force?: boolean;
  // Only collect data that has never been collected (stale data is kept).
  onlyMissing?: boolean;
  kinds?: DataKind[];
  sources?: SourceKey[];
  onResult?: (result: UnitResult) => void;
};

async function runUnit<T>(unit: Unit<T>, options: CollectOptions): Promise<UnitResult> {
  const base = { destination: unit.destination.slug, source: unit.source, kind: unit.kind };
  const empty = { found: 0, stored: 0, rejected: 0, deactivated: 0 };

  if (!options.force) {
    const last = await lastSuccessfulRun(pool, unit.destination.destinationid, unit.kind, unit.source);
    if (last && Date.now() - last.getTime() < FRESH_FOR_DAYS[unit.kind] * DAY_MS) {
      return { ...base, ...empty, status: "skipped", message: `fresh (collected ${last.toISOString().slice(0, 10)})` };
    }
    if (last && options.onlyMissing) {
      return { ...base, ...empty, status: "skipped", message: `stale but present (collected ${last.toISOString().slice(0, 10)})` };
    }
  }

  const runId = await startRun(pool, unit.source, unit.destination.destinationid, unit.kind);
  let parsed: Parsed<T>;
  try {
    parsed = await unit.fetch();
  } catch (error) {
    const message = (error as Error).message;
    await finishRun(pool, runId, { status: "failed", errorMessage: message });
    return { ...base, ...empty, status: "failed", message };
  }

  // An empty result usually means the page changed or the source had a
  // problem; keep the existing data instead of deactivating all of it.
  if (!parsed.records.length) {
    const message = parsed.warning ?? "The source returned no usable records; existing data was kept.";
    await finishRun(pool, runId, {
      status: "partial",
      recordsRejected: parsed.rejected,
      errorMessage: message,
      requestUrl: parsed.requestUrl,
    });
    return { ...base, ...empty, rejected: parsed.rejected, status: "partial", message };
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    const { stored, deactivated } = await unit.store(client, parsed.records, new Date());
    await client.query("commit");
    const status = parsed.warning ? "partial" : "succeeded";
    await finishRun(pool, runId, {
      status,
      recordsFound: parsed.records.length + parsed.rejected,
      recordsStored: stored,
      recordsRejected: parsed.rejected,
      errorMessage: parsed.warning ?? null,
      requestUrl: parsed.requestUrl,
    });
    return {
      ...base,
      status,
      found: parsed.records.length + parsed.rejected,
      stored,
      rejected: parsed.rejected,
      deactivated,
      message: parsed.warning,
    };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    const message = `Could not store records: ${(error as Error).message}`;
    await finishRun(pool, runId, { status: "failed", errorMessage: message, requestUrl: parsed.requestUrl });
    return { ...base, ...empty, status: "failed", message };
  } finally {
    client.release();
  }
}

// Documents used by more than one unit (a country's Wikivoyage article is
// used for culture and for packing) are fetched once per collection.
function memoize() {
  const cache = new Map<string, Promise<unknown>>();
  return <T>(key: string, load: () => Promise<T>) => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key) as Promise<T>;
  };
}

function countryUnits(country: DestinationRow, memo: ReturnType<typeof memoize>) {
  const units: Unit<unknown>[] = [];
  const article = () => memo(`wikivoyage:${country.wikivoyagepage}`, () => fetchWikivoyageArticle(country.wikivoyagepage!));
  const advice = () => memo(`govuk:${country.govukslug}`, () => fetchTravelAdvice(country.govukslug!));

  if (country.wikivoyagepage) {
    units.push({
      destination: country,
      source: "wikivoyage",
      kind: "culture",
      fetch: async () => {
        const { url, html } = await article();
        const { notes, foundRespect } = parseCountryCulture(html, url);
        return {
          records: notes,
          rejected: 0,
          requestUrl: url,
          warning: foundRespect ? undefined : 'The article has no "Respect" section.',
        };
      },
      store: (client, records, at) =>
        storeCulturalNotes(client, country.destinationid, "wikivoyage", records as ReturnType<typeof parseCountryCulture>["notes"], at),
    });
    units.push({
      destination: country,
      source: "wikivoyage",
      kind: "packing",
      fetch: async () => {
        const { url, html } = await article();
        const evidence: PackingEvidenceRecord[] = findPackingEvidence(parseStayHealthy(html)).map(({ rule, evidence }) => ({
          itemKey: rule.itemKey,
          note: `${rule.label} in Wikivoyage's "Stay healthy" section.`,
          evidence,
          sourceUrl: `${url}#Stay_healthy`,
        }));
        return { records: evidence, rejected: 0, requestUrl: url };
      },
      store: (client, records, at) =>
        storePackingEvidence(client, country.destinationid, "wikivoyage", records as PackingEvidenceRecord[], at),
    });
  }

  if (country.govukslug) {
    units.push({
      destination: country,
      source: "govuk-fcdo",
      kind: "culture",
      fetch: async () => {
        const { advice: data, api, page } = await advice();
        return { records: parseLawsAndCulture(data, page), rejected: 0, requestUrl: api };
      },
      store: (client, records, at) =>
        storeCulturalNotes(client, country.destinationid, "govuk-fcdo", records as ReturnType<typeof parseLawsAndCulture>, at),
    });
    units.push({
      destination: country,
      source: "govuk-fcdo",
      kind: "packing",
      fetch: async () => {
        const { advice: data, api, page } = await advice();
        const passages = healthPassages(data, page);
        const evidence: PackingEvidenceRecord[] = findPackingEvidence(passages.map((passage) => passage.text)).map(
          ({ rule, evidence }) => ({
            itemKey: rule.itemKey,
            note: `${rule.label} in GOV.UK travel advice.`,
            evidence,
            sourceUrl: passages.find((passage) => passage.text.includes(evidence.slice(0, 40)))?.sourceUrl ?? page,
          }),
        );
        return { records: evidence, rejected: 0, requestUrl: api };
      },
      store: (client, records, at) =>
        storePackingEvidence(client, country.destinationid, "govuk-fcdo", records as PackingEvidenceRecord[], at),
    });
  }

  units.push({
    destination: country,
    source: "wikipedia-mains",
    kind: "packing",
    fetch: async () => {
      const html = await memo("wikipedia:mains", fetchMainsArticle);
      const row = parseMainsRow(html, country.name);
      const records: PackingEvidenceRecord[] = row
        ? [
            {
              itemKey: "power-adapter",
              note: `Plug type${row.plugTypes.length > 1 ? "s" : ""} ${row.plugTypes.join(", ")}; ${row.voltage}, ${row.frequency}.`,
              evidence: row.row,
              sourceUrl: MAINS_URL,
            },
          ]
        : [];
      return {
        records,
        rejected: 0,
        requestUrl: MAINS_URL,
        warning: row ? undefined : `No row for ${country.name} in the plug type table.`,
      };
    },
    store: (client, records, at) =>
      storePackingEvidence(client, country.destinationid, "wikipedia-mains", records as PackingEvidenceRecord[], at),
  });
  return units;
}

function cityUnits(city: DestinationRow) {
  const units: Unit<unknown>[] = [];
  if (city.latitude === null || city.longitude === null || !city.searchradiusm) return units;
  const area = {
    cityName: city.name,
    countryCode: city.countrycode,
    latitude: Number(city.latitude),
    longitude: Number(city.longitude),
    radiusM: city.searchradiusm,
  };
  const storeAndLink = (source: SourceKey) => async (client: PoolClient, records: unknown[], at: Date) => {
    const result = await storeCafes(client, city.destinationid, source, records as CafeRecord[], at);
    await linkDuplicateCafes(client, city.destinationid);
    return result;
  };

  units.push({
    destination: city,
    source: "osm-overpass",
    kind: "cafes",
    fetch: async () => {
      const { records, rejected, requestUrl } = await collectOsmCafes(area);
      return { records, rejected: rejected.length, requestUrl };
    },
    store: storeAndLink("osm-overpass"),
  });

  const pages = [city.wikivoyagepage, ...city.wikivoyageextrapages].filter((page): page is string => Boolean(page));
  if (pages.length) {
    units.push({
      destination: city,
      source: "wikivoyage",
      kind: "cafes",
      fetch: async () => {
        const byId = new Map<string, CafeRecord>();
        let rejected = 0;
        const problems: string[] = [];
        for (const page of pages) {
          try {
            const { url, html } = await fetchWikivoyageArticle(page);
            const parsed = parseCafeListings(html, page, url, area);
            rejected += parsed.rejected.length;
            for (const record of parsed.records) byId.set(record.externalId, record);
          } catch (error) {
            problems.push(`${page}: ${(error as Error).message}`);
          }
        }
        if (problems.length === pages.length) throw new Error(problems.join(" | "));
        return {
          records: [...byId.values()],
          rejected,
          requestUrl: pages.join(", "),
          warning: problems.length ? `Some pages failed: ${problems.join(" | ")}` : undefined,
        };
      },
      store: storeAndLink("wikivoyage"),
    });
  }

  if (city.timezone) {
    units.push({
      destination: city,
      source: "open-meteo",
      kind: "climate",
      fetch: async () => {
        const normals = await fetchClimateNormals(area.latitude, area.longitude, city.timezone!);
        return { records: [normals], rejected: 0, requestUrl: normals.sourceUrl };
      },
      store: async (client, records, at) => storeClimate(client, city.destinationid, records[0] as Awaited<ReturnType<typeof fetchClimateNormals>>, at),
    });
  }
  return units;
}

const DESTINATION_COLUMNS = `destinationId, slug, name, kind, parentId, countryCode, latitude, longitude,
  timezone, searchRadiusM, wikivoyagePage, wikivoyageExtraPages, govukSlug`;

export async function loadCountries(slugs?: string[]) {
  const { rows } = await pool.query<DestinationRow>(
    `select ${DESTINATION_COLUMNS} from destinations
      where kind = 'country' and isSupported and ($1::text[] is null or slug = any($1))
      order by sortOrder, name`,
    [slugs?.length ? slugs : null],
  );
  return rows;
}

async function loadCities(countryId: number) {
  const { rows } = await pool.query<DestinationRow>(
    `select ${DESTINATION_COLUMNS} from destinations
      where parentId = $1 and isSupported
      order by sortOrder, name`,
    [countryId],
  );
  return rows;
}

// Units already being collected in this process (for example a background
// refresh while another user generates a guide) are joined, not repeated.
const inFlight = new Map<string, Promise<UnitResult>>();

function runUnitOnce(unit: Unit<unknown>, options: CollectOptions) {
  const key = `${unit.destination.destinationid}:${unit.kind}:${unit.source}`;
  const running = inFlight.get(key);
  if (running) return running;
  const promise = runUnit(unit, options).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

async function runUnits(units: Unit<unknown>[], options: CollectOptions) {
  const results: UnitResult[] = [];
  for (const unit of units) {
    if (options.kinds && !options.kinds.includes(unit.kind)) continue;
    if (options.sources && !options.sources.includes(unit.source)) continue;
    const result = await runUnitOnce(unit, options);
    options.onResult?.(result);
    results.push(result);
  }
  return results;
}

// Collect everything for the given countries (all supported ones by default).
export async function collectCountries(countrySlugs: string[] | undefined, options: CollectOptions = {}) {
  const countries = await loadCountries(countrySlugs);
  if (countrySlugs?.length && countries.length !== countrySlugs.length) {
    const found = countries.map((country) => country.slug);
    throw new Error(`Unsupported country: ${countrySlugs.filter((slug) => !found.includes(slug)).join(", ")}`);
  }
  const memo = memoize();
  const results: UnitResult[] = [];
  for (const country of countries) {
    results.push(...(await runUnits(countryUnits(country, memo), options)));
    for (const city of await loadCities(country.destinationid)) {
      results.push(...(await runUnits(cityUnits(city), options)));
    }
  }
  return results;
}

// Make sure one city (and its country) has data. With onlyMissing, only
// data that was never collected is fetched (used while a user waits);
// without it, stale data is refreshed too (used in the background).
// Data is kept, with a warning, when a source does not respond.
export async function ensureCityData(cityId: number, options: CollectOptions = {}) {
  const { rows } = await pool.query<DestinationRow>(
    `select ${DESTINATION_COLUMNS} from destinations where destinationId = $1`,
    [cityId],
  );
  const city = rows[0];
  if (!city || city.kind === "country" || city.parentid === null) {
    throw new Error("Trip results need a supported city.");
  }
  const country = (
    await pool.query<DestinationRow>(`select ${DESTINATION_COLUMNS} from destinations where destinationId = $1`, [
      city.parentid,
    ])
  ).rows[0];
  const memo = memoize();
  return [
    ...(await runUnits(countryUnits(country, memo), options)),
    ...(await runUnits(cityUnits(city), options)),
  ];
}
