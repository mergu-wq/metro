import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const geoDir = path.join(root, "assets", "geo");
const lod2Path = path.join(geoDir, "south-beach-lod2-buildings.geojson");
const footprintPath = path.join(geoDir, "south-beach-building-footprints.geojson");
const auditPath = path.join(geoDir, "south-beach-height-unit-audit.json");

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value);
    return;
  }
  for (const child of value) visitCoordinates(child, callback);
}
function coordinateStats(geometry) {
  let count = 0, minZ = Infinity, maxZ = -Infinity;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    count++;
    minZ = Math.min(minZ, coordinate[2]);
    maxZ = Math.max(maxZ, coordinate[2]);
  });
  return { count, range: count ? maxZ - minZ : 0 };
}

const lod2 = JSON.parse(await fs.readFile(lod2Path, "utf8"));
const footprints = JSON.parse(await fs.readFile(footprintPath, "utf8"));
const audit = JSON.parse(await fs.readFile(auditPath, "utf8"));
if (lod2.type !== "FeatureCollection" || !Array.isArray(lod2.features) || lod2.features.length === 0) {
  throw new Error("The Miami Beach LOD2 GeoJSON is empty or invalid");
}
const usable = lod2.features.filter((feature) => {
  const stats = coordinateStats(feature.geometry);
  return stats.count >= 9 && stats.range >= 2.5 && stats.range <= 250;
});
if (!usable.length) throw new Error("No Z-enabled LOD2 buildings survived the geometry validation");
if (footprints.type !== "FeatureCollection" || !Array.isArray(footprints.features) || !footprints.features.length) {
  throw new Error("The 2024 South Beach footprint reference extract is empty or invalid");
}
if (audit.lod2?.usableFeatureCount !== usable.length) {
  throw new Error("Height audit count does not match the LOD2 geometry validation");
}
console.log("[geo validation] " + usable.length + " real 3D LOD2 buildings passed Z/range validation.");
console.log("[geo validation] " + footprints.features.length + " 2024 county footprint records available for gap-fill.");
console.log("[geo validation] BLDG_HEIGHT unit audit: " + audit.bldgHeight.inferredUnit +
  " from " + audit.bldgHeight.matchedUniqueIdSamples + " matched UNIQUEID records.");
if (audit.bldgHeight.inferredUnit === "inconclusive") {
  console.warn("[geo validation] source unit comparison is inconclusive; game uses LOD2 relative Z in metres and feet-to-metres only for 2D footprint fallback.");
}
