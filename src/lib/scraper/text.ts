// Small text helpers shared by the parsers and the pipeline.

import { createHash } from "node:crypto";

export function cleanText(value: string | null | undefined) {
  return (value ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// Same normalization as the SQL used for the v4 editorial notes.
export function contentHash(value: string) {
  return sha256(cleanText(value).toLowerCase());
}

// Lowercase, without accents or punctuation: "Café du Gros-Chêne" -> "cafe du gros chene".
export function foldText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const ABBREVIATION = /\b(e\.g|i\.e|etc|vs|approx|ca|incl|fr|st|mr|mrs|ms|dr|no|nr)\.$/i;

// Split at ". " (or ! ?) before a capital letter, digit or quote, without
// breaking after abbreviations such as "e.g." or "Fr.".
export function splitSentences(text: string) {
  const clean = cleanText(text);
  const sentences: string[] = [];
  let start = 0;
  for (const match of clean.matchAll(/[.!?]+["')\]”’]*\s+(?=[\p{Lu}\d"'“‘(])/gu)) {
    const end = match.index + match[0].length;
    const candidate = clean.slice(start, end).trim();
    if (ABBREVIATION.test(candidate.replace(/["')\]”’]+$/, ""))) continue;
    sentences.push(candidate);
    start = end;
  }
  const rest = clean.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

// Cut long text at a sentence boundary so a quote never ends mid-sentence.
export function truncateAtSentence(text: string, maxLength: number) {
  const clean = cleanText(text);
  if (clean.length <= maxLength) return { text: clean, truncated: false };
  let result = "";
  for (const sentence of splitSentences(clean)) {
    if ((result + " " + sentence).trim().length > maxLength) break;
    result = (result + " " + sentence).trim();
  }
  return { text: result || clean.slice(0, maxLength).replace(/\s+\S*$/, "") + "…", truncated: true };
}

const NAMED_ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", ndash: "–", mdash: "—" };

export function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : entity;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

// Wikitext template parameters can contain links, formatting and entities.
export function stripWikitext(value: string | undefined) {
  return cleanText(
    decodeEntities(
      (value ?? "")
        .replace(/\{\{[^{}]*\}\}/g, "")
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
        .replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, "$1")
        .replace(/'{2,}/g, "")
        .replace(/<[^>]+>/g, ""),
    ),
  );
}

// Accept only absolute http(s) URLs; add https:// to bare "www." hosts.
export function normalizeUrl(value: string | null | undefined) {
  const raw = cleanText(value);
  if (!raw) return null;
  const candidate = /^https?:\/\//i.test(raw) ? raw : /^www\./i.test(raw) ? `https://${raw}` : null;
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function slugify(value: string) {
  return foldText(value).replace(/\s+/g, "-");
}
