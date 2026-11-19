import { countryById } from '@/lib/world-map/country-data';

export type MapDestination = { name: string; countryCode: string; countryName: string };
type SearchParams = Record<string, string | string[] | undefined>;

/** Read a map handoff without accepting duplicate or malformed location values. */
export function mapDestinationFromSearch(params: SearchParams): MapDestination | null {
  if (typeof params.destination !== 'string') return null;
  const name = params.destination.trim();
  if (!name || name.length > 120 || /\p{Cc}/u.test(name)) return null;
  const code = params.destinationCountry ?? 'CH';
  if (typeof code !== 'string') return null;
  const country = countryById.get(code.trim().toUpperCase());
  if (!country) return null;
  return { name, countryCode: country.id, countryName: country.name };
}
