import { inflateSync } from "node:zlib";

const MULTIPATCH_MAGIC = 0x88000036;
const MAX_PARTS = 250_000;
const MAX_POINTS = 2_000_000;

function assertRange(buffer, offset, byteLength, label) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(byteLength) ||
      offset < 0 || byteLength < 0 || offset + byteLength > buffer.length) {
    throw new Error("MultiPatch buffer is truncated at " + label +
      " (offset " + offset + ", bytes " + byteLength + ", length " + buffer.length + ")");
  }
}

function closeRing(points) {
  if (points.length < 3) return null;
  const first = points[0], last = points[points.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1] || first[2] !== last[2]) {
    return [...points, first];
  }
  return points;
}
function triangleToRing(a, b, c) {
  return closeRing([a, b, c]);
}
function triangulateStrip(points, output) {
  for (let i = 2; i < points.length; i++) {
    const triangle = i % 2 === 0
      ? triangleToRing(points[i - 2], points[i - 1], points[i])
      : triangleToRing(points[i - 1], points[i - 2], points[i]);
    if (triangle) output.push([triangle]);
  }
}
function triangulateFan(points, output) {
  for (let i = 2; i < points.length; i++) {
    const triangle = triangleToRing(points[0], points[i - 1], points[i]);
    if (triangle) output.push([triangle]);
  }
}

/**
 * Decode an ArcGIS CIM MultiPatch binaryPatches value.
 * The base64 wrapper contains a 12-byte header followed by zlib data.
 * Its uncompressed ESRI patch buffer has a 0x88000036 signature,
 * XY bounds, part/point counts, part offsets, patch types, XY vertices,
 * a Z range, and one Z value per vertex.
 */
export function parseMultiPatchBinaryPatches(binaryPatches) {
  if (typeof binaryPatches !== "string" || !binaryPatches.trim()) {
    throw new Error("MultiPatch binaryPatches payload is empty");
  }
  const encoded = Buffer.from(binaryPatches.replace(/\s+/g, ""), "base64");
  let buffer = null;
  let compressionOffset = -1;
  for (const offset of [12, 0, 4, 8, 16, 20, 24, 28, 32]) {
    if (offset >= encoded.length) continue;
    try {
      const decoded = inflateSync(encoded.subarray(offset));
      if (decoded.length >= 44 && decoded.readUInt32LE(0) === MULTIPATCH_MAGIC) {
        buffer = decoded;
        compressionOffset = offset;
        break;
      }
    } catch { /* Try a supported wrapper offset. */ }
  }
  if (!buffer) {
    throw new Error("Could not inflate the ESRI MultiPatch 0x88000036 binary surface buffer");
  }

  const bounds = [
    buffer.readDoubleLE(4), buffer.readDoubleLE(12),
    buffer.readDoubleLE(20), buffer.readDoubleLE(28)
  ];
  const numParts = buffer.readUInt32LE(36);
  const numPoints = buffer.readUInt32LE(40);
  if (!numParts || numParts > MAX_PARTS || numPoints < 3 || numPoints > MAX_POINTS) {
    throw new Error("MultiPatch counts are outside the safe limit (parts=" + numParts + ", points=" + numPoints + ")");
  }

  const partsOffset = 44;
  const partTypesOffset = partsOffset + numParts * 4;
  const pointsOffset = partTypesOffset + numParts * 4;
  const zRangeOffset = pointsOffset + numPoints * 16;
  const zArrayOffset = zRangeOffset + 16;
  assertRange(buffer, partsOffset, numParts * 4, "part offsets");
  assertRange(buffer, partTypesOffset, numParts * 4, "part types");
  assertRange(buffer, pointsOffset, numPoints * 16, "XY vertex array");
  assertRange(buffer, zRangeOffset, 16, "Z range");
  assertRange(buffer, zArrayOffset, numPoints * 8, "Z vertex array");

  const partOffsets = new Uint32Array(numParts);
  const partTypes = new Uint32Array(numParts);
  for (let i = 0; i < numParts; i++) {
    partOffsets[i] = buffer.readUInt32LE(partsOffset + i * 4);
    partTypes[i] = buffer.readUInt32LE(partTypesOffset + i * 4);
    if (partOffsets[i] >= numPoints || (i > 0 && partOffsets[i] <= partOffsets[i - 1])) {
      throw new Error("MultiPatch part offsets are not a strictly increasing point index list");
    }
  }
  if (partOffsets[0] !== 0) throw new Error("MultiPatch first part must start at vertex zero");

  const zMin = buffer.readDoubleLE(zRangeOffset);
  const zMax = buffer.readDoubleLE(zRangeOffset + 8);
  const points = new Array(numPoints);
  let minObservedZ = Infinity, maxObservedZ = -Infinity;
  for (let i = 0; i < numPoints; i++) {
    const x = buffer.readDoubleLE(pointsOffset + i * 16);
    const y = buffer.readDoubleLE(pointsOffset + i * 16 + 8);
    const z = buffer.readDoubleLE(zArrayOffset + i * 8);
    if (![x, y, z].every(Number.isFinite)) {
      throw new Error("MultiPatch contains a non-finite vertex at index " + i);
    }
    points[i] = [x, y, z];
    minObservedZ = Math.min(minObservedZ, z);
    maxObservedZ = Math.max(maxObservedZ, z);
  }
  const tolerance = 1e-4;
  if (Math.abs(minObservedZ - zMin) > tolerance || Math.abs(maxObservedZ - zMax) > tolerance) {
    throw new Error("MultiPatch Z range does not match its per-vertex Z array");
  }

  const polygons = [];
  const partTypeCounts = {};
  let currentRingGroup = null;
  let triangleCount = 0;
  for (let i = 0; i < numParts; i++) {
    const start = partOffsets[i];
    const end = i + 1 < numParts ? partOffsets[i + 1] : numPoints;
    const part = points.slice(start, end);
    const type = partTypes[i];
    partTypeCounts[type] = (partTypeCounts[type] || 0) + 1;
    if (part.length < 3) continue;

    if (type === 0) { // TriangleStrip
      const before = polygons.length;
      triangulateStrip(part, polygons);
      triangleCount += polygons.length - before;
    } else if (type === 1) { // TriangleFan
      const before = polygons.length;
      triangulateFan(part, polygons);
      triangleCount += polygons.length - before;
    } else if (type === 2 || type === 4) { // OuterRing / FirstRing
      const ring = closeRing(part);
      if (ring) {
        currentRingGroup = [ring];
        polygons.push(currentRingGroup);
      }
    } else if (type === 3 || type === 5) { // InnerRing / Ring
      const ring = closeRing(part);
      if (!ring) continue;
      if (currentRingGroup) currentRingGroup.push(ring);
      else {
        currentRingGroup = [ring];
        polygons.push(currentRingGroup);
      }
    } else {
      throw new Error("Unsupported ESRI MultiPatch part type " + type);
    }
  }
  if (!polygons.length) throw new Error("MultiPatch decoded but contains no drawable surfaces");
  return {
    geometry: { type: "MultiPolygon", coordinates: polygons },
    bounds, zMin, zMax, numParts, numPoints, partTypeCounts,
    triangleCount, compressionOffset, bufferLength: buffer.length
  };
}
