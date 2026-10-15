// OpenStreetMap cafés via the Overpass API, plus the mapped features around
// them (parks, galleries, bookshops, viewpoints, transit, nightlife) that
// let recommendations explain why a café suits someone.
//
// Data © OpenStreetMap contributors, ODbL 1.0.

import type { CafeAttributes, CafeNearby, CafeRecord, Collected, DietOption, NearbyFeature } from "@/lib/pipeline/types";
import { cleanText, normalizeUrl } from "../text";
import { fetchText, SourceError } from "../http";

const SOURCE = "OpenStreetMap (Overpass API)";

// Public instances listed on the OpenStreetMap wiki. The first one that
// answers is used; set OVERPASS_ENDPOINTS to override.
const DEFAULT_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

export function overpassEndpoints() {
  const configured = process.env.OVERPASS_ENDPOINTS?.split(",").map((value) => value.trim()).filter(Boolean);
  return configured?.length ? configured : DEFAULT_ENDPOINTS;
}

export type SearchArea = {
  cityName: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  radiusM: number;
};

// Context features are searched slightly beyond the café radius so cafés
// near the edge still get accurate "nearby" information.
const CONTEXT_MARGIN_M = 400;

export function buildCafeQuery(area: SearchArea) {
  const around = `around:${area.radiusM},${area.latitude},${area.longitude}`;
  const wider = `around:${area.radiusM + CONTEXT_MARGIN_M},${area.latitude},${area.longitude}`;
  return `[out:json][timeout:90];
nwr["amenity"="cafe"](${around})->.cafes;
.cafes out meta center;
nwr["leisure"~"^(park|garden|nature_reserve)$"]["name"](${wider})->.parks;
.parks out tags bb;
(
  nwr["tourism"~"^(gallery|museum|viewpoint)$"](${wider});
  nwr["amenity"~"^(arts_centre|library|bar|pub|nightclub)$"](${wider});
  nwr["shop"="books"](${wider});
  nwr["railway"~"^(station|halt|tram_stop|subway_entrance)$"](${wider});
  nwr["public_transport"="station"](${wider});
  node["highway"="bus_stop"](${wider});
)->.context;
.context out tags center;`;
}

type OsmElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  timestamp?: string;
  tags?: Record<string, string>;
};

type OverpassResponse = { elements?: OsmElement[]; remark?: string };

export async function fetchOverpass(area: SearchArea) {
  const query = buildCafeQuery(area);
  const problems: string[] = [];
  for (const endpoint of overpassEndpoints()) {
    try {
      const text = await fetchText(endpoint, {
        source: SOURCE,
        kind: "api",
        method: "POST",
        body: new URLSearchParams({ data: query }).toString(),
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        timeoutMs: 100_000, // a little longer than the query's own 90 s limit
        retries: 1,
        minDelayMs: 2000,
      });
      const json = JSON.parse(text) as OverpassResponse;
      // Overpass reports timeouts and memory limits in "remark" with a 200 status.
      if (json.remark && /error|timed out|out of memory/i.test(json.remark)) {
        throw new SourceError(`Overpass could not finish the query: ${json.remark}`, SOURCE);
      }
      return { json, endpoint, query };
    } catch (error) {
      problems.push(`${new URL(endpoint).host}: ${(error as Error).message}`);
    }
  }
  throw new SourceError(`No Overpass server answered. ${problems.join(" | ")}`, SOURCE);
}

// --- geometry -------------------------------------------------------------

export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

type Feature = { kind: string; type: string; name: string | null; lat: number; lon: number; bounds?: OsmElement["bounds"] };

function distanceToFeature(lat: number, lon: number, feature: Feature) {
  if (feature.bounds) {
    // Distance to the nearest edge of the bounding box; zero when inside.
    const { minlat, minlon, maxlat, maxlon } = feature.bounds;
    return distanceM(lat, lon, Math.min(Math.max(lat, minlat), maxlat), Math.min(Math.max(lon, minlon), maxlon));
  }
  return distanceM(lat, lon, feature.lat, feature.lon);
}

const ART_NAME = /\b(art|arts|arte|kunst|design|galer|gallery|museu de arte)/i;

