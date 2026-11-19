// Wikivoyage: etiquette ("Respect"), tipping and health notes from country
// articles, and café listings from city articles. Only public /wiki/ article
// pages are fetched (robots.txt allows these for slow, identified bots; the
// API paths are disallowed). Text is CC BY-SA 4.0, Wikivoyage contributors.

import * as cheerio from "cheerio";
import type { CafeRecord, Collected, CulturalNoteRecord } from "@/lib/pipeline/types";
import { categoryLabel, classifyCulture } from "@/lib/pipeline/categorize";
import { blocksFromChildren, stripNoise, type TextBlock } from "../html";
import { fetchText } from "../http";
import { cleanText, foldText, normalizeUrl, slugify, splitSentences, stripWikitext, truncateAtSentence } from "../text";
import { distanceM } from "./overpass";

const SOURCE = "Wikivoyage";
const MAX_NOTE_LENGTH = 1500;
export const WIKIVOYAGE_SCOPE_NOTE =
  "Written by volunteer travellers on Wikivoyage. Customs vary by region, community and situation.";

export function wikivoyageUrl(title: string) {
  const path = title
    .replace(/ /g, "_")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `https://en.wikivoyage.org/wiki/${path}`;
}

export async function fetchWikivoyageArticle(title: string) {
  const url = wikivoyageUrl(title);
  const html = await fetchText(url, { source: SOURCE, kind: "page", minDelayMs: 1500, timeoutMs: 30_000 });
  return { url, html };
}

// When the article was last edited, from the page's JSON-LD metadata
// ("dateModified":"2026-09-12T05:04:16Z").
export function lastEdited(html: string) {
  const match = /"dateModified":"([^"]+)"/.exec(html);
  if (!match) return null;
  const date = new Date(match[1]);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function headingText(section: ReturnType<cheerio.CheerioAPI>) {
  return cleanText(section.children(".mw-heading").first().find("h2, h3, h4, h5").first().text());
}

type SectionBlock = TextBlock & { heading: string | null; anchor: string };

// Collect blocks from a section and its subsections, remembering which
// subsection heading each block sits under.
function sectionBlocks($: cheerio.CheerioAPI, sectionId: string): SectionBlock[] {
  const root = $(`section[aria-labelledby="${sectionId}"]`).first();
  if (!root.length) return [];
  const results: SectionBlock[] = [];
  const walk = (section: ReturnType<cheerio.CheerioAPI>, heading: string | null, anchor: string) => {
    const direct = section.children().toArray();
    const content = direct.filter((child) => child.tagName !== "section");
    for (const block of blocksFromChildren($, content)) results.push({ ...block, heading, anchor });
    for (const child of direct.filter((element) => element.tagName === "section")) {
      const sub = $(child);
      walk(sub, headingText(sub) || heading, sub.attr("aria-labelledby") ?? anchor);
    }
  };
  walk(root, null, sectionId);
  return results;
}

function toNotes(
  blocks: SectionBlock[],
  pageUrl: string,
  sectionName: string,
  sourceUpdatedAt: string | null,
  forcedCategory?: string,
): CulturalNoteRecord[] {
  return blocks
    .filter((block) => block.text.length >= 40)
    .map((block, index) => {
      const { text, truncated } = truncateAtSentence(block.text, MAX_NOTE_LENGTH);
      const category = forcedCategory ?? classifyCulture(text, block.heading ?? "");
      return {
        topic: block.heading ?? categoryLabel(category),
        description: truncated ? `${text} […]` : text,
        category,
        sourceUrl: `${pageUrl}#${block.anchor}`,
        sourceSection: block.heading ? `${sectionName} › ${block.heading}` : sectionName,
        scopeNote: WIKIVOYAGE_SCOPE_NOTE,
        sourceUpdatedAt,
        sortOrder: index,
      };
    });
}

export function parseCountryCulture(html: string, pageUrl: string) {
  const $ = cheerio.load(html);
  const updated = lastEdited(html);
  stripNoise($);
  const respect = toNotes(sectionBlocks($, "Respect"), pageUrl, "Respect", updated);
  const tipping = toNotes(sectionBlocks($, "Tipping"), pageUrl, "Buy › Tipping", updated, "tipping").map((note) => ({
    ...note,
    topic: "Tipping",
    sortOrder: note.sortOrder + respect.length,
  }));
  return { notes: [...respect, ...tipping], foundRespect: respect.length > 0 };
}

