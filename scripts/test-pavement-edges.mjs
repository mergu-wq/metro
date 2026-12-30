import assert from "node:assert/strict";
import {
  buildPavementRibbon,
  createPavementEdgeIndex,
  offsetStreetPathByWidths,
  samplePavementEdgeWidths
} from "../src/street-network.js";

const centreline = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }, { x: 30, z: 0 }];
const edgeIndex = createPavementEdgeIndex([
  [{ x: 0, z: 5 }, { x: 10, z: 5 }, { x: 20, z: 5 }, { x: 30, z: 5 }],
  [{ x: 0, z: -6 }, { x: 10, z: -6 }, { x: 20, z: -6 }, { x: 30, z: -6 }]
], { cellSize: 16, searchRadius: 12 });
const sampled = samplePavementEdgeWidths(centreline, edgeIndex, 4.5);
assert.equal(sampled.matchRatio, 1);
assert.equal(sampled.bilateralSamples, 4);
assert.ok(sampled.widths.every((sample) => Math.abs(sample.left - 5) < 1e-6));
assert.ok(sampled.widths.every((sample) => Math.abs(sample.right - 6) < 1e-6));

const ribbon = buildPavementRibbon(centreline, sampled.widths, 0.02);
assert.equal(ribbon.positions.length, centreline.length * 6);
assert.equal(ribbon.uvs.length, centreline.length * 4);
assert.equal(ribbon.indices.length, (centreline.length - 1) * 6);
assert.ok(ribbon.positions.every(Number.isFinite));
assert.ok(ribbon.uvs.every(Number.isFinite));

const leftSidewalk = offsetStreetPathByWidths(centreline, sampled.widths, 1.45, "left");
const rightSidewalk = offsetStreetPathByWidths(centreline, sampled.widths, 1.45, "right");
assert.ok(Math.abs(leftSidewalk[0].z - 6.45) < 1e-6);
assert.ok(Math.abs(rightSidewalk[0].z + 7.45) < 1e-6);

const unmatched = samplePavementEdgeWidths(centreline, createPavementEdgeIndex([]), 5.2);
assert.equal(unmatched.matchRatio, 0);
assert.ok(unmatched.widths.every((sample) => sample.left === 5.2 && sample.right === 5.2));
assert.deepEqual(buildPavementRibbon(centreline, [], 0), { positions: [], uvs: [], indices: [], length: 0 });

console.log("[pavement edges] indexed left/right matching, variable asphalt widths and sidewalk offsets passed.");
