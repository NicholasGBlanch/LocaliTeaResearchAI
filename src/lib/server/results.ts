// Generating and reading a trip's results. Generation refreshes stale
// source data for the trip's city, runs the recommendation rules and stores
// the outcome, so a saved trip shows the same results until it is
// regenerated. inputsHash records which trip inputs the results were built
// from; when the trip changes, the results are flagged as outdated.

import { pool } from "@/lib/db";
import type { CafeResultDTO, FreshnessDTO, PackingItemDTO, ResultsDTO } from "@/lib/dto";
import { classifyCulture } from "@/lib/pipeline/categorize";
import { ensureCityData, FRESH_FOR_DAYS, type UnitResult } from "@/lib/pipeline/collect";
import type { CafeAttributes, CafeNearby, DataKind } from "@/lib/pipeline/types";
import { recommendCafes, type CafeCandidate, type CafeSummary } from "@/lib/recommend/cafes";
import { CULTURE_LIMITATIONS, organizeCulture, type CultureNote } from "@/lib/recommend/culture";
import { buildPackingList, type DestinationEvidence, type TripWeather, type WeatherSummary } from "@/lib/recommend/packing";
import type { Reason } from "@/lib/recommend/types";
import { fetchForecast, FORECAST_DAYS } from "@/lib/scraper/sources/open-meteo";
import { sha256 } from "@/lib/scraper/text";
import { todayIso } from "@/lib/validation";
import { getLookups } from "./lookups";
import { getTrip, tripDTO, type TripRow } from "./trips";

export function inputsHash(trip: TripRow) {
  return sha256(
    JSON.stringify({
      city: trip.cityId,
      start: trip.startDate,
      end: trip.endDate,
      price: trip.priceRange,
      age: trip.ageRange,
      alcohol: trip.alcohol,
      interests: [...trip.interests].sort(),
      activities: [...trip.activities].sort(),
      allergies: [...trip.allergies].sort(),
      safety: [...trip.safety].sort(),
    }),
  );
}

// --- cafés ---------------------------------------------------------------------

type CafeRow = {
  cafeid: number;
  canonicalcafeid: number | null;
  sourcekey: string;
  sourcename: string;
  name: string;
  address: string | null;
  city: string | null;
  website: string | null;
  description: string | null;
  categories: string[];
  attributes: CafeAttributes;
  nearby: CafeNearby;
  pricelevel: number | null;
  pricetext: string | null;
  sourceurl: string | null;
  retrievedat: Date | null;
  sourceupdatedat: Date | null;
  lastverifiedat: Date | null;
  latitude: string | null;
  longitude: string | null;
};

const CAFE_COLUMNS = `c.cafeId, c.canonicalCafeId, s.sourceKey, s.name as sourceName, c.name, c.address, c.city,
  c.website, c.description, c.categories, c.attributes, c.nearby, c.priceLevel, c.priceText, c.sourceUrl,
  c.retrievedAt, c.sourceUpdatedAt, c.lastVerifiedAt, c.latitude, c.longitude`;

