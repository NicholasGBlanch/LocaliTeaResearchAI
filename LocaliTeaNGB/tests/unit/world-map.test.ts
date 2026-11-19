import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { countries, countryById, findCountry } from "@/lib/world-map/country-data";
import worldData from "@/lib/world-map/world-data.json";
import flagAtlas from "@/lib/world-map/flag-atlas.json";
import type { CountryDetail, WorldCountry } from "@/lib/world-map/types";

const countryAsset = (id: string) => join(process.cwd(), "public", "maps", "countries", `${id}.json`);
const readDetail = async (id: string): Promise<CountryDetail> => JSON.parse(await readFile(countryAsset(id), "utf8"));

describe("country search", () => {
  test("recognizes country names, ISO codes and common variations", () => {
    const examples: Array<[string, string]> = [
      ["United States", "US"],
      ["  united STATES of america  ", "US"],
      ["USA", "US"],
      ["U.S.A.", "US"],
      ["france", "FR"],
      ["japan", "JP"],
      ["INDONESIA", "ID"],
      ["New Zealand", "NZ"],
      ["Mongolia", "MN"],
      ["UK", "GB"],
      ["United Kingdom", "GB"],
      ["UAE", "AE"],
      ["Czech Republic", "CZ"],
      ["Ivory Coast", "CI"],
      ["Côte d’Ivoire", "CI"],
      ["South Korea", "KR"],
    ];
    for (const [query, id] of examples) assert.equal(findCountry(query)?.id, id, query);
  });

  test("every displayed country resolves to the same stable identifier", () => {
    assert.ok(countries.length > 200, "the catalogue includes countries and territories");
    assert.equal(new Set(countries.map((country) => country.id)).size, countries.length);
    for (const country of countries) {
      assert.equal(countryById.get(country.id)?.name, country.name, country.id);
      assert.equal(findCountry(country.id)?.id, country.id, country.id);
      assert.equal(findCountry(country.name)?.id, country.id, country.name);
    }
  });

  test("empty and unknown destinations do not silently select a country", () => {
    for (const query of ["", "   ", "Atlantis", "a very unknown destination 123"]) {
      assert.ok(!findCountry(query), query);
    }
  });

  test("disputed-area lookup uses the source's correct administrative name", () => {
    assert.equal(findCountry("Spratly Islands")?.id, "NE-PGA");
    assert.notEqual(findCountry("Wake Island")?.id, "NE-PGA");
  });
});

