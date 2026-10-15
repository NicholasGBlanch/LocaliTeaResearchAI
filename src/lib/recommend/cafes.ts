// Café recommendations: explicit, explainable scoring rules over collected
// café attributes. A preference only changes a café's score when the café
// has data about it; unknown values never count for or against a café.

import type { CafeAttributes, CafeNearby } from "@/lib/pipeline/types";
import { PRICE_LEVELS, type Labels, type Reason, type TripPreferences } from "./types";

export type CafeSource = {
  name: string;
  url: string;
  retrievedAt: string;
  sourceUpdatedAt: string | null;
  lastVerifiedAt: string | null;
};

// One café after merging the same place from several sources.
export type CafeCandidate = {
  cafeId: number;
  name: string;
  address: string | null;
  city: string | null;
  website: string | null;
  description: string | null;
  categoriesBySource: { source: string; categories: string[] }[];
  attributes: CafeAttributes;
  nearby: CafeNearby;
  priceLevel: number | null;
  priceText: string | null;
  sources: CafeSource[];
  latitude?: number | null;
  longitude?: number | null;
};

export type ScoredCafe = CafeCandidate & {
  score: number;
  reasons: Reason[];
  matchStrength: "strong" | "weak";
};

export type CafeSummary = {
  totalCandidates: number;
  strongCount: number;
  weakCount: number;
  priceKnownCount: number;
  noPreferences: boolean;
  messages: string[];
};

const PRICE_LABELS = ["", "Budget", "Mid-range", "Splurge", "Splurge"];
const OSM = "OpenStreetMap";

function categorySource(cafe: CafeCandidate, wanted: string[]) {
  return cafe.categoriesBySource.find((entry) => entry.categories.some((category) => wanted.includes(category)));
}

function featureText(feature: { name: string | null; distanceM: number; type?: string }, fallback: string) {
  const name = feature.name ? `${feature.name} ` : "";
  return `${name}(${feature.type ?? fallback}, ${feature.distanceM} m away)`;
}

// Each rule returns reasons; matches add points, conflicts subtract.
const INTEREST_RULES: Record<string, (cafe: CafeCandidate, label: string) => Reason[]> = {
  "coffee-tea": (cafe, label) => {
    const found = categorySource(cafe, ["coffee", "tea"]);
    if (!found) return [];
    const what = found.categories.includes("coffee") && found.categories.includes("tea") ? "coffee and tea" : found.categories.includes("coffee") ? "coffee" : "tea";
    return [{ kind: "match", text: `${found.source} lists it for ${what}, matching your interest in ${label.toLowerCase()}.`, sourceName: found.source }];
  },
  "food-baking": (cafe, label) => {
    const found = categorySource(cafe, ["bakery", "breakfast", "light-meals", "ice-cream"]);
    if (!found) return [];
    const kinds = found.categories.filter((category) => ["bakery", "breakfast", "light-meals", "ice-cream"].includes(category));
    return [{ kind: "match", text: `${found.source} lists ${kinds.join(", ").replace("light-meals", "light meals").replace("ice-cream", "ice cream")}, matching your interest in ${label.toLowerCase()}.`, sourceName: found.source }];
  },
  "art-design": (cafe, label) => {
    if (cafe.nearby.art) return [{ kind: "match", text: `Near ${featureText(cafe.nearby.art, "gallery")}, for your interest in ${label.toLowerCase()}.`, sourceName: OSM }];
    const found = categorySource(cafe, ["art"]);
    return found ? [{ kind: "match", text: `${found.source}'s description mentions art or design.`, sourceName: found.source }] : [];
  },
  "books-quiet": (cafe) => {
    const reasons: Reason[] = [];
    if (cafe.nearby.books) reasons.push({ kind: "match", text: `Next to ${featureText(cafe.nearby.books, "bookshop")}, for your interest in books.`, sourceName: OSM });
    else {
      const found = categorySource(cafe, ["books"]);
      if (found) reasons.push({ kind: "match", text: `${found.source}'s description mentions books or reading.`, sourceName: found.source });
    }
    return reasons;
  },
  nature: (cafe, label) => {
    const reasons: Reason[] = [];
    if (cafe.nearby.park) reasons.push({ kind: "match", text: `Close to ${featureText(cafe.nearby.park, "park")}, for your interest in ${label.toLowerCase()}.`, sourceName: OSM });
    if (cafe.attributes.outdoorSeating) reasons.push({ kind: "match", text: "Has outdoor seating.", sourceName: OSM });
    if (!reasons.length) {
      const found = categorySource(cafe, ["garden"]);
      if (found) reasons.push({ kind: "match", text: `${found.source}'s description mentions a garden, terrace or park.`, sourceName: found.source });
    }
    return reasons;
  },
  photography: (cafe, label) => {
    if (cafe.nearby.viewpoint) return [{ kind: "match", text: `Near ${featureText(cafe.nearby.viewpoint, "viewpoint")}, for your interest in ${label.toLowerCase()}.`, sourceName: OSM }];
    const found = categorySource(cafe, ["view"]);
    return found ? [{ kind: "match", text: `${found.source}'s description mentions views.`, sourceName: found.source }] : [];
  },
};

