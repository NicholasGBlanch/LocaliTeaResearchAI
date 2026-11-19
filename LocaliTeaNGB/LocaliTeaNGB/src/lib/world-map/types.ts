export interface CountrySummary {
  id: string;
  iso3: string | null;
  name: string;
  region: string;
  aliases: string[];
  flagId: string | null;
}

export interface WorldCountry extends CountrySummary {
  path: string;
  bounds: [number, number, number, number];
}

export interface CountryCity {
  name: string;
  x: number;
  y: number;
  capital: boolean;
  population?: number;
  source?: string;
}

export interface CountryDetail {
  id: string;
  name: string;
  region: string;
  path: string;
  viewBox: [number, number, number, number];
  cities: CountryCity[];
  insets?: Array<{ label: string; bounds: [number, number, number, number] }>;
  note?: string;
}
