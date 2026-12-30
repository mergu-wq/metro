import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { enhanceModelMaterials, enhancePhotorealMaterial, setPhotorealWetness } from "./photorealism.js";
import { addGround, addStaticBuildingBox, addStaticTrimesh, createVehicleBody } from "./physics.js";
import { MIAMI_MAP_ORIGIN, longitudeLatitudeToLocalGround, webMercatorToLocalGround } from "./geo-projection.js";
import { buildStreetRibbon, cleanStreetPath, offsetStreetPath, createPavementEdgeIndex, samplePavementEdgeWidths, offsetStreetPathByWidths, buildPavementRibbon } from "./street-network.js";
import {
  stableArchitectureSeed, classifyBuildingArchitecture,
  resolveBuildingHeightMeters, createFacadeBayLayout, createFacadeDesignProfile
} from "./architecture.js";

const loader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();
const asset = (name) => new URL("../assets/models/" + name, import.meta.url).href;
const materialAsset = (name) => new URL("../assets/materials/" + name + ".jpg", import.meta.url).href;
function loadGLB(name) {
  return new Promise((resolve, reject) => loader.load(asset(name), (gltf) => resolve(gltf), undefined, reject));
}
function loadPbr(prefix, repeatX, repeatY) {
  const load = (suffix, colorSpace) => {
    const map = textureLoader.load(materialAsset(prefix + "-" + suffix));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    map.colorSpace = colorSpace || THREE.NoColorSpace;
    map.anisotropy = 8;
    return map;
  };
  return {
    color: load("color", THREE.SRGBColorSpace),
    normal: load("normal"),
    roughness: load("roughness"),
    ao: ["concrete", "pavers", "deck", "sand"].includes(prefix) ? load("ao") : null,
    metalness: prefix === "metal" ? load("metalness") : null,
    displacement: ["asphalt", "metal"].includes(prefix) ? load("displacement") : null
  };
}
function addRoadMark(scene, x, z, width, depth, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.018, depth), material);
  mesh.position.set(x, 0.014, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
function addNeon(scene, x, y, z, label) {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.1, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x101719, metalness: 0.4, roughness: 0.48 })));
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "bold 64px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = "#ff6c9b"; ctx.shadowBlur = 24; ctx.fillStyle = "#ff8bb4";
  ctx.fillText(label, 256, 64);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 0.82),
    new THREE.MeshStandardMaterial({
      map: texture, emissiveMap: texture, emissive: 0xff4f93,
      emissiveIntensity: 1.65, roughness: 0.46, metalness: 0.04,
      transparent: true, side: THREE.DoubleSide
    }));
  sign.position.z = 0.095; group.add(sign);
  group.position.set(x, y, z); scene.add(group);
  return group;
}

function normalizeModel(root, targetHeight) {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(); bounds.getSize(size);
  if (!Number.isFinite(size.y) || size.y < 0.05) throw new Error("Model has no usable height");
  root.scale.multiplyScalar(targetHeight / size.y);
  root.updateMatrixWorld(true);
  const scaled = new THREE.Box3().setFromObject(root);
  root.position.y -= scaled.min.y;
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root);
}
async function addBuilding(scene, physics, spec, name, targetHeight) {
  const gltf = await loadGLB(name);
  const root = gltf.scene;
  const bounds = normalizeModel(root, targetHeight);
  root.position.x = spec.x; root.position.z = spec.z; root.rotation.y = spec.yaw || 0;
  enhanceModelMaterials(root, "facade");
  scene.add(root);
  const size = new THREE.Vector3(); bounds.getSize(size);
  addStaticBuildingBox(physics, spec.x, spec.z, spec.width || Math.max(8, size.x * 0.9),
    spec.depth || Math.max(8, size.z * 0.9), Math.max(targetHeight, size.y), spec.yaw || 0);
  return root;
}
async function addInstancedPalms(scene, placements) {
  const gltf = await loadGLB("palm-tree.glb");
  const root = gltf.scene; root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(); bounds.getSize(size);
  const factor = 8.5 / Math.max(0.1, size.y);
  const normalize = new THREE.Matrix4().makeScale(factor, factor, factor)
    .multiply(new THREE.Matrix4().makeTranslation(0, -bounds.min.y, 0));
  const instances = [];
  root.traverse((child) => {
    if (!child.isMesh || !child.geometry || !child.material) return;
    const geometry = child.geometry.clone();
    geometry.applyMatrix4(normalize.clone().multiply(child.matrixWorld));
    const mesh = new THREE.InstancedMesh(geometry, child.material.clone(), placements.length);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    placements.forEach((p, index) => {
      dummy.position.set(p.x, 0, p.z); dummy.rotation.y = p.yaw || 0;
      dummy.scale.setScalar(p.scale || 1); dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; scene.add(mesh); instances.push(mesh);
  });
  return instances;
}
function addStreetFurniture(scene, lamps, metalMaterial) {
  const placements = [];
  for (let x = -78; x <= 82; x += 32) {
    placements.push({ x, z: -12.1, yaw: 0 });
    placements.push({ x: x + 16, z: 12.1, yaw: Math.PI });
  }
  addInstancedStreetLampBatch(scene, placements, lamps, metalMaterial);
  lamps.push(addNeon(scene, -30, 10.4, -22.5, "OCEAN"));
  lamps.push(addNeon(scene, 31, 11.4, 22.5, "MOTEL"));

  const bollardCount = 84;
  const bollards = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.82, 10),
    new THREE.MeshStandardMaterial({ color: 0x555e5b, metalness: 0.68, roughness: 0.4 }),
    bollardCount
  );
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let x = -82; x <= 82; x += 4) for (const z of [-10.2, 10.2]) {
    dummy.position.set(x, 0.41, z);
    dummy.updateMatrix();
    bollards.setMatrixAt(index++, dummy.matrix);
  }
  bollards.count = index;
  bollards.instanceMatrix.needsUpdate = true;
  bollards.castShadow = true;
  bollards.name = "Instanced Ocean Drive promenade bollards";
  scene.add(bollards);
}

function ringToPath(ring, PathClass) {
  if (!Array.isArray(ring) || ring.length < 4) return null;
  const points = ring.map((coordinate) => {
    const longitude = Number(coordinate[0]);
    const latitude = Number(coordinate[1]);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
    const local = longitudeLatitudeToLocalGround(longitude, latitude);
    return new THREE.Vector2(local.x, local.northing);
  }).filter(Boolean);
  if (points.length < 4) return null;
  const first = points[0], last = points[points.length - 1];
  if (first.distanceToSquared(last) > 0.0001) points.push(first.clone());
  const path = new PathClass();
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
  path.closePath();
  return { path, points };
}

function buildingFootprintBounds(points) {
  if (!Array.isArray(points) || points.length < 4) return null;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, -point.y);
    maxZ = Math.max(maxZ, -point.y);
  }
  if (![minX, minZ, maxX, maxZ].every(Number.isFinite)) return null;
  return { minX, minZ, maxX, maxZ };
}

function footprintOverlapRatio(a, b) {
  const width = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const depth = Math.max(0, Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ));
  const intersection = width * depth;
  const areaA = Math.max(0, a.maxX - a.minX) * Math.max(0, a.maxZ - a.minZ);
  const areaB = Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxZ - b.minZ);
  const smallerArea = Math.min(areaA, areaB);
  return smallerArea > 1 ? intersection / smallerArea : 0;
}

function isExistingLod2Footprint(candidate, lod2Bounds) {
  const candidateCenterX = (candidate.minX + candidate.maxX) * 0.5;
  const candidateCenterZ = (candidate.minZ + candidate.maxZ) * 0.5;
  for (const existing of lod2Bounds) {
    const overlap = footprintOverlapRatio(candidate, existing);
    if (overlap >= 0.62) return true;

    const existingCenterX = (existing.minX + existing.maxX) * 0.5;
    const existingCenterZ = (existing.minZ + existing.maxZ) * 0.5;
    const centerDistance = Math.hypot(candidateCenterX - existingCenterX, candidateCenterZ - existingCenterZ);
    if (overlap >= 0.28 && centerDistance <= 2.2) return true;
  }
  return false;
}

function polygonFootprintArea(points) {
  let twiceArea = 0;
  for (let i = 0; i < points.length - 1; i++) {
    twiceArea += points[i].x * points[i + 1].y - points[i + 1].x * points[i].y;
  }
  return Math.abs(twiceArea) * 0.5;
}

function buildingHeightMeters(properties, heightUnit) {
  const rawHeight = Number(properties.HEIGHT);
  if (Number.isFinite(rawHeight) && rawHeight > 0) {
    if (heightUnit === "feet") return THREE.MathUtils.clamp(rawHeight * 0.3048, 3.4, 70);
    if (heightUnit === "metres") return THREE.MathUtils.clamp(rawHeight, 3.4, 70);
  }
  // When the data comparison is inconclusive, never guess whether HEIGHT is feet or metres.
  return 8.5;
}

function buildingFacadeColor(properties, objectId, palette) {
  const sourceType = String(properties.TYPE || "").toUpperCase();
  const updateYear = Number(properties.YEARUPDATE) || 0;
  let base = sourceType === "L" ? 1 : 0;
  if (updateYear > 0 && updateYear < 1945) base = 2;
  else if (sourceType === "S") base = 3;
  else if (sourceType === "L") base = 4;
  const color = new THREE.Color(palette[base]);
  color.offsetHSL(0, ((Math.abs(objectId) % 3) - 1) * 0.012, ((Math.abs(objectId) % 5) - 2) * 0.012);
  return color;
}

function collectGeoJsonPositions(value, output = []) {
  if (!Array.isArray(value)) return output;
  if (value.length >= 3 &&
      typeof value[0] === "number" && Number.isFinite(value[0]) &&
      typeof value[1] === "number" && Number.isFinite(value[1]) &&
      typeof value[2] === "number" && Number.isFinite(value[2])) {
    output.push(value);
    return output;
  }
  for (const child of value) collectGeoJsonPositions(child, output);
  return output;
}
function localLod2Point(coordinate, minElevation) {
  // Native MultiPatch binary geometry is in EPSG:3857 metres. Convert projected
  // metres to ground metres so this mesh matches roads and WGS84 footprint polygons.
  const local = webMercatorToLocalGround(coordinate[0], coordinate[1]);
  return new THREE.Vector3(
    local.x,
    coordinate[2] - minElevation,
    -local.northing
  );
}
function cleanLod2Ring(ring, minElevation) {
  if (!Array.isArray(ring)) return [];
  const points = [];
  for (const coordinate of ring) {
    if (!Array.isArray(coordinate) || coordinate.length < 3 ||
        !coordinate.slice(0, 3).every((part) => typeof part === "number" && Number.isFinite(part))) continue;
    const point = localLod2Point(coordinate, minElevation);
    const previous = points[points.length - 1];
    if (!previous || previous.distanceToSquared(point) > 1e-8) points.push(point);
  }
  if (points.length > 2 && points[0].distanceToSquared(points[points.length - 1]) < 1e-8) points.pop();
  return points;
}
function newellNormal(points) {
  const normal = new THREE.Vector3();
  for (let i = 0; i < points.length; i++) {
    const current = points[i], next = points[(i + 1) % points.length];
    normal.x += (current.y - next.y) * (current.z + next.z);
    normal.y += (current.z - next.z) * (current.x + next.x);
    normal.z += (current.x - next.x) * (current.y + next.y);
  }
  return normal;
}
function pointInRing2D(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    const intersects = ((a.y > y) !== (b.y > y)) &&
      (x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-12) + a.x);
    if (intersects) inside = !inside;
  }
  return inside;
}
function pushLod2DetailQuad(corners2D, planeOrigin, basisU, basisV, normal, positions, uvs, offset = 0.035) {
  const points = corners2D.map((point) =>
    planeOrigin.clone()
      .addScaledVector(basisU, point.x)
      .addScaledVector(basisV, point.y)
      .addScaledVector(normal, offset)
  );
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const index of [0, 1, 2, 0, 2, 3]) {
    const point = points[index];
    positions.push(point.x, point.y, point.z);
    uvs.push(uv[index][0], uv[index][1]);
  }
}

function pushLod2WindowReveal(left, right, bottom, top, planeOrigin, basisU, basisV,
  normal, positions, uvs, depth = 0.16, frontOffset = 0.052) {
  if (right - left < 0.12 || top - bottom < 0.12) return;
  const backOffset = -Math.max(0.12, depth);
  const at = (u, v, offset) => planeOrigin.clone()
    .addScaledVector(basisU, u)
    .addScaledVector(basisV, v)
    .addScaledVector(normal, offset);

  // Dark inner backing masks the untouched source wall only inside the aperture.
  pushLod2DetailQuad([
    new THREE.Vector2(left, bottom), new THREE.Vector2(right, bottom),
    new THREE.Vector2(right, top), new THREE.Vector2(left, top)
  ], planeOrigin, basisU, basisV, normal, positions, uvs, backOffset);

  // Four real return surfaces connect the facade plane to the recessed glazing.
  pushPrismQuad([
    at(left, bottom, frontOffset), at(left, bottom, backOffset),
    at(left, top, backOffset), at(left, top, frontOffset)
  ], positions, uvs);
  pushPrismQuad([
    at(right, bottom, backOffset), at(right, bottom, frontOffset),
    at(right, top, frontOffset), at(right, top, backOffset)
  ], positions, uvs);
  pushPrismQuad([
    at(left, top, frontOffset), at(left, top, backOffset),
    at(right, top, backOffset), at(right, top, frontOffset)
  ], positions, uvs);
  pushPrismQuad([
    at(left, bottom, backOffset), at(left, bottom, frontOffset),
    at(right, bottom, frontOffset), at(right, bottom, backOffset)
  ], positions, uvs);
}

function pushPrismQuad(points, positions, uvs) {
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const index of [0, 1, 2, 0, 2, 3]) {
    const point = points[index];
    positions.push(point.x, point.y, point.z);
    uvs.push(uv[index][0], uv[index][1]);
  }
}

function pushLod2FacadePrism(left, right, bottom, top, planeOrigin, basisU, basisV,
  normal, positions, uvs, depth = 0.32, frontOffset = 0.055) {
  if (right - left < 0.035 || top - bottom < 0.035) return;
  const at = (u, v, d) => planeOrigin.clone()
    .addScaledVector(basisU, u)
    .addScaledVector(basisV, v)
    .addScaledVector(normal, d);
  const a = at(left, bottom, frontOffset);
  const b = at(right, bottom, frontOffset);
  const c = at(right, top, frontOffset);
  const d = at(left, top, frontOffset);
  const back = frontOffset + depth;
  const e = at(left, bottom, back);
  const f = at(right, bottom, back);
  const g = at(right, top, back);
  const h = at(left, top, back);
  pushPrismQuad([a, b, c, d], positions, uvs);
  pushPrismQuad([f, e, h, g], positions, uvs);
  pushPrismQuad([d, c, g, h], positions, uvs);
  pushPrismQuad([e, f, b, a], positions, uvs);
  pushPrismQuad([e, a, d, h], positions, uvs);
  pushPrismQuad([b, f, g, c], positions, uvs);
}

function collectLonLatPositions(value, output = []) {
  if (!Array.isArray(value)) return output;
  if (value.length >= 2 &&
      typeof value[0] === "number" && Number.isFinite(value[0]) &&
      typeof value[1] === "number" && Number.isFinite(value[1])) {
    output.push(value);
    return output;
  }
  for (const child of value) collectLonLatPositions(child, output);
  return output;
}

function localGeoFeatureBounds(feature) {
  const coordinates = collectLonLatPositions(feature?.geometry?.coordinates);
  if (!coordinates.length) return null;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const coordinate of coordinates) {
    const local = longitudeLatitudeToLocalGround(Number(coordinate[0]), Number(coordinate[1]));
    const z = -local.northing;
    minX = Math.min(minX, local.x); maxX = Math.max(maxX, local.x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) return null;
  return { minX, maxX, minZ, maxZ };
}

function prepareUrbanFeatures(collection, polygonOnly = true) {
  if (collection?.type !== "FeatureCollection" || !Array.isArray(collection.features)) return [];
  return collection.features
    .filter((feature) => !polygonOnly || ["Polygon", "MultiPolygon"].includes(feature?.geometry?.type))
    .map((feature) => ({ feature, bounds: localGeoFeatureBounds(feature) }))
    .filter((entry) => entry.bounds);
}

function matchUrbanFeature(targetBounds, entries, minimumOverlap = 0.28) {
  let best = null, bestScore = 0;
  for (const entry of entries || []) {
    const overlap = footprintOverlapRatio(targetBounds, entry.bounds);
    if (overlap > bestScore) {
      bestScore = overlap;
      best = entry.feature;
    }
  }
  return bestScore >= minimumOverlap ? best : null;
}

