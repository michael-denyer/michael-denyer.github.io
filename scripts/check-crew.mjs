// Runs the real animal rigs in Node, without WebGL, and fails on the faults the eye catches:
// sliding paws, joints that snap when a reaction starts or ends, and fur through clothing.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three-bundle.min.js';
import { advanceChase, createSpring } from '../js/crew-animation.js';
import { buildCrew3D } from '../js/crew3d.js';
import { buildWorkshop } from '../js/workshop.js';

const FRAME = 1 / 60;
const WORLD_PER_TRACK = 2.8 / 270;
const trackToWorldX = (x) => (x - 970) * WORLD_PER_TRACK;
const newChase = () => ({
  gear: { x: 760, dir: 1, min: 700, max: 1240 },
  kitten: { x: 668, dir: 1, velocity: 90 },
});

function checkChase() {
  const { gear, kitten } = newChase();
  let turns = 0;
  for (let frame = 0; frame < 3600; frame++) {
    const previous = { ...kitten };
    const speed = frame >= 1200 && frame < 1800 ? 216 : 90;
    advanceChase(gear, kitten, FRAME * 1000, speed);
    // A frame may keep its previous speed briefly while it decelerates
    const limit = Math.max(speed, Math.abs(previous.velocity)) * FRAME;
    assert.ok(Math.abs(kitten.x - previous.x) <= limit + 1e-8, 'Chase movement must stay continuous through turns');
    assert.ok(gear.x >= gear.min && gear.x <= gear.max, 'Gear stays on its track');
    if (kitten.dir !== previous.dir) turns++;
  }
  assert.ok(turns >= 8, 'Exercise both directions over several laps');
  const paused = structuredClone({ gear, kitten });
  advanceChase(gear, kitten, 0, 90);
  assert.deepEqual({ gear, kitten }, paused, 'Pause freezes the chase');
}

function checkSprings() {
  for (const zeta of [0.35, 1]) {
    const [slow, fast] = [30, 144].map((fps) => {
      const spring = createSpring(11, zeta);
      for (let i = 0; i < fps / 2; i++) spring.step(1, 1 / fps);
      return spring.value;
    });
    assert.ok(Math.abs(slow - fast) < 1e-9, 'A spring follows the same path at 30 and 144 frames a second');
  }
  const spring = createSpring(9);
  const midway = spring.step(1, 0.1);
  assert.equal(spring.step(1, 0), midway, 'Pausing holds a spring where it is');
  assert.equal(spring.step(0, 0), 0, 'A target that changes during a pause shows at once');
}

// The builders draw textures on canvases and fetch meshes; Node needs stand-ins for both
function stubBrowser() {
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => context, style: {} }) };
  globalThis.fetch = async (url) => {
    const { buffer, byteOffset, byteLength } = await readFile(new URL(String(url).split('?')[0]));
    return { ok: true, status: 200, arrayBuffer: async () => buffer.slice(byteOffset, byteOffset + byteLength) };
  };
}

async function buildStage(chase = newChase()) {
  stubBrowser();
  const scene = new THREE.Scene();
  const workshop = buildWorkshop(scene);
  const crew = await buildCrew3D(scene, workshop);
  const meshes = {};
  for (const [name, animal] of Object.entries(crew)) {
    animal.root.traverse((o) => {
      if (o.isSkinnedMesh) meshes[name] = o;
    });
  }
  const moth = new THREE.Vector3();
  const stage = { meshes };
  let time = 0;
  stage.step = (dt, { happy = false, startle = false, zoomie = false, woof = happy } = {}) => {
    time += dt;
    advanceChase(chase.gear, chase.kitten, dt * 1000, zoomie ? 216 : 90);
    workshop.airship.group.position.x += 0.72 * dt; // carries the pilot along
    const xWorld = trackToWorldX(chase.kitten.x);
    const mothX = trackToWorldX(chase.gear.x);
    moth.set(mothX, 0.62 + Math.exp(-(((mothX - xWorld) / 0.95) ** 2)) * 0.88, 2.06);
    const state = { happy, startle, woof, look: moth, attention: 0 };
    for (const name of ['stoker', 'operator', 'engineer', 'sleeper', 'pilot']) {
      crew[name].update(time, dt, state);
    }
    const { dir, velocity } = chase.kitten;
    crew.kitten.update(time, dt, { ...state, xWorld, dir, velocity: velocity * WORLD_PER_TRACK, zoomie, mothPos: moth });
    scene.updateMatrixWorld(true);
  };
  stage.pose = () =>
    Object.fromEntries(Object.entries(meshes).map(([name, m]) => [name, m.skeleton.bones.map((b) => b.quaternion.clone())]));
  return stage;
}

// Kitten soles as [wrist or hock bone, point in bone space]
const SOLES = [
  [9, [0, -0.06, 0.01]],
  [12, [0, -0.06, 0.01]],
  [15, [0, -0.102, 0.008]],
  [18, [0, -0.102, 0.008]],
];

function checkPaws(stage, { seconds, zoomie, maxSlip }) {
  const { bones } = stage.meshes.kitten.skeleton;
  let previous = [];
  let slip = 0;
  let contacts = 0;
  for (let i = 0; i < seconds * 60; i++) {
    stage.step(FRAME, { zoomie });
    const soles = SOLES.map(([bone, point]) => bones[bone].localToWorld(new THREE.Vector3(...point)));
    soles.forEach((sole, k) => {
      assert.ok(sole.y > -0.012, `Kitten paw ${k} sinks ${(-sole.y).toFixed(3)} below the floor`);
      if (sole.y < 0.03 && previous[k]?.y < 0.03) {
        slip += Math.hypot(sole.x - previous[k].x, sole.z - previous[k].z);
        contacts++;
      }
    });
    previous = soles;
  }
  const speed = slip / (contacts * FRAME);
  assert.ok(contacts > seconds * 30, 'The kitten spends its run on the floor');
  assert.ok(speed < maxSlip, `Grounded paws slide at ${speed.toFixed(2)} units a second, limit ${maxSlip}`);
  return speed;
}

