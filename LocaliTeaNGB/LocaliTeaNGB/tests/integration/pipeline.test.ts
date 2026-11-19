// The data pipeline against a real (test) database: idempotent storage,
// de-duplication, freshness and source failures.

import "../helpers/test-env";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { ensureCityData } from "@/lib/pipeline/collect";
import { linkDuplicateCafes, storeCafes, storeCulturalNotes } from "@/lib/pipeline/store";
import type { CafeRecord } from "@/lib/pipeline/types";
import { collectionWarnings } from "@/lib/server/results";
import { resetTestDatabase } from "../helpers/database";
import { destinationId, seedGeneva } from "../helpers/seed";

let geneva = 0;
let zurich = 0;

before(async () => {
  await resetTestDatabase();
  ({ geneva } = await seedGeneva());
  zurich = await destinationId("zurich");
});

after(() => pool.end());

function cafe(externalId: string, name: string, extra: Partial<CafeRecord> = {}): CafeRecord {
  return {
    externalId,
    name,
    address: null,
    city: "Zürich",
    countryCode: "CH",
    latitude: 47.37,
    longitude: 8.54,
    website: null,
    sourceUrl: `https://www.openstreetmap.org/${externalId}`,
    description: null,
    categories: [],
    attributes: {},
    nearby: {},
    priceLevel: null,
    priceText: null,
    sourceUpdatedAt: null,
    lastVerifiedAt: null,
    missingFields: [],
    ...extra,
  };
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } finally {
    client.release();
  }
}

const count = async (sql: string, params: unknown[]) => Number((await pool.query(sql, params)).rows[0].count);

describe("storing collected records", () => {
  test("fixture data was stored with source metadata", async () => {
    const { rows } = await pool.query(
      `select count(*) filter (where sourceUrl is null or retrievedAt is null or sourceId is null) as missing, count(*) as total
         from cafes where destinationId = $1 and isActive`,
      [geneva],
    );
    assert.ok(Number(rows[0].total) > 10);
    assert.equal(Number(rows[0].missing), 0);
  });

  test("storing the same batch twice does not create duplicates", async () => {
    const batch = [cafe("node/1", "Café Un"), cafe("node/2", "Café Deux")];
    await inTransaction((client) => storeCafes(client, zurich, "osm-overpass", batch, new Date()));
    await inTransaction((client) => storeCafes(client, zurich, "osm-overpass", batch, new Date()));
    assert.equal(await count("select count(*) from cafes where destinationId = $1", [zurich]), 2);
  });

  test("records missing from a later batch are deactivated, not deleted", async () => {
    const result = await inTransaction((client) =>
      storeCafes(client, zurich, "osm-overpass", [cafe("node/1", "Café Un")], new Date()),
    );
    assert.equal(result.deactivated, 1);
    assert.equal(await count("select count(*) from cafes where destinationId = $1", [zurich]), 2);
    assert.equal(await count("select count(*) from cafes where destinationId = $1 and isActive", [zurich]), 1);
  });

  test("the same café from two sources is linked, not shown twice", async () => {
    const listing = (id: string, name: string, extra: Partial<CafeRecord> = {}) =>
      cafe(`Zurich#${id}`, name, { latitude: null, longitude: null, sourceUrl: `https://en.wikivoyage.org/wiki/Zurich#${id}`, ...extra });
    await inTransaction(async (client) => {
      await storeCafes(
        client,
        zurich,
        "osm-overpass",
        [
          cafe("node/1", "Café Un"),
          cafe("node/10", "Confeitaria Colombo", { latitude: 47.3701, longitude: 8.5401 }),
          cafe("node/20", "Tom N Toms", { latitude: 47.38, longitude: 8.55 }),
          cafe("node/21", "Tom N Toms", { latitude: 47.36, longitude: 8.53 }),
          cafe("node/30", "Vegan Lounge"),
        ],
        new Date(),
      );
      await storeCafes(
        client,
        zurich,
        "wikivoyage",
        [
          // 15 m away, one name contains the other: same place.
          listing("Cafe_Colombo", "Cafe Colombo", { latitude: 47.3702, longitude: 8.5402 }),
          // No coordinates, same distinctive name, one candidate: same place.
          listing("Un", "Un"),
          // No coordinates and two branches: ambiguous, so not linked.
          listing("Tom_N_Toms", "Tom N Toms Coffee"),
          // Only a shared word ("vegan"): a different place.
          listing("Vegan_House", "Vegan House Cafe"),
        ],
        new Date(),
      );
      return linkDuplicateCafes(client, zurich);
    });
    const { rows } = await pool.query(
      `select w.name as listing, o.name as canonical
         from cafes w join cafes o on o.cafeId = w.canonicalCafeId
        where w.destinationId = $1
        order by w.name`,
      [zurich],
    );
    assert.deepEqual(rows, [
      { listing: "Cafe Colombo", canonical: "Confeitaria Colombo" },
      { listing: "Un", canonical: "Café Un" },
    ]);
  });

  test("cultural notes are de-duplicated by their text", async () => {
    const note = {
      topic: "Punctuality",
      description: "Be punctual.",
      category: "punctuality",
      sourceUrl: "https://en.wikivoyage.org/wiki/Switzerland#Respect",
      sourceSection: "Respect",
      scopeNote: "test",
      sourceUpdatedAt: null,
      sortOrder: 0,
    };
    const stored = await inTransaction((client) =>
      storeCulturalNotes(client, zurich, "wikivoyage", [note, { ...note, description: "Be  punctual." }], new Date()),
    );
    assert.equal(stored.stored, 1);
  });
});

describe("collection runs", () => {
  test("fresh data is not fetched again", async () => {
    const results = await ensureCityData(geneva);
    assert.ok(results.length > 0);
    assert.ok(results.every((result) => result.status === "skipped"), JSON.stringify(results));
  });

  test("an unavailable source is logged as failed and existing data is kept", async () => {
    const before = await count("select count(*) from cafes where destinationId = $1 and isActive", [geneva]);
    const previous = process.env.OVERPASS_ENDPOINTS;
    process.env.OVERPASS_ENDPOINTS = "http://127.0.0.1:9/api/interpreter";
    try {
      const [result] = await ensureCityData(geneva, { sources: ["osm-overpass"], force: true });
      assert.equal(result.status, "failed");
      assert.match(result.message!, /No Overpass server answered/);

      const { rows } = await pool.query(
        `select status, errorMessage from collectionRuns where destinationId = $1 order by runId desc limit 1`,
        [geneva],
      );
      assert.equal(rows[0].status, "failed");
      assert.match(rows[0].errormessage, /No Overpass server answered/);
      assert.equal(await count("select count(*) from cafes where destinationId = $1 and isActive", [geneva]), before);

      const [warning] = await collectionWarnings([result]);
      assert.match(warning, /^Café data from OpenStreetMap couldn't be refreshed: .* Previously collected data is shown/);
    } finally {
      process.env.OVERPASS_ENDPOINTS = previous;
    }
  });
});
