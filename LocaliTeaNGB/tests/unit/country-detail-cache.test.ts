import { test } from "node:test";
import assert from "node:assert/strict";
import { getCountryDetail } from "@/lib/world-map/detail-client";

const response = (id: string) => Response.json({ id, name: id, region: "test", path: "M0,0L1,0L0,1Z", viewBox: [0, 0, 1, 1], cities: [] });

test("details retain eight recent countries and refresh recency on cache hits", async (context) => {
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    const id = url.split("/").pop()!.replace(".json", ""); calls.push(id); return response(id);
  });
  for (let i = 0; i < 8; i++) await getCountryDetail(`cache-${i}`);
  await getCountryDetail("cache-0"); // Protect the oldest entry by using it.
  await getCountryDetail("cache-8");
  await getCountryDetail("cache-0");
  assert.equal(calls.filter((id) => id === "cache-0").length, 1);
  await getCountryDetail("cache-1");
  assert.equal(calls.filter((id) => id === "cache-1").length, 2);
});

test("shared requests survive one consumer cancelling, then reuse the result", async (context) => {
  let complete!: (value: Response) => void;
  let networkSignal: AbortSignal | undefined;
  let calls = 0;
  context.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => {
    calls++; networkSignal = init.signal as AbortSignal;
    return new Promise<Response>((resolve) => { complete = resolve; });
  });
  const first = new AbortController(), second = new AbortController();
  const cancelled = getCountryDetail("shared", first.signal);
  const survivor = getCountryDetail("shared", second.signal);
  first.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(networkSignal!.aborted, false);
  complete(response("shared"));
  assert.equal((await survivor).id, "shared");
  second.abort();
  await getCountryDetail("shared");
  assert.equal(calls, 1);
});

test("closing the last consumer aborts work; an immediate reopen gets a fresh request", async (context) => {
  const pending: Array<{ signal: AbortSignal; resolve: (value: Response) => void }> = [];
  context.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const signal = init.signal as AbortSignal;
    pending.push({ signal, resolve });
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  const controller = new AbortController();
  const cancelled = getCountryDetail("reopen", controller.signal);
  controller.abort();
  const reopened = getCountryDetail("reopen");
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(pending[0].signal.aborted, true);
  assert.equal(pending.length, 2);
  const shared = getCountryDetail("reopen"); // The old rejection must not remove this request.
  assert.equal(pending.length, 2);
  pending[1].resolve(response("reopen"));
  await Promise.all([reopened, shared]);
});

test("failed responses can be retried and already-aborted consumers never fetch", async (context) => {
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => ++calls === 1 ? new Response(null, { status: 503 }) : response("retry"));
  await assert.rejects(getCountryDetail("retry"));
  await getCountryDetail("retry");
  const controller = new AbortController(); controller.abort();
  await assert.rejects(getCountryDetail("unused", controller.signal), { name: "AbortError" });
  assert.equal(calls, 2);
});