function classify(tags: Record<string, string>): { kind: string; type: string } | null {
  if (tags.leisure && ["park", "garden", "nature_reserve"].includes(tags.leisure)) return { kind: "park", type: tags.leisure };
  if (tags.tourism === "gallery" || tags.amenity === "arts_centre") return { kind: "art", type: tags.tourism ?? tags.amenity };
  if (tags.tourism === "museum") {
    return ["art", "arts", "design"].includes(tags.museum ?? "") || ART_NAME.test(tags.name ?? "")
      ? { kind: "art", type: "museum" }
      : null;
  }
  if (tags.shop === "books") return { kind: "books", type: "bookshop" };
  if (tags.amenity === "library") return { kind: "books", type: "library" };
  if (tags.tourism === "viewpoint") return { kind: "viewpoint", type: "viewpoint" };
  if (["bar", "pub", "nightclub"].includes(tags.amenity ?? "")) return { kind: "nightlife", type: tags.amenity };
  if (tags.railway === "subway_entrance") return { kind: "transit", type: "subway" };
  if (tags.railway === "tram_stop") return { kind: "transit", type: "tram stop" };
  if (tags.railway === "station" || tags.railway === "halt" || tags.public_transport === "station") {
    return { kind: "transit", type: tags.station === "subway" ? "subway" : "station" };
  }
  if (tags.highway === "bus_stop") return { kind: "transit", type: "bus stop" };
  return null;
}

// How close a feature must be to count as "nearby", in metres.
const NEARBY_LIMIT_M: Record<string, number> = { park: 150, art: 200, books: 60, viewpoint: 300 };
const TRANSIT_LIMIT_M: Record<string, number> = { station: 400, subway: 400, "tram stop": 300, "bus stop": 150 };

function nearest(lat: number, lon: number, features: Feature[], limitFor: (feature: Feature) => number) {
  let best: NearbyFeature | undefined;
  for (const feature of features) {
    const distance = distanceToFeature(lat, lon, feature);
    if (distance > limitFor(feature)) continue;
    // Prefer named features; among those, the closest.
    const better =
      !best ||
      (feature.name && !best.name) ||
      (Boolean(feature.name) === Boolean(best.name) && distance < best.distanceM);
    if (better) best = { name: feature.name, distanceM: Math.round(distance), type: feature.type };
  }
  return best;
}

export function computeNearby(lat: number, lon: number, features: Feature[]): CafeNearby {
  const byKind = (kind: string) => features.filter((feature) => feature.kind === kind);
  const nearby: CafeNearby = {};
  for (const kind of ["park", "art", "books", "viewpoint"] as const) {
    const found = nearest(lat, lon, byKind(kind), () => NEARBY_LIMIT_M[kind]);
    if (found) nearby[kind] = found;
  }
  // Rail, subway and tram stops count first; bus stops are everywhere in
  // these cities, so they are only used when no rail-type stop is close.
  const transitFeatures = byKind("transit");
  const transit =
    nearest(lat, lon, transitFeatures.filter((feature) => feature.type !== "bus stop"), (feature) => TRANSIT_LIMIT_M[feature.type] ?? 150) ??
    nearest(lat, lon, transitFeatures.filter((feature) => feature.type === "bus stop"), () => TRANSIT_LIMIT_M["bus stop"]);
  if (transit) nearby.transit = transit;
  nearby.nightlifeWithin100m = byKind("nightlife").filter((feature) => distanceToFeature(lat, lon, feature) <= 100).length;
  return nearby;
}

// --- tag normalization ----------------------------------------------------

const CUISINE_CATEGORIES: Record<string, string> = {
  coffee_shop: "coffee",
  coffee: "coffee",
  tea: "tea",
  bubble_tea: "tea",
  cake: "bakery",
  pastry: "bakery",
  bakery: "bakery",
  donut: "bakery",
  crepe: "bakery",
  waffle: "bakery",
  breakfast: "breakfast",
  brunch: "breakfast",
  ice_cream: "ice-cream",
  frozen_yogurt: "ice-cream",
  sandwich: "light-meals",
  salad: "light-meals",
  juice: "juice",
  vegan: "vegan",
  vegetarian: "vegetarian",
};

function yesNo(value: string | undefined) {
  if (value === undefined) return undefined;
  if (["yes", "only", "true"].includes(value)) return true;
  if (["no", "false"].includes(value)) return false;
  return undefined;
}

function diet(value: string | undefined): DietOption | undefined {
  return value && ["yes", "only", "limited", "no"].includes(value) ? (value as DietOption) : undefined;
}

