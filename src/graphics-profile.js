export function createCinematicProfile({
  isDay = false,
  rain = false,
  cinematic = true
} = {}) {
  const day = Boolean(isDay);
  const wet = Boolean(rain);
  return Object.freeze({
    day: day ? 1 : 0,
    rain: wet ? 1 : 0,
    grade: cinematic ? 1 : 0,
    bloomStrength: day ? (wet ? 0.2 : 0.16) : (wet ? 0.32 : 0.26),
    bloomThreshold: day ? 1.28 : (wet ? 1.04 : 1.14)
  });
}
