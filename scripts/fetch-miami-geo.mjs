import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outputDir = path.join(root, "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-building-footprints.geojson");
const endpoint = "https://services2.arcgis.com/UZV34z5ThV88pF5T/ArcGIS/rest/services/Building_Footprints/FeatureServer/32/query";

// Map origin: 10th Street & Ocean Drive, Miami Beach. Keep the queried block aligned to world metres.
const center = { longitude: -80.13053, latitude: 25.78050 };
const halfWidthMeters = 106;
const halfDepthMeters = 54;
const longitudeDelta = halfWidthMeters / (111320 * Math.cos(center.latitude * Math.PI / 180));
const latitudeDelta = halfDepthMeters / 110540;
const envelope = {
  xmin: center.longitude - longitudeDelta,
  ymin: center.latitude - latitudeDelta,
  xmax: center.longitude + longitudeDelta,
  ymax: center.latitude + latitudeDelta,
  spatialReference: { wkid: 4326 }
};
const pageSize = 2000;

async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    spatialRel: "esriSpatialRelIntersects",
    inSR: "4326",
    outSR: "4326",
    outFields: "OBJECTID,UNIQUEID,SOURCE,TYPE,BLDG_HEIGHT,FLOORS,YEAR_BUILT,BLDG_TYPE",
    returnGeometry: "true",
    orderByFields: "OBJECTID ASC",
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: "geojson"
  });
  const response = await fetch(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-GeoBuilder/1.0" },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error("ArcGIS HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("ArcGIS query failed: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("ArcGIS did not return a GeoJSON FeatureCollection");
  }
  return data;
}

try {
  const features = [];
  let offset = 0;
  let transferLimitExceeded = false;
  let lastPageCount = pageSize;
  do {
    const page = await fetchPage(offset);
    features.push(...page.features);
    transferLimitExceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    lastPageCount = page.features.length;
    offset += lastPageCount;
    if (!lastPageCount || (lastPageCount < pageSize && !transferLimitExceeded)) break;
  } while (transferLimitExceeded || lastPageCount === pageSize);

  if (!features.length) throw new Error("No building footprints found inside the South Beach query envelope");
  const collection = {
    type: "FeatureCollection",
    name: "Miami-Dade Building_Footprints 2024 — South Beach 10th Street block",
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    metadata: {
      source: endpoint,
      attribution: "Miami-Dade County Information Technology Department",
      heightField: "BLDG_HEIGHT",
      heightUnit: "feet",
      floorFallback: "FLOORS multiplied by 3.25 metres",
      queriedAt: new Date().toISOString(),
      mapOrigin: center,
      bounds: envelope,
      note: "Official 2D building polygons with BLDG_HEIGHT, FLOORS, YEAR_BUILT and BLDG_TYPE attributes. Runtime extrudes the footprints into metre-scale building massing."
    },
    features
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  console.log("[Miami GIS] " + features.length + " footprint features saved to " + path.relative(root, outputFile));
} catch (error) {
  console.warn("[Miami GIS unavailable] " + error.message);
  console.warn("[Miami GIS] the runtime will use the licensed Art Deco model fallback");
}