// Combine records of the same café from several sources: the canonical
// (OpenStreetMap) record wins, and listings fill in description and price.
export function mergeCafeRows(rows: CafeRow[]): CafeCandidate[] {
  const byId = new Map(rows.map((row) => [row.cafeid, row]));
  const groups = new Map<number, CafeRow[]>();
  for (const row of rows) {
    const key = row.canonicalcafeid !== null && byId.has(row.canonicalcafeid) ? row.canonicalcafeid : row.cafeid;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()].map(([id, group]) => {
    const base = byId.get(id)!;
    const ordered = [base, ...group.filter((row) => row.cafeid !== id)];
    const first = <T>(pick: (row: CafeRow) => T | null | undefined) =>
      ordered.map(pick).find((value) => value !== null && value !== undefined && value !== "") ?? null;
    const latitude = first((row) => row.latitude);
    const longitude = first((row) => row.longitude);
    return {
      cafeId: id,
      name: base.name,
      address: first((row) => row.address),
      city: first((row) => row.city),
      website: first((row) => row.website),
      description: first((row) => row.description),
      categoriesBySource: ordered
        .filter((row) => row.categories.length)
        .map((row) => ({ source: row.sourcename, categories: row.categories })),
      attributes: Object.assign({}, ...ordered.slice(1).map((row) => row.attributes), base.attributes),
      nearby: ordered.find((row) => Object.keys(row.nearby).length)?.nearby ?? {},
      priceLevel: first((row) => row.pricelevel),
      priceText: first((row) => row.pricetext),
      sources: ordered
        .filter((row) => row.sourceurl && row.retrievedat)
        .map((row) => ({
          name: row.sourcename,
          url: row.sourceurl!,
          retrievedAt: row.retrievedat!.toISOString(),
          sourceUpdatedAt: row.sourceupdatedat?.toISOString() ?? null,
          lastVerifiedAt: row.lastverifiedat?.toISOString() ?? null,
        })),
      latitude: latitude === null ? null : Number(latitude),
      longitude: longitude === null ? null : Number(longitude),
    };
  });
}

async function loadCafeCandidates(cityId: number) {
  const { rows } = await pool.query<CafeRow>(
    `select ${CAFE_COLUMNS}
       from cafes c join dataSources s using (sourceId)
      where c.destinationId = $1 and c.isActive and c.sourceUrl is not null`,
    [cityId],
  );
  return mergeCafeRows(rows);
}

// --- weather and packing evidence ------------------------------------------------

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function loadTripWeather(trip: TripRow): Promise<TripWeather> {
  const problems: string[] = [];
  const { rows } = await pool.query<{
    month: number;
    avghighc: string;
    avglowc: string;
    precipitationmm: string;
    wetdays: string;
    snowdays: string;
    sunshinehours: string | null;
    yearfrom: number;
    yearto: number;
    sourceurl: string;
    retrievedat: Date;
  }>("select * from destinationClimate where destinationId = $1 order by month", [trip.cityId]);
  const climate =
    rows.length === 12
      ? {
          months: rows.map((row) => ({
            month: row.month,
            avgHighC: Number(row.avghighc),
            avgLowC: Number(row.avglowc),
            precipitationMm: Number(row.precipitationmm),
            wetDays: Number(row.wetdays),
            snowDays: Number(row.snowdays),
            sunshineHours: row.sunshinehours === null ? null : Number(row.sunshinehours),
          })),
          yearFrom: rows[0].yearfrom,
          yearTo: rows[0].yearto,
          source: { name: "Open-Meteo historical weather", url: rows[0].sourceurl, retrievedAt: rows[0].retrievedat.toISOString() },
        }
      : null;
  if (!climate) problems.push(`Typical climate data for ${trip.cityName} hasn't been collected yet.`);

  let forecast: TripWeather["forecast"] = null;
  const today = todayIso();
  const inWindow = trip.startDate <= addDays(today, FORECAST_DAYS - 1) && trip.endDate >= today;
  if (inWindow && trip.latitude !== null && trip.longitude !== null && trip.timezone) {
    try {
      const { days, sourceUrl } = await fetchForecast(trip.latitude, trip.longitude, trip.timezone, trip.startDate, trip.endDate);
      if (days.length) forecast = { days, source: { name: "Open-Meteo forecast", url: sourceUrl, retrievedAt: new Date().toISOString() } };
    } catch (error) {
      problems.push(`The live forecast is unavailable right now (${(error as Error).message}), so typical conditions are used instead.`);
    }
  }
  return { forecast, climate, problems };
}

