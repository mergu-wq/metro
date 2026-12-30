import fs from "node:fs/promises";
import path from "node:path";
import { MIAMI_MAP_ORIGIN } from "./lib/miami-extent.mjs";

const geoDir = path.join(process.cwd(), "assets", "geo");
const origin = MIAMI_MAP_ORIGIN;
const radians = Math.PI / 180;
const radius = 6378137;
const originX = radius * origin.longitude * radians;
const originY = radius * Math.log(Math.tan(Math.PI / 4 + origin.latitude * radians / 2));
const scale = Math.cos(origin.latitude * radians);

function collect(value, coordinateLength, output = []) {
  if (!Array.isArray(value)) return output;
  if (value.length >= coordinateLength &&
      typeof value[0] === "number" && Number.isFinite(value[0]) &&
      typeof value[1] === "number" && Number.isFinite(value[1])) {
    output.push(value);
    return output;
  }
  for (const item of value) collect(item, coordinateLength, output);
  return output;
}

function boundsFor(feature, isMercator = false) {
  const coordinates = collect(feature?.geometry?.coordinates, isMercator ? 3 : 2);
  if (!coordinates.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const coordinate of coordinates) {
    const x = isMercator ? (coordinate[0] - originX) * scale : (radius * coordinate[0] * radians - originX) * scale;
    const y = isMercator
      ? (coordinate[1] - originY) * scale
      : (radius * Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, coordinate[1])) * radians / 2)) - originY) * scale;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX, maxY];
}

function overlapRatio(a, b) {
  const width = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const height = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const intersection = width * height;
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const smaller = Math.min(areaA, areaB);
  return smaller > 1 ? intersection / smaller : 0;
}

async function read(name) {
  const value = JSON.parse(await fs.readFile(path.join(geoDir, name), "utf8"));
  if (value.type !== "FeatureCollection" || !Array.isArray(value.features)) {
    throw new Error(name + " is not a valid GeoJSON FeatureCollection");
  }
  return value.features;
}

const [lod2, footprints, parcels, historicSites, historicDistricts, osm] = await Promise.all([
  read("south-beach-lod2-buildings.geojson"),
  read("south-beach-building-footprints.geojson"),
  read("south-beach-parcels.geojson"),
  read("south-beach-historic-sites.geojson"),
  read("south-beach-historic-districts.geojson"),
  read("south-beach-osm-urban.geojson")
]);
const polygonEntries = (features, threshold = 0) => features
  .filter((feature) => ["Polygon", "MultiPolygon"].includes(feature?.geometry?.type))
  .map((feature) => ({ feature, bounds: boundsFor(feature, false) }))
  .filter((entry) => entry.bounds);
const findMatch = (bounds, entries, threshold) => {
  let best = null, bestScore = 0;
  for (const entry of entries) {
    const overlap = overlapRatio(bounds, entry.bounds);
    if (overlap > bestScore) { best = entry.feature; bestScore = overlap; }
  }
  return bestScore >= threshold ? best : null;
};
const osmEntries = polygonEntries(osm);
const parcelEntries = polygonEntries(parcels);
const siteEntries = polygonEntries(historicSites);
const districtEntries = polygonEntries(historicDistricts);

const stats = {
  lod2Buildings: 0, footprintBuildings: 0,
  coreBuildingsWithin170m: 0, neighboringBlockBuildingsBeyond170m: 0,
  maximumBuildingOffsetMeters: 0,
  osmMatches: 0, parcelMatches: 0, historicSiteMatches: 0, historicDistrictMatches: 0,
  hotelProfiles: 0, namedFrontages: 0, taggedHeights: 0, taggedFloors: 0
};
for (const feature of lod2) {
  const bounds = boundsFor(feature, true);
  if (!bounds) continue;
  stats.lod2Buildings++;
  const centerX = (bounds[0] + bounds[2]) * 0.5;
  const centerY = (bounds[1] + bounds[3]) * 0.5;
  const offset = Math.hypot(centerX, centerY);
  stats.maximumBuildingOffsetMeters = Math.max(stats.maximumBuildingOffsetMeters, offset);
  if (offset > 170) stats.neighboringBlockBuildingsBeyond170m++;
  else stats.coreBuildingsWithin170m++;
  const osmFeature = findMatch(bounds, osmEntries, 0.22);
  const parcelFeature = findMatch(bounds, parcelEntries, 0.24);
  const historicFeature = findMatch(bounds, siteEntries, 0.28);
  const districtFeature = findMatch(bounds, districtEntries, 0.92);
  if (osmFeature) stats.osmMatches++;
  if (parcelFeature) stats.parcelMatches++;
  if (historicFeature) stats.historicSiteMatches++;
  if (districtFeature) stats.historicDistrictMatches++;
  const tags = osmFeature?.properties || {};
  const parcel = parcelFeature?.properties || {};
  const historic = historicFeature?.properties || districtFeature?.properties || {};
  const tourism = String(tags.tourism || "").toLowerCase();
  const parcelUse = String(parcel.DOR_DESC || "").toLowerCase();
  if (["hotel", "motel", "hostel", "guest_house"].includes(tourism) ||
      /hotel|motel|inn/.test(parcelUse)) stats.hotelProfiles++;
  if (tags.name || historicFeature?.properties?.Name) stats.namedFrontages++;
  if (tags.height) stats.taggedHeights++;
  if (tags["building:levels"]) stats.taggedFloors++;
}
for (const feature of footprints) {
  const bounds = boundsFor(feature, false);
  if (bounds) stats.footprintBuildings++;
}

console.log("[urban match audit] " + JSON.stringify(stats));
console.log("[urban match audit] OSM tag coverage is incomplete; unmatched shells keep the county geometry and the conservative default facade profile.");
