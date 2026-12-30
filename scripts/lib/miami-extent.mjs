const EARTH_RADIUS = 6378137;
const RADIANS = Math.PI / 180;

export const MIAMI_MAP_ORIGIN = Object.freeze({
  longitude: -80.13053,
  latitude: 25.78050
});

export const MIAMI_QUERY_EXTENT = Object.freeze({
  projectedWidthMeters: 900,
  projectedHeightMeters: 700,
  approximateGroundWidthMeters: 810,
  approximateGroundHeightMeters: 630,
  description: "900 m × 700 m Web Mercator window around 10th Street and Ocean Drive"
});

function longitudeToMercator(longitude) {
  return EARTH_RADIUS * longitude * RADIANS;
}
function latitudeToMercator(latitude) {
  const bounded = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  return EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + bounded * RADIANS / 2));
}
function mercatorToLongitude(x) {
  return x / EARTH_RADIUS / RADIANS;
}
function mercatorToLatitude(y) {
  return (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) / RADIANS;
}

const centerX = longitudeToMercator(MIAMI_MAP_ORIGIN.longitude);
const centerY = latitudeToMercator(MIAMI_MAP_ORIGIN.latitude);

export const MIAMI_WEB_MERCATOR_ENVELOPE = Object.freeze({
  xmin: centerX - MIAMI_QUERY_EXTENT.projectedWidthMeters / 2,
  ymin: centerY - MIAMI_QUERY_EXTENT.projectedHeightMeters / 2,
  xmax: centerX + MIAMI_QUERY_EXTENT.projectedWidthMeters / 2,
  ymax: centerY + MIAMI_QUERY_EXTENT.projectedHeightMeters / 2
});

export const MIAMI_GEOGRAPHIC_BOUNDS = Object.freeze({
  west: mercatorToLongitude(MIAMI_WEB_MERCATOR_ENVELOPE.xmin),
  south: mercatorToLatitude(MIAMI_WEB_MERCATOR_ENVELOPE.ymin),
  east: mercatorToLongitude(MIAMI_WEB_MERCATOR_ENVELOPE.xmax),
  north: mercatorToLatitude(MIAMI_WEB_MERCATOR_ENVELOPE.ymax)
});
