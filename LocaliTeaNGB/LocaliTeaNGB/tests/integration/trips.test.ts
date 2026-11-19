// Accounts, trip ownership, preferences and generated results against the
// test database (seeded from the captured fixtures, no network needed).

import "../helpers/test-env";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "@/lib/db";
import { authenticate, createSession, createUser, deleteSession, EmailTakenError, userForSession } from "@/lib/auth/accounts";
import {
  createTrip,
  deleteTrip,
  getPreferences,
  getTrip,
  InputError,
  savePreferences,
  setPackingItemChecked,
  updateTrip,
} from "@/lib/server/trips";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { generateTripResults, getTripResults } from "@/lib/server/results";
import type { TripInputBody } from "@/lib/validation";
import { resetTestDatabase } from "../helpers/database";
import { destinationId, markFresh, seedGeneva } from "../helpers/seed";

let alice = 0;
let bob = 0;

before(async () => {
  await resetTestDatabase();
  await seedGeneva();
  alice = (await createUser("Alice", "alice@example.test", "correct horse 1")).id;
  bob = (await createUser("Bob", "bob@example.test", "battery staple 2")).id;
});

after(() => pool.end());

const nextYear = new Date().getUTCFullYear() + 1;
const genevaTrip = (overrides: Partial<TripInputBody> = {}): TripInputBody => ({
  citySlug: "geneva",
  startDate: `${nextYear}-07-10`,
  endDate: `${nextYear}-07-16`,
  priceRange: null,
  ageRange: null,
  alcohol: null,
  interests: [],
  activities: [],
  allergies: [],
  safety: [],
  ...overrides,
});

describe("accounts and sessions", () => {
  test("passwords are checked and emails are unique (case-insensitive)", async () => {
    assert.equal((await authenticate("ALICE@example.test", "correct horse 1"))?.id, alice);
    assert.equal(await authenticate("alice@example.test", "wrong password 1"), null);
    assert.equal(await authenticate("nobody@example.test", "whatever 123"), null);
    await assert.rejects(createUser("Again", "Alice@Example.test", "another pass 3"), EmailTakenError);
    const { rows } = await pool.query("select passwordHash from users where userId = $1", [alice]);
    assert.match(rows[0].passwordhash, /^scrypt\$/);
  });

  test("sessions are stored hashed and end on logout", async () => {
    const { token } = await createSession(alice);
    assert.equal((await userForSession(token))?.id, alice);
    const stored = await pool.query("select sessionId from sessions where userId = $1", [alice]);
    assert.ok(stored.rows.every((row) => row.sessionid !== token), "the raw token is never stored");
    await deleteSession(token);
    assert.equal(await userForSession(token), null);
  });

  test("expired sessions are rejected", async () => {
    const { token } = await createSession(alice);
    await pool.query("update sessions set expiresAt = now() - interval '1 minute' where userId = $1", [alice]);
    assert.equal(await userForSession(token), null);
  });
});

describe("preferences", () => {
  test("reusable preferences are saved and read back", async () => {
    await savePreferences(alice, { priceRange: "moderate", ageRange: "25-34", alcohol: false, interests: ["nature", "coffee-tea"], allergies: ["gluten"], safety: ["step-free"] }, "Alice A.");
    const saved = await getPreferences(alice);
    assert.deepEqual(saved, { priceRange: "moderate", ageRange: "25-34", alcohol: false, interests: ["coffee-tea", "nature"], allergies: ["gluten"], safety: ["step-free"] });
    // Saving again replaces the lists instead of adding duplicates.
    await savePreferences(alice, { ...saved, interests: ["nature"] });
    assert.deepEqual((await getPreferences(alice)).interests, ["nature"]);
  });

  test("unknown option keys are rejected", async () => {
    await assert.rejects(savePreferences(alice, { priceRange: null, ageRange: null, alcohol: null, interests: ["skydiving"], allergies: [], safety: [] }), InputError);
  });
});