async function loadUrbanContext() {
  const readCollection = async (file) => {
    try {
      const response = await fetch(new URL("../assets/geo/" + file, import.meta.url), { cache: "force-cache" });
      if (!response.ok) return null;
      const data = await response.json();
      return data?.type === "FeatureCollection" && Array.isArray(data.features) ? data : null;
    } catch { return null; }
  };
  const [parcels, historicSites, historicDistricts, osm] = await Promise.all([
    readCollection("south-beach-parcels.geojson"),
    readCollection("south-beach-historic-sites.geojson"),
    readCollection("south-beach-historic-districts.geojson"),
    readCollection("south-beach-osm-urban.geojson")
  ]);
  const osmFeatures = osm?.features || [];
  const context = {
    parcels: prepareUrbanFeatures(parcels),
    historicSites: prepareUrbanFeatures(historicSites),
    historicDistricts: prepareUrbanFeatures(historicDistricts),
    osmBuildings: prepareUrbanFeatures(osm).filter((entry) => {
      const tags = entry.feature.properties || {};
      return tags.building || tags.tourism || tags.shop || tags.amenity;
    }),
    osmPaths: osmFeatures.filter((feature) =>
      feature?.geometry?.type === "LineString" &&
      ["service", "footway", "pedestrian", "path", "living_street"].includes(feature.properties?.highway)
    ),
    openSpaces: osmFeatures.filter((feature) => {
      const props = feature?.properties || {};
      return ["Polygon", "MultiPolygon"].includes(feature?.geometry?.type) &&
        (props.leisure === "garden" || props.landuse === "grass" ||
         props.landuse === "meadow" || props.natural === "scrub");
    }),
    osmPoints: osmFeatures.filter((feature) => feature?.geometry?.type === "Point")
  };
  console.info("[South Beach urban context] " + context.parcels.length + " cadastral parcels, " +
    context.historicSites.length + " historic sites, " + context.historicDistricts.length +
    " historic districts, " + context.osmBuildings.length +
    " OSM building / venue outlines, " + context.osmPaths.length + " block paths, " +
    context.openSpaces.length + " planted/open-space polygons and " +
    context.osmPoints.length + " mapped venue points.");
  return context;
}

function addFacadeNameSign(scene, face, label, style = "hotel") {
  if (!face || !label) return;
  const text = String(label).trim().toUpperCase().slice(0, 28);
  if (!text) return;
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 192;
  const context = canvas.getContext("2d");
  const teal = style === "hotel" ? "#12363c" : "#243238";
  context.fillStyle = teal;
  context.fillRect(10, 10, 1004, 172);
  context.strokeStyle = style === "hotel" ? "#d8bd83" : "#b9c4bd";
  context.lineWidth = 7;
  context.strokeRect(14, 14, 996, 164);
  context.textAlign = "center"; context.textBaseline = "middle";
  context.font = "600 76px Georgia, serif";
  context.shadowColor = "#f6dfb2"; context.shadowBlur = 10;
  context.fillStyle = "#f2e4c9";
  context.fillText(text, 512, 97, 930);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const width = THREE.MathUtils.clamp(text.length * 0.27, 1.8, Math.max(1.8, Math.min(6.2, face.width * 0.7)));
  const height = 0.76;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({
      map: texture, roughness: 0.62, metalness: 0.14,
      emissive: 0x15100a, emissiveMap: texture, emissiveIntensity: 0.18,
      side: THREE.DoubleSide
    }));
  const centerU = (face.minU + face.maxU) * 0.5;
  const centerV = face.minV + Math.min(face.height * 0.34, 2.9);
  const orientation = new THREE.Matrix4().makeBasis(face.basisU, face.basisV, face.normal);
  sign.quaternion.setFromRotationMatrix(orientation);
  sign.position.copy(face.planeOrigin)
    .addScaledVector(face.basisU, centerU)
    .addScaledVector(face.basisV, centerV)
    .addScaledVector(face.normal, 0.24);
  sign.name = "Mapped South Beach hotel / historic property sign: " + text;
  scene.add(sign);
}

function addNauticalPorthole(scene, face, seed) {
  if (!face) return;
  const centerU = face.minU + face.width * (0.48 + (seed % 7) * 0.006);
  const centerV = face.minV + face.height * 0.79;
  const orientation = new THREE.Matrix4().makeBasis(face.basisU, face.basisV, face.normal);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(orientation);
  const center = face.planeOrigin.clone()
    .addScaledVector(face.basisU, centerU)
    .addScaledVector(face.basisV, centerV)
    .addScaledVector(face.normal, 0.12);
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x284c58, metalness: 0.025, roughness: 0.16, ior: 1.48,
    clearcoat: 0.96, clearcoatRoughness: 0.085, side: THREE.DoubleSide,
    envMapIntensity: 1.65
  });
  enhancePhotorealMaterial(glassMaterial, { kind: "glass", environmentIntensity: 1.65 });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.46, 32), glassMaterial);
  glass.position.copy(center); glass.quaternion.copy(quaternion);
  glass.name = "Streamline Moderne porthole glazing"; scene.add(glass);
  const rimMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb5a27e, metalness: 0.82, roughness: 0.28, clearcoat: 0.42, envMapIntensity: 1.25
  });
  enhancePhotorealMaterial(rimMaterial, { kind: "metal", environmentIntensity: 1.25 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.075, 12, 48), rimMaterial);
  rim.position.copy(center).addScaledVector(face.normal, 0.045);
  rim.quaternion.copy(quaternion); scene.add(rim);
}

function appendLod2FacadeWindows(outer2D, planeOrigin, basisU, basisV, normal,
  positions, uvs, trimPositions, trimUvs, detailContext) {
  if (Math.abs(normal.y) > 0.38 || outer2D.length < 4) return;
  const minU = Math.min(...outer2D.map((point) => point.x));
  const maxU = Math.max(...outer2D.map((point) => point.x));
  const minV = Math.min(...outer2D.map((point) => point.y));
  const maxV = Math.max(...outer2D.map((point) => point.y));
  const width = maxU - minU, height = maxV - minV;
  if (width < 4.2 || height < 3.2) return;
  const style = detailContext?.style || "streamline";
  const design = detailContext?.design || null;
  const layout = createFacadeBayLayout({
    minU, maxU, minV, maxV,
    floors: THREE.MathUtils.clamp(Math.round(height / 3.2), 1, 34),
    style, seed: detailContext?.seed || 0, design
  });
  if (!layout.windows.length) return;

  if (detailContext) {
    const area = width * height;
    if (!detailContext.signFace || area > detailContext.signFace.area) {
      detailContext.signFace = {
        area, width, height, minU, maxU, minV, maxV,
        planeOrigin: planeOrigin.clone(), basisU: basisU.clone(),
        basisV: basisV.clone(), normal: normal.clone()
      };
    }
  }

  for (const window of layout.windows) {
    const frameBounds = [
      new THREE.Vector2(window.frameLeft, window.frameBottom),
      new THREE.Vector2(window.frameRight, window.frameBottom),
      new THREE.Vector2(window.frameRight, window.frameTop),
      new THREE.Vector2(window.frameLeft, window.frameTop)
    ];
    if (!frameBounds.every((point) => pointInRing2D(point.x, point.y, outer2D))) continue;
    if (detailContext?.revealPositions) {
      pushLod2WindowReveal(
        window.left, window.right, window.bottom, window.top,
        planeOrigin, basisU, basisV, normal,
        detailContext.revealPositions, detailContext.revealUvs,
        window.revealDepth || design?.revealDepth || 0.16
      );
    }
    const glazingOffset = -(window.revealDepth || design?.revealDepth || 0.16) +
      (window.glazingInset || design?.glazingInset || 0.1);
    pushLod2DetailQuad([
      new THREE.Vector2(window.left, window.bottom), new THREE.Vector2(window.right, window.bottom),
      new THREE.Vector2(window.right, window.top), new THREE.Vector2(window.left, window.top)
    ], planeOrigin, basisU, basisV, normal, positions, uvs, glazingOffset);

    // Stable per-building window occupancy gives the night skyline depth without lighting every pane.
    const lightHash = (Math.imul((detailContext?.seed || 0) ^ (window.floor * 73856093) ^ (window.bay * 19349663), 2654435761) >>> 0) % 17;
    if (lightHash < 2 && detailContext?.litWindowPositions) {
      const insetX = Math.min(0.105, (window.right - window.left) * 0.12);
      const insetY = Math.min(0.11, (window.top - window.bottom) * 0.1);
      const litQuad = [
        new THREE.Vector2(window.left + insetX, window.bottom + insetY),
        new THREE.Vector2(window.right - insetX, window.bottom + insetY),
        new THREE.Vector2(window.right - insetX, window.top - insetY),
        new THREE.Vector2(window.left + insetX, window.top - insetY)
      ];
      const before = detailContext.litWindowPositions.length;
      pushLod2DetailQuad(litQuad, planeOrigin, basisU, basisV, normal,
        detailContext.litWindowPositions, detailContext.litWindowUvs, glazingOffset + 0.018);
      const glow = new THREE.Color(lightHash === 0 ? 0xffd49e : 0xffedc8);
      for (let vertex = 0; vertex < (detailContext.litWindowPositions.length - before) / 3; vertex++) {
        detailContext.litWindowColors.push(glow.r, glow.g, glow.b);
      }
    }

    const frameDepth = window.frameDepth || design?.frameDepth || 0.06;
    // Extruded metal jambs, head and sill replace the old paper-thin overlay frame.
    pushLod2FacadePrism(window.frameLeft, window.frameRight, window.frameBottom, window.bottom,
      planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, frameDepth);
    pushLod2FacadePrism(window.frameLeft, window.frameRight, window.top, window.frameTop,
      planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, frameDepth);
    pushLod2FacadePrism(window.frameLeft, window.left, window.bottom, window.top,
      planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, frameDepth);
    pushLod2FacadePrism(window.right, window.frameRight, window.bottom, window.top,
      planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, frameDepth);
    const mullionHalf = 0.025;
    pushLod2FacadePrism(window.centerU - mullionHalf, window.centerU + mullionHalf,
      window.bottom, window.top, planeOrigin, basisU, basisV, normal,
      trimPositions, trimUvs, frameDepth * 0.92);
    if (window.transom) {
      const transomV = window.bottom + (window.top - window.bottom) * 0.72;
      pushLod2FacadePrism(window.left + 0.035, window.right - 0.035,
        transomV - 0.022, transomV + 0.022,
        planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, frameDepth * 0.82);
    }
    if (detailContext?.architecturalPositions) {
      pushLod2FacadePrism(window.left - 0.1, window.right + 0.1,
        window.bottom - 0.125, window.bottom - 0.045,
        planeOrigin, basisU, basisV, normal,
        detailContext.architecturalPositions, detailContext.architecturalUvs,
        window.sillDepth || design?.sillDepth || 0.18);
    }

    if (window.eyebrow && detailContext?.awningPositions) {
      pushLod2FacadePrism(
        window.frameLeft - 0.1, window.frameRight + 0.1,
        window.frameTop + 0.07, window.frameTop + 0.2,
        planeOrigin, basisU, basisV, normal,
        detailContext.awningPositions, detailContext.awningUvs,
        window.eyebrowDepth || design?.eyebrowDepth || 0.36
      );
    }
    if (window.balcony && detailContext?.balconyPositions) {
      const left = window.left - 0.24, right = window.right + 0.24;
      const floor = window.bottom - 0.3;
      pushLod2FacadePrism(left, right, floor, floor + 0.14, planeOrigin, basisU, basisV, normal,
        detailContext.balconyPositions, detailContext.balconyUvs,
        window.balconyDepth || design?.balconyDepth || 0.86);
      // Two horizontal rails plus regularly spaced vertical pickets form a continuous deck railing.
      pushLod2FacadePrism(left, right, floor + 0.92, floor + 1.02, planeOrigin, basisU, basisV, normal,
        detailContext.balconyPositions, detailContext.balconyUvs,
        window.balconyDepth || design?.balconyDepth || 0.82);
      pushLod2FacadePrism(left, right, floor + 0.22, floor + 0.28, planeOrigin, basisU, basisV, normal,
        detailContext.balconyPositions, detailContext.balconyUvs,
        window.balconyDepth || design?.balconyDepth || 0.8);
      const postCount = Math.max(2, Math.floor((right - left) / 0.42));
      for (let post = 0; post <= postCount; post++) {
        const center = left + (right - left) * (post / postCount);
        pushLod2FacadePrism(center - 0.026, center + 0.026, floor + 0.24, floor + 0.97,
          planeOrigin, basisU, basisV, normal,
          detailContext.balconyPositions, detailContext.balconyUvs,
          window.balconyDepth || design?.balconyDepth || 0.76);
      }
      // Tempered glass infill sits inside the existing rail frame and keeps the original balcony geometry.
      const glassPanel = [
        new THREE.Vector2(left + 0.075, floor + 0.32),
        new THREE.Vector2(right - 0.075, floor + 0.32),
        new THREE.Vector2(right - 0.075, floor + 0.88),
        new THREE.Vector2(left + 0.075, floor + 0.88)
      ];
      pushLod2DetailQuad(glassPanel, planeOrigin, basisU, basisV, normal,
        detailContext.balconyGlassPositions, detailContext.balconyGlassUvs, 0.32);
    }

    // A recessed transom / paired-door treatment differentiates Ocean Drive hotel and retail ground floors.
    if (window.storefront && window.bay === Math.floor(layout.windows.filter((item) => item.floor === 0).length / 2) &&
        detailContext?.awningPositions) {
      const doorWidth = Math.min(1.12, (window.right - window.left) * 0.74);
      const doorLeft = window.centerU - doorWidth * 0.5;
      const doorRight = window.centerU + doorWidth * 0.5;
      const doorBottom = minV + 0.12;
      const doorTop = Math.min(minV + 2.42, maxV - 0.12);
      const doorCorners = [
        new THREE.Vector2(doorLeft, doorBottom), new THREE.Vector2(doorRight, doorBottom),
        new THREE.Vector2(doorRight, doorTop), new THREE.Vector2(doorLeft, doorTop)
      ];
      if (doorCorners.every((point) => pointInRing2D(point.x, point.y, outer2D))) {
        pushLod2DetailQuad(doorCorners, planeOrigin, basisU, basisV, normal, positions, uvs, 0.038);
        pushLod2FacadePrism(doorLeft - 0.075, doorLeft + 0.02, doorBottom, doorTop,
          planeOrigin, basisU, basisV, normal, detailContext.awningPositions, detailContext.awningUvs, 0.1);
        pushLod2FacadePrism(doorRight - 0.02, doorRight + 0.075, doorBottom, doorTop,
          planeOrigin, basisU, basisV, normal, detailContext.awningPositions, detailContext.awningUvs, 0.1);
        pushLod2FacadePrism(doorLeft, doorRight, doorTop - 0.09, doorTop + 0.015,
          planeOrigin, basisU, basisV, normal, detailContext.awningPositions, detailContext.awningUvs, 0.12);
      }
    }
  }

  // Property-specific piers, sunshade shelves and stepped crowns stay inside the mapped wall.
  if (design && detailContext?.architecturalPositions) {
    for (let pier = 0; pier < design.pilasterCount; pier++) {
      const center = minU + ((pier + 1) / (design.pilasterCount + 1)) * width;
      const half = design.pilasterWidth * 0.5;
      const corners = [
        new THREE.Vector2(center - half, minV + 0.12),
        new THREE.Vector2(center + half, minV + 0.12),
        new THREE.Vector2(center + half, maxV - 0.12),
        new THREE.Vector2(center - half, maxV - 0.12)
      ];
      if (corners.every((point) => pointInRing2D(point.x, point.y, outer2D))) {
        pushLod2FacadePrism(center - half, center + half, minV + 0.12, maxV - 0.12,
          planeOrigin, basisU, basisV, normal,
          detailContext.architecturalPositions, detailContext.architecturalUvs,
          design.pilasterDepth);
      }
    }
    for (let tier = 0; tier < design.corniceTiers; tier++) {
      const top = maxV - 0.18 - tier * 0.19;
      const bottom = top - 0.085;
      const corners = [
        new THREE.Vector2(minU + 0.08, bottom), new THREE.Vector2(maxU - 0.08, bottom),
        new THREE.Vector2(maxU - 0.08, top), new THREE.Vector2(minU + 0.08, top)
      ];
      if (corners.every((point) => pointInRing2D(point.x, point.y, outer2D))) {
        pushLod2FacadePrism(minU + 0.08, maxU - 0.08, bottom, top,
          planeOrigin, basisU, basisV, normal,
          detailContext.architecturalPositions, detailContext.architecturalUvs,
          design.corniceDepth + tier * 0.035);
      }
    }
    if (design.podiumHeight > 0 && design.reliefBands) {
      const bandV = minV + design.podiumHeight;
      const corners = [
        new THREE.Vector2(minU + 0.08, bandV - 0.075),
        new THREE.Vector2(maxU - 0.08, bandV - 0.075),
        new THREE.Vector2(maxU - 0.08, bandV + 0.075),
        new THREE.Vector2(minU + 0.08, bandV + 0.075)
      ];
      if (corners.every((point) => pointInRing2D(point.x, point.y, outer2D))) {
        pushLod2FacadePrism(minU + 0.08, maxU - 0.08, bandV - 0.075, bandV + 0.075,
          planeOrigin, basisU, basisV, normal,
          detailContext.architecturalPositions, detailContext.architecturalUvs,
          design.eyebrowDepth * 0.9);
      }
    }
  }

  // A continuous projecting band between storey levels gives the facade the characteristic Deco shadow line.
  for (let floor = 1; floor < layout.floors; floor++) {
    const bandV = minV + floor * layout.floorHeight - 0.055;
    const band = [
      new THREE.Vector2(minU + 0.12, bandV - 0.035),
      new THREE.Vector2(maxU - 0.12, bandV - 0.035),
      new THREE.Vector2(maxU - 0.12, bandV + 0.035),
      new THREE.Vector2(minU + 0.12, bandV + 0.035)
    ];
    if (band.every((point) => pointInRing2D(point.x, point.y, outer2D))) {
      pushLod2DetailQuad(band, planeOrigin, basisU, basisV, normal, trimPositions, trimUvs, 0.047);
    }
  }
}
function appendLod2PolygonFace(rings, minElevation, color,
  shellPositions, shellUvs, shellColors,
  roofPositions, roofUvs, roofColors,
  windowPositions, windowUvs, trimPositions, trimUvs, detailContext = null) {
  const outer3D = cleanLod2Ring(rings?.[0], minElevation);
  if (outer3D.length < 3) return 0;
  const hole3D = (rings || []).slice(1)
    .map((ring) => cleanLod2Ring(ring, minElevation))
    .filter((ring) => ring.length >= 3);
  const normal = newellNormal(outer3D);
  if (normal.lengthSq() < 1e-10) return 0;
  normal.normalize();
  const reference = Math.abs(normal.y) < 0.88
    ? new THREE.Vector3(0, 1, 0)
    : new THREE.Vector3(0, 0, 1);
  const basisU = new THREE.Vector3().crossVectors(reference, normal).normalize();
  if (basisU.lengthSq() < 1e-10) return 0;
  const basisV = new THREE.Vector3().crossVectors(normal, basisU).normalize();
  const planeOrigin = outer3D[0];
  const projectRing = (ring) => ring.map((point) => {
    const relative = point.clone().sub(planeOrigin);
    return new THREE.Vector2(relative.dot(basisU), relative.dot(basisV));
  });
  const outer2D = projectRing(outer3D);
  const holes2D = hole3D.map(projectRing);
  const triangles = THREE.ShapeUtils.triangulateShape(outer2D, holes2D);
  const all3D = [...outer3D, ...hole3D.flat()];
  const all2D = [...outer2D, ...holes2D.flat()];
  if (!triangles.length) return 0;

  // Horizontal/sloped roof faces use a separate CC0 concrete PBR material.
  const isRoof = Math.abs(normal.y) >= 0.55;
  const targetPositions = isRoof ? roofPositions : shellPositions;
  const targetUvs = isRoof ? roofUvs : shellUvs;
  const targetColors = isRoof ? roofColors : shellColors;
  const uvScale = isRoof ? 0.22 : 0.32;
  for (const triangle of triangles) {
    let [a, b, c] = triangle;
    const testNormal = new THREE.Vector3().subVectors(all3D[b], all3D[a])
      .cross(new THREE.Vector3().subVectors(all3D[c], all3D[a]));
    if (testNormal.dot(normal) < 0) [b, c] = [c, b];
    for (const index of [a, b, c]) {
      const point = all3D[index], projected = all2D[index];
      targetPositions.push(point.x, point.y, point.z);
      targetUvs.push(projected.x * uvScale, projected.y * uvScale);
      targetColors.push(color.r, color.g, color.b);
    }
  }
  if (!isRoof) {
    appendLod2FacadeWindows(
      outer2D, planeOrigin, basisU, basisV, normal,
      windowPositions, windowUvs, trimPositions, trimUvs, detailContext
    );
  }
  return triangles.length;
}
function createLod2Geometry(positions, uvs, colors = null) {
  if (!positions.length || positions.length % 9 !== 0 || uvs.length !== positions.length / 3 * 2) {
    throw new Error("LOD2 triangle geometry is empty or has mismatched attributes");
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new THREE.Float32BufferAttribute(uvs, 2));
  if (colors?.length === positions.length) {
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
function addRooftopEquipment(scene, placements) {
  if (!placements.length) return 0;
  const units = [];
  for (const placement of placements) {
    const count = placement.style === "hotel" ? 3 : 2;
    for (let index = 0; index < count; index++) {
      units.push({
        x: placement.x + (index - (count - 1) * 0.5) * 1.85,
        y: placement.height - 0.43,
        z: placement.z + (placement.seed % 2 ? 0.65 : -0.65),
        width: index === 0 ? 1.55 : 1.05,
        depth: index === 0 ? 1.15 : 0.9
      });
    }
  }
  const bodyGeometry = new THREE.BoxGeometry(1, 0.92, 1);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa19c, metalness: 0.42, roughness: 0.56
  });
  const bodies = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, units.length);
  bodies.name = "Batched rooftop HVAC units";
  const capGeometry = new THREE.BoxGeometry(1, 0.12, 1);
  const capMaterial = new THREE.MeshStandardMaterial({
    color: 0x39464a, metalness: 0.64, roughness: 0.38
  });
  const caps = new THREE.InstancedMesh(capGeometry, capMaterial, units.length);
  caps.name = "Batched rooftop HVAC housings and grilles";
  const grillePanelMaterial = new THREE.MeshStandardMaterial({
    color: 0x25343a, metalness: 0.48, roughness: 0.58
  });
  const louverMaterial = new THREE.MeshStandardMaterial({
    color: 0x687477, metalness: 0.72, roughness: 0.42
  });
  const fanMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x4b585b, metalness: 0.82, roughness: 0.34, clearcoat: 0.28
  });
  const grilles = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.56, 0.045), grillePanelMaterial, units.length
  );
  const louverCount = units.length * 5;
  const louvers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.034, 0.052), louverMaterial, louverCount
  );
  const fanCount = units.reduce((sum, unit) => sum + (unit.width > 1.2 ? 2 : 1), 0);
  const fans = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.225, 0.225, 0.045, 16), fanMaterial, fanCount
  );
  const blades = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.05, 0.022, 0.34), louverMaterial, fanCount * 3
  );
  const dummy = new THREE.Object3D();
  let louverIndex = 0, fanIndex = 0, bladeIndex = 0;
  units.forEach((unit, index) => {
    dummy.position.set(unit.x, unit.y, unit.z);
    dummy.scale.set(unit.width, 1, unit.depth);
    dummy.updateMatrix(); bodies.setMatrixAt(index, dummy.matrix);
    dummy.position.y += 0.52;
    dummy.scale.set(unit.width + 0.12, 1, unit.depth + 0.12);
    dummy.updateMatrix(); caps.setMatrixAt(index, dummy.matrix);

    // A dark intake panel, five pressed louvers and real fan geometry turn the HVAC
    // blocks into readable rooftop equipment without adding per-unit draw calls.
    dummy.position.set(unit.x, unit.y, unit.z + unit.depth * 0.5 + 0.035);
    dummy.scale.set(unit.width * 0.76, 1, 1);
    dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    grilles.setMatrixAt(index, dummy.matrix);
    for (let slot = 0; slot < 5; slot++) {
      dummy.position.set(unit.x, unit.y - 0.22 + slot * 0.11,
        unit.z + unit.depth * 0.5 + 0.067);
      dummy.scale.set(unit.width * 0.72, 1, 1);
      dummy.updateMatrix(); louvers.setMatrixAt(louverIndex++, dummy.matrix);
    }

    const thisFanCount = unit.width > 1.2 ? 2 : 1;
    for (let fan = 0; fan < thisFanCount; fan++) {
      const fanX = unit.x + (fan - (thisFanCount - 1) * 0.5) * 0.54;
      const fanY = unit.y + 0.615;
      const fanZ = unit.z - unit.depth * 0.12;
      dummy.position.set(fanX, fanY, fanZ);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      fans.setMatrixAt(fanIndex++, dummy.matrix);
      for (let blade = 0; blade < 3; blade++) {
        dummy.position.set(fanX, fanY + 0.026, fanZ);
        dummy.rotation.set(0, blade * Math.PI / 3, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix(); blades.setMatrixAt(bladeIndex++, dummy.matrix);
      }
    }
  });
  for (const mesh of [bodies, caps, grilles, louvers, fans, blades]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  }
  bodies.castShadow = true; caps.castShadow = true;
  grilles.name = "Instanced rooftop HVAC dark intake panels";
  louvers.name = "Instanced pressed-metal HVAC ventilation slats";
  fans.name = "Instanced rooftop condenser fan housings";
  blades.name = "Instanced rooftop condenser fan blades";
  return units.length;
}

