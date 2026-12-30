import fs from "node:fs/promises";
import path from "node:path";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-building-footprints.geojson");
const endpoint = "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D_gdb/FeatureServer/0/query";
const mapOrigin = MIAMI_MAP_ORIGIN;
const envelope = { ...MIAMI_WEB_MERCATOR_ENVELOPE, spatialReference: { wkid: 102100 } };
const pageSize = 2000;

async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "1=1", geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope", spatialRel: "esriSpatialRelIntersects",
    inSR: "102100", outSR: "4326",
    outFields: "OBJECTID,UNIQUEID,SOURCE,YEARUPDATE,TYPE,HEIGHT",
    returnGeometry: "true", orderByFields: "OBJECTID ASC",
    resultOffset: String(offset), resultRecordCount: String(pageSize), f: "geojson"
  });
  const response = await fetch(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-GeoBuilder/1.1" },
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error("ArcGIS 2018 footprint HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("ArcGIS footprint query: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("Footprint service did not return GeoJSON FeatureCollection");
  }
  return data;
}
const features = [];
let offset = 0, lastPageCount = pageSize, exceeded = false;
try {
  do {
    const page = await fetchPage(offset);
    if (page.features.length) {
      features.push(...page.features);
      console.log("[Miami footprints] page " + offset + ": " + page.features.length + " features");
    }
    exceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    lastPageCount = page.features.length;
    offset += lastPageCount;
    if (!lastPageCount || (lastPageCount < pageSize && !exceeded)) break;
  } while (exceeded || lastPageCount === pageSize);
  const collection = {
    type: "FeatureCollection",
    name: "Miami-Dade BuildingFootprint2D — expanded South Beach district",
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    metadata: {
      source: endpoint, attribution: "Miami-Dade County Information Technology Department",
      sourceVintage: "County BuildingFootprint2D planimetric update 2018",
      heightField: "HEIGHT", heightUnit: "inconclusive",
      heightUnitSource: "Matched UNIQUEID comparison with 2015 LOD2 relative Z geometry",
      queriedAt: new Date().toISOString(), mapOrigin, queryExtent: MIAMI_QUERY_EXTENT,
      querySpatialReference: "102100 Web Mercator metres", bounds: envelope,
      note: "This county-wide 2D polygon layer includes Miami Beach and is used only as LOD2 gap-fill."
    },
    features
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  console.log("[Miami footprints] saved " + features.length + " gap-fill polygons.");
  if (!features.length) throw new Error("South Beach 2018 footprint query returned zero records.");
} catch (error) {
  console.warn("[Miami footprints unavailable] " + error.message);
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify({
    type: "FeatureCollection", name: "Miami-Dade BuildingFootprint2D — unavailable",
    metadata: { source: endpoint, mapOrigin, bounds: envelope, error: error.message, heightUnit: "inconclusive" },
    features
  }));
}
