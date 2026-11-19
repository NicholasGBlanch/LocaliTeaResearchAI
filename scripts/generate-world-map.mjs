/** Build-time only. Run: node scripts/generate-world-map.mjs */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { geoArea, geoCentroid, geoEquirectangular, geoNaturalEarth1, geoPath } from "d3-geo";

const root = new URL("../", import.meta.url);
const read = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));
const source = await read("tmp/world-map/countries.geojson");
const places = (await read("tmp/world-map/places.geojson")).features;
const supplement = await read("src/lib/world-map/supplemental-cities.json");
const out = "src/lib/world-map/";
await mkdir(new URL("public/maps/countries/", root), { recursive: true });

const aliases = {
  US: ["USA", "U.S.A.", "United States of America", "America"],
  GB: ["UK", "U.K.", "Great Britain", "Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  AE: ["UAE", "U.A.E.", "Emirates"], CZ: ["Czech Republic"], CI: ["Ivory Coast", "Cote d'Ivoire"],
  KR: ["South Korea", "Republic of Korea"], KP: ["North Korea", "DPRK"],
  RU: ["Russia", "Russian Federation"], CD: ["DR Congo", "DRC", "Democratic Republic of the Congo", "Congo Kinshasa"],
  CG: ["Republic of the Congo", "Congo Brazzaville"], SZ: ["Swaziland", "Eswatini"],
  TR: ["Turkey", "Turkiye", "Türkiye"], MM: ["Burma", "Myanmar"], TL: ["East Timor", "Timor Leste"],
  VA: ["Vatican", "Vatican City", "Holy See"], VN: ["Vietnam", "Viet Nam"],
  LA: ["Laos", "Lao PDR"], BO: ["Bolivia"], TZ: ["Tanzania"], IR: ["Iran", "Persia"],
  MD: ["Moldova"], BN: ["Brunei"], VE: ["Venezuela"], CV: ["Cape Verde", "Cabo Verde"],
  PS: ["Palestine", "Palestinian Territories"], MK: ["North Macedonia", "Macedonia"], XK: ["Kosovo"],
  NZ: ["New Zealand", "Aotearoa"], FM: ["Micronesia", "Federated States of Micronesia"],
};
const valid2 = (value) => /^[A-Z]{2}$/.test(value ?? "");
const valid3 = (value) => /^[A-Z]{3}$/.test(value ?? "");
const groups = new Map();
const exceptions = [];
for (const feature of source.features) {
  const p = feature.properties;
  const iso2 = valid2(p.ISO_A2_EH) ? p.ISO_A2_EH : valid2(p.ISO_A2) ? p.ISO_A2 : null;
  const id = p.ADM0_A3 === "KOS" ? "XK" : iso2 ?? `NE-${p.ADM0_A3}`;
  if (!iso2) exceptions.push({ id, name: p.ADMIN, naturalEarthCode: p.ADM0_A3 });
  let group = groups.get(id);
  if (!group) {
    group = { id, properties: p, polygons: [], admCodes: [], aliases: [] };
    groups.set(id, group);
  }
  group.admCodes.push(p.ADM0_A3);
  group.aliases.push(p.ADMIN, p.NAME_EN, p.NAME_LONG, p.FORMAL_EN, p.NAME_CIAWF, p.NAME_ALT);
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const polygon of polygons) {
    // D3 uses clockwise exterior rings; normalize each source polygon independently.
    const coordinates = geoArea({ type: "Polygon", coordinates: polygon }) > 2 * Math.PI
      ? polygon.map((ring) => ring.toReversed()) : polygon;
    group.polygons.push(coordinates);
  }
}

