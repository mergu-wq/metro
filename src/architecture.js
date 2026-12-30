const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function stableArchitectureSeed(value) {
  const input = String(value ?? "south-beach");
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function tagString(tags, key) {
  return String(tags?.[key] ?? "").trim().toLowerCase();
}

export function classifyBuildingArchitecture(osmTags = {}, parcel = {}, historic = {}) {
  const building = tagString(osmTags, "building");
  const tourism = tagString(osmTags, "tourism");
  const amenity = tagString(osmTags, "amenity");
  const shop = tagString(osmTags, "shop");
  const historicTag = tagString(osmTags, "historic");
  const district = String(historic?.Hist_Dist ?? historic?.Hist_Site ?? "").toLowerCase();
  const parcelUse = String(parcel?.DOR_DESC ?? "").toLowerCase();
  const historicName = String(historic?.Hist_Site ?? historic?.Name ?? "").trim();
  const yearBuilt = Number(parcel?.YEAR_BUILT ?? parcel?.year_built ?? 0);

  if (["hotel", "motel", "hostel", "guest_house"].includes(tourism) ||
      /hotel|motel|inn|resort/.test(building) || /hotel|motel|inn/.test(parcelUse)) return "hotel";
  if (shop || ["restaurant", "cafe", "bar", "fast_food"].includes(amenity) ||
      ["retail", "commercial", "supermarket"].includes(building) ||
      /restaurant|retail|commercial|store/.test(parcelUse)) return "commercial";
  if (historicTag || historicName || district.includes("art deco") || (yearBuilt >= 1925 && yearBuilt <= 1948)) {
    return "tropical-deco";
  }
  if (["apartments", "residential", "house", "dormitory"].includes(building)) return "residential";
  return "streamline";
}

export function resolveBuildingHeightMeters({
  osmTags = {},
  properties = {},
  heightUnit = "inconclusive",
  fallback = 8.5
} = {}) {
  const rawHeight = String(osmTags.height ?? "").trim().toLowerCase();
  const parsedHeight = Number.parseFloat(rawHeight);
  if (Number.isFinite(parsedHeight) && parsedHeight >= 2.5 && parsedHeight <= 250) {
    const metres = /ft|feet|foot/.test(rawHeight) ? parsedHeight * 0.3048 : parsedHeight;
    return clamp(metres, 3.4, 70);
  }

  const levels = Number.parseFloat(osmTags["building:levels"] ?? osmTags["building:levels:aboveground"]);
  if (Number.isFinite(levels) && levels >= 1 && levels <= 60) {
    return clamp(levels * 3.25, 3.4, 70);
  }

  const sourceHeight = Number(properties.HEIGHT);
  if (Number.isFinite(sourceHeight) && sourceHeight > 0) {
    if (heightUnit === "feet") return clamp(sourceHeight * 0.3048, 3.4, 70);
    if (heightUnit === "metres") return clamp(sourceHeight, 3.4, 70);
  }
  return clamp(Number(fallback) || 8.5, 3.4, 70);
}

export function createFacadeBayLayout({
  minU, maxU, minV, maxV, floors = 1, style = "streamline", seed = 0
}) {
  const width = Math.max(0, maxU - minU);
  const height = Math.max(0, maxV - minV);
  if (width < 4.2 || height < 3.2) return { floors: 0, floorHeight: 0, windows: [] };

  const floorCount = clamp(Math.round(floors), 1, 34);
  const floorHeight = height / floorCount;
  if (floorHeight < 2.25) return { floors: 0, floorHeight, windows: [] };
  const spacing = style === "hotel" ? 2.55 : style === "tropical-deco" ? 2.7 : 2.9;
  const windowWidth = style === "hotel" ? 1.34 : 1.22;
  const windowHeight = Math.min(style === "hotel" ? 1.5 : 1.38, floorHeight * 0.58);
  const bayCount = Math.max(1, Math.floor((width - 2.2) / spacing));
  const bayWidth = width / (bayCount + 1);
  const windows = [];

  for (let floor = 0; floor < floorCount; floor++) {
    const bottom = minV + floor * floorHeight + (floorHeight - windowHeight) * 0.5;
    const top = bottom + windowHeight;
    if (bottom < minV + 0.18 || top > maxV - 0.18) continue;
    for (let bay = 0; bay < bayCount; bay++) {
      const centerU = minU + (bay + 1) * bayWidth;
      const halfWidth = Math.min(windowWidth * 0.5, bayWidth * 0.29);
      const left = centerU - halfWidth;
      const right = centerU + halfWidth;
      const frame = 0.085;
      const balcony = floor > 0 &&
        (style === "hotel" || style === "tropical-deco" || style === "residential") &&
        ((bay + floor + (seed % 3)) % (style === "hotel" ? 2 : 3) === 0);
      windows.push({
        floor, bay, centerU, left, right, bottom, top,
        frameLeft: left - frame, frameRight: right + frame,
        frameBottom: bottom - frame, frameTop: top + frame,
        eyebrow: style !== "residential" || floor === 0,
        balcony,
        storefront: floor === 0 && (style === "hotel" || style === "commercial")
      });
    }
  }
  return { floors: floorCount, floorHeight, windows };
}