// Health passages, used as packing evidence (e.g. "Tap water is unsafe").
export function parseStayHealthy(html: string) {
  const $ = cheerio.load(html);
  stripNoise($);
  return sectionBlocks($, "Stay_healthy").map((block) => block.text);
}

// --- café listings ------------------------------------------------------

// A café-type word anywhere in the name (also inside compounds such as
// "Rathauscafé"), or a description that calls the place a café.
const NAME_CAFE = /(caf[eé]|caff[eè]|coffee|kaffee|espresso|bakery|boulangerie|p[aâ]tisserie|konditorei|confeitaria|padaria|tea-?room|tea ?house)/i;
const TEXT_CAFE =
  /\b(caf[eé]s?|coffee ?shops?|coffeehouses?|coffee bars?|coffee (?:chain|franchise)|bakery|bakeries|p[aâ]tisserie|tea ?rooms?|tea ?houses?|konditorei|confeitaria|padaria|roaster(?:y|ies)?)\b/i;
// Listings described mainly as one of these are restaurants, bars or venues.
const NOT_CAFE =
  /\b(restaurants?|kebab|pizzeria|steakhouse|steak|barbecue|churrascaria|grill|cuisine|bistro|brasserie|pubs?|nightclubs?|cocktails?|live music)\b/i;
const CAFE_HEADING = /\b(caf[eé]s?|coffee|tea)\b/i;
const NIGHTLIFE_HEADINGS = /\b(bars?|pubs?|clubs?|nightlife|clubbing|dance|gay|lgbt|beer|wine|cocktails?)\b/i;

// The first sentence of a Wikivoyage listing says what kind of place it is
// ("Century-old barbecue restaurant…"); later sentences may mention other
// places ("…and a cafe across the street"), so only the first one counts.
export function isCafeListing(name: string, description: string, topSection: string, subHeadings: string[]) {
  const lead = splitSentences(description)[0] ?? "";
  const cafeHeading = topSection === "Drink" && subHeadings.some((heading) => CAFE_HEADING.test(heading));
  const describedAsCafe = TEXT_CAFE.test(lead) || cafeHeading;
  if (!NAME_CAFE.test(name) && !describedAsCafe) return false;
  if (NOT_CAFE.test(lead) && !describedAsCafe) return false;
  if (subHeadings.some((heading) => NIGHTLIFE_HEADINGS.test(heading)) && !describedAsCafe && !NAME_CAFE.test(name)) {
    return false;
  }
  return true;
}
const PRICE_TIERS: [RegExp, number][] = [
  [/^budget/i, 1],
  [/^mid-?range/i, 2],
  [/^splurge/i, 3],
];

const LISTING_CATEGORIES: [string, RegExp][] = [
  ["coffee", /\b(coffee|espresso|roast\w*|barista|kaffee)\b/i],
  ["tea", /\b(tea|teas|chá|matcha)\b/i],
  ["bakery", /\b(baker\w*|pastr\w*|cakes?|croissants?|patisserie|p[aâ]tisserie|konditorei|confeitaria|padaria|desserts?)\b/i],
  ["breakfast", /\b(breakfast|brunch)\b/i],
  ["vegan", /\bvegan\b/i],
  ["vegetarian", /\bvegetarian\b/i],
  ["books", /\b(books?|bookshop|bookstore|librar\w*|livraria|reading)\b/i],
  ["art", /\b(art|arts|gallery|galleries|artists?|design)\b/i],
  ["garden", /\b(garden|terrace|park|outdoor)\b/i],
  ["view", /\b(views?|viewpoint|panoram\w*|rooftop)\b/i],
];

type ListingParams = Record<string, { wt?: string } | undefined>;

function priceTier(headings: string[]) {
  for (const heading of headings) {
    for (const [pattern, level] of PRICE_TIERS) if (pattern.test(heading.replace(/_/g, " "))) return level;
  }
  return null;
}

function listingDate(value: string | undefined) {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(cleanText(value));
  return match ? new Date(`${match[1]}-${match[2]}-${match[3] ?? "01"}T00:00:00Z`).toISOString() : null;
}

export type ListingArea = {
  cityName: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  radiusM: number;
};

