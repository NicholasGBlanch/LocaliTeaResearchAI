import { z } from 'zod';
import type { ToolResult } from './types';
import { readJsonBounded } from './http';
import { journeyTool, planSwissJourney } from './journey';
export { readJsonBounded } from './http';

const text = z.string().trim().min(2).max(120).refine(value => !/[\x00-\x1f]/.test(value));
const locationArgs = z.object({ name: text, countryCode: z.string().regex(/^[A-Za-z]{2}$/).optional() }).strict();
const connectionArgs = z.object({
  from: text, to: text,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const day = new Date(value); return !Number.isNaN(day.valueOf()) && day.toISOString().slice(0, 10) === value;
  }).optional(),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
}).strict();

export const toolDefinitions = [
  journeyTool,
  { type: 'function', function: {
    name: 'lookup_location',
    description: 'Look up cities or postal codes using Open-Meteo. Returns up to three matches, coordinates, country and timezone. Not precise address geocoding. Use countryCode to disambiguate.',
    parameters: { type: 'object', properties: {
      name: { type: 'string', description: 'City name or postal code, e.g. Zurich' },
      countryCode: { type: 'string', description: 'Optional two-letter country code, e.g. CH' },
    }, required: ['name'], additionalProperties: false },
  } },
  { type: 'function', function: {
    name: 'search_swiss_connections',
    description: 'Find up to three public transport connections within Switzerland via transport.opendata.ch. Returns actual departure/arrival timestamps and sections; no fares or booking. date/time are local Swiss time. Omit date/time only for next departures.',
    parameters: { type: 'object', properties: {
      from: { type: 'string', description: 'Swiss departure stop, e.g. Zurich Flughafen' },
      to: { type: 'string', description: 'Swiss arrival stop, e.g. Zurich HB' },
      date: { type: 'string', description: 'Optional date YYYY-MM-DD' },
      time: { type: 'string', description: 'Optional Swiss local departure time HH:mm' },
    }, required: ['from', 'to'], additionalProperties: false },
  } },
];

const place = z.object({
  name: z.string(), latitude: z.number(), longitude: z.number(),
  country: z.string().optional(), country_code: z.string().optional(),
  admin1: z.string().optional(), timezone: z.string().optional(),
});
const station = z.object({ name: z.string().nullable().optional() }).nullable().optional();
const checkpoint = z.object({
  station, departure: z.string().nullable().optional(), arrival: z.string().nullable().optional(),
  platform: z.union([z.string(), z.number()]).nullable().optional(),
  delay: z.number().nullable().optional(),
  prognosis: z.object({ departure: z.string().nullable().optional(), arrival: z.string().nullable().optional() }).nullable().optional(),
});
const connection = z.object({
  from: checkpoint, to: checkpoint,
  duration: z.string().optional(), transfers: z.number().optional(),
  sections: z.array(z.object({
    departure: checkpoint, arrival: checkpoint,
    journey: z.object({ name: z.string().optional(), category: z.string().optional(), operator: z.string().optional() }).nullable().optional(),
    walk: z.object({ duration: z.number().nullable().optional() }).nullable().optional(),
  })).max(50).optional(),
});

export async function executeTool(name: string, input: unknown, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<ToolResult> {
  if (name === 'plan_swiss_journey') return planSwissJourney(input, fetcher, signal);
  let url: URL;
  if (name === 'lookup_location') {
    const parsed = locationArgs.safeParse(input);
    if (!parsed.success) return { ok: false, code: 'INVALID_ARGUMENTS', error: 'Use name (2–120 characters) and optional two-letter countryCode only.' };
    url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({ name: parsed.data.name, count: '3', language: 'en', format: 'json', ...(parsed.data.countryCode ? { countryCode: parsed.data.countryCode.toUpperCase() } : {}) }).toString();
  } else if (name === 'search_swiss_connections') {
    const parsed = connectionArgs.safeParse(input);
    if (!parsed.success) return { ok: false, code: 'INVALID_ARGUMENTS', error: 'Use from/to (2–120 characters), optional real date YYYY-MM-DD and time HH:mm only.' };
    url = new URL('https://transport.opendata.ch/v1/connections');
    url.search = new URLSearchParams({ ...parsed.data, limit: '3' }).toString();
  } else return { ok: false, code: 'UNKNOWN_TOOL', error: 'Tool is not on the application allowlist.' };
  const source = url.toString();
  const retrievedAt = new Date().toISOString();
  try {
    const signals = [AbortSignal.timeout(8_000), ...(signal ? [signal] : [])];
    const response = await fetcher(url.toString(), { signal: AbortSignal.any(signals), redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!response.ok) return { ok: false, source, retrievedAt, code: 'HTTP_ERROR', error: `Source returned HTTP ${response.status}. No results verified.` };
    const raw = await readJsonBounded(response);
    if (name === 'lookup_location') {
      const parsed = z.object({ results: z.array(place).max(3).optional() }).parse(raw);
      return { ok: true, source, retrievedAt, data: { locations: parsed.results ?? [], attribution: 'Open-Meteo / GeoNames', scope: 'City/postal-code lookup; not precise street addresses.' } };
    }
    const parsed = z.object({ connections: z.array(connection).max(16) }).parse(raw);
    return { ok: true, source, retrievedAt, data: { connections: parsed.connections.slice(0, 3), timezone: 'Europe/Zurich', fares: 'Unknown — this tool does not return prices.', attribution: 'Timetable data: opentransportdata.swiss, via Opendata.ch', scope: 'Swiss public transport only.' } };
  } catch {
    return { ok: false, source, retrievedAt, code: 'SOURCE_UNAVAILABLE', error: 'Source timed out, was unreachable, or returned an invalid response. Do not invent replacement results.' };
  }
}
