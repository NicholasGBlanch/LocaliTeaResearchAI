/** Build-time only: project Natural Earth's geographic raster onto our SVG map. */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { geoNaturalEarth1 } from "d3-geo";

// Reuse Next's existing image processor; this script adds no browser dependency.
const sharp = createRequire(import.meta.resolve("next/package.json"))("sharp");
const root = new URL("../", import.meta.url);
const sourcePath = process.argv[2] ?? "tmp/world-map/terrain-source/NE1_50M_SR_W/NE1_50M_SR_W.tif";
const source = await readFile(new URL(sourcePath, root));
const config = JSON.parse(await readFile(new URL("src/lib/world-map/world-projection.json", root), "utf8"));
if (config.name !== "geoNaturalEarth1") throw new Error("Update the terrain projector to match the SVG projection.");
const projection = geoNaturalEarth1().scale(config.scale).translate(config.translate);
const density = 2;
const width = config.viewBox[2] * density, height = config.viewBox[3] * density;
const { data, info } = await sharp(source).resize({ width: 5400 }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
if (info.channels !== 3 || info.width !== info.height * 2) throw new Error("Expected a global RGB equirectangular raster.");
const output = Buffer.alloc(width * height * 3);

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const target = (y * width + x) * 3;
    const coordinate = projection.invert([(x + .5) / density, (y + .5) / density]);
    if (!coordinate || !coordinate.every(Number.isFinite) || Math.abs(coordinate[0]) > 180 || Math.abs(coordinate[1]) > 90) {
      output.set([174, 213, 230], target);
      continue;
    }
    // Raster pixels cover [-180,180] x [90,-90]. Sample at pixel centers,
    // wrapping longitude so the antimeridian has no discontinuity.
    const sx = ((coordinate[0] + 180) / 360 * info.width - .5 + info.width) % info.width;
    const sy = Math.max(0, Math.min(info.height - 1, (90 - coordinate[1]) / 180 * info.height - .5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    const x1 = (x0 + 1) % info.width, y1 = Math.min(y0 + 1, info.height - 1);
    const dx = sx - x0, dy = sy - y0;
    for (let channel = 0; channel < 3; channel++) {
      const top = data[(y0 * info.width + x0) * 3 + channel] * (1 - dx) + data[(y0 * info.width + x1) * 3 + channel] * dx;
      const bottom = data[(y1 * info.width + x0) * 3 + channel] * (1 - dx) + data[(y1 * info.width + x1) * 3 + channel] * dx;
      output[target + channel] = Math.round(top * (1 - dy) + bottom * dy);
    }
  }
}

const image = await sharp(output, { raw: { width, height, channels: 3 } }).webp({ quality: 85, effort: 6 }).toBuffer();
await writeFile(new URL("public/maps/terrain.webp", root), image);
await writeFile(new URL("public/maps/terrain-manifest.json", root), JSON.stringify({
  dataset: "Natural Earth I with Shaded Relief and Water", version: "3.2.0", scale: "1:50 million",
  source: "https://www.naturalearthdata.com/downloads/50m-raster-data/50m-natural-earth-1/",
  download: "https://naturalearth.s3.amazonaws.com/50m_raster/NE1_50M_SR_W.zip",
  license: "Public domain", sourceSha256: createHash("sha256").update(source).digest("hex"),
  projection: config, width, height, bytes: image.length,
  imageSha256: createHash("sha256").update(image).digest("hex"),
}, null, 2) + "\n");
console.log(`Generated ${width} x ${height} terrain (${Math.round(image.length / 1024)} KiB).`);
