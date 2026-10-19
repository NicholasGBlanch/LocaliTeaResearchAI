// Café personalization: different preference profiles must change results
// when (and only when) matching data exists.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { recommendCafes, scoreCafe, type CafeCandidate } from "@/lib/recommend/cafes";
import type { TripPreferences } from "@/lib/recommend/types";
import type { CafeRecord } from "@/lib/pipeline/types";
import { parseOverpass } from "@/lib/scraper/sources/overpass";
import { parseCafeListings, wikivoyageUrl } from "@/lib/scraper/sources/wikivoyage";
import { fixture, fixtureJson, GENEVA_AREA, OVERPASS_AREA } from "../helpers/fixtures";

const NONE: TripPreferences = {
  interests: [],
  activities: [],
  allergies: [],
  safety: [],
  priceRange: null,
  alcohol: null,
  ageRange: null,
};
const LABELS = { nature: "Nature", "books-quiet": "Books & quiet corners", "coffee-tea": "Coffee & tea", gluten: "Gluten", dairy: "Dairy" };

let nextId = 1;
function candidate(record: CafeRecord, source: string): CafeCandidate {
  return {
    cafeId: nextId++,
    name: record.name,
    address: record.address,
    city: record.city,
    website: record.website,
    description: record.description,
    categoriesBySource: record.categories.length ? [{ source, categories: record.categories }] : [],
    attributes: record.attributes,
    nearby: record.nearby,
    priceLevel: record.priceLevel,
    priceText: record.priceText,
    sources: [{ name: source, url: record.sourceUrl, retrievedAt: "2026-10-15T00:00:00Z", sourceUpdatedAt: null, lastVerifiedAt: null }],
  };
}

// Real Geneva data from the fixtures: OpenStreetMap cafés plus Wikivoyage listings.
const geneva = [
  ...parseOverpass(fixtureJson("overpass-geneva.json"), OVERPASS_AREA).records.map((record) => candidate(record, "OpenStreetMap")),
  ...parseCafeListings(fixture("wikivoyage-geneva.html"), "Geneva", wikivoyageUrl("Geneva"), GENEVA_AREA).records.map((record) =>
    candidate(record, "Wikivoyage"),
  ),
];

function synthetic(name: string, overrides: Partial<CafeCandidate>): CafeCandidate {
  return {
    cafeId: nextId++,
    name,
    address: "Somewhere 1",
    city: "Testville",
    website: null,
    description: null,
    categoriesBySource: [],
    attributes: {},
    nearby: {},
    priceLevel: null,
    priceText: null,
    sources: [{ name: "OpenStreetMap", url: `https://www.openstreetmap.org/node/${nextId}`, retrievedAt: "2026-10-15T00:00:00Z", sourceUpdatedAt: null, lastVerifiedAt: null }],
    ...overrides,
  };
}

describe("café recommendations with real Geneva data", () => {
  test("changing interests changes the top cafés", () => {
    const nature = recommendCafes(geneva, { ...NONE, interests: ["nature"] }, LABELS, "Geneva");
    const books = recommendCafes(geneva, { ...NONE, interests: ["books-quiet"] }, LABELS, "Geneva");
    assert.ok(nature.cafes[0].reasons.some((reason) => /park|outdoor|garden/i.test(reason.text)));
    assert.ok(books.cafes[0].reasons.some((reason) => /book|reading/i.test(reason.text)));
    const top = (list: typeof nature.cafes) => list.slice(0, 5).map((cafe) => cafe.cafeId).join(",");
    assert.notEqual(top(nature.cafes), top(books.cafes));
  });

  test("changing the budget changes how priced cafés are ranked", () => {
    const priced = geneva.filter((cafe) => cafe.priceLevel === 2);
    assert.ok(priced.length > 0, "the fixture has a mid-range listing");
    const budget = scoreCafe(priced[0], { ...NONE, priceRange: "budget" }, LABELS);
    const luxury = scoreCafe(priced[0], { ...NONE, priceRange: "luxury" }, LABELS);
    assert.equal(budget.matchStrength, "weak");
    assert.ok(budget.reasons.some((reason) => reason.kind === "conflict" && /above your budget/.test(reason.text)));
    assert.equal(luxury.matchStrength, "strong");
    assert.ok(luxury.score > budget.score);
  });

  test("a price range with no priced cafés is reported, not silently ignored", () => {
    const osmOnly = geneva.filter((cafe) => cafe.priceLevel === null);
    const { summary } = recommendCafes(osmOnly, { ...NONE, priceRange: "budget" }, LABELS, "Geneva");
    assert.ok(summary.messages.some((message) => /no price levels/.test(message)));
  });

  test("every recommended café explains itself", () => {
    const { cafes } = recommendCafes(geneva, { ...NONE, interests: ["nature", "coffee-tea"], safety: ["well-connected"] }, LABELS, "Geneva");
    for (const cafe of cafes.filter((item) => item.matchStrength === "strong")) {
      assert.ok(cafe.reasons.some((reason) => reason.kind === "match"));
    }
  });
});