describe("trips and ownership", () => {
  test("a trip can only be read or changed by its owner", async () => {
    const trip = await createTrip(alice, genevaTrip({ interests: ["nature"] }));
    assert.equal(trip.cityName, "Geneva");
    assert.equal(trip.countryName, "Switzerland");
    assert.equal((await getTrip(trip.id, alice))?.id, trip.id);
    assert.equal(await getTrip(trip.id, bob), null);
    assert.equal(await updateTrip(trip.id, bob, genevaTrip({ interests: ["photography"] })), null);
    assert.equal(await deleteTrip(trip.id, bob), false);
    assert.deepEqual((await getTrip(trip.id, alice))?.interests, ["nature"]);
    assert.equal(await getTripResults(trip.id, bob), null);
    assert.equal(await generateTripResults(trip.id, bob), null);
  });

  test("unsupported cities and unknown options are rejected", async () => {
    await assert.rejects(createTrip(alice, genevaTrip({ citySlug: "atlantis" })), /isn't supported/);
    await assert.rejects(createTrip(alice, genevaTrip({ citySlug: "switzerland" })), /isn't supported/, "a country is not a city");
    await assert.rejects(createTrip(alice, genevaTrip({ activities: ["skydiving"] })), InputError);
  });
});

describe("generated results", () => {
  test("results combine sourced cafés, packing items and etiquette", async () => {
    const trip = await createTrip(alice, genevaTrip({ interests: ["nature"], activities: ["city-walks"], safety: ["well-connected"] }));
    const results = (await generateTripResults(trip.id, alice))!;
    assert.equal(results.report?.isOutdated, false);
    assert.deepEqual(results.report?.warnings, []);
    assert.ok(results.cafes.length > 0);
    for (const cafe of results.cafes) {
      assert.ok(cafe.sources.length > 0 && cafe.sources.every((source) => source.url.startsWith("https://")));
      assert.ok(cafe.reasons.length > 0);
    }
    const adapter = results.packing.find((item) => item.itemKey === "power-adapter");
    assert.ok(adapter?.reasons.some((reason) => reason.sourceName?.startsWith("Wikipedia")));
    assert.ok(results.packing.some((item) => item.itemKey === "insect-repellent"), "ticks: April–October, trip in July");
    assert.equal(results.report?.weather.basis, "climate");
    assert.ok(results.culture.groups.length > 0);
    assert.ok(results.culture.groups.flatMap((group) => group.notes).some((note) => note.sourceName.startsWith("GOV.UK")));
  });

  test("different interests give different café results", async () => {
    const nature = await createTrip(alice, genevaTrip({ interests: ["nature"] }));
    const books = await createTrip(bob, genevaTrip({ interests: ["books-quiet"] }));
    const a = (await generateTripResults(nature.id, alice))!.cafes.slice(0, 5).map((cafe) => cafe.cafeId);
    const b = (await generateTripResults(books.id, bob))!.cafes.slice(0, 5).map((cafe) => cafe.cafeId);
    assert.notDeepEqual(a, b);
  });

  test("packing progress persists, survives regeneration and is owner-only", async () => {
    const trip = await createTrip(alice, genevaTrip());
    const first = (await generateTripResults(trip.id, alice))!;
    const adapter = first.packing.find((item) => item.itemKey === "power-adapter")!;
    assert.equal(await setPackingItemChecked(trip.id, bob, adapter.itemId, true), false);
    assert.equal(await setPackingItemChecked(trip.id, alice, adapter.itemId, true), true);

    const reloaded = (await getTripResults(trip.id, alice))!;
    assert.equal(reloaded.packing.find((item) => item.itemId === adapter.itemId)?.isChecked, true);

    // Change the trip: results are flagged as outdated until regenerated.
    await updateTrip(trip.id, alice, genevaTrip({ activities: ["hiking"] }));
    assert.equal((await getTripResults(trip.id, alice))!.report?.isOutdated, true);
    const regenerated = (await generateTripResults(trip.id, alice))!;
    assert.equal(regenerated.report?.isOutdated, false);
    assert.ok(regenerated.packing.some((item) => item.itemKey === "hiking-boots"));
    assert.equal(regenerated.packing.find((item) => item.itemId === adapter.itemId)?.isChecked, true);

    // Removing the activity removes its items on the next generation.
    await updateTrip(trip.id, alice, genevaTrip());
    const again = (await generateTripResults(trip.id, alice))!;
    assert.ok(!again.packing.some((item) => item.itemKey === "hiking-boots"));
  });

  test("changing travel dates changes seasonal packing items", async () => {
    const summer = await createTrip(alice, genevaTrip());
    const winter = await createTrip(alice, genevaTrip({ startDate: `${nextYear}-01-10`, endDate: `${nextYear}-01-16` }));
    const summerKeys = (await generateTripResults(summer.id, alice))!.packing.map((item) => item.itemKey);
    const winterKeys = (await generateTripResults(winter.id, alice))!.packing.map((item) => item.itemKey);
    assert.ok(winterKeys.includes("hat-gloves") && !summerKeys.includes("hat-gloves"));
    assert.ok(summerKeys.includes("insect-repellent") && !winterKeys.includes("insect-repellent"));
  });

  test("a slow source doesn't keep the user waiting", async () => {
    // Only Zürich's café data is missing; Overpass answers slowly with an error.
    await markFresh(await destinationId("zurich"), [
      ["cafes", "wikivoyage"],
      ["climate", "open-meteo"],
    ]);
    const slow = createServer((_request, response) => {
      setTimeout(() => {
        response.statusCode = 404;
        response.end();
      }, 600);
    });
    await new Promise<void>((resolve) => slow.listen(0, "127.0.0.1", resolve));
    const previous = process.env.OVERPASS_ENDPOINTS;
    process.env.OVERPASS_ENDPOINTS = `http://127.0.0.1:${(slow.address() as AddressInfo).port}/api/interpreter`;
    try {
      const trip = await createTrip(bob, genevaTrip({ citySlug: "zurich" }));
      const started = Date.now();
      const results = (await generateTripResults(trip.id, bob, { budgetMs: 100 }))!;
      assert.ok(Date.now() - started < 2000, "the guide is built without waiting for the source");
      assert.ok(results.report?.warnings.some((warning) => /slow to respond/.test(warning)));
      // Let the background attempt finish before the server closes.
      await new Promise((resolve) => setTimeout(resolve, 1500));
    } finally {
      process.env.OVERPASS_ENDPOINTS = previous;
      slow.close();
    }
  });

  test("a city without collected data gives clear empty states", async () => {
    const trip = await createTrip(alice, genevaTrip({ citySlug: "zurich" }));
    const results = (await generateTripResults(trip.id, alice, { refresh: "none" }))!;
    assert.equal(results.report?.weather.basis, "unavailable");
    assert.ok(results.report?.weather.problems.some((problem) => /hasn't been collected/.test(problem)));
    // No packing reason may claim weather data that doesn't exist. (Team
    // notes such as "Mountains get cold even in summer" can still appear,
    // labelled as team notes.)
    const reasons = results.packing.flatMap((item) => item.reasons);
    assert.ok(!reasons.some((reason) => reason.sourceName?.startsWith("Open-Meteo")));
    assert.ok(reasons.filter((reason) => /team note/i.test(reason.text)).every((reason) => reason.sourceName === "LocaliTea team note"));
    assert.equal(results.cafes.length, 0);
    assert.ok(results.report?.cafeSummary.messages.some((message) => /No cafés have been collected for Zürich/.test(message)));
  });
});
