import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const files = [
  ["assets/geo/south-beach-parcels.geojson", "Miami Beach cadastral parcels", ["Polygon", "MultiPolygon"]],
  ["assets/geo/south-beach-historic-sites.geojson", "Miami Beach historic sites", ["Polygon", "MultiPolygon"]],
  ["assets/geo/south-beach-historic-districts.geojson", "Miami Beach historic districts", ["Polygon", "MultiPolygon"]],
  ["assets/geo/south-beach-osm-urban.geojson", "OpenStreetMap urban context", ["Polygon", "MultiPolygon", "LineString", "Point"]]
];
const errors = [];
for (const [file, label, geometryTypes] of files) {
  try {
    const text = await fs.readFile(path.join(root, file), "utf8");
    const collection = JSON.parse(text);
    if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
      errors.push(label + " is not a valid GeoJSON FeatureCollection");
      continue;
    }
    const invalid = collection.features.filter((feature) =>
      !geometryTypes.includes(feature?.geometry?.type) ||
      !Array.isArray(feature.geometry.coordinates)
    ).length;
    if (invalid) errors.push(label + " contains " + invalid + " invalid / unsupported geometries");
    const sourceNote = collection.metadata?.error ? " (source fallback: " + collection.metadata.error + ")" : "";
    console.log("[urban validation] " + label + ": " + collection.features.length + " features" + sourceNote);
  } catch (error) {
    errors.push(label + " could not be read: " + error.message);
  }
}
if (errors.length) {
  errors.forEach((error) => console.error("[urban validation error] " + error));
  process.exitCode = 1;
} else {
  console.log("[urban validation] cadastral, historic and OSM context files are valid.");
}
