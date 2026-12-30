import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";

export function createRenderPipeline(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const ssao = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
  ssao.kernelRadius = 9;
  ssao.minDistance = 0.002;
  ssao.maxDistance = 0.14;
  composer.addPass(ssao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.45, 0.28, 1.18);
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
  if (isDay) {
    scene.background.set(0x87aab7);
    scene.fog.color.set(0x8aaab3);
    scene.fog.density = 0.0015;
    keyLight.intensity = 2.4;
    fillLight.intensity = 0.48;
    lamps.forEach((lamp) => { lamp.visible = false; });
  } else {
    scene.background.set(0x07121c);
    scene.fog.color.set(0x101b27);
    scene.fog.density = 0.0026;
    keyLight.intensity = 0.42;
    fillLight.intensity = 0.13;
    lamps.forEach((lamp) => { lamp.visible = true; });
  }
}
