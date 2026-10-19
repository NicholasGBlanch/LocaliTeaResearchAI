// Explicit keyword rules used by the pipeline: grouping cultural notes into
// categories, and finding sentences in sourced health/insurance text that
// support a packing item. No guessing: a rule only fires on matching text,
// and the matching text is stored as evidence.

import { cleanText, splitSentences } from "@/lib/scraper/text";

export const CULTURE_CATEGORIES = [
  { key: "greetings", label: "Greetings", pattern: /\b(greet\w*|hello|handshakes?|shake hands|kiss\w*|bow\w*|first names?|introduc\w*)\b/gi },
  { key: "dining", label: "Dining and hospitality", pattern: /\b(eat\w*|food|meals?|dining|dinner|lunch|drink\w*|restaurants?|tea|vodka|alcohol|toasts?|plates?|cups?|hospitality|guests?|hosts?|invit\w*|bills?|table)\b/gi },
  { key: "tipping", label: "Tipping", pattern: /\b(tip|tips|tipping|gratuit\w*|service charges?|round\w* up)\b/gi },
  { key: "gestures", label: "Gestures and body language", pattern: /\b(right hand|left hand|open hand|palms?|point\w*|fingers?|gestures?|feet|foot|touch\w*|thumbs?)\b/gi },
  { key: "sensitive", label: "Sensitive topics", pattern: /\b(sensitive|sentiment|offen[cs]\w*|racis\w*|discriminat\w*|controvers\w*|disputes?|intoleran\w*|stereotyp\w*)\b/gi },
  { key: "religion", label: "Religion and sacred places", pattern: /\b(temples?|monaster\w*|church\w*|religio\w*|altars?|buddh\w*|shaman\w*|mosques?|sacred|spiritual|ovoo|holy)\b/gi },
  { key: "dress", label: "Dress", pattern: /\b(dress\w*|cloth\w*|wear\w*|shorts|modest\w*|swimwear|topless)\b/gi },
  { key: "conversation", label: "Conversation", pattern: /\b(conversations?|discuss\w*|topics?|politic\w*|talk\w*|languages?|speak\w*|straightforward|direct|jokes?|compliments?)\b/gi },
  { key: "punctuality", label: "Punctuality", pattern: /\b(punctual\w*|on time|late|lateness|schedules?)\b/gi },
  { key: "public", label: "Public behaviour", pattern: /\b(queu\w*|noise|noisy|quiet|public|smok\w*|litter\w*|recycl\w*|rubbish|trash|neighbou?rs?|sundays?)\b/gi },
  { key: "photography", label: "Photography", pattern: /\b(photograph\w*|photos?(?! ?ID)|cameras?|drones?|filming|videos?)\b/gi },
  { key: "laws", label: "Laws and rules", pattern: /\b(illegal|laws?|legal\w*|penalt\w*|prisons?|fined?|fines|arrest\w*|police|drugs?|licen[cs]e|permits?|passports?|sentences?)\b/gi },
  { key: "lgbt", label: "LGBT+ travellers", pattern: /\b(LGBT\+?|same-sex|gay|lesbian)\b/gi },
] as const;

export type CultureCategory = (typeof CULTURE_CATEGORIES)[number]["key"] | "general";

export function categoryLabel(key: string) {
  return CULTURE_CATEGORIES.find((category) => category.key === key)?.label ?? "General etiquette";
}

// Pick the category with the most keyword hits; a heading counts double.
export function classifyCulture(text: string, heading = ""): CultureCategory {
  let best: CultureCategory = "general";
  let bestScore = 0;
  for (const category of CULTURE_CATEGORIES) {
    const score =
      (text.match(category.pattern)?.length ?? 0) + 2 * (heading.match(category.pattern)?.length ?? 0);
    if (score > bestScore) {
      best = category.key;
      bestScore = score;
    }
  }
  return best;
}

export type EvidenceRule = {
  itemKey: string;
  label: string;
  match: RegExp;
  also?: RegExp;
};

// Packing items that destination sources can justify. Each rule needs the
// item's keyword (and, when given, a second confirming phrase) in the same
// passage of text.
export const PACKING_EVIDENCE_RULES: EvidenceRule[] = [
  {
    itemKey: "insect-repellent",
    label: "Insect-borne illness is mentioned",
    match: /\b(dengue|zika|malaria|yellow fever|chikungunya|oropouche|mosquito\w*|ticks?|tick-borne|biting insects)\b/i,
    // About exposure, not entry paperwork ("proof of vaccination is required").
    also: /\b(risks?|mosquito\w*|bites?|biting|outbreaks?|present|common|cases)\b/i,
  },
  {
    itemKey: "sunscreen",
    label: "Strong sun is mentioned",
    match: /\b(high UV|UV levels|UV index|sunburn|strong sun)\b/i,
  },
  {
    itemKey: "water-purification",
    label: "Tap water safety is mentioned",
    match: /\btap water\b/i,
    also: /\b(unsafe|not safe|contaminat\w*|do not drink|don't drink|filter\w*|boil\w*)\b/i,
  },
  {
    itemKey: "travel-insurance",
    label: "Travel insurance is advised",
    match: /\btravel insurance\b/i,
    also: /\b(get|take out|have|need|require)\b/i,
  },
  {
    itemKey: "face-mask",
    label: "Air pollution and masks are mentioned",
    match: /\bmasks?\b/i,
    also: /\b(pollut\w*|smog|air quality)\b/i,
  },
];

// Season words such as "especially between April and October" limit when
// a piece of evidence applies. Returns month numbers, or null for all year.
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function monthsMentioned(text: string): number[] | null {
  const match = /between (\w+) and (\w+)/i.exec(text);
  if (!match) return null;
  const from = MONTHS.indexOf(match[1].toLowerCase());
  const to = MONTHS.indexOf(match[2].toLowerCase());
  if (from < 0 || to < 0) return null;
  const months: number[] = [];
  for (let month = from; ; month = (month + 1) % 12) {
    months.push(month + 1);
    if (month === to) break;
  }
  return months;
}

// Split passages into the smallest quotable units: single sentences, single
// bullet points, or a short list together with its introductory line
// ("Health risks include: dengue, chikungunya").
export function evidenceUnits(passages: string[]) {
  const units: string[] = [];
  for (const passage of passages) {
    const lines = passage.split("\n");
    const bullets = lines.filter((line) => line.startsWith("• ")).map((line) => line.slice(2).trim());
    if (bullets.length && !lines[0].startsWith("• ")) {
      units.push(`${cleanText(lines[0])} ${bullets.join(", ")}`);
    } else if (bullets.length) {
      for (const bullet of bullets) units.push(...splitSentences(bullet));
    } else {
      units.push(...splitSentences(passage));
    }
  }
  return units;
}

// passages: blocks of text (a paragraph, or a list with its intro line).
export function findPackingEvidence(passages: string[]) {
  const found = new Map<string, { rule: EvidenceRule; evidence: string }>();
  const units = evidenceUnits(passages);
  for (const rule of PACKING_EVIDENCE_RULES) {
    for (const text of units) {
      if (rule.match.test(text) && (!rule.also || rule.also.test(text))) {
        // Keep the shortest matching unit: it is the most specific quote.
        const current = found.get(rule.itemKey);
        if (!current || text.length < current.evidence.length) found.set(rule.itemKey, { rule, evidence: text });
      }
    }
  }
  return [...found.values()];
}
