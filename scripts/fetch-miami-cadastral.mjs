import fs from "node:fs/promises";
import path from "node:path";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_GEOGRAPHIC_BOUNDS } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const endpointBase = "https://gis.miamibeachfl.gov/public/rest/services/gc/gc_Cadastral/MapServer";
const bbox = {
  xmin: MIAMI_GEOGRAPHIC_BOUNDS.west,
  ymin: MIAMI_GEOGRAPHIC_BOUNDS.south,
  xmax: MIAMI_GEOGRAPHIC_BOUNDS.east,
  ymax: MIAMI_GEOGRAPHIC_BOUNDS.north
};
const layers = [
  {
    id: 6,
    file: "south-beach-parcels.geojson",
    name: "City of Miami Beach cadastral parcels",
    outFields: "OBJECTID,FOLIO,DOR_DESC,DISTRICT,LOT_SIZE,YEAR_BUILT,TRUE_SITE_ADDR,TRUE_SITE_ADDR_NO_UNIT",
    attribution: "City of Miami Beach — Cadastral GIS"
  },
  {
    id: 7,
    file: "south-beach-historic-sites.geojson",
    name: "City of Miami Beach historic sites",
    outFields: "OBJECTID,HPS_number,Name,Hist_Site,Hist_Dist",
    attribution: "City of Miami Beach — Historic Sites GIS"
  },
  {
    id: 8,
    file: "south-beach-historic-districts.geojson",
    name: "City of Miami Beach historic districts",
    outFields: "OBJECTID,HPS_number,Name,Hist_Site,Hist_Dist",
    attribution: "City of Miami Beach — Historic Districts GIS"
  }
];

async function fetchLayer(layer) {
  const endpoint = endpointBase + "/" + layer.id + "/query";
  const features = [];
  let offset = 0;
  try {
    for (let pageNumber = 0; pageNumber < 5; pageNumber++) {
      const params = new URLSearchParams({
        where: "1=1",
        geometry: JSON.stringify({ ...bbox, spatialReference: { wkid: 4326 } }),
        geometryType: "esriGeometryEnvelope",
        spatialRel: "esriSpatialRelIntersects",
        inSR: "4326",
        outSR: "4326",
        outFields: layer.outFields,
        returnGeometry: "true",
        orderByFields: "OBJECTID ASC",
        resultOffset: String(offset),
        resultRecordCount: "1000",
        f: "geojson"
      });
      const response = await fetch(endpoint + "?" + params.toString(), {
        headers: { "user-agent": "MIAMI-After-Hours-UrbanData/1.0" },
        signal: AbortSignal.timeout(45000)
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      if (data.error) throw new Error(JSON.stringify(data.error));
      if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
        throw new Error("ArcGIS response was not a GeoJSON FeatureCollection");
      }
      features.push(...data.features);
      console.log("[Miami cadastral] layer " + layer.id + " page " + pageNumber +
        ": " + data.features.length + " features");
      offset += data.features.length;
      const exceeded = Boolean(data.properties?.exceededTransferLimit || data.exceededTransferLimit);
      if (!data.features.length || (data.features.length < 1000 && !exceeded)) break;
      if (pageNumber === 4) throw new Error("Layer reached the 5,000-feature safety limit");
    }
    return {
      type: "FeatureCollection",
      name: layer.name,
      crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
      metadata: {
        source: endpoint,
        provider: layer.attribution,
        attribution: layer.attribution,
        coordinateReference: "WGS84",
        bounds: bbox,
        mapOrigin: MIAMI_MAP_ORIGIN,
        queryExtent: MIAMI_QUERY_EXTENT,
        queriedAt: new Date().toISOString()
      },
      features
    };
  } catch (error) {
    console.warn("[Miami cadastral unavailable] layer " + layer.id + ": " + error.message);
    return {
      type: "FeatureCollection",
      name: layer.name + " — unavailable",
      metadata: {
        source: endpoint,
        provider: layer.attribution,
        attribution: layer.attribution,
        coordinateReference: "WGS84",
        bounds: bbox,
        error: error.message
      },
      features
    };
  }
}

await fs.mkdir(outputDir, { recursive: true });
for (const layer of layers) {
  const collection = await fetchLayer(layer);
  await fs.writeFile(path.join(outputDir, layer.file), JSON.stringify(collection));
  console.log("[Miami cadastral] saved " + collection.features.length + " features to " + layer.file);
}
