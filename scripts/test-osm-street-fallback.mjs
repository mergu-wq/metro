import assert from "node:assert/strict";
import { buildOsmStreetFallback } from "../scripts/lib/osm-street-fallback.mjs";

const source = {
  type: "FeatureCollection",
  metadata: { queryExtent: { width: 900 }, bounds: { west: -80.14 }, queriedAt: "2026-12-30T00:00:00Z" },
  features: [
    { type: "Feature", id: "way/1", properties: { highway: "residential", name: "Ocean Drive", osm_type: "way", osm_id: 1 }, geometry: { type: "LineString", coordinates: [[-80.13, 25.77], [-80.131, 25.771]] } },
    { type: "Feature", id: "way/2", properties: { highway: "primary", name: "Collins Avenue" }, geometry: { type: "LineString", coordinates: [[-80.13, 25.77], [-80.132, 25.772]] } },
    { type: "Feature", id: "way/3", properties: { highway: "service", ref: "12th St" }, geometry: { type: "MultiLineString", coordinates: [[[-80.13, 25.77], [-80.131, 25.771]]] } },
    { type: "Feature", id: "way/4", properties: { highway: "footway", name: "Park path" }, geometry: { type: "LineString", coordinates: [[-80.13, 25.77], [-80.131, 25.771]] } },
    { type: "Feature", id: "way/5", properties: { highway: "residential", name: "Closed invalid" }, geometry: { type: "Polygon", coordinates: [[[-80.13, 25.77], [-80.131, 25.771], [-80.13, 25.77]]] } },
    { type: "Feature", id: "way/6", properties: { highway: "residential", name: "Bad coordinates" }, geometry: { type: "LineString", coordinates: [[181, 25.77], [-80.131, 25.771]] } },
    { type: "Feature", id: "way/7", properties: { highway: "building", name: "Hotel" }, geometry: { type: "LineString", coordinates: [[-80.13, 25.77], [-80.131, 25.771]] } }
  ]
};

const fallback = buildOsmStreetFallback(source);
assert.equal(fallback.type, "FeatureCollection");
assert.equal(fallback.features.length, 3);
assert.equal(fallback.metadata.fallbackSource, "OpenStreetMap");
assert.equal(fallback.metadata.provider, "OpenStreetMap contributors");
assert.match(fallback.metadata.sourceLayer, /Miami-Dade streets service was unavailable/);
assert.equal(fallback.features[0].properties.SNAME, "OCEAN DRIVE");
assert.equal(fallback.features[1].properties.ST_NAME, "COLLINS AVENUE");
assert.equal(fallback.features[2].properties.SNAME, "12TH ST");
assert.equal(fallback.features[0].properties.CLASS, "OSM_RESIDENTIAL");
assert.match(fallback.metadata.widthHandling, /no pavement-edge survey/);
assert.equal(buildOsmStreetFallback({ type: "FeatureCollection", features: [] }).features.length, 0);

assert.throws(() => buildOsmStreetFallback({ type: "Feature", features: [] }), /GeoJSON FeatureCollection/);
console.log("[OSM street fallback] valid named roads, allowed road classes, WGS84 geometry and explicit source attribution passed.");
