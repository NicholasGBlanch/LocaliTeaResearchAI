// Packing lists react to dates, weather data, activities and sourced
// evidence; etiquette is ordered by what the trip involves.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildPackingList, type DestinationEvidence, type TripWeather } from "@/lib/recommend/packing";
import { organizeCulture, type CultureNote } from "@/lib/recommend/culture";
import type { ClimateMonth, ForecastDay } from "@/lib/pipeline/types";
import type { TripInput } from "@/lib/recommend/types";

// Ulaanbaatar normals as collected from Open-Meteo (2016–2025) for January
// and July; the other months are filled with mild values.
const ULAANBAATAR: ClimateMonth[] = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  avgHighC: 10,
  avgLowC: 0,
  precipitationMm: 10,
  wetDays: 3,
  snowDays: 0,
  sunshineHours: 8,
}));
ULAANBAATAR[0] = { month: 1, avgHighC: -12.8, avgLowC: -24, precipitationMm: 2.3, wetDays: 0.8, snowDays: 0.5, sunshineHours: 7.9 };
ULAANBAATAR[6] = { month: 7, avgHighC: 24.6, avgLowC: 12.9, precipitationMm: 82.4, wetDays: 12.3, snowDays: 0, sunshineHours: 11.2 };

const source = { name: "Open-Meteo historical weather", url: "https://archive-api.open-meteo.com/", retrievedAt: "2026-10-15T00:00:00Z" };
const climateOnly: TripWeather = { forecast: null, climate: { months: ULAANBAATAR, yearFrom: 2016, yearTo: 2025, source }, problems: [] };

function trip(overrides: Partial<TripInput>): TripInput & { countryName: string; govukSlug: string | null } {
  return {
    startDate: "2027-07-10",
    endDate: "2027-07-16",
    interests: [],
    activities: [],
    allergies: [],
    safety: [],
    priceRange: null,
    alcohol: null,
    ageRange: null,
    countryName: "Mongolia",
    govukSlug: "mongolia",
    ...overrides,
  };
}

const keys = (result: ReturnType<typeof buildPackingList>) => result.items.map((item) => item.itemKey);

