// Detailed settlement atlases available from both world-map entry points.
export const COUNTRY_ATLASES = {
  AR: "argentina", BE: "belgium", BR: "brazil", CH: "switzerland", MN: "mongolia", ZA: "south-africa",
} as const;

export function countryAtlasUrl(countryId: string, place?: string | null): string | null {
  const code = countryId.toUpperCase();
  if (!Object.hasOwn(COUNTRY_ATLASES, code)) return null;
  const slug = COUNTRY_ATLASES[code as keyof typeof COUNTRY_ATLASES];
  return `/maps/${slug}/index.html${place ? `#place=${encodeURIComponent(place)}` : ""}`;
}
