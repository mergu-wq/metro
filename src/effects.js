import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { Sky } from "three/addons/objects/Sky.js";
import { createCinematicProfile } from "./graphics-profile.js";

const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrade: { value: 1 },
    uDay: { value: 0 },
    uRain: { value: 0 },
    uSunPosition: { value: new THREE.Vector2(0.72, 0.72) },
    uSunVisible: { value: 0 },
    uAspect: { value: 1 }
  },
  vertexShader: \`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  \`,
  fragmentShader: \`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrade;
    uniform float uDay;
    uniform float uRain;
    uniform vec2 uSunPosition;
    uniform float uSunVisible;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.045, 0.46, luminance);
      float highlightMask = smoothstep(0.38, 0.88, luminance);
      color += vec3(-0.006, 0.012, 0.024) * shadowMask * uGrade;
      color += vec3(0.025, 0.010, -0.006) * highlightMask * uDay * uGrade;
      color += vec3(-0.002, 0.006, 0.014) * uRain * uGrade;
      color = (color - 0.18) * (1.055 + 0.035 * uDay) + 0.18;
      float gray = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(gray), color, 1.055);

      vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
      float vignette = smoothstep(0.24, 1.14, length(centered));
      color *= 1.0 - vignette * 0.16 * uGrade;

      float noiseValue = fract(sin(dot(gl_FragCoord.xy + vec2(uTime * 37.0, uTime * 19.0),
        vec2(12.9898, 78.233))) * 43758.5453);
      color += (noiseValue - 0.5) * 0.010 * uGrade;

      vec2 flareDelta = (vUv - uSunPosition) * vec2(uAspect, 1.0);
      float flareDistance = dot(flareDelta, flareDelta);
      float halo = exp(-flareDistance * 26.0) * 0.028;
      float horizontalStreak = exp(-abs(flareDelta.y) * 210.0) *
        exp(-abs(flareDelta.x) * 3.2) * 0.012;
      float angle = atan(flareDelta.y, flareDelta.x);
      float radialRays = pow(max(0.0, cos(angle * 8.0 + 0.2)), 22.0) *
        exp(-flareDistance * 4.8) * 0.008;
      vec3 flareColor = mix(vec3(1.0, 0.62, 0.39), vec3(0.67, 0.83, 1.0), uRain * 0.34);
      color += flareColor * (halo + horizontalStreak + radialRays) *
        uSunVisible * uDay * uGrade;
      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  \`
};

export function createRenderPipeline(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const ssao = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
  ssao.kernelRadius = 8;
  ssao.minDistance = 0.002;
  ssao.maxDistance = 0.12;
  composer.addPass(ssao);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.3, 1.12
  );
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
    resize(width, height) {
      composer.setSize(width, height);
      ssao.setSize(width, height);
      bloom.setSize(width, height);
      gradePass.uniforms.uAspect.value = width / Math.max(1, height);
    },
    setCinematic(enabled) {
      cinematicEnabled = Boolean(enabled);
      gradePass.uniforms.uGrade.value = cinematicEnabled ? 1 : 0;
    },
    update(elapsed, { isDay = false, rain = false, camera: activeCamera = camera, sun = null } = {}) {
      const profile = createCinematicProfile({ isDay, rain, cinematic: cinematicEnabled });
      gradePass.uniforms.uTime.value = elapsed;
      gradePass.uniforms.uGrade.value = profile.grade;
      gradePass.uniforms.uDay.value = profile.day;
      gradePass.uniforms.uRain.value = profile.rain;
      bloom.strength = profile.bloomStrength;
      bloom.threshold = profile.bloomThreshold;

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
        gradePass.uniforms.uSunVisible.value = isDay && inFront && inFrame ? 1 : 0;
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
  const reflector = new Reflector(new THREE.PlaneGeometry(10, 4.5), {
    clipBias: 0.002,
    textureWidth: 512,
    textureHeight: 512,
    color: 0x647c80
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(17, 0.018, 4.8);
  reflector.material.transparent = true;
  reflector.material.opacity = 0.42;
  reflector.visible = false;
  reflector.name = "Rain-only planar street reflection";
  scene.add(reflector);
  return {
    object: reflector,
    setWetness(enabled) {
      reflector.visible = Boolean(enabled);
      reflector.material.opacity = enabled ? 0.46 : 0;
    }
  };
}

export function createRain(scene, count = 1600) {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 90;
    positions[i * 3 + 1] = Math.random() * 28 + 1;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    speeds[i] = 13 + Math.random() * 9;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xb9d5d8, size: 0.045, transparent: true, opacity: 0.58,
    depthWrite: false, sizeAttenuation: true
  });
  const rain = new THREE.Points(geometry, material);
  rain.visible = false;
  scene.add(rain);
  return {
    object: rain,
    setEnabled(enabled) { rain.visible = enabled; },
    update(dt, center) {
      if (!rain.visible) return;
      const p = geometry.attributes.position;
      for (let i = 0; i < count; i++) {
        let y = p.getY(i) - speeds[i] * dt;
        let x = p.getX(i) - 1.1 * dt;
        let z = p.getZ(i) + 0.3 * dt;
        if (y < 0.3) {
          y = 25 + Math.random() * 6;
          x = center.x + (Math.random() - 0.5) * 90;
          z = center.z + (Math.random() - 0.5) * 90;
        }
        p.setXYZ(i, x, y, z);
      }
      p.needsUpdate = true;
    }
  };
}

export function setNightEnvironment(scene, keyLight, fillLight, lamps, isDay) {
  const atmosphere = scene.userData.miamiAtmosphere;
  if (isDay) {
    scene.background.set(0x87aab7);
    scene.fog.color.set(0x91aeb8);
    scene.fog.density = 0.00118;
    keyLight.color.set(0xffdfbd);
    keyLight.position.set(-76, 132, 104);
    keyLight.intensity = 2.25;
    fillLight.color.set(0xb7d4df);
    fillLight.intensity = 0.58;
    if (atmosphere) {
      atmosphere.sky.visible = true;
      atmosphere.stars.visible = false;
      atmosphere.moon.visible = false;
      atmosphere.sky.material.uniforms.sunPosition.value.set(-0.38, 0.66, 0.64).normalize();
    }
    lamps.forEach((lamp) => { lamp.visible = false; });
  } else {
    scene.background.set(0x07121c);
    scene.fog.color.set(0x111c2a);
    scene.fog.density = 0.00235;
    keyLight.color.set(0x91a9c6);
    keyLight.position.set(-76, 132, 104);
    keyLight.intensity = 0.32;
    fillLight.color.set(0x8ba9bc);
    fillLight.intensity = 0.18;
    if (atmosphere) {
      atmosphere.sky.visible = false;
      atmosphere.stars.visible = true;
      atmosphere.moon.visible = true;
    }
    lamps.forEach((lamp) => { lamp.visible = true; });
  }
}