export function parseCafeListings(
  html: string,
  pageTitle: string,
  pageUrl: string,
  area: ListingArea,
): Omit<Collected<CafeRecord>, "requestUrl"> {
  const $ = cheerio.load(html);
  const records: CafeRecord[] = [];
  const rejected: Collected<CafeRecord>["rejected"] = [];
  const seen = new Set<string>();

  $('[typeof~="mw:Transclusion"][data-mw]').each((_, element) => {
    let template: { target?: { wt?: string }; params?: ListingParams } | undefined;
    try {
      template = JSON.parse($(element).attr("data-mw") ?? "{}").parts?.[0]?.template;
    } catch {
      return;
    }
    const kind = cleanText(template?.target?.wt).toLowerCase();
    if (!template?.params || !["eat", "drink", "listing"].includes(kind)) return;

    // Section ids from the closest heading outwards, e.g. ["Budget", "Eat"].
    const sections = $(element)
      .parents("section[aria-labelledby]")
      .toArray()
      .map((section) => $(section).attr("aria-labelledby") ?? "");
    const topSection = sections.at(-1) ?? "";
    if (topSection !== "Eat" && topSection !== "Drink") return;

    const params = template.params;
    const name = stripWikitext(params.name?.wt);
    if (!name) return;

    const about = $(element).attr("about");
    const card = about ? $(`.vcard[about="${about}"]`).first() : $();
    const content = cleanText(card.find(".listing-content").first().text()) || stripWikitext(params.content?.wt);
    const subHeadings = sections.slice(0, -1).map((id) => id.replace(/_\d+$/, "").replace(/_/g, " "));
    if (!isCafeListing(name, content, topSection, subHeadings)) return;

    const externalId = `${pageTitle}#${slugify(name)}`;
    if (seen.has(externalId)) return;
    seen.add(externalId);

    const latitude = Number.parseFloat(cleanText(params.lat?.wt));
    const longitude = Number.parseFloat(cleanText(params.long?.wt));
    const hasCoordinates =
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      Math.abs(latitude) <= 90 &&
      Math.abs(longitude) <= 180;
    // Listings far outside the search area are almost certainly mis-tagged.
    if (hasCoordinates && distanceM(latitude, longitude, area.latitude, area.longitude) > area.radiusM + 20_000) {
      rejected.push({ reason: "coordinates far outside the city", sample: name });
      return;
    }

    const address = stripWikitext(params.address?.wt) || null;
    const website = normalizeUrl(params.url?.wt);
    const hours = stripWikitext(params.hours?.wt) || undefined;
    const priceText = stripWikitext(params.price?.wt) || null;
    const text = `${name} ${content}`;
    const anchor = card.find(".listing-name").first().attr("id") ?? name.replace(/ /g, "_");

    records.push({
      externalId,
      name: name.slice(0, 150),
      address: address ? address.slice(0, 255) : null,
      city: area.cityName,
      countryCode: area.countryCode,
      latitude: hasCoordinates ? latitude : null,
      longitude: hasCoordinates ? longitude : null,
      website,
      sourceUrl: `${pageUrl}#${encodeURIComponent(anchor)}`,
      description: content || null,
      categories: LISTING_CATEGORIES.filter(([, pattern]) => pattern.test(text)).map(([key]) => key),
      attributes: hours ? { openingHours: hours } : {},
      nearby: {},
      priceLevel: priceTier(subHeadings),
      priceText,
      sourceUpdatedAt: listingDate(params.lastedit?.wt),
      lastVerifiedAt: null,
      missingFields: [
        ...(address ? [] : ["address"]),
        ...(website ? [] : ["website"]),
        ...(hours ? [] : ["openingHours"]),
        ...(hasCoordinates ? [] : ["coordinates"]),
        "rating",
      ],
    });
  });

  return { records, rejected };
}

// Used to match the same café across sources ("Café du Gros-Chêne" ~ "Gros Chêne").
const GENERIC_NAME_WORDS = new Set(["cafe", "caffe", "coffee", "kaffee", "the", "le", "la", "les", "du", "de", "da", "do", "bar", "shop", "house"]);

export function nameTokens(name: string) {
  return foldText(name)
    .split(" ")
    .filter((token) => token.length > 1 && !GENERIC_NAME_WORDS.has(token));
}
