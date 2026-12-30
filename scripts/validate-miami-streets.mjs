import fs from "node:fs/promises";
import path from "node:path";

const file = path.join(process.cwd(), "assets", "geo", "south-beach-streets.geojson");
const collection = JSON.parse(await fs.readFile(file, "utf8"));
if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
  throw new Error("Miami-Dade streets are not a valid GeoJSON FeatureCollection");
}
const valid = collection.features.filter((feature) => {
  const geometry = feature?.geometry;
  if (!geometry || !["LineString", "MultiLineString"].includes(geometry.type)) return false;
  const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
  return Array.isArray(lines) && lines.some((line) =>
    Array.isArray(line) && line.length >= 2 && line.every((coordinate) =>
      Array.isArray(coordinate) &&
      Number.isFinite(Number(coordinate[0])) &&
      Number.isFinite(Number(coordinate[1])) &&
      Math.abs(Number(coordinate[0])) <= 180 &&
      Math.abs(Number(coordinate[1])) <= 90
    )
  );
});
if (valid.length < 4) {
  throw new Error("Expanded South Beach query returned fewer than four valid street centerlines.");
}
const isOsmFallback = collection.metadata?.fallbackSource === "OpenStreetMap";
const names = new Set(valid.map((feature) => String(
  feature.properties?.SNAME || feature.properties?.ST_NAME || feature.properties?.name || ""
).trim()).filter(Boolean));
console.log("[street validation] " + valid.length + " valid " +
  (isOsmFallback ? "OpenStreetMap fallback roads" : "county centerlines") + " / " + names.size + " named roads.");
console.log("[street validation] source: " + collection.metadata?.sourceLayer);
