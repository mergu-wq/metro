import fs from "node:fs/promises";
import path from "node:path";
import { parseMultiPatchBinaryPatches } from "./lib/multipatch.js";
import { MIAMI_MAP_ORIGIN, MIAMI_QUERY_EXTENT, MIAMI_WEB_MERCATOR_ENVELOPE } from "./lib/miami-extent.mjs";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-lod2-buildings.geojson");
const endpoint = "https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1/query";
const mapOrigin = MIAMI_MAP_ORIGIN;
const envelope = { ...MIAMI_WEB_MERCATOR_ENVELOPE, spatialReference: { wkid: 102100 } };
const pageSize = 500;

function visitCoordinates(value, callback) {
  if (!Array.isArray(value)) return;
  if (value.length>=3 && value.slice(0,3).every((part)=>typeof part==="number"&&Number.isFinite(part))) {
    callback(value); return;
  }
  for (const child of value) visitCoordinates(child,callback);
}
function geometryHeightRange(geometry) {
  let min=Infinity,max=-Infinity,count=0;
  visitCoordinates(geometry?.coordinates,(coordinate)=>{
    min=Math.min(min,coordinate[2]);max=Math.max(max,coordinate[2]);count++;
  });
  return {count,range:count?max-min:0};
}
async function fetchPage(offset) {
  const params = new URLSearchParams({
    where:"1=1",geometry:JSON.stringify(envelope),
    geometryType:"esriGeometryEnvelope",spatialRel:"esriSpatialRelIntersects",
    inSR:"102100",outSR:"102100",
    outFields:"OBJECTID,UNIQUEID,SOURCE,TYPE,YEARUPDATE,HEIGHT,Indudate_Year",
    returnGeometry:"true",returnZ:"true",returnM:"false",
    multipatchOption:"stripMaterials",
    orderByFields:"OBJECTID ASC",resultOffset:String(offset),
    resultRecordCount:String(pageSize),f:"json"
  });
  const response=await fetch(endpoint+"?"+params.toString(),{
    headers:{"user-agent":"MIAMI-After-Hours-LOD2-Builder/1.2"},
    signal:AbortSignal.timeout(45000)
  });
  if(!response.ok) throw new Error("ArcGIS MultiPatch HTTP "+response.status);
  const data=await response.json();
  if(data.error) throw new Error("ArcGIS MultiPatch query: "+JSON.stringify(data.error));
  if(!Array.isArray(data.features)) throw new Error("ArcGIS JSON response does not contain a features array");
  return data;
}

const converted=[];
let offset=0,lastPageCount=pageSize,exceeded=false,pageCount=0;
try {
  do {
    const page=await fetchPage(offset);
    if(page.features.length) {
      const first=page.features[0];
      console.log("[Miami LOD2 raw] geometryType="+page.geometryType+
        "; hasZ="+page.hasZ+
        "; geometry keys="+JSON.stringify(Object.keys(first.geometry||{}))+
        "; sample geometry="+JSON.stringify(first.geometry||{}).slice(0,700));
    }
    for (const raw of page.features) {
      if (!raw.geometry?.binaryPatches) {
        console.warn("[Miami LOD2] feature " + raw.attributes?.OBJECTID + " did not contain binaryPatches");
        continue;
      }
      const decoded = parseMultiPatchBinaryPatches(raw.geometry.binaryPatches);
      const attributes = raw.attributes || raw.properties || {};
      console.log("[Miami LOD2 binary] id=" + (attributes.OBJECTID ?? "n/a") +
        "; parts=" + decoded.numParts + "; points=" + decoded.numPoints +
        "; z=" + decoded.zMin + "…" + decoded.zMax +
        "; patch types=" + JSON.stringify(decoded.partTypeCounts) +
        "; triangles=" + decoded.triangleCount + "; buffer bytes=" + decoded.bufferLength);
      converted.push({
        type: "Feature",
        properties: attributes,
        geometry: decoded.geometry
      });
    }
    exceeded=Boolean(page.exceededTransferLimit);
    lastPageCount=page.features.length;offset+=lastPageCount;pageCount++;
    if(!lastPageCount||(lastPageCount<pageSize&&!exceeded)) break;
    if(pageCount>=8) throw new Error("LOD2 query exceeded the 4,000-feature safety limit");
  } while(exceeded||lastPageCount===pageSize);

  const usable=converted.filter((feature)=>{
    const range=geometryHeightRange(feature.geometry);
    return range.count>=9&&range.range>=2.5&&range.range<=250;
  });
  const collection={
    type:"FeatureCollection",
    name:"Miami-Dade Miami Beach LOD2 MultiPatch — expanded South Beach district",
    metadata:{
      source:endpoint,attribution:"Miami-Dade County Information Technology Department",
      geometryType:"Native ArcGIS MultiPatch rings / triangle strips / fans converted to GeoJSON MultiPolygon",
      sourceDescription:"County 2015 LOD2 building models; roof forms include eaves, gables and slopes.",
      sourceFlags:{L:"LiDAR",P:"Miami-Dade planimetric"},
      horizontalReference:"EPSG:3857 Web Mercator metres (native service coordinates)",
      verticalHandling:"Z values are retained from native MultiPatch JSON; relative building Z range is compared with HEIGHT attributes.",
      queriedAt:new Date().toISOString(),mapOrigin,queryExtent:MIAMI_QUERY_EXTENT,querySpatialReference:"102100 Web Mercator metres",
      bounds:envelope,returnedFeatureCount:converted.length,usableZFeatureCount:usable.length
    },
    features:usable
  };
  await fs.mkdir(outputDir,{recursive:true});
  await fs.writeFile(outputFile,JSON.stringify(collection));
  console.log("[Miami LOD2] "+usable.length+" usable Z-enabled buildings converted from "+converted.length+" raw MultiPatch features.");
  if(!usable.length) throw new Error("No Z-bearing MultiPatch surfaces could be extracted. Raw features="+converted.length);
} catch(error) {
  console.warn("[Miami LOD2 unavailable] "+error.message);
  await fs.mkdir(outputDir,{recursive:true});
  await fs.writeFile(outputFile,JSON.stringify({
    type:"FeatureCollection",name:"Miami-Dade LOD2 — unavailable",
    metadata:{source:endpoint,mapOrigin,bounds:envelope,error:error.message},
    features:converted
  }));
}