async function loadEvidence(countryId: number): Promise<DestinationEvidence[]> {
  const { rows } = await pool.query<{
    itemkey: string;
    note: string | null;
    evidence: string | null;
    sourcename: string;
    sourcekey: string;
    sourceurl: string | null;
  }>(
    `select p.itemKey, d.note, d.evidence, s.name as sourceName, s.sourceKey, coalesce(d.sourceUrl, s.homepageUrl) as sourceUrl
       from destinationPackingItems d
       join packingItem p using (itemId)
       join dataSources s using (sourceId)
      where d.destinationId = $1 and d.isActive
      order by s.sourceKey = 'localitea-editorial', p.itemKey`,
    [countryId],
  );
  return rows.map((row) => ({
    itemKey: row.itemkey,
    note: row.note,
    evidence: row.evidence,
    sourceName: row.sourcename,
    sourceUrl: row.sourceurl,
    isEditorial: row.sourcekey === "localitea-editorial",
  }));
}

// --- generation ---------------------------------------------------------------------

const KIND_LABELS: Record<DataKind, string> = {
  cafes: "Café data",
  culture: "Etiquette notes",
  packing: "Packing information",
  climate: "Climate data",
};

export async function collectionWarnings(results: UnitResult[]) {
  const problems = results.filter((result) => result.status === "failed" || result.status === "partial");
  if (!problems.length) return [];
  const { rows } = await pool.query<{ sourcekey: string; name: string }>("select sourceKey, name from dataSources");
  const names = new Map(rows.map((row) => [row.sourcekey, row.name]));
  return problems.map((result) => {
    const what = `${KIND_LABELS[result.kind]} from ${names.get(result.source) ?? result.source}`;
    return result.status === "failed"
      ? `${what} couldn't be refreshed: ${result.message} Previously collected data is shown where available.`
      : `${what}: ${result.message}`;
  });
}

const CATEGORY_ORDER = ["Documents", "Money", "Clothing", "Accessories", "Toiletries", "Health", "Electronics", "Gear"];

const reasonText = (reasons: Reason[]) => reasons.map((reason) => reason.text).join(" ");

// How long a user waits for data that has never been collected before the
// guide is built from whatever is stored so far.
export const COLLECTION_BUDGET_MS = 90_000;

export type GenerateOptions = {
  // "missing": fetch only data the city has never had (the default, used
  // while a user waits); "all": also refresh stale data; "none": no fetching.
  refresh?: "missing" | "all" | "none";
  budgetMs?: number;
};