function addBatchedArchitectureMesh(scene, positions, uvs, name, material) {
  if (!positions.length) return null;
  const geometry = createLod2Geometry(positions, uvs);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function appendNumeric(target, source) {
  for (let index = 0; index < source.length; index++) target.push(source[index]);
}

function updateFacadeDetailLods(chunks, viewerPosition, force = false) {
  if (!viewerPosition) return;
  for (const chunk of chunks) {
    const distance = Math.hypot(viewerPosition.x - chunk.centerX, viewerPosition.z - chunk.centerZ);
    const baseVisible = distance < 315;
    const fineVisible = distance < 172;
    if (force || chunk.base.visible !== baseVisible) chunk.base.visible = baseVisible;
    if (force || chunk.fine.visible !== fineVisible) chunk.fine.visible = fineVisible;
  }
}

async function addMiamiLod2Buildings(scene, physics, onStatus, urbanContext = {}) {
  const response = await fetch(new URL("../assets/geo/south-beach-lod2-buildings.geojson", import.meta.url), { cache: "force-cache" });
  if (!response.ok) throw new Error("Miami-Dade LOD2 MultiPatch data unavailable (" + response.status + ")");
  const collection = await response.json();
  if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
    throw new Error("Miami-Dade LOD2 data is not a GeoJSON FeatureCollection");
  }
  onStatus("Building hotel-grade facade detail from county LOD2 geometry and local historic records…");
  const shellPositions = [], shellUvs = [], shellColors = [];
  const roofPositions = [], roofUvs = [], roofColors = [];
  const detailChunks = new Map();
  const ids = new Set(), lod2Bounds = [];
  const palette = [0xd8cdbb, 0xc8d0cf, 0xd8c1ad, 0xc9c9c1, 0xb6c8ce];
  let loaded = 0, lidarCount = 0, planimetricCount = 0, triangleCount = 0;
  let osmMatched = 0, hotelMatched = 0, historicMatched = 0;
  const rooftopPlacements = [];
  for (const feature of collection.features) {
    const geometry = feature?.geometry, properties = feature?.properties || {};
    if (!geometry) continue;
    const coordinates = collectGeoJsonPositions(geometry.coordinates);
    if (coordinates.length < 9) continue;
    let minElevation = Infinity, maxElevation = -Infinity;
    let minX = Infinity, maxX = -Infinity, minNorthing = Infinity, maxNorthing = -Infinity;
    for (const coordinate of coordinates) {
      minElevation = Math.min(minElevation, coordinate[2]);
      maxElevation = Math.max(maxElevation, coordinate[2]);
      minX = Math.min(minX, coordinate[0]);
      maxX = Math.max(maxX, coordinate[0]);
      minNorthing = Math.min(minNorthing, coordinate[1]);
      maxNorthing = Math.max(maxNorthing, coordinate[1]);
    }
    const height = maxElevation - minElevation;
    if (!Number.isFinite(height) || height < 2.5 || height > 250) continue;
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates]
      : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
    if (!polygons.length) continue;

    const localSouthWest = webMercatorToLocalGround(minX, minNorthing);
    const localNorthEast = webMercatorToLocalGround(maxX, maxNorthing);
    const buildingBounds = {
      minX: localSouthWest.x, maxX: localNorthEast.x,
      minZ: -localNorthEast.northing, maxZ: -localSouthWest.northing
    };
    const osmFeature = matchUrbanFeature(buildingBounds, urbanContext.osmBuildings, 0.22);
    const parcelFeature = matchUrbanFeature(buildingBounds, urbanContext.parcels, 0.24);
    const historicFeature = matchUrbanFeature(buildingBounds, urbanContext.historicSites, 0.28);
    const districtFeature = matchUrbanFeature(buildingBounds, urbanContext.historicDistricts, 0.92);
    const tags = osmFeature?.properties || {};
    const parcel = parcelFeature?.properties || {};
    const historic = historicFeature?.properties || districtFeature?.properties || {};
    const style = classifyBuildingArchitecture(tags, parcel, historic);
    const seed = stableArchitectureSeed(properties.UNIQUEID || properties.OBJECTID || loaded);
    const yearBuilt = Number(parcel.YEAR_BUILT) ||
      Number.parseInt(String(tags.start_date || tags["building:start_date"] || "").slice(0, 4), 10) || 0;
    const design = createFacadeDesignProfile({
      style, seed, yearBuilt, buildingHeight: height, osmTags: tags, parcel
    });
    if (osmFeature) osmMatched++;
    if (style === "hotel") hotelMatched++;
    if (historicFeature || districtFeature) historicMatched++;

    const detailContext = {
      style, seed, design,
      windowPositions: [], windowUvs: [],
      litWindowPositions: [], litWindowUvs: [], litWindowColors: [],
      trimPositions: [], trimUvs: [],
      awningPositions: [], awningUvs: [],
      balconyPositions: [], balconyUvs: [],
      balconyGlassPositions: [], balconyGlassUvs: [],
      revealPositions: [], revealUvs: [],
      architecturalPositions: [], architecturalUvs: [],
      specialGroup: new THREE.Group(),
      signFace: null
    };
    const source = String(properties.SOURCE || "").toUpperCase();
    const objectId = Number(properties.OBJECTID ?? loaded);
    const color = new THREE.Color(palette[Math.abs(objectId) % palette.length]);
    color.offsetHSL(0, source === "L" ? -0.015 : 0.008, ((Math.abs(objectId) % 5) - 2) * 0.012);
    let featureTriangles = 0;
    for (const polygon of polygons) {
      if (!Array.isArray(polygon) || !polygon.length) continue;
      featureTriangles += appendLod2PolygonFace(
        polygon, minElevation, color,
        shellPositions, shellUvs, shellColors,
        roofPositions, roofUvs, roofColors,
        detailContext.windowPositions, detailContext.windowUvs,
        detailContext.trimPositions, detailContext.trimUvs, detailContext
      );
    }
    if (!featureTriangles) continue;

    const centerX = (buildingBounds.minX + buildingBounds.maxX) * 0.5;
    const centerZ = (buildingBounds.minZ + buildingBounds.maxZ) * 0.5;
    const chunkSize = 300;
    const chunkX = Math.floor(centerX / chunkSize);
    const chunkZ = Math.floor(centerZ / chunkSize);
    const chunkKey = chunkX + ":" + chunkZ;
    if (!detailChunks.has(chunkKey)) {
      detailChunks.set(chunkKey, {
        centerX: 0, centerZ: 0, buildingCount: 0,
        windowPositions: [], windowUvs: [],
        litWindowPositions: [], litWindowUvs: [], litWindowColors: [],
        trimPositions: [], trimUvs: [],
        awningPositions: [], awningUvs: [], balconyPositions: [], balconyUvs: [],
        balconyGlassPositions: [], balconyGlassUvs: [],
        revealPositions: [], revealUvs: [],
        architecturalPositions: [], architecturalUvs: [],
        specialGroup: new THREE.Group()
      });
    }
    const chunk = detailChunks.get(chunkKey);
    chunk.centerX += centerX;
    chunk.centerZ += centerZ;
    chunk.buildingCount++;
    for (const key of [
      "windowPositions", "windowUvs", "litWindowPositions", "litWindowUvs", "litWindowColors", "trimPositions", "trimUvs",
      "awningPositions", "awningUvs", "balconyPositions", "balconyUvs",
      "balconyGlassPositions", "balconyGlassUvs", "revealPositions", "revealUvs",
      "architecturalPositions", "architecturalUvs"
    ]) appendNumeric(chunk[key], detailContext[key]);

    const facadeName = tags.name || historicFeature?.properties?.Name || "";
    if (detailContext.signFace && facadeName) {
      addFacadeNameSign(detailContext.specialGroup, detailContext.signFace, facadeName, style);
    }
    if (detailContext.signFace && (style === "hotel" || style === "tropical-deco") && seed % 4 === 1) {
      addNauticalPorthole(detailContext.specialGroup, detailContext.signFace, seed);
    }
    if (height > 9 && seed % 3 !== 1) {
      rooftopPlacements.push({
        x: (buildingBounds.minX + buildingBounds.maxX) * 0.5,
        z: (buildingBounds.minZ + buildingBounds.maxZ) * 0.5,
        height, seed, style
      });
    }

    const uniqueId = String(properties.UNIQUEID || "").trim();
    lod2Bounds.push(buildingBounds);
    if (uniqueId) ids.add(uniqueId);
    triangleCount += featureTriangles;
    loaded++;
    if (source === "L") lidarCount++;
    if (source === "P") planimetricCount++;
  }
  if (!loaded || !shellPositions.length) throw new Error("No usable Z-enabled LOD2 building faces were converted");
  const rooftopCount = addRooftopEquipment(scene, rooftopPlacements);
  const detailLodChunks = [];
  const litWindowMeshes = [];
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x718c9a, metalness: 0.025, roughness: 0.145,
    clearcoat: 1.0, clearcoatRoughness: 0.075, ior: 1.48,
    reflectivity: 0.92, envMapIntensity: 1.72,
    emissive: 0x04101a, emissiveIntensity: 0.035,
    side: THREE.DoubleSide
  });
  enhancePhotorealMaterial(glassMaterial, { kind: "glass", environmentIntensity: 1.72 });
  const trimMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb9a17f, metalness: 0.76, roughness: 0.34,
    clearcoat: 0.48, clearcoatRoughness: 0.24, side: THREE.DoubleSide, envMapIntensity: 1.24
  });
  enhancePhotorealMaterial(trimMaterial, { kind: "metal", environmentIntensity: 1.24 });
  const awningMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc9bda8, metalness: 0.025, roughness: 0.78,
    clearcoat: 0.12, clearcoatRoughness: 0.68, side: THREE.DoubleSide
  });
  enhancePhotorealMaterial(awningMaterial, { kind: "facade", environmentIntensity: 0.78 });
  const balconyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x46565b, metalness: 0.82, roughness: 0.32,
    clearcoat: 0.48, clearcoatRoughness: 0.2, side: THREE.DoubleSide, envMapIntensity: 1.32
  });
  enhancePhotorealMaterial(balconyMaterial, { kind: "metal", environmentIntensity: 1.32 });
  const revealMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x35444a, metalness: 0.075, roughness: 0.74,
    clearcoat: 0.035, clearcoatRoughness: 0.88,
    side: THREE.DoubleSide, envMapIntensity: 0.38
  });
  enhancePhotorealMaterial(revealMaterial, { kind: "facade", environmentIntensity: 0.38 });
  const detailMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xd0c2a7, metalness: 0.035, roughness: 0.82,
    clearcoat: 0.12, clearcoatRoughness: 0.68, side: THREE.DoubleSide
  });
  enhancePhotorealMaterial(detailMaterial, { kind: "facade", environmentIntensity: 0.78 });
  const balconyGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x88adb5, metalness: 0.015, roughness: 0.13, ior: 1.48,
    clearcoat: 1.0, clearcoatRoughness: 0.075, envMapIntensity: 1.62,
    transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide
  });
  enhancePhotorealMaterial(balconyGlassMaterial, { kind: "glass", environmentIntensity: 1.62 });
  for (const [key, chunk] of detailChunks) {
    chunk.centerX /= Math.max(1, chunk.buildingCount);
    chunk.centerZ /= Math.max(1, chunk.buildingCount);
    const root = new THREE.Group();
    root.name = "South Beach facade detail LOD chunk " + key;
    const base = new THREE.Group();
    base.name = "Facade medium-detail windows and frames";
    const fine = new THREE.Group();
    fine.name = "Facade close-range balconies, pilasters and property details";
    if (chunk.windowPositions.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(chunk.windowPositions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(chunk.windowUvs, 2));
      geometry.computeVertexNormals();
      const windows = new THREE.Mesh(geometry, glassMaterial);
      windows.name = "Chunk-batched South Beach facade glazing";
      base.add(windows);
    }
    addBatchedArchitectureMesh(base, chunk.revealPositions, chunk.revealUvs,
      "Chunk-batched deep-set window jambs, shadow pockets and inner returns", revealMaterial);
    addBatchedArchitectureMesh(base, chunk.trimPositions, chunk.trimUvs,
      "Chunk-batched extruded champagne-metal window frames, sills and transoms", trimMaterial);
    addBatchedArchitectureMesh(fine, chunk.awningPositions, chunk.awningUvs,
      "Chunk-batched concrete sunshade eyebrows and entrance surrounds", awningMaterial);
    addBatchedArchitectureMesh(fine, chunk.balconyPositions, chunk.balconyUvs,
      "Chunk-batched dark anodized balcony rails and metalwork", balconyMaterial);
    addBatchedArchitectureMesh(fine, chunk.balconyGlassPositions, chunk.balconyGlassUvs,
      "Chunk-batched transparent balcony safety glass infill", balconyGlassMaterial);
    addBatchedArchitectureMesh(fine, chunk.architecturalPositions, chunk.architecturalUvs,
      "Chunk-batched limestone piers, podium bands and stepped Deco crowns", detailMaterial);
    if (chunk.litWindowPositions.length) {
      const glowGeometry = createLod2Geometry(chunk.litWindowPositions, chunk.litWindowUvs, chunk.litWindowColors);
      const glowMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.74,
        toneMapped: false, depthWrite: false, side: THREE.DoubleSide
      });
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.name = "Batched warm interior light visible through selected hotel windows";
      glow.renderOrder = 2;
      base.add(glow);
      litWindowMeshes.push(glow);
    }
    fine.add(chunk.specialGroup);
    root.add(base, fine);
    root.userData.detailLodCenter = { x: chunk.centerX, z: chunk.centerZ };
    scene.add(root);
    detailLodChunks.push({ base, fine, centerX: chunk.centerX, centerZ: chunk.centerZ });
  }
  const colliderGeometry = new THREE.BufferGeometry();
  colliderGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([...shellPositions, ...roofPositions], 3)
  );
  addStaticTrimesh(physics, colliderGeometry);
  colliderGeometry.dispose();

  const geometry = createLod2Geometry(shellPositions, shellUvs, shellColors);
  const facade = loadPbr("facade", 1, 1);
  const shellMaterial = new THREE.MeshPhysicalMaterial({
    map: facade.color, normalMap: facade.normal, roughnessMap: facade.roughness,
    color: 0xe1d6c6, vertexColors: true, roughness: 0.84, metalness: 0.012,
    clearcoat: 0.08, clearcoatRoughness: 0.72, side: THREE.DoubleSide
  });
  enhancePhotorealMaterial(shellMaterial, { kind: "facade", environmentIntensity: 0.72 });
  const mesh = new THREE.Mesh(geometry, shellMaterial);
  mesh.name = "Miami-Dade LOD2 building shells with real county geometry";
  mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);

  if (roofPositions.length) {
    const roofGeometry = createLod2Geometry(roofPositions, roofUvs, roofColors);
    const roofMaps = loadPbr("concrete", 1, 1);
    const roofMaterial = new THREE.MeshPhysicalMaterial({
      map: roofMaps.color, normalMap: roofMaps.normal, roughnessMap: roofMaps.roughness,
      aoMap: roofMaps.ao, aoMapIntensity: 0.72,
      color: 0xc9c0b0, vertexColors: true, roughness: 0.9, metalness: 0.012,
      clearcoat: 0.035, clearcoatRoughness: 0.82, side: THREE.DoubleSide
    });
    enhancePhotorealMaterial(roofMaterial, { kind: "roof", environmentIntensity: 0.64 });
    const roofMesh = new THREE.Mesh(roofGeometry, roofMaterial);
    roofMesh.name = "LOD2 roofs with separate concrete PBR";
    roofMesh.castShadow = true; roofMesh.receiveShadow = true; scene.add(roofMesh);
  }

  updateFacadeDetailLods(detailLodChunks, { x: -14, z: 7.5 }, true);
  console.info("[Miami LOD2] " + loaded + " buildings / " + triangleCount +
    " shell triangles; " + osmMatched + " OSM matches, " + hotelMatched +
    " hotel facade matches, " + historicMatched + " historic site / district matches, " +
    rooftopCount + " rooftop service groups; " + lidarCount + " LiDAR, " +
    planimetricCount + " planimetric.");
  return {
    count: loaded, ids, bounds: lod2Bounds, lidarCount, planimetricCount,
    triangleCount, osmMatched, hotelMatched, historicMatched, rooftopCount,
    detailLodChunks,
    setDayEnvironment(isDay) {
      litWindowMeshes.forEach((mesh) => { mesh.visible = !isDay; });
    },
    setWetness(amount) {
      setPhotorealWetness(shellMaterial, amount);
      if (roofPositions.length) setPhotorealWetness(scene.getObjectByName("LOD2 roofs with separate concrete PBR")?.material, amount * 0.2);
    },
    updateDetailLod(position, force = false) {
      updateFacadeDetailLods(detailLodChunks, position, force);
    }
  };
}

