// Internal record shapes produced by the source connectors and stored by
// the pipeline. Every record carries where it came from.

export type SourceKey =
  | "osm-overpass"
  | "wikivoyage"
  | "govuk-fcdo"
  | "open-meteo"
  | "wikipedia-mains"
  | "localitea-editorial";

export type DataKind = "cafes" | "culture" | "climate" | "packing";

export type NearbyFeature = { name: string | null; distanceM: number; type?: string };

// Features mapped near a café, used to explain matches ("next to a park").
export type CafeNearby = {
  park?: NearbyFeature;
  art?: NearbyFeature;
  books?: NearbyFeature;
  viewpoint?: NearbyFeature;
  transit?: NearbyFeature;
  nightlifeWithin100m?: number;
};

export type DietOption = "yes" | "only" | "limited" | "no";

export type CafeAttributes = {
  outdoorSeating?: boolean;
  wheelchair?: "yes" | "limited" | "no";
  wifi?: boolean;
  openingHours?: string;
  servesAlcohol?: boolean;
  takeaway?: boolean;
  brand?: string;
  diets?: {
    vegan?: DietOption;
    vegetarian?: DietOption;
    glutenFree?: DietOption;
    lactoseFree?: DietOption;
  };
};

export type CafeRecord = {
  externalId: string;
  name: string;
  address: string | null;
  city: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  website: string | null;
  sourceUrl: string;
  description: string | null;
  categories: string[];
  attributes: CafeAttributes;
  nearby: CafeNearby;
  priceLevel: number | null;
  priceText: string | null;
  sourceUpdatedAt: string | null;
  lastVerifiedAt: string | null;
  missingFields: string[];
};

export type CulturalNoteRecord = {
  topic: string;
  description: string;
  category: string;
  sourceUrl: string;
  sourceSection: string;
  scopeNote: string;
  sourceUpdatedAt: string | null;
  sortOrder: number;
};

export type PackingEvidenceRecord = {
  itemKey: string;
  note: string;
  evidence: string;
  sourceUrl: string;
};

export type ClimateMonth = {
  month: number;
  avgHighC: number;
  avgLowC: number;
  precipitationMm: number;
  wetDays: number;
  snowDays: number;
  sunshineHours: number | null;
};

export type ClimateNormals = {
  months: ClimateMonth[];
  yearFrom: number;
  yearTo: number;
  sourceUrl: string;
};

export type ForecastDay = {
  date: string;
  highC: number | null;
  lowC: number | null;
  precipitationMm: number | null;
  precipitationProbability: number | null;
  snowfallCm: number | null;
  uvIndexMax: number | null;
};

// Result of one connector call, before it is stored.
export type Collected<T> = {
  records: T[];
  rejected: { reason: string; sample: string }[];
  requestUrl: string;
};
