import fs from "node:fs/promises";
import path from "node:path";

const file = path.join(process.cwd(), "assets", "geo", "south-beach-pavement-edges.geojson");
const collection = JSON.parse(await fs.readFile(file, "utf8"));
if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
  throw new Error("Miami-Dade pavement edges are not a valid GeoJSON FeatureCollection");
}
if (!collection.metadata?.sourceLayer?.includes("Rickenbacker_Linework_08222025")) {
  throw new Error("Pavement-edge dataset is missing its expected Miami-Dade source metadata");
}
const valid = collection.features.filter((feature) => {
  if (String(feature.properties?.LineType || feature.properties?.LINE_TYPE || "").toLowerCase() !== "edge of pavement") return false;
  const geometry = feature?.geometry;
  if (!geometry || !["LineString", "MultiLineString"].includes(geometry.type)) return false;
  const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
  return Array.isArray(lines) && lines.some((line) => Array.isArray(line) && line.length >= 2 &&
    line.every((coordinate) => Array.isArray(coordinate) &&
      Number.isFinite(Number(coordinate[0])) && Number.isFinite(Number(coordinate[1])) &&
      Math.abs(Number(coordinate[0])) <= 180 && Math.abs(Number(coordinate[1])) <= 90));
});
if (valid.length !== collection.features.length) {
  throw new Error("Pavement-edge GeoJSON contains unsupported geometry or non-edge linework");
}
if (collection.metadata.available && collection.metadata.featureCount !== valid.length) {
  throw new Error("Pavement-edge feature count does not match its metadata");
}
if (valid.length) {
  console.log("[pavement-edge validation] " + valid.length + " 2022 orthoimagery pavement outlines are valid.");
} else {
  console.warn("[pavement-edge validation] no matching pavement outlines were returned; centreline width fallback remains active.");
}
