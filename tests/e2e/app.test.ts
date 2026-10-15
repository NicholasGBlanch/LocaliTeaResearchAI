// Full workflow over HTTP against a running server (see scripts/e2e.ts):
// accounts, preferences, trips in all three countries with results built
// from live-collected data, packing persistence, ownership and pages.

import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { ResultsDTO, TripDTO } from "@/lib/dto";

const BASE = process.env.E2E_BASE_URL ?? "";
const run = Boolean(BASE);

// A tiny cookie-keeping client, like a browser tab.
class Browser {
  cookie = "";
  async request(path: string, options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.body !== undefined) headers["Content-Type"] ??= "application/json";
    if (this.cookie) headers.Cookie = this.cookie;
    const response = await fetch(BASE + path, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body),
      redirect: "manual",
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(";");
      const [name, value] = pair.split("=");
      if (name === "localitea_session") this.cookie = value ? pair : "";
    }
    return response;
  }
  async json<T>(path: string, options: Parameters<Browser["request"]>[1] = {}) {
    const response = await this.request(path, options);
    return { status: response.status, data: (await response.json()) as T };
  }
}

const stamp = Date.now();
const nextYear = new Date().getUTCFullYear() + 1;
const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const alice = new Browser();
const bob = new Browser();
const password = "travel-prep-2026";

const CITY_CENTRES: Record<string, [number, number, number]> = {
  ulaanbaatar: [47.9184, 106.9177, 4000],
  geneva: [46.2044, 6.1432, 3000],
  "rio-de-janeiro": [-22.95, -43.185, 7000],
};

