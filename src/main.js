import * as THREE from "three";
import {
  createPhysics, createPlayerBody, stepPhysics, setHorizontalVelocity,
  jumpBody, isPlayerGrounded, teleportBody
} from "./physics.js";
import { createWorld } from "./world.js";
import { createRenderPipeline, createRain, createWetPuddle, setNightEnvironment, createMiamiAtmosphere } from "./effects.js";
import { normalizeEvidenceState, nextEvidenceIndex, recordEvidence, evidenceProgress } from "./investigation.js";
import { createGraphicsProfile } from "./graphics-profile.js";
import { createMiamiPhotorealEnvironment } from "./photorealism.js";

const $ = (id) => document.getElementById(id);
const canvas = $("view");
let basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
let currentPixelRatio = basePixelRatio;
let minimumPixelRatio = Math.min(0.9, basePixelRatio);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
renderer.setPixelRatio(currentPixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07121c);
scene.fog = new THREE.FogExp2(0x101b27, 0.0026);
createMiamiAtmosphere(scene);
createMiamiPhotorealEnvironment(scene);
const camera = new THREE.PerspectiveCamera(79, window.innerWidth / window.innerHeight, 0.08, 1000);
camera.rotation.order = "YXZ";
const fill = new THREE.HemisphereLight(0x9fb9bf, 0x1d2423, 0.13);
scene.add(fill);
const sun = new THREE.DirectionalLight(0xffd9ae, 0.42);
sun.position.set(-65, 95, 48); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -250; sun.shadow.camera.right = 250;
sun.shadow.camera.top = 185; sun.shadow.camera.bottom = -185;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 520;
sun.shadow.bias = -0.00018; scene.add(sun);
const pipeline = createRenderPipeline(renderer, scene, camera);
const rain = createRain(scene);
$("render-scale").textContent = currentPixelRatio.toFixed(2) + "×";
let lowPerformanceWindows = 0, highPerformanceWindows = 0;