const SAFETY_RULES: Record<string, (cafe: CafeCandidate) => Reason[]> = {
  "step-free": (cafe) => {
    if (cafe.attributes.wheelchair === "yes") return [{ kind: "match", text: "Marked as wheelchair accessible.", sourceName: OSM }];
    if (cafe.attributes.wheelchair === "limited") return [{ kind: "match", text: "Marked as having limited wheelchair access.", sourceName: OSM }];
    if (cafe.attributes.wheelchair === "no") return [{ kind: "conflict", text: "Marked as not wheelchair accessible.", sourceName: OSM }];
    return [];
  },
  "well-connected": (cafe) => {
    const transit = cafe.nearby.transit;
    if (!transit) return [];
    return [{ kind: "match", text: `Public transport nearby: ${featureText(transit, "stop")}.`, sourceName: OSM }];
  },
  quiet: (cafe) => {
    const count = cafe.nearby.nightlifeWithin100m;
    if (count === undefined) return [];
    if (count === 0) return [{ kind: "match", text: "No bars, pubs or nightclubs are mapped within 100 m.", sourceName: OSM }];
    if (count >= 3) return [{ kind: "conflict", text: `${count} bars, pubs or nightclubs are mapped within 100 m.`, sourceName: OSM }];
    return [];
  },
  daytime: (cafe) =>
    cafe.attributes.openingHours
      ? [{ kind: "match", text: `Opening hours are listed (${cafe.attributes.openingHours}), so you can plan a daytime visit. Check them before you go.`, sourceName: cafe.sources[0]?.name }]
      : [],
};

// Points per reason. Interests weigh most; safety and price next.
const WEIGHTS = { interest: 3, safety: 2, price: 2, alcohol: 1, diet: 1, conflict: -3 };

const ALLERGY_DIET: Record<string, { diet: keyof NonNullable<CafeAttributes["diets"]>; text: string }[]> = {
  gluten: [{ diet: "glutenFree", text: "gluten-free options" }],
  dairy: [
    { diet: "lactoseFree", text: "lactose-free options" },
    { diet: "vegan", text: "vegan options" },
  ],
  eggs: [{ diet: "vegan", text: "vegan options" }],
};

export function hasCafePreferences(preferences: TripPreferences) {
  return (
    preferences.interests.some((key) => key in INTEREST_RULES) ||
    preferences.safety.some((key) => key in SAFETY_RULES) ||
    preferences.priceRange !== null ||
    preferences.alcohol !== null
  );
}

