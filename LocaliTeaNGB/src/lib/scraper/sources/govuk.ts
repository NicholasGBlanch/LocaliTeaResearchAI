// GOV.UK foreign travel advice (FCDO) through the documented GOV.UK Content
// API. Used for "Laws and cultural differences" and for health/insurance
// passages that support packing items. Open Government Licence v3.0.

import * as cheerio from "cheerio";
import type { CulturalNoteRecord } from "@/lib/pipeline/types";
import { classifyCulture } from "@/lib/pipeline/categorize";
import { blocksFromChildren, type TextBlock } from "../html";
import { fetchJson } from "../http";
import { cleanText, truncateAtSentence } from "../text";

const SOURCE = "GOV.UK travel advice";
export const GOVUK_SCOPE_NOTE =
  "Official UK government travel advice, written for British travellers. Laws apply to every visitor; check the latest advice before you travel.";

type TravelAdvicePart = { slug: string; title: string; body: string };
export type TravelAdvice = {
  title: string;
  base_path: string;
  public_updated_at?: string;
  details: { parts?: TravelAdvicePart[] };
};

export function travelAdviceUrls(slug: string) {
  return {
    api: `https://www.gov.uk/api/content/foreign-travel-advice/${encodeURIComponent(slug)}`,
    page: `https://www.gov.uk/foreign-travel-advice/${encodeURIComponent(slug)}`,
  };
}

export async function fetchTravelAdvice(slug: string) {
  const urls = travelAdviceUrls(slug);
  const advice = await fetchJson<TravelAdvice>(urls.api, { source: SOURCE, kind: "api", minDelayMs: 500 });
  if (!advice.details?.parts?.length) {
    throw new Error(`${SOURCE} for "${slug}" has no sections in the expected format.`);
  }
  return { advice, ...urls };
}

// Blocks under one h2, grouped by the h3 they sit under.
function blocksUnderHeading(body: string, h2Pattern: RegExp) {
  const $ = cheerio.load(body);
  const groups: { heading: string | null; anchor: string | null; blocks: TextBlock[] }[] = [];
  let inside = false;
  let current: (typeof groups)[number] | null = null;
  for (const element of $("body").children().toArray()) {
    const tag = element.tagName.toLowerCase();
    if (tag === "h2") {
      inside = h2Pattern.test(cleanText($(element).text()));
      current = inside ? { heading: null, anchor: $(element).attr("id") ?? null, blocks: [] } : null;
      if (current) groups.push(current);
      continue;
    }
    if (!inside) continue;
    if (tag === "h3") {
      current = { heading: cleanText($(element).text()), anchor: $(element).attr("id") ?? null, blocks: [] };
      groups.push(current);
      continue;
    }
    current?.blocks.push(...blocksFromChildren($, [element]));
  }
  return groups.filter((group) => group.blocks.length);
}

// Subsections that are about UK services rather than local customs or laws.
const SKIP_HEADINGS = /\b(phone|wifi|coverage|consular|embassy)\b/i;
// "Read more advice for LGBT+ travellers." style link lines.
const LINK_ONLY = /^(read|see|find out|check|get) (more|our|the|advice|general|information)/i;

export function parseLawsAndCulture(advice: TravelAdvice, pageUrl: string): CulturalNoteRecord[] {
  const part = advice.details.parts?.find((candidate) => candidate.slug === "safety-and-security");
  if (!part) return [];
  const partUrl = `${pageUrl}/${part.slug}`;
  const notes: CulturalNoteRecord[] = [];
  for (const group of blocksUnderHeading(part.body, /laws and cultural differences/i)) {
    if (!group.heading || SKIP_HEADINGS.test(group.heading)) continue;
    const paragraphs = group.blocks.map((block) => block.text).filter((text) => !LINK_ONLY.test(text));
    if (!paragraphs.length) continue;
    const { text, truncated } = truncateAtSentence(paragraphs.join("\n\n"), 1500);
    notes.push({
      topic: group.heading,
      description: truncated ? `${text} […]` : text,
      category: classifyCulture(text, group.heading),
      sourceUrl: group.anchor ? `${partUrl}#${group.anchor}` : partUrl,
      sourceSection: `Safety and security › Laws and cultural differences › ${group.heading}`,
      scopeNote: GOVUK_SCOPE_NOTE,
      sourceUpdatedAt: advice.public_updated_at ?? null,
      sortOrder: notes.length,
    });
  }
  return notes;
}

// Health and insurance passages, used as packing evidence.
export function healthPassages(advice: TravelAdvice, pageUrl: string) {
  const passages: { text: string; sourceUrl: string }[] = [];
  for (const slug of ["health", "warnings-and-insurance"]) {
    const part = advice.details.parts?.find((candidate) => candidate.slug === slug);
    if (!part) continue;
    const $ = cheerio.load(part.body);
    for (const block of blocksFromChildren($, $("body").children().toArray())) {
      passages.push({ text: block.text, sourceUrl: `${pageUrl}/${slug}` });
    }
  }
  return passages;
}