function appendFacadeWindows(footprintPoints, buildingHeight, floorCount, positions, indices, design = null) {
  const points = footprintPoints.map((point) => new THREE.Vector2(point.x, -point.y));
  if (points.length < 4) return;
  let signedArea = 0;
  for (let i = 0; i < points.length - 1; i++) {
    signedArea += points[i].x * points[i + 1].y - points[i + 1].x * points[i].y;
  }
  const isCounterClockwise = signedArea > 0;
  const floors = THREE.MathUtils.clamp(Math.round(floorCount || buildingHeight / 3.25), 1, 36);
  const floorHeight = buildingHeight / floors;

  for (let edge = 0; edge < points.length - 1; edge++) {
    const start = points[edge], end = points[edge + 1];
    const dx = end.x - start.x, dz = end.y - start.y;
    const length = Math.hypot(dx, dz);
    if (length < 3.1) continue;
    const tangentX = dx / length, tangentZ = dz / length;
    const normalX = isCounterClockwise ? tangentZ : -tangentZ;
    const normalZ = isCounterClockwise ? -tangentX : tangentX;
    const baySpacing = design?.baySpacing || 2.75;
    const bayCount = Math.max(1, Math.floor((length - 0.8) / baySpacing));
    const bayWidth = length / bayCount;
    const halfWindowWidth = Math.min((design?.windowWidth || 1.24) * 0.5, bayWidth * 0.27);

    for (let floor = 0; floor < floors; floor++) {
      const windowHeight = Math.min(design?.windowHeight || 1.35,
        floorHeight * (design?.windowHeightFactor || 0.52));
      if (windowHeight < 0.62) continue;
      const lowerY = floor * floorHeight + (floorHeight - windowHeight) * 0.5;
      const upperY = Math.min(buildingHeight - 0.18, lowerY + windowHeight);
      if (upperY - lowerY < 0.55) continue;

      for (let bay = 0; bay < bayCount; bay++) {
        const stagger = design ? ((design.variant % 3) - 1) * bayWidth * 0.025 : 0;
        const distance = (bay + 0.5) * bayWidth + stagger;
        const centerX = start.x + tangentX * distance + normalX * 0.028;
        const centerZ = start.y + tangentZ * distance + normalZ * 0.028;
        const leftX = centerX - tangentX * halfWindowWidth;
        const leftZ = centerZ - tangentZ * halfWindowWidth;
        const rightX = centerX + tangentX * halfWindowWidth;
        const rightZ = centerZ + tangentZ * halfWindowWidth;
        const base = positions.length / 3;

        positions.push(
          leftX, lowerY, leftZ,
          rightX, lowerY, rightZ,
          rightX, upperY, rightZ,
          leftX, upperY, leftZ
        );
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }
}

async function addMiamiBuildingFootprints(scene, physics, onStatus, excludedUniqueIds = new Set(), lod2Bounds = [], urbanContext = {}) {
  const response = await fetch(new URL("../assets/geo/south-beach-building-footprints.geojson", import.meta.url), { cache: "force-cache" });
  if (!response.ok) throw new Error("Miami-Dade footprint data unavailable (" + response.status + ")");
  const collection = await response.json();
  if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
    throw new Error("Miami-Dade footprint GeoJSON is not a FeatureCollection");
  }
  onStatus("Filling South Beach building gaps from county 2018 footprints…");
  const geometries = [];
  const windowPositions = [];
  const windowIndices = [];
  const palette = [0xd9c4ad, 0xc4d0c8, 0xd9b3a7, 0xc7c9c3, 0xb9c8cd];
  const heightUnit = String(collection.metadata?.heightUnit || "inconclusive");
  let loaded = 0, uniqueIdDuplicatesSkipped = 0, spatialDuplicatesSkipped = 0;

  for (const feature of collection.features) {
    const geometryData = feature?.geometry;
    const properties = feature?.properties || {};
    if (!geometryData) continue;
    const uniqueId = String(properties.UNIQUEID || "").trim();
    if (uniqueId && excludedUniqueIds.has(uniqueId)) {
      uniqueIdDuplicatesSkipped++;
      continue;
    }
    const polygons = geometryData.type === "Polygon"
      ? [geometryData.coordinates]
      : geometryData.type === "MultiPolygon" ? geometryData.coordinates : [];

    for (const polygon of polygons) {
      const exterior = ringToPath(polygon?.[0], THREE.Shape);
      if (!exterior || polygonFootprintArea(exterior.points) < 18) continue;
      const shape = exterior.path;
      for (const holeRing of (polygon || []).slice(1)) {
        const hole = ringToPath(holeRing, THREE.Path);
        if (hole) shape.holes.push(hole.path);
      }

      const footprintBounds = buildingFootprintBounds(exterior.points);
      if (!footprintBounds) continue;
      if (isExistingLod2Footprint(footprintBounds, lod2Bounds)) {
        spatialDuplicatesSkipped++;
        continue;
      }

      const osmFeature = matchUrbanFeature(footprintBounds, urbanContext.osmBuildings, 0.22);
      const parcelFeature = matchUrbanFeature(footprintBounds, urbanContext.parcels, 0.24);
      const historicFeature = matchUrbanFeature(footprintBounds, urbanContext.historicSites, 0.28);
      const tags = osmFeature?.properties || {};
      const parcel = parcelFeature?.properties || {};
      const historic = historicFeature?.properties || {};
      const style = classifyBuildingArchitecture(tags, parcel, historic);
      const height = resolveBuildingHeightMeters({
        osmTags: tags, properties, heightUnit,
        fallback: buildingHeightMeters(properties, heightUnit)
      });
      const seed = stableArchitectureSeed(properties.UNIQUEID || properties.OBJECTID || loaded);
      const design = createFacadeDesignProfile({
        style, seed, yearBuilt: Number(parcel.YEAR_BUILT) || 0,
        buildingHeight: height, osmTags: tags, parcel
      });
      const floorCount = Number(tags["building:levels"]) || Number(properties.FLOORS) || undefined;
      appendFacadeWindows(exterior.points, height, floorCount, windowPositions, windowIndices, design);
      const extrusion = new THREE.ExtrudeGeometry(shape, {
        depth: height, bevelEnabled: false, curveSegments: 1, steps: 1
      });
      extrusion.rotateX(-Math.PI / 2);
      extrusion.computeVertexNormals();
      extrusion.computeBoundingBox();
      const bounds = extrusion.boundingBox;
      if (!bounds) { extrusion.dispose(); continue; }
      const width = bounds.max.x - bounds.min.x;
      const depth = bounds.max.z - bounds.min.z;
      if (width < 2.5 || depth < 2.5 || width > 120 || depth > 120) {
        extrusion.dispose();
        continue;
      }

      const objectId = Number(properties.OBJECTID ?? properties.objectid ?? loaded);
      const color = buildingFacadeColor(properties, objectId,
        style === "hotel" ? [0xd8c7b5, 0xc6d2d0, 0xd2b8a8, 0xe1d1bb, 0xb7c9cd] :
        style === "commercial" ? [0xd6c7b6, 0xbcc9c7, 0xd7c1a9, 0xc8c7bd, 0xc4d0cf] :
        palette);
      const position = extrusion.attributes.position;
      const colors = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }
      extrusion.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geometries.push(extrusion);
      loaded++;
    }
  }

  if (!geometries.length) throw new Error("No usable Miami-Dade building footprints were returned");
  const merged = mergeGeometries(geometries, false);
  if (!merged) throw new Error("Building footprint geometry could not be batched");
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  // A single static Rapier trimesh follows the real building outlines instead of filling
  // every footprint's concavities with oversized axis-aligned boxes.
  addStaticTrimesh(physics, merged);

  const facadeMaps = loadPbr("facade", 1, 1);
  const material = new THREE.MeshStandardMaterial({
    map: facadeMaps.color, normalMap: facadeMaps.normal, roughnessMap: facadeMaps.roughness,
    vertexColors: true, roughness: 0.82, metalness: 0.02
  });
  const buildings = new THREE.Mesh(merged, material);
  buildings.castShadow = true;
  buildings.receiveShadow = true;
  buildings.name = "Miami-Dade BuildingFootprint2D gap-fill";
  scene.add(buildings);

  if (windowPositions.length && windowIndices.length) {
    const windowGeometry = new THREE.BufferGeometry();
    windowGeometry.setAttribute("position", new THREE.Float32BufferAttribute(windowPositions, 3));
    windowGeometry.setIndex(windowIndices);
    windowGeometry.computeVertexNormals();
    const windowMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x294650, metalness: 0.28, roughness: 0.24,
      clearcoat: 0.52, clearcoatRoughness: 0.18,
      emissive: 0x07131a, emissiveIntensity: 0.12,
      side: THREE.DoubleSide
    });
    const windows = new THREE.Mesh(windowGeometry, windowMaterial);
    windows.name = "Batched South Beach facade glazing";
    windows.castShadow = false;
    windows.receiveShadow = false;
    scene.add(windows);
  }

  geometries.forEach((geometry) => geometry.dispose());
  console.info("[Miami 2018 gap-fill] " + loaded + " 2D-only buildings kept; " +
    uniqueIdDuplicatesSkipped + " UNIQUEID duplicates and " + spatialDuplicatesSkipped +
    " spatial duplicates skipped.");
  return { count: loaded, uniqueIdDuplicatesSkipped, spatialDuplicatesSkipped };
}