// A snap is one frame that turns a joint far more than the frames on either side of it, or 75 degrees outright
function checkSnaps(stage, seconds) {
  let pose = stage.pose();
  let earlier = null;
  let last = null;
  // Pets and whistles arrive at random but repeatable times, so they meet every part of a stride
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let petted = -Infinity;
  let whistled = -Infinity;
  for (let i = 0; i < seconds * 60; i++) {
    if (random() < FRAME / 6) petted = i;
    if (random() < FRAME / 9) whistled = i;
    stage.step(FRAME, { happy: i - petted < 108, zoomie: i - petted < 204, startle: i - whistled < 144 });
    const next = stage.pose();
    const turns = {};
    for (const [name, bones] of Object.entries(next)) {
      turns[name] = bones.map((q, bone) => THREE.MathUtils.radToDeg(q.angleTo(pose[name][bone])));
      if (!earlier) continue;
      last[name].forEach((turn, bone) => {
        const around = Math.max(earlier[name][bone], turns[name][bone]);
        assert.ok(turn < 75 && (turn < 20 || turn < 3 * around), `${name} bone ${bone} snaps ${turn.toFixed(0)} degrees in one frame`);
      });
    }
    pose = next;
    earlier = last;
    last = turns;
  }
}

function checkPause(stage) {
  for (let i = 0; i < 6; i++) stage.step(FRAME, { happy: true, startle: true });
  const before = stage.pose();
  stage.step(0, { happy: true, startle: true });
  for (const [name, bones] of Object.entries(stage.pose())) {
    bones.forEach((q, bone) => assert.ok(q.angleTo(before[name][bone]) < 1e-3, `Pausing moves ${name} bone ${bone}`));
  }
}

// The stoker's chest fur, by rest position, must stay behind the apron bib as he barks and startles
function checkApron(stage) {
  const mesh = stage.meshes.stoker;
  const { position } = mesh.geometry.attributes;
  const v = new THREE.Vector3();
  const chest = [];
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    if (Math.abs(v.x) < 0.24 && v.y > 0.4 && v.y < 0.82 && v.z > 0.1) chest.push(i);
  }
  let apron;
  mesh.skeleton.bones[1].traverse((o) => {
    if (o.geometry?.type === 'CylinderGeometry' && o.geometry.parameters.openEnded) apron ??= o;
  });
  const { radiusTop, radiusBottom, height } = apron.geometry.parameters;
  const toApron = new THREE.Matrix4();
  for (let i = 0; i < 240; i++) {
    stage.step(FRAME, { happy: i < 90, startle: i > 150 && i < 200 });
    if (i % 6) continue;
    toApron.copy(apron.matrixWorld).invert();
    for (const index of chest) {
      mesh.applyBoneTransform(index, v.fromBufferAttribute(position, index));
      v.applyMatrix4(mesh.matrixWorld).applyMatrix4(toApron);
      if (Math.abs(v.y) > height / 2) continue;
      const radius = THREE.MathUtils.lerp(radiusBottom, radiusTop, v.y / height + 0.5);
      const poke = Math.hypot(v.x, v.z) - radius;
      assert.ok(poke < 0, `Chest fur pokes ${(poke * 1000).toFixed(0)} mm through the apron`);
    }
  }
}

// Petting the stoker again before the first pet wears off gets a second bark
function checkBarks(stage) {
  const jaw = stage.meshes.stoker.skeleton.bones[5];
  const [first, second] = [1, 2].map((woof) => {
    let widest = 0;
    for (let i = 0; i < 72; i++) {
      stage.step(FRAME, { woof });
      widest = Math.max(widest, jaw.rotation.x);
    }
    return widest;
  });
  assert.ok(second > first * 0.9, `The second bark opens the jaw ${second.toFixed(2)}, the first ${first.toFixed(2)}`);
}

// The chase starts without the crew, so the kitten can arrive while it runs left
async function checkLateArrival() {
  const stage = await buildStage({
    gear: { x: 808, dir: -1, min: 700, max: 1240 },
    kitten: { x: 900, dir: -1, velocity: -90 },
  });
  stage.step(FRAME);
  const [pelvis, head] = [0, 4].map((bone) => stage.meshes.kitten.skeleton.bones[bone].getWorldPosition(new THREE.Vector3()));
  const ahead = pelvis.x - head.x;
  assert.ok(ahead > 0.9 * Math.hypot(ahead, head.z - pelvis.z), 'A kitten that arrives running left faces left');
}

checkChase();
checkSprings();
const stage = await buildStage();
const run = checkPaws(stage, { seconds: 12, zoomie: false, maxSlip: 0.3 });
const zoom = checkPaws(stage, { seconds: 6, zoomie: true, maxSlip: 0.6 });
checkSnaps(stage, 240);
checkPause(stage);
checkApron(stage);
checkBarks(stage);
await checkLateArrival();
console.log(
  `PASS: continuous chase; paws slide ${run.toFixed(2)} (run) and ${zoom.toFixed(2)} (zoomies) units a second; ` +
    'no joint snaps; pause holds; apron covers; barks repeat; late kitten faces its way'
);
