// Persistence for collected records. Each store function runs inside the
// caller's transaction: it upserts the batch by its stable identifier and
// marks records from the same source that were not seen again as inactive
// (they are kept, never deleted).

import type { Pool, PoolClient } from "pg";
import { contentHash } from "@/lib/scraper/text";
import { distanceM } from "@/lib/scraper/sources/overpass";
import { nameTokens } from "@/lib/scraper/sources/wikivoyage";
import type {
  CafeRecord,
  ClimateNormals,
  CulturalNoteRecord,
  DataKind,
  PackingEvidenceRecord,
  SourceKey,
} from "./types";

type Db = Pool | PoolClient;

const sourceIds = new Map<SourceKey, number>();

export async function sourceIdFor(db: Db, key: SourceKey) {
  if (!sourceIds.has(key)) {
    const { rows } = await db.query<{ sourceid: number }>("select sourceId from dataSources where sourceKey = $1", [key]);
    if (!rows[0]) throw new Error(`Unknown data source "${key}". Run npm run db:migrate.`);
    sourceIds.set(key, rows[0].sourceid);
  }
  return sourceIds.get(key)!;
}

// --- collection runs ------------------------------------------------------

export async function startRun(db: Db, sourceKey: SourceKey, destinationId: number, dataKind: DataKind) {
  const { rows } = await db.query<{ runid: number }>(
    `insert into collectionRuns (sourceId, destinationId, dataKind)
     values ($1, $2, $3) returning runId`,
    [await sourceIdFor(db, sourceKey), destinationId, dataKind],
  );
  return rows[0].runid;
}

export type RunOutcome = {
  status: "succeeded" | "partial" | "failed";
  recordsFound?: number;
  recordsStored?: number;
  recordsRejected?: number;
  errorMessage?: string | null;
  requestUrl?: string | null;
};

export async function finishRun(db: Db, runId: number, outcome: RunOutcome) {
  await db.query(
    `update collectionRuns
        set finishedAt = now(), status = $2, recordsFound = $3, recordsStored = $4,
            recordsRejected = $5, errorMessage = $6, requestUrl = $7
      where runId = $1`,
    [
      runId,
      outcome.status,
      outcome.recordsFound ?? 0,
      outcome.recordsStored ?? 0,
      outcome.recordsRejected ?? 0,
      outcome.errorMessage ?? null,
      outcome.requestUrl ?? null,
    ],
  );
}

// When data of this kind was last collected successfully from this source.
export async function lastSuccessfulRun(db: Db, destinationId: number, dataKind: DataKind, sourceKey: SourceKey) {
  const { rows } = await db.query<{ finishedat: Date | null }>(
    `select max(finishedAt) as finishedAt
       from collectionRuns
      where destinationId = $1 and dataKind = $2 and sourceId = $3 and status in ('succeeded', 'partial')`,
    [destinationId, dataKind, await sourceIdFor(db, sourceKey)],
  );
  return rows[0]?.finishedat ?? null;
}

// --- cafés -----------------------------------------------------------------

export async function storeCafes(
  db: PoolClient,
  destinationId: number,
  sourceKey: SourceKey,
  records: CafeRecord[],
  retrievedAt: Date,
) {
  const sourceId = await sourceIdFor(db, sourceKey);
  const { rows: source } = await db.query<{ name: string }>("select name from dataSources where sourceId = $1", [sourceId]);
  for (const cafe of records) {
    await db.query(
      `insert into cafes (
         destinationId, name, address, priceLevel, sourceName, lastVerifiedAt, sourceId, externalId,
         sourceUrl, website, description, city, countryCode, latitude, longitude, categories,
         attributes, nearby, priceText, retrievedAt, sourceUpdatedAt, missingFields, isActive)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, true)
       on conflict (sourceId, externalId) do update set
         destinationId = excluded.destinationId, name = excluded.name, address = excluded.address,
         priceLevel = excluded.priceLevel, sourceName = excluded.sourceName,
         lastVerifiedAt = excluded.lastVerifiedAt, sourceUrl = excluded.sourceUrl,
         website = excluded.website, description = excluded.description, city = excluded.city,
         countryCode = excluded.countryCode, latitude = excluded.latitude, longitude = excluded.longitude,
         categories = excluded.categories, attributes = excluded.attributes, nearby = excluded.nearby,
         priceText = excluded.priceText, retrievedAt = excluded.retrievedAt,
         sourceUpdatedAt = excluded.sourceUpdatedAt, missingFields = excluded.missingFields,
         isActive = true`,
      [
        destinationId,
        cafe.name,
        cafe.address,
        cafe.priceLevel,
        source[0].name,
        cafe.lastVerifiedAt,
        sourceId,
        cafe.externalId,
        cafe.sourceUrl,
        cafe.website,
        cafe.description,
        cafe.city,
        cafe.countryCode,
        cafe.latitude,
        cafe.longitude,
        cafe.categories,
        JSON.stringify(cafe.attributes),
        JSON.stringify(cafe.nearby),
        cafe.priceText,
        retrievedAt,
        cafe.sourceUpdatedAt,
        cafe.missingFields,
      ],
    );
  }
  const deactivated = await db.query(
    `update cafes set isActive = false
      where destinationId = $1 and sourceId = $2 and isActive and not (externalId = any($3::text[]))`,
    [destinationId, sourceId, records.map((cafe) => cafe.externalId)],
  );
  return { stored: records.length, deactivated: deactivated.rowCount ?? 0 };
}

