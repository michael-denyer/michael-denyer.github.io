import * as THREE from "../vendor/three-bundle.min.js?v=5c5d4a6ac8b9";
import {
  barkEnvelope,
  blinkFactor,
  createSpring,
  earFlick,
  glance,
  morsePress,
} from "./crew-animation.js?v=5c5d4a6ac8b9";
import { createGait, smoothstep } from "./crew-gait.js?v=5c5d4a6ac8b9";
import {
  loadSkinnedAnimal,
  sampleCyclicKeyframes,
  solveTwoBoneIK,
  worldToLocalTarget,
} from "./crew-rig.js?v=5c5d4a6ac8b9";

const { clamp, lerp } = THREE.MathUtils;

function tagInteractive(root, info) {
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.interactive = info;
  });
}

// Lid positions as the height of each rim, in radians above the pupil
const LIDS = {
  open: [0.86, -0.92],
  wide: [1.3, -1.25],
  shut: [-0.42, -0.46], // rims meet low: a sleeping "u"
  smile: [0.5, 0.46], // rims meet high: a contented "n"
};

// Stylized eye for the carved orbital sockets. The ball turns with the gaze; the lids are two
// half-shells in a coat-matched material whose dark rims draw the lash line when they meet.
function makeEye(irisHex, scale, slitPupil, lidMat) {
  const group = new THREE.Group();
  const ball = new THREE.Group();
  group.add(ball);
  const r = 0.068 * scale;

  const sclera = new THREE.Mesh(
    new THREE.SphereGeometry(r, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.12, metalness: 0.04 })
  );
  ball.add(sclera);

  const limbal = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.8, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.14 })
  );
  limbal.scale.set(0.96, 0.99, 0.36);
  limbal.position.z = r * 0.71;
  ball.add(limbal);

  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.75, 16, 12),
    new THREE.MeshStandardMaterial({
      color: irisHex,
      emissive: irisHex,
      emissiveIntensity: 0.68,
      roughness: 0.08,
      metalness: 0.06,
    })
  );
  iris.scale.set(0.95, 0.98, 0.42);
  iris.position.z = r * 0.73;
  ball.add(iris);

  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.45, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0x04070d, roughness: 0.04 })
  );
  pupil.position.z = r * 0.97;
  ball.add(pupil);

  const cornea = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.05, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
  );
  cornea.rotation.x = Math.PI / 2;
  group.add(cornea);

  // Catchlights stay put while the ball turns, and lie flat on it so the lids cover them
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const [size, x, y, z] of [[0.19, 0.27, 0.29, 0.98], [0.09, -0.22, -0.2, 1.02]]) {
    const glint = new THREE.Mesh(new THREE.SphereGeometry(r * size, 8, 8), glintMat);
    glint.scale.z = 0.25;
    glint.position.set(r * x, r * y, r * z);
    glint.lookAt(glint.position.clone().multiplyScalar(2));
    group.add(glint);
  }

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.65 });
  const [upperLid, lowerLid] = [0, Math.PI / 2].map((thetaStart) => {
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.14, 16, 8, 0, Math.PI * 2, thetaStart, Math.PI / 2),
      lidMat
    );
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.13, r * 0.055, 6, 18, Math.PI), rimMat);
    rim.rotation.x = Math.PI / 2;
    lid.add(rim);
    group.add(lid);
    return lid;
  });

  return { group, ball, pupil, slitPupil, upperLid, lowerLid };
}

// Coat-matched lid material: the same sheen as the fur, or closed eyes read as dark patches
function makeLidMaterial(color, rig) {
  const { sheen, sheenRoughness, sheenColor, roughness } = rig.mesh.material;
  return new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenRoughness, sheenColor });
}

function poseEyes(eyes, { blink, smile, wide, gazeX = 0, gazeY = 0 }) {
  const lid = (i) => {
    const relaxed = lerp(lerp(LIDS.open[i], LIDS.wide[i], wide), LIDS.smile[i], smile);
    return lerp(relaxed, LIDS.shut[i], blink * (1 - smile));
  };
  const upper = lid(0);
  const lower = lid(1);
  for (const eye of eyes) {
    eye.upperLid.rotation.x = -upper;
    eye.lowerLid.rotation.x = -lower;
    eye.ball.rotation.set(gazeY, gazeX, 0);
    const width = eye.slitPupil ? 0.52 : 0.84;
    eye.pupil.scale.set(lerp(width, 1.1, wide), lerp(0.92, 1.1, wide), 0.25);
  }
}

// Smoothed weights for the reactions: 0..1, except that `startle` overshoots 1 before it settles.
// `jolt` is the first flinch of a startle, gone in half a second.
function createMoods() {
  const happy = createSpring(9);
  const alarm = createSpring(20, 0.6);
  const settle = createSpring(6);
  return {
    happy: 0,
    startle: 0,
    jolt: 0,
    update(state, dtSec) {
      this.happy = clamp(happy.step(state.happy ? 1 : 0, dtSec), 0, 1);
      this.startle = clamp(alarm.step(state.startle ? 1 : 0, dtSec), 0, 1.2);
      this.jolt = Math.max(0, this.startle - settle.step(state.startle ? 1 : 0, dtSec));
    },
  };
}

// Shares a look between eyes, head and neck: the eyes jump to the target and the head catches up
function createGaze(neck, head, { yaw: maxYaw = 0.85, pitch: maxPitch = 0.45, speed = 7 } = {}) {
  neck.rotation.order = "YXZ";
  head.rotation.order = "YXZ";
  const yaw = createSpring(speed);
  const pitch = createSpring(speed);
  const local = new THREE.Vector3();
  return {
    eyes: { gazeX: 0, gazeY: 0 },
    // `restYaw`/`restPitch` come from the animal's own task; `point` is a world position to attend to
    update(dtSec, restYaw, restPitch, point, attention) {
      let wantYaw = restYaw;
      let wantPitch = restPitch;
      if (point && attention > 0) {
        worldToLocalTarget(neck.parent, point, local).sub(neck.position);
        const aimYaw = Math.atan2(local.x, local.z);
        const aimPitch = -Math.atan2(local.y, Math.hypot(local.x, local.z));
        // Nobody looks at what is behind them
        const w = attention * smoothstep(2.4, 1.5, Math.abs(aimYaw));
        wantYaw = lerp(restYaw, aimYaw, w);
        wantPitch = lerp(restPitch, aimPitch, w);
      }
      yaw.step(clamp(wantYaw, -maxYaw, maxYaw), dtSec);
      pitch.step(clamp(wantPitch, -maxPitch, maxPitch), dtSec);
      neck.rotation.set(pitch.value * 0.35, yaw.value * 0.35, 0);
      head.rotation.set(pitch.value * 0.65, yaw.value * 0.65, 0);
      this.eyes.gazeX = clamp(wantYaw - yaw.value, -0.45, 0.45);
      this.eyes.gazeY = clamp(wantPitch - pitch.value, -0.35, 0.35);
    },
  };
}

function attachCatFaceDetails(headBone, headOrigin, sc, irisHex, lidMat, noseHex = 0xe88ca5) {
  const face = new THREE.Group();
  face.position.copy(headOrigin);
  headBone.add(face);

  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(irisHex, sc * 0.88, true, lidMat);
    eye.group.position.set(side * 0.095 * sc, 0.036 * sc, 0.162 * sc);
    eye.group.rotation.y = side * 0.22;
    face.add(eye.group);
    eyes.push(eye);
  }

  // Glossy wet sculpted cat nose
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.032 * sc, 12, 10),
    new THREE.MeshPhysicalMaterial({ color: noseHex, roughness: 0.15, clearcoat: 0.95, clearcoatRoughness: 0.08 })
  );
  nose.scale.set(1.22, 0.76, 0.86);
  nose.position.set(0, -0.036 * sc, 0.252 * sc);
  face.add(nose);

  // Graceful outward-sweeping curved 3D feline whiskers (never pointing straight up like antennae!)
  const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.72 });
  for (const side of [-1, 1]) {
    for (let w = -1; w <= 1; w++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.082 * sc, (-0.062 + w * 0.013) * sc, 0.242 * sc),
        new THREE.Vector3(side * 0.188 * sc, (-0.064 + w * 0.018) * sc, 0.214 * sc),
        new THREE.Vector3(side * 0.285 * sc, (-0.088 + w * 0.022) * sc, 0.165 * sc),
      ]);
      face.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.0028 * sc, 4, false), whiskerMat));
    }
    const brow = new THREE.Mesh(new THREE.CylinderGeometry(0.0018 * sc, 0.0009 * sc, 0.048 * sc, 4), whiskerMat);
    brow.position.set(side * 0.102 * sc, 0.112 * sc, 0.185 * sc);
    brow.rotation.set(-0.62, 0, -side * 0.92);
    face.add(brow);
  }

  return { face, eyes };
}

