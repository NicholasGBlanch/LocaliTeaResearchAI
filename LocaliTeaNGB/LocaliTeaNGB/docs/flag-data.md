# Local flag artwork

The homepage loads one local bundle, `/maps/flag-artwork.json`, containing independent 512 × 384 WebP flags as base64 strings. The browser decodes only the current flag and an optional outgoing fade. The original `/maps/flags.svg` and `src/lib/world-map/flag-atlas.json` are retained as build inputs, never loaded by the homepage. Keys are uppercase two-letter flag identifiers. ISO 3166-1 country codes are used where assigned; `XK` is the conventional Kosovo identifier. Some additional territorial and organization codes supplied by the source are included, but do not create map entities.

- Source: [flag-icons](https://github.com/lipis/flag-icons/tree/v7.3.2/flags/4x3), version **7.3.2**, 4:3 artwork.
- Download: https://registry.npmjs.org/flag-icons/-/flag-icons-7.3.2.tgz
- Tarball SHA-256: `9477c5252afe0e99dd2d4408b664c83e7c7c80785c7983751d5c7a020198a731`.
- Atlas: **257** cells, each **120 ? 90** units, **1920 ? 1530** total units.
- All source artwork IDs, classes, and local fragment references are namespaced per country. Original artwork is preserved and cropped within its own cell; there are no scripts, external images, fonts, or network dependencies inside the atlas.
- `node scripts/generate-flag-artwork.mjs` isolates every source flag and rasterizes it using Next.js's existing image processor. Simple artwork remains lossless; complex emblems use a smaller high-quality WebP when appropriate. The approximately 1.85 MiB JSON bundle is loaded once per homepage mount. No HTTP requests occur during hover after this initial load.
- At most two Blob image URLs exist simultaneously. Each decoded RGBA image is 0.75 MiB; the combined flag pixel budget is 1.5 MiB, excluding browser rendering overhead. Old URLs are revoked after their fade, immediately replaced during rapid sweeps, and all are revoked on unmount. Serialized artwork is released on unmount. There is no cache of decoded flags for every visited country.
- Source/output hashes, exact dimensions and byte size are in `public/maps/flag-artwork-manifest.json`. The finite raster resolution deliberately bounds image memory; unusually enlarged emblems may be softer than source vectors. Country borders remain vector geometry.
- Until the initial bundle is ready (or if it fails), countries retain usable outlines, neutral hover highlighting and search/selection. Once loaded, the current hover receives its flag without a new pointer event. Navigation aborts unfinished loading.

To reproduce, download and extract the pinned archive, sort all two-letter filenames from `flags/4x3` alphabetically, prefix each ID and class with `flag-<lowercase code>-` (and update fragment references), and place each root SVG at `(index % 16) * 120, floor(index / 16) * 90` in a 16-column atlas. Keep each source viewBox, set its width/height to 120/90, preserveAspectRatio to none, and overflow to hidden. Export the matching uppercase code-to-cell index.

## License

```text
The MIT License (MIT)

Copyright (c) 2013 Panayiotis Lipiridis

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