function distanceM(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe("LocaliTea end to end", { skip: !run && "set E2E_BASE_URL (npm run test:e2e)" }, () => {
  const trips: Record<string, TripDTO> = {};

  before(async () => {
    for (const [browser, name] of [[alice, "Alice"], [bob, "Bob"]] as const) {
      const { status } = await browser.json("/api/auth/signup", {
        method: "POST",
        body: { name, email: `${name.toLowerCase()}-${stamp}@example.test`, password, confirm: password },
      });
      assert.equal(status, 201);
    }
  });

  test("1. sign-up validates input and email uniqueness", async () => {
    const weak = await new Browser().json<{ fields: Record<string, string> }>("/api/auth/signup", {
      method: "POST",
      body: { name: "X", email: "not-an-email", password: "short", confirm: "other" },
    });
    assert.equal(weak.status, 400);
    assert.ok(weak.data.fields.email && weak.data.fields.password);
    const duplicate = await new Browser().json("/api/auth/signup", {
      method: "POST",
      body: { name: "A", email: `ALICE-${stamp}@example.test`, password, confirm: password },
    });
    assert.equal(duplicate.status, 409);
  });

  test("1. log in, session check and log out", async () => {
    const tab = new Browser();
    assert.equal((await tab.json("/api/auth/login", { method: "POST", body: { email: `alice-${stamp}@example.test`, password: "wrong-password-1" } })).status, 401);
    assert.equal((await tab.json("/api/auth/login", { method: "POST", body: { email: `alice-${stamp}@example.test`, password } })).status, 200);
    assert.equal((await tab.json("/api/auth/me")).status, 200);
    assert.equal((await tab.json("/api/auth/logout", { method: "POST", body: {} })).status, 200);
    assert.equal((await tab.json("/api/auth/me")).status, 401);
  });

  test("1. preferences are saved and read back", async () => {
    const preferences = { name: "Alice", priceRange: "moderate", ageRange: null, alcohol: false, interests: ["coffee-tea", "nature"], allergies: ["gluten"], safety: ["well-connected"] };
    assert.equal((await alice.json("/api/profile", { method: "PUT", body: preferences })).status, 200);
    const { data } = await alice.json<{ preferences: Record<string, unknown> }>("/api/profile");
    assert.deepEqual(data.preferences.interests, ["coffee-tea", "nature"]);
    assert.equal(data.preferences.priceRange, "moderate");
  });

  test("2. trips can be created for Mongolia, Switzerland and Brazil", async () => {
    const plans: [string, Record<string, unknown>][] = [
      ["ulaanbaatar", { startDate: `${nextYear}-01-12`, endDate: `${nextYear}-01-18`, activities: ["hiking", "museums"], interests: ["coffee-tea"] }],
      ["geneva", { startDate: soon(3), endDate: soon(6), activities: ["city-walks", "dining-out"], interests: ["nature"], safety: ["well-connected"] }],
      ["rio-de-janeiro", { startDate: `${nextYear}-07-05`, endDate: `${nextYear}-07-15`, activities: ["beach"], interests: ["art-design"], priceRange: "budget" }],
    ];
    for (const [citySlug, plan] of plans) {
      const { status, data } = await alice.json<{ trip: TripDTO }>("/api/trips", { method: "POST", body: { citySlug, ...plan } });
      assert.equal(status, 201, `${citySlug}: ${JSON.stringify(data)}`);
      trips[citySlug] = data.trip;
    }
    assert.deepEqual(Object.values(trips).map((trip) => trip.countryName).sort(), ["Brazil", "Mongolia", "Switzerland"]);
  });

  test("11. unsupported destinations and invalid dates get clear messages", async () => {
    const paris = await alice.json<{ error: string }>("/api/trips", { method: "POST", body: { citySlug: "paris", startDate: soon(10), endDate: soon(12) } });
    assert.equal(paris.status, 400);
    assert.match(paris.data.error, /isn't supported/);
    const past = await alice.json<{ fields: Record<string, string> }>("/api/trips", { method: "POST", body: { citySlug: "geneva", startDate: "2020-01-01", endDate: "2020-01-03" } });
    assert.equal(past.status, 400);
    assert.match(past.data.fields.endDate, /in the past/);
    const page = await alice.request("/trip/atlantis");
    assert.equal(page.status, 404);
  });

  test("3–10. results come from collected, sourced data for each destination", async () => {
    for (const [citySlug, trip] of Object.entries(trips)) {
      const { status, data } = await alice.json<ResultsDTO>(`/api/trips/${trip.id}/results`, { method: "POST", body: {} });
      assert.equal(status, 200, `${citySlug}: ${JSON.stringify(data).slice(0, 300)}`);
      assert.ok(data.report, `${citySlug} has a report`);
      assert.ok(data.cafes.length > 0, `${citySlug} has café recommendations`);
      const [lat, lon, radius] = CITY_CENTRES[citySlug];
      for (const cafe of data.cafes) {
        assert.ok(cafe.sources.length > 0 && cafe.sources.every((source) => /^https:\/\//.test(source.url) && source.retrievedAt));
        assert.ok(cafe.reasons.length > 0);
        const map = cafe.mapUrl && new URL(cafe.mapUrl);
        if (map) {
          const distance = distanceM(lat, lon, Number(map.searchParams.get("mlat")), Number(map.searchParams.get("mlon")));
          assert.ok(distance <= radius + 500, `${cafe.name} is ${Math.round(distance)} m from the ${citySlug} search centre`);
        }
      }
      const adapter = data.packing.find((item) => item.itemKey === "power-adapter");
      assert.ok(adapter?.reasons.some((reason) => reason.sourceName?.startsWith("Wikipedia")), `${citySlug} plug types are sourced`);
      const notes = data.culture.groups.flatMap((group) => group.notes);
      assert.ok(notes.length > 0, `${citySlug} has etiquette notes`);
      assert.ok(notes.filter((note) => !note.isEditorial).every((note) => note.sourceUrl?.startsWith("https://")));
      assert.match(data.culture.limitations, /vary by region/);
      assert.ok(data.freshness.length > 0);
      console.log(`    ${citySlug}: ${data.cafes.length} cafés, ${data.packing.length} packing items, ${notes.length} notes, weather: ${data.report!.weather.basis}, warnings: ${data.report!.warnings.length}`);
    }
  });

  test("9. dates drive the weather basis and seasonal items", async () => {
    const geneva = (await alice.json<ResultsDTO>(`/api/trips/${trips.geneva.id}/results`)).data;
    const ulaanbaatar = (await alice.json<ResultsDTO>(`/api/trips/${trips.ulaanbaatar.id}/results`)).data;
    // A trip starting in 3 days uses the live forecast (unless the forecast service is down, which is reported).
    assert.ok(
      geneva.report!.weather.basis.startsWith("forecast") || geneva.report!.weather.problems.some((problem) => /forecast is unavailable/.test(problem)),
      JSON.stringify(geneva.report!.weather),
    );
    assert.equal(ulaanbaatar.report!.weather.basis, "climate");
    const keys = ulaanbaatar.packing.map((item) => item.itemKey);
    assert.ok(keys.includes("insulated-jacket"), "January in Ulaanbaatar");
    assert.ok(keys.includes("hiking-boots"), "hiking was planned");
  });

  test("12. packing progress persists after reloading", async () => {
    const trip = trips["rio-de-janeiro"];
    const { data } = await alice.json<ResultsDTO>(`/api/trips/${trip.id}/results`);
    const item = data.packing[0];
    assert.equal((await alice.json(`/api/trips/${trip.id}/packing/${item.itemId}`, { method: "PATCH", body: { checked: true } })).status, 200);
    const reloaded = (await alice.json<ResultsDTO>(`/api/trips/${trip.id}/results`)).data;
    assert.equal(reloaded.packing.find((entry) => entry.itemId === item.itemId)?.isChecked, true);
  });

  test("13. other users and visitors cannot reach a private trip", async () => {
    const id = trips.geneva.id;
    const { data } = await alice.json<ResultsDTO>(`/api/trips/${id}/results`);
    const itemId = data.packing[0].itemId;
    for (const [method, path, body] of [
      ["GET", `/api/trips/${id}`, undefined],
      ["PUT", `/api/trips/${id}`, { citySlug: "geneva", startDate: soon(3), endDate: soon(6) }],
      ["DELETE", `/api/trips/${id}`, undefined],
      ["GET", `/api/trips/${id}/results`, undefined],
      ["POST", `/api/trips/${id}/results`, {}],
      ["PATCH", `/api/trips/${id}/packing/${itemId}`, { checked: false }],
    ] as const) {
      assert.equal((await bob.request(path, { method, body })).status, 404, `Bob: ${method} ${path}`);
      assert.equal((await new Browser().request(path, { method, body })).status, 401, `visitor: ${method} ${path}`);
    }
    assert.equal((await bob.request(`/guide/${id}`)).status, 404);
    const visitor = await new Browser().request(`/guide/${id}`);
    assert.equal(visitor.status, 307);
    assert.match(visitor.headers.get("location") ?? "", /\/login\?next=%2Fguide%2F/);
    // Alice's trip is untouched.
    assert.equal((await alice.json(`/api/trips/${id}`)).status, 200);
  });

  test("cross-site and non-JSON requests are refused", async () => {
    const crossSite = await alice.request("/api/trips", { method: "POST", body: {}, headers: { Origin: "https://evil.example" } });
    assert.equal(crossSite.status, 403);
    const form = await alice.request("/api/trips", { method: "POST", body: "citySlug=geneva", headers: { "Content-Type": "text/plain" } });
    assert.equal(form.status, 415);
  });

  test("14. pages render real data and empty states", async () => {
    // React separates adjacent text with <!-- --> in server-rendered HTML.
    const page = async (browser: Browser, path: string) => (await (await browser.request(path)).text()).replace(/<!-- -->/g, "");
    const home = await page(alice, "/home");
    for (const text of ["Mongolia", "Switzerland", "Brazil", "Ulaanbaatar", "Rio de Janeiro", "View guide"]) {
      assert.ok(home.includes(text), `home page shows ${text}`);
    }
    const results = (await alice.json<ResultsDTO>(`/api/trips/${trips.geneva.id}/results`)).data;
    const guide = await page(alice, `/guide/${trips.geneva.id}`);
    for (const text of ["Geneva guide", "Café recommendations", "Packing list", "Social customs and etiquette", "Sources and freshness"]) {
      assert.ok(guide.includes(text), `guide shows ${text}`);
    }
    assert.ok(guide.includes(results.cafes[0].name.replace(/&/g, "&amp;").replace(/'/g, "&#x27;")), "guide shows the top café");
    assert.ok((await page(bob, "/home")).includes("No saved trips yet"));
    assert.ok((await page(new Browser(), "/home")).includes("to see your saved trips"));
  });

  test("a deleted trip is gone", async () => {
    const { data } = await alice.json<{ trip: TripDTO }>("/api/trips", { method: "POST", body: { citySlug: "sao-paulo", startDate: soon(30), endDate: soon(33) } });
    assert.equal((await alice.json(`/api/trips/${data.trip.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await alice.json(`/api/trips/${data.trip.id}`)).status, 404);
  });
});
