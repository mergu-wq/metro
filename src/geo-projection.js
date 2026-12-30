const EARTH_RADIUS_METRES = 6378137;
const DEGREES_TO_RADIANS = Math.PI / 180;
const WEB_MERCATOR_MAX_LATITUDE = 85.0511287798066;

export const MIAMI_MAP_ORIGIN = Object.freeze({
  longitude: -80.13053,
  latitude: 25.78050
});

const originLongitudeRadians = MIAMI_MAP_ORIGIN.longitude * DEGREES_TO_RADIANS;
const originLatitudeRadians = MIAMI_MAP_ORIGIN.latitude * DEGREES_TO_RADIANS;
export const MIAMI_MAP_ORIGIN_3857 = Object.freeze({
  x: EARTH_RADIUS_METRES * originLongitudeRadians,
  y: EARTH_RADIUS_METRES * Math.log(Math.tan(Math.PI * 0.25 + originLatitudeRadians * 0.5))
});

// Web Mercator uses a local scale factor of sec(latitude). Multiply projected
// metres by cos(latitude) to obtain ground metres that align with street/footprint
// geometry used by the game.
export const MIAMI_MERCATOR_TO_GROUND_SCALE = Math.cos(originLatitudeRadians);

export function webMercatorToLocalGround(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError("Web Mercator coordinates must be finite numbers");
  }
  return {
    x: (x - MIAMI_MAP_ORIGIN_3857.x) * MIAMI_MERCATOR_TO_GROUND_SCALE,
    northing: (y - MIAMI_MAP_ORIGIN_3857.y) * MIAMI_MERCATOR_TO_GROUND_SCALE
  };
}

export function longitudeLatitudeToLocalGround(longitude, latitude) {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    throw new TypeError("Longitude and latitude must be finite numbers");
  }
  const safeLatitude = Math.max(
    -WEB_MERCATOR_MAX_LATITUDE,
    Math.min(WEB_MERCATOR_MAX_LATITUDE, latitude)
  );
  const longitudeRadians = longitude * DEGREES_TO_RADIANS;
  const latitudeRadians = safeLatitude * DEGREES_TO_RADIANS;
  const x = EARTH_RADIUS_METRES * longitudeRadians;
  const y = EARTH_RADIUS_METRES * Math.log(Math.tan(Math.PI * 0.25 + latitudeRadians * 0.5));
  return webMercatorToLocalGround(x, y);
}
