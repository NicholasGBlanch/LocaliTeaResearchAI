// The shared HTTP client against a local test server: retries, limits,
// timeouts and robots.txt enforcement.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fetchJson, fetchText, SourceError, userAgent } from "@/lib/scraper/http";

let server: Server;
let base = "";
const hits = new Map<string, number>();
const agents: string[] = [];

before(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? "/";
    hits.set(path, (hits.get(path) ?? 0) + 1);
    agents.push(String(request.headers["user-agent"]));
    if (path === "/robots.txt") {
      response.end("User-agent: *\nDisallow: /private/\n");
    } else if (path === "/flaky") {
      if (hits.get(path)! < 3) {
        response.statusCode = 503;
        response.end("busy");
      } else response.end("ok after retries");
    } else if (path === "/down") {
      response.statusCode = 503;
      response.end("down");
    } else if (path === "/missing") {
      response.statusCode = 404;
      response.end("nope");
    } else if (path === "/slow") {
      setTimeout(() => response.end("too late"), 2000);
    } else if (path === "/json") {
      response.setHeader("Content-Type", "application/json");
      response.end('{"ok":true}');
    } else {
      response.end("page");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

const quick = { source: "Test source", minDelayMs: 0 } as const;

describe("fetchText", () => {
  test("identifies itself with the LocaliTea user agent", async () => {
    await fetchText(`${base}/page`, { ...quick, kind: "api" });
    assert.ok(agents.at(-1)?.startsWith("LocaliTea/"));
    assert.equal(agents.at(-1), userAgent());
  });

  test("retries server errors a limited number of times", async () => {
    assert.equal(await fetchText(`${base}/flaky`, { ...quick, kind: "api", retries: 2 }), "ok after retries");
    assert.equal(hits.get("/flaky"), 3);
  });

  test("gives up with a clear error after the retries", async () => {
    await assert.rejects(fetchText(`${base}/down`, { ...quick, kind: "api", retries: 1 }), (error: unknown) => {
      assert.ok(error instanceof SourceError);
      assert.match(error.message, /Test source is unavailable \(HTTP 503\) after 2 attempts/);
      return true;
    });
    assert.equal(hits.get("/down"), 2);
  });

  test("does not retry client errors", async () => {
    await assert.rejects(fetchText(`${base}/missing`, { ...quick, kind: "api", retries: 3 }), /returned HTTP 404/);
    assert.equal(hits.get("/missing"), 1);
  });

  test("times out slow responses", async () => {
    await assert.rejects(fetchText(`${base}/slow`, { ...quick, kind: "api", retries: 0, timeoutMs: 200 }), /timed out/);
  });

  test("checks robots.txt before fetching a web page", async () => {
    await assert.rejects(fetchText(`${base}/private/page`, { ...quick, kind: "page" }), /robots\.txt .* does not allow/);
    assert.equal(hits.get("/private/page"), undefined, "the disallowed page is never requested");
    assert.equal(await fetchText(`${base}/public/page`, { ...quick, kind: "page" }), "page");
  });

  test("reports unreachable sources without crashing", async () => {
    await assert.rejects(fetchText("http://127.0.0.1:9/nothing", { ...quick, kind: "api", retries: 0, timeoutMs: 2000 }), SourceError);
  });

  test("parses JSON responses", async () => {
    assert.deepEqual(await fetchJson(`${base}/json`, { ...quick, kind: "api" }), { ok: true });
  });
});
