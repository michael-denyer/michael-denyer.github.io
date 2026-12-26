import * as THREE from "../vendor/three-bundle.min.js?v=5c5d4a6ac8b9";
import * as sfx from "./audio.js?v=5c5d4a6ac8b9";
import { fallback, fetchLive } from "./data.js?v=5c5d4a6ac8b9";
import { advanceChase, damp } from "./crew-animation.js?v=5c5d4a6ac8b9";
import { buildWorkshop, createWorkshopEnvMap, updateWorkshop } from "./workshop.js?v=5c5d4a6ac8b9";
import { buildCrew3D } from "./crew3d.js?v=5c5d4a6ac8b9";
import { createEffects3D } from "./effects3d.js?v=5c5d4a6ac8b9";
import { createSplitFlap } from "./split-flap.js?v=5c5d4a6ac8b9";

const canvas = document.getElementById("scene");
const hudLayer = document.getElementById("hud-layer");
const tooltipEl = document.getElementById("hover-tip");
const tickerTrack = document.getElementById("ticker-track");
const roomSlider = document.getElementById("room-position");
const modeBtn = document.getElementById("mode");
const motionBtn = document.getElementById("motion");
const sfxBtn = document.getElementById("sfx");
const repoBoard = document.querySelector(".repo-board");

// ---- WebGL initialization with graceful fallback ----
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
} catch {
  const notice = document.createElement("p");
  notice.className = "nojs";
  notice.textContent = "WebGL is unavailable in this browser — visit github.com/michael-denyer.";
  document.body.appendChild(notice);
  throw new Error("WebGL unavailable");
}

renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1b2e);
scene.fog = new THREE.FogExp2(0x101e33, 0.011);
scene.environment = createWorkshopEnvMap(renderer);
scene.environmentIntensity = 1.3;

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.2, 60);
camera.position.set(0, 4.15, 17.6);
camera.lookAt(0, 3.85, 0);

// Selective HDR bloom tuned so obsidian stays razor-sharp while bioluminescent cores radiate cleanly
const composer = new THREE.EffectComposer(renderer);
composer.addPass(new THREE.RenderPass(scene, camera));
const bloomPass = new THREE.UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.24,
  0.38,
  0.96
);
composer.addPass(bloomPass);
composer.addPass(new THREE.OutputPass());

// Build 3D Obsidian & Bioluminescent Glass Workshop + Articulated Animal Crew + Effects
const workshop = buildWorkshop(scene);
const effects = createEffects3D(scene, hudLayer);

// The room opens without waiting for the crew's meshes, 1.4 MB of the download
let crew = null;
const crewArrives = buildCrew3D(scene, workshop).then((loaded) => {
  crew = loaded;
  requestFrame();
});
crewArrives.catch((error) => console.error("The crew could not be loaded", error));

// ---- Lighting mode (Midnight Bioluminescence vs Twilight Sapphire Atelier) ----
let nightMode = true;
const darkPref = matchMedia("(prefers-color-scheme: dark)");
nightMode = darkPref.matches || true; // Default to Midnight Bioluminescence for maximum obsidian contrast
let dayMix = nightMode ? 0 : 1;

function syncLighting() {
  modeBtn.setAttribute("aria-pressed", String(nightMode));
  modeBtn.setAttribute("aria-label", nightMode ? "Midnight bioluminescence" : "Twilight sapphire lighting");
  modeBtn.title = nightMode ? "Switch to Twilight Sapphire lighting" : "Switch to Midnight Bioluminescence";
  document.documentElement.dataset.theme = nightMode ? "night" : "day";
  requestFrame();
}
modeBtn.addEventListener("click", () => {
  nightMode = !nightMode;
  syncLighting();
});
darkPref.addEventListener("change", (e) => {
  nightMode = e.matches;
  syncLighting();
});

// ---- Motion & Audio controls ----
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
let motionPaused = motionPreference.matches;
let scheduledFrame = 0;

function requestFrame() {
  if (!scheduledFrame) scheduledFrame = requestAnimationFrame(frame);
}

const splitFlap = createSplitFlap(repoBoard, {
  onManualFlip: () => sfx.flapClick(),
});

