import fs from "node:fs/promises";
import path from "node:path";
import { longitudeLatitudeToLocalGround } from "../src/geo-projection.js";
import {
  cleanStreetPath,
  createPavementEdgeIndex,
  samplePavementEdgeWidths
} from "../src/street-network.js";

const dataDir = path.join(process.cwd(), "assets", "geo");
const edgeCollection = JSON.parse(await fs.readFile(path.join(dataDir, "south-beach-pavement-edges.geojson"), "utf8"));
const streetCollection = JSON.parse(await fs.readFile(path.join(dataDir, "south-beach-streets.geojson"), "utf8"));

function featureLines(feature) {
  const geometry = feature?.geometry;
  if (geometry?.type === "LineString") return [geometry.coordinates];
  if (geometry?.type === "MultiLineString") return geometry.coordinates;
  return [];
}

function localPath(line) {
  return cleanStreetPath((line || []).map((coordinate) => {
    const local = longitudeLatitudeToLocalGround(Number(coordinate[0]), Number(coordinate[1]));
    return { x: local.x, z: -local.northing };
  }));
}

const edgePaths = [];
for (const feature of edgeCollection.features || []) {
  for (const line of featureLines(feature)) {
    const points = localPath(line);
    if (points.length >= 2) edgePaths.push(points);
  }
}
const streetPaths = [];
for (const feature of streetCollection.features || []) {
  for (const line of featureLines(feature)) {
    const points = localPath(line);
    if (points.length >= 2) {
      streetPaths.push({
        name: String(feature.properties?.SNAME || feature.properties?.ST_NAME || feature.properties?.name || "unnamed"),
        points
      });
    }
  }
}

if (!edgePaths.length) {
  const isOsmFallback = streetCollection.metadata?.fallbackSource === "OpenStreetMap";
  console.warn("[pavement-edge audit] no county pavement-edge features; " +
    (isOsmFallback ? "OSM fallback streets" : "all streets") +
    " will use conservative centreline width estimates.");
} else {
  const index = createPavementEdgeIndex(edgePaths, { cellSize: 32, searchRadius: 24 });
  const matched = [];
  let vertices = 0, matchedVertices = 0, bilateralVertices = 0;
  for (const street of streetPaths) {
    const result = samplePavementEdgeWidths(street.points, index, 5.0);
    vertices += street.points.length;
    matchedVertices += result.matchedPoints;
    bilateralVertices += result.bilateralSamples;
    if (result.matchRatio >= 0.35 && result.bilateralSamples >= 1) {
      matched.push({
        name: street.name,
        matchRatio: Number(result.matchRatio.toFixed(2)),
        bilateralSamples: result.bilateralSamples
      });
    }
  }
  console.log("[pavement-edge audit] " + edgePaths.length + " edge paths / " + index.segmentCount +
    " indexed segments; " + streetPaths.length + " centreline paths.");
  console.log("[pavement-edge audit] " + matched.length + " / " + streetPaths.length +
    " roads have sufficient matches; " + matchedVertices + " / " + vertices +
    " centreline samples match at least one side; " + bilateralVertices + " samples match both sides.");
  console.log("[pavement-edge audit] mapped roads: " + matched.map((item) =>
    item.name + " (" + Math.round(item.matchRatio * 100) + "%, " + item.bilateralSamples + " bilateral)"
  ).join("; "));
  if (matched.length === 0) {
    throw new Error("Pavement outlines were downloaded but did not match any county street centreline; do not publish unused edge data.");
  }
}