// Measures the sculpted head along a tilted band and returns its radius at any angle (0 = brow),
// so a strap lies on the fur instead of cutting through it
function headBand(rig, headIndex, bandY, tilt) {
  const BINS = 24;
  const { position, skinIndex, skinWeight } = rig.mesh.geometry.attributes;
  const origin = rig.restPos[headIndex];
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const radii = new Array(BINS).fill(0);
  for (let i = 0; i < position.count; i++) {
    let onHead = false;
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === headIndex && skinWeight.getComponent(i, k) > 0.5) onHead = true;
    }
    if (!onHead) continue;
    const x = position.getX(i) - origin.x;
    const y = position.getY(i) - origin.y - bandY;
    const z = position.getZ(i) - origin.z;
    if (Math.abs(y * cos + z * sin) > 0.025) continue;
    const bz = z * cos - y * sin;
    const bin = (Math.round((Math.atan2(x, bz) / (Math.PI * 2)) * BINS) + BINS) % BINS;
    radii[bin] = Math.max(radii[bin], Math.hypot(x, bz));
  }
  const fallback = Math.max(...radii);
  const filled = radii.map((r) => r || fallback);
  return (angle) => {
    const u = ((angle / (Math.PI * 2)) * BINS + BINS) % BINS;
    const i = Math.floor(u);
    return lerp(filled[i], filled[(i + 1) % BINS], u - i);
  };
}

function buildGoggles(goldMat, lensMat, scale, radiusAt) {
  const g = new THREE.Group();
  const strapPoints = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = radiusAt(a) + 0.006;
    return new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r);
  });
  const strap = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPoints, true), 64, 0.016 * scale, 6, true),
    new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.65 })
  );
  g.add(strap);

  const glassDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8f8ff,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  // Each eyecup sits on the strap at its own angle, facing outward
  const spread = Math.asin(Math.min(0.9, (0.088 * scale) / radiusAt(0)));
  for (const side of [-1, 1]) {
    const cupMount = new THREE.Group();
    const angle = side * spread;
    const r = radiusAt(angle);
    cupMount.position.set(Math.sin(angle) * r, 0, Math.cos(angle) * r);
    cupMount.rotation.y = angle * 0.6;
    g.add(cupMount);

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.068 * scale, 0.072 * scale, 0.042 * scale, 16, 1, true), goldMat);
    cup.rotation.x = Math.PI / 2;
    cup.position.z = 0.012 * scale;
    cupMount.add(cup);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.066 * scale, 0.015 * scale, 10, 20), goldMat);
    rim.position.z = 0.03 * scale;
    cupMount.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.055 * scale, 16), lensMat);
    lens.position.z = 0.032 * scale;
    cupMount.add(lens);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.057 * scale, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      glassDomeMat
    );
    dome.scale.set(1, 1, 0.55);
    dome.rotation.x = Math.PI / 2;
    dome.position.z = 0.03 * scale;
    cupMount.add(dome);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.058 * scale, 0.018 * scale, 0.018 * scale), goldMat);
  bridge.position.set(0, 0, radiusAt(0) + 0.022 * scale);
  g.add(bridge);
  return g;
}

// Travelling wave down a tail. Callers integrate `phase`, so changing speed never jumps the wave.
function waveTail(tailBones, phase, ampY, ampX, basePitch = 0) {
  for (let i = 0; i < tailBones.length; i++) {
    const lag = i * 0.65;
    const gain = 0.55 + i * 0.26;
    tailBones[i].rotation.y = Math.sin(phase - lag) * ampY * gain;
    tailBones[i].rotation.x = (i === 0 ? basePitch : 0) + Math.cos(phase * 0.72 - lag) * ampX * gain;
  }
}