function addEvidence(scene, specs) {
  const materials = {
    plinth: new THREE.MeshStandardMaterial({ color: 0x101c20, metalness: 0.58, roughness: 0.4 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xe3d7bd, roughness: 0.86 }),
    ink: new THREE.MeshStandardMaterial({ color: 0x263943, roughness: 0.74 }),
    black: new THREE.MeshStandardMaterial({ color: 0x172126, metalness: 0.5, roughness: 0.42 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xb99a62, metalness: 0.72, roughness: 0.3 }),
    red: new THREE.MeshStandardMaterial({ color: 0x8f2826, emissive: 0x4b0907, emissiveIntensity: 0.18, roughness: 0.52 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x426d70, metalness: 0.22, roughness: 0.5 })
  };

  return specs.map((spec, index) => {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 20), materials.plinth);
    base.position.y = 0.04; base.castShadow = true; group.add(base);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: index === 0 ? 0xe9bd77 : 0x6ad7d0,
      transparent: true, opacity: 0.88, toneMapped: false
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 8, 32), ringMaterial);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; group.add(ring);

    const display = new THREE.Group();
    const part = (geometry, material, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
      display.add(mesh);
      return mesh;
    };

    if (spec.kind === "photograph") {
      part(new THREE.BoxGeometry(0.62, 0.035, 0.43), materials.paper, 0, 0.25, 0);
      part(new THREE.BoxGeometry(0.47, 0.009, 0.27), materials.teal, 0, 0.272, -0.018);
      part(new THREE.BoxGeometry(0.47, 0.009, 0.035), materials.ink, 0, 0.272, 0.145);
      part(new THREE.BoxGeometry(0.16, 0.009, 0.035), materials.gold, -0.13, 0.272, -0.17);
    } else if (spec.kind === "memory-card") {
      part(new THREE.BoxGeometry(0.29, 0.045, 0.2), materials.black, 0, 0.25, 0);
      for (let pin = 0; pin < 5; pin++) {
        part(new THREE.BoxGeometry(0.035, 0.008, 0.045), materials.gold, -0.09 + pin * 0.045, 0.276, -0.073);
      }
      part(new THREE.BoxGeometry(0.09, 0.008, 0.035), materials.teal, 0, 0.276, 0.04);
    } else if (spec.kind === "keycard") {
      part(new THREE.BoxGeometry(0.34, 0.035, 0.52), materials.paper, 0, 0.25, 0);
      part(new THREE.BoxGeometry(0.29, 0.008, 0.08), materials.red, 0, 0.272, -0.16);
      part(new THREE.BoxGeometry(0.19, 0.008, 0.025), materials.gold, 0, 0.272, 0.13);
    } else if (spec.kind === "ledger") {
      part(new THREE.BoxGeometry(0.63, 0.12, 0.43), materials.red, 0, 0.27, 0);
      part(new THREE.BoxGeometry(0.55, 0.075, 0.38), materials.paper, 0, 0.337, 0);
      part(new THREE.BoxGeometry(0.06, 0.13, 0.44), materials.gold, -0.29, 0.27, 0);
      for (let line = 0; line < 3; line++) {
        part(new THREE.BoxGeometry(0.31, 0.008, 0.012), materials.ink, 0.045, 0.377, -0.08 + line * 0.075);
      }
    } else {
      part(new THREE.BoxGeometry(0.52, 0.095, 0.24), materials.black, 0, 0.27, 0);
      part(new THREE.BoxGeometry(0.34, 0.009, 0.1), materials.teal, -0.045, 0.322, 0);
      part(new THREE.CylinderGeometry(0.035, 0.035, 0.018, 12), materials.red, 0.19, 0.33, -0.02);
      part(new THREE.BoxGeometry(0.18, 0.008, 0.012), materials.gold, -0.04, 0.33, 0.08);
    }
    display.rotation.y = spec.yaw || 0;
    group.add(display);

    const glyph = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xe8c58f, emissive: 0x5b2f0b, emissiveIntensity: 0.38, metalness: 0.48 }));
    glyph.position.y = 0.78; group.add(glyph);
    group.position.set(spec.x, 0, spec.z); scene.add(group);
    return { group, spec, index, collected: false, ring, glyph, display };
  });
}

function makeRibbonGeometry(ribbon) {
  if (!ribbon.positions.length || !ribbon.indices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(ribbon.positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(ribbon.uvs, 2));
  geometry.setIndex(ribbon.indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function streetName(properties) {
  return String(properties.SNAME || [
    properties.PRE_DIR, properties.ST_NAME, properties.ST_TYPE, properties.SUF_DIR
  ].filter(Boolean).join(" ") || "SOUTH BEACH STREET").trim().toUpperCase();
}

function streetHalfWidth(name) {
  if (/(OCEAN|COLLINS|WASHINGTON|ALTON|LINCOLN)/.test(name)) return 5.9;
  if (/(PARK|MERIDIAN|EUCLID|JEFFERSON)/.test(name)) return 5.25;
  return 4.65;
}

function intersectStreetSegments(a, b, c, d) {
  const rx = b.x - a.x, rz = b.z - a.z;
  const sx = d.x - c.x, sz = d.z - c.z;
  const denominator = rx * sz - rz * sx;
  if (Math.abs(denominator) < 0.0001) return null;
  const qx = c.x - a.x, qz = c.z - a.z;
  const t = (qx * sz - qz * sx) / denominator;
  const u = (qx * rz - qz * rx) / denominator;
  if (t < 0.08 || t > 0.92 || u < 0.08 || u > 0.92) return null;
  return {
    x: a.x + rx * t,
    z: a.z + rz * t,
    tangentA: { x: rx / Math.hypot(rx, rz), z: rz / Math.hypot(rx, rz) },
    tangentB: { x: sx / Math.hypot(sx, sz), z: sz / Math.hypot(sx, sz) }
  };
}

function appendCrosswalkStripes(target, center, tangent, halfRoadWidth) {
  const normal = { x: -tangent.z, z: tangent.x };
  const across = halfRoadWidth * 0.88;
  const along = 0.24;
  for (let stripe = -3; stripe <= 3; stripe++) {
    const offset = stripe * 0.82;
    const cx = center.x + tangent.x * offset;
    const cz = center.z + tangent.z * offset;
    const corners = [
      [cx - tangent.x * along - normal.x * across, 0.042, cz - tangent.z * along - normal.z * across],
      [cx + tangent.x * along - normal.x * across, 0.042, cz + tangent.z * along - normal.z * across],
      [cx + tangent.x * along + normal.x * across, 0.042, cz + tangent.z * along + normal.z * across],
      [cx - tangent.x * along + normal.x * across, 0.042, cz - tangent.z * along + normal.z * across]
    ];
    const base = target.positions.length / 3;
    for (const corner of corners) target.positions.push(...corner);
    target.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
}

function pointAlongStreet(points, distance) {
  let travelled = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    const dx = b.x - a.x, dz = b.z - a.z;
    const segmentLength = Math.hypot(dx, dz);
    if (travelled + segmentLength >= distance) {
      const t = THREE.MathUtils.clamp((distance - travelled) / Math.max(0.001, segmentLength), 0, 1);
      return { x: a.x + dx * t, z: a.z + dz * t, tangent: { x: dx / segmentLength, z: dz / segmentLength } };
    }
    travelled += segmentLength;
  }
  return null;
}

function addInstancedStreetLampBatch(scene, placements, lampGroups, metalMaterial) {
  if (!placements.length) return null;
  const group = new THREE.Group();
  group.name = "Instanced South Beach street-light hardware";
  const build = (geometry, material, transform, name, castShadow = true) => {
    if (geometry.attributes.uv && !geometry.attributes.uv2) {
      geometry.setAttribute("uv2", geometry.attributes.uv.clone());
    }
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    placements.forEach((placement, index) => {
      dummy.position.set(placement.x, 0, placement.z);
      dummy.rotation.set(0, placement.yaw || 0, 0);
      dummy.scale.setScalar(1);
      transform(dummy, placement);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  };
  build(new THREE.CylinderGeometry(0.055, 0.085, 5.4, 12, 6), metalMaterial,
    (dummy) => { dummy.position.y = 2.7; },
    "Instanced lamp poles with mapped metal PBR");
  build(new THREE.BoxGeometry(0.9, 0.065, 0.065), metalMaterial,
    (dummy) => { dummy.translateX(0.38); dummy.position.y = 5.18; },
    "Instanced lamp arms");
  build(new THREE.BoxGeometry(0.38, 0.12, 0.24), metalMaterial,
    (dummy) => { dummy.translateX(0.78); dummy.position.y = 5.14; },
    "Instanced lamp housings");
  const emitterMaterial = new THREE.MeshStandardMaterial({
    color: 0xffc987, emissive: 0xffb56f, emissiveIntensity: 0.42,
    roughness: 0.32, metalness: 0, side: THREE.DoubleSide
  });
  build(new THREE.PlaneGeometry(0.26, 0.13), emitterMaterial,
    (dummy) => {
      dummy.translateX(0.78);
      dummy.position.y = 5.07;
      dummy.rotation.order = "YXZ";
      dummy.rotation.x = -Math.PI / 2;
    },
    "Instanced low-output street-lamp emitters", false);
  scene.add(group);
  lampGroups.push(group);
  return group;
}
function addStreetNameSign(scene, x, z, name, yaw = 0, metalMaterial = null) {
  if (!name || name.length > 34) return;
  const group = new THREE.Group();
  const postMaterial = metalMaterial || new THREE.MeshStandardMaterial({ color: 0x303d3d, metalness: 0.6, roughness: 0.4 });
  const postGeometry = new THREE.CylinderGeometry(0.045, 0.06, 3.25, 8, 6);
  postGeometry.setAttribute("uv2", postGeometry.attributes.uv.clone());
  const post = new THREE.Mesh(postGeometry, postMaterial);
  post.position.y = 1.62; group.add(post);
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 512; signCanvas.height = 96;
  const context = signCanvas.getContext("2d");
  context.fillStyle = "#164b47"; context.fillRect(0, 0, 512, 96);
  context.strokeStyle = "#c6dbc2"; context.lineWidth = 7; context.strokeRect(4, 4, 504, 88);
  context.font = "bold 35px Arial"; context.textAlign = "center"; context.textBaseline = "middle";
  context.fillStyle = "#f1f1dc"; context.fillText(name.slice(0, 30), 256, 49);
  const texture = new THREE.CanvasTexture(signCanvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.35, 0.63),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
  sign.position.y = 3.0; sign.rotation.y = yaw; group.add(sign);
  group.position.set(x, 0, z); scene.add(group);
}

function addOceanDriveCafeTerraces(scene, placements) {
  const table = new THREE.MeshStandardMaterial({ color: 0x26383a, metalness: 0.48, roughness: 0.38 });
  const chair = new THREE.MeshStandardMaterial({ color: 0xd6d0c1, roughness: 0.72 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x354448, metalness: 0.58, roughness: 0.42 });
  const planter = new THREE.MeshStandardMaterial({ color: 0xc9c0ae, roughness: 0.88 });
  const foliage = new THREE.MeshStandardMaterial({ color: 0x426b4a, roughness: 0.95 });
  const parasolColors = [0xe9dfc9, 0x397d7b, 0xc86e5d, 0xd5c3a1];

  for (const placement of placements.slice(0, 8)) {
    const terrace = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.42, 8), frame);
    pole.position.set(0, 1.21, 0.05); terrace.add(pole);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.22, 0.34, 12, 1),
      new THREE.MeshStandardMaterial({
        color: parasolColors[placement.variation % parasolColors.length],
        roughness: 0.82, side: THREE.DoubleSide
      }));
    canopy.position.set(0, 2.38, 0.05); canopy.castShadow = true; terrace.add(canopy);

    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.075, 20), table);
    top.position.set(0, 0.77, -0.25); top.castShadow = true; terrace.add(top);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 0.69, 10), frame);
    pedestal.position.set(0, 0.38, -0.25); terrace.add(pedestal);
    for (const side of [-1, 1]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.085, 0.58), chair);
      seat.position.set(side * 0.88, 0.43, -0.25); seat.castShadow = true; terrace.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.075), chair);
      back.position.set(side * 0.88, 0.72, 0.02); back.castShadow = true; terrace.add(back);
      for (const legX of [-0.21, 0.21]) for (const legZ of [-0.2, 0.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 6), frame);
        leg.position.set(side * 0.88 + legX, 0.22, -0.25 + legZ);
        terrace.add(leg);
      }
    }
    const planterBox = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.56), planter);
    planterBox.position.set(1.85, 0.21, -0.08); planterBox.castShadow = true; terrace.add(planterBox);
    const shrub = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 7), foliage);
    shrub.scale.set(1.45, 0.82, 0.82); shrub.position.set(1.85, 0.55, -0.08);
    shrub.castShadow = true; terrace.add(shrub);
    terrace.position.set(placement.x, 0, placement.z);
    terrace.rotation.y = placement.yaw;
    terrace.name = "Ocean Drive cafe terrace / umbrella seating";
    scene.add(terrace);
  }
}

