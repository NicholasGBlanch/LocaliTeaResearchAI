// Cultural customs and etiquette for a trip: the destination's collected
// notes, grouped by category, with the groups that matter most for this
// trip's plans shown first (and the reason they were moved up).

import { categoryLabel } from "@/lib/pipeline/categorize";
import type { TripPreferences } from "./types";

export type CultureNote = {
  noteId: number;
  topic: string;
  description: string;
  category: string;
  scopeNote: string | null;
  sourceName: string;
  sourceUrl: string | null;
  sourceSection: string | null;
  retrievedAt: string | null;
  isEditorial: boolean;
};

export type CultureGroup = {
  category: string;
  label: string;
  highlight: string | null;
  notes: CultureNote[];
};

const ORDER = [
  "greetings",
  "conversation",
  "dining",
  "tipping",
  "gestures",
  "dress",
  "religion",
  "public",
  "punctuality",
  "photography",
  "sensitive",
  "lgbt",
  "laws",
  "general",
];

type Boost = { categories: string[]; text: RegExp | null; highlight: string };

function boostsFor(preferences: TripPreferences): Boost[] {
  const boosts: Boost[] = [];
  if (preferences.activities.includes("dining-out")) {
    boosts.push({ categories: ["dining", "tipping"], text: null, highlight: "Shown first because you plan to dine out." });
  } else if (preferences.interests.some((key) => key === "food-baking" || key === "coffee-tea")) {
    boosts.push({ categories: ["dining", "tipping"], text: null, highlight: "Shown first because of your interest in food and drink." });
  }
  if (preferences.interests.includes("photography")) {
    boosts.push({ categories: ["photography"], text: /\b(photo\w*|cameras?|drones?)\b/i, highlight: "Shown first because of your interest in photography." });
  }
  if (preferences.activities.includes("hiking")) {
    boosts.push({ categories: [], text: /\b(ger|gers|nomad\w*|countryside|rural|hiking|trails?|mountains?)\b/i, highlight: "Relevant to the hiking you have planned." });
  }
  if (preferences.alcohol === true) {
    boosts.push({ categories: [], text: /\b(alcohol\w*|vodka|beer|wine|drinking)\b/i, highlight: "Relevant because you're open to alcohol venues." });
  }
  return boosts;
}

export function organizeCulture(notes: CultureNote[], preferences: TripPreferences) {
  const boosts = boostsFor(preferences);
  const groups = new Map<string, CultureGroup>();
  for (const note of notes) {
    const category = ORDER.includes(note.category) ? note.category : "general";
    if (!groups.has(category)) groups.set(category, { category, label: categoryLabel(category), highlight: null, notes: [] });
    groups.get(category)!.notes.push(note);
  }

  for (const group of groups.values()) {
    // Sourced notes before team notes, then in source order.
    group.notes.sort((a, b) => Number(a.isEditorial) - Number(b.isEditorial));
    const boost = boosts.find(
      (candidate) =>
        candidate.categories.includes(group.category) ||
        (candidate.text !== null && group.notes.some((note) => candidate.text!.test(note.description))),
    );
    group.highlight = boost?.highlight ?? null;
  }

  const rank = (group: CultureGroup) => (group.highlight ? -1 : 0) * 100 + ORDER.indexOf(group.category);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b));
}

export const CULTURE_LIMITATIONS =
  "Customs vary by region, community and situation, and these notes can't cover everyone. They come from Wikivoyage (written by volunteer travellers), GOV.UK travel advice (written by the UK government for British travellers) and a few LocaliTea team notes that are not linked to an external source.";
