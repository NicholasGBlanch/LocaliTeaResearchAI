// Re-capture the small, real source excerpts used by the offline tests in
// tests/fixtures. Run rarely (it makes ~10 polite requests):
//
//   npx tsx scripts/capture-fixtures.ts

import "./load-env";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";
import { fetchText } from "@/lib/scraper/http";
import { fetchOverpass } from "@/lib/scraper/sources/overpass";
import { fetchWikivoyageArticle } from "@/lib/scraper/sources/wikivoyage";
import { MAINS_URL } from "@/lib/scraper/sources/wikipedia-mains";
import { travelAdviceUrls } from "@/lib/scraper/sources/govuk";
import { climateUrl } from "@/lib/scraper/sources/open-meteo";

const OUT = path.join(process.cwd(), "tests", "fixtures");

// Keep only the named top-level sections (and the "last edited" footer),
// without images, map markers and inline CSS, which the parsers don't use.
async function wikivoyageExcerpt(title: string, sections: string[]) {
  const { html } = await fetchWikivoyageArticle(title);
  const $ = cheerio.load(html);
  $("img, figure, [typeof~='mw:Extension/maplink'], [typeof~='mw:File']").remove();
  $("style").text("");
  $("[srcset], [data-overlays]").removeAttr("srcset").removeAttr("data-overlays");
  const kept = sections.map((id) => $.html($(`section[aria-labelledby="${id}"]`).first())).join("\n");
  const modified = /"dateModified":"[^"]+"/.exec(html)?.[0] ?? "";
  return `<!doctype html><html><head><script type="application/ld+json">{${modified}}</script></head><body>\n${kept}\n</body></html>\n`;
}

async function main() {
  await mkdir(OUT, { recursive: true });

  await writeFile(path.join(OUT, "wikivoyage-mongolia.html"), await wikivoyageExcerpt("Mongolia", ["Buy", "Stay_healthy", "Respect"]));
  await writeFile(path.join(OUT, "wikivoyage-brazil.html"), await wikivoyageExcerpt("Brazil", ["Stay_healthy", "Respect"]));
  await writeFile(path.join(OUT, "wikivoyage-ulaanbaatar.html"), await wikivoyageExcerpt("Ulaanbaatar", ["Eat", "Drink"]));
  await writeFile(path.join(OUT, "wikivoyage-geneva.html"), await wikivoyageExcerpt("Geneva", ["Eat", "Drink"]));

  for (const country of ["brazil", "switzerland"]) {
    const json = JSON.parse(await fetchText(travelAdviceUrls(country).api, { source: "GOV.UK", kind: "api" }));
    json.details.parts = json.details.parts.filter((part: { slug: string }) =>
      ["safety-and-security", "health", "warnings-and-insurance"].includes(part.slug),
    );
    const { title, base_path, public_updated_at, details } = json;
    await writeFile(
      path.join(OUT, `govuk-${country}.json`),
      JSON.stringify({ title, base_path, public_updated_at, details: { parts: details.parts } }, null, 1),
    );
  }

  const mains = cheerio.load(await fetchText(MAINS_URL, { source: "Wikipedia", kind: "page" }));
  const table = mains("table.wikitable").first();
  table.find("tr").each((index, row) => {
    const first = mains(row).children().first().text().trim();
    if (index > 0 && !["Brazil", "Mongolia", "Switzerland"].includes(first)) mains(row).remove();
  });
  await writeFile(path.join(OUT, "wikipedia-mains.html"), `<!doctype html><html><body>${mains.html(table)}</body></html>\n`);

  // One year of daily weather history for Geneva (the app uses ten years).
  const climate = await fetchText(climateUrl(46.2044, 6.1432, "Europe/Zurich", 2025, 2025), { source: "Open-Meteo", kind: "api" });
  await writeFile(path.join(OUT, "open-meteo-geneva-2025.json"), JSON.stringify(JSON.parse(climate)));

  // A small area of central Geneva keeps the fixture short.
  const area = { cityName: "Geneva", countryCode: "CH", latitude: 46.2017, longitude: 6.1466, radiusM: 500 };
  const { json } = await fetchOverpass(area);
  await writeFile(path.join(OUT, "overpass-geneva.json"), JSON.stringify(json));
  console.log(`Fixtures written to ${OUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
