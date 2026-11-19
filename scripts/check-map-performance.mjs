/** Against a running production build. No database mutation or remote data collection. */
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const url = process.env.MAP_TEST_URL || "http://localhost:3001";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : { channel: process.env.BROWSER_CHANNEL || "chrome" }),
});
const samples = ["US", "FR", "JP", "ID", "NZ", "MN", "CA", "BR", "AU", "ZA", "EG", "IN"];
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] || 0;
const results = [];

try {
  for (const cpuRate of [1, 4]) {
    const context = await browser.newContext({ viewport: { width: 1672, height: 940 }, deviceScaleFactor: 2, reducedMotion: "no-preference" });
    await context.addInitScript(() => {
      const audit = window.mapResourceAudit = { urls: new Set(), peakUrls: 0, frames: [], recording: false, frame: null };
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob) => { const url = create(blob); audit.urls.add(url); audit.peakUrls = Math.max(audit.peakUrls, audit.urls.size); return url; };
      URL.revokeObjectURL = (url) => { audit.urls.delete(url); revoke(url); };
      window.startMapFrames = () => {
        audit.frames = []; audit.recording = true; let previous;
        const frame = (now) => {
          if (previous !== undefined) audit.frames.push(now - previous);
          previous = now;
          if (audit.recording) audit.frame = requestAnimationFrame(frame);
        };
        audit.frame = requestAnimationFrame(frame);
      };
      window.stopMapFrames = () => { audit.recording = false; cancelAnimationFrame(audit.frame); return audit.frames; };
    });
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
    await page.goto(url, { waitUntil: "networkidle" });
    await page.locator('[data-flags-ready="true"]').waitFor({ state: "attached" });
    assert.equal(await page.locator("#world-flag-atlas").count(), 0);
    const points = await page.evaluate((ids) => ids.map((id) => {
      const group = document.querySelector(`[data-country="${id}"]`);
      const shape = document.getElementById(`country-shape-${id}`);
      const bounds = shape.getBBox(), matrix = group.ownerSVGElement.getScreenCTM();
      for (let col = 0; col < 100; col++) for (let row = 0; row < 35; row++) {
        const point = new DOMPoint(bounds.x + bounds.width * ((col * 37 % 100) + .5) / 100, bounds.y + bounds.height * (row + .5) / 35);
        if (!shape.isPointInFill(point)) continue;
        const screen = point.matrixTransform(matrix);
        if (document.elementFromPoint(screen.x, screen.y)?.closest("[data-country]")?.dataset.country === id) return { id, x: screen.x, y: screen.y };
      }
      throw new Error(`No clickable point in ${id}`);
    }), samples);
    // Warm both image rendering and Playwright's lazy DOM inspection helpers
    // before comparing listener/node counts across repeated interactions.
    await page.mouse.move(points[0].x, points[0].y);
    await page.waitForTimeout(250);
    await page.locator('[data-hover-country="US"]').count();
    await page.locator('[data-hover-country="US"] image').getAttribute("href");
    await page.locator('svg[aria-hidden="true"]').evaluateAll((nodes) => nodes.flatMap((node) => node.getAnimations({ subtree: true })).length);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    await cdp.send("HeapProfiler.collectGarbage");
    const before = await cdp.send("Memory.getDOMCounters");
    const initialRequests = requests.length;
    await page.evaluate(() => window.startMapFrames());
    for (let pass = 0; pass < 2; pass++) for (const point of points.slice(0, 6)) {
      await page.mouse.move(point.x, point.y);
      await page.waitForTimeout(250);
      assert.equal(await page.locator(`[data-hover-country="${point.id}"]`).count(), 1);
      assert.match(await page.locator(`[data-hover-country="${point.id}"] image`).getAttribute("href"), /^blob:/);
    }
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    const frames = await page.evaluate(() => window.stopMapFrames());
    // Twelve distinct countries in one sweep. Latest input wins; no animation queue.
    const sweepStart = performance.now();
    for (const point of points) {
      await page.mouse.move(point.x, point.y);
      await page.waitForTimeout(15);
      assert.ok(await page.locator("[data-hover-country]").count() <= 2);
    }
    const sweepMs = performance.now() - sweepStart;
    assert.ok(sweepMs < 1000, `12-country sweep took ${Math.round(sweepMs)} ms`);
    await page.waitForTimeout(250);
    assert.equal(await page.locator('[data-hover-country="IN"]').count(), 1);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    assert.equal(requests.length, initialRequests, "Hover must not fetch country/flag assets over HTTP");
    assert.equal(await page.locator("[data-hover-country]").count(), 0);
    assert.equal(await page.evaluate(() => window.mapResourceAudit.urls.size), 0);
    assert.ok(await page.evaluate(() => window.mapResourceAudit.peakUrls) <= 2);
    assert.equal(await page.locator('svg[aria-hidden="true"]').evaluateAll((nodes) => nodes.flatMap((node) => node.getAnimations({ subtree: true })).length), 0);
    await cdp.send("HeapProfiler.collectGarbage");
    const after = await cdp.send("Memory.getDOMCounters");
    assert.equal(after.jsEventListeners, before.jsEventListeners, "Hover must not accumulate listeners");
    assert.ok(after.nodes - before.nodes < 10, "Hover must not accumulate DOM nodes");

    // Warm detail cache, then repeat lifecycle checks on the same countries.
    let warmMemory;
    for (let pass = 0; pass < 4; pass++) {
      for (const name of ["Japan", "France", "United States"]) {
        await page.getByLabel("Search destinations").fill(name);
        await page.getByRole("button", { name: "Search", exact: true }).click();
        await page.locator("dialog[open] [data-country-shape]").waitFor();
        await page.keyboard.press("Escape");
      }
      await cdp.send("HeapProfiler.collectGarbage");
      const metrics = (await cdp.send("Performance.getMetrics")).metrics;
      const heap = metrics.find((metric) => metric.name === "JSHeapUsedSize").value;
      if (pass === 0) warmMemory = heap;
      else assert.ok(heap - warmMemory < 2 * 1024 * 1024, "Repeated selections must not continually retain large payloads");
    }
    await page.mouse.move(5, 5);
    await page.waitForTimeout(300);
    const idleBefore = (await cdp.send("Performance.getMetrics")).metrics;
    await page.waitForTimeout(750);
    const idleAfter = (await cdp.send("Performance.getMetrics")).metrics;
    const task = (metrics) => metrics.find((metric) => metric.name === "TaskDuration").value;
    const idleTaskMs = (task(idleAfter) - task(idleBefore)) * 1000;
    assert.ok(idleTaskMs < 80, `Unexpected idle work: ${idleTaskMs.toFixed(1)} ms`);
    const result = { cpuRate, dpr: 2, frameP95Ms: percentile(frames, .95), maxFrameMs: Math.max(...frames), sweepMs, peakFlagImages: await page.evaluate(() => window.mapResourceAudit.peakUrls), idleTaskMs, heapBytes: idleAfter.find((metric) => metric.name === "JSHeapUsedSize").value };
    assert.ok(result.frameP95Ms < (cpuRate === 1 ? 50 : 100), "Hover frame-time regression");
    assert.ok(result.maxFrameMs < 250, "Hover produced a severe frame stall");
    // Navigate while a flag is visible to check URL/animation cleanup on unmount.
    await page.mouse.move(points[0].x, points[0].y);
    await page.getByRole("link", { name: "About", exact: true }).click();
    await page.waitForURL("**/sources");
    await page.locator(".world-homepage").waitFor({ state: "detached" });
    await page.waitForFunction(() => window.mapResourceAudit.urls.size === 0, undefined, { timeout: 1000 });
    assert.equal(await page.evaluate(() => window.mapResourceAudit.urls.size), 0);
    assert.deepEqual(errors, []);
    results.push(result);
    console.log(JSON.stringify(result));
    await context.close();
  }
  await mkdir("tmp/browser-check", { recursive: true });
  await writeFile("tmp/browser-check/map-performance-results.json", JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser.close();
}