async function addMiamiStreetNetwork(scene, asphaltMaterial, sidewalkMaterial, metalMaterial, onStatus) {
  const url = new URL("../assets/geo/south-beach-streets.geojson", import.meta.url);
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error("Miami-Dade county street centerlines unavailable (" + response.status + ")");
  const collection = await response.json();
  if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
    throw new Error("Miami-Dade street data is not a GeoJSON FeatureCollection");
  }
  const roadGeometries = [], sidewalkGeometries = [];
  const lamps = [], lampPlacements = [], cafePlacements = [], parkingPlacements = [];
  const pavementEdgePaths = [];
  let pavementEdgeFeatureCount = 0;
  let pavementEdgeIndex = null;
  try {
    const edgeUrl = new URL("../assets/geo/south-beach-pavement-edges.geojson", import.meta.url);
    const edgeResponse = await fetch(edgeUrl, { cache: "force-cache" });
    if (!edgeResponse.ok) throw new Error("Edge-of-pavement data unavailable (" + edgeResponse.status + ")");
    const edgeCollection = await edgeResponse.json();
    if (edgeCollection.type !== "FeatureCollection" || !Array.isArray(edgeCollection.features)) {
      throw new Error("Edge-of-pavement data is not a GeoJSON FeatureCollection");
    }
    const dedicatedEdgeLayer = /EdgeOfPavement|Edge of Pavement/i.test(String(edgeCollection.metadata?.sourceLayer || ""));
    const edgeFeatures = edgeCollection.features.filter((feature) => {
      const lineType = String(feature.properties?.LineType || feature.properties?.LINE_TYPE || "").trim().toLowerCase();
      return lineType === "edge of pavement" || lineType === "p" || (!lineType && dedicatedEdgeLayer);
    });
    for (const feature of edgeFeatures) {
      const geometry = feature.geometry;
      const rawLines = geometry?.type === "LineString" ? [geometry.coordinates]
        : geometry?.type === "MultiLineString" ? geometry.coordinates : [];
      for (const rawLine of rawLines) {
        const points = cleanStreetPath((rawLine || []).map((coordinate) => {
          const local = longitudeLatitudeToLocalGround(Number(coordinate[0]), Number(coordinate[1]));
          return { x: local.x, z: -local.northing };
        }));
        if (points.length >= 2) pavementEdgePaths.push(points);
      }
    }
    pavementEdgeFeatureCount = edgeFeatures.length;
    pavementEdgeIndex = createPavementEdgeIndex(pavementEdgePaths, { cellSize: 32, searchRadius: 24 });
    console.info("[Miami pavement edges] " + pavementEdgeFeatureCount + " surveyed pavement-edge features / " +
      pavementEdgeIndex.segmentCount + " indexed segments.");
  } catch (error) {
    console.warn("[Miami pavement edges] " + error.message + "; using centreline width fallback.");
  }
  const lineMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8d5c7, roughness: 0.88, metalness: 0.01
  });
  const paths = [];
  for (const feature of collection.features) {
    const geometry = feature?.geometry;
    const properties = feature?.properties || {};
    const rawLines = geometry?.type === "LineString" ? [geometry.coordinates]
      : geometry?.type === "MultiLineString" ? geometry.coordinates : [];
    for (const rawLine of rawLines) {
      const points = cleanStreetPath((rawLine || []).map((coordinate) => {
        const local = longitudeLatitudeToLocalGround(Number(coordinate[0]), Number(coordinate[1]));
        return { x: local.x, z: -local.northing };
      }));
      if (points.length < 2) continue;
      const name = streetName(properties);
      const fallbackHalfWidth = streetHalfWidth(name);
      const sampledEdges = pavementEdgeIndex
        ? samplePavementEdgeWidths(points, pavementEdgeIndex, fallbackHalfWidth)
        : null;
      const useMappedEdges = Boolean(sampledEdges &&
        sampledEdges.matchRatio >= 0.35 && sampledEdges.bilateralSamples >= 1);
      const widthProfile = useMappedEdges ? sampledEdges.widths : null;
      const averageHalfWidth = widthProfile
        ? widthProfile.reduce((sum, sample) => sum + (sample.left + sample.right) * 0.5, 0) / widthProfile.length
        : fallbackHalfWidth;
      const roadData = widthProfile
        ? buildPavementRibbon(points, widthProfile, 0.012)
        : buildStreetRibbon(points, fallbackHalfWidth, 0.012);
      const road = makeRibbonGeometry(roadData);
      if (road) roadGeometries.push(road);
      const sidewalkNorthPath = widthProfile
        ? offsetStreetPathByWidths(points, widthProfile, 1.45, "left", fallbackHalfWidth)
        : offsetStreetPath(points, fallbackHalfWidth + 1.45);
      const sidewalkSouthPath = widthProfile
        ? offsetStreetPathByWidths(points, widthProfile, 1.45, "right", fallbackHalfWidth)
        : offsetStreetPath(points, -(fallbackHalfWidth + 1.45));
      const sidewalkNorth = makeRibbonGeometry(buildStreetRibbon(sidewalkNorthPath, 1.35, 0.028));
      const sidewalkSouth = makeRibbonGeometry(buildStreetRibbon(sidewalkSouthPath, 1.35, 0.028));
      if (sidewalkNorth) sidewalkGeometries.push(sidewalkNorth);
      if (sidewalkSouth) sidewalkGeometries.push(sidewalkSouth);
      const length = points.slice(1).reduce((total, point, index) =>
        total + Math.hypot(point.x - points[index].x, point.z - points[index].z), 0);
      paths.push({ points, name, halfWidth: averageHalfWidth, length, widthProfile, mappedEdges: useMappedEdges });
    }
  }
  if (!roadGeometries.length) throw new Error("No valid Miami-Dade street centerlines were found");

  const roads = mergeGeometries(roadGeometries, false);
  const sidewalks = mergeGeometries(sidewalkGeometries, false);
  roadGeometries.forEach((geometry) => geometry.dispose());
  sidewalkGeometries.forEach((geometry) => geometry.dispose());
  if (!roads || !sidewalks) throw new Error("Street ribbon geometry could not be merged");
  roads.computeBoundingSphere(); sidewalks.computeBoundingSphere();
  const roadMesh = new THREE.Mesh(roads, asphaltMaterial);
  roadMesh.name = "Miami-Dade street centerline network — road surfaces";
  roadMesh.receiveShadow = true; scene.add(roadMesh);
  const sidewalkMesh = new THREE.Mesh(sidewalks, sidewalkMaterial);
  sidewalkMesh.name = "Offset pedestrian sidewalks from county streets";
  sidewalkMesh.receiveShadow = true; scene.add(sidewalkMesh);

  // Ocean Drive's restrained double-yellow centreline follows the county street geometry.
  const yellowLineGeometries = [];
  const yellowLineMaterial = new THREE.MeshStandardMaterial({
    color: 0xc7a252, roughness: 0.86, metalness: 0.01
  });
  for (const path of paths) {
    if (!/OCEAN/.test(path.name) || path.length < 38) continue;
    for (const offset of [-0.16, 0.16]) {
      const line = makeRibbonGeometry(buildStreetRibbon(
        offsetStreetPath(path.points, offset), 0.055, 0.034
      ));
      if (line) yellowLineGeometries.push(line);
    }
  }
  if (yellowLineGeometries.length) {
    const mergedLines = mergeGeometries(yellowLineGeometries, false);
    yellowLineGeometries.forEach((geometry) => geometry.dispose());
    const laneLines = new THREE.Mesh(mergedLines, yellowLineMaterial);
    laneLines.name = "Ocean Drive double-yellow road centreline";
    laneLines.receiveShadow = true; scene.add(laneLines);
  }

  const crossingData = { positions: [], indices: [] };
  const usedCrossings = [];
  let intersections = 0, pavementEdgeMatchedRoads = paths.filter((path) => path.mappedEdges).length;
  for (let first = 0; first < paths.length && intersections < 24; first++) {
    const aPath = paths[first];
    for (let second = first + 1; second < paths.length && intersections < 24; second++) {
      const bPath = paths[second];
      let found = null;
      for (let a = 1; a < aPath.points.length && !found; a++) {
        for (let b = 1; b < bPath.points.length && !found; b++) {
          found = intersectStreetSegments(
            aPath.points[a - 1], aPath.points[a],
            bPath.points[b - 1], bPath.points[b]
          );
        }
      }
      if (!found) continue;
      if (usedCrossings.some((point) => Math.hypot(point.x - found.x, point.z - found.z) < 8)) continue;
      const angleDot = Math.abs(found.tangentA.x * found.tangentB.x + found.tangentA.z * found.tangentB.z);
      if (angleDot > 0.72) continue;
      usedCrossings.push(found);
      appendCrosswalkStripes(crossingData, found, found.tangentA, aPath.halfWidth);
      appendCrosswalkStripes(crossingData, found, found.tangentB, bPath.halfWidth);
      intersections++;
    }
  }
  if (crossingData.positions.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(crossingData.positions, 3));
    geometry.setIndex(crossingData.indices); geometry.computeVertexNormals();
    const crossings = new THREE.Mesh(geometry, lineMaterial);
    crossings.name = "Pedestrian zebra crossings at South Beach street junctions";
    scene.add(crossings);
  }

  const treePlacements = [];
  let lampCount = 0, signCount = 0;
  for (const path of paths) {
    if (path.length < 58) continue;
    const isMajor = /(OCEAN|COLLINS|WASHINGTON|ALTON)/.test(path.name);
    const step = isMajor ? 74 : 112;
    for (let distance = 26, index = 0; distance < path.length - 12; distance += step, index++) {
      const sample = pointAlongStreet(path.points, distance);
      if (!sample) continue;
      const side = index % 2 === 0 ? 1 : -1;
      const normal = { x: -sample.tangent.z, z: sample.tangent.x };
      const offset = path.halfWidth + 2.2;
      const x = sample.x + normal.x * offset * side;
      const z = sample.z + normal.z * offset * side;
      if (isMajor && lampCount < 12) {
        lampPlacements.push({ x, z, yaw: Math.atan2(-sample.tangent.z, sample.tangent.x) });
        lampCount++;
      }
      if (isMajor && signCount < 14 && index === 0) {
        addStreetNameSign(scene, x + normal.x * 1.1, z + normal.z * 1.1, path.name, 0, metalMaterial);
        signCount++;
      }
      if (treePlacements.length < 128 && index % 2 === 0 && !isMajor) {
        treePlacements.push({ x, z, yaw: Math.atan2(normal.x, normal.z), scale: 0.72 + (index % 3) * 0.08 });
      }
    }
    if (/OCEAN/.test(path.name) && path.length > 74) {
      for (let distance = 30, terraceIndex = 0;
        distance < path.length - 20 && cafePlacements.length < 14;
        distance += 58, terraceIndex++) {
        const sample = pointAlongStreet(path.points, distance);
        if (!sample) continue;
        const sampleNormal = { x: -sample.tangent.z, z: sample.tangent.x };
        const buildingSide = sampleNormal.x > 0 ? -1 : 1;
        const sidewalkOffset = path.halfWidth + 2.05;
        const px = sample.x + sampleNormal.x * sidewalkOffset * buildingSide;
        const pz = sample.z + sampleNormal.z * sidewalkOffset * buildingSide;
        cafePlacements.push({
          x: px, z: pz, yaw: Math.atan2(-sample.tangent.z, sample.tangent.x),
          variation: terraceIndex % 4
        });
        if (parkingPlacements.length < 5 && terraceIndex % 2 === 0) {
          const curbSide = -buildingSide;
          const parkingOffset = Math.max(3.8, path.halfWidth - 1.65);
          parkingPlacements.push({
            x: sample.x + sampleNormal.x * parkingOffset * curbSide,
            z: sample.z + sampleNormal.z * parkingOffset * curbSide,
            yaw: Math.atan2(-sample.tangent.z, sample.tangent.x)
          });
        }
      }
    }
  }
  addInstancedStreetLampBatch(scene, lampPlacements, lamps, metalMaterial);
  addOceanDriveCafeTerraces(scene, cafePlacements);
  console.info("[Miami streets] " + paths.length + " centerline segments, " +
    pavementEdgeMatchedRoads + " roads with 2022 pavement-edge width matches, " +
    intersections + " junction crossings, " + lampCount + " lamps, " +
    cafePlacements.length + " cafe terraces and " + treePlacements.length + " tree placements.");
  return { count: paths.length, intersections, treePlacements, lamps, cafePlacements, parkingPlacements, pavementEdgeFeatureCount, pavementEdgeMatchedRoads };
}


function addOSMBlockGeometry(scene, urbanContext, sidewalkMaterial) {
  const pathGeometries = [];
  let pathCount = 0;
  for (const feature of urbanContext?.osmPaths || []) {
    const highway = String(feature.properties?.highway || "");
    const points = cleanStreetPath((feature.geometry.coordinates || []).map((coordinate) => {
      const local = longitudeLatitudeToLocalGround(Number(coordinate[0]), Number(coordinate[1]));
      return { x: local.x, z: -local.northing };
    }));
    if (points.length < 2) continue;
    const width = highway === "service" || highway === "living_street" ? 2.9
      : highway === "pedestrian" ? 2.2 : highway === "footway" ? 1.65 : 1.35;
    const geometry = makeRibbonGeometry(buildStreetRibbon(points, width * 0.5, 0.038));
    if (geometry) { pathGeometries.push(geometry); pathCount++; }
  }
  if (pathGeometries.length) {
    const merged = mergeGeometries(pathGeometries, false);
    pathGeometries.forEach((geometry) => geometry.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      const paths = new THREE.Mesh(merged, sidewalkMaterial);
      paths.name = "OpenStreetMap block-scale service alleys and pedestrian passages";
      paths.receiveShadow = true; scene.add(paths);
    }
  }

  const greenMaterial = new THREE.MeshStandardMaterial({
    color: 0x59774e, roughness: 0.98, metalness: 0
  });
  const shrubMaterial = new THREE.MeshStandardMaterial({ color: 0x3d6645, roughness: 0.96 });
  const shrubGeometry = new THREE.SphereGeometry(0.42, 9, 7);
  const openSpaceGeometries = [];
  const shrubPlacements = [];
  let openSpaceCount = 0;
  for (const feature of urbanContext?.openSpaces || []) {
    const geometryData = feature.geometry;
    const polygons = geometryData.type === "Polygon" ? [geometryData.coordinates] : geometryData.coordinates;
    for (const polygon of polygons || []) {
      const exterior = ringToPath(polygon?.[0], THREE.Shape);
      if (!exterior) continue;
      const area = polygonFootprintArea(exterior.points);
      if (area < 12 || area > 2400) continue;
      const shape = exterior.path;
      for (const holeRing of (polygon || []).slice(1)) {
        const hole = ringToPath(holeRing, THREE.Path);
        if (hole) shape.holes.push(hole.path);
      }
      const geometry = new THREE.ShapeGeometry(shape, 1);
      geometry.rotateX(-Math.PI / 2);
      geometry.computeVertexNormals();
      openSpaceGeometries.push(geometry);
      openSpaceCount++;

      const centerX = exterior.points.reduce((total, point) => total + point.x, 0) / exterior.points.length;
      const centerZ = -exterior.points.reduce((total, point) => total + point.y, 0) / exterior.points.length;
      const shrubCount = area > 500 ? 4 : 2;
      for (let index = 0; index < shrubCount; index++) {
        const angle = (index / shrubCount) * Math.PI * 2;
        shrubPlacements.push({
          x: centerX + Math.cos(angle) * 1.15,
          z: centerZ + Math.sin(angle) * 1.15,
          sx: 1.25, sy: 0.85, sz: 0.9, yaw: angle
        });
      }
    }
  }
  if (openSpaceGeometries.length) {
    const merged = mergeGeometries(openSpaceGeometries, false);
    openSpaceGeometries.forEach((geometry) => geometry.dispose());
    if (merged) {
      const patches = new THREE.Mesh(merged, greenMaterial);
      patches.position.y = 0.035;
      patches.name = "Batched mapped South Beach pocket gardens and grass verges";
      patches.receiveShadow = true; scene.add(patches);
    }
  }
  if (shrubPlacements.length) {
    const shrubs = new THREE.InstancedMesh(shrubGeometry, shrubMaterial, shrubPlacements.length);
    const dummy = new THREE.Object3D();
    shrubPlacements.forEach((placement, index) => {
      dummy.position.set(placement.x, 0.34, placement.z);
      dummy.rotation.y = placement.yaw;
      dummy.scale.set(placement.sx, placement.sy, placement.sz);
      dummy.updateMatrix(); shrubs.setMatrixAt(index, dummy.matrix);
    });
    shrubs.instanceMatrix.needsUpdate = true;
    shrubs.castShadow = true; shrubs.receiveShadow = true;
    shrubs.name = "Instanced mapped courtyard sea-grape planting";
    scene.add(shrubs);
  }
  console.info("[South Beach blocks] " + pathCount + " mapped block paths, " +
    openSpaceCount + " green courtyard / garden polygons and " +
    shrubPlacements.length + " instanced shrubs.");
  return { paths: pathCount, openSpaces: openSpaceCount, shrubs: shrubPlacements.length };
}

function addBeachTower(scene, x, z, number) {
  const tower = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({ color: number % 2 ? 0xf0dfb6 : 0xe3b4a0, roughness: 0.78 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2e9d9, roughness: 0.8 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x397c83, roughness: 0.62 });
  const roof = new THREE.MeshStandardMaterial({ color: 0xc45b4e, roughness: 0.68 });
  const beam = (w, h, d, px, py, pz, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(px, py, pz); mesh.castShadow = true; mesh.receiveShadow = true;
    tower.add(mesh); return mesh;
  };
  for (const px of [-0.95, 0.95]) for (const pz of [-0.85, 0.85]) beam(0.12, 2.15, 0.12, px, 1.08, pz, white);
  beam(2.25, 0.16, 2.05, 0, 2.15, 0, timber);
  beam(1.8, 0.85, 0.13, 0, 2.72, -0.84, blue);
  beam(1.8, 0.85, 0.13, 0, 2.72, 0.84, blue);
  beam(0.13, 0.85, 1.55, -0.9, 2.72, 0, white);
  beam(0.13, 0.85, 1.55, 0.9, 2.72, 0, white);
  beam(2.55, 0.13, 2.3, 0, 3.2, 0, white);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.8, 4),
    roof);
  canopy.position.set(0, 3.65, 0); canopy.rotation.y = Math.PI / 4;
  canopy.castShadow = true; tower.add(canopy);
  for (const side of [-1, 1]) {
    const ladderRail = beam(0.07, 1.65, 0.07, side * 0.43, 0.83, 1.04, white);
    ladderRail.rotation.x = -0.16;
  }
  for (let rung = 0; rung < 5; rung++) beam(0.9, 0.055, 0.07, 0, 0.28 + rung * 0.32, 1.02, timber);
  const label = document.createElement("canvas");
  label.width = 256; label.height = 96;
  const context = label.getContext("2d");
  context.fillStyle = "#1d5e66"; context.fillRect(0, 0, 256, 96);
  context.fillStyle = "#fff4df"; context.font = "bold 38px Arial";
  context.textAlign = "center"; context.textBaseline = "middle";
  context.fillText("LIFEGUARD " + String(number).padStart(2, "0"), 128, 48);
  const labelTexture = new THREE.CanvasTexture(label); labelTexture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.46),
    new THREE.MeshBasicMaterial({ map: labelTexture, side: THREE.DoubleSide }));
  sign.position.set(0, 2.55, 0.92); tower.add(sign);
  tower.position.set(x, 0, z); scene.add(tower);
}

