import fs from "node:fs/promises";
import path from "node:path";

const geoDir = path.join(process.cwd(), "assets", "geo");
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

const lod2Ratios = [];
const gapFillRatios = [];
let usableLod2 = 0;
let matchedGapFillBuildings = 0;
for (const feature of lod2.features || []) {
  const range = getZRange(feature.geometry);
  if (range.count < 9 || range.metres < 2.5 || range.metres > 250) continue;
  usableLod2++;
  const properties = feature.properties || {};
  const lod2Height = Number(properties.HEIGHT);
  if (Number.isFinite(lod2Height) && lod2Height > 0) {
    lod2Ratios.push(range.metres / lod2Height);
  }

  const footprint = footprintById.get(String(properties.UNIQUEID || "").trim());
  const gapFillHeight = Number(footprint?.HEIGHT);
  if (Number.isFinite(gapFillHeight) && gapFillHeight > 0) {
    gapFillRatios.push(range.metres / gapFillHeight);
    matchedGapFillBuildings++;
  }
}

const lod2Median = median(lod2Ratios);
const gapFillMedian = median(gapFillRatios);
const lod2Unit = classifyRatio(lod2Median, lod2Ratios.length);
const gapFillUnit = classifyRatio(gapFillMedian, gapFillRatios.length);

// Important: never transfer the 2015 3D layer's unit result to the separate 2018
// 2D layer. They have different vintages and their UNIQUEID values currently do
// not intersect in this South Beach extract.
footprints.metadata = {
  ...(footprints.metadata || {}),
  heightUnit: gapFillUnit,
  heightUnitConfidenceSamples: gapFillRatios.length,
  heightUnitMedianGeometryToAttributeRatio: gapFillMedian,
  heightUnitResolution: gapFillUnit === "inconclusive"
    ? "No five-way same-layer UNIQUEID match was available for the 2018 2D gap-fill. Runtime uses a conservative 8.5m fallback and does not convert HEIGHT."
    : "Resolved using 2018 BuildingFootprint2D features matched by UNIQUEID to independent metre-based geometry."
};
await fs.writeFile(footprintPath, JSON.stringify(footprints));

const auditResult = {
  generatedAt: new Date().toISOString(),
  sources: {
    lod2: "Miami-Dade County 2015 Buildings3D_MiamiBeach MultiPatch; relative Z geometry height is measured in metres.",
    gapFill: "Miami-Dade County 2018 BuildingFootprint2D county-wide polygon layer; unit is assessed independently using exact UNIQUEID matches."
  },
  lod2: {
    usableFeatureCount: usableLod2,
    comparableHeightSamples: lod2Ratios.length,
    medianGeometryMetresOverHEIGHT: lod2Median,
    inferredHEIGHTUnit: lod2Unit
  },
  footprintHeight: {
    matchedUniqueIdSamples: matchedGapFillBuildings,
    comparableHeightSamples: gapFillRatios.length,
    medianGeometryMetresOverHEIGHT: gapFillMedian,
    inferredUnit: gapFillUnit
  },
  runtime2DGapFillHeightUnit: gapFillUnit,
  runtime2DGapFillFallbackHeightMetres: gapFillUnit === "inconclusive" ? 8.5 : null,
  interpretation: "The 2015 LOD2 HEIGHT field and 2018 2D gap-fill HEIGHT field are audited separately. A median geometry/attribute ratio near 0.3048 indicates feet; near 1.0 indicates metres. At least five same-layer matched buildings are required. No unit is borrowed across vintages or layers."
};
await fs.writeFile(outputPath, JSON.stringify(auditResult, null, 2) + "\n");

console.log("[height audit] 2015 LOD2 HEIGHT=" + lod2Unit +
  " from " + lod2Ratios.length + " buildings; median metre/attribute ratio=" + (lod2Median ?? "n/a"));
console.log("[height audit] 2018 2D gap-fill HEIGHT=" + gapFillUnit +
  " from " + gapFillRatios.length + " matched buildings (UNIQUEID matches=" + matchedGapFillBuildings + ").");
if (gapFillUnit === "inconclusive") {
  console.warn("[height audit] 2018 gap-fill HEIGHT unit remains unknown; runtime uses 8.5m and does not apply a feet/metres conversion.");
}
