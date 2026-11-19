import type { CountryDetail } from "./types";

const maxEntries = 8;
// Successful details form an LRU cache. In-flight requests are shared and
// cancelled when their last consumer leaves; aborted work is never cached.
const details = new Map<string, CountryDetail>();
const requests = new Map<string, { controller: AbortController; promise: Promise<CountryDetail>; consumers: number }>();

export function getCountryDetail(id: string, signal?: AbortSignal): Promise<CountryDetail> {
  if (signal?.aborted) return Promise.reject(new DOMException("Request cancelled", "AbortError"));
  const cached = details.get(id);
  if (cached) {
    details.delete(id); details.set(id, cached);
    return Promise.resolve(cached);
  }
  let request = requests.get(id);
  if (!request) {
    const controller = new AbortController();
    const entry = { controller, consumers: 0, promise: null as unknown as Promise<CountryDetail> };
    entry.promise = fetch(`/maps/countries/${encodeURIComponent(id)}.json`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Country details could not be loaded.");
        const detail: CountryDetail = await response.json();
        if (controller.signal.aborted) throw new DOMException("Request cancelled", "AbortError");
        if (detail.id !== id || !detail.path || !Array.isArray(detail.cities)) {
          throw new Error("Country details are unavailable.");
        }
        details.delete(id); details.set(id, detail);
        while (details.size > maxEntries) details.delete(details.keys().next().value!);
        return detail;
      })
      .finally(() => { if (requests.get(id) === entry) requests.delete(id); });
    requests.set(id, entry); request = entry;
  }
  const entry = request;
  entry.consumers++;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true; entry.consumers--;
      signal?.removeEventListener("abort", abort);
      return true;
    };
    const abort = () => {
      if (!finish()) return;
      if (entry.consumers === 0 && requests.get(id) === entry) {
        requests.delete(id); entry.controller.abort();
      }
      reject(new DOMException("Request cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    entry.promise.then(
      (detail) => { if (finish()) resolve(detail); },
      (error: unknown) => { if (finish()) reject(error); },
    );
  });
}
