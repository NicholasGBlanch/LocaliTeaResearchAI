/** Build-time only: isolate and rasterize flags so the browser never paints an atlas. */
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { load } from "cheerio";

const sharp = createRequire(import.meta.resolve("next/package.json"))("sharp");
const root = new URL("../", import.meta.url);
const source = await readFile(new URL("public/maps/flags.svg", root));
const cells = JSON.parse(await readFile(new URL("src/lib/world-map/flag-atlas.json", root), "utf8"));
const $ = load(source.toString(), { xmlMode: true });
const flags = {};
const width = 512, height = 384;
for (const [id, cell] of Object.entries(cells.flags)) {
  const element = $("svg > svg").filter((_, node) => $(node).attr("x") === String(cell.x) && $(node).attr("y") === String(cell.y)).first().clone();
  if (!element.length) throw new Error(`Missing flag ${id}`);
  element.removeAttr("x").removeAttr("y").attr({ xmlns: "http://www.w3.org/2000/svg", "xmlns:xlink": "http://www.w3.org/1999/xlink", width: String(width), height: String(height) });
  const svg = $.xml(element);
  if (/<script|<foreignObject|\bon\w+=|(?:href|src)=["']https?:/i.test(svg)) throw new Error(`Unexpected active content in ${id}`);
  const raster = sharp(Buffer.from(svg)).resize(width, height);
  let image = await raster.clone().webp({ lossless: true, effort: 6 }).toBuffer();
  // Keep crisp lossless artwork for simple flags; bound the transfer cost of
  // complex coats of arms with a high-quality version when it is smaller.
  if (image.length > 16000) {
    const compact = await raster.clone().webp({ quality: 85, smartSubsample: true, effort: 6 }).toBuffer();
    if (compact.length < image.length) image = compact;
  }
  flags[id] = image.toString("base64");
}
const bundle = JSON.stringify({ width, height, flags }) + "\n";
await writeFile(new URL("public/maps/flag-artwork.json", root), bundle);
await writeFile(new URL("public/maps/flag-artwork-manifest.json", root), JSON.stringify({
  source: cells.source, version: cells.version, license: cells.license,
  sourceSha256: createHash("sha256").update(source).digest("hex"),
  outputSha256: createHash("sha256").update(bundle).digest("hex"),
  countries: Object.keys(flags).length, width, height, bytes: Buffer.byteLength(bundle),
  description: "Independent optimized WebP flags packed as base64. Only active/fading flags are decoded in the browser.",
}, null, 2) + "\n");
console.log(`${Object.keys(flags).length} flags; ${(Buffer.byteLength(bundle) / 1024).toFixed(0)} KiB; ${(width * height * 4 / 1024 / 1024).toFixed(2)} MiB decoded per flag.`);