describe("local country map assets", () => {
  test("every ISO country has isolated artwork with a bounded decoded size", async () => {
    const artwork = JSON.parse(await readFile(join(process.cwd(), "public/maps/flag-artwork.json"), "utf8"));
    assert.ok(artwork.width * artwork.height * 4 <= 1024 * 1024, "one decoded flag stays below 1 MiB");
    for (const country of countries.filter((country) => /^[A-Z]{2}$/.test(country.id))) {
      const id = (country.flagId ?? country.id).toUpperCase();
      assert.ok(Object.hasOwn(flagAtlas.flags, id), country.id);
      assert.ok(Object.hasOwn(artwork.flags, id), country.id);
      const bytes = Buffer.from(artwork.flags[id], "base64");
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF", country.id);
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP", country.id);
    }
  });
  test("the overview and search catalogue represent the same independently selectable countries", () => {
    const geometries = worldData as WorldCountry[];
    // Antarctica is deliberately search-only, matching the supplied overview.
    assert.deepEqual(geometries.map((country) => country.id).sort(), countries.filter((country) => country.id !== "AQ").map((country) => country.id).sort());
    for (const country of geometries) {
      assert.match(country.path, /^M/, `${country.id}: overview geometry`);
      assert.ok(!/NaN|Infinity|undefined/.test(country.path), `${country.id}: finite overview path`);
      assert.equal(country.bounds.length, 4, `${country.id}: bounding box`);
      assert.ok(country.bounds.every(Number.isFinite), `${country.id}: finite bounding box`);
      assert.ok(country.bounds[2] > country.bounds[0] && country.bounds[3] > country.bounds[1], `${country.id}: nonzero visible geometry`);
    }
  });

  test("every searchable country has valid local geometry and finite city coordinates", async () => {
    const details = await Promise.all(countries.map((country) => readDetail(country.id)));
    for (const [index, detail] of details.entries()) {
      const id = countries[index].id;
      assert.equal(detail.id, id);
      assert.match(detail.path, /^M/, `${id}: SVG country outline`);
      assert.ok(!/NaN|Infinity|undefined/.test(detail.path), `${id}: finite path coordinates`);
      assert.equal(detail.viewBox.length, 4, `${id}: viewBox`);
      assert.ok(detail.viewBox.every(Number.isFinite), `${id}: finite viewBox`);
      assert.ok(detail.viewBox[2] > 0 && detail.viewBox[3] > 0, `${id}: positive viewBox dimensions`);
      assert.equal(new Set(detail.cities.map((city) => city.name)).size, detail.cities.length, `${id}: no duplicate city labels`);
      for (const city of detail.cities) {
        assert.ok(city.name.trim(), `${id}: nonempty city name`);
        assert.ok(Number.isFinite(city.x) && Number.isFinite(city.y), `${id}: ${city.name} coordinates`);
        assert.ok(city.x >= detail.viewBox[0] && city.x <= detail.viewBox[0] + detail.viewBox[2], `${id}: ${city.name} visible horizontally`);
        assert.ok(city.y >= detail.viewBox[1] && city.y <= detail.viewBox[1] + detail.viewBox[3], `${id}: ${city.name} visible vertically`);
      }
    }
  });

  test("requested sample countries contain a capital and other major cities", async () => {
    const capitals: Record<string, string> = {
      US: "Washington",
      FR: "Paris",
      JP: "Tokyo",
      ID: "Jakarta",
      NZ: "Wellington",
      MN: "Ulaanbaatar",
    };
    for (const [id, capital] of Object.entries(capitals)) {
      const detail = await readDetail(id);
      assert.ok(detail.cities.length >= 2, `${id}: at least two real cities`);
      assert.ok(detail.cities.some((city) => city.capital && city.name.includes(capital)), `${id}: capital ${capital}`);
      assert.ok(detail.cities.some((city) => !city.capital), `${id}: another major city`);
    }
    const [us, mongolia] = await Promise.all([readDetail("US"), readDetail("MN")]);
    assert.ok(us.cities.length > mongolia.cities.length, "city density varies with the country");
  });

  test("islands and date-line countries retain their multiple geographic regions", async () => {
    for (const id of ["US", "FR", "JP", "ID", "NZ", "FJ", "KI"]) {
      assert.ok(countryById.has(id), `${id}: catalogue entry`);
      const detail = await readDetail(id);
      assert.ok((detail.path.match(/M/g) ?? []).length > 1, `${id}: multiple polygons remain in one country outline`);
    }
  });

  test("date-line country close-ups do not collapse into a thin world-spanning strip", async () => {
    for (const id of ["FJ", "KI", "NZ"]) {
      const detail = await readDetail(id);
      const vertices = [...detail.path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)];
      assert.ok(vertices.length > 3, `${id}: projected polygon vertices`);
      const ys = vertices.map((vertex) => Number(vertex[2]));
      assert.ok(Math.max(...ys) - Math.min(...ys) > 80, `${id}: date-line geometry fits locally`);
    }
  });

  test("microstates have distinct geometry and identifiers", async () => {
    for (const id of ["MC", "VA", "SM", "SG", "LI", "NR"]) {
      assert.ok(countryById.has(id), `${id}: independently searchable`);
      const detail = await readDetail(id);
      assert.equal(detail.id, id);
      assert.ok(detail.path.length > 25, `${id}: nonempty geographic outline`);
    }
  });
});