export function scoreCafe(cafe: CafeCandidate, preferences: TripPreferences, labels: Labels): ScoredCafe {
  const reasons: Reason[] = [];
  let score = 0;
  let preferenceMatched = false;
  const add = (items: Reason[], weight: number) => {
    for (const reason of items) {
      reasons.push(reason);
      if (reason.kind === "match") {
        score += weight;
        preferenceMatched = true;
      } else if (reason.kind === "conflict") score += WEIGHTS.conflict;
    }
  };

  for (const interest of preferences.interests) {
    const rule = INTEREST_RULES[interest];
    if (rule) add(rule(cafe, labels[interest] ?? interest), WEIGHTS.interest);
  }
  for (const preference of preferences.safety) {
    const rule = SAFETY_RULES[preference];
    if (rule) add(rule(cafe), WEIGHTS.safety);
  }

  if (preferences.priceRange && cafe.priceLevel !== null) {
    const wanted = PRICE_LEVELS[preferences.priceRange];
    const tier = PRICE_LABELS[cafe.priceLevel];
    if (cafe.priceLevel > wanted) {
      add([{ kind: "conflict", text: `Listed as ${tier} on Wikivoyage, above your ${preferences.priceRange} price range.`, sourceName: "Wikivoyage" }], 0);
    } else {
      add([{ kind: "match", text: `Listed as ${tier} on Wikivoyage, within your ${preferences.priceRange} price range.`, sourceName: "Wikivoyage" }], WEIGHTS.price);
      if (wanted >= 3 && cafe.priceLevel >= 3) score += 1; // upscale places suit an upscale budget
    }
  }

  if (preferences.alcohol === false && cafe.attributes.servesAlcohol) {
    add([{ kind: "conflict", text: "Also serves alcohol, and you said you'd rather avoid alcohol venues.", sourceName: OSM }], 0);
  } else if (preferences.alcohol === true && cafe.attributes.servesAlcohol) {
    add([{ kind: "match", text: "Also serves alcohol.", sourceName: OSM }], WEIGHTS.alcohol);
  }

  // Diet listings are mentioned for relevant allergies, never as a guarantee.
  for (const allergy of preferences.allergies) {
    for (const option of ALLERGY_DIET[allergy] ?? []) {
      const value = cafe.attributes.diets?.[option.diet];
      if (value === "yes" || value === "only" || value === "limited") {
        reasons.push({
          kind: "note",
          text: `OpenStreetMap lists ${option.text}${value === "limited" ? " (limited)" : ""}. That does not mean food is free of ${(labels[allergy] ?? allergy).toLowerCase()} or cross-contact; ask staff.`,
          sourceName: OSM,
        });
        score += WEIGHTS.diet;
        break;
      }
    }
  }

  // Small tie-breaker for listings travellers can act on.
  const completeness = [cafe.address, cafe.website, cafe.attributes.openingHours, cafe.description].filter(Boolean).length;
  score += completeness * 0.25;

  const conflict = reasons.some((reason) => reason.kind === "conflict");
  return { ...cafe, score, reasons, matchStrength: preferenceMatched && !conflict ? "strong" : "weak" };
}

export const MAX_CAFES = 10;
const MIN_STRONG = 3;
const MIN_SHOWN = 6;

// One place per chain, so ten branches of the same brand don't crowd out
// independent cafés.
function chainKey(cafe: CafeCandidate) {
  return (cafe.attributes.brand ?? cafe.name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function recommendCafes(
  candidates: CafeCandidate[],
  preferences: TripPreferences,
  labels: Labels,
  cityName: string,
): { cafes: ScoredCafe[]; summary: CafeSummary } {
  const noPreferences = !hasCafePreferences(preferences);
  const scored = candidates
    .map((cafe) => scoreCafe(cafe, preferences, labels))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const seenChains = new Set<string>();
  const unique = scored.filter((cafe) => {
    const key = chainKey(cafe);
    if (seenChains.has(key)) return false;
    seenChains.add(key);
    return true;
  });

  const strong = unique.filter((cafe) => cafe.matchStrength === "strong").slice(0, MAX_CAFES);
  const weak = unique.filter((cafe) => cafe.matchStrength === "weak");
  const fill = noPreferences ? MAX_CAFES : strong.length < MIN_STRONG ? MIN_SHOWN - strong.length : 0;
  const cafes = [...strong, ...weak.slice(0, Math.max(0, fill))];

  const messages: string[] = [];
  const priceKnownCount = candidates.filter((cafe) => cafe.priceLevel !== null).length;
  if (!candidates.length) {
    messages.push(`No cafés have been collected for ${cityName} yet.`);
  } else if (noPreferences) {
    messages.push(`You haven't chosen interests or café preferences, so these are general suggestions for ${cityName}.`);
  } else if (strong.length < MIN_STRONG) {
    messages.push(
      strong.length
        ? `Only ${strong.length} café${strong.length === 1 ? "" : "s"} in ${cityName} closely matched your preferences, so other cafés are shown as weaker matches.`
        : `No café in ${cityName} closely matched your preferences, so these are weaker matches.`,
    );
  }
  if (preferences.priceRange && !priceKnownCount && candidates.length) {
    messages.push(`Our sources have no price levels for cafés in ${cityName}, so your price range could not be used for ranking.`);
  } else if (preferences.priceRange && priceKnownCount < candidates.length) {
    messages.push(`Price levels are known for ${priceKnownCount} of ${candidates.length} cafés; the rest were ranked without price.`);
  }
  if (preferences.allergies.length) {
    messages.push("Allergy information comes from public listings and is not verified. No café can be assumed to be allergen-free; ask staff about your allergies.");
  }

  return {
    cafes,
    summary: {
      totalCandidates: candidates.length,
      strongCount: strong.length,
      weakCount: cafes.length - strong.length,
      priceKnownCount,
      noPreferences,
      messages,
    },
  };
}
