import assert from "node:assert/strict";
import {
  normalizeEvidenceState,
  nextEvidenceIndex,
  recordEvidence,
  evidenceProgress
} from "../src/investigation.js";

assert.deepEqual(normalizeEvidenceState([true, 0, 1], 5), [true, false, true, false, false]);
assert.deepEqual(normalizeEvidenceState(null, 3), [false, false, false]);
assert.equal(nextEvidenceIndex([true, true, false, false]), 2);
assert.equal(nextEvidenceIndex([true, true]), 2);

const empty = [false, false, false];
const outOfOrder = recordEvidence(empty, 1);
assert.equal(outOfOrder.accepted, false);
assert.deepEqual(outOfOrder.collected, empty);

const first = recordEvidence(empty, 0);
assert.equal(first.accepted, true);
assert.equal(first.nextIndex, 1);
assert.deepEqual(first.collected, [true, false, false]);

const second = recordEvidence(first.collected, 1);
const third = recordEvidence(second.collected, 2);
assert.equal(third.complete, true);
assert.equal(third.nextIndex, 3);
assert.deepEqual(evidenceProgress(third.collected), {
  found: 3,
  total: 3,
  ratio: 1,
  complete: true
});

console.log("[investigation] save migration, ordered evidence and completion tests passed");