function syncMotion() {
  motionBtn.setAttribute("aria-pressed", String(motionPaused));
  motionBtn.title = motionPaused ? "Resume the machinery" : "Pause the machinery";
  motionBtn.querySelector(".motion-icon").textContent = motionPaused ? "▷" : "Ⅱ";
  splitFlap.setPaused(motionPaused);
  lastRealTime = performance.now();
  requestFrame();
}
motionBtn.addEventListener("click", () => {
  motionPaused = !motionPaused;
  syncMotion();
});
motionPreference.addEventListener("change", (e) => {
  motionPaused = e.matches;
  syncMotion();
});

sfxBtn.addEventListener("click", () => {
  sfx.setMuted(!sfx.isMuted());
  sfxBtn.classList.toggle("muted", sfx.isMuted());
  sfxBtn.setAttribute("aria-pressed", String(!sfx.isMuted()));
});

// ---- Live GitHub Data + Ticker ----
let data = fallback;
const refreshInterval = 10 * 60 * 1000;
let lastRefresh = 0;
let refreshing = false;
let tickerText = "";

function updateTickerDom() {
  const joined = data.ticker.join("|");
  if (joined === tickerText) return;
  tickerText = joined;
  tickerTrack.replaceChildren();
  for (let repeat = 0; repeat < 3; repeat++) {
    for (const entry of data.ticker) {
      const item = document.createElement("span");
      item.className = "ticker-item";
      const sepIdx = entry.indexOf(": ");
      if (sepIdx > 0 && sepIdx < 42) {
        const repo = document.createElement("span");
        repo.className = "ticker-repo";
        repo.textContent = entry.slice(0, sepIdx);
        const msg = document.createElement("span");
        msg.className = "ticker-msg";
        msg.textContent = entry.slice(sepIdx + 2);
        item.append(repo, msg);
      } else {
        const msg = document.createElement("span");
        msg.className = "ticker-msg";
        msg.textContent = entry;
        item.append(msg);
      }
      const sep = document.createElement("span");
      sep.className = "ticker-sep";
      sep.textContent = "◆";
      tickerTrack.append(item, sep);
    }
  }
}
updateTickerDom();
splitFlap.setRepos(data.repos);

async function refreshData() {
  if (document.hidden || refreshing || Date.now() - lastRefresh < refreshInterval) return;
  refreshing = true;
  lastRefresh = Date.now();
  try {
    data = await fetchLive(data);
    updateTickerDom();
    splitFlap.setRepos(data.repos);
    requestFrame();
  } finally {
    refreshing = false;
  }
}
refreshData();
setInterval(refreshData, refreshInterval);
document.addEventListener("visibilitychange", refreshData);

// ---- Interactive State & Raycasting ----
const fx = {
  whistle: 0,
  woof: 0,
  telegraph: 0,
  surge: 0,
  zoomie: 0,
  airshipHappy: 0,
  coalFlash: 0,
  pets: new Map(),
};

let nowMs = 1000;
let gearPhase = 0;
let pulsePhase = 0;
let tickerOffset = 0;
let lastRealTime = performance.now();

// Track coordinates stay in exact check-crew.mjs units [700..1240], mapped cleanly to 3D stage [-2.8..+2.8]
const runaway = { x: 760, dir: 1, min: 700, max: 1240 };
const chasingKitten = { x: 668, dir: 1, velocity: 90 };
const WORLD_PER_TRACK = 2.8 / 270;
const trackToWorldX = (x) => (x - 970) * WORLD_PER_TRACK;
const mothPos = new THREE.Vector3(0, 0.72, 2.02);
let prevMothY = 0.72;

const pointer = { nx: 0, ny: 0, movedAt: -Infinity };
// Where the crew looks: the pointer, projected onto a plane just in front of them, until it rests
const pointerWorld = new THREE.Vector3();
let attention = 0;
const camPar = { x: 0, y: 0 };
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let hoveredInfo = null;

function findInteractive(clientX, clientY) {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  for (const hit of hits) {
    if (hit.object.userData?.interactive) return hit.object.userData.interactive;
  }
  return null;
}

function trackPointer(e) {
  pointer.nx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ny = (e.clientY / window.innerHeight) * 2 - 1;
  pointer.movedAt = nowMs;
}

