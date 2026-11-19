// Load the captured fixtures into the test database through the real
// pipeline store functions (Geneva cafés and climate, Switzerland etiquette
// and packing evidence).

import { pool } from "@/lib/db";
import { findPackingEvidence } from "@/lib/pipeline/categorize";
import {
  finishRun,
  linkDuplicateCafes,
  startRun,
  storeCafes,
  storeClimate,
  storeCulturalNotes,
  storePackingEvidence,
} from "@/lib/pipeline/store";
import type { DataKind, SourceKey } from "@/lib/pipeline/types";
import { parseOverpass } from "@/lib/scraper/sources/overpass";
import { parseCafeListings, wikivoyageUrl } from "@/lib/scraper/sources/wikivoyage";
import { healthPassages, parseLawsAndCulture, type TravelAdvice } from "@/lib/scraper/sources/govuk";
import { MAINS_URL, parseMainsRow } from "@/lib/scraper/sources/wikipedia-mains";
import { climateUrl, computeNormals, type DailySeries } from "@/lib/scraper/sources/open-meteo";
import { fixture, fixtureJson, GENEVA_AREA, OVERPASS_AREA } from "./fixtures";

export async function destinationId(slug: string) {
  const { rows } = await pool.query<{ destinationid: number }>("select destinationId from destinations where slug = $1", [slug]);
  return rows[0].destinationid;
}

// Record successful runs so the app treats this data as fresh and does not
// try to fetch it from the network during tests.
export async function markFresh(destination: number, units: [DataKind, SourceKey][]) {
  for (const [kind, source] of units) {
    const runId = await startRun(pool, source, destination, kind);
    await finishRun(pool, runId, { status: "succeeded" });
  }
}

export async function seedGeneva() {
  const geneva = await destinationId("geneva");
  const switzerland = await destinationId("switzerland");
  const now = new Date();
  const client = await pool.connect();
  try {
    await client.query("begin");
    await storeCafes(client, geneva, "osm-overpass", parseOverpass(fixtureJson("overpass-geneva.json"), OVERPASS_AREA).records, now);
    await storeCafes(
      client,
      geneva,
      "wikivoyage",
      parseCafeListings(fixture("wikivoyage-geneva.html"), "Geneva", wikivoyageUrl("Geneva"), GENEVA_AREA).records,
      now,
    );
    await linkDuplicateCafes(client, geneva);

    const advice = fixtureJson<TravelAdvice>("govuk-switzerland.json");
    const page = "https://www.gov.uk/foreign-travel-advice/switzerland";
    await storeCulturalNotes(client, switzerland, "govuk-fcdo", parseLawsAndCulture(advice, page), now);
    const passages = healthPassages(advice, page);
    await storePackingEvidence(
      client,
      switzerland,
      "govuk-fcdo",
      findPackingEvidence(passages.map((passage) => passage.text)).map(({ rule, evidence }) => ({
        itemKey: rule.itemKey,
        note: `${rule.label} in GOV.UK travel advice.`,
        evidence,
        sourceUrl: `${page}/health`,
      })),
      now,
    );
    const mains = parseMainsRow(fixture("wikipedia-mains.html"), "Switzerland")!;
    await storePackingEvidence(
      client,
      switzerland,
      "wikipedia-mains",
      [{ itemKey: "power-adapter", note: `Plug types ${mains.plugTypes.join(", ")}; ${mains.voltage}, ${mains.frequency}.`, evidence: mains.row, sourceUrl: MAINS_URL }],
      now,
    );

    const daily = fixtureJson<{ daily: DailySeries }>("open-meteo-geneva-2025.json").daily;
    await storeClimate(
      client,
      geneva,
      { months: computeNormals(daily, 2025, 2025), yearFrom: 2025, yearTo: 2025, sourceUrl: climateUrl(46.2044, 6.1432, "Europe/Zurich", 2025, 2025) },
      now,
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }

  await markFresh(switzerland, [
    ["culture", "wikivoyage"],
    ["packing", "wikivoyage"],
    ["culture", "govuk-fcdo"],
    ["packing", "govuk-fcdo"],
    ["packing", "wikipedia-mains"],
  ]);
  await markFresh(geneva, [
    ["cafes", "osm-overpass"],
    ["cafes", "wikivoyage"],
    ["climate", "open-meteo"],
  ]);
  return { geneva, switzerland };
}
