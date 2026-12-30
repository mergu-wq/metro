import fs from "node:fs/promises";
import path from "node:path";

const geoDir = path.join(process.cwd(), "assets", "geo");
const lod2 = JSON.parse(await fs.readFile(path.join(geoDir, "south-beach-lod2-buildings.geojson"), "utf8"));
const footprints = JSON.parse(await fs.readFile(path.join(geoDir, "south-beach-building-footprints.geojson"), "utf8"));
const audit = JSON.parse(await fs.readFile(path.join(geoDir, "south-beach-height-unit-audit.json"), "utf8"));

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value);
    return;
  }
  for (const child of value) visitCoordinates(child, callback);
}
function geometryStats(geometry) {
  let count = 0, minZ = Infinity, maxZ = -Infinity;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    count++;
    minZ = Math.min(minZ, coordinate[2]);
    maxZ = Math.max(maxZ, coordinate[2]);
  });
  return { count, height: count ? maxZ - minZ : 0 };
}
const validUnits = new Set(["feet", "metres", "inconclusive"]);
if (lod2.type !== "FeatureCollection" || !Array.isArray(lod2.features) || !lod2.features.length) {
  throw new Error("Miami Beach LOD2 query returned zero buildings. " + (lod2.metadata?.error || ""));
}
const usable = lod2.features.filter((feature) => {
  const stats = geometryStats(feature.geometry);
  return stats.count >= 9 && stats.height >= 2.5 && stats.height <= 250;
});
if (!usable.length) throw new Error("No Z-enabled LOD2 buildings survived geometry validation.");
if (footprints.type !== "FeatureCollection" || !Array.isArray(footprints.features) || !footprints.features.length) {
  throw new Error("Miami Beach BuildingFootprint2D query returned zero gap-fill footprints. " + (footprints.metadata?.error || ""));
}
if (audit.lod2?.usableFeatureCount !== usable.length) {
  throw new Error("Height-audit LOD2 count does not match geometry validation.");
}
if (!validUnits.has(audit.lod2?.inferredHEIGHTUnit)) {
  throw new Error("2015 LOD2 HEIGHT unit audit is missing or invalid.");
}
if (!validUnits.has(audit.footprintHeight?.inferredUnit) ||
    footprints.metadata?.heightUnit !== audit.footprintHeight.inferredUnit) {
  throw new Error("2018 gap-fill HEIGHT unit is not independently recorded on its source layer.");
}
if (audit.footprintHeight.inferredUnit === "inconclusive" &&
    audit.runtime2DGapFillFallbackHeightMetres !== 8.5) {
  throw new Error("Unknown 2018 gap-fill height unit must use the explicit 8.5m fallback.");
}
console.log("[geo validation] " + usable.length + " Z-enabled LOD2 buildings passed geometry checks.");
console.log("[geo validation] " + footprints.features.length + " 2018 county gap-fill footprints returned.");
console.log("[geo validation] 2015 LOD2 HEIGHT=" + audit.lod2.inferredHEIGHTUnit +
  " (n=" + audit.lod2.comparableHeightSamples + ", median ratio=" +
  (audit.lod2.medianGeometryMetresOverHEIGHT ?? "n/a") + ").");
console.log("[geo validation] 2018 gap-fill HEIGHT=" + audit.footprintHeight.inferredUnit +
  " (n=" + audit.footprintHeight.comparableHeightSamples + " matched IDs); runtime fallback=" +
  (audit.runtime2DGapFillFallbackHeightMetres ?? "none") + "m.");