// ---- 1. STOKER: Sculpted Skinned English Bulldog with Collision-Free Forward Shovel & 4-Limb IK ----
async function createStoker(mats, meshUrl) {
  const root = new THREE.Group();
  root.position.set(-5.95, 0, 0.28);
  root.rotation.y = 0.0;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xf7d7b2, roughness: 0.72 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head, 5:jaw, 6:l_ear, 7:r_ear,
  //        8:l_sh, 9:l_el, 10:r_sh, 11:r_el, 12:l_hip, 13:l_knee, 14:r_hip, 15:r_knee, 16:tail

  // Head attachments (head bone sits at model (0, 1.04, 0.09))
  const lidMat = makeLidMaterial(0xb07a48, rig);
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0xffb442, 0.94, false, lidMat);
    eye.group.position.set(side * 0.115, 0.065, 0.175);
    eye.group.rotation.y = side * 0.22;
    b[4].add(eye.group);
    eyes.push(eye);
  }
  const wetNose = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 12, 10),
    new THREE.MeshPhysicalMaterial({ color: 0x11151e, roughness: 0.14, clearcoat: 1.0 })
  );
  wetNose.scale.set(1.3, 0.8, 0.88);
  wetNose.position.set(0, 0.002, 0.278);
  b[4].add(wetNose);

  // Flat tweed stoker cap fitted snugly onto sculpted bulldog crown
  const cap = new THREE.Group();
  cap.position.set(0, 0.162, 0.01);
  cap.rotation.x = -0.08;
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1d2a3d, roughness: 0.65 });
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
  crown.scale.set(1.08, 0.48, 1.14);
  cap.add(crown);
  const brim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.23, 0.026, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
    mats.obsidianDark
  );
  brim.position.set(0, -0.008, 0.11);
  cap.add(brim);
  const capBtn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), mats.gold);
  capBtn.position.y = 0.12;
  cap.add(capBtn);
  b[4].add(cap);

  // Underbite tusks + tongue on jaw bone (rest (0, 0.93, 0.19))
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22 });
  for (const sx of [-0.055, 0.055]) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.04, 6), toothMat);
    fang.position.set(sx, 0.015, 0.155);
    b[5].add(fang);
  }
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xe66a85, roughness: 0.38 })
  );
  tongue.scale.set(0.92, 0.36, 1.2);
  tongue.position.set(0, -0.008, 0.11);
  b[5].add(tongue);

  // Snug artisan blacksmith apron + contoured belt + pocket rag + leather dog collar & tag
  // Sized slightly outside barrel chest Z (+0.285) so zero white chest fur ever clips through during spine flexion!
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x152234, roughness: 0.56, metalness: 0.2 });
  const apron = new THREE.Mesh(
    new THREE.CylinderGeometry(0.292, 0.302, 0.44, 20, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    apronMat
  );
  apron.position.set(0, 0.09, 0.024);
  b[1].add(apron);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.019, 8, 24), mats.goldDark);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 0.075, 0.016);
  b[1].add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.076, 0.036), mats.gold);
  buckle.position.set(0, 0.075, 0.302);
  b[1].add(buckle);
  const shopRag = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.075, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xc93b4b, roughness: 0.72 })
  );
  shopRag.position.set(0.14, 0.21, 0.298);
  shopRag.rotation.set(0.12, 0.38, -0.22);
  b[1].add(shopRag);

  const dogCollar = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.022, 8, 22), mats.obsidianDark);
  dogCollar.rotation.x = Math.PI / 2;
  dogCollar.position.set(0, 0.18, 0.035);
  b[2].add(dogCollar);
  const dogTag = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 12), mats.gold);
  dogTag.rotation.x = Math.PI / 2;
  dogTag.position.set(0, 0.13, 0.268);
  b[2].add(dogTag);

  // Compact Tangential Coal Shovel mounted in an untitled horizontal yawFrame so blade height is 100% deterministic:
  // Verified across 100 frames: 0 torso clips (r>=0.28), 0 Coal Bunker wall clips (Y>=0.34 > rim 0.24),
  // 0 Firebox wall/grate clips (+27cm clearance), and both arms comfortably bent inside IK reach!
  const yawFrame = new THREE.Group();
  root.add(yawFrame);
  const shovelGroup = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.58, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.7 })
  );
  handle.rotation.x = Math.PI / 2; // Shaft runs along +Z from rear D-grip (-0.24) to ferrule (+0.34)
  handle.position.set(0, 0, 0.05);
  shovelGroup.add(handle);

  const dGrip = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.014, 8, 14), mats.gold);
  dGrip.position.set(0, 0, -0.25);
  shovelGroup.add(dGrip);

  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.11, 10), mats.goldDark);
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.set(0, 0, 0.32);
  shovelGroup.add(ferrule);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.22), mats.slateTrim);
  blade.position.set(0, -0.008, 0.45);
  shovelGroup.add(blade);
  for (const sx of [-0.105, 0.105]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.22), mats.slateTrim);
    rim.position.set(sx, 0.012, 0.45);
    shovelGroup.add(rim);
  }
  const tipRim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.034, 0.03), mats.gold);
  tipRim.position.set(0, -0.008, 0.55);
  shovelGroup.add(tipRim);

  const coalScoop = new THREE.Group();
  coalScoop.position.set(0, 0.044, 0.45);
  const hotCoalMat = new THREE.MeshStandardMaterial({
    color: 0x201510,
    emissive: 0xff6a14,
    emissiveIntensity: 1.9,
    roughness: 0.5,
  });
  for (const [cx, cz, r] of [[-0.04, 0.03, 0.048], [0.045, -0.02, 0.052], [0.0, 0.05, 0.044]]) {
    const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), hotCoalMat);
    lump.position.set(cx, 0, cz);
    coalScoop.add(lump);
  }
  shovelGroup.add(coalScoop);

  // Physical grip anchors on shaft (Left paw ALWAYS holds rear D-handle; Right paw ALWAYS holds forward shaft!)
  const leftGripMarker = new THREE.Object3D();
  leftGripMarker.position.set(0, 0.01, -0.18);
  const rightGripMarker = new THREE.Object3D();
  rightGripMarker.position.set(0, 0.01, 0.04);
  shovelGroup.add(leftGripMarker, rightGripMarker);
  yawFrame.add(shovelGroup);

  // Rest-pose arm & leg vectors for exact analytical 2-bone IK
  const lUpperRest = new THREE.Vector3(-0.12, -0.16, 0.08);
  const lLowerRest = new THREE.Vector3(-0.07, -0.16, 0.11);
  const rUpperRest = new THREE.Vector3(0.12, -0.16, 0.08);
  const rLowerRest = new THREE.Vector3(0.07, -0.16, 0.11);
  const lArmPole = new THREE.Vector3(-0.65, -0.55, -0.52);
  const rArmPole = new THREE.Vector3(0.65, -0.55, -0.52);
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();

  // Each foot steps round on its own beat as the hips swing between bunker and firebox
  const legs = [
    { hip: b[12], knee: b[13], side: -1, toFire: [0.32, 0.44], toCoal: [0.86, 0.97] },
    { hip: b[14], knee: b[15], side: 1, toFire: [0.42, 0.55], toCoal: [0.76, 0.87] },
  ].map((leg) => ({
    ...leg,
    thighRest: new THREE.Vector3(leg.side * 0.01, -0.17, 0.01),
    shinRest: new THREE.Vector3(0, -0.15, 0.06),
  }));
  const kneePole = new THREE.Vector3();
  const COAL_STANCE = 0.14;
  const FIRE_STANCE = -0.5;

  // Keyframes in yawFrame (root = (-5.95, 0, 0.28)):
  // [pelvisX, crouch, bodyYaw, spinePitch, shLocalX, shLocalY, shLocalZ, shRelYaw, shPitch, shRoll, headYaw]
  const shovelKeys = [
    // Approach high over the coal bunker rim (blade y 0.58, rim 0.24)
    { t: 0.00, v: [0.06, 0.02, 0.36, 0.08, 0.04, 0.58, 0.38, 1.04, 0.04, 0.00, 0.28] },
    // Dip top-down into the coal, knees bent behind the push
    { t: 0.16, v: [0.09, 0.09, 0.42, 0.24, 0.06, 0.48, 0.38, 1.06, 0.28, -0.04, 0.32] },
    // Lift straight up, clear of the bunker, before turning
    { t: 0.30, v: [0.04, 0.02, 0.26, 0.08, 0.04, 0.61, 0.38, 1.00, -0.10, 0.06, 0.22] },
    // Level carry across the front of the apron
    { t: 0.48, v: [-0.02, 0.03, -0.66, 0.08, 0.04, 0.64, 0.38, 0.96, -0.08, 0.04, 0.18] },
    // Toss into the mouth of Firebox No. 1
    { t: 0.64, v: [-0.09, 0.00, -1.46, 0.13, 0.04, 0.74, 0.38, 0.92, -0.24, 0.82, 0.25] },
    // Recoil and watch the sparks
    { t: 0.76, v: [-0.05, 0.01, -1.24, 0.04, 0.04, 0.68, 0.38, 0.96, -0.08, 0.18, 0.20] },
    // High return across the front
    { t: 0.90, v: [0.02, 0.01, -0.28, 0.06, 0.04, 0.62, 0.38, 1.00, -0.02, 0.00, 0.22] },
  ];
  // The shovel is held still across the body to bark
  const barkPose = [0, 0.02, 0.1, 0.12, 0.04, 0.56, 0.38, 1.02, 0.06, 0, 0.1];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.45, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.75;
  root.add(hit);
  tagInteractive(root, { act: "woof", id: "stoker", label: "Pet the Bulldog Stoker" });

  const moods = createMoods();
  const gaze = createGaze(b[3], b[4]);
  const earLag = createSpring(11, 0.35);
  let cycle = 0.3;
  let tossed = false;
  let sinceBark = Infinity;
  let lastWoof = 0;
  let wagPhase = 0;
  shovelGroup.rotation.order = "YXZ";

  return {
    root,
    anchor: new THREE.Vector3(-5.95, 1.58, 0.28),
    update(tSec, dtSec, state, callbacks) {
      // `woof` is falsy at rest and changes with every bark, so a second pet barks again
      if (state.woof && state.woof !== lastWoof && sinceBark > 0.85) sinceBark = 0;
      lastWoof = state.woof;
      sinceBark += dtSec;
      moods.update({ happy: state.woof, startle: state.startle }, dtSec);
      const { happy, startle, jolt } = moods;
      const bark = barkEnvelope(sinceBark);
      const pant = happy * (1 - bark);

      // Work pauses at full happiness and picks up where it left off
      cycle = (cycle + dtSec * 0.3 * (1 - happy)) % 1;
      if (cycle < 0.2) tossed = false;
      const pose = sampleCyclicKeyframes(shovelKeys, cycle).map((v, i) => lerp(v, barkPose[i], happy));
      const [pelX, crouch, bodyYaw, spPitch, sx, sy, sz, sYaw, sPitch, sRoll, hYaw] = pose;

      const breath = Math.sin(tSec * 2.5) * 0.01 + pant * Math.sin(tSec * 21) * 0.008;
      yawFrame.position.set(pelX, 0, 0);
      yawFrame.rotation.y = bodyYaw;
      b[0].position.set(pelX, 0.36 - crouch - jolt * 0.05 + bark * 0.035 + breath * 0.4, 0);
      b[0].rotation.set(0, bodyYaw * 0.34, -pelX * 0.3);
      b[1].rotation.set(spPitch * 0.55 - bark * 0.03, bodyYaw * 0.32, 0);
      b[2].rotation.set(spPitch * 0.45 + breath - bark * 0.03, bodyYaw * 0.34, 0);
      gaze.update(
        dtSec,
        hYaw,
        -spPitch * 0.5 - jolt * 0.4,
        state.look,
        (state.attention ?? 0) * 0.6 * (1 - Math.abs(bodyYaw) / 1.6)
      );
      b[4].rotation.x -= bark * 0.26;
      b[4].rotation.z = happy * Math.sin(tSec * 3.1) * 0.07;
      b[5].rotation.x = 0.04 + bark * 0.5 + pant * (0.24 + Math.sin(tSec * 21) * 0.05) + Math.max(0, Math.sin(tSec * 2.6)) * 0.03;
      tongue.position.set(0, -0.008 - pant * 0.012, 0.11 + pant * 0.055);
      tongue.rotation.x = pant * 0.5;

      wagPhase += dtSec * lerp(5.8, 26, happy);
      b[16].rotation.y = Math.sin(wagPhase) * lerp(0.28, 0.65, happy);

      shovelGroup.position.set(sx, sy, sz);
      shovelGroup.rotation.set(sPitch, sYaw, sRoll);

      // Coal is scooped in the dip, then leaves the blade in an arc into the fire
      const scooped = smoothstep(0.13, 0.19, cycle);
      const flight = smoothstep(0.62, 0.7, cycle);
      coalScoop.visible = cycle > 0.13 && cycle < 0.7;
      coalScoop.scale.setScalar(Math.max(0.001, scooped * (1 - flight * 0.7)));
      coalScoop.position.set(0, 0.044 + Math.sin(flight * Math.PI) * 0.12, 0.45 + flight * 0.42);
      if (cycle > 0.66 && cycle < 0.74 && !tossed) {
        tossed = true;
        callbacks?.onCoalTip?.();
      }

      // Soft ears trail the head
      const swing = b[4].rotation.y + b[2].rotation.y;
      const lag = clamp(swing - earLag.step(swing, dtSec), -0.5, 0.5);
      const flap = Math.sin(tSec * 5.5) * 0.04 + bark * 0.3;
      b[6].rotation.z = -flap - lag * 0.6 + startle * 0.3;
      b[7].rotation.z = flap - lag * 0.6 - startle * 0.3;

      // Left paw holds the rear D-handle, right paw the forward shaft
      root.updateMatrixWorld(true);
      leftGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[8], b[9], lUpperRest, lLowerRest, tmpL, lArmPole);

      rightGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[10], b[11], rUpperRest, rLowerRest, tmpL, rArmPole);

      for (const { hip, knee, side, toFire, toCoal, thighRest, shinRest } of legs) {
        const out = smoothstep(toFire[0], toFire[1], cycle);
        const back = smoothstep(toCoal[0], toCoal[1], cycle);
        const yaw = lerp(COAL_STANCE, FIRE_STANCE, out - back);
        const lift = (Math.sin(out * Math.PI) + Math.sin(back * Math.PI)) * 0.045;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        tmpW.set(side * 0.17 * c + 0.08 * s, 0.04 + lift, -side * 0.17 * s + 0.08 * c).applyMatrix4(root.matrixWorld);
        worldToLocalTarget(b[0], tmpW, tmpL);
        const knees = yaw - b[0].rotation.y;
        solveTwoBoneIK(hip, knee, thighRest, shinRest, tmpL, kneePole.set(Math.sin(knees), 0.15, Math.cos(knees)));
      }

      poseEyes(eyes, {
        blink: blinkFactor(tSec, 0.6, 4.1),
        smile: happy * (1 - bark * 0.6),
        wide: startle,
        ...gaze.eyes,
      });
    },
  };
}