function addLummusPark(scene) {
  const lawnMaterial = new THREE.MeshStandardMaterial({ color: 0x56734a, roughness: 0.98 });
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(19, 650), lawnMaterial);
  lawn.rotation.x = -Math.PI / 2; lawn.position.set(18.5, 0.008, 0);
  lawn.receiveShadow = true; lawn.name = "Lummus Park coastal lawn"; scene.add(lawn);

  const bladeA = new THREE.PlaneGeometry(0.14, 0.42);
  bladeA.translate(0, 0.21, 0);
  const bladeB = bladeA.clone(); bladeB.rotateY(Math.PI / 2);
  const blades = mergeGeometries([bladeA, bladeB], false);
  const grass = new THREE.InstancedMesh(blades,
    new THREE.MeshStandardMaterial({ color: 0x78945e, roughness: 1, side: THREE.DoubleSide }), 1120);
  grass.name = "Instanced Lummus Park grass tufts";
  const dummy = new THREE.Object3D();
  let seed = 214748;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let index = 0; index < grass.count; index++) {
    dummy.position.set(9.5 + random() * 18, 0.02, -318 + random() * 636);
    dummy.rotation.y = random() * Math.PI;
    const scale = 0.42 + random() * 0.68;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix(); grass.setMatrixAt(index, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true; grass.castShadow = false; grass.receiveShadow = true;
  scene.add(grass);

  const shrubGeometry = new THREE.SphereGeometry(0.62, 8, 6);
  const shrubs = new THREE.InstancedMesh(shrubGeometry,
    new THREE.MeshStandardMaterial({ color: 0x3f6546, roughness: 0.96 }), 92);
  for (let index = 0; index < shrubs.count; index++) {
    const z = -313 + index * 6.85;
    dummy.position.set(25.2 + random() * 1.0, 0.42, z);
    dummy.scale.set(1.1 + random() * 0.6, 0.72 + random() * 0.35, 0.72 + random() * 0.3);
    dummy.rotation.y = random() * Math.PI;
    dummy.updateMatrix(); shrubs.setMatrixAt(index, dummy.matrix);
  }
  shrubs.instanceMatrix.needsUpdate = true; shrubs.castShadow = true; shrubs.receiveShadow = true;
  shrubs.name = "Sea grape planting along the park edge"; scene.add(shrubs);
}

function addBeachFurniture(scene) {
  const umbrellaCount = 24;
  const chairCount = umbrellaCount * 2;
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xe7ddc8, roughness: 0.8 });
  const chairMaterial = new THREE.MeshStandardMaterial({ color: 0xd8dfd8, roughness: 0.74 });
  const umbrellaColors = [0xe8d1ae, 0x327b7a, 0xc96e5e, 0xf0e8d5];
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.035, 0.045, 2.05, 8, 2), poleMaterial, umbrellaCount
  );
  const canopyMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.76, side: THREE.DoubleSide
  });
  const canopies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.65, 0.48, 12, 2), canopyMaterial, umbrellaCount
  );
  const beds = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.72, 0.1, 1.72), chairMaterial, chairCount
  );
  const backs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.72, 0.08, 0.8), chairMaterial, chairCount
  );
  const dummy = new THREE.Object3D();
  const base = new THREE.Vector3();
  const rotateOffset = (localX, localZ, yaw) =>
    new THREE.Vector3(localX, 0, localZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

  for (let index = 0; index < umbrellaCount; index++) {
    const x = 47 + (index % 4) * 10.2 + (index % 2) * 1.5;
    const z = -255 + Math.floor(index / 4) * 102 + (index % 3) * 8;
    const yaw = (index % 3) * 0.18;
    base.set(x, 0, z);

    dummy.position.copy(base).add(new THREE.Vector3(0, 1.03, 0));
    dummy.rotation.set(0, yaw, 0); dummy.updateMatrix();
    poles.setMatrixAt(index, dummy.matrix);

    dummy.position.copy(base).add(new THREE.Vector3(0, 2.02, 0));
    dummy.rotation.set(0, yaw, 0); dummy.updateMatrix();
    canopies.setMatrixAt(index, dummy.matrix);
    canopies.setColorAt(index, new THREE.Color(umbrellaColors[index % umbrellaColors.length]));

    for (let chair = 0; chair < 2; chair++) {
      const slot = index * 2 + chair;
      const side = (chair - 0.5) * 1.85;
      const bedOffset = rotateOffset(side, 1.52, yaw);
      dummy.position.set(x + bedOffset.x, 0.25, z + bedOffset.z);
      dummy.rotation.set(-0.08, yaw, 0); dummy.updateMatrix();
      beds.setMatrixAt(slot, dummy.matrix);

      const backOffset = rotateOffset(side, 2.1, yaw);
      dummy.position.set(x + backOffset.x, 0.55, z + backOffset.z);
      dummy.rotation.set(-0.36, yaw, 0); dummy.updateMatrix();
      backs.setMatrixAt(slot, dummy.matrix);
    }
  }
  for (const mesh of [poles, canopies, beds, backs]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  poles.name = "Instanced Miami Beach umbrella poles";
  canopies.name = "Instanced color-varied beach umbrellas";
  beds.name = "Instanced beach lounger cushions";
  backs.name = "Instanced beach lounger backs";

  addBeachTower(scene, 79, -285, 3);
  addBeachTower(scene, 79, -95, 4);
  addBeachTower(scene, 79, 95, 5);
  addBeachTower(scene, 79, 285, 6);
}

const ATLANTIC_WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uStorm;
  uniform mat4 uReflectionMatrix;
  uniform vec2 uWind;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec2 vWaveUv;
  varying vec4 vReflectionCoord;
  float waveHeight(vec2 p, float t) {
    return sin(p.x * 0.055 + t * 0.62) * 0.18
      + sin(p.y * 0.11 - t * 0.48) * 0.085
      + sin((p.x + p.y) * 0.19 + t * 0.83) * 0.04
      + sin(p.x * 0.42 - p.y * 0.37 + t * 1.8) * 0.012;
  }
  void main() {
    vec3 displaced = position;
    float t = uTime * (1.0 + uStorm * 0.52);
    vec2 p = position.xy - uWind * uTime * 0.045;
    float stormGain = 1.0 + uStorm * 0.62;
    displaced.z += waveHeight(p, t) * stormGain;
    float slopeX = (cos(p.x * 0.055 + t * 0.62) * 0.055 * 0.18
      + cos((p.x + p.y) * 0.19 + t * 0.83) * 0.19 * 0.04
      + cos(p.x * 0.42 - p.y * 0.37 + t * 1.8) * 0.42 * 0.012) * stormGain;
    float slopeY = (cos(p.y * 0.11 - t * 0.48) * 0.11 * 0.085
      + cos((p.x + p.y) * 0.19 + t * 0.83) * 0.19 * 0.04
      - cos(p.x * 0.42 - p.y * 0.37 + t * 1.8) * 0.37 * 0.012) * stormGain;
    vec3 localNormal = normalize(vec3(-slopeX, -slopeY, 1.0));
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
    vReflectionCoord = uReflectionMatrix * worldPosition;
    vWaveUv = p * 0.035;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const ATLANTIC_WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform sampler2D uReflectionMap;
  uniform float uDay;
  uniform float uRain;
  uniform float uStorm;
  uniform vec3 uSunDirection;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec2 vWaveUv;
  varying vec4 vReflectionCoord;
  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    vec3 sunDirection = normalize(uSunDirection);
    float depth = clamp((vWorldPosition.x - 103.0) / 540.0, 0.0, 1.0);
    vec3 nightNear = vec3(0.008, 0.074, 0.102);
    vec3 nightDeep = vec3(0.004, 0.025, 0.050);
    vec3 dayNear = vec3(0.055, 0.285, 0.315);
    vec3 dayDeep = vec3(0.012, 0.105, 0.175);
    vec3 shallow = mix(nightNear, dayNear, uDay);
    vec3 deep = mix(nightDeep, dayDeep, uDay);
    vec3 color = mix(shallow, deep, smoothstep(0.02, 1.0, depth) * 0.88);
    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 4.0);
    vec3 reflectedSky = mix(vec3(0.012, 0.034, 0.068), vec3(0.34, 0.56, 0.65), uDay);
    color = mix(color, reflectedSky, fresnel * 0.48);
    vec3 planarReflection = texture2DProj(uReflectionMap, vReflectionCoord).rgb;
    color = mix(color, planarReflection, clamp(fresnel * 0.58 + 0.035, 0.0, 0.64));
    float specularPower = mix(128.0, 28.0, uRain);
    specularPower = mix(specularPower, 18.0, uStorm * 0.72);
    float specular = pow(max(dot(reflect(-sunDirection, normal), viewDirection), 0.0), specularPower);
    color += vec3(1.0, 0.77, 0.55) * specular * mix(0.22, 0.065, uRain) * mix(0.24, 1.0, uDay);
    float rippleLines = sin(vWorldPosition.x * 0.23 + vWorldPosition.z * 0.31 + uTime * 1.2);
    float microTexture = sin(vWorldPosition.x * 0.72 - vWorldPosition.z * 0.48 + uTime * 2.1);
    color += vec3(0.012, 0.027, 0.034) * rippleLines * 0.22;
    color += vec3(0.018, 0.033, 0.039) * microTexture * 0.08;
    color += vec3(0.012, 0.028, 0.036) * sin(vWorldPosition.x * 0.095 - vWorldPosition.z * 0.12 + uTime * 2.7) * uStorm * 0.055;
    float shoreLine = 103.0 + sin(vWorldPosition.z * 0.055 + uTime * 0.56) * 1.1;
    float shoreDistance = abs(vWorldPosition.x - shoreLine);
    float shoreBand = 1.0 - smoothstep(0.28, 3.4, shoreDistance);
    float foamPattern = 0.55 + 0.25 * sin(vWorldPosition.z * 0.34 + uTime * 1.7)
      + 0.12 * sin(vWorldPosition.z * 0.91 - uTime * 2.3);
    float waveCrest = smoothstep(0.16, 0.3, abs(normal.x) + abs(normal.z));
    float foam = clamp(shoreBand * foamPattern + waveCrest * 0.035, 0.0, 0.82);
    color = mix(color, vec3(0.66, 0.82, 0.79), foam * mix(0.78, 0.48, uRain));
    vec3 hazeColor = mix(vec3(0.014, 0.035, 0.066), vec3(0.43, 0.64, 0.70), uDay);
    color = mix(color, hazeColor, smoothstep(0.82, 1.0, depth) * 0.42);
    gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
  }
