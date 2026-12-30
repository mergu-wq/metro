import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outputDir = path.join(root, "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-lod2-buildings.geojson");
const endpoint = "https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1/query";

// The county's public MultiPatch service covers Miami Beach. The game block is
// 10th Street & Ocean Drive; this envelope is approximately 212m × 108m.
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
const pageSize = 500;

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value);
    return;
  }
  for (const child of value) visitCoordinates(child, callback);
}

function geometryHeightRange(geometry) {
  let min = Infinity, max = -Infinity, count = 0;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    const z = coordinate[2];
    if (!Number.isFinite(z)) return;
    min = Math.min(min, z);
    max = Math.max(max, z);
    count++;
  });
  return { count, min, max, range: count ? max - min : 0 };
}

async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    spatialRel: "esriSpatialRelIntersects",
    inSR: "4326",
    outSR: "4326",
    outFields: "OBJECTID,UNIQUEID,SOURCE,TYPE,YEARUPDATE,HEIGHT,Indudate_Year",
    returnGeometry: "true",
    returnZ: "true",
    returnM: "false",
    orderByFields: "OBJECTID ASC",
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: "geojson"
  });
  const response = await fetch(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-LOD2-Builder/1.0" },
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error("ArcGIS LOD2 HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("ArcGIS LOD2 query failed: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("ArcGIS LOD2 service did not return a GeoJSON FeatureCollection");
  }
  return data;
}

try {
  const features = [];
  let offset = 0;
  let transferLimitExceeded = false;
  let lastPageCount = pageSize;
  let pageCount = 0;
  do {
    const page = await fetchPage(offset);
    features.push(...page.features);
    transferLimitExceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    lastPageCount = page.features.length;
    offset += lastPageCount;
    pageCount++;
    if (!lastPageCount || (lastPageCount < pageSize && !transferLimitExceeded)) break;
    if (pageCount >= 8) throw new Error("LOD2 query exceeded the 4,000-feature safety limit");
  } while (transferLimitExceeded || lastPageCount === pageSize);

  const usable = features.filter((feature) => {
    const range = geometryHeightRange(feature.geometry);
    return range.count >= 9 && range.range >= 2.5 && range.range <= 250;
  });
  if (!usable.length) throw new Error("No usable Z-enabled MultiPatch buildings returned for the South Beach query");

  const collection = {
    type: "FeatureCollection",
    name: "Miami-Dade Miami Beach LOD2 MultiPatch — South Beach 10th Street block",
    metadata: {
      source: endpoint,
      attribution: "Miami-Dade County Information Technology Department",
      geometryType: "esriGeometryMultiPatch converted by ArcGIS to GeoJSON Polygon / MultiPolygon",
      sourceDescription: "County 2015 LOD2 building models; roof forms include eaves, gables and slopes.",
      sourceFlags: { SOURCE: { L: "LiDAR", P: "Miami-Dade planimetric" }, Bld_type: { S: "Small buildings", L: "Large buildings" } },
      horizontalReference: "WGS 84 geographic coordinates (request outSR=4326)",
      verticalHandling: "The original layer is HasZ=true and its source spatial reference reports metres. Runtime subtracts each feature's minimum Z and treats the relative Z range as metres.",
      queriedAt: new Date().toISOString(),
      mapOrigin: center,
      bounds: envelope,
      returnedFeatureCount: features.length,
      usableZFeatureCount: usable.length,
      note: "These are county LOD2 MultiPatch building models, not a photogrammetric textured city mesh. SOURCE=L denotes LiDAR-derived input; SOURCE=P denotes planimetric input."
    },
    type: "FeatureCollection",
    features: usable
  };

  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  const lidar = usable.filter((feature) => String(feature.properties?.SOURCE || "").toUpperCase() === "L").length;
  const planimetric = usable.filter((feature) => String(feature.properties?.SOURCE || "").toUpperCase() === "P").length;
  console.log("[Miami LOD2] " + usable.length + " Z-enabled buildings saved (" + lidar + " LiDAR / " + planimetric + " planimetric).");
} catch (error) {
  console.warn("[Miami LOD2 unavailable] " + error.message);
  console.warn("[Miami LOD2] runtime will use 2024 footprint massing if the MultiPatch service is unavailable");
}
