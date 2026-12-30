import assert from "node:assert/strict";
import {
  MIAMI_MAP_ORIGIN,
  MIAMI_MAP_ORIGIN_3857,
  MIAMI_MERCATOR_TO_GROUND_SCALE,
  longitudeLatitudeToLocalGround,
  webMercatorToLocalGround
} from "../src/geo-projection.js";

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    "expected " + actual + " to be within " + tolerance + " of " + expected
  );
}

const originFromLonLat = longitudeLatitudeToLocalGround(
  MIAMI_MAP_ORIGIN.longitude,
  MIAMI_MAP_ORIGIN.latitude
);
near(originFromLonLat.x, 0);
near(originFromLonLat.northing, 0);

const originFromMercator = webMercatorToLocalGround(
  MIAMI_MAP_ORIGIN_3857.x,
  MIAMI_MAP_ORIGIN_3857.y
);
near(originFromMercator.x, 0);
near(originFromMercator.northing, 0);

// A projected 1/scale metre is one metre on the ground in either direction.
const east = webMercatorToLocalGround(
  MIAMI_MAP_ORIGIN_3857.x + 1 / MIAMI_MERCATOR_TO_GROUND_SCALE,
  MIAMI_MAP_ORIGIN_3857.y
);
near(east.x, 1);
near(east.northing, 0);

const north = webMercatorToLocalGround(
  MIAMI_MAP_ORIGIN_3857.x,
  MIAMI_MAP_ORIGIN_3857.y + 12.5 / MIAMI_MERCATOR_TO_GROUND_SCALE
);
near(north.x, 0);
near(north.northing, 12.5);

// WGS84 points and the equivalent Web Mercator points must land in the same
// local metre space. This is the core alignment invariant for the 2D and 3D GIS.
const testLongitude = MIAMI_MAP_ORIGIN.longitude + 0.00045;
const testLatitude = MIAMI_MAP_ORIGIN.latitude + 0.00031;
const wgs84 = longitudeLatitudeToLocalGround(testLongitude, testLatitude);
const longitudeRadians = testLongitude * Math.PI / 180;
const latitudeRadians = testLatitude * Math.PI / 180;
const mercator = webMercatorToLocalGround(
  6378137 * longitudeRadians,
  6378137 * Math.log(Math.tan(Math.PI / 4 + latitudeRadians / 2))
);
near(wgs84.x, mercator.x);
near(wgs84.northing, mercator.northing);

console.log("[Miami projection test] origin, ground-scale correction and 2D/3D coordinate alignment passed.");
