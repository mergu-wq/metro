import assert from "node:assert/strict";
import { createGraphicsProfile, createCinematicProfile, createRainMotionProfile } from "../src/graphics-profile.js";

const clearNight = createGraphicsProfile();
assert.equal(clearNight.weather, "clear");
assert.equal(clearNight.day, 0);
assert.equal(clearNight.rain, 0);
assert.equal(clearNight.grade, 1);
assert.equal(clearNight.precipitation, 0);
assert.ok(clearNight.fogDensity > 0);

const clearDay = createGraphicsProfile({ isDay: true });
assert.equal(clearDay.day, 1);
assert.ok(clearDay.keyIntensity > clearNight.keyIntensity);
assert.ok(clearDay.ambientIntensity > clearNight.ambientIntensity);
assert.ok(clearDay.bloomThreshold > clearNight.bloomThreshold);

const mist = createGraphicsProfile({ weather: "mist" });
assert.equal(mist.precipitation, 0);
assert.ok(mist.scatter > clearNight.scatter);
assert.ok(mist.fogDensity > clearNight.fogDensity);

const rainyNight = createGraphicsProfile({ weather: "rain" });
assert.equal(rainyNight.rain, 1);
assert.equal(rainyNight.wetness, 1);
assert.ok(rainyNight.bloomStrength > clearNight.bloomStrength);

const storm = createGraphicsProfile({ weather: "storm", speed: 19 });
assert.equal(storm.storm, 1);
assert.equal(storm.precipitation, 1);
assert.ok(storm.windX > rainyNight.windX);
assert.ok(storm.scatter > rainyNight.scatter);
assert.ok(storm.cameraFovOffset > 7);
assert.ok(storm.rainStreakLength > rainyNight.rainStreakLength);

const slowMotion = createRainMotionProfile(0);
const fastMotion = createRainMotionProfile(19, { storm: 1 });
assert.ok(fastMotion.streakLength > slowMotion.streakLength);
assert.ok(fastMotion.lateralScale > slowMotion.lateralScale);

const legacyRain = createCinematicProfile({ rain: true });
assert.equal(legacyRain.rain, 1);
const cinemaOff = createGraphicsProfile({ weather: "rain", cinematic: false });
assert.equal(cinemaOff.grade, 0);
assert.equal(cinemaOff.rain, 1, "cinema toggle must not disable weather or wet-surface response");

console.log("[graphics profile] clear, mist, rain, storm, speed response and cinematic bypass passed.");
