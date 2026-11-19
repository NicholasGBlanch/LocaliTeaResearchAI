// Parsers run against real, captured source excerpts (tests/fixtures).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseOverpass } from "@/lib/scraper/sources/overpass";
import {
  isCafeListing,
  lastEdited,
  parseCafeListings,
  parseCountryCulture,
  parseStayHealthy,
  wikivoyageUrl,
} from "@/lib/scraper/sources/wikivoyage";
import { healthPassages, parseLawsAndCulture, type TravelAdvice } from "@/lib/scraper/sources/govuk";
import { parseMainsRow } from "@/lib/scraper/sources/wikipedia-mains";
import { computeNormals, type DailySeries } from "@/lib/scraper/sources/open-meteo";
import { findPackingEvidence } from "@/lib/pipeline/categorize";
import { fixture, fixtureJson, GENEVA_AREA, OVERPASS_AREA, ULAANBAATAR_AREA } from "../helpers/fixtures";

describe("OpenStreetMap (Overpass) cafés", () => {
  const { records, rejected } = parseOverpass(fixtureJson("overpass-geneva.json"), OVERPASS_AREA);

  test("every stored café has a name, coordinates and a source URL", () => {
    assert.ok(records.length >= 10, `expected cafés in central Geneva, got ${records.length}`);
    for (const cafe of records) {
      assert.ok(cafe.name.length > 0);
      assert.ok(cafe.latitude !== null && cafe.longitude !== null);
      assert.match(cafe.sourceUrl, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);
      assert.match(cafe.externalId, /^(node|way|relation)\/\d+$/);
    }
  });

  test("records are de-duplicated by OSM id", () => {
    assert.equal(new Set(records.map((cafe) => cafe.externalId)).size, records.length);
  });

  test("unnamed cafés are rejected with a reason", () => {
    for (const item of rejected) assert.ok(["missing name", "missing coordinates"].includes(item.reason));
  });

  test("missing fields are recorded instead of guessed", () => {
    for (const cafe of records) {
      assert.ok(cafe.missingFields.includes("rating"), "OSM has no ratings");
      if (!cafe.address) assert.ok(cafe.missingFields.includes("address"));
      if (!cafe.website) assert.ok(cafe.missingFields.includes("website"));
      assert.equal(cafe.priceLevel, null, "OSM has no price levels");
    }
  });

  test("nearby features come with names and distances inside the limits", () => {
    const withPark = records.filter((cafe) => cafe.nearby.park);
    assert.ok(withPark.length > 0);
    for (const cafe of withPark) assert.ok(cafe.nearby.park!.distanceM <= 150);
    for (const cafe of records.filter((item) => item.nearby.books)) assert.ok(cafe.nearby.books!.distanceM <= 60);
    for (const cafe of records) assert.equal(typeof cafe.nearby.nightlifeWithin100m, "number");
  });
});

