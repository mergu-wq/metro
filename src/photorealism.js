import * as THREE from "three";

function seeded(seed) {
  const value = Math.sin((Number(seed) + 1) * 127.1 + 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function drawMiamiReflectionMap(night = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext("2d", { alpha: false });
  const w = canvas.width, h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (night) {
    sky.addColorStop(0, "#061321");
    sky.addColorStop(0.34, "#18283b");
    sky.addColorStop(0.49, "#495064");
    sky.addColorStop(0.54, "#a16f63");
    sky.addColorStop(0.7, "#172b3a");
    sky.addColorStop(1, "#061522");
  } else {
    sky.addColorStop(0, "#1b5378");
    sky.addColorStop(0.28, "#5d91aa");
    sky.addColorStop(0.46, "#bdd0d0");
    sky.addColorStop(0.52, "#f0c6a1");
    sky.addColorStop(0.68, "#3a646a");
    sky.addColorStop(1, "#173b4c");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Broad, low-contrast cloud banks provide soft boxes and a sky gradient for glass reflections.
  for (let cloud = 0; cloud < 34; cloud++) {
    const x = seeded(cloud * 3 + 1) * w;
    const y = 64 + seeded(cloud * 5 + 2) * 252;
    const rx = 36 + seeded(cloud * 7 + 3) * 150;
    const ry = 5 + seeded(cloud * 11 + 4) * 18;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, rx);
    const alpha = night ? 0.035 : 0.075;
    glow.addColorStop(0, night ? "rgba(150,174,190," + alpha + ")" : "rgba(255,247,226," + alpha + ")");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - rx, y - ry * 3, rx * 2, ry * 6);
  }

  // A procedural South Florida skyline creates plausible environment reflections
  // without replacing or pretending to photograph any real building.
  let cursor = -16;
  let buildingIndex = 0;
  while (cursor < w + 24) {
    const width = 22 + seeded(buildingIndex * 13 + 5) * 66;
    const height = 18 + seeded(buildingIndex * 17 + 9) * (night ? 140 : 102);
    const roofY = 390 - height;
    const left = cursor;
    const right = cursor + width;
    const tone = night
      ? ["#101e2c", "#152333", "#1b2a39", "#0e1b29"][buildingIndex % 4]
      : ["#526e78", "#607b82", "#45636d", "#72858a"][buildingIndex % 4];
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(left, 392);
    ctx.lineTo(left, roofY + 7);
    if (buildingIndex % 6 === 0) {
      ctx.lineTo(left + width * 0.36, roofY + 7);
      ctx.lineTo(left + width * 0.5, roofY - 20);
      ctx.lineTo(left + width * 0.64, roofY + 7);
    } else if (buildingIndex % 5 === 0) {
      ctx.lineTo(left + width * 0.33, roofY);
      ctx.lineTo(left + width * 0.33, roofY - 13);
      ctx.lineTo(left + width * 0.67, roofY - 13);
      ctx.lineTo(left + width * 0.67, roofY);
    }
    ctx.lineTo(right, roofY + 7);
    ctx.lineTo(right, 392);
    ctx.closePath();
    ctx.fill();

    if (night) {
      const columns = Math.max(1, Math.floor(width / 11));
      const rows = Math.max(1, Math.floor(height / 13));
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const lit = seeded(buildingIndex * 101 + row * 17 + column * 31) > 0.53;
        if (!lit) continue;
        const alpha = 0.18 + seeded(buildingIndex * 211 + row * 23 + column * 7) * 0.4;
        ctx.fillStyle = buildingIndex % 3 === 0
          ? "rgba(255,194,126," + alpha + ")"
          : "rgba(167,205,218," + alpha + ")";
        ctx.fillRect(left + 5 + column * 10, roofY + 12 + row * 12, 3.3, 5.2);
      }
    } else {
      ctx.fillStyle = "rgba(232,220,193,0.22)";
      ctx.fillRect(left + 4, roofY + 12, Math.max(4, width * 0.08), Math.max(8, height * 0.55));
    }
    cursor += width + 4 + seeded(buildingIndex * 29) * 14;
    buildingIndex++;
  }

  const haze = ctx.createLinearGradient(0, 335, 0, 465);
  haze.addColorStop(0, "rgba(221,185,154,0)");
  haze.addColorStop(0.52, night ? "rgba(168,124,117,0.12)" : "rgba(255,224,187,0.24)");
  haze.addColorStop(1, "rgba(12,33,45,0)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 330, w, 145);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  texture.name = night ? "Procedural Miami night skyline reflection environment" : "Procedural Miami daylight skyline reflection environment";
  return texture;
}

export function createMiamiPhotorealEnvironment(scene) {
  const day = drawMiamiReflectionMap(false);
  const night = drawMiamiReflectionMap(true);
  const environment = {
    day,
    night,
    setDay(isDay) {
      scene.environment = isDay ? day : night;
      scene.environmentIntensity = isDay ? 0.72 : 0.94;
      scene.userData.miamiEnvironmentMode = isDay ? "day" : "night";
    }
  };
  scene.userData.miamiPhotorealEnvironment = environment;
  environment.setDay(false);
  return environment;
}

const COMMON_GLSL = `
  varying vec3 vMiamiWorldPosition;
  varying vec3 vMiamiWorldNormal;
  uniform float uMiamiWetness;

  float miamiHash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float miamiHash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float miamiNoise3(vec3 p) {
    // Two-dimensional value noise with a small axis shear gives a triplanar-like
    // stochastic breakup at substantially lower fragment cost than full 3D noise.
    vec2 q = p.xy + p.z * vec2(0.75487766, 0.56984029);
    vec2 cell = floor(q);
    vec2 f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    float a = miamiHash2(cell);
    float b = miamiHash2(cell + vec2(1.0, 0.0));
    float c = miamiHash2(cell + vec2(0.0, 1.0));
    float d = miamiHash2(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
`;

const KIND_CODE = {
  facade: `
    float wallMask = 1.0 - smoothstep(0.22, 0.76, abs(vMiamiWorldNormal.y));
    float largeGrain = miamiNoise3(vMiamiWorldPosition * vec3(0.24, 0.34, 0.24));
    float microGrain = miamiNoise3(vMiamiWorldPosition * 3.4);
    float columnSeed = miamiHash31(vec3(floor(vMiamiWorldPosition.x * 0.72), 4.0,
      floor(vMiamiWorldPosition.z * 0.72)));
    float streakLine = pow(max(0.0, 0.5 + 0.5 * sin(
      vMiamiWorldPosition.x * 1.85 + vMiamiWorldPosition.z * 2.31 + columnSeed * 6.28318)), 15.0);
    float lowerSalt = exp(-max(vMiamiWorldPosition.y, 0.0) * 0.21);
    float dripBand = 1.0 - smoothstep(0.18, 0.92, fract(max(vMiamiWorldPosition.y, 0.0) * 0.19));
    float patina = wallMask * (0.42 * streakLine * dripBand + 0.32 * lowerSalt * largeGrain);
    diffuseColor.rgb *= 0.986 + (microGrain - 0.5) * 0.052;
    diffuseColor.rgb *= 1.0 - patina * (0.075 + 0.035 * uMiamiWetness);
    diffuseColor.rgb *= 1.0 + (largeGrain - 0.5) * 0.028;
  `,
  roof: `
    float roofGrain = miamiNoise3(vMiamiWorldPosition * vec3(0.62, 0.22, 0.62));
    float roofMicro = miamiNoise3(vMiamiWorldPosition * 4.6);
    float roofSpot = smoothstep(0.66, 0.9, miamiNoise3(vMiamiWorldPosition * 0.47));
    diffuseColor.rgb *= 0.985 + (roofGrain - 0.5) * 0.065;
    diffuseColor.rgb *= 1.0 - roofSpot * 0.045;
    diffuseColor.rgb *= 0.99 + (roofMicro - 0.5) * 0.025;
  `,
  pavement: `
    float aggregate = miamiNoise3(vMiamiWorldPosition * 5.6);
    float coarseWear = miamiNoise3(vMiamiWorldPosition * 0.62);
    diffuseColor.rgb *= 0.987 + (aggregate - 0.5) * 0.04;
    diffuseColor.rgb *= 0.982 + (coarseWear - 0.5) * 0.035;
  `,
  metal: `
    float brushedGrain = miamiNoise3(vMiamiWorldPosition * vec3(8.2, 2.1, 8.2));
    float oxidation = miamiNoise3(vMiamiWorldPosition * 0.68);
    diffuseColor.rgb *= 0.99 + (brushedGrain - 0.5) * 0.035;
    diffuseColor.rgb *= 1.0 - smoothstep(0.62, 0.9, oxidation) * 0.045;
  `,
  paint: `
    float paintGrain = miamiNoise3(vMiamiWorldPosition * 4.1);
    float broadWear = miamiNoise3(vMiamiWorldPosition * 0.44);
    diffuseColor.rgb *= 0.992 + (paintGrain - 0.5) * 0.028;
    diffuseColor.rgb *= 0.99 + (broadWear - 0.5) * 0.025;
  `,
  glass: `
    float glassMicro = miamiNoise3(vMiamiWorldPosition * 1.8);
    diffuseColor.rgb *= 0.995 + (glassMicro - 0.5) * 0.018;
  `
};

export function enhancePhotorealMaterial(material, {
  kind = "surface",
  environmentIntensity = 1,
  wetness = 0
} = {}) {
  if (!material || !(material.isMeshStandardMaterial || material.isMeshPhysicalMaterial)) return material;
  if (material.userData.miamiPhotorealKind) return material;
  const state = { wetness: THREE.MathUtils.clamp(wetness, 0, 1), shaders: [] };
  const previousCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey?.bind(material);
  const colorCode = KIND_CODE[kind] || KIND_CODE.paint;

  material.envMapIntensity = environmentIntensity;
  material.onBeforeCompile = function(shader, renderer) {
    previousCompile.call(this, shader, renderer);
    shader.uniforms.uMiamiWetness = { value: state.wetness };
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\\n" + COMMON_GLSL
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
        vMiamiWorldPosition = worldPosition.xyz;
        #ifdef USE_INSTANCING
          vMiamiWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
        #else
          vMiamiWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        #endif
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      "#include <common>\\n" + COMMON_GLSL
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      "#include <color_fragment>\\n" + colorCode
    );
    const wetRoughness = kind === "pavement" ? "0.22" : kind === "facade" ? "0.055" : kind === "metal" ? "0.035" : "0.018";
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
        float miamiRoughVariation = miamiNoise3(vMiamiWorldPosition * 3.1) - 0.5;
        roughnessFactor = clamp(roughnessFactor + miamiRoughVariation * 0.095
          - uMiamiWetness * ${wetRoughness}, 0.075, 1.0);
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
        float miamiNormalGrain = miamiNoise3(vMiamiWorldPosition * 6.3);
        vec3 miamiSlope = vec3(dFdx(miamiNormalGrain), dFdy(miamiNormalGrain), 0.0);
        normal = normalize(normal - miamiSlope * 0.045);
      `
    );
    state.shaders.push(shader);
  };
  material.customProgramCacheKey = () => "miami-photoreal-" + kind + "-v1-" + (previousCacheKey?.() || "");
  material.userData.miamiPhotorealKind = kind;
  material.userData.miamiPhotorealState = state;
  material.userData.setMiamiWetness = (amount) => {
    state.wetness = THREE.MathUtils.clamp(Number(amount) || 0, 0, 1);
    for (const shader of state.shaders) shader.uniforms.uMiamiWetness.value = state.wetness;
  };
  material.needsUpdate = true;
  return material;
}

export function setPhotorealWetness(material, amount) {
  if (Array.isArray(material)) {
    material.forEach((entry) => setPhotorealWetness(entry, amount));
    return;
  }
  material?.userData?.setMiamiWetness?.(amount);
}

export function enhanceModelMaterials(root, kind = "paint") {
  const asPhysical = (source) => {
    if (source.isMeshPhysicalMaterial) return source;
    const physical = new THREE.MeshPhysicalMaterial();
    physical.copy(source);
    source.dispose();
    return physical;
  };
  root?.traverse?.((child) => {
    if (!child.isMesh || !child.material) return;
    const enhance = (source) => {
      const name = String(source.name || "").toLowerCase();
      const glassLike = /glass|window|windscreen|windshield/.test(name) ||
        source.transparent === true || Number(source.opacity) < 0.92 || Number(source.transmission) > 0.02;
      let material = source.clone();
      if (glassLike) {
        material = asPhysical(material);
        material.roughness = Math.min(material.roughness, 0.18);
        material.metalness = 0.02;
        material.clearcoat = Math.max(material.clearcoat || 0, 0.88);
        material.clearcoatRoughness = 0.1;
        material.envMapIntensity = 1.65;
        material.reflectivity = 0.92;
        return enhancePhotorealMaterial(material, { kind: "glass", environmentIntensity: 1.65 });
      }
      if (/tire|tyre|rubber/.test(name)) {
        material.metalness = 0;
        material.roughness = 0.88;
        material.color?.multiplyScalar?.(0.62);
        return enhancePhotorealMaterial(material, { kind: "paint", environmentIntensity: 0.45 });
      }
      material = asPhysical(material);
      if (/chrome|metal|trim|alloy/.test(name)) {
        material.metalness = Math.max(material.metalness || 0, 0.72);
        material.roughness = Math.min(material.roughness ?? 0.5, 0.34);
        material.clearcoat = Math.max(material.clearcoat || 0, 0.42);
        return enhancePhotorealMaterial(material, { kind: "metal", environmentIntensity: 1.32 });
      }
      if (/paint|body|car/.test(name) || kind === "paint") {
        material.clearcoat = Math.max(material.clearcoat || 0, 0.72);
        material.clearcoatRoughness = 0.2;
      } else if (kind === "facade") {
        material.clearcoat = Math.max(material.clearcoat || 0, 0.08);
        material.clearcoatRoughness = 0.72;
      }
      return enhancePhotorealMaterial(material, {
        kind, environmentIntensity: kind === "facade" ? 0.82 : 0.98
      });
    };
    child.material = Array.isArray(child.material) ? child.material.map(enhance) : enhance(child.material);
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return root;
}