function applyRenderScale(nextScale) {
  const scale = THREE.MathUtils.clamp(nextScale, minimumPixelRatio, basePixelRatio);
  if (Math.abs(scale - currentPixelRatio) < 0.015) return;
  currentPixelRatio = scale;
  renderer.setPixelRatio(currentPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  pipeline.resize(window.innerWidth, window.innerHeight);
  $("render-scale").textContent = currentPixelRatio.toFixed(2) + "×";
}

function adaptRenderScale(fps) {
  if (fps < 42 && currentPixelRatio > minimumPixelRatio + 0.02) {
    lowPerformanceWindows++;
    highPerformanceWindows = 0;
  } else if (fps > 58 && currentPixelRatio < basePixelRatio - 0.02) {
    highPerformanceWindows++;
    lowPerformanceWindows = 0;
  } else {
    lowPerformanceWindows = 0;
    highPerformanceWindows = 0;
  }

  if (lowPerformanceWindows >= 2) {
    applyRenderScale(currentPixelRatio - 0.12);
    lowPerformanceWindows = 0;
  } else if (highPerformanceWindows >= 5) {
    applyRenderScale(currentPixelRatio + 0.06);
    highPerformanceWindows = 0;
  }
}

let physics, player, world, wetPuddle;
let playing = false, pointerLocked = false, inVehicle = false, journalOpen = false;
let yaw = 0.12, pitch = -0.04, crouching = false, running = false;
let rainEnabled = false, isDay = false, cinematicEnabled = true, weatherMode = "clear", elapsed = 0, lastFrame = performance.now();
const cameraBaseFov = 79;
let frameSamples = 0, fpsLast = performance.now(), lastInteractScan = 0, toastTimer = 0;
let vehicleYaw = Math.PI, vehicleSpeed = 0;
let audioContext = null, footstepBuffer = null, stepDistance = 0;
let bobPhase = 0, grounded = false;
const keys = new Set();
const missionData = [
  {
    title: "Saltwater Photograph", short: "01 · Photograph", location: "LUMMUS PARK / SOUTH WALK",
    objective: "Lummus Park'ın güney yürüyüş yolundaki ıslanmış fotoğrafı incele.",
    journal: "Fotoğrafın arkasında Solana Hotel'in mührü ve 22:14 saati var. Karede, otele girmeden önce aynı beyaz sedanın sahil yolunda beklediği görülüyor.",
    analysis: "İlk bağlantı: Solana Hotel. Fotoğraf, sedanı olay saatinden önce sahile yerleştiriyor."
  },
  {
    title: "Recovered Camera Card", short: "02 · Camera Card", location: "OCEAN DRIVE / NORTH CURB",
    objective: "Ocean Drive üzerindeki kırılmış güvenlik kamerasının kartını bul.",
    journal: "Güvenlik kamerasından çıkan kartta silinmiş bir kayıt kurtarıldı. Plakanın son karakterleri 904 numaralı odaya ait servis fişiyle eşleşiyor.",
    analysis: "Plaka parçası ve servis fişi, aynı aracı otelin arka girişine bağlıyor."
  },
  {
    title: "The Room Key", short: "03 · Room 904", location: "SOLANA HOTEL / SERVICE WALK",
    objective: "Solana Hotel'in servis girişinde 904 numaralı odanın kartını ara.",
    journal: "Anahtar kartın manyetik izi, fotoğraftaki saatten üç dakika sonra kullanıldığını gösteriyor. Kartın üzerindeki tuz kalıntısı fotoğrafla aynı türde.",
    analysis: "Oda 904, fotoğraf ve kamera kaydıyla aynı zaman çizelgesine oturuyor."
  },
  {
    title: "Harbor Ledger", short: "04 · Ledger", location: "WEST END / SERVICE LANE",
    objective: "Batı servis yolunda gece teslimatlarını kaydeden defteri bul.",
    journal: "Defterde gece teslimatları ve sahte oda numaraları var. Son sayfada aynı sedanın limana yaptığı iki sefer kaydedilmiş.",
    analysis: "Otel kayıtları, liman teslimatlarını gizlemek için kullanılmış olabilir."
  },
  {
    title: "Voice Memo", short: "05 · Voice Memo", location: "NORTH WALK / PARKED SEDAN",
    objective: "Kuzey yürüyüş yolunda bırakılmış ses kayıt cihazını incele.",
    journal: "Kayıtta kesilmiş bir mesaj var: 'Gelgit çekilmeden önce kuzey iskelesine getir.' Ses, liman defterindeki ikinci teslimatla aynı geceye ait.",
    analysis: "Vaka, otel sınırını aşıyor. Sonraki dosya kuzey iskelesine uzanıyor."
  }
];
let collected = missionData.map(() => false), currentMission = 0;
const saveKey = "miami-after-hours-save-v3";
const legacySaveKey = "miami-after-hours-save-v2";

function initializeFootstepAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass || audioContext) return;
  try {
    audioContext = new AudioContextClass();
    footstepBuffer = audioContext.createBuffer(1, Math.floor(audioContext.sampleRate * 0.11), audioContext.sampleRate);
    const channel = footstepBuffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / channel.length, 3);
  } catch (error) { console.warn('Footstep audio unavailable:', error); audioContext = null; }
}
function playFootstep(intensity = 1) {
  if (!audioContext || !footstepBuffer) return;
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = footstepBuffer; filter.type = 'lowpass'; filter.frequency.value = 170 + Math.random() * 90;
  gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.045 * intensity, audioContext.currentTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.105);
  source.connect(filter); filter.connect(gain); gain.connect(audioContext.destination); source.start();
}
function showToast(message) {
  const element = $("toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
}
function setLoading(message) { $("loading-text").textContent = message; }
function loadSave() {
  try {
    const stored = localStorage.getItem(saveKey) || localStorage.getItem(legacySaveKey);
    const save = JSON.parse(stored || "null");
    if (save && Array.isArray(save.collected)) {
      collected = normalizeEvidenceState(save.collected, missionData.length);
      currentMission = nextEvidenceIndex(collected);
    }
  } catch (error) { console.warn("Save data ignored:", error); }
}
function saveProgress() {
  try {
    localStorage.setItem(saveKey, JSON.stringify({
      collected, currentMission, savedAt: new Date().toISOString(), version: 3
    }));
  } catch (error) { console.warn("Save unavailable:", error); }
}
function renderObjectives() {
  const progress = evidenceProgress(collected);
  $("objectives").innerHTML = missionData.map((mission, index) =>
    '<div class="objective ' + (collected[index] ? "done" : "") + '">' +
    "<b>" + (collected[index] ? "✓" : String(index + 1).padStart(2, "0")) + "</b>" + mission.short + "</div>"
  ).join("");
  $("progress-bar").style.width = (progress.ratio * 100) + "%";
  $("progress-label").textContent = progress.found + " / " + progress.total + " EVIDENCE LOGGED";
  $("mission-copy").textContent = progress.complete
    ? "Case 01 tamamlandı. Bulunan kayıtlar kuzey iskelesindeki yeni soruşturmanın izini veriyor."
    : missionData[currentMission].objective;
}
function renderJournal() {
  const progress = evidenceProgress(collected);
  $("journal-status").textContent = progress.complete ? "CASE FILE CLOSED · NEXT LEAD LOCATED" : "INVESTIGATION ACTIVE";
  $("journal-progress").textContent = progress.found + " / " + progress.total + " RECOVERED";
  $("journal-list").innerHTML = missionData.map((mission, index) => {
    const recovered = collected[index];
    const active = index === currentMission && !recovered;
    const state = recovered ? "RECOVERED" : active ? "ACTIVE LEAD" : "SEALED";
    const title = recovered || active ? mission.title : "UNIDENTIFIED EVIDENCE";
    const detail = recovered ? mission.journal : active ? mission.objective : "Önceki kanıtlar kaydedildiğinde bu iz açılacak.";
    const note = recovered ? mission.analysis : mission.location;
    return '<article class="journal-entry ' + (recovered ? "recovered" : active ? "active" : "sealed") + '">' +
      '<div class="journal-entry-index">' + String(index + 1).padStart(2, "0") + '</div>' +
      '<div class="journal-entry-body"><div class="journal-entry-state">' + state + '</div>' +
      '<h3>' + title + '</h3><p>' + detail + '</p><small>' + note + '</small></div>' +
      '<div class="journal-entry-mark">' + (recovered ? "✓" : active ? "◎" : "—") + '</div></article>';
  }).join("");
}
function setJournalOpen(open) {
  if (open && !playing) return;
  journalOpen = Boolean(open);
  const panel = $("case-journal");
  panel.classList.toggle("visible", journalOpen);
  panel.setAttribute("aria-hidden", String(!journalOpen));
  $("journal-btn").setAttribute("aria-expanded", String(journalOpen));
  keys.clear();
  stepDistance = 0;
  if (journalOpen) {
    if (pointerLocked) document.exitPointerLock();
    renderJournal();
    $("journal-close").focus();
  } else {
    $("journal-btn").focus();
  }
}
function missionComplete(index) {
  const result = recordEvidence(collected, index);
  if (!result.accepted) return;
  collected = result.collected;
  currentMission = result.nextIndex;
  renderObjectives();
  renderJournal();
  saveProgress();
  if (world?.interactables[index]) world.interactables[index].group.visible = false;
  if (result.complete) showToast("CASE 01 COMPLETE · THE NORTH PIER IS THE NEXT LEAD");
  else showToast("EVIDENCE LOGGED · " + missionData[index].title.toUpperCase());
}
function updatePrompt() {
  if (!playing || inVehicle || journalOpen) { $("prompt").classList.remove("visible"); return; }
  const p = player.body.translation();
  let nearest = null, nearestDistance = 3.7;
  for (const item of world.interactables) {
    if (item.collected || collected[item.index] || !item.group.visible) continue;
    const d = Math.hypot(item.spec.x - p.x, item.spec.z - p.z);
    if (d < nearestDistance) { nearest = item; nearestDistance = d; }
  }
  if (nearest) {
    $("prompt").textContent = "E  ·  EXAMINE " + nearest.spec.title.toUpperCase();
    $("prompt").classList.add("visible"); $("prompt").dataset.target = String(nearest.index); return;
  }
  if (world.vehicle) {
    const vp = world.vehicle.body.translation();
    if (Math.hypot(vp.x - p.x, vp.z - p.z) < 4.8) {
      $("prompt").textContent = "F  ·  ENTER VEHICLE";
      $("prompt").classList.add("visible"); $("prompt").dataset.target = "vehicle"; return;
    }
  }
  $("prompt").classList.remove("visible");
}
function interact() {
  if (!playing || inVehicle || journalOpen) return;
  const p = player.body.translation();
  let nearest = null, dist = 3.7;
  for (const item of world.interactables) {
    if (item.collected || collected[item.index] || !item.group.visible) continue;
    const d = Math.hypot(item.spec.x - p.x, item.spec.z - p.z);
    if (d < dist) { nearest = item; dist = d; }
  }
  if (nearest) {
    if (nearest.index !== currentMission) { showToast("BU KANIT HENÜZ DOSYAYA AÇILMADI."); return; }
    showToast(nearest.spec.description);
    nearest.collected = true; missionComplete(nearest.index); return;
  }
  if (world.vehicle) {
    const vp = world.vehicle.body.translation();
    if (Math.hypot(vp.x - p.x, vp.z - p.z) < 4.8) { enterVehicle(); return; }
  }
  showToast("YAKINDA İNCELENECEK BİR ŞEY YOK.");
}
function enterVehicle() {
  if (!world.vehicle || inVehicle) return;
  const p = player.body.translation(), vp = world.vehicle.body.translation();
  if (Math.hypot(vp.x - p.x, vp.z - p.z) > 4.8) return;
  inVehicle = true; vehicleYaw = world.vehicle.yaw;
  player.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  $("mode").textContent = "DRIVING"; $("prompt").classList.remove("visible");
  showToast("ARAÇ KONTROLÜ · WASD SÜRÜŞ · F İN");
}
function exitVehicle() {
  if (!inVehicle || !world.vehicle) return;
  const vp = world.vehicle.body.translation();
  const side = new THREE.Vector3(Math.cos(vehicleYaw), 0, -Math.sin(vehicleYaw));
  teleportBody(player.body, vp.x + side.x * 2.4, 1.02, vp.z + side.z * 2.4);
  inVehicle = false; vehicleSpeed = 0; $("mode").textContent = "ON FOOT";
  showToast("ARAÇTAN İNİLDİ");
}
function updateOnFoot(dt) {
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const wish = new THREE.Vector3();
  if (keys.has("w") || keys.has("arrowup")) wish.add(forward);
  if (keys.has("s") || keys.has("arrowdown")) wish.sub(forward);
  if (keys.has("d") || keys.has("arrowright")) wish.add(right);
  if (keys.has("a") || keys.has("arrowleft")) wish.sub(right);
  if (wish.lengthSq() > 0) wish.normalize();
  crouching = keys.has("control"); running = keys.has("shift") && !crouching;
  const speed = crouching ? 1.45 : running ? 5.2 : 3.15;
  setHorizontalVelocity(player.body, wish.x * speed, wish.z * speed);
  if (wish.lengthSq() > 0 && grounded) {
    stepDistance += speed * dt;
    const stride = crouching ? 2.65 : running ? 1.55 : 2.05;
    if (stepDistance >= stride) { playFootstep(crouching ? 0.45 : running ? 1 : 0.7); stepDistance = 0; }
  } else if (wish.lengthSq() === 0) stepDistance = 0;
  if (keys.has(" ") && grounded) { jumpBody(player.body, 5.15); keys.delete(" "); }
  if (!pointerLocked) $("prompt").classList.remove("visible");
}
function updateVehicle(dt) {
  if (!world.vehicle) return;
  const accelerate = keys.has("w") || keys.has("arrowup");
  const brake = keys.has("s") || keys.has("arrowdown");
  const steering = (keys.has("d") || keys.has("arrowright") ? 1 : 0) -
    (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  if (accelerate) vehicleSpeed = Math.min(19, vehicleSpeed + 8.5 * dt);
  else if (brake) vehicleSpeed = Math.max(-5, vehicleSpeed - 11 * dt);
  else vehicleSpeed *= Math.max(0, 1 - 1.8 * dt);
  if (Math.abs(vehicleSpeed) > 0.25) vehicleYaw += steering * dt * Math.min(1, Math.abs(vehicleSpeed) / 5) * Math.sign(vehicleSpeed) * 0.78;
  const direction = new THREE.Vector3(-Math.sin(vehicleYaw), 0, -Math.cos(vehicleYaw));
  const body = world.vehicle.body, v = body.linvel();
  body.setLinvel({ x: direction.x * vehicleSpeed, y: v.y, z: direction.z * vehicleSpeed }, true);
  body.setRotation({ x: 0, y: Math.sin(vehicleYaw / 2), z: 0, w: Math.cos(vehicleYaw / 2) }, true);
  world.vehicle.yaw = vehicleYaw;
  const p = body.translation();
  world.vehicle.mesh.position.set(p.x, p.y - 0.62, p.z);
  world.vehicle.mesh.rotation.y = vehicleYaw;
  world.vehicle.speed = vehicleSpeed;
}
function updateCamera(dt) {
  if (inVehicle && world.vehicle) {
    const p = world.vehicle.body.translation();
    camera.position.set(p.x, p.y + 1.02, p.z);
    camera.rotation.set(-0.025, vehicleYaw, 0, "YXZ");
  } else {
    const p = player.body.translation();
    const moving = keys.has("w") || keys.has("a") || keys.has("s") || keys.has("d");
    const bobSpeed = running ? 13.5 : crouching ? 7.5 : 9.5;
    const bobAmount = moving && grounded ? (running ? 0.045 : crouching ? 0.012 : 0.025) : 0;
    bobPhase += dt * bobSpeed * 5;
    camera.position.set(p.x, p.y + (crouching ? 0.3 : 0.88) + Math.sin(bobPhase) * bobAmount, p.z);
    camera.rotation.set(pitch + Math.sin(bobPhase * 0.5) * bobAmount * 0.16, yaw, Math.sin(bobPhase) * bobAmount * 0.22, "YXZ");
  }
  const profile = getGraphicsProfile();
  const targetFov = cameraBaseFov + profile.cameraFovOffset;
  const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 3.8, dt);
  if (Math.abs(nextFov - camera.fov) > 0.015) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
}
function updateClock() {
  const baseMinutes = Math.floor(elapsed * 0.22);
  const mins = (48 + baseMinutes) % 60;
  const hours = (22 + Math.floor((48 + baseMinutes) / 60)) % 24;
  $("clock").textContent = String(hours).padStart(2, "0") + ":" + String(mins).padStart(2, "0");
}
function getPlayerMotion() {
  if (inVehicle && world?.vehicle) {
    const x = -Math.sin(vehicleYaw) * vehicleSpeed;
    const z = -Math.cos(vehicleYaw) * vehicleSpeed;
    return { x, z, speed: Math.hypot(x, z) };
  }
  if (player?.body) {
    const velocity = player.body.linvel();
    return { x: velocity.x, z: velocity.z, speed: Math.hypot(velocity.x, velocity.z) };
  }
  return { x: 0, z: 0, speed: 0 };
}
function getGraphicsProfile() {
  return createGraphicsProfile({
    isDay, weather: weatherMode, cinematic: cinematicEnabled,
    speed: getPlayerMotion().speed
  });
}
function applyEnvironment() {
  const profile = getGraphicsProfile();
  rain.setWeather(profile);
  setNightEnvironment(scene, sun, fill, world?.lamps || [], isDay, weatherMode);
  world?.setWetness?.(profile.wetness);
  world?.setEnvironment?.(isDay, profile.rain > 0, weatherMode);
  wetPuddle?.setWetness?.(profile.wetness > 0, profile.wetness);
  const labels = { clear: "CLEAR", mist: "SEA MIST", rain: "TROPICAL RAIN", storm: "STORM" };
  const next = { clear: "MIST", mist: "RAIN", rain: "STORM", storm: "CLEAR" };
  $("weather-label").textContent = labels[weatherMode];
  $("weather-btn").textContent = next[weatherMode] + " ▸";
  $("weather-btn").dataset.weather = weatherMode;
  $("weather-btn").setAttribute("aria-label", "Current weather: " + labels[weatherMode] + ". Click for " + next[weatherMode].toLowerCase());
  return profile;
}
function setWeather(mode, notify = true) {
  const allowed = ["clear", "mist", "rain", "storm"];
  weatherMode = allowed.includes(mode) ? mode : "clear";
  rainEnabled = weatherMode === "rain" || weatherMode === "storm";
  applyEnvironment();
  if (notify) {
    const messages = {
      clear: "THE STORM FRONT HAS PASSED",
      mist: "ATLANTIC SEA MIST ROLLING IN",
      rain: "TROPICAL SHOWER MOVING IN",
      storm: "TROPICAL STORM WARNING · HIGH WINDS"
    };
    showToast(messages[weatherMode]);
  }
}
function cycleWeather() {
  const modes = ["clear", "mist", "rain", "storm"];
  setWeather(modes[(modes.indexOf(weatherMode) + 1) % modes.length]);
}
function setDay(enabled) {
  isDay = enabled;
  applyEnvironment();
  $("clock").textContent = enabled ? "14:20" : "22:48";
}
function onKeyDown(event) {
  const key = event.key.toLowerCase();
  if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", "control", " "].includes(key)) {
    keys.add(key); if (playing) event.preventDefault();
  }
  if (key === "j" && !event.repeat && playing) {
    event.preventDefault();
    setJournalOpen(!journalOpen);
    return;
  }
  if (key === "escape" && journalOpen) {
    event.preventDefault();
    setJournalOpen(false);
    return;
  }
  if (key === "e" && !event.repeat) interact();
  if (key === "f" && !event.repeat && !journalOpen) { if (inVehicle) exitVehicle(); else if (world?.vehicle) enterVehicle(); }
  if (key === "escape") keys.clear();
}
document.addEventListener("keydown", onKeyDown);
document.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener("blur", () => { keys.clear(); stepDistance = 0; });
document.addEventListener("mousemove", (event) => {
  if (!playing || !pointerLocked || inVehicle) return;
  yaw -= event.movementX * 0.0021;
  pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.0017, -1.22, 1.12);
});
document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas;
  $("help").textContent = journalOpen
    ? "CASE FILE OPEN · J / ESC CLOSE"
    : playing && !pointerLocked && !inVehicle
      ? "CLICK TO CAPTURE MOUSE · J CASE FILE · ESC RELEASE"
      : "WASD MOVE · SHIFT SPRINT · CTRL CROUCH · SPACE JUMP · E INTERACT · F VEHICLE · J CASE FILE · ESC RELEASE";
});
$("start-btn").addEventListener("click", () => {
  initializeFootstepAudio();
  $("start").classList.add("hidden"); playing = true;
  if (canvas.requestPointerLock) canvas.requestPointerLock();
  showToast("MARA VALE · CASE FILE 01 OPENED");
});
$("weather-btn").addEventListener("click", cycleWeather);
$("time-btn").addEventListener("click", () => setDay(!isDay));
$("cinema-btn").addEventListener("click", () => {
  cinematicEnabled = !cinematicEnabled;
  pipeline.setCinematic(cinematicEnabled);
  applyEnvironment();
  $("cinema-btn").setAttribute("aria-pressed", String(cinematicEnabled));
  $("cinema-btn").textContent = cinematicEnabled ? "CINEMA ON" : "CINEMA OFF";
  showToast(cinematicEnabled ? "CINEMATIC GRADE ENABLED" : "CINEMATIC GRADE DISABLED");
});
$("journal-btn").addEventListener("click", () => setJournalOpen(!journalOpen));
$("journal-close").addEventListener("click", () => setJournalOpen(false));
canvas.addEventListener("click", () => { if (playing && !pointerLocked && !inVehicle) canvas.requestPointerLock?.(); });

