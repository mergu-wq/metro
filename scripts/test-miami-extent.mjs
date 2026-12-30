import assert from "node:assert/strict";
import {
  MIAMI_GEOGRAPHIC_BOUNDS, MIAMI_MAP_ORIGIN,
  MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE
} from "./lib/miami-extent.mjs";

const radius = 6378137, radians = Math.PI / 180;
const toX = (longitude) => radius * longitude * radians;
const toY = (latitude) => radius * Math.log(Math.tan(Math.PI / 4 + latitude * radians / 2));
const near = (actual, expected, tolerance = 1e-7) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " differs from " + expected);

assert.equal(MIAMI_QUERY_EXTENT.projectedWidthMeters, 900);
assert.equal(MIAMI_QUERY_EXTENT.projectedHeightMeters, 700);
assert.ok(MIAMI_QUERY_EXTENT.approximateGroundWidthMeters > 800);
assert.ok(MIAMI_QUERY_EXTENT.approximateGroundHeightMeters > 620);
near(toX(MIAMI_GEOGRAPHIC_BOUNDS.west), MIAMI_WEB_MERCATOR_ENVELOPE.xmin);
near(toX(MIAMI_GEOGRAPHIC_BOUNDS.east), MIAMI_WEB_MERCATOR_ENVELOPE.xmax);
near(toY(MIAMI_GEOGRAPHIC_BOUNDS.south), MIAMI_WEB_MERCATOR_ENVELOPE.ymin);
near(toY(MIAMI_GEOGRAPHIC_BOUNDS.north), MIAMI_WEB_MERCATOR_ENVELOPE.ymax);
assert.ok(MIAMI_GEOGRAPHIC_BOUNDS.west < MIAMI_MAP_ORIGIN.longitude);
assert.ok(MIAMI_GEOGRAPHIC_BOUNDS.east > MIAMI_MAP_ORIGIN.longitude);
assert.ok(MIAMI_GEOGRAPHIC_BOUNDS.south < MIAMI_MAP_ORIGIN.latitude);
assert.ok(MIAMI_GEOGRAPHIC_BOUNDS.north > MIAMI_MAP_ORIGIN.latitude);

console.log("[Miami extent tests] shared 900×700 m projected window and WGS84 bounds are aligned.");