export async function generateTripResults(tripId: number, userId: number, options: GenerateOptions = {}) {
  const trip = await getTrip(tripId, userId);
  if (!trip) return null;

  const warnings: string[] = [];
  const refresh = options.refresh ?? "missing";
  if (refresh !== "none") {
    const collection = ensureCityData(trip.cityId, { onlyMissing: refresh === "missing" });
    const outcome = await Promise.race([
      collection,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), options.budgetMs ?? COLLECTION_BUDGET_MS)),
    ]);
    if (outcome) {
      warnings.push(...(await collectionWarnings(outcome)));
    } else {
      // Keep collecting in the background; the next update will include it.
      collection.catch((error) => console.error("Background collection failed:", error));
      warnings.push(
        "Some sources are slow to respond, so this guide uses the data collected so far. Update the guide in a few minutes to include the rest.",
      );
    }
  }
  const lookups = await getLookups();

  const candidates = await loadCafeCandidates(trip.cityId);
  const { cafes, summary } = recommendCafes(candidates, trip, lookups.labels, trip.cityName);

  const weather = await loadTripWeather(trip);
  const packing = buildPackingList(trip, weather, await loadEvidence(trip.countryId), lookups.labels);

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into tripReport (tripId, generatedAt, inputsHash, weather, cafeSummary, warnings)
       values ($1, now(), $2, $3, $4, $5)
       on conflict (tripId) do update set
         generatedAt = now(), inputsHash = excluded.inputsHash, weather = excluded.weather,
         cafeSummary = excluded.cafeSummary, warnings = excluded.warnings`,
      [tripId, inputsHash(trip), JSON.stringify(packing.weather), JSON.stringify(summary), JSON.stringify(warnings)],
    );

    await client.query("delete from tripCafeRecommendation where tripId = $1", [tripId]);
    for (const [index, cafe] of cafes.entries()) {
      await client.query(
        `insert into tripCafeRecommendation (tripId, cafeId, rank, reasonText, matchStrength, score, reasons)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [tripId, cafe.cafeId, index + 1, reasonText(cafe.reasons), cafe.matchStrength, cafe.score, JSON.stringify(cafe.reasons)],
      );
    }

    // Keep the checked state of items that are still suggested.
    const { rows: catalog } = await client.query<{ itemid: number; itemkey: string; itemname: string; category: string }>(
      "select itemId, itemKey, itemName, category from packingItem where itemKey = any($1::text[])",
      [packing.items.map((item) => item.itemKey)],
    );
    const byKey = new Map(catalog.map((row) => [row.itemkey, row]));
    const items = packing.items
      .filter((item) => byKey.has(item.itemKey))
      .map((item) => ({ ...item, ...byKey.get(item.itemKey)! }))
      .sort(
        (a, b) =>
          CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.itemname.localeCompare(b.itemname),
      );
    await client.query("delete from tripPackingItem where tripId = $1 and not (itemId = any($2::int[]))", [
      tripId,
      items.map((item) => item.itemid),
    ]);
    for (const [index, item] of items.entries()) {
      await client.query(
        `insert into tripPackingItem (tripId, itemId, isChecked, reasonText, reasons, sortOrder)
         values ($1, $2, false, $3, $4, $5)
         on conflict (tripId, itemId) do update set
           reasonText = excluded.reasonText, reasons = excluded.reasons, sortOrder = excluded.sortOrder`,
        [tripId, item.itemid, reasonText(item.reasons), JSON.stringify(item.reasons), index],
      );
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return getTripResults(tripId, userId);
}

// --- reading -------------------------------------------------------------------------

