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

async function buildStage() {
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
  const chase = newChase();
  const moth = new THREE.Vector3();
  const callbacks = { onCoalTip() {}, setKeyDepression() {}, onKeyTap() {}, setSideValveAngle() {}, onSnore() {} };
  const stage = { crew, meshes, time: 0 };
  stage.step = (dt, { happy = false, startle = false, zoomie = false } = {}) => {
    stage.time += dt;
    advanceChase(chase.gear, chase.kitten, dt * 1000, zoomie ? 216 : 90);
    workshop.airship.group.position.x += 0.72 * dt; // carries the pilot along
    const xWorld = trackToWorldX(chase.kitten.x);
    const mothX = trackToWorldX(chase.gear.x);
    moth.set(mothX, 0.62 + Math.exp(-(((mothX - xWorld) / 0.95) ** 2)) * 0.88, 2.06);
    const state = { happy, startle, woof: happy, look: moth, attention: 0 };
    for (const name of ['stoker', 'operator', 'engineer', 'sleeper', 'pilot']) {
      crew[name].update(stage.time, dt, state, callbacks);
    }
    const { dir, velocity } = chase.kitten;
    crew.kitten.update(stage.time, dt, { ...state, xWorld, dir, velocity: velocity * WORLD_PER_TRACK, zoomie, mothPos: moth });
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
const KITTEN_LEGS = { first: 7, last: 18 };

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

// Largest turn any joint makes in one frame while a mood comes and goes
function checkReactions(stage, mood) {
  const worst = { body: 0, kittenLegs: 0 };
  for (const lead of [0.4, 1.1, 1.9]) {
    for (let i = 0; i < lead * 60; i++) stage.step(FRAME);
    let before = stage.pose();
    for (let i = 0; i < 180; i++) {
      stage.step(FRAME, { [mood]: i < 90 });
      const after = stage.pose();
      for (const [name, bones] of Object.entries(after)) {
        bones.forEach((q, bone) => {
          const turn = THREE.MathUtils.radToDeg(q.angleTo(before[name][bone]));
          const isLeg = name === 'kitten' && bone >= KITTEN_LEGS.first && bone <= KITTEN_LEGS.last;
          const limit = isLeg ? 75 : 20;
          assert.ok(turn < limit, `${name} bone ${bone} snaps ${turn.toFixed(0)} degrees in one frame (${mood})`);
          const group = isLeg ? 'kittenLegs' : 'body';
          worst[group] = Math.max(worst[group], turn);
        });
      }
      before = after;
    }
  }
  return worst;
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

checkChase();
checkSprings();
const stage = await buildStage();
const run = checkPaws(stage, { seconds: 12, zoomie: false, maxSlip: 0.3 });
const zoom = checkPaws(stage, { seconds: 6, zoomie: true, maxSlip: 0.6 });
const reactions = ['happy', 'startle'].map((mood) => checkReactions(stage, mood));
checkPause(stage);
checkApron(stage);
const peak = (group) => Math.max(...reactions.map((r) => r[group])).toFixed(0);
console.log(
  `PASS: continuous chase; paws slide ${run.toFixed(2)} (run) and ${zoom.toFixed(2)} (zoomies) units a second; ` +
    `reactions turn joints at most ${peak('body')} degrees a frame (kitten legs ${peak('kittenLegs')}); pause holds; apron covers`
);
