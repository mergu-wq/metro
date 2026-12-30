import fs from "node:fs/promises";
import path from "node:path";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-streets.geojson");
const endpoint = "https://gisweb.miamidade.gov/arcgis/rest/services/MapCache/BaseMap/MapServer/26/query";
const envelope = {
  xmin: -8920339.79659513,
  ymin: 2971740.2293168344,
  xmax: -8919839.79659513,
  ymax: 2972100.2293168344,
  spatialReference: { wkid: 102100 }
};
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
  const response = await fetch(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-StreetBuilder/1.0" },
    signal: AbortSignal.timeout(45000)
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
      geometry: "County street centerlines, queried from a 500m by 360m Web Mercator envelope and returned in WGS84",
      mapOrigin: { longitude: -80.13053, latitude: 25.78050 },
      queriedAt: new Date().toISOString(),
      bounds: envelope
    },
    features
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  console.log("[Miami streets] saved " + features.length + " real county street centerlines.");
  if (!features.length) console.warn("[Miami streets] no county centerlines returned; the hand-authored street fallback remains active.");
} catch (error) {
  console.warn("[Miami streets unavailable] " + error.message);
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify({
    type: "FeatureCollection",
    name: "Miami-Dade street centerlines — unavailable",
    metadata: { source: endpoint, error: error.message, bounds: envelope },
    features
  }));
}