// "2024-05-01" or "2024-05" -> ISO date string, otherwise null.
function osmDate(value: string | undefined) {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value?.trim() ?? "");
  if (!match) return null;
  const date = new Date(`${match[1]}-${match[2]}-${match[3] ?? "01"}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.getTime() > Date.now() ? null : date.toISOString();
}

function formatAddress(tags: Record<string, string>, countryCode: string) {
  if (tags["addr:full"]) return cleanText(tags["addr:full"]);
  const street = cleanText(tags["addr:street"] ?? tags["addr:place"]);
  if (!street) return null;
  const number = cleanText(tags["addr:housenumber"]);
  const line1 = number ? (countryCode === "BR" ? `${street}, ${number}` : `${street} ${number}`) : street;
  const line2 = [cleanText(tags["addr:postcode"]), cleanText(tags["addr:city"])].filter(Boolean).join(" ");
  return [line1, line2].filter(Boolean).join(", ");
}

export function normalizeOsmCafe(element: OsmElement, area: SearchArea, features: Feature[]) {
  const tags = element.tags ?? {};
  const name = cleanText(tags.name ?? tags["name:en"]);
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  if (!name) return { error: "missing name" as const };
  if (lat === undefined || lon === undefined) return { error: "missing coordinates" as const };

  const categories = new Set<string>();
  for (const value of (tags.cuisine ?? "").split(";").map((part) => part.trim().toLowerCase())) {
    if (CUISINE_CATEGORIES[value]) categories.add(CUISINE_CATEGORIES[value]);
  }
  if (tags["diet:vegan"] === "only") categories.add("vegan");

  const wifi = tags.internet_access
    ? ["wlan", "yes", "wifi"].includes(tags.internet_access)
      ? true
      : tags.internet_access === "no"
        ? false
        : undefined
    : undefined;
  const alcoholTags = [tags.bar, tags.alcohol, tags["drink:beer"], tags["drink:wine"], tags["drink:alcohol"]];
  const servesAlcohol = alcoholTags.some((value) => value === "yes" || value === "served")
    ? true
    : tags.alcohol === "no"
      ? false
      : undefined;

  const attributes: CafeAttributes = {
    outdoorSeating: yesNo(tags.outdoor_seating),
    wheelchair: ["yes", "limited", "no"].includes(tags.wheelchair ?? "")
      ? (tags.wheelchair as "yes" | "limited" | "no")
      : undefined,
    wifi,
    openingHours: cleanText(tags.opening_hours) || undefined,
    servesAlcohol,
    takeaway: yesNo(tags.takeaway),
    brand: cleanText(tags.brand) || undefined,
    diets: {
      vegan: diet(tags["diet:vegan"]),
      vegetarian: diet(tags["diet:vegetarian"]),
      glutenFree: diet(tags["diet:gluten_free"]),
      lactoseFree: diet(tags["diet:lactose_free"]),
    },
  };

  const address = formatAddress(tags, area.countryCode);
  const website = normalizeUrl(tags.website ?? tags["contact:website"]);
  const record: CafeRecord = {
    externalId: `${element.type}/${element.id}`,
    name: name.slice(0, 150),
    address: address ? address.slice(0, 255) : null,
    city: cleanText(tags["addr:city"]) || area.cityName,
    countryCode: area.countryCode,
    latitude: lat,
    longitude: lon,
    website,
    sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
    description: cleanText(tags.description) || null,
    categories: [...categories],
    attributes: JSON.parse(JSON.stringify(attributes)), // drop undefined keys
    nearby: computeNearby(lat, lon, features),
    priceLevel: null,
    priceText: null,
    sourceUpdatedAt: element.timestamp ?? null,
    lastVerifiedAt: osmDate(tags.check_date ?? tags["survey:date"]),
    missingFields: [
      ...(address ? [] : ["address"]),
      ...(website ? [] : ["website"]),
      ...(attributes.openingHours ? [] : ["openingHours"]),
      "rating",
      "priceLevel",
    ],
  };
  return { record };
}

export function parseOverpass(json: OverpassResponse, area: SearchArea): Omit<Collected<CafeRecord>, "requestUrl"> {
  const cafes: OsmElement[] = [];
  const features: Feature[] = [];
  const seen = new Set<string>();

  for (const element of json.elements ?? []) {
    const tags = element.tags ?? {};
    const key = `${element.type}/${element.id}`;
    if (tags.amenity === "cafe") {
      if (!seen.has(key)) cafes.push(element);
      seen.add(key);
      continue;
    }
    const kind = classify(tags);
    const lat = element.lat ?? element.center?.lat ?? (element.bounds ? (element.bounds.minlat + element.bounds.maxlat) / 2 : undefined);
    const lon = element.lon ?? element.center?.lon ?? (element.bounds ? (element.bounds.minlon + element.bounds.maxlon) / 2 : undefined);
    if (!kind || lat === undefined || lon === undefined) continue;
    features.push({ ...kind, name: cleanText(tags.name) || null, lat, lon, bounds: element.bounds });
  }

  const records: CafeRecord[] = [];
  const rejected: Collected<CafeRecord>["rejected"] = [];
  for (const element of cafes) {
    const result = normalizeOsmCafe(element, area, features);
    if ("record" in result && result.record) records.push(result.record);
    else rejected.push({ reason: result.error ?? "invalid", sample: `${element.type}/${element.id}` });
  }
  return { records, rejected };
}

export async function collectOsmCafes(area: SearchArea): Promise<Collected<CafeRecord> & { endpoint: string }> {
  const { json, endpoint, query } = await fetchOverpass(area);
  const parsed = parseOverpass(json, area);
  const requestUrl = `${endpoint}?data=${encodeURIComponent(query)}`;
  return { ...parsed, requestUrl, endpoint };
}
