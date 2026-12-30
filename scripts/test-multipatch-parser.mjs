import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { parseMultiPatchBinaryPatches } from "./lib/multipatch.js";

function makeStripFixture() {
  const numParts = 1, numPoints = 4;
  const points = [[10,20,0],[10,20,8],[14,20,0],[14,20,8]];
  const xyOffset = 44 + numParts * 8;
  const zRangeOffset = xyOffset + numPoints * 16;
  const zArrayOffset = zRangeOffset + 16;
  const buffer = Buffer.alloc(zArrayOffset + numPoints * 8);
  buffer.writeUInt32LE(0x88000036,0);
  buffer.writeDoubleLE(10,4); buffer.writeDoubleLE(20,12);
  buffer.writeDoubleLE(14,20); buffer.writeDoubleLE(20,28);
  buffer.writeUInt32LE(numParts,36); buffer.writeUInt32LE(numPoints,40);
  buffer.writeUInt32LE(0,44);
  buffer.writeUInt32LE(0,48);
  points.forEach(([x,y,z],i)=>{
    buffer.writeDoubleLE(x,xyOffset+i*16);
    buffer.writeDoubleLE(y,xyOffset+i*16+8);
    buffer.writeDoubleLE(z,zArrayOffset+i*8);
  });
  buffer.writeDoubleLE(0,zRangeOffset); buffer.writeDoubleLE(8,zRangeOffset+8);
  return buffer;
}
function wrapBinaryPatches(buffer) {
  const compressed=deflateSync(buffer);
  const wrapper=Buffer.alloc(12);
  wrapper.writeUInt32LE(0x88800036,0);
  wrapper.writeUInt32LE(buffer.length,4);
  wrapper.writeUInt32LE(compressed.length,8);
  return Buffer.concat([wrapper,compressed]).toString("base64");
}

const result=parseMultiPatchBinaryPatches(wrapBinaryPatches(makeStripFixture()));
assert.equal(result.geometry.type,"MultiPolygon");
assert.equal(result.numParts,1);
assert.equal(result.numPoints,4);
assert.equal(result.zMin,0);
assert.equal(result.zMax,8);
assert.equal(result.triangleCount,2);
assert.equal(result.geometry.coordinates.length,2);
assert.deepEqual(result.geometry.coordinates[0][0][0],[10,20,0]);
console.log("[multipatch unit test] buffer header, XY/Z arrays and triangle-strip topology passed.");