`;

function addBeachDistrict(scene, deckMaterial, sandMaterial) {
  addLummusPark(scene);
  const boardwalkGeometry = new THREE.PlaneGeometry(7, 650);
  boardwalkGeometry.setAttribute("uv2", boardwalkGeometry.attributes.uv.clone());
  const boardwalk = new THREE.Mesh(boardwalkGeometry, deckMaterial);
  boardwalk.rotation.x = -Math.PI / 2;
  boardwalk.position.set(31, 0.026, 0); boardwalk.receiveShadow = true; scene.add(boardwalk);
  const sandGeometry = new THREE.PlaneGeometry(74, 650);
  sandGeometry.setAttribute("uv2", sandGeometry.attributes.uv.clone());
  const sand = new THREE.Mesh(sandGeometry, sandMaterial);
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(66, -0.105, 0); sand.receiveShadow = true; scene.add(sand);

  const foamPoints = [];
  for (let index = 0; index <= 80; index++) {
    const z = -315 + index * 7.875;
    foamPoints.push({ x: 103 + Math.sin(z * 0.055) * 1.4, z });
  }
  const foamGeometry = makeRibbonGeometry(buildStreetRibbon(foamPoints, 0.28, -0.083));
  if (foamGeometry) {
    const foam = new THREE.Mesh(foamGeometry, new THREE.MeshBasicMaterial({
      color: 0xc9e0d8, transparent: true, opacity: 0.34, depthWrite: false
    }));
    foam.name = "Soft Atlantic shore foam"; scene.add(foam);
  }

  const waterGeometry = new THREE.PlaneGeometry(540, 680, 110, 136);
  const waterReflector = new Reflector(new THREE.PlaneGeometry(540, 680), {
    clipBias: 0.003,
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    color: 0x405c65
  });
  waterReflector.rotation.x = -Math.PI / 2;
  waterReflector.position.set(370, -0.72, 0);
  // Render the capture first as a depth-write-free underlay; the displaced ocean surface covers it.
  waterReflector.material.transparent = false;
  waterReflector.material.depthWrite = false;
  waterReflector.renderOrder = -1;
  waterReflector.name = "Atlantic planar scene reflection capture";
  scene.add(waterReflector);

  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReflectionMap: { value: waterReflector.getRenderTarget().texture },
      uReflectionMatrix: { value: waterReflector.material.uniforms.textureMatrix.value },
      uDay: { value: 0 },
      uRain: { value: 0 },
      uStorm: { value: 0 },
      uWind: { value: new THREE.Vector2(0.34, 0.16) },
      uSunDirection: { value: new THREE.Vector3(-76, 132, 104).normalize() }
    },
    vertexShader: ATLANTIC_WATER_VERTEX_SHADER,
    fragmentShader: ATLANTIC_WATER_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.set(370, -0.15, 0);
  water.receiveShadow = true;
  water.name = "Atlantic water — real planar scene reflection, Fresnel, multi-scale waves and shoreline foam";
  scene.add(water);
  const renderPlanarCapture = waterReflector.onBeforeRender;
  waterReflector.onBeforeRender = function(renderer, activeScene, activeCamera) {
    const wasVisible = water.visible;
    water.visible = false;
    try {
      renderPlanarCapture.call(this, renderer, activeScene, activeCamera);
      waterMaterial.uniforms.uReflectionMap.value = this.material.uniforms.tDiffuse.value;
      waterMaterial.uniforms.uReflectionMatrix.value.copy(this.material.uniforms.textureMatrix.value);
    } finally {
      water.visible = wasVisible;
    }
  };

  addBeachFurniture(scene);
  return {
    update(elapsed) {
      waterMaterial.uniforms.uTime.value = elapsed;
    },
    setEnvironment(isDay, isRain, weather = "clear") {
      const wind = weather === "storm" ? new THREE.Vector2(7.2, -3.1)
        : weather === "rain" ? new THREE.Vector2(2.4, -0.7)
          : weather === "mist" ? new THREE.Vector2(0.18, 0.12) : new THREE.Vector2(0.34, 0.16);
      waterMaterial.uniforms.uDay.value = isDay ? 1 : 0;
      waterMaterial.uniforms.uRain.value = isRain ? 1 : 0;
      waterMaterial.uniforms.uStorm.value = weather === "storm" ? 1 : 0;
      waterMaterial.uniforms.uWind.value.copy(wind);
    }
  };
}

export async function createWorld(scene, physics, onStatus) {
  onStatus("South Beach street grid and PBR surfaces…");
  const asphalt = loadPbr("asphalt", 14, 9);
  const concrete = loadPbr("concrete", 8, 7);
  const pavers = loadPbr("pavers", 8, 7);
  const deck = loadPbr("deck", 4, 92);
  const sandMaps = loadPbr("sand", 38, 190);
  const metalMaps = loadPbr("metal", 2, 2);
  const metalMaterial = new THREE.MeshPhysicalMaterial({
    map: metalMaps.color, normalMap: metalMaps.normal, roughnessMap: metalMaps.roughness,
    metalnessMap: metalMaps.metalness, aoMap: metalMaps.ao,
    bumpMap: metalMaps.displacement, bumpScale: 0.012,
    color: 0xc7cecb, metalness: 0.84, roughness: 0.48,
    clearcoat: 0.24, clearcoatRoughness: 0.34, envMapIntensity: 1.24
  });
  enhancePhotorealMaterial(metalMaterial, { kind: "metal", environmentIntensity: 1.24 });
  const asphaltMaterial = new THREE.MeshPhysicalMaterial({
    map: asphalt.color, normalMap: asphalt.normal, roughnessMap: asphalt.roughness,
    aoMap: asphalt.ao, bumpMap: asphalt.displacement, bumpScale: 0.008,
    roughness: 0.72, metalness: 0.025, color: 0x92999a,
    clearcoat: 0.08, clearcoatRoughness: 0.62, envMapIntensity: 0.78
  });
  enhancePhotorealMaterial(asphaltMaterial, { kind: "pavement", environmentIntensity: 0.78 });
  const concreteMaterial = new THREE.MeshPhysicalMaterial({
    map: concrete.color, normalMap: concrete.normal, roughnessMap: concrete.roughness,
    aoMap: concrete.ao, aoMapIntensity: 0.78, roughness: 0.86, metalness: 0.0,
    color: 0xb1ada3, clearcoat: 0.035, clearcoatRoughness: 0.82, envMapIntensity: 0.62
  });
  enhancePhotorealMaterial(concreteMaterial, { kind: "roof", environmentIntensity: 0.62 });
  const sidewalkMaterial = new THREE.MeshPhysicalMaterial({
    map: pavers.color, normalMap: pavers.normal, roughnessMap: pavers.roughness,
    roughness: 0.9, metalness: 0.008, color: 0xe0ddd4,
    clearcoat: 0.025, clearcoatRoughness: 0.84, envMapIntensity: 0.72
  });
  enhancePhotorealMaterial(sidewalkMaterial, { kind: "pavement", environmentIntensity: 0.72 });
  const deckMaterial = new THREE.MeshPhysicalMaterial({
    map: deck.color, normalMap: deck.normal, roughnessMap: deck.roughness,
    roughness: 0.86, metalness: 0.008, color: 0xe1d1b4,
    clearcoat: 0.035, clearcoatRoughness: 0.78, envMapIntensity: 0.58
  });
  enhancePhotorealMaterial(deckMaterial, { kind: "pavement", environmentIntensity: 0.58 });
  const sandMaterial = new THREE.MeshStandardMaterial({
    map: sandMaps.color, normalMap: sandMaps.normal, roughnessMap: sandMaps.roughness,
    roughness: 0.98, metalness: 0.0, color: 0xe5d4ad
  });
  enhancePhotorealMaterial(sandMaterial, { kind: "pavement", environmentIntensity: 0.42 });
  const fallbackStreetGroup = new THREE.Group();
  fallbackStreetGroup.name = "Hand-authored street fallback — hidden when county centerlines load";
  scene.add(fallbackStreetGroup);
  const roadGeometry = new THREE.PlaneGeometry(860, 20);
  roadGeometry.setAttribute("uv2", roadGeometry.attributes.uv.clone());
  const road = new THREE.Mesh(roadGeometry, asphaltMaterial);
  road.rotation.x = -Math.PI / 2; road.position.y = 0.005; road.receiveShadow = true;
  fallbackStreetGroup.add(road);
  const sidewalkGeometry = new THREE.PlaneGeometry(860, 8);
  sidewalkGeometry.setAttribute("uv2", sidewalkGeometry.attributes.uv.clone());
  const sidewalkNorth = new THREE.Mesh(sidewalkGeometry, sidewalkMaterial);
  sidewalkNorth.rotation.x = -Math.PI / 2; sidewalkNorth.position.set(0, 0.02, -13.5);
  sidewalkNorth.receiveShadow = true; fallbackStreetGroup.add(sidewalkNorth);
  const sidewalkSouth = sidewalkNorth.clone(); sidewalkSouth.position.z = 13.5;
  fallbackStreetGroup.add(sidewalkSouth);
  addGround(physics, 900, 720, 0, 0, 0);
  // Stop cars and the first-person capsule at the Atlantic waterline instead of walking on the sea plane.
  addStaticBuildingBox(physics, 106, 0, 2, 660, 10);

  const curbMat = new THREE.MeshStandardMaterial({ color: 0xaaa79f, roughness: 0.9 });
  const curbGeometry = new THREE.BoxGeometry(860, 0.24, 0.32);
  for (const z of [-10.15, 10.15]) {
    const curb = new THREE.Mesh(curbGeometry, curbMat);
    curb.position.set(0, 0.12, z); curb.castShadow = true; curb.receiveShadow = true;
    fallbackStreetGroup.add(curb);
  }
  const jointGeometry = new THREE.BoxGeometry(0.035, 0.012, 7.2);
  const jointMaterial = new THREE.MeshStandardMaterial({ color: 0x797c78, roughness: 1 });
  const jointCount = 2 * Math.ceil((858) / 2.2);
  const joints = new THREE.InstancedMesh(jointGeometry, jointMaterial, jointCount);
  const jointDummy = new THREE.Object3D();
  let jointIndex = 0;
  for (const z of [-13.5, 13.5]) {
    for (let x = -428; x < 430; x += 2.2) {
      jointDummy.position.set(x, 0.035, z);
      jointDummy.updateMatrix();
      joints.setMatrixAt(jointIndex++, jointDummy.matrix);
    }
  }
  joints.count = jointIndex;
  joints.instanceMatrix.needsUpdate = true;
  joints.receiveShadow = true;
  fallbackStreetGroup.add(joints);

  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd9d1b6, roughness: 0.85 });
  const dashGeometry = new THREE.BoxGeometry(3.4, 0.018, 0.12);
  const dashCount = Math.ceil((858) / 8);
  const dashes = new THREE.InstancedMesh(dashGeometry, lineMat, dashCount);
  const dashDummy = new THREE.Object3D();
  let dashIndex = 0;
  for (let x = -428; x < 430; x += 8) {
    dashDummy.position.set(x, 0.014, 0);
    dashDummy.updateMatrix();
    dashes.setMatrixAt(dashIndex++, dashDummy.matrix);
  }
  dashes.count = dashIndex;
  dashes.instanceMatrix.needsUpdate = true;
  fallbackStreetGroup.add(dashes);
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9ad49, roughness: 0.82 });
  addRoadMark(fallbackStreetGroup, 0, -0.18, 860, 0.07, yellow);
  addRoadMark(fallbackStreetGroup, 0, 0.18, 860, 0.07, yellow);

  let streetNetwork = null;
  try {
    onStatus("Loading Miami-Dade street centerlines and building walkable sidewalks…");
    streetNetwork = await addMiamiStreetNetwork(scene, asphaltMaterial, sidewalkMaterial, metalMaterial, onStatus);
    fallbackStreetGroup.visible = false;
  } catch (error) {
    console.warn("[Miami-Dade streets]", error);
    onStatus("County street data unavailable; retaining the expanded local street fallback…");
  }

  onStatus("Matching parcel lines, historic properties and real storefront names…");
  const urbanContext = await loadUrbanContext();
  const blockDetails = addOSMBlockGeometry(scene, urbanContext, sidewalkMaterial);

  let buildingsLoaded = 0;
  let buildingSource = "art-deco-fallback";
  let architectureStats = { osmMatched: 0, hotelMatched: 0, historicMatched: 0, rooftopCount: 0 };
  let lod2UniqueIds = new Set();
  let lod2Bounds = [];
  let lod2Available = false;
  try {
    const lod2 = await addMiamiLod2Buildings(scene, physics, onStatus, urbanContext);
    buildingsLoaded += lod2.count;
    lod2UniqueIds = lod2.ids;
    lod2Bounds = lod2.bounds;
    architectureStats = lod2;
    lod2Available = true;
    buildingSource = "miami-dade-lod2";
  } catch (error) {
    console.warn("[Miami-Dade LOD2]", error);
    onStatus("LOD2 service unavailable; using 2018 county footprints…");
  }
  try {
    const footprintResult = await addMiamiBuildingFootprints(
      scene, physics, onStatus, lod2UniqueIds, lod2Bounds, urbanContext
    );
    buildingsLoaded += footprintResult.count;
    if (footprintResult.count && lod2Available) buildingSource = "miami-dade-lod2+2018-footprint-gapfill";
    else if (footprintResult.count) buildingSource = "miami-dade-2018-footprints";
  } catch (error) {
    console.warn("[Miami-Dade 2018 footprint gap-fill]", error);
  }
  if (buildingsLoaded === 0) {
    buildingSource = "generic-glb-fallback";
    onStatus("County 3D data unavailable; loading licensed Art Deco fallback models…");
    const fallbackBuildings = [
      { x: -78, z: -28, name: "art-deco-apartment-building.glb", h: 24, w: 18, d: 12, yaw: 0 },
      { x: -45, z: -31, name: "art-deco-house.glb", h: 15, w: 23, d: 17, yaw: Math.PI },
      { x: -10, z: -30, name: "art-deco-apartment-building.glb", h: 28, w: 19, d: 13, yaw: 0 },
      { x: 29, z: -32, name: "art-deco-house.glb", h: 16, w: 23, d: 17, yaw: Math.PI },
      { x: 69, z: -34, name: "art-deco-skyscraper.glb", h: 62, w: 21, d: 17, yaw: 0 },
      { x: -66, z: 31, name: "art-deco-house.glb", h: 16, w: 23, d: 17, yaw: Math.PI },
      { x: -31, z: 30, name: "art-deco-apartment-building.glb", h: 26, w: 19, d: 14, yaw: 0 },
      { x: 8, z: 31, name: "art-deco-house.glb", h: 15, w: 23, d: 17, yaw: Math.PI },
      { x: 43, z: 32, name: "art-deco-apartment-building.glb", h: 30, w: 20, d: 13, yaw: 0 }
    ];
    const fallbackResults = await Promise.allSettled(fallbackBuildings.map((spec) =>
      addBuilding(scene, physics, spec, spec.name, spec.h)
    ));
    buildingsLoaded = fallbackResults.filter((result) => result.status === "fulfilled").length;
    fallbackResults.forEach((result) => {
      if (result.status === "rejected") console.warn("[building asset]", result.reason);
    });
  }

  onStatus("Instanced palm canopy and street furniture…");
  const palmPositions = [];
  for (let x = -380; x <= 380; x += 26) {
    palmPositions.push({ x, z: -17.4, yaw: Math.PI });
    palmPositions.push({ x: x + 8, z: 17.4, yaw: 0, scale: 0.92 });
  }
  if (streetNetwork?.treePlacements?.length) {
    palmPositions.push(...streetNetwork.treePlacements);
  }
  let palmInstances = [];
  try { palmInstances = await addInstancedPalms(scene, palmPositions); }
  catch (error) { console.warn("[palm asset]", error); }
  const lamps = [...(streetNetwork?.lamps || [])];
  addStreetFurniture(scene, lamps, metalMaterial);

  onStatus("Building Lummus Park, timber boardwalk, photogrammetry sand and Atlantic shore…");
  const beachDistrict = addBeachDistrict(scene, deckMaterial, sandMaterial);

  onStatus("Vehicle and evidence objects…");
  let vehicle = null, vehicleMesh = null;
  try {
    const carGltf = await loadGLB("realistic-modern-car.glb");
    vehicleMesh = carGltf.scene;
    normalizeModel(vehicleMesh, 1.55);
    vehicleMesh.position.set(-8, 0, 5.4); vehicleMesh.rotation.y = Math.PI;
    enhanceModelMaterials(vehicleMesh, "paint");
    scene.add(vehicleMesh);
    vehicle = { ...createVehicleBody(physics, -8, 5.4), mesh: vehicleMesh, yaw: Math.PI, speed: 0, length: 4.3 };
    for (const [index, placement] of (streetNetwork?.parkingPlacements || []).slice(0, 4).entries()) {
      const parked = vehicleMesh.clone(true);
      parked.position.set(placement.x, 0, placement.z);
      parked.rotation.y = placement.yaw + (index % 2 ? Math.PI : 0);
      parked.name = "Parked South Beach curbside vehicle";
      scene.add(parked);
    }
  } catch (error) { console.warn("[vehicle asset]", error); }

  const traffic = [];
  if (vehicleMesh) for (let i = 0; i < 2; i++) {
    const car = vehicleMesh.clone(true);
    car.position.set(-75 + i * 82, 0, i === 0 ? -2.35 : 2.35);
    car.rotation.y = i === 0 ? 0 : Math.PI;
    scene.add(car);
    traffic.push({ mesh: car, x: car.position.x, z: car.position.z, dir: i === 0 ? 1 : -1, phase: i * 0.45 });
  }
  const interactables = addEvidence(scene, [
    { x: 14, z: 6.8, kind: "photograph", title: "Saltwater Photograph", description: "Islanmış fotoğrafın arkasında Solana Hotel'in mühürü ve 22:14 saati var. Karede, otele girmeden önce aynı beyaz sedanın sahil yolunda beklediği görülüyor." },
    { x: 43, z: -6.8, kind: "memory-card", title: "Recovered Camera Card", description: "Güvenlik kamerasından çıkan kartta silinmiş bir kayıt kurtarıldı. Plakanın son karakterleri 904 numaralı odaya ait servis fişiyle eşleşiyor." },
    { x: 83, z: 6.8, kind: "keycard", title: "The Room Key", description: "Solana Hotel'in 904 numaralı odasına ait anahtar kart. Manyetik iz, fotoğraftaki saatten üç dakika sonra kullanıldığını gösteriyor." },
    { x: -48, z: -6.8, kind: "ledger", title: "Harbor Ledger", description: "Servis yolundaki defterde gece teslimatları ve sahte oda numaraları var. Son sayfada aynı sedanın limana yaptığı iki sefer kaydedilmiş." },
    { x: -82, z: 6.8, kind: "recorder", title: "Voice Memo", description: "Küçük ses kayıt cihazında kesilmiş bir mesaj var: 'Gelgit çekilmeden önce kuzey iskelesine getir.' Dosya, olayın yalnızca otelle sınırlı olmadığını gösteriyor." }
  ]);
  return {
    playerSpawn: { x: -14, z: 7.5 }, vehicle, traffic, interactables, lamps, buildingsLoaded, buildingSource,
    namedBuildings: architectureStats.osmMatched,
    hotelMatches: architectureStats.hotelMatched,
    historicBuildingMatches: architectureStats.historicMatched,
    rooftopUnits: architectureStats.rooftopCount,
    parcelCount: urbanContext.parcels.length,
    historicSiteCount: urbanContext.historicSites.length,
    historicDistrictCount: urbanContext.historicDistricts.length,
    mappedBlockPaths: blockDetails.paths,
    plantedCourtyards: blockDetails.openSpaces,
    streetCount: streetNetwork?.count || 0,
    pavementEdgeFeatureCount: streetNetwork?.pavementEdgeFeatureCount || 0,
    pavementEdgeMatchedRoads: streetNetwork?.pavementEdgeMatchedRoads || 0,
    streetIntersections: streetNetwork?.intersections || 0,
    cafeTerraces: streetNetwork?.cafePlacements?.length || 0,
    parkedCars: Math.min(4, streetNetwork?.parkingPlacements?.length || 0),
    palmsLoaded: palmInstances.length > 0,
    setEnvironment(day, wet, weather = "clear") {
      beachDistrict.setEnvironment(day, wet, weather);
      architectureStats.setDayEnvironment?.(day);
    },
    setWetness(enabled, amount = enabled ? 1 : 0) {
      const wet = THREE.MathUtils.clamp(amount, 0, 1);
      asphaltMaterial.roughness = THREE.MathUtils.lerp(0.72, 0.2, wet);
      asphaltMaterial.clearcoat = THREE.MathUtils.lerp(0.06, 0.72, wet);
      asphaltMaterial.clearcoatRoughness = THREE.MathUtils.lerp(0.62, 0.16, wet);
      sidewalkMaterial.roughness = THREE.MathUtils.lerp(0.9, 0.46, wet);
      deckMaterial.roughness = THREE.MathUtils.lerp(0.86, 0.4, wet);
      concreteMaterial.roughness = THREE.MathUtils.lerp(0.86, 0.5, wet);
      for (const material of [asphaltMaterial, concreteMaterial, sidewalkMaterial, deckMaterial, sandMaterial]) {
        setPhotorealWetness(material, wet);
      }
      architectureStats.setWetness?.(wet);
    },
    update(dt, elapsed, activeEvidenceIndex = -1, viewerPosition = null) {
      beachDistrict.update(elapsed);
      if (architectureStats.updateDetailLod) {
        architectureStats.updateDetailLod(viewerPosition, false);
      }
      for (const car of traffic) {
        car.x += car.dir * (2.4 + Math.sin(elapsed * 0.35 + car.phase) * 0.4) * dt;
        if (car.x > 425) car.x = -425;
        if (car.x < -425) car.x = 425;
        car.mesh.position.x = car.x;
      }
      for (const item of interactables) {
        if (!item.group.visible) continue;
        const active = item.index === activeEvidenceIndex;
        item.ring.material.opacity = active ? 0.9 : 0.34;
        item.ring.scale.setScalar(active ? 1 + Math.sin(elapsed * 3.4) * 0.085 : 0.9);
        item.glyph.position.y = 0.78 + Math.sin(elapsed * 2.6 + item.index) * (active ? 0.055 : 0.025);
        item.display.rotation.y += dt * (active ? 0.24 : 0.08);
      }
    }
  };
}
