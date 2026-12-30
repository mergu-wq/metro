import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { Sky } from "three/addons/objects/Sky.js";

export function createRenderPipeline(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const ssao = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
  ssao.kernelRadius = 8;
  ssao.minDistance = 0.002;
  ssao.maxDistance = 0.12;
  composer.addPass(ssao);
  // Keep emissive signs legible without washing out the whole night street.
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.22, 1.24);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    composer,
    resize(width, height) {
      composer.setSize(width, height);
      ssao.setSize(width, height);
      bloom.setSize(width, height);
    },
    setBloom(value) { bloom.strength = value; }
  };
}

export function createMiamiAtmosphere(scene) {
  const sky = new Sky();
  sky.scale.setScalar(900);
  sky.material.uniforms.turbidity.value = 8.2;
  sky.material.uniforms.rayleigh.value = 2.25;
  sky.material.uniforms.mieCoefficient.value = 0.0042;
  sky.material.uniforms.mieDirectionalG.value = 0.82;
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
  scene.add(reflector);
  return reflector;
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
    scene.fog.density = 0.00135;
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