// ---- 2. OPERATOR: Sculpted Skinned Grey Tabby Cat with Right Paw IK-Locked onto Morse Key ----
async function createOperator(mats, meshUrl, telegraphKeyWorld = null) {
  const root = new THREE.Group();
  root.position.set(-0.62, 1.18, 0.53);
  // Three-quarter view: turned to the key, with the face still toward the viewer
  root.rotation.y = Math.PI * 0.29;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xcbe0ff, roughness: 0.68 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head, 5:l_ear, 6:r_ear,
  //        7:l_sh, 8:l_el, 9:r_sh, 10:r_el, 11..15:tail0..4

  // Head bone rest is (0, 0.75, 0.06); cat head center in sculpt was (0, 0.76, 0.06)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.01, 0), 0.94, 0x10f5c8, makeLidMaterial(0x8b98ac, rig));
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.94, headBand(rig, 4, 0.13, -0.34));
  goggles.position.set(0, 0.13, 0.0);
  goggles.rotation.x = -0.34;
  b[4].add(goggles);

  // Form-fitting tailored teal waistcoat hugging cleanly outside sculpted cat chest (zero fur clipping!)
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x10282e, roughness: 0.5, metalness: 0.25 });
  const vest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.182, 0.212, 0.26, 20, 1, true, -Math.PI * 0.52, Math.PI * 1.04),
    vestMat
  );
  vest.position.set(0, 0.135, 0.028);
  b[1].add(vest);
  const watchChain = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 6, 16, Math.PI), mats.gold);
  watchChain.position.set(0.055, 0.095, 0.228);
  watchChain.rotation.z = Math.PI;
  b[1].add(watchChain);
  const fob = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.01, 10), mats.gold);
  fob.rotation.x = Math.PI / 2;
  fob.position.set(0.125, 0.08, 0.214);
  b[1].add(fob);
  for (const by of [0.055, 0.135, 0.215]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), mats.gold);
    btn.position.set(0, by, 0.232 - (by - 0.055) * 0.14);
    b[1].add(btn);
  }

  const lUpperRest = new THREE.Vector3(-0.09, -0.13, 0.09);
  const lLowerRest = new THREE.Vector3(-0.02, -0.11, 0.14);
  const rUpperRest = new THREE.Vector3(0.09, -0.13, 0.09);
  const rLowerRest = new THREE.Vector3(0.02, -0.11, 0.14);
  const lPole = new THREE.Vector3(-0.7, -0.55, -0.45);
  const rPole = new THREE.Vector3(0.7, -0.55, -0.45);
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  const cheek = new THREE.Vector3(-0.19, 0.2, 0.2); // washing pose, in chest space
  const tailBones = [b[11], b[12], b[13], b[14], b[15]];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.55;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "operator", label: "Pet the Telegraph Operator" });

  const moods = createMoods();
  const gaze = createGaze(b[3], b[4], { speed: 6 });
  const boost = createSpring(8);
  let keyBeat = 0;
  let tailPhase = 0;
  let wasDown = false;

  return {
    root,
    anchor: new THREE.Vector3(-0.62, 2.22, 0.53),
    update(tSec, dtSec, state, callbacks) {
      moods.update(state, dtSec);
      const { happy, startle, jolt } = moods;
      keyBeat = (keyBeat + dtSec * 2.9 * lerp(1, 2.2, boost.step(state.telegraphBoost ? 1 : 0, dtSec))) % 8;
      // A whistle lifts the paw clean off the key
      const press = morsePress(keyBeat) * (1 - Math.min(1, startle));

      const breath = Math.sin(tSec * 2.5) * 0.028;
      const leanTap = press * 0.07;
      const sway = Math.sin(tSec * 0.6) * 0.05;
      b[0].position.y = 0.12 + jolt * 0.05;
      b[1].rotation.set(0.08 + leanTap + breath * 0.5 - jolt * 0.16, sway, -sway * 0.6);
      b[2].rotation.set(0.06 + leanTap * 0.6 - breath * 0.4 - jolt * 0.1, sway, happy * Math.sin(tSec * 3.4) * 0.07);

      // Eyes on the key through each phrase, then a look round the room in the rest between phrases
      const resting = smoothstep(4.9, 5.3, keyBeat) * smoothstep(8, 7.5, keyBeat);
      const [gx, gy] = glance(tSec, 0.37, 2.76);
      gaze.update(
        dtSec,
        lerp(lerp(0.12, gx * 0.75 - 0.15, resting), 0.1, happy) + startle * 0.45,
        lerp(lerp(0.26, gy * 0.22 - 0.02, resting), -0.06, happy) - startle * 0.3 + press * 0.05,
        state.look,
        (state.attention ?? 0) * 0.85
      );
      b[4].rotation.z = happy * (0.16 + Math.sin(tSec * 3.4) * 0.1);

      const alert = startle * 0.2;
      b[5].rotation.z = alert + happy * 0.14 - earFlick(tSec, 0.1) * 0.34;
      b[6].rotation.z = -alert - happy * 0.14 + earFlick(tSec, 0.6) * 0.34;

      // Right paw taps the physical Morse key knob
      root.updateMatrixWorld(true);
      const hoverLift = (1 - press) * 0.055 + startle * 0.12;
      if (telegraphKeyWorld) {
        tmpW.copy(telegraphKeyWorld);
        tmpW.y += hoverLift - press * 0.025;
        worldToLocalTarget(b[2], tmpW, tmpL);
      } else {
        // Showcase turntable fallback (cleanly tapping in front of chest)
        tmpL.set(0.14, -0.14 + hoverLift - press * 0.03, 0.34);
      }
      solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rPole);

      // Left paw follows the ledger line by line; petted, it comes up to the cheek
      tmpL.set(-0.15 + Math.sin(tSec * 0.9) * 0.03, -0.16, 0.31 + Math.cos(tSec * 0.7) * 0.02);
      tmpL.lerp(cheek, happy);
      tmpL.y += happy * Math.sin(tSec * 7) * 0.025;
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lPole);

      callbacks?.setKeyDepression?.(press);
      if (press > 0.72 && !wasDown) {
        wasDown = true;
        callbacks?.onKeyTap?.();
      } else if (press < 0.35) {
        wasDown = false;
      }

      tailPhase += dtSec * lerp(2.0, 4.4, happy);
      waveTail(tailBones, tailPhase, lerp(0.13, 0.22, happy), 0.08, 0.05);
      poseEyes(eyes, { blink: blinkFactor(tSec, 1.3, 4.4), smile: happy, wide: startle, ...gaze.eyes });
    },
  };
}