type CafeForLinking = {
  cafeid: number;
  sourcekey: SourceKey;
  name: string;
  latitude: string | null;
  longitude: string | null;
};

// Two records are the same café when their names share their distinctive
// words (ignoring "café", "coffee", "the", …) and either
//   * the listing has coordinates and the café is within 150 m (then one
//     name may contain the other: "Cafe Colombo" ~ "Confeitaria Colombo"), or
//   * the listing has no coordinates, the distinctive words are identical,
//     and exactly one café in the city has that name.
export function matchDuplicates(listings: CafeForLinking[], osm: CafeForLinking[]) {
  const links = new Map<number, number>();
  for (const listing of listings) {
    const tokens = new Set(nameTokens(listing.name));
    if (!tokens.size) continue;
    const located = listing.latitude !== null && listing.longitude !== null;
    const candidates = osm.filter((cafe) => {
      const other = new Set(nameTokens(cafe.name));
      if (!other.size) return false;
      const shared = [...tokens].filter((token) => other.has(token)).length;
      if (!located) return shared === tokens.size && shared === other.size;
      const contained = shared === Math.min(tokens.size, other.size);
      const similar = shared / Math.max(tokens.size, other.size) >= 0.6;
      return (
        (contained || similar) &&
        cafe.latitude !== null &&
        cafe.longitude !== null &&
        distanceM(Number(listing.latitude), Number(listing.longitude), Number(cafe.latitude), Number(cafe.longitude)) <= 150
      );
    });
    if (candidates.length === 1) links.set(listing.cafeid, candidates[0].cafeid);
  }
  return links;
}

export async function linkDuplicateCafes(db: PoolClient, destinationId: number) {
  const { rows } = await db.query<CafeForLinking>(
    `select c.cafeId, s.sourceKey, c.name, c.latitude, c.longitude
       from cafes c join dataSources s on s.sourceId = c.sourceId
      where c.destinationId = $1 and c.isActive`,
    [destinationId],
  );
  const links = matchDuplicates(
    rows.filter((row) => row.sourcekey === "wikivoyage"),
    rows.filter((row) => row.sourcekey === "osm-overpass"),
  );
  await db.query(
    `update cafes set canonicalCafeId = null
      where destinationId = $1 and canonicalCafeId is not null`,
    [destinationId],
  );
  for (const [duplicate, canonical] of links) {
    await db.query("update cafes set canonicalCafeId = $2 where cafeId = $1", [duplicate, canonical]);
  }
  return links.size;
}

// --- cultural notes ---------------------------------------------------------

