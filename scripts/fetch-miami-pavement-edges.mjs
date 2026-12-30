import fs from "node:fs/promises";
import path from "node:path";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-pavement-edges.geojson");
const endpoint = "https://services.arcgis.com/0hWR1h1PHFoPztOo/ArcGIS/rest/services/Rickenbacker_Linework_08222025/FeatureServer/0/query";
const envelope = { ...MIAMI_WEB_MERCATOR_ENVELOPE, spatialReference: { wkid: 3857 } };
const pageSize = 2000;
const features = [];

async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "LineType = 'Edge of Pavement'",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    spatialRel: "esriSpatialRelIntersects",
    inSR: "3857",
    outSR: "4326",
    outFields: "OBJECTID,LINE_TYPE,SOURCE,LAST_UPDAT,LineType,Shape__Length",
    returnGeometry: "true",
    orderByFields: "OBJECTID ASC",
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: "geojson"
  });
  const response = await fetchWithRetry(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-PavementEdgeBuilder/1.0" }
  }, {
    attempts: 5,
    timeoutMs: 45000,
    baseDelayMs: 1200,
    label: "Miami-Dade pavement edge page " + offset
  });
  if (!response.ok) throw new Error("Miami-Dade pavement-edge HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("Miami-Dade pavement-edge query: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("Pavement-edge service did not return a GeoJSON FeatureCollection");
  }
  return data;
}

let offset = 0, pageCount = 0, exceeded = false, available = true, errorMessage = null;
try {
  do {
    const page = await fetchPage(offset);
    if (page.features.length) {
      features.push(...page.features);
      console.log("[Miami pavement edges] page " + offset + ": " + page.features.length + " features");
    }
    exceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    offset += page.features.length;
    pageCount++;
    if (!page.features.length || (page.features.length < pageSize && !exceeded)) break;
    if (pageCount >= 5) throw new Error("Pavement-edge query exceeded the 10,000-feature safety limit");
  } while (exceeded || offset > 0);
} catch (error) {
  available = false;
  errorMessage = error.message;
  console.warn("[Miami pavement edges unavailable] " + errorMessage);
}

const edgeFeatures = features.filter((feature) =>
  String(feature.properties?.LineType || feature.properties?.LINE_TYPE || "").toLowerCase() === "edge of pavement"
);
const collection = {
  type: "FeatureCollection",
  name: "Miami-Dade 2022 orthoimagery edge-of-pavement linework — expanded South Beach game area",
  crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
  metadata: {
    source: endpoint.replace("/query", ""),
    provider: "Miami-Dade County Information Technology Department — GIS",
    attribution: "Miami-Dade County Information Technology Department",
    sourceLayer: "Rickenbacker_Linework_08222025 / Edge of Pavement (FeatureServer layer 0)",
    sourceDescription: "Public road pavement outlines digitized and quality-checked against 2022 county orthophotography; linework metadata last edited September 9, 2025.",
    queryExtent: MIAMI_QUERY_EXTENT,
    mapOrigin: MIAMI_MAP_ORIGIN,
    inputSpatialReference: "EPSG:3857",
    outputSpatialReference: "EPSG:4326",
    queriedAt: new Date().toISOString(),
    available,
    error: errorMessage,
    featureCount: edgeFeatures.length,
    bounds: envelope
  },
  features: edgeFeatures
};
await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(outputFile, JSON.stringify(collection));
console.log("[Miami pavement edges] saved " + edgeFeatures.length + " edge-of-pavement features" +
  (available ? "." : " (fallback widths will be used)."));