// ---- 3. KITTEN: Sculpted 23-Bone Skinned Quadruped, Trotting and Galloping on Planted Paws ----
async function createKitten(mats, meshUrl) {
  const root = new THREE.Group();
  root.position.set(-1.5, 0, 2.02);

  // Soft grounded floor contact shadow directly under the kitten
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0.46, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  const shadowTurn = new THREE.Group();
  shadowTurn.add(shadow);
  root.add(shadowTurn);

  const turnRig = new THREE.Group();
  root.add(turnRig);

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xfff2e4, roughness: 0.66 });
  turnRig.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:mid_spine, 1:chest, 2:rump, 3:neck, 4:head, 5:l_ear, 6:r_ear
  //        7..9:fl_sh/el/wr, 10..12:fr_sh/el/wr, 13..15:hl_hip/sti/hoc, 16..18:hr_hip/sti/hoc, 19..22:tail0..3

  // Head bone rest (0, 0.57, 0.40); cat head sculpt center (0, 0.57, 0.405)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.0, 0.005), 0.71, 0xffbe32, makeLidMaterial(0xf0d9c0, rig));

  // Snug crimson silk neckerchief + golden collar bell on the neck bone
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xe83b5c,
    emissive: 0x3a0612,
    emissiveIntensity: 0.38,
    roughness: 0.5,
  });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.017, 10, 20), scarfMat);
  collar.rotation.x = -0.88;
  collar.position.set(0, 0.05, 0.032);
  b[3].add(collar);
  const bandana = new THREE.Mesh(new THREE.ConeGeometry(0.064, 0.10, 4), scarfMat);
  bandana.rotation.set(Math.PI, Math.PI / 4, 0);
  bandana.scale.set(1.05, 1.0, 0.34);
  bandana.position.set(0, -0.025, 0.095);
  b[3].add(bandana);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), mats.gold);
  bell.position.set(0, 0.005, 0.112);
  b[3].add(bell);

  const tailBones = [b[19], b[20], b[21], b[22]];

  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.38;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "kitten", label: "Pet the Kitten (Zoomies!)" });

  // Two long bones reach the ankle by IK; the third keeps the paw at its own angle to the floor
  const foreleg = (i, side) => ({
    side, hind: false, upper: b[i], lower: b[i + 1], paw: b[i + 2],
    upperRest: new THREE.Vector3(0, -0.136, 0), lowerRest: new THREE.Vector3(0, -0.146, 0),
    sole: new THREE.Vector3(0, -0.06, 0.01),
  });
  const hindleg = (i, side) => ({
    side, hind: true, upper: b[i], lower: b[i + 1], paw: b[i + 2],
    upperRest: new THREE.Vector3(0, -0.125, 0), lowerRest: new THREE.Vector3(0, -0.125, 0),
    sole: new THREE.Vector3(0, -0.102, 0.008),
  });
  const legs = { fl: foreleg(7, -1), fr: foreleg(10, 1), hl: hindleg(13, -1), hr: hindleg(16, 1) };
  const homes = { fl: [-0.085, 0.27], fr: [0.085, 0.27], hl: [-0.09, -0.27], hr: [0.09, -0.27] };

  const moods = createMoods();
  const gaze = createGaze(b[3], b[4], { yaw: 1.0, pitch: 0.55, speed: 11 });
  const yaw = createSpring(6.5);
  const surge = createSpring(9);
  const swat = createSpring(11);
  let gait = null;
  let lastVelocity = 0;
  let tailPhase = 0;

  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const ankle = new THREE.Vector3();
  const limb = new THREE.Vector3();
  const sole = new THREE.Vector3();
  const swatAt = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const pawTurn = new THREE.Quaternion();
  const pitchTurn = new THREE.Quaternion();
  const parentTurn = new THREE.Quaternion();

  // Paw pitch to the floor through the step: rolls over the toe, folds in the air, lands flat
  function pawPitch(leg, foot) {
    const u = foot.u;
    if (leg.hind) {
      return foot.planted
        ? lerp(-0.42, 0.52, smoothstep(0.15, 1, u))
        : lerp(0.52, -0.42, smoothstep(0, 1, u)) + 0.45 * Math.sin(Math.PI * u);
    }
    return foot.planted ? 0.5 * smoothstep(0.6, 1, u) : 0.5 * (1 - u) + 0.95 * Math.sin(Math.PI * u);
  }

  // Turns a paw position into the ankle's offset from the top of its leg
  function toLimb(leg, point) {
    point.sub(sole.copy(leg.sole).applyQuaternion(pawTurn)).applyMatrix4(root.matrixWorld);
    return worldToLocalTarget(leg.upper.parent, point, point).sub(leg.upper.position);
  }

  // Swings a limb from one offset to another round its joint: a straight path would cut through
  // the shoulder, where the limb has no direction and flips over
  function swingLimb(limb, to, t) {
    const angle = lerp(Math.atan2(limb.z, -limb.y), Math.atan2(to.z, -to.y), t);
    const tuck = 0.7 * t * (1 - t) ** 2; // keeps the paw off the floor on its way under the body
    const length = lerp(Math.hypot(limb.y, limb.z), Math.hypot(to.y, to.z), t) - tuck;
    limb.set(lerp(limb.x, to.x, t), -Math.cos(angle) * length, Math.sin(angle) * length);
  }

  function poseLeg(leg, foot, bodyX, hop, reach, tSec) {
    const lift = leg.hind ? 0 : reach;
    const pitch = lerp(pawPitch(leg, foot), -0.7, lift);
    pawTurn.setFromAxisAngle(Y_AXIS, yaw.value).multiply(pitchTurn.setFromAxisAngle(X_AXIS, pitch));
    // Floor contact, raised so a rolled paw stands on its toe rather than through the floor
    limb.set(foot.x - bodyX, foot.y + hop + Math.max(0, Math.sin(pitch)) * 0.03, foot.z);
    toLimb(leg, limb);
    // A paw drawn up level with its hip leaves the leg no direction, so ease it to a stop below
    const length = leg.upperRest.length() + leg.lowerRest.length();
    const least = length * 0.2;
    if (-limb.y < least * 2) limb.y = -least - Math.max(0, -limb.y) ** 2 / (least * 4);
    if (lift > 0) {
      const beat = Math.sin(tSec * 19 + leg.side * 1.4);
      swatAt.set(leg.side * 0.075, 0.58 + beat * 0.08, 0.42 + beat * 0.05).applyAxisAngle(Y_AXIS, yaw.value);
      swingLimb(limb, toLimb(leg, swatAt), lift);
    }
    // Ease into full stretch, where the last few millimetres would snap the knee straight
    const over = limb.length() / length - 0.88;
    if (over > 0) limb.setLength(length * (0.88 + 0.09 * (1 - Math.exp(-over / 0.09))));
    ankle.addVectors(leg.upper.position, limb);
    // Elbows fold back and knees fold forward, always square to the limb whichever way it points
    pole.set(leg.side * 0.03, leg.hind ? limb.z : -limb.z, leg.hind ? -limb.y : limb.y);
    solveTwoBoneIK(leg.upper, leg.lower, leg.upperRest, leg.lowerRest, ankle, pole);
    pawTurn.premultiply(root.getWorldQuaternion(parentTurn));
    leg.upper.parent.getWorldQuaternion(parentTurn).multiply(leg.upper.quaternion).multiply(leg.lower.quaternion);
    leg.paw.quaternion.copy(parentTurn.invert()).multiply(pawTurn);
  }

  return {
    root,
    anchor: new THREE.Vector3(-1.5, 0.98, 2.02),
    // `velocity` is in world units per second along the track
    update(tSec, dtSec, state) {
      const { xWorld, dir, velocity, zoomie, mothPos } = state;
      root.position.x = xWorld;
      this.anchor.set(xWorld, 1.0, 2.02);
      moods.update(state, dtSec);
      const { happy, startle, jolt } = moods;

      const facing = dir >= 0 ? Math.PI / 2 : -Math.PI / 2;
      if (!gait) {
        yaw.value = facing; // the chase may be running left by the time this mesh arrives
        gait = createGait(homes, { x: xWorld, yaw: facing, velocity });
      }
      yaw.step(facing, dtSec);
      gait.step(dtSec, { x: xWorld, yaw: yaw.value, velocity, yawRate: yaw.velocity });
      turnRig.rotation.y = yaw.value;
      shadowTurn.rotation.y = yaw.value;

      const run = gait.run;
      const going = Math.min(1, Math.abs(velocity) / 0.7);
      const heading = Math.sin(yaw.value);
      if (dtSec > 0) surge.step((clamp((velocity - lastVelocity) / dtSec, -10, 10) * heading) / 10, dtSec);
      lastVelocity = velocity;

      // The moth flits back over the kitten's head at each end of the track: rear up and swat at it
      const near = mothPos ? smoothstep(0.75, 0.3, Math.abs(mothPos.x - xWorld)) : 0;
      const reach = clamp(swat.step(near, dtSec), 0, 1);

      // Trot: two small bobs a stride. Gallop: airborne once stretched out and once gathered up.
      const trot = going * (1 - run);
      const flex = run * 0.2 * gait.wave(1, 0.31) + jolt * 0.4;
      const pitch = run * 0.09 * gait.wave(1, 0.56) - surge.value * 0.1 - reach * 0.52;
      const turning = Math.min(1, Math.abs(yaw.velocity) / 8);
      const hop = jolt * 0.16;
      const bodyY =
        0.334 - going * 0.018 - turning * 0.02 + trot * 0.01 * gait.wave(2, 0.25) + run * 0.03 * gait.wave(2, 0.37) + reach * 0.035 + hop;
      const sway = trot * 0.06 * gait.wave(1);
      const curve = clamp(yaw.velocity * 0.04, -0.3, 0.3);

      b[0].position.set(0, bodyY, 0);
      b[0].rotation.set(pitch, 0, clamp(yaw.velocity * 0.025, -0.2, 0.2));
      b[1].rotation.set(flex - reach * 0.12, sway + curve, 0);
      b[2].rotation.set(-flex + reach * 0.3, -sway - curve * 0.6, 0);
      root.updateMatrixWorld(true);

      const airborne = clamp((bodyY - 0.316) * 2.4, 0, 0.35);
      shadow.scale.set(0.62 * (1 - airborne), 1.2 * (1 - airborne), 1);
      shadow.material.opacity = 0.46 * (1 - airborne);

      gaze.update(dtSec, 0, -0.1, startle > 0.5 ? state.look : mothPos, 1);
      b[4].rotation.z = happy * Math.sin(tSec * 5) * 0.1;

      // Ears prick at the moth and flatten at a full run
      const flat = run * 0.3 - reach * 0.12 - startle * 0.2;
      b[5].rotation.set(-run * 0.35, 0, flat - earFlick(tSec, 0.2) * 0.25);
      b[6].rotation.set(-run * 0.35, 0, -flat + earFlick(tSec, 0.75) * 0.25);

      for (const name of Object.keys(legs)) poseLeg(legs[name], gait.feet[name], xWorld, hop, reach, tSec);

      // The tail streams behind at speed, swings against each turn and stands up in a fright
      tailPhase += dtSec * lerp(3.8, 8, zoomie ? 1 : run);
      for (let i = 0; i < tailBones.length; i++) {
        const lag = i * 0.55;
        tailBones[i].rotation.x =
          (i === 0 ? -run * 0.45 + startle * 0.5 : 0) + gait.wave(1, -lag / 6.28) * 0.12 * Math.max(run, going * 0.4);
        tailBones[i].rotation.y = Math.cos(tailPhase - lag) * 0.13 - clamp(yaw.velocity * 0.05, -0.4, 0.4);
      }

      poseEyes(eyes, {
        blink: blinkFactor(tSec, 2.1, 3.6) * (1 - reach),
        smile: happy * (1 - reach),
        wide: Math.max(Math.min(1, startle), reach * 0.8),
        ...gaze.eyes,
      });
    },
  };
}

