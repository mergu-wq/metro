import assert from "node:assert/strict";
import {
  stableArchitectureSeed,
  classifyBuildingArchitecture,
  resolveBuildingHeightMeters,
  createFacadeBayLayout,
  createFacadeDesignProfile
} from "../src/architecture.js";

assert.equal(stableArchitectureSeed("hotel-123"), stableArchitectureSeed("hotel-123"));
assert.notEqual(stableArchitectureSeed("hotel-123"), stableArchitectureSeed("hotel-124"));

assert.equal(classifyBuildingArchitecture({ tourism: "hotel" }), "hotel");
assert.equal(classifyBuildingArchitecture({ shop: "bakery" }), "commercial");
assert.equal(classifyBuildingArchitecture({}, { YEAR_BUILT: 1938 }), "tropical-deco");
assert.equal(classifyBuildingArchitecture({}, { DOR_DESC: "HOTEL" }), "hotel");
assert.equal(classifyBuildingArchitecture({}, {}, { Hist_Site: "Ocean Drive Historic Property" }), "tropical-deco");
assert.equal(classifyBuildingArchitecture({ building: "apartments" }), "residential");
assert.equal(classifyBuildingArchitecture({ building: "yes" }), "streamline");

assert.equal(resolveBuildingHeightMeters({ osmTags: { height: "18 m" } }), 18);
assert.ok(Math.abs(resolveBuildingHeightMeters({ osmTags: { height: "40 ft" } }) - 12.192) < 0.001);
assert.equal(resolveBuildingHeightMeters({ osmTags: { "building:levels": "5" } }), 16.25);
assert.equal(resolveBuildingHeightMeters({
  properties: { HEIGHT: 12 }, heightUnit: "metres"
}), 12);
assert.equal(resolveBuildingHeightMeters({
  properties: { HEIGHT: 80 }, heightUnit: "inconclusive", fallback: 8.5
}), 8.5);

const plan = createFacadeBayLayout({
  minU: 0, maxU: 24, minV: 0, maxV: 14, floors: 4, style: "hotel", seed: 7
});
assert.equal(plan.floors, 4);
assert.ok(plan.windows.length >= 12);
assert.ok(plan.windows.every((window) =>
  window.left < window.right &&
  window.bottom < window.top &&
  window.frameLeft < window.left &&
  window.frameRight > window.right
));
assert.ok(plan.windows.some((window) => window.eyebrow));
assert.ok(plan.windows.some((window) => window.balcony));
assert.ok(plan.windows.some((window) => window.storefront));

const signatures = Array.from({ length: 6 }, (_, seed) => createFacadeDesignProfile({
  style: "tropical-deco", seed, yearBuilt: 1938, buildingHeight: 16
}));
assert.equal(new Set(signatures.map((profile) => profile.motif)).size, 6);
assert.ok(signatures.every((profile) =>
  profile.pilasterCount >= 1 && profile.corniceTiers >= 2 &&
  profile.baySpacing >= 2.15 && profile.windowWidth > 0.9 &&
  profile.revealDepth >= 0.145 && profile.glazingInset >= 0.095 &&
  profile.frameDepth >= 0.052 && profile.sillDepth >= 0.16
));
assert.deepEqual(
  createFacadeDesignProfile({ style: "hotel", seed: 21, yearBuilt: 1941 }),
  createFacadeDesignProfile({ style: "hotel", seed: 21, yearBuilt: 1941 })
);

const varied = createFacadeBayLayout({
  minU: 0, maxU: 24, minV: 0, maxV: 14, floors: 4,
  style: "hotel", seed: 7, design: signatures[1]
});
assert.ok(varied.windows.length > 0);
assert.ok(varied.windows.some((window) => window.balcony));
assert.ok(varied.windows.every((window) =>
  window.revealDepth > window.glazingInset &&
  window.frameDepth > 0.045 &&
  window.sillDepth >= 0.16
));
assert.ok(varied.windows.some((window) => window.transom));

const tooSmall = createFacadeBayLayout({
  minU: 0, maxU: 2, minV: 0, maxV: 2, floors: 1, style: "hotel"
});
assert.equal(tooSmall.windows.length, 0);

console.log("[architecture tests] property-specific facade signatures, height resolution and facade bay layout passed.");
