import fs from "node:fs/promises";
import path from "node:path";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE } from "./lib/miami-extent.mjs";
import { buildOsmStreetFallback } from "./lib/osm-street-fallback.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-streets.geojson");
const endpoint = "https://gisweb.miamidade.gov/arcgis/rest/services/MapCache/BaseMap/MapServer/26/query";
const envelope = { ...MIAMI_WEB_MERCATOR_ENVELOPE, spatialReference: { wkid: 102100 } };
const pageSize = 1000;
const features = [];

async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    spatialRel: "esriSpatialRelIntersects",
    inSR: "102100",
    outSR: "4326",
    outFields: "OBJECTID,STREETID,PRE_DIR,ST_NAME,ST_TYPE,SUF_DIR,SNAME,CLASS",
    returnGeometry: "true",
    orderByFields: "OBJECTID ASC",
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: "geojson"
  });
  const response = await fetchWithRetry(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-StreetBuilder/1.0" }
  }, {
    attempts: 5,
    timeoutMs: 45000,
    baseDelayMs: 1500,
    label: "Miami-Dade street centerline page " + offset
  });
  if (!response.ok) throw new Error("Miami-Dade street network HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("Miami-Dade street query: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("Street service did not return a GeoJSON FeatureCollection");
  }
  return data;
}

let offset = 0, pageCount = 0, exceeded = false;
try {
  do {
    const page = await fetchPage(offset);
    if (page.features.length) {
      features.push(...page.features);
      console.log("[Miami streets] page " + offset + ": " + page.features.length + " centerlines");
    }
    exceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    offset += page.features.length;
    pageCount++;
    if (!page.features.length || (page.features.length < pageSize && !exceeded)) break;
    if (pageCount >= 10) throw new Error("Street query exceeded the 10,000-feature safety limit");
  } while (exceeded || offset > 0);

  const collection = {
    type: "FeatureCollection",
    name: "Miami-Dade County street centerlines — expanded South Beach game area",
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    metadata: {
      source: endpoint,
      provider: "Miami-Dade County Information Technology Department — GIS",
      attribution: "Miami-Dade County, ITD - GIS",
      sourceLayer: "MapCache/BaseMap / Streets5999to0 (layer 26)",
      geometry: "County street centerlines, queried from the shared expanded Web Mercator envelope and returned in WGS84",
      queryExtent: MIAMI_QUERY_EXTENT,
      mapOrigin: MIAMI_MAP_ORIGIN,
      queriedAt: new Date().toISOString(),
      bounds: envelope
    },
    features
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  console.log("[Miami streets] saved " + features.length + " real county street centerlines.");
  if (features.length < 4) throw new Error("County street query returned fewer than four valid centerlines.");
} catch (error) {
  console.warn("[Miami streets unavailable] " + error.message);
  const osmFile = path.join(outputDir, "south-beach-osm-urban.geojson");
  try {
    const osmCollection = JSON.parse(await fs.readFile(osmFile, "utf8"));
    const fallback = buildOsmStreetFallback(osmCollection);
    if (fallback.features.length < 4) {
      throw new Error("OSM fallback returned fewer than four valid road-class line features.");
    }
    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(outputFile, JSON.stringify(fallback));
    console.warn("[Miami streets fallback] using " + fallback.features.length +
      " OpenStreetMap highway ways; county widths and pavement edges are not claimed.");
  } catch (fallbackError) {
    console.warn("[Miami streets fallback unavailable] " + fallbackError.message);
    await fs.mkdir(outputDir, { recursive: true });
    await fs.writeFile(outputFile, JSON.stringify({
      type: "FeatureCollection",
      name: "Miami-Dade / OSM street centerlines — unavailable",
      metadata: { source: endpoint, error: error.message, fallbackError: fallbackError.message, bounds: envelope },
      features: []
    }));
  }
}