describe("Wikivoyage", () => {
  test("country etiquette keeps list context and links to the section", () => {
    const html = fixture("wikivoyage-mongolia.html");
    const { notes, foundRespect } = parseCountryCulture(html, wikivoyageUrl("Mongolia"));
    assert.equal(foundRespect, true);
    const dont = notes.find((note) => note.topic === "What not to do");
    assert.ok(dont, "the 'What not to do' list becomes one note");
    assert.match(dont!.description, /^• /m);
    assert.match(dont!.sourceUrl, /^https:\/\/en\.wikivoyage\.org\/wiki\/Mongolia#What_not_to_do$/);
    const tipping = notes.find((note) => note.topic === "Tipping");
    assert.equal(tipping?.category, "tipping");
    assert.equal(notes[0].sourceUpdatedAt, lastEdited(html));
    assert.ok(notes.every((note) => note.scopeNote.includes("vary")));
  });

  test("café listings: price tiers from Eat sections, restaurants excluded", () => {
    const { records } = parseCafeListings(
      fixture("wikivoyage-ulaanbaatar.html"),
      "Ulaanbaatar",
      wikivoyageUrl("Ulaanbaatar"),
      ULAANBAATAR_AREA,
    );
    const names = records.map((cafe) => cafe.name);
    assert.ok(names.includes("Papa Cafe"));
    assert.equal(records.find((cafe) => cafe.name === "Papa Cafe")?.priceLevel, 1, "listed under Eat › Budget");
    assert.ok(!names.includes("Turning Point Cafe"), "a jazz restaurant and bar is not a café");
    assert.ok(records.every((cafe) => cafe.sourceUrl.startsWith("https://en.wikivoyage.org/wiki/Ulaanbaatar#")));
  });

  test("Geneva listings include priced cafés", () => {
    const { records } = parseCafeListings(fixture("wikivoyage-geneva.html"), "Geneva", wikivoyageUrl("Geneva"), GENEVA_AREA);
    assert.ok(records.some((cafe) => cafe.priceLevel === 1));
    assert.ok(records.some((cafe) => cafe.priceLevel === 2));
    assert.ok(records.every((cafe) => !cafe.priceText?.includes("&nbsp;")));
  });

  test("the first sentence decides whether a listing is a café", () => {
    assert.equal(isCafeListing("Sujinho Churrascaria", "Century-old barbecue restaurant that started as a bar. They also have a cafe across the street.", "Eat", ["Mid-range"]), false);
    assert.equal(isCafeListing("Café Piu Piu", "The place to go for live music, especially jazz and blues.", "Drink", []), false);
    assert.equal(isCafeListing("Espresso Club", "A tiny bar and three tables means this little local spot is usually packed.", "Eat", ["Budget"]), true);
    assert.equal(isCafeListing("Bank", "Restaurant, café, bar and bakery in old bank.", "Eat", ["Budget"]), true);
    assert.equal(isCafeListing("Rathauscafé", "Coffee and a croissant in the morning.", "Drink", []), true);
    assert.equal(isCafeListing("Tous Les Jours", "Korean bakery chain with a good coffee section", "Drink", ["Cafes"]), true);
  });

  test("health passages give quotable packing evidence", () => {
    const evidence = findPackingEvidence(parseStayHealthy(fixture("wikivoyage-mongolia.html")));
    const water = evidence.find((item) => item.rule.itemKey === "water-purification");
    assert.equal(water?.evidence, "Tap water is unsafe to drink.");
  });

  test("entry paperwork is not insect-repellent evidence", () => {
    const evidence = findPackingEvidence(parseStayHealthy(fixture("wikivoyage-brazil.html")));
    const insects = evidence.find((item) => item.rule.itemKey === "insect-repellent");
    assert.ok(insects);
    assert.doesNotMatch(insects!.evidence, /proof of yellow fever vaccination/i);
  });
});

describe("GOV.UK travel advice", () => {
  const brazil = fixtureJson<TravelAdvice>("govuk-brazil.json");

  test("laws and cultural differences become sourced notes", () => {
    const notes = parseLawsAndCulture(brazil, "https://www.gov.uk/foreign-travel-advice/brazil");
    assert.ok(notes.length >= 2);
    for (const note of notes) {
      assert.match(note.sourceUrl, /^https:\/\/www\.gov\.uk\/foreign-travel-advice\/brazil\/safety-and-security/);
      assert.match(note.sourceSection, /Laws and cultural differences/);
      assert.ok(note.description.length > 20);
    }
    assert.equal(notes.find((note) => note.topic === "Personal ID")?.category, "laws");
  });

  test("health risks listed after an intro line stay together", () => {
    const passages = healthPassages(brazil, "https://www.gov.uk/foreign-travel-advice/brazil").map((passage) => passage.text);
    const evidence = findPackingEvidence(passages);
    const insects = evidence.find((item) => item.rule.itemKey === "insect-repellent");
    assert.match(insects!.evidence, /including: .*dengue/);
    assert.ok(evidence.some((item) => item.rule.itemKey === "travel-insurance"));
  });

  test("seasonal tick advice for Switzerland is found", () => {
    const passages = healthPassages(fixtureJson<TravelAdvice>("govuk-switzerland.json"), "https://www.gov.uk/foreign-travel-advice/switzerland");
    const insects = findPackingEvidence(passages.map((passage) => passage.text)).find((item) => item.rule.itemKey === "insect-repellent");
    assert.match(insects!.evidence, /between April and October/);
  });
});

describe("Wikipedia mains electricity", () => {
  test("plug types and both Brazilian voltages are read", () => {
    const brazil = parseMainsRow(fixture("wikipedia-mains.html"), "Brazil");
    assert.deepEqual(brazil?.plugTypes, ["C", "N"]);
    assert.equal(brazil?.voltage, "127/220 V; 220/380 V");
    assert.deepEqual(parseMainsRow(fixture("wikipedia-mains.html"), "Switzerland")?.plugTypes, ["C", "J"]);
    assert.equal(parseMainsRow(fixture("wikipedia-mains.html"), "Atlantis"), null);
  });
});

describe("Open-Meteo climate normals", () => {
  test("monthly normals from a year of real Geneva data", () => {
    const daily = fixtureJson<{ daily: DailySeries }>("open-meteo-geneva-2025.json").daily;
    const months = computeNormals(daily, 2025, 2025);
    assert.equal(months.length, 12);
    const january = months[0];
    const july = months[6];
    assert.ok(july.avgHighC > january.avgHighC + 10, "Geneva summers are much warmer than winters");
    for (const month of months) {
      assert.ok(month.avgLowC <= month.avgHighC);
      assert.ok(month.wetDays >= 0 && month.wetDays <= 31);
    }
  });

  test("averages and day counts over several years", () => {
    const daily: DailySeries = {
      time: ["2024-01-01", "2024-01-02", "2025-01-01", "2025-01-02", ...Array.from({ length: 11 }, (_, i) => `2024-${String(i + 2).padStart(2, "0")}-01`)],
      temperature_2m_max: [2, 4, 6, 8, ...Array(11).fill(10)],
      temperature_2m_min: [-2, 0, 0, 2, ...Array(11).fill(5)],
      precipitation_sum: [0, 5, 0.5, 2, ...Array(11).fill(0)],
      snowfall_sum: [0.4, 3, 0, 0, ...Array(11).fill(0)],
      sunshine_duration: [3600, 7200, 3600, 7200, ...Array(11).fill(0)],
    };
    const [january] = computeNormals(daily, 2024, 2025);
    assert.equal(january.avgHighC, 5);
    assert.equal(january.avgLowC, 0);
    assert.equal(january.precipitationMm, 3.8, "7.5 mm over two years");
    assert.equal(january.wetDays, 1, "two days with at least 1 mm over two years");
    assert.equal(january.snowDays, 0.5, "only the 3 cm day counts as a snow day");
    assert.equal(january.sunshineHours, 1.5);
  });
});
