import fs from "node:fs/promises";
import path from "node:path";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-lod2-buildings.geojson");
const endpoint = "https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1/query";
const mapOrigin = { longitude: -80.13053, latitude: 25.78050 };
const envelope = {"xmin":-8920195.79659513,"ymin":2971866.2293168344,"xmax":-8919983.79659513,"ymax":2971974.2293168344,"spatialReference":{"wkid":102100}};
const pageSize = 500;

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length >= 3 && value.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) {
    callback(value); return;
  }
  for (const child of value) visitCoordinates(child, callback);
}
function geometryHeightRange(geometry) {
  let min = Infinity, max = -Infinity, count = 0;
  visitCoordinates(geometry?.coordinates, (coordinate) => {
    min = Math.min(min, coordinate[2]); max = Math.max(max, coordinate[2]); count++;
  });
  return { count, range: count ? max - min : 0 };
}
async function fetchPage(offset) {
  const params = new URLSearchParams({
    where: "1=1", geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope", spatialRel: "esriSpatialRelIntersects",
    inSR: "102100", outSR: "4326",
    outFields: "OBJECTID,UNIQUEID,SOURCE,TYPE,YEARUPDATE,HEIGHT,Indudate_Year",
    returnGeometry: "true", returnZ: "true", returnM: "false", multipatchOption: "stripMaterials",
    orderByFields: "OBJECTID ASC", resultOffset: String(offset),
    resultRecordCount: String(pageSize), f: "geojson"
  });
  const response = await fetch(endpoint + "?" + params.toString(), {
    headers: { "user-agent": "MIAMI-After-Hours-LOD2-Builder/1.1" },
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error("ArcGIS LOD2 HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error("ArcGIS LOD2 query: " + JSON.stringify(data.error));
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
    throw new Error("LOD2 service did not return GeoJSON FeatureCollection");
  }
  return data;
}
const rawFeatures = [];
let offset = 0, lastPageCount = pageSize, exceeded = false, pageCount = 0;
try {
  do {
    const page = await fetchPage(offset);
    if (page.features.length) {
      rawFeatures.push(...page.features);
      const firstGeometry = page.features[0]?.geometry;
      let sampleCoordinate = null;
      const findSample = (value) => {
        if (!Array.isArray(value) || sampleCoordinate) return;
        if (value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
          sampleCoordinate = value.slice(0, 4);
          return;
        }
        for (const child of value) findSample(child);
      };
      findSample(firstGeometry?.coordinates);
      console.log("[Miami LOD2] page " + offset + ": " + page.features.length +
        " features; geometry=" + (firstGeometry?.type || "none") +
        "; sample coordinate=" + JSON.stringify(sampleCoordinate) +
        "; feature attributes=" + JSON.stringify(page.features[0]?.properties || page.features[0]?.attributes || {}));
    }
    exceeded = Boolean(page.properties?.exceededTransferLimit || page.exceededTransferLimit);
    lastPageCount = page.features.length; offset += lastPageCount; pageCount++;
    if (!lastPageCount || (lastPageCount < pageSize && !exceeded)) break;
    if (pageCount >= 8) throw new Error("LOD2 query exceeded the 4,000-feature safety limit");
  } while (exceeded || lastPageCount === pageSize);

  const usable = rawFeatures.filter((feature) => {
    const range = geometryHeightRange(feature.geometry);
    return range.count >= 9 && range.range >= 2.5 && range.range <= 250;
  });
  const collection = {
    type: "FeatureCollection",
    name: "Miami-Dade Miami Beach LOD2 MultiPatch — South Beach 10th Street block",
    metadata: {
      source: endpoint, attribution: "Miami-Dade County Information Technology Department",
      sourceDescription: "County 2015 LOD2 models; roof forms include eaves, gables and slopes.",
      sourceFlags: { L: "LiDAR", P: "Miami-Dade planimetric" },
      horizontalReference: "GeoJSON lon/lat converted from native Web Mercator (EPSG:3857)",
      verticalHandling: "Z-relative height ranges are interpreted in metres after checking the source layer's metre-based spatial reference.",
      queriedAt: new Date().toISOString(), mapOrigin, querySpatialReference: "102100 Web Mercator metres",
      bounds: envelope, returnedFeatureCount: rawFeatures.length,
      usableZFeatureCount: usable.length, sampleGeometryType: rawFeatures[0]?.geometry?.type || null,
      note: "County LOD2 building shells, not a fully textured photogrammetric city mesh."
    },
    features: usable
  };
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(collection));
  const lidar = usable.filter(f => String(f.properties?.SOURCE || "").toUpperCase() === "L").length;
  const planimetric = usable.filter(f => String(f.properties?.SOURCE || "").toUpperCase() === "P").length;
  console.log("[Miami LOD2] " + usable.length + " Z-enabled buildings (" + lidar + " LiDAR / " + planimetric + " planimetric).");
  if (!usable.length) throw new Error("No Z-enabled LOD2 buildings returned. Raw features: " + rawFeatures.length);
} catch (error) {
  console.warn("[Miami LOD2 unavailable] " + error.message);
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify({
    type: "FeatureCollection", name: "Miami-Dade LOD2 — unavailable",
    metadata: { source: endpoint, mapOrigin, bounds: envelope, error: error.message },
    features: rawFeatures
  }));
}
