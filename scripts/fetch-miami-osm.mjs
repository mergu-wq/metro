import fs from "node:fs/promises";
import path from "node:path";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";
import { MIAMI_QUERY_EXTENT, MIAMI_GEOGRAPHIC_BOUNDS } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-osm-urban.geojson");
const bbox = { south: MIAMI_GEOGRAPHIC_BOUNDS.south, west: MIAMI_GEOGRAPHIC_BOUNDS.west,
  north: MIAMI_GEOGRAPHIC_BOUNDS.north, east: MIAMI_GEOGRAPHIC_BOUNDS.east };
const box = [bbox.south, bbox.west, bbox.north, bbox.east].join(",");
const query = `[out:json][timeout:55];
(
  way["building"](${box});
  way["tourism"~"hotel|motel|hostel|guest_house"](${box});
  way["shop"](${box});
  way["amenity"~"restaurant|cafe|bar|fast_food"](${box});
  way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified|service|footway|pedestrian|path|living_street"](${box});
  way["leisure"~"garden|park"](${box});
  way["landuse"~"grass|meadow"](${box});
  way["natural"~"scrub|wood"](${box});
  node["tourism"~"hotel|motel|hostel|guest_house"](${box});
  node["shop"](${box});
  node["amenity"~"restaurant|cafe|bar|fast_food"](${box});
  node["entrance"](${box});
);
out body geom;`;
const endpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];

function toFeature(element) {
  const tags = element.tags || {};
  const properties = { ...tags, osm_id: element.id, osm_type: element.type };
  if (element.type === "node" && Number.isFinite(element.lon) && Number.isFinite(element.lat)) {
    return { type: "Feature", id: "node/" + element.id, properties,
      geometry: { type: "Point", coordinates: [element.lon, element.lat] } };
  }
  if (element.type !== "way" || !Array.isArray(element.geometry) || element.geometry.length < 2) return null;
  const coordinates = element.geometry
    .filter((point) => Number.isFinite(point.lon) && Number.isFinite(point.lat))
    .map((point) => [point.lon, point.lat]);
  if (coordinates.length < 2) return null;
  const closed = coordinates.length >= 4 &&
    Math.abs(coordinates[0][0] - coordinates.at(-1)[0]) < 1e-8 &&
    Math.abs(coordinates[0][1] - coordinates.at(-1)[1]) < 1e-8;
  return {
    type: "Feature",
    id: "way/" + element.id,
    properties,
    geometry: closed
      ? { type: "Polygon", coordinates: [coordinates] }
      : { type: "LineString", coordinates }
  };
}

await fs.mkdir(outputDir, { recursive: true });
let features = [];
let lastError = null;
for (const endpoint of endpoints) {
  try {
    const response = await fetchWithRetry(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
        "user-agent": "MIAMI-After-Hours-UrbanContext/1.0"
      },
      body: "data=" + encodeURIComponent(query)
    }, {
      attempts: 2,
      timeoutMs: 65000,
      baseDelayMs: 1800,
      label: "OpenStreetMap Overpass " + endpoint
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data.elements)) throw new Error("Overpass response has no elements array");
    features = data.elements.map(toFeature).filter(Boolean);
    console.log("[OSM South Beach] " + endpoint + " returned " + data.elements.length +
      " elements; " + features.length + " converted features.");
    break;
  } catch (error) {
    lastError = error.message;
    console.warn("[OSM South Beach] endpoint unavailable: " + endpoint + " — " + lastError);
  }
}

const collection = {
  type: "FeatureCollection",
  name: "OpenStreetMap South Beach building and frontage context",
  crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
  metadata: {
    source: endpoints,
    provider: "OpenStreetMap contributors",
    attribution: "© OpenStreetMap contributors",
    license: "Open Database License (ODbL)",
    coordinateReference: "WGS84",
    bounds: bbox,
    queryExtent: MIAMI_QUERY_EXTENT,
    queriedAt: new Date().toISOString(),
    note: "OSM tags supplement county LOD2 geometry with mapped building names, uses, levels, heights, storefronts and historic labels. Geometry coverage varies by feature."
  },
  features
};
if (!features.length && lastError) collection.metadata.error = lastError;
await fs.writeFile(outputFile, JSON.stringify(collection));
console.log("[OSM South Beach] saved " + features.length + " urban context features.");
