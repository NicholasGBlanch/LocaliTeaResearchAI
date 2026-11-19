# Homepage world map data

The homepage uses committed SVG paths generated from **Natural Earth 5.1.2, 1:10 million Admin-0 Countries**. It does not trace the design reference or construct geographic boundaries by hand. Geographic processing runs only in `scripts/generate-world-map.mjs`; the browser receives SVG paths and already-projected city coordinates.

## Sources and identifiers

- Boundaries: [Natural Earth Admin-0 Countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/), downloaded from the [pinned v5.1.2 repository](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson).
- Primary cities, capital indicators and population ranking: [Natural Earth Populated Places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/), same pinned release.
- Supplemental settlements and corrected capital names: [GeoNames](https://download.geonames.org/export/dump/), with per-record provenance, source hashes and exceptions in `src/lib/world-map/supplemental-cities.json` and [supplemental city documentation](supplemental-city-data.md).
- Natural Earth is [public domain](https://www.naturalearthdata.com/about/terms-of-use/). GeoNames uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Public attribution is available on the existing Sources page.

The checked-in `public/maps/source-manifest.json` records the SHA-256 hashes of the two source GeoJSON files. Natural Earth's default de facto boundary convention is preserved, including disputed territories; it does not assert a new political position. ISO alpha-2 identifiers are derived from `ISO_A2_EH`, falling back to `ISO_A2`, and alpha-3 codes are also retained. Features sharing an ISO alpha-2 identifier are combined into one country path: no island region is lost, and all regions respond together. This groups 258 source features into 252 selectable country/territory entries.

Kosovo uses the widely used, non-ISO `XK` identifier. Dataset features without ISO codes use the explicit `NE-<ADM0_A3>` namespace, such as `NE-CYN` for Northern Cyprus. The full exceptional-identifier list is in the manifest. No parent-country flag is silently assigned to these non-ISO disputed entities. Antarctica has a searchable detail asset but is omitted from the overview to preserve the reference composition.

An audited canonical-name correction uses `ADMIN="Spratly Islands"` for `NE-PGA`: Natural Earth 5.1.2's `NAME_EN="Wake Island"` conflicts with that feature's geometry, `ADMIN`, `NAME` and administrative code. The erroneous Wake Island alias is excluded. The other `ADMIN`/`NAME_EN` differences were reviewed and are spelling, short/formal-name or synonymous naming differences, so they are retained.

Thirteen non-ISO entities intentionally have no assigned flag and use a neutral gray hover fill: Akrotiri Sovereign Base Area (`NE-WSB`), Bajo Nuevo Bank (`NE-BJN`), Bir Tawil (`NE-BRT`), Dhekelia (`NE-ESB`), Guantanamo Bay Naval Base (`NE-USG`), Scarborough Shoal (`NE-SCR`), Serranilla Bank (`NE-SER`), Siachen Glacier (`NE-KAS`), Somaliland (`NE-SOL`), Southern Patagonian Ice Field (`NE-SPI`), Northern Cyprus (`NE-CYN`), the United Nations Buffer Zone in Cyprus (`NE-CNM`), and the Spratly Islands (`NE-PGA`). This is a current flag-asset coverage limitation, not an assertion that none of these places uses a flag. All remain independently interactive.

## Geometry and performance

The overview uses the established Natural Earth I projection in a `1600 × 760` viewBox, giving countries more balanced proportions while using the vertical space beneath the compact hero. SVG scaling preserves the projection's aspect ratio at every viewport size. Each country is one compound SVG path containing every source polygon and hole. The geometry is rendered by a Server Component; only the compact metadata index belongs to the interactive client bundle.

Each detail map uses an equirectangular projection with its central meridian chosen from the smallest longitude interval containing that country's geometry. This avoids cutting countries such as Fiji, Kiribati and New Zealand at the international date line. All detached regions are retained. France uses metropolitan France and Corsica in the main map and explicitly labelled, independently projected insets for its detached overseas regions; actual source polygons are clustered geographically rather than redrawn. Other countries with widely separated overseas regions have a wider extent. The `1000 × 580` detail viewBox also includes real source city coordinates to avoid clipping points just outside generalized coastlines.

Projection and conservative screen-space simplification happen during generation. Small rings that would otherwise disappear are retained instead of being replaced by artificial location markers. At overview scale a few tiny islands are necessarily subpixel; search remains the precise keyboard-accessible way to select them. Each detail asset is independently loaded; the frontend retains only the eight most recently used successful details. Requests are shared across consumers and aborted when the last consumer leaves. Hovering performs no geographic calculation or HTTP data fetch.

Terrain and hit areas are a static SVG layer. A separate, pointer-transparent SVG contains two reusable hover slots; only the active and outgoing country are painted there. Pointer motion is coalesced into one pending animation-frame callback. Rapid input replaces stale work, and leaving the map or unmounting cancels pending work. The renderer cancels completed animations, revokes image URLs, and removes its reduced-motion listener on unmount. There are no continuous animation loops or per-country GPU layers. Keyboard order is indexed once per mount. See [flag assets](flag-data.md) and [performance validation](map-performance.md).

## Terrain appearance

The overview's land texture is [Natural Earth I with Shaded Relief and Water, 1:50 million, version 3.2.0](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-natural-earth-1/), a public-domain, satellite-derived land-cover illustration. It shows vegetation, deserts, mountains and ice within countries rather than assigning a single color by country. It is a static cartographic texture, not live Google Earth imagery.

`scripts/generate-world-terrain.mjs` reprojects the source equirectangular GeoTIFF into the exact same Natural Earth I projection as the country paths. Projection parameters are generated in `src/lib/world-map/world-projection.json`, shared by the SVG and terrain generator. Bilinear sampling wraps at the international date line. The committed `public/maps/terrain.webp` is 3200 × 1520 pixels (about 588 KiB); one shared SVG pattern clips it to the existing country shapes. The ocean and header share one blue background. Country hit areas, flag hover, tooltips and selection remain vector-based and unchanged. There are no remote imagery requests, tile services, or geographic calculations in the browser.

To regenerate the texture, download and extract [NE1_50M_SR_W.zip](https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip) into `tmp/world-map/terrain-source`, then run `node scripts/generate-world-terrain.mjs`. It reuses the image processor already supplied with Next.js. Regenerate the terrain after any overview projection change. Source and output hashes, image dimensions, and projection parameters are recorded in `public/maps/terrain-manifest.json`. Differences between the 1:50 million raster coastline and the finer vector shapes can be visible at tiny islands; the vector shape always defines the interactive boundary.

## City selection and honest exceptions

Capital cities are selected first, followed by population-ranked cities from the source snapshot. The maximum ranges from two to eight according to the country population, so the United States has more pins than Mongolia. These are a reproducible set of major cities, not an assertion of tourism popularity or a live census. The supplemental dataset fills sparse-country coverage and corrects stale capital names where sourced.

Some territories have no civilian cities or capital, and city-states such as Vatican City, Monaco and Singapore do not have a second separate city. Pitcairn has one inhabited settlement. Such cases include an explanatory note instead of an invented second city. Disputed territories follow source coverage and do not invent a capital designation. The manifest lists all entries with fewer than two cities or no capital indicator.

## Regeneration and extension

Place the two pinned upstream files at `tmp/world-map/countries.geojson` and `tmp/world-map/places.geojson`, then run:

```sh
node scripts/generate-world-map.mjs
```

The raw downloads are ignored by Git; generated geometry, metadata and provenance are committed. `d3-geo` is a development dependency only. Run the world-map unit tests after regeneration.

`country-data.ts` owns exact normalized country lookup and aliases. `types.ts` separates country summaries from lazy detail payloads, allowing the detail adapter to retrieve future PostgreSQL content without changing map geometry or interaction code. Search never guesses between ambiguous country names. No database tables or backend behavior are required by this implementation.
