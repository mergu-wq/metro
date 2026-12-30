import assert from "node:assert/strict";
import {
  cleanStreetPath,
  offsetStreetPath,
  buildStreetRibbon
} from "../src/street-network.js";

assert.deepEqual(cleanStreetPath([
  { x: 0, z: 0 }, { x: 0.02, z: 0.01 }, { x: 10, z: 0 }, { x: NaN, z: 2 }
]), [{ x: 0, z: 0 }, { x: 10, z: 0 }]);

const offset = offsetStreetPath([{ x: 0, z: 0 }, { x: 10, z: 0 }], 4);
assert.equal(offset.length, 2);
assert.ok(Math.abs(offset[0].z - 4) < 1e-6);
assert.ok(Math.abs(offset[1].z - 4) < 1e-6);

const ribbon = buildStreetRibbon([
  { x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }
], 5, 0.02);
assert.equal(ribbon.positions.length, 18);
assert.equal(ribbon.uvs.length, 12);
assert.equal(ribbon.indices.length, 12);
assert.equal(ribbon.length, 20);
assert.ok(ribbon.positions.every(Number.isFinite));
assert.ok(ribbon.indices.every((index) => index >= 0 && index < 6));

const invalid = buildStreetRibbon([{ x: 0, z: 0 }], 5);
assert.deepEqual(invalid.positions, []);
console.log("[streets] centerline cleanup, offset ribbons and junction geometry tests passed");
