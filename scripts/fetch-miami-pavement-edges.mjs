import fs from "node:fs/promises";
import path from "node:path";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-pavement-edges.geojson");
const envelope = { ...MIAMI_WEB_MERCATOR_ENVELOPE, spatialReference: { wkid: 3857 } };
const pageSize = 1000;

// The newer Rickenbacker service is tested first, but its live published extent
// does not currently intersect the South Beach game window. Fall back to the
// county-wide EOP layer, whose geometry is derived from the 2012/2013 orthos.
const sources = [
  {
    name: "2022 orthophoto candidate",
    endpoint: "https://services.arcgis.com/0hWR1h1PHFoPztOo/ArcGIS/rest/services/Rickenbacker_Linework_08222025/FeatureServer/0/query",
    where: "LineType = 'Edge of Pavement'",
    outFields: "OBJECTID,LINE_TYPE,SOURCE,LAST_UPDAT,LineType,Shape__Length",
    sourceLayer: "Rickenbacker_Linework_08222025 / Edge of Pavement (FeatureServer layer 0)",
    description: "Edge-of-pavement planimetry updated against 2022 Miami-Dade County orthophotography.",
    year: 2022,
    lastMetadataEdit: "2025-09-09"
  },
  {
    name: "county-wide 2013 orthophoto fallback",
    endpoint: "https://gisweb.miamidade.gov/ArcGIS/rest/services/MD_Emaps/MapServer/104/query",
    where: "1=1",
    outFields: "OBJECTID,LAST_UPDATED",
    sourceLayer: "MD_Emaps / EdgeOfPavement (MapServer layer 104)",
    description: "County-wide edge-of-pavement polylines updated from 2013 orthophotography inside the UDB and 2012 orthophotography outside it.",
    year: 2013,
    lastMetadataEdit: "2014-03"
  }
];

async function fetchSource(source) {
  const features = [];
  let offset = 0, pageCount = 0, exceeded = false;
  do {
    const params = new URLSearchParams({
      where: source.where,
      geometry: JSON.stringify(envelope),
      geometryType: "esriGeometryEnvelope",
      spatialRel: "esriSpatialRelIntersects",
      inSR: "3857",
      outSR: "4326",
      outFields: source.outFields,
      returnGeometry: "true",
      orderByFields: "OBJECTID ASC",
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      f: "geojson"
    });
    const response = await fetchWithRetry(source.endpoint + "?" + params.toString(), {
      headers: { "user-agent": "MIAMI-After-Hours-PavementEdgeBuilder/1.0" }
    }, {
      attempts: 5,
      timeoutMs: 45000,
      baseDelayMs: 1200,
      label: source.name + " pavement-edge page " + offset
    });
    if (!response.ok) throw new Error(source.name + " HTTP " + response.status);
    const data = await response.json();
    if (data.error) throw new Error(source.name + " query: " + JSON.stringify(data.error));
    if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
      throw new Error(source.name + " did not return a GeoJSON FeatureCollection");
    }
    if (data.features.length) {
      features.push(...data.features);
      console.log("[Miami pavement edges] " + source.name + " page " + offset + ": " + data.features.length + " features");
    }
    exceeded = Boolean(data.properties?.exceededTransferLimit || data.exceededTransferLimit);
    offset += data.features.length;
    pageCount++;
    if (!data.features.length || (data.features.length < pageSize && !exceeded)) break;
    if (pageCount >= 10) throw new Error(source.name + " exceeded the 10,000-feature safety limit");
  } while (exceeded || offset > 0);
  return features;
}

let selectedSource = null;
let features = [];
const sourceAttempts = [];
for (const source of sources) {
  try {
    const candidateFeatures = await fetchSource(source);
    sourceAttempts.push({ name: source.name, featureCount: candidateFeatures.length });
    if (candidateFeatures.length) {
      selectedSource = source;
      features = candidateFeatures;
      console.log("[Miami pavement edges] selected " + source.name + ".");
      break;
    }
    console.warn("[Miami pavement edges] " + source.name + " did not intersect the South Beach extent; trying the next county source.");
  } catch (error) {
    sourceAttempts.push({ name: source.name, error: error.message });
    console.warn("[Miami pavement edges] " + source.name + " unavailable: " + error.message);
  }
}

const collection = {
  type: "FeatureCollection",
  name: "Miami-Dade edge-of-pavement planimetry — expanded South Beach game area",
  crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
  metadata: {
    source: selectedSource?.endpoint.replace("/query", "") || sources[1].endpoint.replace("/query", ""),
    provider: "Miami-Dade County Information Technology Department — GIS",
    attribution: "Miami-Dade County Information Technology Department",
    sourceLayer: selectedSource?.sourceLayer || "Miami-Dade County Edge of Pavement — no intersecting features returned",
    sourceDescription: selectedSource?.description || "No published pavement-edge source returned features for the requested South Beach extent.",
    sourceYear: selectedSource?.year || null,
    lastMetadataEdit: selectedSource?.lastMetadataEdit || null,
    sourceAttempts,
    queryExtent: MIAMI_QUERY_EXTENT,
    mapOrigin: MIAMI_MAP_ORIGIN,
    inputSpatialReference: "EPSG:3857",
    outputSpatialReference: "EPSG:4326",
    queriedAt: new Date().toISOString(),
    available: Boolean(selectedSource),
    featureCount: features.length,
    bounds: envelope
  },
  features
};
await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(outputFile, JSON.stringify(collection));
console.log("[Miami pavement edges] saved " + features.length + " intersecting features" +
  (selectedSource ? " from " + selectedSource.name + "." : "; centreline width fallback remains active."));