// ---- 4. ENGINEER: Orange Tabby Cat on Boiler 1's Ladder Cranking the Side Pressure Valve ----
async function createEngineer(mats, meshUrl, valveWorldPos = null, ladderAnchors = null) {
  const root = new THREE.Group();
  // Three-quarter profile toward Boiler 1 (+X), standing on rung 5
  root.position.set(4.12, 1.83, 0.10);
  root.rotation.y = 1.18;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xffd29a, roughness: 0.68 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head, 5:l_ear, 6:r_ear,
  //        7..8:l_arm (camera side), 9..10:r_arm (ladder side), 11..12:l_leg, 13..14:r_leg, 15..19:tail0..4

  // Head bone rest (0, 0.91, 0.05); sculpt center (0, 0.915, 0.05)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.005, 0), 0.92, 0xffc638, makeLidMaterial(0xe8944a, rig));
  const goggles = buildGoggles(mats.gold, mats.emeraldGlow, 0.92, headBand(rig, 4, 0.13, -0.38));
  goggles.position.set(0, 0.13, 0.0);
  goggles.rotation.x = -0.38;
  b[4].add(goggles);

  // Snug engineer utility belt, brass buckle, tool pouch & holstered tools on spine bone
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x182334, roughness: 0.55 });
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.019, 8, 22), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 0.01, 0);
  b[1].add(belt);
  const engBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.056, 0.032), mats.gold);
  engBuckle.position.set(0, 0.01, 0.184);
  b[1].add(engBuckle);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.098, 0.058), mats.goldDark);
  pouch.position.set(-0.15, 0.0, 0.095);
  b[1].add(pouch);
  const driverHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 0.08, 8), mats.amberGlow);
  driverHandle.position.set(-0.17, 0.072, 0.10);
  driverHandle.rotation.z = 0.22;
  b[1].add(driverHandle);

  // Open-end spanner on Boiler 1's camera-facing valve. It turns in the world X-Y plane, so the
  // whole handle and the paw on it stay in view.
  const wrenchPivot = new THREE.Group();
  const wrenchBody = new THREE.Group();
  const wJaw = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.028, 8, 16, Math.PI * 1.45), mats.gold);
  wJaw.rotation.z = -Math.PI * 0.22;
  wrenchBody.add(wJaw);
  const wCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.04, 0.055, 8), mats.gold);
  wCollar.rotation.z = Math.PI / 2;
  wCollar.position.x = -0.095;
  wrenchBody.add(wCollar);
  const wShaft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.062, 0.038), mats.gold);
  wShaft.position.x = -0.23;
  wrenchBody.add(wShaft);
  const wStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.042), mats.obsidianDark);
  wStripe.position.x = -0.23;
  wrenchBody.add(wStripe);
  const wGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.11, 8), mats.obsidianDark);
  wGrip.rotation.z = Math.PI / 2;
  wGrip.position.x = -0.35;
  wrenchBody.add(wGrip);
  const wBoxEnd = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.016, 6, 12), mats.gold);
  wBoxEnd.position.x = -0.42;
  wrenchBody.add(wBoxEnd);
  const wrenchGripMarker = new THREE.Object3D();
  wrenchGripMarker.position.set(-0.35, 0, 0.02);
  wrenchBody.add(wrenchGripMarker);
  wrenchPivot.add(wrenchBody);
  root.add(wrenchPivot);
  // Seated on the valve's front hex nut; without a workshop the preview gets the same offset
  root.updateMatrixWorld(true);
  if (valveWorldPos) root.worldToLocal(wrenchPivot.position.copy(valveWorldPos).add(new THREE.Vector3(0, 0, 0.055)));
  else wrenchPivot.position.set(-0.05, 0.56, 0.66);
  wrenchPivot.rotation.y = -root.rotation.y;

  const lUpperRest = new THREE.Vector3(-0.10, -0.14, 0.08);
  const lLowerRest = new THREE.Vector3(-0.02, -0.11, 0.13);
  const rUpperRest = new THREE.Vector3(0.10, -0.14, 0.08);
  const rLowerRest = new THREE.Vector3(0.02, -0.11, 0.13);
  const lArmPole = new THREE.Vector3(-0.65, -0.65, -0.45);
  const rArmPole = new THREE.Vector3(0.65, -0.55, -0.50);
  const kneePole = new THREE.Vector3(0, 0.15, 1.0);
  const waveAt = new THREE.Vector3(-0.4, 0.3, 0.12); // beside the ear, in chest space
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  const tailBones = [b[15], b[16], b[17], b[18], b[19]];

  // Paw and foot holds in root space, for the workshop ladder or a bare plinth
  const hold = (world, x, y, z) => (world ? root.worldToLocal(world.clone()) : new THREE.Vector3(x, y, z));
  const supportHand = hold(ladderAnchors?.supportHand, 0.18, 0.66, 0.22);
  const legs = [
    { hip: b[11], knee: b[12], side: -1, foot: hold(ladderAnchors?.leftFoot, -0.11, 0.04, 0.06) },
    { hip: b[13], knee: b[14], side: 1, foot: hold(ladderAnchors?.rightFoot, 0.11, 0.04, 0.06) },
  ].map((leg) => ({
    ...leg,
    thighRest: new THREE.Vector3(leg.side * 0.005, -0.16, 0.03),
    shinRest: new THREE.Vector3(0, -0.14, 0.03),
  }));

  // Two cranks, then a look up at the gauge: [wrenchAngle, bodyDrop, headPitch, headYaw]
  const ratchetKeys = [
    { t: 0.00, v: [-0.52, -0.01, 0.10, 0.05] }, // wrench seated high
    { t: 0.16, v: [0.44, 0.045, 0.30, 0.05] }, // crank 1, body weight behind the pull
    { t: 0.28, v: [-0.50, -0.01, 0.12, 0.05] }, // ratchet back
    { t: 0.44, v: [0.48, 0.05, 0.32, 0.05] }, // crank 2
    { t: 0.56, v: [0.46, 0.01, -0.30, 0.22] }, // hold, look up at the gauge
    { t: 0.78, v: [0.44, 0.00, -0.26, 0.18] },
    { t: 0.90, v: [-0.52, -0.01, 0.06, 0.05] }, // reseat on the next flat
  ];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.56;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "ladder", label: "Pet the Ladder Engineer" });

  const moods = createMoods();
  const gaze = createGaze(b[3], b[4], { yaw: 1.15, speed: 8 });
  const pelvisY = ladderAnchors ? 0.31 : 0.34;
  let cycle = 0.28;
  let valveAngle = 0;
  let prevWrenchAngle = -0.52;
  let tailPhase = 0;

  return {
    root,
    anchor: new THREE.Vector3(4.10, 3.05, 0.12),
    update(tSec, dtSec, state, callbacks) {
      moods.update(state, dtSec);
      const { happy, startle, jolt } = moods;
      cycle = (cycle + dtSec * 0.28 * (1 - happy)) % 1;
      const [wAngle, drop, hPitch, hYaw] = sampleCyclicKeyframes(ratchetKeys, cycle);

      // The jaw bites on the way down, turning the valve with it, and slips free on the way back
      const turn = wAngle - prevWrenchAngle;
      if (turn > 0 && cycle < 0.5) {
        valveAngle += turn;
        callbacks?.setSideValveAngle?.(valveAngle);
      }
      prevWrenchAngle = wAngle;
      wrenchBody.rotation.z = wAngle;

      const breath = Math.sin(tSec * 2.2) * 0.012;
      const pull = drop * (1 - happy);
      b[0].position.set(0, pelvisY - pull * 0.6 - jolt * 0.04, 0);
      b[0].rotation.set(0.04 + pull * 1.2, 0, 0);
      b[1].rotation.set(0.07 + pull * 2 + breath * 0.4 - jolt * 0.12, happy * -0.12, happy * Math.sin(tSec * 3.6) * 0.04);
      b[2].rotation.set(0.04 + pull * 1.5 - breath * 0.3 - happy * 0.04, happy * -0.16, 0);

      // Petted, the engineer turns to the viewer and waves
      gaze.update(
        dtSec,
        lerp(hYaw, -0.95, happy),
        lerp(hPitch, -0.02, happy) - jolt * 0.3,
        state.look,
        (state.attention ?? 0) * 0.7 * (1 - happy)
      );
      b[4].rotation.z = happy * (0.14 + Math.sin(tSec * 3.6) * 0.08);

      // Camera-side paw: on the wrench handle, or up beside the ear to wave
      root.updateMatrixWorld(true);
      wrenchGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      tmpL.lerp(tmpW.set(waveAt.x + Math.sin(tSec * 11) * 0.06, waveAt.y, waveAt.z), happy);
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lArmPole);

      // Ladder-side paw and both feet never leave the rungs
      worldToLocalTarget(b[2], root.localToWorld(tmpW.copy(supportHand)), tmpL);
      solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rArmPole);
      for (const { hip, knee, foot, thighRest, shinRest } of legs) {
        worldToLocalTarget(b[0], root.localToWorld(tmpW.copy(foot)), tmpL);
        solveTwoBoneIK(hip, knee, thighRest, shinRest, tmpL, kneePole);
      }

      const strain = pull * 3;
      const alert = startle * 0.2 + happy * 0.12;
      b[5].rotation.z = alert - strain - earFlick(tSec, 0.33) * 0.32;
      b[6].rotation.z = -alert + strain + earFlick(tSec, 0.85) * 0.32;

      tailPhase += dtSec * lerp(1.5, 4.5, happy);
      waveTail(tailBones, tailPhase, lerp(0.12, 0.2, happy), 0.06, -0.08 + jolt * 0.4);
      poseEyes(eyes, { blink: blinkFactor(tSec, 3.0, 4.7), smile: happy, wide: startle, ...gaze.eyes });
    },
  };
}

