import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { Sky } from "three/addons/objects/Sky.js";
import { createGraphicsProfile } from "./graphics-profile.js";

const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrade: { value: 1 },
    uDay: { value: 0 },
    uRain: { value: 0 },
    uScatter: { value: 0 },
    uStorm: { value: 0 },
    uSunPosition: { value: new THREE.Vector2(0.72, 0.72) },
    uSunVisible: { value: 0 },
    uAspect: { value: 1 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrade;
    uniform float uDay;
    uniform float uRain;
    uniform float uScatter;
    uniform float uStorm;
    uniform vec2 uSunPosition;
    uniform float uSunVisible;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.045, 0.46, luminance);
      float highlightMask = smoothstep(0.38, 0.88, luminance);
      color += vec3(-0.008, 0.014, 0.028) * shadowMask * uGrade;
      color += vec3(0.026, 0.011, -0.006) * highlightMask * uDay * uGrade;
      color += vec3(-0.003, 0.009, 0.019) * uRain * uGrade;
      color = (color - 0.18) * (1.06 + 0.025 * uDay + 0.012 * uStorm) + 0.18;
      float gray = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(gray), color, 1.045);

      vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
      float vignette = smoothstep(0.24, 1.14, length(centered));
      color *= 1.0 - vignette * 0.15 * uGrade;

      float noiseValue = fract(sin(dot(gl_FragCoord.xy + vec2(uTime * 37.0, uTime * 19.0),
        vec2(12.9898, 78.233))) * 43758.5453);
      color += (noiseValue - 0.5) * 0.008 * uGrade;

      // Screen-space light scattering is enabled only by humid/foggy weather.
      // A short radial sample chain keeps the effect tied to visible sunlit contrast.
      vec2 rayStep = (uSunPosition - vUv) * 0.055;
      vec2 sampleUv = vUv;
      float shafts = 0.0;
      for (int sampleIndex = 0; sampleIndex < 12; sampleIndex++) {
        sampleUv += rayStep;
        vec3 sampleColor = texture2D(tDiffuse, clamp(sampleUv, vec2(0.001), vec2(0.999))).rgb;
        float sampleLuma = dot(sampleColor, vec3(0.2126, 0.7152, 0.0722));
        shafts += max(sampleLuma - 0.62, 0.0) * (1.0 - float(sampleIndex) * 0.045);
      }
      shafts *= (1.0 / 12.0) * uScatter * uSunVisible * uDay;
      color += vec3(0.32, 0.43, 0.48) * shafts * 0.22;

      vec2 flareDelta = (vUv - uSunPosition) * vec2(uAspect, 1.0);
      float flareDistance = dot(flareDelta, flareDelta);
      float halo = exp(-flareDistance * 26.0) * 0.018;
      float horizontalStreak = exp(-abs(flareDelta.y) * 210.0) *
        exp(-abs(flareDelta.x) * 3.2) * 0.006;
      float angle = atan(flareDelta.y, flareDelta.x);
      float radialRays = pow(max(0.0, cos(angle * 8.0 + 0.2)), 22.0) *
        exp(-flareDistance * 4.8) * 0.004;
      vec3 flareColor = mix(vec3(1.0, 0.62, 0.39), vec3(0.67, 0.83, 1.0), uRain * 0.34);
      color += flareColor * (halo + horizontalStreak + radialRays) *
        uSunVisible * uDay * uGrade;
      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `
};

export function createRenderPipeline(renderer, scene, camera) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  // SSAO is deliberately moderate: contact shading without crushing Miami's light facades.
  const ssao = new SSAOPass(scene, camera, width, height);
  ssao.kernelRadius = 7;
  ssao.minDistance = 0.002;
  ssao.maxDistance = 0.105;
  composer.addPass(ssao);

  // Bloom threshold is driven by the environment profile; practical lamps stay below it.
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.15, 0.28, 1.28);
  composer.addPass(bloom);
  const gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());

  let cinematicEnabled = true;
  const sunDirection = new THREE.Vector3();
  const sunPoint = new THREE.Vector3();
  const cameraForward = new THREE.Vector3();

  return {
    composer,
    resize(nextWidth, nextHeight) {
      composer.setSize(nextWidth, nextHeight);
      ssao.setSize(nextWidth, nextHeight);
      bloom.setSize(nextWidth, nextHeight);
      gradePass.uniforms.uAspect.value = nextWidth / Math.max(1, nextHeight);
    },
    setCinematic(enabled) {
      cinematicEnabled = Boolean(enabled);
      gradePass.uniforms.uGrade.value = cinematicEnabled ? 1 : 0;
    },
    update(elapsed, {
      profile = null,
      isDay = false,
      rain = false,
      weather = null,
      speed = 0,
      camera: activeCamera = camera,
      sun = null
    } = {}) {
      const activeProfile = profile || createGraphicsProfile({
        isDay, rain, weather, cinematic: cinematicEnabled, speed
      });
      gradePass.uniforms.uTime.value = elapsed;
      gradePass.uniforms.uGrade.value = activeProfile.grade;
      gradePass.uniforms.uDay.value = activeProfile.day;
      gradePass.uniforms.uRain.value = activeProfile.rain;
      gradePass.uniforms.uScatter.value = activeProfile.scatter;
      gradePass.uniforms.uStorm.value = activeProfile.storm;
      bloom.strength = activeProfile.bloomStrength;
      bloom.threshold = activeProfile.bloomThreshold;

      if (sun && activeCamera) {
        sunDirection.copy(sun.position).normalize();
        activeCamera.getWorldDirection(cameraForward);
        sunPoint.copy(activeCamera.position).addScaledVector(sunDirection, 500).project(activeCamera);
        const inFront = cameraForward.dot(sunDirection) > 0.12;
        const inFrame = sunPoint.z > -1 && sunPoint.z < 1 &&
          sunPoint.x > -1.35 && sunPoint.x < 1.35 &&
          sunPoint.y > -1.35 && sunPoint.y < 1.35;
        gradePass.uniforms.uSunPosition.value.set(
          sunPoint.x * 0.5 + 0.5, sunPoint.y * 0.5 + 0.5
        );
        gradePass.uniforms.uSunVisible.value = activeProfile.day && inFront && inFrame ? 1 : 0;
      } else {
        gradePass.uniforms.uSunVisible.value = 0;
      }
    }
  };
}

export function createMiamiAtmosphere(scene) {
  const sky = new Sky();
  sky.scale.setScalar(900);
  sky.material.uniforms.turbidity.value = 7.2;
  sky.material.uniforms.rayleigh.value = 2.55;
  sky.material.uniforms.mieCoefficient.value = 0.0038;
  sky.material.uniforms.mieDirectionalG.value = 0.84;
  sky.material.uniforms.sunPosition.value.set(-0.34, 0.62, 0.71).normalize();
  sky.visible = false;
  scene.add(sky);

  const count = 460;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) {
    const azimuth = Math.random() * Math.PI * 2;
    const elevation = 0.12 + Math.random() * 1.28;
    const radius = 845;
    const horizontal = Math.cos(elevation) * radius;
    positions[index * 3] = Math.cos(azimuth) * horizontal;
    positions[index * 3 + 1] = Math.sin(elevation) * radius;
    positions[index * 3 + 2] = Math.sin(azimuth) * horizontal;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({
    color: 0xdbe7ee, size: 1.25, sizeAttenuation: false,
    transparent: true, opacity: 0.72, depthWrite: false, fog: false
  }));
  stars.name = "South Beach night sky stars";
  stars.visible = true;
  scene.add(stars);

  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.15, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xd7e1e5, toneMapped: false }));
  moon.position.set(-335, 260, -650);
  moon.name = "Soft moon disc above the Atlantic";
  scene.add(moon);
  scene.userData.miamiAtmosphere = { sky, stars, moon };
  return scene.userData.miamiAtmosphere;
}

export function createWetPuddle(scene) {
  const specs = [
    { x: 17, z: 4.8, width: 10, depth: 4.5, resolution: 256, opacity: 0.32 },
    { x: -28, z: -4.4, width: 7.2, depth: 3.1, resolution: 192, opacity: 0.26 },
    { x: 62, z: 5.1, width: 8.4, depth: 3.5, resolution: 192, opacity: 0.28 }
  ];
  const reflectors = specs.map((spec, index) => {
    const reflector = new Reflector(new THREE.PlaneGeometry(spec.width, spec.depth), {
      clipBias: 0.002,
      textureWidth: spec.resolution,
      textureHeight: spec.resolution,
      multisample: 0,
      color: index === 0 ? 0x697d82 : 0x596f75
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(spec.x, 0.021 + index * 0.001, spec.z);
    reflector.material.fragmentShader = `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uOpacity;
      varying vec4 vUv;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        vec3 reflection = texture2DProj(tDiffuse, vUv).rgb;
        vec3 puddleColor = mix(color, reflection, 0.88);
        gl_FragColor = vec4(puddleColor, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `;
    reflector.material.uniforms.uOpacity = { value: spec.opacity };
    reflector.material.transparent = true;
    reflector.material.opacity = spec.opacity;
    reflector.material.depthWrite = false;
    reflector.material.needsUpdate = true;
    reflector.visible = false;
    reflector.name = "Rain-only planar road puddle reflection " + (index + 1);
    scene.add(reflector);
    return reflector;
  });
  return {
    object: reflectors[0],
    objects: reflectors,
    setWetness(enabled, amount = 1) {
      reflectors.forEach((reflector, index) => {
        const opacity = specs[index].opacity * THREE.MathUtils.clamp(amount, 0, 1);
        reflector.visible = Boolean(enabled) && opacity > 0.01;
        reflector.material.opacity = opacity;
        reflector.material.uniforms.uOpacity.value = opacity;
      });
    }
  };
}

export function createRain(scene, count = 1250) {
  const drops = new Float32Array(count * 3);
  const positions = new Float32Array(count * 6);
  const speeds = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    drops[index * 3] = (Math.random() - 0.5) * 90;
    drops[index * 3 + 1] = Math.random() * 28 + 1;
    drops[index * 3 + 2] = (Math.random() - 0.5) * 90;
    speeds[index] = 15 + Math.random() * 11;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xb9d5d8, transparent: true, opacity: 0.52,
    depthWrite: false, fog: true
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.frustumCulled = false;
  rain.visible = false;
  rain.name = "Camera-following rain streaks with wind and velocity response";
  scene.add(rain);

  let activeProfile = createGraphicsProfile();
  return {
    object: rain,
    setEnabled(enabled) {
      rain.visible = Boolean(enabled);
      if (!enabled) material.opacity = 0;
    },
    setWeather(profile) {
      activeProfile = profile || createGraphicsProfile();
      rain.visible = activeProfile.precipitation > 0;
      material.opacity = activeProfile.precipitation > 0
        ? 0.34 + activeProfile.precipitation * 0.22
        : 0;
    },
    update(dt, center, motion = null, profile = activeProfile) {
      if (!rain.visible || !center) return;
      const velocityX = Number(motion?.x) || 0;
      const velocityZ = Number(motion?.z) || 0;
      const speed = Math.hypot(velocityX, velocityZ);
      const windX = Number(profile.windX) || 0;
      const windZ = Number(profile.windZ) || 0;
      const lateral = profile.rainLateralScale || 0.012 + speed * 0.0024;
      const streak = profile.rainStreakLength || 0.44 + speed * 0.072;
      const driftX = windX * 0.08 - velocityX * lateral * 0.7;
      const driftZ = windZ * 0.08 - velocityZ * lateral * 0.7;

      for (let index = 0; index < count; index++) {
        const offset = index * 3;
        let x = drops[offset] + driftX * dt;
        let y = drops[offset + 1] - speeds[index] * dt;
        let z = drops[offset + 2] + driftZ * dt;
        if (y < 0.35 || Math.abs(x - center.x) > 54 || Math.abs(z - center.z) > 54) {
          x = center.x + (Math.random() - 0.5) * 90;
          y = 24 + Math.random() * 8;
          z = center.z + (Math.random() - 0.5) * 90;
        }
        drops[offset] = x;
        drops[offset + 1] = y;
        drops[offset + 2] = z;

        const head = index * 6;
        positions[head] = x;
        positions[head + 1] = y;
        positions[head + 2] = z;
        positions[head + 3] = x - driftX * 0.045;
        positions[head + 4] = y - streak;
        positions[head + 5] = z - driftZ * 0.045;
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
  };
}

export function setNightEnvironment(scene, keyLight, fillLight, lamps, isDay, weather = "clear") {
  const profile = createGraphicsProfile({ isDay, weather });
  const atmosphere = scene.userData.miamiAtmosphere;
  scene.userData.miamiPhotorealEnvironment?.setDay(Boolean(isDay));
  const fogColor = isDay
    ? weather === "storm" ? 0x667d86 : weather === "mist" ? 0x9aaeb1 : 0x91aeb8
    : weather === "storm" ? 0x17232d : weather === "mist" ? 0x29383d : 0x111c2a;

  scene.background.set(isDay
    ? weather === "storm" ? 0x718b94 : 0x87aab7
    : weather === "mist" ? 0x17232b : 0x07121c);
  scene.fog.color.set(fogColor);
  scene.fog.density = profile.fogDensity;
  keyLight.color.set(isDay ? 0xffdfbd : 0x91a9c6);
  keyLight.position.set(-76, 132, 104);
  keyLight.intensity = profile.keyIntensity;
  fillLight.color.set(isDay ? 0xb7d4df : 0x8ba9bc);
  fillLight.intensity = profile.ambientIntensity;

  if (atmosphere) {
    atmosphere.sky.visible = isDay;
    atmosphere.stars.visible = !isDay && weather !== "storm" && weather !== "mist";
    atmosphere.moon.visible = !isDay && weather !== "storm";
    if (isDay) {
      atmosphere.sky.material.uniforms.turbidity.value = weather === "mist" ? 10.5 : weather === "storm" ? 9.2 : 7.2;
      atmosphere.sky.material.uniforms.sunPosition.value.set(-0.38, 0.66, 0.64).normalize();
    }
  }
  lamps.forEach((lampGroup) => { lampGroup.visible = !isDay; });
}
