# Map performance and resource checks

## Implementation budgets

- Two reusable hover slots and at most two decoded 512 × 384 flags (1.5 MiB of RGBA pixels total, excluding browser overhead).
- One serialized flag bundle per homepage mount; no atlas SVG loaded in the browser and no flag HTTP requests during hover after initial loading.
- At most one scheduled pointer-update callback. New positions replace old positions, including when crossing more than eight countries per second. No continuous animation loop.
- Eight recent successful country-detail payloads; this limit does **not** apply to flag availability. In-flight detail requests are shared and aborted when their last consumer closes/navigates away.
- Animations, image URLs, pending pointer callbacks and media-query listeners are cleaned up. Static terrain stays separate from the hover overlay.

## Repeatable checks

Run `npm run test` for cache eviction, recency, shared requests, cancellation/reopen races, failed-request retries, flag coverage and decoded image size. These checks belong in the ordinary test run.

Run browser performance checks after changes to map assets, rendering, hover handling or caching, and before shipping such changes. Use a production build to avoid development/HMR overhead:

```sh
npm run build
npm run start -- --port 3001
# In another terminal:
npm run test:map-performance
```

The browser check uses development-only `playwright-core` with an installed Chrome by default. Set `BROWSER_EXECUTABLE` to another compatible Chromium executable, or `BROWSER_CHANNEL` to `msedge`. `MAP_TEST_URL` overrides `http://localhost:3001`. It never resets the database or collects external travel data. No performance monitoring is installed in visitors' browsers.

The script runs normal-motion hovers at 2× device pixel ratio, both normally and with 4× CPU throttling. It checks twelve countries in under one second, caps live image URLs at two, verifies no hover HTTP requests, checks stale fades are released, compares warmed listener/node counts, repeats selection/dismissal, measures idle task time, and verifies cleanup on route navigation. Results are saved in ignored `tmp/browser-check/map-performance-results.json`. Browser closure is protected by `finally`, including assertion failures.

Frame timing is machine-dependent. Current regression gates are p95 frame gaps below 50 ms normally / 100 ms with throttling, no individual gap above 250 ms, and less than 80 ms of main-thread work during a 750 ms idle sample. These gates detect regressions; they are not a universal device-performance guarantee. Frame gaps are scheduling measurements, not exact display presentation latency. Lower p95 and no visible stalls remain the target.

## Recorded before/after investigation

Production Chrome at 1672 × 940 CSS pixels and 2× display resolution; normal motion; the same twelve hovers across the US, France, Japan, Indonesia, New Zealand and Mongolia:

| Measurement | Original flag atlas | Isolated flags |
| --- | ---: | ---: |
| Largest frame gap | 1064 ms | 36 ms |
| Accumulated raster worker time | 10600 ms | 15 ms |
| Initial main-renderer private memory | 831 MB | 60 MB |
| Main-renderer private memory after repeated selections | roughly 863 MB, with a 1.61 GB transient peak | roughly 71 MB |

Raster worker time is summed CPU time, not elapsed hover time. Memory is whole-renderer private memory, not JavaScript heap or total browser/GPU memory. Headless GPU process measurements varied substantially and are not used to attribute an exact per-asset cost. Short runs do not prove that every possible leak is absent. Follow-up checks kept listener counts stable; the largest memory cost identified was rendering the shared all-flags SVG, not the terrain.

## Existing server streaming warning

The current Next.js 16.3.6 build can emit `MaxListenersExceededWarning` for Gzip `drain` listeners when streaming the large homepage. A `--trace-warnings` run traced this to `pipeNodeReadableToNodeResponse` in Next's compiled app-page runtime and the bundled compression middleware's forwarding of `ServerResponse.on('drain')` to Gzip. It is separate from the browser hover renderer.

A temporary diagnostic tracked warned Gzip streams with `WeakRef` and forced garbage collection after completed requests. All tracked streams became unreachable/collected after their request; this run did not demonstrate retention across requests. The warning remains an upstream/framework limitation to monitor. No listener limits were raised, no framework files were patched, and no backend behavior was changed.