function sqDistanceToSegment(point, start, end) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const t = dx || dy ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return (point[0] - start[0] - t * dx) ** 2 + (point[1] - start[1] - t * dy) ** 2;
}
function simplify(points, tolerance) {
  if (points.length <= 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let farthest = tolerance * tolerance, index = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = sqDistanceToSegment(points[i], points[start], points[end]);
      if (distance > farthest) { farthest = distance; index = i; }
    }
    if (index !== -1) { keep[index] = 1; stack.push([start, index], [index, end]); }
  }
  const result = points.filter((_, index) => keep[index]);
  // Preserve actual small-island rings even when they are subpixel at world scale.
  return result.length >= 4 ? result : points;
}
function svgPath(geometry, projection, tolerance) {
  let parts = [], points = [];
  const bounds = geoPath(projection).bounds(geometry);
  const precision = Math.min(bounds[1][0] - bounds[0][0], bounds[1][1] - bounds[0][1]) < 0.1 ? 100000 : 100;
  const n = (value) => String(Math.round(value * precision) / precision);
  const flush = (closed) => {
    if (!points.length) return;
    if (closed) points.push(points[0]);
    const result = simplify(points, tolerance);
    parts.push(result.map((point, i) => `${i ? "L" : "M"}${n(point[0])},${n(point[1])}`).join("") + (closed ? "Z" : ""));
    points = [];
  };
  const context = {
    moveTo(x, y) { flush(false); points.push([x, y]); },
    lineTo(x, y) { points.push([x, y]); },
    closePath() { flush(true); },
    arc() { throw new Error("Unexpected point geometry in country boundaries"); },
  };
  geoPath(projection, context)(geometry);
  flush(false);
  return parts.join("");
}
function middleLongitude(polygons) {
  const lons = polygons.flatMap((polygon) => polygon[0].map(([lon]) => (lon + 360) % 360)).sort((a, b) => a - b);
  let maxGap = -1, start = 0;
  for (let i = 0; i < lons.length; i++) {
    const next = i === lons.length - 1 ? lons[0] + 360 : lons[i + 1];
    if (next - lons[i] > maxGap) { maxGap = next - lons[i]; start = next % 360; }
  }
  return (start + (360 - maxGap) / 2 + 180) % 360 - 180;
}
function detailLayout(group, geometry, selected) {
  if (group.id !== "FR") {
    const fitGeometry = { type: "GeometryCollection", geometries: [geometry, ...selected.map((city) => ({ type: "Point", coordinates: [city.longitude, city.latitude] }))] };
    const projection = geoEquirectangular().rotate([-middleLongitude(group.polygons), 0]).fitExtent([[55, 35], [945, 530]], fitGeometry);
    return { path: svgPath(geometry, projection, 0.2), projectCity: (city) => projection([city.longitude, city.latitude]) };
  }
  // France's detached regions span three oceans. Cluster actual source polygons,
  // giving metropolitan France + Corsica a useful main map while retaining every
  // overseas polygon in explicitly labelled insets, each with its own projection.
  const pieces = group.polygons.map((coordinates) => {
    const shape = { type: "Polygon", coordinates };
    return { coordinates, center: geoCentroid(shape), area: geoArea(shape) };
  }).sort((a, b) => b.area - a.area);
  const clusters = [];
  for (const piece of pieces) {
    let cluster = clusters.find((item) => Math.hypot(item.center[0] - piece.center[0], item.center[1] - piece.center[1]) < 12);
    if (!cluster) { cluster = { center: piece.center, polygons: [] }; clusters.push(cluster); }
    cluster.polygons.push(piece.coordinates);
  }
  const regionLabel = ([lon, lat]) => lon < -90 ? "Clipperton Island" : lon < -58 ? "Caribbean islands" : lon < -40 ? "French Guiana" : lat < -17 ? "Réunion" : "Mayotte";
  const insets = [];
  let path = "";
  for (const [i, cluster] of clusters.entries()) {
    const shape = { type: "MultiPolygon", coordinates: cluster.polygons };
    let extent;
    if (i === 0) extent = [[170, 20], [830, 405]];
    else {
      const width = 172, x = 55 + (i - 1) * 180;
      extent = [[x + 12, 444], [x + width - 12, 533]];
      insets.push({ label: regionLabel(cluster.center), bounds: [x, 430, x + width, 555] });
    }
    cluster.projection = geoEquirectangular().rotate([-middleLongitude(cluster.polygons), 0]).fitExtent(extent, shape);
    path += svgPath(shape, cluster.projection, 0.2);
  }
  const projectCity = (city) => {
    const cluster = clusters.toSorted((a, b) => Math.hypot(a.center[0] - city.longitude, a.center[1] - city.latitude) - Math.hypot(b.center[0] - city.longitude, b.center[1] - city.latitude))[0];
    return cluster.projection([city.longitude, city.latitude]);
  };
  return { path, insets, projectCity };
}
const geometryFor = (group) => ({ type: "MultiPolygon", coordinates: group.polygons });
const worldFeatures = [...groups.values()].filter((group) => group.id !== "AQ").map(geometryFor);
const worldCollection = { type: "GeometryCollection", geometries: worldFeatures };
const worldProjection = geoNaturalEarth1().fitExtent([[10, 8], [1590, 752]], worldCollection);
await writeFile(new URL(`${out}world-projection.json`, root), JSON.stringify({
  name: "geoNaturalEarth1", viewBox: [0, 0, 1600, 760],
  scale: worldProjection.scale(), translate: worldProjection.translate(),
}, null, 2) + "\n");
const worldGeoPath = geoPath(worldProjection);
const world = [], index = [], reports = [];
const normalized = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const round = (n) => Math.round(n * 100) / 100;
for (const group of groups.values()) {
  const p = group.properties, id = group.id, geometry = geometryFor(group);
  const country = {
    id, iso3: valid3(p.ISO_A3_EH) ? p.ISO_A3_EH : valid3(p.ISO_A3) ? p.ISO_A3 : null,
    name: p.NAME_EN || p.ADMIN, region: p.SUBREGION || p.CONTINENT,
    aliases: [...new Set([...group.aliases.filter((item) => typeof item === "string" && item !== "-99"), ...(aliases[id] || [])])],
    flagId: valid2(id) ? id.toLowerCase() : null,
  };
  // v5.1.2 incorrectly labels the Spratly geometry NAME_EN="Wake Island".
  // ADMIN, NAME and ADM0_A3 agree on Spratly; do not index the unrelated island.
  if (id === "NE-PGA") {
    country.name = p.ADMIN;
    country.aliases = country.aliases.filter((name) => name !== "Wake Island");
  }
  // The unqualified Congo alias is genuinely ambiguous; require the republic/name or ISO code.
  if (["CD", "CG"].includes(id)) country.aliases = country.aliases.filter((name) => normalized(name) !== "congo");
  if (id === "CG") country.name = "Republic of the Congo";
  if (id === "CD") country.name = "Democratic Republic of the Congo";
  index.push(country);
  if (id !== "AQ") {
    const bounds = worldGeoPath.bounds(geometry).flat().map((value) => Math.round(value * 100000) / 100000);
    world.push({ ...country, path: svgPath(geometry, worldProjection, 0.3), bounds });
  }
  let candidates = places.filter(({ properties: place }) => group.admCodes.includes(place.ADM0_A3) || (valid2(id) && place.ISO_A2 === id)).map(({ properties: city }) => ({
    name: city.NAME_EN || city.NAME, longitude: city.LONGITUDE, latitude: city.LATITUDE,
    population: Math.max(0, city.POP_MAX || 0), capital: city.ADM0CAP === 1, source: "Natural Earth 5.1.2",
  }));
  const extra = supplement.countries[id];
  if (extra) {
    if (extra.replaceCities) candidates = [];
    if (extra.replaceCapital) candidates.forEach((city) => { city.capital = false; });
    for (const city of extra.cities) {
      candidates = candidates.filter((existing) => normalized(existing.name) !== normalized(city.name) && !(city.capital && existing.source === "Natural Earth 5.1.2" && Math.hypot(existing.longitude - city.longitude, existing.latitude - city.latitude) < 0.035));
      candidates.push({ ...city, source: "GeoNames" });
    }
  }
  candidates.sort((a, b) => Number(b.capital) - Number(a.capital) || b.population - a.population);
  const cityCount = p.POP_EST > 150_000_000 ? 8 : p.POP_EST > 60_000_000 ? 6 : p.POP_EST > 20_000_000 ? 4 : p.POP_EST > 8_000_000 ? 3 : 2;
  const selected = candidates.filter((city, i, all) => all.findIndex((other) => normalized(other.name) === normalized(city.name)) === i).slice(0, cityCount);
  // Source point coordinates can fall just outside generalized coastal polygons.
  // Fit the real geometry and the selected points together so pins are never clipped.
  const layout = detailLayout(group, geometry, selected);
  const cities = selected.map((city) => {
    const [x, y] = layout.projectCity(city);
    return { name: city.name, x: round(x), y: round(y), capital: city.capital, population: city.population, source: city.source };
  }).filter((city) => Number.isFinite(city.x) && Number.isFinite(city.y));
  const note = extra?.note || (cities.length === 0 ? "No permanent city or capital is recorded for this territory in the source datasets." : cities.length < 2 ? "The source datasets record only one city or settlement for this territory." : undefined);
  const detail = { id, name: country.name, region: country.region, path: layout.path, viewBox: [0, 0, 1000, 580], cities, ...(layout.insets ? { insets: layout.insets } : {}), ...(note ? { note } : {}) };
  if (!detail.path || /NaN|Infinity/.test(detail.path)) throw new Error(`Invalid path: ${id}`);
  await writeFile(new URL(`public/maps/countries/${id}.json`, root), JSON.stringify(detail) + "\n");
  if (cities.length < 2 || !cities.some((city) => city.capital)) reports.push({ id, name: country.name, cities: cities.map((city) => city.name), capital: cities.some((city) => city.capital), note });
}
index.sort((a, b) => a.name.localeCompare(b.name, "en"));
world.sort((a, b) => a.name.localeCompare(b.name, "en"));
await writeFile(new URL(`${out}country-index.json`, root), JSON.stringify(index) + "\n");
await writeFile(new URL(`${out}world-data.json`, root), JSON.stringify(world) + "\n");
const hashes = {};
for (const file of ["countries.geojson", "places.geojson"]) hashes[file] = createHash("sha256").update(await readFile(new URL(`tmp/world-map/${file}`, root))).digest("hex");
await writeFile(new URL("public/maps/source-manifest.json", root), JSON.stringify({ dataset: "Natural Earth", version: "5.1.2", source: "https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson", license: "Public domain", hashes, worldViewBox: [0, 0, 1600, 760], countries: index.length, worldCountries: world.length, exceptionalIdentifiers: exceptions, canonicalNameOverrides: [{ id: "NE-PGA", field: "ADMIN", name: "Spratly Islands", removedErroneousAlias: "Wake Island" }], flaglessEntities: index.filter((country) => !country.flagId).map(({ id, name }) => ({ id, name })), cityCoverageNotes: reports }, null, 2) + "\n");
console.log(JSON.stringify({ countries: index.length, worldCountries: world.length, cityCoverageNotes: reports, worldBytes: JSON.stringify(world).length }, null, 2));
