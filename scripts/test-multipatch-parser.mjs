import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { parseMultiPatchBinaryPatches } from "./lib/multipatch.js";

function makeFixture(parts) {
  const numParts = parts.length;
  const points = parts.flatMap((part) => part.points);
  const numPoints = points.length;
  const xyOffset = 44 + numParts * 8;
  const zRangeOffset = xyOffset + numPoints * 16;
  const zArrayOffset = zRangeOffset + 16;
  const buffer = Buffer.alloc(zArrayOffset + numPoints * 8);

  buffer.writeUInt32LE(0x88000036, 0);
  buffer.writeDoubleLE(Math.min(...points.map((p) => p[0])), 4);
  buffer.writeDoubleLE(Math.min(...points.map((p) => p[1])), 12);
  buffer.writeDoubleLE(Math.max(...points.map((p) => p[0])), 20);
  buffer.writeDoubleLE(Math.max(...points.map((p) => p[1])), 28);
  buffer.writeUInt32LE(numParts, 36);
  buffer.writeUInt32LE(numPoints, 40);

  let offset = 0;
  parts.forEach((part, index) => {
    buffer.writeUInt32LE(offset, 44 + index * 4);
    buffer.writeUInt32LE(part.type, 44 + numParts * 4 + index * 4);
    offset += part.points.length;
  });

  points.forEach(([x, y, z], index) => {
    buffer.writeDoubleLE(x, xyOffset + index * 16);
    buffer.writeDoubleLE(y, xyOffset + index * 16 + 8);
    buffer.writeDoubleLE(z, zArrayOffset + index * 8);
  });
  buffer.writeDoubleLE(Math.min(...points.map((p) => p[2])), zRangeOffset);
  buffer.writeDoubleLE(Math.max(...points.map((p) => p[2])), zRangeOffset + 8);
  return buffer;
}

function wrapBinaryPatches(buffer) {
  const compressed = deflateSync(buffer);
  const wrapper = Buffer.alloc(12);
  wrapper.writeUInt32LE(0x88800036, 0);
  wrapper.writeUInt32LE(buffer.length, 4);
  wrapper.writeUInt32LE(compressed.length, 8);
  return Buffer.concat([wrapper, compressed]).toString("base64");
}

const strip = parseMultiPatchBinaryPatches(wrapBinaryPatches(makeFixture([
  { type: 0, points: [[10,20,0],[10,20,8],[14,20,0],[14,20,8]] }
])));
assert.equal(strip.geometry.type, "MultiPolygon");
assert.equal(strip.numParts, 1);
assert.equal(strip.numPoints, 4);
assert.equal(strip.zMin, 0);
assert.equal(strip.zMax, 8);
assert.equal(strip.triangleCount, 2);
assert.equal(strip.geometry.coordinates.length, 2);
assert.deepEqual(strip.geometry.coordinates[0][0][0], [10,20,0]);

const rings = parseMultiPatchBinaryPatches(wrapBinaryPatches(makeFixture([
  { type: 2, points: [[0,0,0],[10,0,0],[10,10,0],[0,10,0]] },
  { type: 3, points: [[3,3,2],[3,7,2],[7,7,2],[7,3,2]] }
])));
assert.equal(rings.geometry.coordinates.length, 1);
assert.equal(rings.geometry.coordinates[0].length, 2);
assert.equal(rings.numParts, 2);
assert.equal(rings.partTypeCounts[2], 1);
assert.equal(rings.partTypeCounts[3], 1);
assert.equal(rings.zMax, 2);
assert.deepEqual(rings.geometry.coordinates[0][1][0], [3,3,2]);

console.log("[multipatch unit test] triangle-strip, outer-ring, inner-ring, XY/Z arrays and triangulation topology passed.");