async function initialize() {
  try {
    loadSave(); renderObjectives();
    setLoading("Rapier collision world is starting…");
    physics = await createPhysics();
    player = createPlayerBody(physics, -14, 7.5);
    setLoading("Three.js district, licensed models and street props…");
    world = await createWorld(scene, physics, setLoading);
    wetPuddle = createWetPuddle(scene);
    applyEnvironment();
    world.interactables.forEach((item) => {
      if (collected[item.index]) { item.collected = true; item.group.visible = false; }
    });
    const buildingLabel = world.buildingSource.includes("lod2")
      ? "COUNTY LOD2 3D"
      : world.buildingSource === "miami-dade-2018-footprints"
        ? "MIAMI-DADE GIS"
        : "ART DECO FALLBACK";
    const streetLabel = world.streetCount
      ? world.streetCount + " COUNTY STREETS"
      : "LOCAL STREET FALLBACK";
    $("world-status").textContent = "SOUTH BEACH · " + buildingLabel + " · " + streetLabel;
    $("loading").classList.add("hidden");
    showToast(world.buildingsLoaded + " BUILDINGS · " + streetLabel + " · " +
      world.hotelMatches + " HOTEL FACADES · " + world.historicBuildingMatches +
      " HISTORIC · " + world.rooftopUnits + " ROOFTOP UNITS");
    requestAnimationFrame(loop);
  } catch (error) {
    console.error("MIAMI startup failed:", error);
    setLoading("Başlatma hatası: " + error.message);
    $("world-status").textContent = "STARTUP ERROR";
  }
}
function loop(now) {
  const dt = Math.min(0.04, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now; elapsed += dt;
  if (playing && !journalOpen && physics && player && world) {
    if (inVehicle) updateVehicle(dt); else updateOnFoot(dt);
    stepPhysics(physics, dt);
    grounded = isPlayerGrounded(physics, player);
    updateCamera(dt);
    world.update(dt, elapsed, currentMission, camera.position);
    const p = inVehicle && world.vehicle ? world.vehicle.body.translation() : player.body.translation();
    rain.update(dt, p, getPlayerMotion(), getGraphicsProfile());
    if (now - lastInteractScan > 120) { updatePrompt(); lastInteractScan = now; }
    updateClock();
    $("mode").textContent = inVehicle ? "DRIVING" : crouching ? "CROUCH" : running ? "SPRINT" : "ON FOOT";
  } else if (world) {
    world.update(dt, elapsed, currentMission, camera.position);
    rain.update(dt, new THREE.Vector3(0, 1.7, 0), { x: 0, z: 0 }, getGraphicsProfile());
  }
  pipeline.update(elapsed, { profile: getGraphicsProfile(), camera, sun });
  pipeline.composer.render();
  frameSamples++;
  if (now - fpsLast >= 600) {
    const fps = Math.round(frameSamples * 1000 / (now - fpsLast));
    $("fps").textContent = String(fps);
    $("frame-time").textContent = (1000 / Math.max(1, fps)).toFixed(1) + " ms";
    adaptRenderScale(fps);
    frameSamples = 0; fpsLast = now;
  }
  requestAnimationFrame(loop);
}
window.addEventListener("resize", () => {
  const width = window.innerWidth, height = window.innerHeight;
  camera.aspect = width / height; camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
  minimumPixelRatio = Math.min(0.9, basePixelRatio);
  currentPixelRatio = THREE.MathUtils.clamp(currentPixelRatio, minimumPixelRatio, basePixelRatio);
  renderer.setPixelRatio(currentPixelRatio);
  $("render-scale").textContent = currentPixelRatio.toFixed(2) + "×";
  pipeline.resize(width, height);
});
initialize();
