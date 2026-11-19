// Read the captured source excerpts in tests/fixtures.

import { readFileSync } from "node:fs";
import path from "node:path";

export function fixture(name: string) {
  return readFileSync(path.join(process.cwd(), "tests", "fixtures", name), "utf8");
}

export function fixtureJson<T>(name: string): T {
  return JSON.parse(fixture(name)) as T;
}

export const GENEVA_AREA = { cityName: "Geneva", countryCode: "CH", latitude: 46.2044, longitude: 6.1432, radiusM: 3000 };
export const OVERPASS_AREA = { cityName: "Geneva", countryCode: "CH", latitude: 46.2017, longitude: 6.1466, radiusM: 500 };
export const ULAANBAATAR_AREA = { cityName: "Ulaanbaatar", countryCode: "MN", latitude: 47.9184, longitude: 106.9177, radiusM: 4000 };