function osmMapUrl(latitude: number | null | undefined, longitude: number | null | undefined) {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) return null;
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=19/${latitude}/${longitude}`;
}

export async function getTripResults(tripId: number, userId: number): Promise<ResultsDTO | null> {
  const trip = await getTrip(tripId, userId);
  if (!trip) return null;

  const [reportRows, recommendationRows, packingRows, noteRows, freshnessRows, sourceRows] = await Promise.all([
    pool.query<{ generatedat: Date; inputshash: string; weather: WeatherSummary; cafesummary: CafeSummary; warnings: string[] }>(
      "select generatedAt, inputsHash, weather, cafeSummary, warnings from tripReport where tripId = $1",
      [tripId],
    ),
    pool.query<{ cafeid: number; rank: number; matchstrength: "strong" | "weak"; reasons: Reason[] }>(
      "select cafeId, rank, matchStrength, reasons from tripCafeRecommendation where tripId = $1 order by rank",
      [tripId],
    ),
    pool.query<{ itemid: number; itemkey: string; itemname: string; category: string; ischecked: boolean; reasons: Reason[] }>(
      `select tp.itemId, p.itemKey, p.itemName, p.category, tp.isChecked, tp.reasons
         from tripPackingItem tp join packingItem p using (itemId)
        where tp.tripId = $1
        order by tp.sortOrder, p.itemName`,
      [tripId],
    ),
    pool.query<{
      noteid: number;
      topic: string;
      description: string;
      category: string | null;
      scopenote: string | null;
      sourcename: string;
      sourcekey: string;
      sourceurl: string | null;
      sourcesection: string | null;
      retrievedat: Date | null;
    }>(
      `select c.noteId, c.topic, c.description, c.category, c.scopeNote, s.name as sourceName, s.sourceKey,
              coalesce(c.sourceUrl, s.homepageUrl) as sourceUrl, c.sourceSection, c.retrievedAt
         from culturalNotes c join dataSources s using (sourceId)
        where c.destinationId = $1 and c.isActive
        order by s.sourceKey = 'localitea-editorial', c.sortOrder, c.noteId`,
      [trip.countryId],
    ),
    pool.query<{ datakind: DataKind; name: string; last: Date | null }>(
      `select r.dataKind, s.name, max(r.finishedAt) as last
         from collectionRuns r join dataSources s using (sourceId)
        where r.destinationId = any($1::int[]) and r.status in ('succeeded', 'partial')
        group by r.dataKind, s.name
        order by r.dataKind, s.name`,
      [[trip.cityId, trip.countryId]],
    ),
    pool.query<{ name: string; homepageurl: string | null; license: string | null; licenseurl: string | null; attribution: string | null }>(
      "select name, homepageUrl, license, licenseUrl, attribution from dataSources order by sourceId",
    ),
  ]);

  const report = reportRows.rows[0];
  const ids = recommendationRows.rows.map((row) => row.cafeid);
  const cafeRows = ids.length
    ? (
        await pool.query<CafeRow>(
          `select ${CAFE_COLUMNS} from cafes c join dataSources s using (sourceId)
            where c.cafeId = any($1::int[]) or c.canonicalCafeId = any($1::int[])`,
          [ids],
        )
      ).rows
    : [];
  const merged = new Map(mergeCafeRows(cafeRows).map((cafe) => [cafe.cafeId, cafe]));

  const cafes: CafeResultDTO[] = recommendationRows.rows
    .filter((row) => merged.has(row.cafeid))
    .map((row) => {
      const cafe = merged.get(row.cafeid)!;
      return {
        cafeId: cafe.cafeId,
        rank: row.rank,
        name: cafe.name,
        address: cafe.address,
        website: cafe.website,
        description: cafe.description,
        priceLevel: cafe.priceLevel,
        priceText: cafe.priceText,
        openingHours: cafe.attributes.openingHours ?? null,
        matchStrength: row.matchstrength,
        reasons: row.reasons,
        sources: cafe.sources,
        mapUrl: osmMapUrl(cafe.latitude, cafe.longitude),
      };
    });

  const packing: PackingItemDTO[] = packingRows.rows.map((row) => ({
    itemId: row.itemid,
    itemKey: row.itemkey,
    name: row.itemname,
    category: row.category,
    isChecked: row.ischecked,
    reasons: row.reasons,
  }));

  const notes: CultureNote[] = noteRows.rows.map((row) => ({
    noteId: row.noteid,
    topic: row.topic,
    description: row.description,
    category: row.category ?? classifyCulture(row.description, row.topic),
    scopeNote: row.scopenote,
    sourceName: row.sourcename,
    sourceUrl: row.sourceurl,
    sourceSection: row.sourcesection,
    retrievedAt: row.retrievedat?.toISOString() ?? null,
    isEditorial: row.sourcekey === "localitea-editorial",
  }));

  const now = Date.now();
  const freshness: FreshnessDTO[] = freshnessRows.rows.map((row) => ({
    kind: row.datakind,
    sourceName: row.name,
    lastRetrievedAt: row.last?.toISOString() ?? null,
    isStale: !row.last || now - row.last.getTime() > FRESH_FOR_DAYS[row.datakind] * 86_400_000,
  }));

  return {
    trip: tripDTO(trip),
    report: report
      ? {
          generatedAt: report.generatedat.toISOString(),
          isOutdated: report.inputshash !== inputsHash(trip),
          warnings: report.warnings,
          weather: report.weather,
          cafeSummary: report.cafesummary,
        }
      : null,
    cafes,
    packing,
    culture: { groups: organizeCulture(notes, trip), limitations: CULTURE_LIMITATIONS },
    freshness,
    sources: sourceRows.rows.map((row) => ({
      name: row.name,
      url: row.homepageurl,
      license: row.license,
      licenseUrl: row.licenseurl,
      attribution: row.attribution,
    })),
  };
}
