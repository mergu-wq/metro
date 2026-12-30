import assert from "node:assert/strict";
import { createCinematicProfile } from "../src/graphics-profile.js";

const night = createCinematicProfile();
assert.equal(night.day, 0);
assert.equal(night.rain, 0);
assert.equal(night.grade, 1);
assert.ok(night.bloomStrength >= 0.2 && night.bloomStrength <= 0.4);

const day = createCinematicProfile({ isDay: true });
assert.equal(day.day, 1);
assert.ok(day.bloomStrength < night.bloomStrength);
assert.ok(day.bloomThreshold > night.bloomThreshold);

const rainyNight = createCinematicProfile({ rain: true });
assert.equal(rainyNight.rain, 1);
assert.ok(rainyNight.bloomStrength > night.bloomStrength);
assert.ok(rainyNight.bloomThreshold < night.bloomThreshold);

const cleanDay = createCinematicProfile({ isDay: true, rain: true, cinematic: false });
assert.equal(cleanDay.grade, 0);
assert.equal(cleanDay.day, 1);
assert.equal(cleanDay.rain, 1);
assert.ok(cleanDay.bloomStrength > 0, "cinema toggle must not disable world lighting or wet-surface response");

console.log("[cinematic graphics] day/night/rain grade profiles and cinema bypass passed.");