// ---- 5. SLEEPER: Sculpted 8-Bone Curled Charcoal Cat with Isolated Ribcage Breathing ----
async function createSleeper(mats, meshUrl) {
  const root = new THREE.Group();
  root.position.set(6.85, 4.28, -0.52);
  root.rotation.y = -0.22;

  // Cozy gold-piped quilted cushion pad nestled atop Boiler 2's dome
  const cushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.46, 0.065, 20),
    new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.72 })
  );
  cushion.position.y = 0.015;
  root.add(cushion);
  if (mats?.gold) {
    const piping = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.014, 6, 22), mats.gold);
    piping.rotation.x = Math.PI / 2;
    piping.position.y = 0.048;
    root.add(piping);
  }

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0x7cb8ff, roughness: 0.58 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:root, 1:ribcage, 2:head(0.03,0.20,0.21), 3:l_ear, 4:r_ear, 5..7:tail0..2

  const { eyes } = attachCatFaceDetails(b[2], new THREE.Vector3(0, 0.015, -0.008), 0.78, 0x10f5a8, makeLidMaterial(0x34455f, rig), 0xc07a90);

  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.25;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "sleeper", label: "Pet the Sleeping Boiler Cat" });

  const moods = createMoods();
  // Slow springs: a sleeping head rolls and resettles, it never snaps
  const headYaw = createSpring(4);
  const headRoll = createSpring(3);
  const local = new THREE.Vector3();
  let breath = 0;
  let snored = false;
  let tailPhase = 0;

  return {
    root,
    anchor: new THREE.Vector3(6.85, 4.92, -0.52),
    update(tSec, dtSec, state, callbacks) {
      moods.update(state, dtSec);
      const { happy, startle, jolt } = moods;
      const alarm = Math.min(1, startle);
      const awake = Math.min(1, startle + happy * 0.4);

      // Asleep, a long inhale, a pause and a slow sigh; awake, quicker and shallower
      breath = (breath + dtSec * lerp(0.26, 0.6, awake)) % 1;
      const inhale = Math.pow(0.5 - 0.5 * Math.cos(breath * Math.PI * 2), 1.6);
      const depth = lerp(1, 0.55, awake);
      const purr = happy * Math.sin(tSec * 60) * 0.004;
      b[1].position.y = rig.restLocalPos[1].y + inhale * 0.034 * depth + purr;
      b[1].scale.set(1 + inhale * 0.06 * depth, 1 + inhale * 0.16 * depth, 1 + inhale * 0.05 * depth);
      if (breath < 0.5) snored = false;
      else if (!snored && breath > 0.6) {
        snored = true;
        if (awake < 0.1) callbacks?.onSnore?.();
      }

      // Now and then the head rolls over to the other side; a whistle brings it up to look
      let lookYaw = 0;
      if (state.look && startle > 0.05) {
        worldToLocalTarget(root, state.look, local).sub(b[2].position);
        lookYaw = clamp(Math.atan2(local.x, local.z), -0.8, 0.8);
      }
      const [roll] = glance(tSec, 0.5, 9);
      headYaw.step(lerp(lerp(-0.1, Math.sin(tSec * 2.2) * 0.2, happy), lookYaw, alarm), dtSec);
      headRoll.step(lerp(0.05 + roll * 0.1, Math.sin(tSec * 1.8) * 0.14, happy) * (1 - alarm), dtSec);
      b[2].position.y = rig.restLocalPos[2].y + inhale * 0.008 + happy * 0.035 + startle * 0.09 + purr;
      b[2].rotation.set(
        0.12 + inhale * 0.05 * depth - happy * 0.2 - startle * 0.4 - jolt * 0.2,
        headYaw.value,
        headRoll.value
      );

      const alert = startle * 0.24 + happy * 0.1;
      b[3].rotation.z = -0.06 + alert - earFlick(tSec, 0.15, 3.1) * 0.4;
      b[4].rotation.z = 0.06 - alert + earFlick(tSec, 0.65, 3.7) * 0.4;

      // Only the tail tip is ever really awake
      tailPhase += dtSec * lerp(1.2, 3.2, happy);
      b[5].rotation.y = Math.sin(tailPhase * 0.7) * 0.05;
      b[6].rotation.y = Math.sin(tailPhase - 0.8) * lerp(0.08, 0.18, happy);
      b[7].rotation.y = Math.sin(tailPhase * 1.1 - 1.4) * lerp(0.16, 0.3, happy);
      b[7].rotation.x = Math.max(0, Math.sin(tailPhase * 0.9)) * 0.12;

      poseEyes(eyes, { blink: 1 - alarm, smile: happy * (1 - alarm), wide: startle * 0.6 });
    },
  };
}