export async function storeCulturalNotes(
  db: PoolClient,
  destinationId: number,
  sourceKey: SourceKey,
  notes: CulturalNoteRecord[],
  retrievedAt: Date,
) {
  const sourceId = await sourceIdFor(db, sourceKey);
  const { rows: source } = await db.query<{ name: string }>("select name from dataSources where sourceId = $1", [sourceId]);
  const hashes: string[] = [];
  for (const note of notes) {
    const hash = contentHash(note.description);
    if (hashes.includes(hash)) continue; // same text twice on one page
    hashes.push(hash);
    await db.query(
      `insert into culturalNotes (
         destinationId, topic, description, scopeNote, sourceName, sourceId, sourceUrl, sourceSection,
         category, contentHash, retrievedAt, sourceUpdatedAt, sortOrder, isActive)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true)
       on conflict (destinationId, sourceId, contentHash) do update set
         topic = excluded.topic, scopeNote = excluded.scopeNote, sourceName = excluded.sourceName,
         sourceUrl = excluded.sourceUrl, sourceSection = excluded.sourceSection,
         category = excluded.category, retrievedAt = excluded.retrievedAt,
         sourceUpdatedAt = excluded.sourceUpdatedAt, sortOrder = excluded.sortOrder, isActive = true`,
      [
        destinationId,
        note.topic.slice(0, 100),
        note.description,
        note.scopeNote,
        source[0].name,
        sourceId,
        note.sourceUrl,
        note.sourceSection.slice(0, 150),
        note.category,
        hash,
        retrievedAt,
        note.sourceUpdatedAt,
        note.sortOrder,
      ],
    );
  }
  const deactivated = await db.query(
    `update culturalNotes set isActive = false
      where destinationId = $1 and sourceId = $2 and isActive and not (contentHash = any($3::text[]))`,
    [destinationId, sourceId, hashes],
  );
  return { stored: hashes.length, deactivated: deactivated.rowCount ?? 0 };
}

// --- packing evidence -------------------------------------------------------

export async function storePackingEvidence(
  db: PoolClient,
  destinationId: number,
  sourceKey: SourceKey,
  items: PackingEvidenceRecord[],
  retrievedAt: Date,
) {
  const sourceId = await sourceIdFor(db, sourceKey);
  for (const item of items) {
    const result = await db.query(
      `insert into destinationPackingItems (destinationId, itemId, note, sourceId, sourceUrl, evidence, retrievedAt, isActive)
       select $1, itemId, $3, $4, $5, $6, $7, true from packingItem where itemKey = $2
       on conflict (destinationId, itemId, sourceId) do update set
         note = excluded.note, sourceUrl = excluded.sourceUrl, evidence = excluded.evidence,
         retrievedAt = excluded.retrievedAt, isActive = true`,
      [destinationId, item.itemKey, item.note, sourceId, item.sourceUrl, item.evidence, retrievedAt],
    );
    if (!result.rowCount) throw new Error(`Packing item "${item.itemKey}" does not exist. Run npm run db:migrate.`);
  }
  const deactivated = await db.query(
    `update destinationPackingItems d set isActive = false
       from packingItem p
      where p.itemId = d.itemId and d.destinationId = $1 and d.sourceId = $2 and d.isActive
        and not (p.itemKey = any($3::text[]))`,
    [destinationId, sourceId, items.map((item) => item.itemKey)],
  );
  return { stored: items.length, deactivated: deactivated.rowCount ?? 0 };
}

// --- climate -----------------------------------------------------------------

export async function storeClimate(db: PoolClient, destinationId: number, normals: ClimateNormals, retrievedAt: Date) {
  const sourceId = await sourceIdFor(db, "open-meteo");
  for (const month of normals.months) {
    await db.query(
      `insert into destinationClimate (
         destinationId, month, avgHighC, avgLowC, precipitationMm, wetDays, snowDays, sunshineHours,
         yearFrom, yearTo, sourceId, sourceUrl, retrievedAt)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       on conflict (destinationId, month) do update set
         avgHighC = excluded.avgHighC, avgLowC = excluded.avgLowC,
         precipitationMm = excluded.precipitationMm, wetDays = excluded.wetDays,
         snowDays = excluded.snowDays, sunshineHours = excluded.sunshineHours,
         yearFrom = excluded.yearFrom, yearTo = excluded.yearTo, sourceId = excluded.sourceId,
         sourceUrl = excluded.sourceUrl, retrievedAt = excluded.retrievedAt`,
      [
        destinationId,
        month.month,
        month.avgHighC,
        month.avgLowC,
        month.precipitationMm,
        month.wetDays,
        month.snowDays,
        month.sunshineHours,
        normals.yearFrom,
        normals.yearTo,
        sourceId,
        normals.sourceUrl,
        retrievedAt,
      ],
    );
  }
  return { stored: normals.months.length, deactivated: 0 };
}