describe("packing list", () => {
  test("travel dates change seasonal items", () => {
    const winter = keys(buildPackingList(trip({ startDate: "2027-01-10", endDate: "2027-01-16" }), climateOnly, [], {}));
    const summer = keys(buildPackingList(trip({}), climateOnly, [], {}));
    assert.ok(winter.includes("insulated-jacket") && winter.includes("thermal-layers"));
    assert.ok(!summer.includes("insulated-jacket"));
    assert.ok(summer.includes("rain-jacket"), "about 4 of 10 July days are wet");
    assert.ok(summer.includes("sunscreen"));
  });

  test("weather reasons cite the numbers and the source", () => {
    const winter = buildPackingList(trip({ startDate: "2027-01-10", endDate: "2027-01-16" }), climateOnly, [], {});
    const jacket = winter.items.find((item) => item.itemKey === "insulated-jacket")!;
    assert.match(jacket.reasons[0].text, /Lows around −24°C on average in January \(2016–2025 data\)/);
    assert.equal(jacket.reasons[0].sourceName, "Open-Meteo historical weather");
    assert.equal(winter.weather.basis, "climate");
    assert.ok(winter.weather.lines.some((line) => /not a forecast/.test(line)));
  });

  test("planned activities change the list", () => {
    const hiking = keys(buildPackingList(trip({ activities: ["hiking"] }), climateOnly, [], {}));
    const beach = keys(buildPackingList(trip({ activities: ["beach"] }), climateOnly, [], {}));
    const none = keys(buildPackingList(trip({}), climateOnly, [], {}));
    assert.ok(hiking.includes("hiking-boots") && hiking.includes("daypack") && !none.includes("hiking-boots"));
    assert.ok(beach.includes("swimwear") && !hiking.includes("swimwear"));
  });

  test("a forecast is used for covered days and named as a forecast", () => {
    const days: ForecastDay[] = ["2027-07-10", "2027-07-11"].map((date) => ({
      date,
      highC: 31,
      lowC: 18,
      precipitationMm: 0,
      precipitationProbability: 10,
      snowfallCm: 0,
      uvIndexMax: 8.2,
    }));
    const result = buildPackingList(
      trip({ endDate: "2027-07-11" }),
      { ...climateOnly, forecast: { days, source: { ...source, name: "Open-Meteo forecast" } } },
      [],
      {},
    );
    assert.equal(result.weather.basis, "forecast");
    const sunscreen = result.items.find((item) => item.itemKey === "sunscreen")!;
    assert.match(sunscreen.reasons[0].text, /UV index up to 8 in the forecast/);
  });

  test("without weather data no weather items are invented", () => {
    const result = buildPackingList(trip({}), { forecast: null, climate: null, problems: ["The live forecast is unavailable right now."] }, [], {});
    assert.equal(result.weather.basis, "unavailable");
    for (const key of ["rain-jacket", "warm-layers", "sunscreen", "light-clothing", "insulated-jacket"]) {
      assert.ok(!keys(result).includes(key), `${key} must not be suggested without weather data`);
    }
    assert.ok(result.weather.problems.some((problem) => /No weather data/.test(problem)));
  });

  test("seasonal source evidence only applies in its months", () => {
    const ticks: DestinationEvidence = {
      itemKey: "insect-repellent",
      note: "Insect-borne illness is mentioned in GOV.UK travel advice.",
      evidence: "See what health risks you’ll face in Switzerland, including: biting insects and ticks, especially between April and October",
      sourceName: "GOV.UK travel advice",
      sourceUrl: "https://www.gov.uk/foreign-travel-advice/switzerland/health",
      isEditorial: false,
    };
    const july = buildPackingList(trip({}), climateOnly, [ticks], {});
    const january = buildPackingList(trip({ startDate: "2027-01-10", endDate: "2027-01-16" }), climateOnly, [ticks], {});
    assert.ok(keys(july).includes("insect-repellent"));
    assert.ok(!keys(january).includes("insect-repellent"));
    const reason = july.items.find((item) => item.itemKey === "insect-repellent")!.reasons[0];
    assert.equal(reason.sourceUrl, ticks.sourceUrl);
    assert.match(reason.text, /“See what health risks/);
  });

  test("allergies add reminders; trip length sets the outfit advice", () => {
    const result = buildPackingList(trip({ allergies: ["peanuts"], endDate: "2027-07-25" }), climateOnly, [], { peanuts: "Peanuts" });
    assert.ok(keys(result).includes("allergy-card"));
    const outfits = result.items.find((item) => item.itemKey === "outfits")!;
    assert.match(outfits.reasons[0].text, /16 days away: about 7 outfits, and plan to do laundry/);
  });
});

describe("etiquette ordering", () => {
  const note = (noteId: number, category: string, description: string): CultureNote => ({
    noteId,
    topic: category,
    description,
    category,
    scopeNote: null,
    sourceName: "Wikivoyage",
    sourceUrl: "https://en.wikivoyage.org/wiki/Brazil#Respect",
    sourceSection: "Respect",
    retrievedAt: "2026-10-15T00:00:00Z",
    isEditorial: false,
  });
  const notes = [
    note(1, "greetings", "Cheek-kissing is common."),
    note(2, "photography", "Ask before you photograph people."),
    note(3, "dining", "Many restaurants include a 10% service charge."),
  ];
  const base = { interests: [], activities: [], allergies: [], safety: [], priceRange: null, alcohol: null, ageRange: null };

  test("dining out moves dining etiquette first, with the reason", () => {
    const groups = organizeCulture(notes, { ...base, activities: ["dining-out"] });
    assert.equal(groups[0].category, "dining");
    assert.match(groups[0].highlight!, /dine out/);
  });

  test("photography interest moves photography first", () => {
    assert.equal(organizeCulture(notes, { ...base, interests: ["photography"] })[0].category, "photography");
  });

  test("without relevant plans the default order is used", () => {
    const groups = organizeCulture(notes, base);
    assert.deepEqual(groups.map((group) => group.category), ["greetings", "dining", "photography"]);
    assert.ok(groups.every((group) => group.highlight === null));
  });
});
