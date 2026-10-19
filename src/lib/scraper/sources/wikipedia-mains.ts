// Plug types and mains voltage from the Wikipedia article "Mains electricity
// by country" (public /wiki/ page; CC BY-SA 4.0, Wikipedia contributors).

import * as cheerio from "cheerio";
import { fetchText } from "../http";
import { cleanText, foldText } from "../text";

export const MAINS_URL = "https://en.wikipedia.org/wiki/Mains_electricity_by_country";

export type MainsInfo = { country: string; plugTypes: string[]; voltage: string; frequency: string; row: string };

export async function fetchMainsArticle() {
  return fetchText(MAINS_URL, { source: "Wikipedia", kind: "page", minDelayMs: 1500 });
}

// Finds the table row whose first cell is the country name. Columns:
// country, plug type, national standard, voltage, frequency, notes.
export function parseMainsRow(html: string, countryName: string): MainsInfo | null {
  const $ = cheerio.load(html);
  $("sup.reference, style").remove();
  // Cells with several values ("127/220 V" and "220/380 V") use line breaks.
  $("table.wikitable br").replaceWith("; ");
  const wanted = foldText(countryName);
  for (const row of $("table.wikitable tr").toArray()) {
    const cells = $(row).children("td, th").toArray().map((cell) => cleanText($(cell).text()));
    if (cells.length < 5 || foldText(cells[0]) !== wanted) continue;
    const plugTypes = cells[1].split(/[,/]|\band\b/).map((type) => type.trim()).filter((type) => /^[A-N]$/.test(type));
    const voltage = cleanText(cells[3]);
    const frequency = cleanText(cells[4]);
    if (!plugTypes.length || !/\d/.test(voltage)) return null;
    return { country: cells[0], plugTypes, voltage, frequency, row: cells.slice(0, 5).join(" | ") };
  }
  return null;
}
