// Shared HTTP client for every source connector. It identifies LocaliTea,
// sends one request at a time per host with a delay between them, times
// out, retries a limited number of times, and checks robots.txt before
// fetching a web page. Documented APIs are accessed under their own usage
// terms (see README), so robots.txt is only enforced for "page" requests.

import { isAllowedByRobots } from "./robots";

export const PRODUCT_TOKEN = "LocaliTea";

export class SourceError extends Error {
  constructor(
    message: string,
    readonly source: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SourceError";
  }
}

export function userAgent() {
  const contact = process.env.SCRAPER_CONTACT || "https://github.com/rfenton19/LocaliTea";
  return `${PRODUCT_TOKEN}/0.1 (+${contact}; travel preparation project)`;
}

export type FetchOptions = {
  source: string; // shown in error messages
  kind: "api" | "page";
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  minDelayMs?: number; // minimum gap between requests to the same host
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One queue per host keeps requests serial and spaced out.
const hostQueues = new Map<string, Promise<void>>();
const lastRequestAt = new Map<string, number>();

async function withHostSlot<T>(host: string, minDelayMs: number, task: () => Promise<T>) {
  const previous = hostQueues.get(host) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => (release = resolve));
  hostQueues.set(host, previous.then(() => mine));
  await previous;
  try {
    const wait = (lastRequestAt.get(host) ?? 0) + minDelayMs - Date.now();
    if (wait > 0) await sleep(wait);
    return await task();
  } finally {
    lastRequestAt.set(host, Date.now());
    release();
  }
}

const robotsCache = new Map<string, Promise<string | null>>();

// RFC 9309: a 4xx robots.txt means no restrictions; a server error or an
// unreachable host means we must assume everything is disallowed.
async function robotsFor(origin: string, source: string) {
  if (!robotsCache.has(origin)) {
    robotsCache.set(
      origin,
      (async () => {
        const response = await fetch(`${origin}/robots.txt`, {
          headers: { "User-Agent": userAgent() },
          signal: AbortSignal.timeout(15_000),
        }).catch(() => null);
        if (!response || response.status >= 500) {
          throw new SourceError(`Could not read ${origin}/robots.txt, so ${source} was not fetched.`, source);
        }
        return response.ok ? response.text() : null;
      })(),
    );
  }
  try {
    return await robotsCache.get(origin)!;
  } catch (error) {
    robotsCache.delete(origin);
    throw error;
  }
}

export async function assertAllowedByRobots(url: string, source: string) {
  const { origin, pathname, search } = new URL(url);
  const robots = await robotsFor(origin, source);
  if (robots !== null && !isAllowedByRobots(robots, PRODUCT_TOKEN, pathname + search)) {
    throw new SourceError(`robots.txt at ${origin} does not allow fetching ${pathname}.`, source);
  }
}

function retryDelay(response: Response | null, attempt: number) {
  const header = response?.headers.get("retry-after");
  const seconds = header ? Number(header) : NaN;
  if (Number.isFinite(seconds)) return Math.min(seconds * 1000, 30_000);
  return 1000 * 2 ** attempt;
}

export async function fetchText(url: string, options: FetchOptions) {
  const {
    source,
    kind,
    method = "GET",
    body,
    headers = {},
    timeoutMs = 30_000,
    retries = 2,
    minDelayMs = 1000,
  } = options;

  if (kind === "page") await assertAllowedByRobots(url, source);

  const host = new URL(url).host;
  let lastProblem = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    let response: Response | null = null;
    try {
      response = await withHostSlot(host, minDelayMs, () =>
        fetch(url, {
          method,
          body,
          headers: { "User-Agent": userAgent(), ...headers },
          signal: AbortSignal.timeout(timeoutMs),
        }),
      );
      if (response.ok) return await response.text();
      await response.body?.cancel();
      lastProblem = `HTTP ${response.status}`;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable) {
        throw new SourceError(`${source} returned HTTP ${response.status} for ${url}.`, source, response.status);
      }
    } catch (error) {
      if (error instanceof SourceError) throw error;
      lastProblem = error instanceof Error && error.name === "TimeoutError" ? `timed out after ${timeoutMs / 1000}s` : (error as Error).message;
    }
    if (attempt < retries) await sleep(retryDelay(response, attempt));
  }
  throw new SourceError(`${source} is unavailable (${lastProblem}) after ${retries + 1} attempts.`, source);
}

export async function fetchJson<T>(url: string, options: FetchOptions): Promise<T> {
  const text = await fetchText(url, { ...options, headers: { Accept: "application/json", ...options.headers } });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(`${options.source} returned a response that is not valid JSON.`, options.source);
  }
}
