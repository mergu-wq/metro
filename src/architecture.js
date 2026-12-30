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
  if (historicTag || historicName || Boolean(district) || (yearBuilt >= 1925 && yearBuilt <= 1948)) {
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

/**
 * A repeatable facade signature. It turns mapped property use, historic year,
 * height and a stable source ID into a small architectural vocabulary rather
 * than stamping the same window rhythm across every LOD2 shell.
 */
export function createFacadeDesignProfile({
  style = "streamline",
  seed = 0,
  yearBuilt = 0,
  buildingHeight = 0,
  osmTags = {},
  parcel = {}
} = {}) {
  const variant = (Number(seed) >>> 0) % 6;
  const year = Number(yearBuilt || parcel?.YEAR_BUILT || 0);
  const earlyDeco = year >= 1925 && year <= 1948;
  const highRise = Number(buildingHeight) >= 24;
  const use = String(parcel?.DOR_DESC || osmTags?.building || "").toLowerCase();

  const base = {
    hotel: { baySpacing: 2.42, windowWidth: 1.3, windowHeight: 1.48 },
    "tropical-deco": { baySpacing: 2.58, windowWidth: 1.18, windowHeight: 1.34 },
    commercial: { baySpacing: 2.82, windowWidth: 1.3, windowHeight: 1.42 },
    residential: { baySpacing: 3.02, windowWidth: 1.22, windowHeight: 1.38 },
    streamline: { baySpacing: 2.76, windowWidth: 1.24, windowHeight: 1.4 }
  }[style] || { baySpacing: 2.76, windowWidth: 1.24, windowHeight: 1.4 };

  const spacingVariation = [-0.16, 0.08, 0.2, -0.06, 0.13, -0.11][variant];
  const windowVariation = [0.94, 1.04, 0.9, 1.08, 0.98, 1.02][variant];
  const decoMotifs = [
    "ocean-liner-horizontal",
    "stepped-zigzag-crown",
    "vertical-pilaster-bays",
    "sunshade-and-frieze",
    "glass-block-podium",
    "corner-setback"
  ];
  const hotelMotifs = [
    "terrace-balcony-stack",
    "deep-window-reveals",
    "paired-hotel-bays",
    "stepped-hotel-cornice",
    "continuous-loggia",
    "canopy-podium"
  ];
  const commercialMotifs = [
    "retail-podium-grid",
    "vertical-shop-piers",
    "continuous-storefront",
    "recessed-entry-bays",
    "corner-display-bays",
    "shade-shelf"
  ];
  const residentialMotifs = [
    "recessed-balconies",
    "narrow-paired-windows",
    "vertical-stair-bays",
    "deep-sills",
    "stacked-loggias",
    "simple-cornice"
  ];
  const streamlineMotifs = [
    "horizontal-streamline",
    "rounded-corner-rhythm",
    "vertical-fin-grid",
    "stepped-parapet",
    "recessed-window-grid",
    "horizontal-sunshades"
  ];
  const motifs = style === "tropical-deco" ? decoMotifs
    : style === "hotel" ? hotelMotifs
    : style === "commercial" ? commercialMotifs
    : style === "residential" ? residentialMotifs
    : streamlineMotifs;

  const pilasterCount = style === "commercial" ? 1 + (variant % 3)
    : style === "residential" ? 1 + ((variant + 1) % 3)
    : 2 + (variant % 4);
  const balconyStride = style === "hotel" ? 2 + (variant % 2)
    : style === "residential" || style === "tropical-deco" ? 2 + (variant % 3) : 4;

  return {
    variant,
    motif: motifs[variant],
    earlyDeco,
    highRise,
    baySpacing: clamp(base.baySpacing + spacingVariation, 2.15, 3.35),
    windowWidth: clamp(base.windowWidth * windowVariation, 0.92, 1.52),
    windowHeight: clamp(base.windowHeight * (variant % 2 ? 1.04 : 0.96), 1.06, 1.62),
    windowHeightFactor: style === "hotel" ? 0.56 : 0.53,
    eyebrowDepth: 0.25 + (variant % 3) * 0.075,
    eyebrowEveryFloors: style === "residential" ? 2 : 1 + (variant % 2),
    // Real inset glazing and metal joinery are scaled by a stable property signature.
    revealDepth: 0.145 + (variant % 3) * 0.022,
    glazingInset: 0.095 + (variant % 2) * 0.018,
    frameDepth: 0.052 + (variant % 3) * 0.014,
    sillDepth: 0.16 + (variant % 3) * 0.035,
    balconyStride,
    balconyPhase: (variant + (year % 3)) % balconyStride,
    balconyDepth: 0.62 + (variant % 3) * 0.12,
    pilasterCount,
    pilasterWidth: 0.14 + (variant % 3) * 0.035,
    pilasterDepth: 0.12 + (variant % 2) * 0.08,
    corniceTiers: style === "tropical-deco" || earlyDeco ? 2 + (variant % 2)
      : highRise ? 1 + (variant % 2) : 1,
    corniceDepth: 0.18 + (variant % 3) * 0.06,
    podiumHeight: style === "hotel" || style === "commercial" ? 2.7 + (variant % 2) * 0.25 : 0,
    reliefBands: style === "tropical-deco" || style === "hotel" || earlyDeco,
    useHint: use.slice(0, 48)
  };
}

export function createFacadeBayLayout({
  minU, maxU, minV, maxV, floors = 1, style = "streamline", seed = 0, design = null
}) {
  const width = Math.max(0, maxU - minU);
  const height = Math.max(0, maxV - minV);
  if (width < 4.2 || height < 3.2) return { floors: 0, floorHeight: 0, windows: [] };

  const floorCount = clamp(Math.round(floors), 1, 34);
  const floorHeight = height / floorCount;
  if (floorHeight < 2.25) return { floors: 0, floorHeight, windows: [] };
  const spacing = design?.baySpacing ?? (style === "hotel" ? 2.55 : style === "tropical-deco" ? 2.7 : 2.9);
  const windowWidth = design?.windowWidth ?? (style === "hotel" ? 1.34 : 1.22);
  const windowHeight = Math.min(design?.windowHeight ?? (style === "hotel" ? 1.5 : 1.38),
    floorHeight * (design?.windowHeightFactor ?? 0.58));
  const bayCount = Math.max(1, Math.floor((width - 2.2) / spacing));
  const bayWidth = width / (bayCount + 1);
  const windows = [];
  const balconyStride = design?.balconyStride ?? (style === "hotel" ? 2 : 3);
  const balconyPhase = design?.balconyPhase ?? (seed % 3);

  for (let floor = 0; floor < floorCount; floor++) {
    const bottom = minV + floor * floorHeight + (floorHeight - windowHeight) * 0.5;
    const top = bottom + windowHeight;
    if (bottom < minV + 0.18 || top > maxV - 0.18) continue;
    for (let bay = 0; bay < bayCount; bay++) {
      const shift = design ? ((design.variant % 3) - 1) * bayWidth * 0.025 : 0;
      const centerU = minU + (bay + 1) * bayWidth + shift;
      const halfWidth = Math.min(windowWidth * 0.5, bayWidth * 0.29);
      const left = centerU - halfWidth;
      const right = centerU + halfWidth;
      const frame = 0.075 + ((design?.variant ?? 0) % 3) * 0.012;
      const balcony = floor > 0 &&
        (style === "hotel" || style === "tropical-deco" || style === "residential") &&
        ((bay + floor + balconyPhase) % balconyStride === 0);
      const eyebrowEvery = design?.eyebrowEveryFloors ?? 1;
      windows.push({
        floor, bay, centerU, left, right, bottom, top,
        frameLeft: left - frame, frameRight: right + frame,
        frameBottom: bottom - frame, frameTop: top + frame,
        revealDepth: design?.revealDepth ?? 0.16,
        glazingInset: design?.glazingInset ?? 0.105,
        frameDepth: design?.frameDepth ?? 0.06,
        sillDepth: design?.sillDepth ?? 0.19,
        transom: (style === "hotel" || style === "tropical-deco" || style === "commercial") &&
          ((floor + bay + (design?.variant ?? 0)) % 3 === 0),
        eyebrow: (style !== "residential" || floor === 0) && floor % eyebrowEvery === 0,
        eyebrowDepth: design?.eyebrowDepth ?? 0.36,
        balcony,
        balconyDepth: design?.balconyDepth ?? 0.86,
        storefront: floor === 0 && (style === "hotel" || style === "commercial")
      });
    }
  }
  return { floors: floorCount, floorHeight, windows };
}
