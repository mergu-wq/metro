import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const geoDir = path.join(root, "assets", "geo");
const lod2Path = path.join(geoDir, "south-beach-lod2-buildings.geojson");
const footprintPath = path.join(geoDir, "south-beach-building-footprints.geojson");
const outputPath = path.join(geoDir, "south-beach-height-unit-audit.json");

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value);
    return;
  }
  for (const child of value) visitCoordinates(child, callback);
}
function getZRange(geometry) {
  let min = Infinity, max = -Infinity, count = 0;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    min = Math.min(min, coordinate[2]);
    max = Math.max(max, coordinate[2]);
    count++;
  });
  return { count, min, max, metres: count ? max - min : 0 };
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function classifyRatio(value, sampleCount) {
  if (sampleCount < 3 || !Number.isFinite(value)) return "inconclusive";
  if (Math.abs(value - 0.3048) <= 0.09) return "feet";
  if (Math.abs(value - 1) <= 0.20) return "metres";
  return "inconclusive";
}

const lod2 = JSON.parse(await fs.readFile(lod2Path, "utf8"));
const footprints = JSON.parse(await fs.readFile(footprintPath, "utf8"));
const footprintById = new Map();
for (const feature of footprints.features || []) {
  const id = String(feature.properties?.UNIQUEID || "").trim();
  if (id) footprintById.set(id, feature.properties || {});
}

const lod2HeightRatios = [];
const footprintHeightRatios = [];
let featureCount = 0;
for (const feature of lod2.features || []) {
  const range = getZRange(feature.geometry);
  if (range.count < 9 || range.metres < 2.5 || range.metres > 250) continue;
  featureCount++;
  const props = feature.properties || {};
  const lod2Height = Number(props.HEIGHT);
  if (Number.isFinite(lod2Height) && lod2Height > 0) {
    lod2HeightRatios.push(range.metres / lod2Height);
  }
  const footprint = footprintById.get(String(props.UNIQUEID || "").trim());
  const bldgHeight = Number(footprint?.BLDG_HEIGHT);
  if (Number.isFinite(bldgHeight) && bldgHeight > 0) {
    footprintHeightRatios.push(range.metres / bldgHeight);
  }
}

const lod2Median = median(lod2HeightRatios);
const footprintMedian = median(footprintHeightRatios);
const audit = {
  generatedAt: new Date().toISOString(),
  source: "Miami-Dade 2015 LOD2 MultiPatch Z geometry compared with Miami-Dade 2024 Building_Footprints BLDG_HEIGHT",
  geometryVerticalUnit: "metres (relative Z range; source layer spatial reference reports metres)",
  lod2: {
    usableFeatureCount: featureCount,
    comparableHeightSamples: lod2HeightRatios.length,
    medianGeometryMetresOverHEIGHT: lod2Median,
    inferredHEIGHTUnit: classifyRatio(lod2Median, lod2HeightRatios.length)
  },
  bldgHeight: {
    matchedUniqueIdSamples: footprintHeightRatios.length,
    medianGeometryMetresOverBLDG_HEIGHT: footprintMedian,
    inferredUnit: classifyRatio(footprintMedian, footprintHeightRatios.length)
  },
  interpretation: "A median geometry-height / attribute-height ratio near 0.3048 indicates the attribute is in US feet while the MultiPatch Z range is in metres. A ratio near 1 indicates metres. Small samples or mismatched vintages can make this comparison inconclusive; in that case the runtime uses MultiPatch Z directly and uses feet-to-metres only for the 2D fallback."
};
await fs.writeFile(outputPath, JSON.stringify(audit, null, 2) + "\n");
console.log("[height audit] LOD2 HEIGHT unit: " + audit.lod2.inferredHEIGHTUnit +
  " (n=" + audit.lod2.comparableHeightSamples + ", median ratio=" + (lod2Median ?? "n/a") + ")");
console.log("[height audit] 2024 BLDG_HEIGHT unit: " + audit.bldgHeight.inferredUnit +
  " (matched n=" + audit.bldgHeight.matchedUniqueIdSamples + ", median ratio=" + (footprintMedian ?? "n/a") + ")");