describe("café scoring rules", () => {
  test("step-free access uses mapped wheelchair data", () => {
    const yes = synthetic("Access", { attributes: { wheelchair: "yes" } });
    const no = synthetic("Steps", { attributes: { wheelchair: "no" } });
    const unknown = synthetic("Unknown", {});
    const { cafes } = recommendCafes([no, unknown, yes], { ...NONE, safety: ["step-free"] }, LABELS, "Testville");
    assert.equal(cafes[0].name, "Access");
    assert.equal(cafes.find((cafe) => cafe.name === "Steps")?.matchStrength, "weak");
  });

  test("alcohol preference: No ranks alcohol venues lower, Skip ignores it", () => {
    const bar = synthetic("Café-bar", { attributes: { servesAlcohol: true }, categoriesBySource: [{ source: "OpenStreetMap", categories: ["coffee"] }] });
    const plain = synthetic("Coffee shop", { categoriesBySource: [{ source: "OpenStreetMap", categories: ["coffee"] }] });
    const no = recommendCafes([bar, plain], { ...NONE, interests: ["coffee-tea"], alcohol: false }, LABELS, "Testville");
    assert.equal(no.cafes[0].name, "Coffee shop");
    assert.equal(no.cafes.find((cafe) => cafe.name === "Café-bar")?.matchStrength, "weak");
    const skip = scoreCafe(bar, { ...NONE, interests: ["coffee-tea"] }, LABELS);
    assert.ok(!skip.reasons.some((reason) => /alcohol/i.test(reason.text)));
  });

  test("allergies add careful notes and never claim a place is allergen-free", () => {
    const glutenFree = synthetic("GF", { attributes: { diets: { glutenFree: "yes" } } });
    const scored = scoreCafe(glutenFree, { ...NONE, allergies: ["gluten"] }, LABELS);
    const note = scored.reasons.find((reason) => reason.kind === "note");
    assert.match(note!.text, /not mean food is free of gluten/);
    const { summary } = recommendCafes([glutenFree], { ...NONE, allergies: ["gluten"] }, LABELS, "Testville");
    assert.ok(summary.messages.some((message) => /not verified/.test(message)));
    for (const reason of scored.reasons) assert.doesNotMatch(reason.text, /allergen-free/);
  });

  test("too few strong matches are padded with clearly weaker ones", () => {
    const list = [
      synthetic("Park café", { nearby: { park: { name: "Green", distanceM: 30, type: "park" } } }),
      ...["A", "B", "C", "D", "E"].map((name) => synthetic(name, {})),
    ];
    const { cafes, summary } = recommendCafes(list, { ...NONE, interests: ["nature"] }, LABELS, "Testville");
    assert.equal(summary.strongCount, 1);
    assert.ok(summary.weakCount > 0);
    assert.equal(cafes[0].name, "Park café");
    assert.ok(cafes.slice(1).every((cafe) => cafe.matchStrength === "weak"));
    assert.ok(summary.messages.some((message) => /Only 1 café/.test(message)));
  });

  test("no preferences give general suggestions", () => {
    const { summary } = recommendCafes([synthetic("A", {})], NONE, LABELS, "Testville");
    assert.equal(summary.noPreferences, true);
    assert.ok(summary.messages.some((message) => /general suggestions/.test(message)));
  });

  test("one branch per chain", () => {
    const branches = ["1", "2", "3"].map((n) => synthetic(`Starbucks ${n}`, { attributes: { brand: "Starbucks" } }));
    const { cafes } = recommendCafes([...branches, synthetic("Independent", {})], NONE, LABELS, "Testville");
    assert.equal(cafes.filter((cafe) => cafe.name.startsWith("Starbucks")).length, 1);
  });
});