canvas.addEventListener("pointermove", (e) => {
  if (drag && e.pointerId !== drag.id) return;
  trackPointer(e);
  // A mouse button released under a context menu never reaches the page
  if (drag && e.pointerType === "mouse" && e.buttons === 0) drag = null;
  if (drag) {
    const dx = e.clientX - drag.fromX;
    drag.moved ||= Math.hypot(dx, e.clientY - drag.fromY) > 8;
    if (drag.moved) {
      roomSlider.value = (drag.fromValue - (dx * SLIDER_REACH) / panPixels).toFixed(1);
      tooltipEl.style.opacity = "0";
    }
    requestFrame();
    return;
  }
  hoveredInfo = findInteractive(e.clientX, e.clientY);
  canvas.style.cursor = hoveredInfo ? "pointer" : "default";
  if (hoveredInfo && window.innerWidth > 720) {
    tooltipEl.textContent = hoveredInfo.label;
    tooltipEl.style.opacity = "1";
    tooltipEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY - 18}px, 0) translate(-50%, -100%)`;
  } else {
    tooltipEl.style.opacity = "0";
  }
  requestFrame();
});

canvas.addEventListener("pointerleave", () => {
  tooltipEl.style.opacity = "0";
});

function trigger(info) {
  // The moth pets the kitten, and it can be clicked before the crew has loaded
  if (!info || (info.act === "pet" && !crew)) return;
  if (info.act === "pet") {
    if (info.id === "sleeper") {
      fx.pets.set("sleeper", nowMs + 2800);
      effects.spawnHearts(crew.sleeper.anchor, 5);
      effects.spawnSonicRing(crew.sleeper.anchor, 0x10f5a8, 2, 1.3);
      effects.speak(crew.sleeper.anchor.clone().add(new THREE.Vector3(0, 0.32, 0)), "purr…", "emerald");
      sfx.purr();
    } else if (info.id === "kitten") {
      fx.pets.set("kitten", nowMs + 1800);
      fx.zoomie = nowMs + 3400;
      effects.spawnHearts(crew.kitten.anchor, 5);
      effects.spawnSparks(crew.kitten.anchor, 10, 0x00f2ff, 2.5);
      effects.spawnSonicRing(crew.kitten.anchor, 0x00f2ff, 2, 1.15);
      effects.speak(crew.kitten.anchor.clone().add(new THREE.Vector3(0, 0.34, 0)), "mew", "cyan");
      sfx.mew();
    } else if (info.id === "ladder") {
      fx.pets.set("ladder", nowMs + 2000);
      effects.spawnHearts(crew.engineer.anchor, 5);
      effects.spawnSparks(crew.engineer.anchor.clone().add(new THREE.Vector3(0.35, -0.25, 0.2)), 12, 0xffc854, 2.8);
      effects.spawnSonicRing(crew.engineer.anchor, 0xffc854, 2, 1.25);
      effects.speak(crew.engineer.anchor.clone().add(new THREE.Vector3(0, 0.3, 0)), "clink", "gold");
      sfx.clank();
    } else if (info.id === "operator") {
      fx.pets.set("operator", nowMs + 2000);
      fx.telegraph = Math.max(fx.telegraph, nowMs + 1600);
      effects.spawnHearts(crew.operator.anchor, 5);
      effects.spawnSonicRing(crew.operator.anchor, 0x00f2ff, 2, 1.2);
      effects.speak(crew.operator.anchor.clone().add(new THREE.Vector3(0, 0.34, 0)), "· · — ·", "cyan");
      sfx.morse([0, 0, 1, 0, 0], 680);
    }
  } else if (info.act === "woof") {
    fx.woof = nowMs + 2000;
    fx.coalFlash = nowMs + 1500;
    effects.spawnSonicRing(crew.stoker.anchor, 0xffae34, 2, 1.65);
    effects.speak(crew.stoker.anchor.clone().add(new THREE.Vector3(0, 0.24, 0)), "woof", "gold");
    effects.spawnSparks(new THREE.Vector3(-7.05, 1.15, 0.65), 22, 0xff9b28, 3.8);
    sfx.woof();
  } else if (info.act === "airdrop") {
    fx.airshipHappy = nowMs + 2000;
    const dropPos = workshop.airship.group.position.clone().add(new THREE.Vector3(0, -1.25, 0.2));
    effects.spawnSonicRing(dropPos, 0x00f2ff, 2, 1.35);
    effects.speak(dropPos.clone().add(new THREE.Vector3(0.55, -0.35, 0)), "yip", "cyan");
    effects.spawnParcel(dropPos, () => sfx.clank());
    sfx.yip();
  } else if (info.act === "whistle") {
    fx.whistle = nowMs + 2400;
    effects.spawnSonicRing(workshop.whistle.ventPos, 0xffc854, 3, 2.35);
    effects.speak(workshop.whistle.ventPos.clone().add(new THREE.Vector3(0.75, 0.15, 0)), "tooot", "gold");
    effects.spawnSteam(workshop.whistle.ventPos, 14, 1.7);
    // Crisp sonic startle sparks over startled crew (no clunky overlapping badges)
    const startled = crew ? [crew.engineer, crew.operator, crew.kitten, crew.sleeper] : [];
    for (const { anchor } of startled) {
      effects.spawnSparks(anchor.clone().add(new THREE.Vector3(0, 0.42, 0)), 6, 0xffd268, 1.8);
      effects.spawnSonicRing(anchor.clone().add(new THREE.Vector3(0, 0.35, 0)), 0xffd268, 1, 0.72);
    }
    sfx.toot();
  } else if (info.act === "telegraph") {
    fx.telegraph = nowMs + 3200;
    const origin = new THREE.Vector3(0.75, 2.05, 0.6);
    effects.spawnSonicRing(origin, 0x00f2ff, 2, 1.4);
    effects.speak(origin.clone().add(new THREE.Vector3(0, 0.34, 0)), "· · — ·", "cyan");
    effects.spawnScraps(origin, 12);
    effects.spawnSparks(new THREE.Vector3(0.02, 1.62, 0.62), 10, 0x00f2ff, 2.2);
    sfx.morse([0, 0, 1, 0]);
  } else if (info.act === "surge") {
    fx.surge = nowMs + 2600;
    const p = info.pos ?? new THREE.Vector3(0, 5.2, -1.6);
    effects.spawnSonicRing(p, 0x00f2ff, 3, 2.6);
    effects.spawnSparks(p, 24, 0x00f2ff, 4.2);
    effects.spawnSparks(p, 12, 0x10f5a8, 3.2);
    sfx.zap();
  } else if (info.act === "vent") {
    const b = workshop.boilers[info.boilerIndex ?? 0];
    if (b) {
      effects.spawnSteam(b.ventPos, 16, 1.5);
      effects.spawnSonicRing(b.ventPos, 0x10f5a8, 2, 1.35);
      effects.spawnSparks(b.ventPos, 8, 0x10f5a8, 2.2);
      sfx.steamVent();
    }
  }
}

// Where the room pans, a press may be the start of a drag, so its tap waits for the release
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  trackPointer(e);
  if (panRange > 0) {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, fromX: e.clientX, fromY: e.clientY, fromValue: Number(roomSlider.value), moved: false };
    canvas.setPointerCapture(e.pointerId);
  } else {
    trigger(findInteractive(e.clientX, e.clientY));
  }
  requestFrame();
});
canvas.addEventListener("pointerup", (e) => {
  if (e.pointerId !== drag?.id) return;
  const tapped = !drag.moved;
  drag = null;
  if (tapped) trigger(findInteractive(e.clientX, e.clientY));
  requestFrame();
});
canvas.addEventListener("pointercancel", (e) => {
  if (e.pointerId === drag?.id) drag = null;
});

// ---- Responsive Camera Framing & Room Slider ----
const SLIDER_REACH = 50; // slider steps from the middle of the room to either end
let baseCamZ = 17.6;
let panRange = 0; // world units the camera may travel either side of centre
let panPixels = 1; // the same distance on screen
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const aspect = w / Math.max(1, h);
  camera.aspect = aspect;

  // Stand back until the whole room fits; on a portrait screen, come in close and pan along it
  camera.fov = 37;
  const wholeRoomZ = 10.15 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect);
  if (wholeRoomZ <= 25.5) {
    baseCamZ = Math.max(16.6, wholeRoomZ);
    panRange = 0;
  } else {
    baseCamZ = 16.4;
    camera.fov = 44;
    const viewHalfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect * baseCamZ;
    panRange = 9.9 - viewHalfW;
    panPixels = (panRange / viewHalfW) * (w / 2);
  }
  document.body.classList.toggle("room-pans", panRange > 0);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  requestFrame();
}
window.addEventListener("resize", resize);
// On a page zoomed in by pinching, a swipe has to move the view rather than the room
window.visualViewport?.addEventListener("resize", () => {
  document.body.classList.toggle("room-zoomed", window.visualViewport.scale > 1.01);
});
roomSlider.addEventListener("input", requestFrame);
resize();

// ---- Main Animation Loop ----
// Start airship framed gloriously across the central cathedral arches with PR banner fully visible
function airshipXAt(ms) {
  return (((ms * 0.00072 + 14.8) % 27) - 13.5);
}

const crewCallbacks = {
  onCoalTip() {
    fx.coalFlash = Math.max(fx.coalFlash, nowMs + 650);
    effects.spawnSparks(new THREE.Vector3(-7.05, 1.05, 0.65), 9, 0xffaa2b, 2.8);
  },
  setKeyDepression(press) {
    workshop.telegraph.keyLever.rotation.z = press * 0.22;
  },
  onKeyTap() {
    if (Math.random() < 0.65) {
      effects.spawnSparks(new THREE.Vector3(-0.08, 1.56, 0.58), 2, 0x00f2ff, 1.3);
    }
  },
  setSideValveAngle(angle) {
    if (workshop.boiler1SideValve) workshop.boiler1SideValve.rotation.z = angle;
  },
  onSnore() {
    // Captions are clamped to the screen, so a sleeper out of view must not caption empty sky
    if (Math.abs(crew.sleeper.anchor.clone().project(camera).x) > 1) return;
    effects.speak(crew.sleeper.anchor.clone().add(new THREE.Vector3(0.3, -0.05, 0)), "z z", "snore");
  },
};

function updateCrew(tSec, dtSec, { startle, telegraphBoost, kittenX }) {
  attention = damp(attention, nowMs - pointer.movedAt < 2600 ? 1 : 0, 4, dtSec);
  if (!motionPaused) {
    pointerWorld.set(pointer.nx, -pointer.ny, 0.5).unproject(camera).sub(camera.position);
    pointerWorld.multiplyScalar((3 - camera.position.z) / pointerWorld.z).add(camera.position);
  }
  // The whistle outranks the pointer: everyone turns to the noise
  const sight = startle
    ? { startle, look: workshop.whistle.ventPos, attention: 1 }
    : { startle, look: pointerWorld, attention };
  const petted = (id) => (fx.pets.get(id) ?? 0) > nowMs;

  crew.stoker.update(tSec, dtSec, { ...sight, woof: fx.woof > nowMs ? fx.woof : 0 }, crewCallbacks);
  crew.operator.update(tSec, dtSec, { ...sight, happy: petted("operator"), telegraphBoost }, crewCallbacks);
  crew.kitten.update(tSec, dtSec, {
    ...sight,
    xWorld: kittenX,
    dir: chasingKitten.dir,
    velocity: chasingKitten.velocity * WORLD_PER_TRACK,
    happy: petted("kitten"),
    zoomie: fx.zoomie > nowMs,
    mothPos,
  });
  crew.engineer.update(tSec, dtSec, { ...sight, happy: petted("ladder") }, crewCallbacks);
  crew.sleeper.update(tSec, dtSec, { ...sight, happy: petted("sleeper") }, crewCallbacks);
  crew.pilot.update(tSec, dtSec, { ...sight, happy: fx.airshipHappy > nowMs });
}

function frame(realTime) {
  scheduledFrame = 0;
  const dtMs = motionPaused ? 0 : Math.min(50, Math.max(0, realTime - lastRealTime));
  lastRealTime = realTime;
  const dtSec = dtMs / 1000;
  nowMs += dtMs;
  const tSec = nowMs / 1000;

  // Smooth lighting mode transition
  const targetDay = nightMode ? 0 : 1;
  dayMix = dtSec > 0 ? damp(dayMix, targetDay, 5.5, dtSec) : targetDay;
  scene.fog.color.setHex(0x101e33).lerp(new THREE.Color(0x1b3458), dayMix);
  scene.background.setHex(0x0f1b2e).lerp(new THREE.Color(0x193154), dayMix);
  bloomPass.strength = 0.24 - dayMix * 0.06 + (fx.surge > nowMs ? 0.18 : 0);

  // Continuous physics & phases
  const surging = fx.surge > nowMs;
  const surgeAmt = surging ? Math.min(1, (fx.surge - nowMs) / 700) : 0;
  const fireBoost = fx.woof > nowMs ? 1.0 : fx.coalFlash > nowMs ? 0.55 : 0;
  const whistlePull = fx.whistle > nowMs ? Math.min(1, (fx.whistle - nowMs) / 500) : 0;
  const telegraphBoost = fx.telegraph > nowMs ? 1 : 0;

  advanceChase(runaway, chasingKitten, dtMs, fx.zoomie > nowMs ? 216 : 90);
  gearPhase += dtMs * 0.0012 * (surging ? 3 : 1);
  pulsePhase += dtMs * (surging ? 4.2 : 1);

  // Smooth bottom ticker scroll
  if (tickerTrack.scrollWidth > 0) {
    const loopW = tickerTrack.scrollWidth / 3;
    tickerOffset = (tickerOffset + dtMs * 0.068 * (telegraphBoost ? 2.8 : 1)) % Math.max(1, loopW);
    tickerTrack.style.transform = `translate3d(${-tickerOffset}px, 0, 0)`;
  }

  // Smooth cinematic camera parallax, or panning where the room is wider than the screen
  const pans = panRange > 0;
  const panX = (Number(roomSlider.value) / SLIDER_REACH - 1) * panRange;
  const idleSway = Math.sin(tSec * 0.24) * 0.28;
  if (pans) {
    camPar.x = 0;
    camPar.y = 0;
  } else if (!motionPaused) {
    camPar.x = damp(camPar.x, pointer.nx * 0.85 + idleSway, 3.2, dtSec);
    camPar.y = damp(camPar.y, -pointer.ny * 0.38, 3.2, dtSec);
  }
  camera.position.set(panX + camPar.x, 4.18 + camPar.y, baseCamZ);
  camera.lookAt(panX * 0.92 + camPar.x * 0.22, 3.82 + camPar.y * 0.18, -0.35);

  // Compute 3D fluttering path for the Clockwork Aether Moth:
  // Hovers teasingly ahead of the kitten, and arcs cleanly OVER the kitten's head on turnarounds (never clips!)
  const kittenX = trackToWorldX(chasingKitten.x);
  const mothX = trackToWorldX(runaway.x);
  const distToKitten = Math.abs(mothX - kittenX);
  const overheadArc = Math.exp(-(distToKitten * distToKitten) / (0.95 * 0.95));
  const targetMothY = 0.62 + Math.sin(tSec * 4.4) * 0.1 + overheadArc * 0.88;
  const targetMothZ = 2.06 + Math.sin(tSec * 2.2) * 0.24 + overheadArc * 0.24;
  mothPos.set(mothX, targetMothY, targetMothZ);
  const mothClimb = dtSec > 0 ? Math.max(-1, Math.min(1, (targetMothY - prevMothY) / (dtSec * 2.0))) : 0;
  prevMothY = targetMothY;

  // Update 3D Workshop Architecture & Live GitHub Telemetry
  const airshipX = airshipXAt(nowMs);
  updateWorkshop(workshop, {
    tSec,
    gearPhase,
    pulsePhase,
    dayMix,
    surgeAmt,
    fireBoost,
    whistlePull,
    telegraphBoost,
    data,
    airshipX,
    mothPos,
    mothDir: runaway.dir,
    mothClimb,
  });

  // Update All Six Articulated 3D Animals
  const whistleActive = fx.whistle > nowMs;
  if (crew) updateCrew(tSec, dtSec, { startle: whistleActive, telegraphBoost, kittenX });

  // Update 3D GPU Particles, Acoustic Ripples, Parachutes & Editorial Sound Captions
  effects.update(tSec, dtSec, camera, window.innerWidth, window.innerHeight, {
    surgeAmt,
    fireBoost,
    whistleActive,
    whistlePos: workshop.whistle.ventPos,
    boilerVents: workshop.boilers.map((b) => b.ventPos),
    orbPos: mothPos,
  });

  composer.render();
  if (!motionPaused) requestFrame();
}

syncLighting();
syncMotion();

// Hidden hook for automated visual testing: /#fxtest fires interactions together
async function runFxTest() {
  if (location.hash !== "#fxtest") return;
  await crewArrives;
  setTimeout(() => {
    trigger({ act: "woof", id: "stoker" });
    trigger({ act: "pet", id: "operator" });
    trigger({ act: "pet", id: "kitten" });
    trigger({ act: "pet", id: "ladder" });
    trigger({ act: "pet", id: "sleeper" });
    trigger({ act: "airdrop", id: "airship" });
    trigger({ act: "surge", pos: workshop.junctions[1].pos });
    trigger({ act: "whistle" });
  }, 900);
}
runFxTest();
window.addEventListener("hashchange", runFxTest);