// ---- 6. PILOT: Sculpted 13-Bone Chestnut Aviator Terrier with Both Paws IK-Locked onto Helm Wheel ----
async function createPilot(mats, meshUrl) {
  const root = new THREE.Group();
  root.rotation.y = 0.24;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xf5c898, roughness: 0.72 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head(0,0.59,0.04), 5:l_ear, 6:r_ear,
  //        7..8:l_arm, 9..10:r_arm, 11..12:tail0..1

  // Head attachments (head bone rest (0, 0.59, 0.04))
  const lidMat = makeLidMaterial(0xc08a58, rig);
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0x28f0ff, 0.76, false, lidMat);
    eye.group.position.set(side * 0.084, 0.035, 0.152);
    eye.group.rotation.y = side * 0.22;
    b[4].add(eye.group);
    eyes.push(eye);
  }
  const wetNose = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x11151d, roughness: 0.12, clearcoat: 1.0 })
  );
  wetNose.position.set(0, -0.004, 0.292);
  b[4].add(wetNose);

  // Leather aviator flight helmet with side ear-flaps, brass snap studs & optical goggles
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0e1624, roughness: 0.58 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat);
  cap.position.set(0, 0.045, 0);
  b[4].add(cap);
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.135, 0.095), capMat);
    flap.position.set(side * 0.178, -0.01, -0.01);
    flap.rotation.z = side * 0.14;
    b[4].add(flap);
    const snap = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), mats.gold);
    snap.position.set(side * 0.20, -0.04, 0.01);
    b[4].add(snap);
  }
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.78, () => 0.178);
  goggles.position.set(0, 0.12, 0.0);
  goggles.rotation.x = -0.28;
  b[4].add(goggles);

  // Shearling collar + crimson aviator scarf + wind-fluttering scarf ribbons + brass jacket buttons on chest
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xe8d9c5, roughness: 0.78 });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xd9304f,
    emissive: 0x3b0712,
    emissiveIntensity: 0.35,
    roughness: 0.55,
  });
  const shearling = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 16), creamMat);
  shearling.rotation.x = Math.PI / 2;
  shearling.position.set(0, 0.03, 0.01);
  b[2].add(shearling);
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.028, 8, 16), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.set(0, 0.065, 0.01);
  b[2].add(scarfCollar);
  for (const bx of [-0.04, 0.04]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), mats.gold);
    btn.position.set(bx, -0.09, 0.165);
    b[2].add(btn);
  }

  // Softly draped crimson aviator scarf tail flowing gracefully down-and-back over shoulder (never a rigid rod!)
  const scarfSegs = [];
  let sParent = new THREE.Group();
  sParent.position.set(0, 0.055, -0.115);
  sParent.rotation.x = -0.58;
  b[2].add(sParent);
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    if (i > 0) p.position.z = -0.1;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.11), i === 2 ? mats.gold : scarfMat);
    strip.position.z = -0.055;
    p.add(strip);
    sParent.add(p);
    scarfSegs.push(p);
    sParent = p;
  }

  // Offset Brass Helm Wheel on right bow side (+X, never obscures face!) + Brass Airship Throttle Lever on left side (-X)
  // So BOTH paws grip real cockpit controls cleanly without reaching across his chest!
  const helm = new THREE.Group();
  helm.position.set(0.22, 0.23, 0.19);
  helm.rotation.y = -0.52;
  const helmRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.014, 8, 16), mats.gold);
  helm.add(helmRing);
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 6), mats.gold);
    spoke.rotation.z = (s * Math.PI) / 4;
    helm.add(spoke);
  }
  const helmGrip = new THREE.Object3D();
  helmGrip.position.set(0, 0.102, 0);
  helm.add(helmGrip);
  root.add(helm);

  const throttleBase = new THREE.Group();
  throttleBase.position.set(-0.21, 0.16, 0.20);
  const thQuad = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.07, 12), mats.obsidian);
  throttleBase.add(thQuad);
  const thArc = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.01, 6, 12, Math.PI), mats.gold);
  thArc.rotation.y = Math.PI / 2;
  thArc.position.y = 0.035;
  throttleBase.add(thArc);
  const throttleLever = new THREE.Group();
  throttleLever.position.set(0, 0.03, 0);
  const thArm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.15, 8), mats.gold);
  thArm.position.y = 0.075;
  throttleLever.add(thArm);
  const thKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), mats.amberGlow);
  thKnob.position.y = 0.155;
  throttleLever.add(thKnob);
  const throttleGrip = new THREE.Object3D();
  throttleGrip.position.set(0, 0.15, 0);
  throttleLever.add(throttleGrip);
  throttleBase.add(throttleLever);
  root.add(throttleBase);

  const lUpperRest = new THREE.Vector3(-0.08, -0.09, 0.08);
  const lLowerRest = new THREE.Vector3(-0.01, -0.08, 0.11);
  const rUpperRest = new THREE.Vector3(0.08, -0.09, 0.08);
  const rLowerRest = new THREE.Vector3(0.01, -0.08, 0.11);
  const lPole = new THREE.Vector3(-0.65, -0.5, -0.55);
  const rPole = new THREE.Vector3(0.65, -0.5, -0.55);
  const waveAt = new THREE.Vector3(0.25, 0.24, 0.13); // beside the ear, in chest space
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();

  const moods = createMoods();
  const gaze = createGaze(b[3], b[4], { speed: 5 });
  let wagPhase = 0;

  return {
    root,
    update(tSec, dtSec, state) {
      moods.update(state, dtSec);
      const { happy, startle, jolt } = moods;

      // Two slow sines never quite repeat, so the course corrections look deliberate
      const steer = (Math.sin(tSec * 1.15) * 0.5 + Math.sin(tSec * 0.43) * 0.3) * (1 - happy * 0.7);
      helm.rotation.z = steer;
      throttleLever.rotation.x = 0.25 + Math.sin(tSec * 0.72) * 0.28;

      const breath = Math.sin(tSec * 2.7) * 0.015;
      b[0].position.y = 0.1 + jolt * 0.03 + happy * Math.abs(Math.sin(tSec * 7)) * 0.012;
      b[1].rotation.set(0.04 + breath, steer * 0.14, -steer * 0.13);
      b[2].rotation.set(0.05 - breath - jolt * 0.12, steer * 0.16, -steer * 0.1);

      // Scans the horizon and leans over the rail to check the workshop below
      const [gx, gy] = glance(tSec, 0.81, 2.9);
      gaze.update(
        dtSec,
        lerp(gx * 0.7 + steer * 0.2, -0.1, happy),
        lerp(0.12 + gy * 0.3, -0.12, happy) - jolt * 0.3,
        state.look,
        (state.attention ?? 0) * 0.85
      );
      b[4].rotation.z = steer * 0.12 + happy * Math.sin(tSec * 4.2) * 0.14;

      // Ears and scarf stream in the same gusting headwind
      const gust = 0.75 + 0.25 * Math.sin(tSec * 0.9);
      const flap = Math.sin(tSec * 8.5) * 0.09 * gust;
      b[5].rotation.z = -flap - 0.1 * gust - startle * 0.3;
      b[6].rotation.z = flap + 0.1 * gust + startle * 0.3;
      wagPhase += dtSec * lerp(6.5, 22, happy);
      b[11].rotation.y = Math.sin(wagPhase) * lerp(0.22, 0.45, happy);
      b[12].rotation.y = Math.sin(wagPhase - 0.6) * lerp(0.25, 0.5, happy);

      // Left paw works the throttle; right paw steers, or lets go of the helm to wave
      root.updateMatrixWorld(true);
      throttleGrip.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lPole);

      helmGrip.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      tmpL.lerp(tmpW.set(waveAt.x + Math.sin(tSec * 12) * 0.07, waveAt.y, waveAt.z), happy);
      solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rPole);

      for (let i = 0; i < scarfSegs.length; i++) {
        scarfSegs[i].rotation.y = Math.sin(tSec * 9.5 - i * 0.9) * (0.2 + i * 0.1) * gust;
        scarfSegs[i].rotation.x = Math.cos(tSec * 7.2 - i * 0.8) * 0.14 + (1 - gust) * 0.5;
      }
      poseEyes(eyes, { blink: blinkFactor(tSec, 1.8, 3.9), smile: happy, wide: startle, ...gaze.eyes });
    },
  };
}

// Resolve binary sculpted mesh URLs relative to js/crew3d.js (works from both / and /scripts/crew-preview.html!)
const CREW_URLS = {
  stoker: new URL("../assets/crew/stoker.bin?v=5c5d4a6ac8b9", import.meta.url).href,
  operator: new URL("../assets/crew/operator.bin?v=5c5d4a6ac8b9", import.meta.url).href,
  kitten: new URL("../assets/crew/kitten.bin?v=5c5d4a6ac8b9", import.meta.url).href,
  engineer: new URL("../assets/crew/engineer.bin?v=5c5d4a6ac8b9", import.meta.url).href,
  sleeper: new URL("../assets/crew/sleeper.bin?v=5c5d4a6ac8b9", import.meta.url).href,
  pilot: new URL("../assets/crew/pilot.bin?v=5c5d4a6ac8b9", import.meta.url).href,
};

export async function buildCrew3D(scene, workshop) {
  // Exact world-space IK anchors from live workshop (null when running in standalone crew-preview.html)
  const telegraphKeyWorld = workshop.telegraph?.knobWorldPos ?? null;
  const valveWorldPos = workshop.boiler1SideValveWorldPos ?? null;
  const ladderAnchors = workshop.ladderAnchors ?? null;

  const [stoker, operator, kitten, engineer, sleeper, pilot] = await Promise.all([
    createStoker(workshop.mats, CREW_URLS.stoker),
    createOperator(workshop.mats, CREW_URLS.operator, telegraphKeyWorld),
    createKitten(workshop.mats, CREW_URLS.kitten),
    createEngineer(workshop.mats, CREW_URLS.engineer, valveWorldPos, ladderAnchors),
    createSleeper(workshop.mats, CREW_URLS.sleeper),
    createPilot(workshop.mats, CREW_URLS.pilot),
  ]);

  scene.add(stoker.root, operator.root, kitten.root, engineer.root, sleeper.root);
  workshop.airship.pilotMount.add(pilot.root);
  return { stoker, operator, kitten, engineer, sleeper, pilot };
}
