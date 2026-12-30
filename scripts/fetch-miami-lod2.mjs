import fs from "node:fs/promises";
import path from "node:path";
import { inflateSync, inflateRawSync, unzipSync } from "node:zlib";

const outputDir = path.join(process.cwd(), "assets", "geo");
const outputFile = path.join(outputDir, "south-beach-lod2-buildings.geojson");
const endpoint = "https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1/query";
const mapOrigin = { longitude: -80.13053, latitude: 25.78050 };
const envelope = {"xmin":-8920195.79659513,"ymin":2971866.2293168344,"xmax":-8919983.79659513,"ymax":2971974.2293168344,"spatialReference":{"wkid":102100}};
const pageSize = 500;

function decodeBinaryPatches(binaryPatches) {
  if (typeof binaryPatches !== "string" || !binaryPatches.length) {
    throw new Error("MultiPatch geometry has no binaryPatches payload");
  }
  const encoded = Buffer.from(binaryPatches, "base64");
  const diagnostics = [];
  for (const offset of [0, 4, 8, 12, 16, 20, 24, 28, 32]) {
    if (offset >= encoded.length) continue;
    for (const [name, decoder] of [["zlib", inflateSync], ["raw-deflate", inflateRawSync], ["zip", unzipSync]]) {
      try {
        const decoded = decoder(encoded.subarray(offset));
        const shapeType = decoded.length >= 4 ? decoded.readInt32LE(0) : -1;
        diagnostics.push({ offset, decoder: name, length: decoded.length, firstBytes: decoded.subarray(0, 24).toString("hex"), shapeType });
        if (shapeType === 31 || decoded.length > 1024) return { bytes: decoded, offset, decoder: name, diagnostics };
      } catch (error) {
        diagnostics.push({ offset, decoder: name, error: error.code || error.message });
      }
    }
  }
  throw new Error("Could not decode binaryPatches as a compressed ESRI MultiPatch record: " + JSON.stringify(diagnostics.slice(0, 18)));
}

function asPoint(value) {
  if (Array.isArray(value) && value.length >= 3 &&
      value.slice(0,3).every((part)=>typeof part==="number"&&Number.isFinite(part))) return value.slice(0,3);
  if (value && typeof value==="object" &&
      Number.isFinite(value.x)&&Number.isFinite(value.y)&&Number.isFinite(value.z)) return [value.x,value.y,value.z];
  return null;
}
function normalizePoints(part) {
  const source = Array.isArray(part) ? part : part?.points;
  if (!Array.isArray(source)) return [];
  return source.map(asPoint).filter(Boolean);
}
function closeRing(points) {
  if (points.length < 3) return null;
  const first=points[0],last=points[points.length-1];
  if (first[0]!==last[0]||first[1]!==last[1]||first[2]!==last[2]) return [...points,first];
  return points;
}
function triangleRing(a,b,c) { return closeRing([a,b,c]); }

function multiPatchToGeoJson(geometry) {
  if (!geometry || typeof geometry!=="object") return null;
  const polygons=[];
  for (const part of (geometry.rings||[])) {
    const points=normalizePoints(part);
    const ring=closeRing(points);
    if (ring) polygons.push([ring]);
  }
  const strips=geometry.triangleStrips||geometry.strips||[];
  for (const strip of strips) {
    const points=normalizePoints(strip);
    for (let i=2;i<points.length;i++) {
      const tri=i%2===0
        ? triangleRing(points[i-2],points[i-1],points[i])
        : triangleRing(points[i-1],points[i-2],points[i]);
      if (tri) polygons.push([tri]);
    }
  }
  const fans=geometry.triangleFans||geometry.fans||[];
  for (const fan of fans) {
    const points=normalizePoints(fan);
    for (let i=2;i<points.length;i++) {
      const tri=triangleRing(points[0],points[i-1],points[i]);
      if (tri) polygons.push([tri]);
    }
  }
  const triangles=geometry.triangles||[];
  for (const patch of triangles) {
    const points=normalizePoints(patch);
    for (let i=0;i+2<points.length;i+=3) {
      const tri=triangleRing(points[i],points[i+1],points[i+2]);
      if (tri) polygons.push([tri]);
    }
  }
  for (const patch of (geometry.patches||[])) {
    const type=String(patch.type||patch.patchType||"").toLowerCase();
    const points=normalizePoints(patch);
    if (type.includes("strip")||patch.type===0) {
      for (let i=2;i<points.length;i++) {
        const tri=i%2===0?triangleRing(points[i-2],points[i-1],points[i]):triangleRing(points[i-1],points[i-2],points[i]);
        if (tri) polygons.push([tri]);
      }
    } else if (type.includes("fan")||patch.type===1) {
      for (let i=2;i<points.length;i++) {
        const tri=triangleRing(points[0],points[i-1],points[i]);
        if (tri) polygons.push([tri]);
      }
    } else {
      const ring=closeRing(points);
      if (ring) polygons.push([ring]);
    }
  }
  return polygons.length
    ? { type:"MultiPolygon", coordinates:polygons }
    : null;
}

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
    for(const raw of page.features) {
      if (raw.geometry?.binaryPatches) {
        const decoded = decodeBinaryPatches(raw.geometry.binaryPatches);
        console.log("[Miami LOD2 binary] id=" + (raw.attributes?.OBJECTID ?? "n/a") +
          "; decode=" + decoded.decoder + "; offset=" + decoded.offset +
          "; bytes=" + decoded.bytes.length + "; prefix=" + decoded.bytes.subarray(0, 160).toString("hex") +
          "; shapeTypeOffsets=" + JSON.stringify((() => { const found=[]; for(let i=0;i+4<=decoded.bytes.length;i++) if(decoded.bytes.readInt32LE(i)===31) found.push(i); return found.slice(0,24); })()));
      } else {
        console.log("[Miami LOD2 binary] geometry has no binaryPatches key: " + JSON.stringify(Object.keys(raw.geometry || {})));
      }
      const geometry=multiPatchToGeoJson(raw.geometry);
      if(geometry) converted.push({ type:"Feature", properties:raw.attributes||raw.properties||{}, geometry });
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
    name:"Miami-Dade Miami Beach LOD2 MultiPatch — South Beach 10th Street block",
    metadata:{
      source:endpoint,attribution:"Miami-Dade County Information Technology Department",
      geometryType:"Native ArcGIS MultiPatch rings / triangle strips / fans converted to GeoJSON MultiPolygon",
      sourceDescription:"County 2015 LOD2 building models; roof forms include eaves, gables and slopes.",
      sourceFlags:{L:"LiDAR",P:"Miami-Dade planimetric"},
      horizontalReference:"EPSG:3857 Web Mercator metres (native service coordinates)",
      verticalHandling:"Z values are retained from native MultiPatch JSON; relative building Z range is compared with HEIGHT attributes.",
      queriedAt:new Date().toISOString(),mapOrigin,querySpatialReference:"102100 Web Mercator metres",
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
