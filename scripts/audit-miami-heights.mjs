import fs from "node:fs/promises";
import path from "node:path";

const geoDir = path.join(process.cwd(), "assets", "geo");
const lod2Path = path.join(geoDir, "south-beach-lod2-buildings.geojson");
const footprintPath = path.join(geoDir, "south-beach-building-footprints.geojson");
const outputPath = path.join(geoDir, "south-beach-height-unit-audit.json");

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value); return;
  }
  for (const child of value) visitCoordinates(child, callback);
}
function getZRange(geometry) {
  let min = Infinity, max = -Infinity, count = 0;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    min = Math.min(min, coordinate[2]); max = Math.max(max, coordinate[2]); count++;
  });
  return { count, metres: count ? max - min : 0 };
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function classifyRatio(value, sampleCount) {
  if (sampleCount < 5 || !Number.isFinite(value)) return "inconclusive";
  if (Math.abs(value - 0.3048) <= 0.075) return "feet";
  if (Math.abs(value - 1) <= 0.15) return "metres";
  return "inconclusive";
}

const lod2 = JSON.parse(await fs.readFile(lod2Path, "utf8"));
const footprints = JSON.parse(await fs.readFile(footprintPath, "utf8"));
const footprintById = new Map();
for (const feature of footprints.features || []) {
  const id = String(feature.properties?.UNIQUEID || "").trim();
  if (id) footprintById.set(id, feature.properties || {});
}

const lod2Ratios = [], footprintRatios = [];
let usableLod2 = 0, matched = 0;
for (const feature of lod2.features || []) {
  const range = getZRange(feature.geometry);
  if (range.count < 9 || range.metres < 2.5 || range.metres > 250) continue;
  usableLod2++;
  const properties = feature.properties || {};
  const lod2Height = Number(properties.HEIGHT);
  if (Number.isFinite(lod2Height) && lod2Height > 0) lod2Ratios.push(range.metres / lod2Height);
  const footprint = footprintById.get(String(properties.UNIQUEID || "").trim());
  const footprintHeight = Number(footprint?.HEIGHT);
  if (Number.isFinite(footprintHeight) && footprintHeight > 0) {
    footprintRatios.push(range.metres / footprintHeight);
    matched++;
  }
}

const lod2Median = median(lod2Ratios);
const footprintMedian = median(footprintRatios);
const lod2Unit = classifyRatio(lod2Median, lod2Ratios.length);
const footprintUnit = classifyRatio(footprintMedian, footprintRatios.length);
const resolvedUnit = lod2Unit !== "inconclusive" ? lod2Unit : footprintUnit;
const confidenceSamples = lod2Unit !== "inconclusive" ? lod2Ratios.length : footprintRatios.length;

footprints.metadata = {
  ...(footprints.metadata || {}),
  heightUnit: resolvedUnit,
  heightUnitConfidenceSamples: confidenceSamples,
  heightUnitMedianGeometryToAttributeRatio: lod2Unit !== "inconclusive" ? lod2Median : footprintMedian,
  heightUnitResolution: resolvedUnit === "inconclusive"
    ? "No robust matched LOD2 height sample; 2D-only buildings use a conservative 8.5m fallback rather than guessing."
    : "Resolved by comparing county HEIGHT attributes with same-building MultiPatch relative Z ranges in metres."
};
await fs.writeFile(footprintPath, JSON.stringify(footprints));

const auditResult = {
  generatedAt: new Date().toISOString(),
  sources: {
    lod2: "Miami-Dade County 2015 Buildings3D_MiamiBeach MultiPatch; Z-enabled, vertical geometry height range in metres.",
    footprints: "Miami-Dade County BuildingFootprint2D; county-wide planimetric 2018 polygon layer; matched by UNIQUEID."
  },
  lod2: {
    usableFeatureCount: usableLod2,
    comparableHeightSamples: lod2Ratios.length,
    medianGeometryMetresOverHEIGHT: lod2Median,
    inferredHEIGHTUnit: lod2Unit
  },
  footprintHeight: {
    matchedUniqueIdSamples: matched,
    comparableHeightSamples: footprintRatios.length,
    medianGeometryMetresOverHEIGHT: footprintMedian,
    inferredUnit: footprintUnit
  },
  resolvedUnit, confidenceSamples,
  interpretation: "A median Z-range / HEIGHT ratio near 0.3048 indicates feet; near 1.0 indicates metres. At least five matched buildings are required. An inconclusive result is preserved and is not silently converted."
};
await fs.writeFile(outputPath, JSON.stringify(auditResult, null, 2) + "\n");
console.log("[height audit] LOD2 HEIGHT=" + lod2Unit + " (n=" + lod2Ratios.length + ", median=" + (lod2Median ?? "n/a") + ")");
console.log("[height audit] 2D HEIGHT=" + footprintUnit + " (n=" + footprintRatios.length + ", matched=" + matched + ")");
console.log("[height audit] resolved HEIGHT unit: " + resolvedUnit + " from " + confidenceSamples + " samples.");
