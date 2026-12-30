const STREET_HIGHWAYS = new Set([
  "motorway", "trunk", "primary", "secondary", "tertiary",
  "residential", "unclassified", "living_street", "service"
]);

function validLine(geometry) {
  if (!geometry || !["LineString", "MultiLineString"].includes(geometry.type)) return false;
  const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
  return Array.isArray(lines) && lines.some((line) =>
    Array.isArray(line) && line.length >= 2 && line.every((coordinate) =>
      Array.isArray(coordinate) &&
      Number.isFinite(Number(coordinate[0])) &&
      Number.isFinite(Number(coordinate[1])) &&
      Math.abs(Number(coordinate[0])) <= 180 &&
      Math.abs(Number(coordinate[1])) <= 90
    )
  );
}

export function buildOsmStreetFallback(osmCollection) {
  if (osmCollection?.type !== "FeatureCollection" || !Array.isArray(osmCollection.features)) {
    throw new Error("OSM urban context is not a GeoJSON FeatureCollection");
  }

  const features = [];
  for (const source of osmCollection.features) {
    const properties = source?.properties || {};
    const highway = String(properties.highway || "").trim().toLowerCase();
    if (!STREET_HIGHWAYS.has(highway) || !validLine(source.geometry)) continue;

    const streetName = String(properties.name || properties.ref || "").trim();
    features.push({
      type: "Feature",
      id: source.id || (properties.osm_type && properties.osm_id
        ? properties.osm_type + "/" + properties.osm_id
        : undefined),
      properties: {
        ...properties,
        SNAME: streetName.toUpperCase(),
        ST_NAME: streetName.toUpperCase(),
        CLASS: "OSM_" + highway.toUpperCase(),
        streetSource: "OpenStreetMap fallback"
      },
      geometry: source.geometry
    });
  }

  return {
    type: "FeatureCollection",
    name: "OpenStreetMap South Beach street centerlines — fallback only",
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    metadata: {
      source: "https://www.openstreetmap.org/",
      provider: "OpenStreetMap contributors",
      attribution: "© OpenStreetMap contributors",
      license: "Open Database License (ODbL)",
      sourceLayer: "OpenStreetMap highway ways — fallback because Miami-Dade streets service was unavailable",
      fallbackSource: "OpenStreetMap",
      widthHandling: "Road widths use the existing conservative OSM/name-based centreline estimate; no pavement-edge survey is implied.",
      queryExtent: osmCollection.metadata?.queryExtent || null,
      bounds: osmCollection.metadata?.bounds || null,
      queriedAt: osmCollection.metadata?.queriedAt || null,
      featureCount: features.length
    },
    features
  };
}
