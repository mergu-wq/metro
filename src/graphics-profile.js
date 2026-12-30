const WEATHER_PRESETS = Object.freeze({
  clear: Object.freeze({ rain: 0, fog: 0, storm: 0, windX: 0.34, windZ: 0.16, precipitation: 0 }),
  mist: Object.freeze({ rain: 0, fog: 0.78, storm: 0, windX: 0.18, windZ: 0.12, precipitation: 0 }),
  rain: Object.freeze({ rain: 1, fog: 0.42, storm: 0, windX: 2.4, windZ: -0.7, precipitation: 0.72 }),
  storm: Object.freeze({ rain: 1, fog: 0.84, storm: 1, windX: 7.2, windZ: -3.1, precipitation: 1 })
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createGraphicsProfile({
  isDay = false,
  weather = null,
  rain = false,
  cinematic = true,
  speed = 0
} = {}) {
  const mode = weather || (rain ? "rain" : "clear");
  const preset = WEATHER_PRESETS[mode] || WEATHER_PRESETS.clear;
  const day = Boolean(isDay);
  const motion = createRainMotionProfile(speed, preset);
  const nightBloom = mode === "storm" ? 0.23 : mode === "rain" ? 0.19 : 0.145;
  const dayBloom = mode === "storm" ? 0.19 : mode === "rain" ? 0.16 : 0.12;

  return Object.freeze({
    weather: mode,
    day: day ? 1 : 0,
    rain: preset.rain,
    fog: preset.fog,
    storm: preset.storm,
    precipitation: preset.precipitation,
    windX: preset.windX,
    windZ: preset.windZ,
    wetness: preset.rain,
    grade: cinematic ? 1 : 0,
    keyIntensity: day ? 1.95 : 0.42,
    ambientIntensity: day ? 0.28 : 0.13,
    fogDensity: (day ? 0.00108 : 0.00205) + preset.fog * 0.00215 + preset.rain * 0.00022,
    scatter: clamp(preset.fog * 0.66 + preset.rain * 0.28 + preset.storm * 0.14, 0, 1),
    bloomStrength: day ? dayBloom : nightBloom,
    bloomThreshold: day ? 1.34 : mode === "storm" ? 1.13 : mode === "rain" ? 1.2 : 1.28,
    cameraFovOffset: motion.cameraFovOffset,
    rainStreakLength: motion.streakLength,
    rainLateralScale: motion.lateralScale
  });
}

export function createRainMotionProfile(speed = 0, weather = {}) {
  const safeSpeed = clamp(Number.isFinite(Number(speed)) ? Number(speed) : 0, 0, 25);
  const storm = clamp(Number(weather.storm) || 0, 0, 1);
  return Object.freeze({
    speed: safeSpeed,
    cameraFovOffset: clamp((safeSpeed / 19) * 7.5, 0, 7.5),
    streakLength: 0.44 + safeSpeed * 0.072 + storm * 0.32,
    lateralScale: 0.012 + safeSpeed * 0.0024 + storm * 0.012
  });
}

// Kept as an alias so existing callers and release checks stay source-compatible.
export const createCinematicProfile = createGraphicsProfile;
