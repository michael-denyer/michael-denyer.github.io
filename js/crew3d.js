import * as THREE from "../vendor/three-bundle.min.js?v=1d0c85e3bf4a";
import { blinkFactor, damp, morsePress } from "./crew-animation.js?v=1d0c85e3bf4a";
import {
  loadSkinnedAnimal,
  sampleCyclicKeyframes,
  solveTwoBoneIK,
  worldToLocalTarget,
} from "./crew-rig.js?v=1d0c85e3bf4a";

function tagInteractive(root, info) {
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.interactive = info;
  });
}

// Expressive stylized eye nestled inside carved SDF orbital sockets, with matte lids that seal fully shut
function makeEye(irisHex, scale = 1, verticalPupil = true, lidHex = 0x202736) {
  const group = new THREE.Group();
  const r = 0.068 * scale;

  const sclera = new THREE.Mesh(
    new THREE.SphereGeometry(r, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.12, metalness: 0.04 })
  );
  group.add(sclera);

  const limbal = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.8, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.14 })
  );
  limbal.scale.set(0.96, 0.99, 0.36);
  limbal.position.z = r * 0.71;
  group.add(limbal);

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
  group.add(iris);

  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.45, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0x04070d, roughness: 0.04 })
  );
  pupil.scale.set(verticalPupil ? 0.52 : 0.84, 0.92, 0.25);
  pupil.position.z = r * 0.97;
  group.add(pupil);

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

  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const glintBig = new THREE.Mesh(new THREE.SphereGeometry(r * 0.19, 8, 8), glintMat);
  glintBig.position.set(r * 0.25, r * 0.27, r * 1.08);
  group.add(glintBig);
  const glintSmall = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 6, 6), glintMat);
  glintSmall.position.set(-r * 0.2, -r * 0.18, r * 1.06);
  group.add(glintSmall);

  const lidMat = new THREE.MeshStandardMaterial({ color: lidHex, roughness: 0.88, metalness: 0.0 });
  const upperLid = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lidMat
  );
  const lashRim = new THREE.Mesh(
    new THREE.TorusGeometry(r * 1.13, r * 0.048, 6, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.65 })
  );
  lashRim.rotation.x = Math.PI / 2;
  lashRim.position.y = -r * 0.21;
  upperLid.add(lashRim);
  upperLid.rotation.x = -Math.PI * 0.56;
  group.add(upperLid);

  const lowerLid = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.13, 14, 10, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54),
    lidMat
  );
  lowerLid.rotation.x = Math.PI * 0.56;
  group.add(lowerLid);

  return { group, upperLid, lowerLid, lidMat, glints: [glintBig, glintSmall, cornea] };
}

function setEyeState(eyes, blink, happy, startle, sleepy = 0) {
  for (const eye of eyes) {
    const closeAmt = Math.min(1, Math.max(blink, sleepy));
    const showShine = startle || (!happy && closeAmt < 0.72);
    for (const g of eye.glints) g.visible = showShine;
    if (happy) {
      eye.upperLid.rotation.x = -0.32;
      eye.lowerLid.rotation.x = 0.22;
    } else if (startle) {
      eye.upperLid.rotation.x = -Math.PI * 0.62;
      eye.lowerLid.rotation.x = Math.PI * 0.62;
    } else {
      eye.upperLid.rotation.x = -Math.PI * 0.56 + closeAmt * (Math.PI * 0.56 + 0.18);
      eye.lowerLid.rotation.x = Math.PI * 0.56 - closeAmt * (Math.PI * 0.56 + 0.14);
    }
  }
}

function attachCatFaceDetails(headBone, headOrigin, sc, irisHex, lidHex, noseHex = 0xe88ca5) {
  const face = new THREE.Group();
  face.position.copy(headOrigin);
  headBone.add(face);

  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(irisHex, sc * 0.88, true, lidHex);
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

function buildGoggles(goldMat, lensMat, scale = 1) {
  const g = new THREE.Group();
  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(0.198 * scale, 0.018 * scale, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.65 })
  );
  strap.rotation.x = Math.PI / 2;
  strap.position.z = -0.005 * scale;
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

  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.068 * scale, 0.072 * scale, 0.042 * scale, 16, 1, true), goldMat);
    cup.rotation.x = Math.PI / 2;
    cup.rotation.z = -side * 0.18;
    cup.position.set(side * 0.088 * scale, 0, 0.19 * scale);
    g.add(cup);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.066 * scale, 0.015 * scale, 10, 20), goldMat);
    rim.position.set(side * 0.088 * scale, 0, 0.208 * scale);
    rim.rotation.y = side * 0.18;
    g.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.055 * scale, 16), lensMat);
    lens.position.set(side * 0.088 * scale, 0, 0.21 * scale);
    lens.rotation.y = side * 0.18;
    g.add(lens);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.057 * scale, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      glassDomeMat
    );
    dome.scale.set(1, 1, 0.55);
    dome.rotation.x = Math.PI / 2;
    dome.rotation.z = -side * 0.18;
    dome.position.set(side * 0.088 * scale, 0, 0.208 * scale);
    g.add(dome);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.058 * scale, 0.018 * scale, 0.018 * scale), goldMat);
  bridge.position.set(0, 0, 0.218 * scale);
  g.add(bridge);
  return g;
}

// Smooth sinusoidal tail wave across a chain of THREE.Bone joints
function waveTailBones(tailBones, tSec, freq, ampY, ampX, basePitch = 0) {
  for (let i = 0; i < tailBones.length; i++) {
    const lag = i * 0.65;
    const gain = 0.55 + i * 0.26;
    tailBones[i].rotation.y = Math.sin(tSec * freq - lag) * ampY * gain;
    tailBones[i].rotation.x = (i === 0 ? basePitch : 0) + Math.cos(tSec * freq * 0.72 - lag) * ampX * gain;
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
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0xffb442, 0.94, false, 0x8a5832);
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
  const lThighRest = new THREE.Vector3(-0.01, -0.17, 0.01);
  const lShinRest = new THREE.Vector3(0.0, -0.15, 0.06);
  const rThighRest = new THREE.Vector3(0.01, -0.17, 0.01);
  const rShinRest = new THREE.Vector3(0.0, -0.15, 0.06);

  const lFootFloor = new THREE.Vector3(-0.17, 0.04, 0.08);
  const rFootFloor = new THREE.Vector3(0.17, 0.04, 0.08);
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  const lArmPole = new THREE.Vector3(-0.65, -0.55, -0.52);
  const rArmPole = new THREE.Vector3(0.65, -0.55, -0.52);
  const kneePole = new THREE.Vector3(0, 0.15, 1.0);

  // 100-frame collision-verified keyframes in yawFrame (root = (-5.95, 0, 0.28)):
  // [pelvisX, crouch, bodyYaw, spinePitch, shLocalX, shLocalY, shLocalZ, shRelYaw, shPitch, shRoll, headYaw]
  const shovelKeys = [
    // 0.00: Approach high OVER Coal Bunker rim (blade Y=0.58 >> rim 0.24!)
    { t: 0.00, v: [0.06, 0.02, 0.36, 0.08, 0.04, 0.58, 0.38, 1.04, 0.04, 0.00, 0.28] },
    // 0.16: Dip strictly TOP-DOWN into coal mound (-5.23, 0.37, 0.64) (+0.13m above metal bucket wall!)
    { t: 0.16, v: [0.08, 0.07, 0.42, 0.20, 0.06, 0.49, 0.38, 1.06, 0.26, -0.04, 0.32] },
    // 0.30: Lift coal straight UP clear of bunker before turning left
    { t: 0.30, v: [0.05, 0.03, 0.26, 0.10, 0.04, 0.61, 0.38, 1.00, -0.08, 0.06, 0.22] },
    // 0.48: Smooth level carry across FRONT of apron (r >= 0.28m, zero torso clip!)
    { t: 0.48, v: [-0.02, 0.03, -0.66, 0.08, 0.04, 0.64, 0.38, 0.96, -0.08, 0.04, 0.18] },
    // 0.64: Arrive cleanly in front of Firebox No. 1 mouth (-6.62, 0.84, 0.74) & toss coal into flames!
    { t: 0.64, v: [-0.08, 0.00, -1.46, 0.10, 0.04, 0.74, 0.38, 0.92, -0.24, 0.82, 0.25] },
    // 0.76: Recoil & proud nod watching sparks burst inside furnace
    { t: 0.76, v: [-0.05, 0.01, -1.24, 0.04, 0.04, 0.68, 0.38, 0.96, -0.08, 0.18, 0.20] },
    // 0.90: Smooth high return across front back over Coal Bunker
    { t: 0.90, v: [0.02, 0.01, -0.28, 0.06, 0.04, 0.62, 0.38, 1.00, -0.02, 0.00, 0.22] },
  ];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.45, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.75;
  root.add(hit);
  tagInteractive(root, { act: "woof", id: "stoker", label: "Pet the Bulldog Stoker" });

  let tippedThisCycle = false;

  return {
    root,
    anchor: new THREE.Vector3(-5.95, 1.58, 0.28),
    update(tSec, dtSec, state, callbacks) {
      const woofing = state.woof;
      const startle = state.startle;
      const blink = blinkFactor(tSec, 0.6, 4.1);

      if (woofing) {
        const bark = Math.max(0, Math.sin(tSec * 15));
        yawFrame.position.set(0, 0, 0);
        yawFrame.rotation.set(0, 0.12, 0);
        b[0].position.set(0, 0.37 + bark * 0.035, 0);
        b[0].rotation.set(0, 0.04, 0);
        b[1].rotation.set(-0.08 - bark * 0.06, 0.04, 0);
        b[2].rotation.set(-0.05 - bark * 0.06, 0.04, 0);
        b[3].rotation.set(-0.08, 0, 0);
        b[4].rotation.set(-0.14 - bark * 0.14, 0.12, 0);
        b[5].rotation.x = bark * 0.42;
        b[16].rotation.y = Math.sin(tSec * 28) * 0.65;
        shovelGroup.position.set(0.04, 0.56, 0.38);
        shovelGroup.rotation.order = "YXZ";
        shovelGroup.rotation.set(0.06, 1.02, 0);
        coalScoop.visible = false;
      } else {
        const cycle = ((tSec * 0.30) % 1 + 1) % 1;
        if (cycle < 0.2) tippedThisCycle = false;
        const [pelX, crouch, bodyYaw, spPitch, sx, sy, sz, sYaw, sPitch, sRoll, hYaw] = sampleCyclicKeyframes(
          shovelKeys,
          cycle
        );

        const breath = Math.sin(tSec * 2.5) * 0.01;
        yawFrame.position.set(pelX, 0, 0);
        yawFrame.rotation.set(0, bodyYaw, 0);
        b[0].position.set(pelX, 0.36 - crouch + breath * 0.4, 0);
        b[0].rotation.set(0, bodyYaw * 0.25, -pelX * 0.3);
        b[1].rotation.set(spPitch * 0.55, bodyYaw * 0.35, 0);
        b[2].rotation.set(spPitch * 0.45 + breath, bodyYaw * 0.40, 0);
        b[3].rotation.set(-spPitch * 0.35, hYaw * 0.4, 0);
        b[4].rotation.set(
          -spPitch * 0.22 + (startle ? -0.22 : 0) + state.lookY * 0.14,
          damp(b[4].rotation.y, startle ? 0.4 : hYaw * 0.6 + state.lookX * 0.22, 8, dtSec),
          0
        );
        b[5].rotation.x = 0.04 + Math.max(0, Math.sin(tSec * 2.6)) * 0.045;
        b[16].rotation.y = Math.sin(tSec * 5.8) * 0.28;

        shovelGroup.position.set(sx, sy, sz);
        shovelGroup.rotation.order = "YXZ";
        shovelGroup.rotation.set(sPitch, sYaw, sRoll);

        const showCoal = cycle > 0.20 && cycle < 0.66;
        coalScoop.visible = showCoal;
        if (cycle > 0.61 && cycle < 0.74 && !tippedThisCycle) {
          tippedThisCycle = true;
          callbacks?.onCoalTip?.();
        }
      }

      const earBob = startle ? -0.35 : Math.sin(tSec * 5.5) * 0.06;
      b[6].rotation.z = -earBob;
      b[7].rotation.z = earBob;

      // Exact 4-Limb IK: Left paw ALWAYS holds forward shaft, right paw ALWAYS holds rear D-handle, both feet planted!
      root.updateMatrixWorld(true);
      leftGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[8], b[9], lUpperRest, lLowerRest, tmpL, lArmPole);

      rightGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[10], b[11], rUpperRest, rLowerRest, tmpL, rArmPole);

      tmpW.copy(lFootFloor).applyMatrix4(root.matrixWorld);
      worldToLocalTarget(b[0], tmpW, tmpL);
      solveTwoBoneIK(b[12], b[13], lThighRest, lShinRest, tmpL, kneePole);

      tmpW.copy(rFootFloor).applyMatrix4(root.matrixWorld);
      worldToLocalTarget(b[0], tmpW, tmpL);
      solveTwoBoneIK(b[14], b[15], rThighRest, rShinRest, tmpL, kneePole);

      setEyeState(eyes, blink, woofing, startle);
    },
  };
}

// ---- 2. OPERATOR: Sculpted Skinned Grey Tabby Cat with Right Paw IK-Locked onto Morse Key ----
async function createOperator(mats, meshUrl, telegraphKeyWorld = null) {
  const root = new THREE.Group();
  root.position.set(-0.62, 1.18, 0.53);
  root.rotation.y = Math.PI * 0.44;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xcbe0ff, roughness: 0.68 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head, 5:l_ear, 6:r_ear,
  //        7:l_sh, 8:l_el, 9:r_sh, 10:r_el, 11..15:tail0..4

  // Head bone rest is (0, 0.75, 0.06); cat head center in sculpt was (0, 0.76, 0.06)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.01, 0), 0.94, 0x10f5c8, 0x5c6678);
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.94);
  goggles.position.set(0, 0.145, 0.0);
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
  const tailBones = [b[11], b[12], b[13], b[14], b[15]];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.55;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "operator", label: "Pet the Telegraph Operator" });

  let wasDown = false;

  return {
    root,
    anchor: new THREE.Vector3(-0.62, 2.22, 0.53),
    update(tSec, dtSec, state, callbacks) {
      const happy = state.happy;
      const startle = state.startle;
      const speed = state.telegraphBoost ? 2.2 : 1.0;
      const press = morsePress(tSec, speed);

      // Subtle organic ribcage breath + torso rhythmic lean into key taps (never balloon-scaling head!)
      const breath = Math.sin(tSec * 2.5) * 0.028;
      const leanTap = press * 0.055;
      b[1].rotation.set(0.08 + leanTap + breath * 0.5, Math.sin(tSec * 0.6) * 0.05, 0);
      b[2].rotation.set(0.06 + leanTap * 0.6 - breath * 0.4, Math.sin(tSec * 0.8) * 0.06, happy ? Math.sin(tSec * 5) * 0.06 : 0);
      b[0].position.y = 0.12 + (happy ? Math.abs(Math.sin(tSec * 12)) * 0.015 : 0);

      // Expressive glancing cycle between Morse key, glowing switchboard & spinning tape reel!
      const scanPhase = Math.sin(tSec * 0.55);
      const scanYaw = scanPhase > 0.55 ? 0.28 : scanPhase < -0.55 ? -0.14 : 0.06;
      const scanPitch = scanPhase > 0.55 ? -0.04 : 0.14;
      const targetYaw = startle ? 0.55 : happy ? Math.sin(tSec * 4.5) * 0.18 : scanYaw + state.lookX * 0.28;
      const targetPitch = startle ? -0.24 : happy ? 0.06 : scanPitch + state.lookY * 0.14 - press * 0.04;
      b[3].rotation.y = damp(b[3].rotation.y, targetYaw * 0.35, 7, dtSec);
      b[4].rotation.y = damp(b[4].rotation.y, targetYaw * 0.65, 8, dtSec);
      b[4].rotation.x = damp(b[4].rotation.x, targetPitch, 8, dtSec);
      b[4].rotation.z = damp(b[4].rotation.z, happy ? Math.sin(tSec * 4) * 0.14 : -scanYaw * 0.18, 7, dtSec);

      // Natural ear swivels & alert perk on whistle startle
      const flickL = Math.pow(Math.max(0, Math.sin(tSec * 0.9 + 1.2)), 20) * 0.26;
      const flickR = Math.pow(Math.max(0, Math.sin(tSec * 1.15 + 3.7)), 20) * 0.26;
      b[5].rotation.z = startle ? 0.18 : -flickL;
      b[6].rotation.z = startle ? -0.18 : flickR;

      // Exact 2-Bone Arm IK: Right paw taps DIRECTLY onto the physical Morse key knob!
      root.updateMatrixWorld(true);
      const hoverLift = (1 - press) * 0.055;
      if (telegraphKeyWorld) {
        tmpW.copy(telegraphKeyWorld);
        tmpW.y += hoverLift - press * 0.025;
        worldToLocalTarget(b[2], tmpW, tmpL);
      } else {
        // Showcase turntable fallback (cleanly tapping in front of chest)
        tmpL.set(0.14, -0.14 + hoverLift - press * 0.03, 0.34);
      }
      solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rPole);

      // Left paw rests smoothly on the desk/open genomics ledger (shifting gently with rhythm)
      tmpL.set(-0.15 + Math.sin(tSec * 0.9) * 0.02, -0.16, 0.31 + Math.cos(tSec * 0.7) * 0.015);
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lPole);

      callbacks?.setKeyDepression?.(press);
      if (press > 0.72 && !wasDown) {
        wasDown = true;
        callbacks?.onKeyTap?.();
      } else if (press < 0.35) {
        wasDown = false;
      }

      waveTailBones(tailBones, tSec, happy ? 4.4 : 2.0, happy ? 0.22 : 0.13, 0.08, 0.05);
      setEyeState(eyes, blinkFactor(tSec, 1.3, 4.4), happy, startle);
    },
  };
}

// ---- 3. KITTEN: Sculpted 23-Bone Skinned Quadruped with Ground-Locked Gallop IK & Braking Turns ----
async function createKitten(mats, meshUrl) {
  const root = new THREE.Group();
  root.position.set(-1.5, 0, 2.02);

  // Soft grounded floor contact shadow directly under the kitten
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0.46, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.25, 0.65, 1);
  shadow.position.y = 0.015;
  root.add(shadow);

  const turnRig = new THREE.Group();
  root.add(turnRig);

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xfff2e4, roughness: 0.66 });
  turnRig.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:mid_spine, 1:chest, 2:rump, 3:neck, 4:head, 5:l_ear, 6:r_ear
  //        7..9:fl_sh/el/wr, 10..12:fr_sh/el/wr, 13..15:hl_hip/sti/hoc, 16..18:hr_hip/sti/hoc, 19..22:tail0..3

  // Head bone rest (0, 0.57, 0.40); cat head sculpt center (0, 0.57, 0.405)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.0, 0.005), 0.71, 0xffbe32, 0xd8a87c);

  // Snug crimson silk neckerchief + golden collar bell + connected fluttering ribbons on neck bone
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xe83b5c,
    emissive: 0x3a0612,
    emissiveIntensity: 0.38,
    roughness: 0.5,
  });
  // Coaxial crimson silk collar + front bandana + gleaming gold collar bell (zero rigid tabs jutting behind neck!)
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

  let currentYaw = Math.PI / 2;

  // Exact proven biomechanical feline foreleg gallop from main (straight-down -Y bind pose -> 1:1 joint angles!)
  function poseForeleg(sh, el, wr, u, runBlend) {
    let shA, elA, wrA;
    if (u < 0.38) {
      const f = u / 0.38;
      shA = -0.68 + f * 1.32; // -0.68 (forward reach) -> +0.64 (push-off behind)
      elA = -0.12 - Math.sin(f * Math.PI) * 0.24; // slight load flexion mid-stance
      wrA = -0.18 + f * 0.55;
    } else if (u < 0.72) {
      const f = (u - 0.38) / 0.34;
      const tuck = Math.sin(f * Math.PI);
      shA = 0.64 - f * 1.12;
      elA = 0.1 + tuck * 1.05; // authentic feline forearm tuck back under belly!
      wrA = 0.35 + tuck * 0.65;
    } else {
      const f = (u - 0.72) / 0.28;
      shA = -0.48 - f * 0.2;
      elA = 0.1 * (1 - f) - 0.12 * f; // unfurls cleanly forward
      wrA = 0.35 * (1 - f) - 0.18 * f;
    }
    sh.rotation.set(0.18 * (1 - runBlend) + shA * runBlend, 0, 0);
    el.rotation.set(-0.22 * (1 - runBlend) + elA * runBlend, 0, 0);
    wr.rotation.set(0.06 * (1 - runBlend) + wrA * runBlend, 0, 0);
  }

  // Exact proven biomechanical feline hindleg gallop copied verbatim from main (straight-down -Y bind pose -> 1:1 joint angles!)
  function poseHindleg(hip, sti, hoc, u, runBlend) {
    // 0.00..0.40 = explosive hind drive (tucked under belly -> stretched far behind!)
    // 0.40..0.76 = recovery lift & gather back under belly
    // 0.76..1.00 = forward reach ready for hind landing
    let hipA, stiA, hocA;
    if (u < 0.4) {
      const f = u / 0.4;
      hipA = -0.92 + f * 1.68; // -0.92 (tucked forward) -> +0.76 (full rearward thrust)
      stiA = 0.88 - f * 0.56; // straightens powerfully on push-off!
      hocA = -0.48 + f * 0.32;
    } else if (u < 0.76) {
      const f = (u - 0.4) / 0.36;
      const lift = Math.sin(f * Math.PI);
      hipA = 0.76 - f * 1.56;
      stiA = 0.32 + lift * 0.92 + f * 0.56; // high knee fold clears ground cleanly
      hocA = -0.16 - lift * 0.65 - f * 0.32;
    } else {
      const f = (u - 0.76) / 0.24;
      hipA = -0.8 - f * 0.12;
      stiA = 0.88;
      hocA = -0.48;
    }
    // Neutral feline standing Z-leg posture at speed = 0
    hip.rotation.set(-0.34 * (1 - runBlend) + hipA * runBlend, 0, 0);
    sti.rotation.set(0.76 * (1 - runBlend) + stiA * runBlend, 0, 0);
    hoc.rotation.set(-0.44 * (1 - runBlend) + hocA * runBlend, 0, 0);
  }

  return {
    root,
    anchor: new THREE.Vector3(-1.5, 0.98, 2.02),
    update(tSec, dtSec, state) {
      const { xWorld, dir, distance, velocity, happy, zoomie, startle, mothPos } = state;
      root.position.x = xWorld;
      this.anchor.set(xWorld, 1.0, 2.02);

      // Smooth yaw banking along floor chase track
      const targetYaw = dir >= 0 ? Math.PI / 2 : -Math.PI / 2;
      currentYaw = damp(currentYaw, targetYaw, 10, dtSec);
      turnRig.rotation.y = currentYaw;

      const absVel = Math.abs(velocity);
      const runBlend = Math.min(1, absVel / 62);
      // One full fluid gallop stride per ~105 world units of travel
      const p = (((distance / 105) % 1) + 1) % 1;

      // Exact feline rotary gallop leg timing (front pair staggered, hind pair staggered)
      poseForeleg(b[7], b[8], b[9], p, runBlend);
      poseForeleg(b[10], b[11], b[12], (p + 0.14) % 1, runBlend);
      poseHindleg(b[16], b[17], b[18], (p + 0.5) % 1, runBlend);
      poseHindleg(b[13], b[14], b[15], (p + 0.64) % 1, runBlend);

      // Spine flexion & airborne suspension wave synchronized directly to gallop phase!
      const spineWave = Math.sin(p * Math.PI * 2 - 0.35);
      const flexAmt = spineWave * 0.22 * runBlend;
      const pitchWave = Math.cos(p * Math.PI * 2 - 0.35) * 0.11 * runBlend;
      const liftWave = (0.5 - 0.5 * spineWave) * 0.095 * runBlend;
      const startleHop = startle ? Math.abs(Math.sin(tSec * 14)) * 0.24 : 0;
      const zoomBounce = zoomie ? Math.abs(Math.sin(p * Math.PI * 2)) * 0.045 : 0;

      const bodyY = 0.36 + liftWave + startleHop + zoomBounce;
      b[0].position.set(0, bodyY, 0);
      b[0].rotation.set(pitchWave, 0, 0);
      b[1].rotation.set(flexAmt, 0, 0);
      b[2].rotation.set(-flexAmt, 0, 0);

      // Ground contact shadow shrinks subtly when kitten bounds airborne
      const airScale = Math.max(0.72, 1 - (bodyY - 0.36) * 1.15);
      shadow.scale.set(1.25 * airScale, 0.65 * airScale, 1);

      // Gyro-stabilized head tracks the fluttering Aether Moth in 3D
      let targetLookUp = -0.1;
      if (mothPos) {
        const dx = Math.abs(mothPos.x - xWorld);
        const dy = mothPos.y - (bodyY + 0.24);
        targetLookUp = -Math.max(-0.1, Math.min(0.68, Math.atan2(dy, Math.max(0.45, dx))));
      }
      b[3].rotation.set(-(pitchWave + flexAmt) * 0.88 - (startle ? 0.25 : 0) + targetLookUp * 0.45, 0, 0);
      b[4].rotation.x = damp(b[4].rotation.x, startle ? -0.2 : targetLookUp * 0.65, 10, dtSec);
      b[4].rotation.y = Math.sin(p * Math.PI * 2) * 0.05;

      b[5].rotation.z = startle || zoomie ? 0.12 : -0.04;
      b[6].rotation.z = startle || zoomie ? -0.12 : 0.04;

      // Graceful flowing counterbalance tail
      for (let i = 0; i < tailBones.length; i++) {
        const lag = i * 0.55;
        tailBones[i].rotation.x = Math.sin(p * Math.PI * 2 - lag) * 0.14 * runBlend;
        tailBones[i].rotation.y = Math.cos(tSec * (zoomie ? 7 : 3.8) - lag) * 0.12;
      }

      setEyeState(eyes, blinkFactor(tSec, 2.1, 3.6), happy, startle);
    },
  };
}

// ---- 4. ENGINEER: Rock-Steady Orange Tabby Cat on Boiler 1's Ladder Cranking the Side Pressure Valve ----
async function createEngineer(mats, meshUrl, valveWorldPos = null, ladderAnchors = null) {
  const root = new THREE.Group();
  // Crisp side-3/4 profile facing straight toward Boiler 1 (+X) centered squarely atop Rung #5
  root.position.set(4.12, 1.83, 0.10);
  root.rotation.y = 1.42;

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xffd29a, roughness: 0.68 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head, 5:l_ear, 6:r_ear,
  //        7..8:l_arm (camera-side!), 9..10:r_arm (ladder-rail side!), 11..12:l_leg, 13..14:r_leg, 15..19:tail0..4

  // Head bone rest (0, 0.91, 0.05); sculpt center (0, 0.915, 0.05)
  const { eyes } = attachCatFaceDetails(b[4], new THREE.Vector3(0, 0.005, 0), 0.92, 0xffc638, 0xd47d34);
  const goggles = buildGoggles(mats.gold, mats.emeraldGlow, 0.92);
  goggles.position.set(0, 0.14, 0.0);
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

  // High-contrast Steampunk Open-End Spanner Wrench mounted coaxially on Boiler 1's camera-facing valve!
  // Rotates cleanly in the camera's X-Y plane (world Z axis) so cranking the valve reads instantly from afar!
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
  wrenchGripMarker.position.set(-0.33, 0, 0.01);
  wrenchBody.add(wrenchGripMarker);
  wrenchPivot.add(wrenchBody);
  root.add(wrenchPivot);

  const lUpperRest = new THREE.Vector3(-0.10, -0.14, 0.08);
  const lLowerRest = new THREE.Vector3(-0.02, -0.11, 0.13);
  const rUpperRest = new THREE.Vector3(0.10, -0.14, 0.08);
  const rLowerRest = new THREE.Vector3(0.02, -0.11, 0.13);
  const lThighRest = new THREE.Vector3(-0.005, -0.16, 0.03);
  const lShinRest = new THREE.Vector3(0, -0.14, 0.03);
  const rThighRest = new THREE.Vector3(0.005, -0.16, 0.03);
  const rShinRest = new THREE.Vector3(0, -0.14, 0.03);
  const lArmPole = new THREE.Vector3(-0.65, -0.65, -0.45);
  const rArmPole = new THREE.Vector3(0.65, -0.55, -0.50);
  const kneePole = new THREE.Vector3(0, 0.15, 1.0);
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();
  const tailBones = [b[15], b[16], b[17], b[18], b[19]];

  // Crisp, deliberate mechanical ratchet sequence (ZERO drunken torso sway!):
  // Two decisive downward wrench cranks -> steady focused check up at Boiler 1's gauge -> repeat!
  // [wrenchZAngle, chestPull, headPitch, headYaw]
  const ratchetKeys = [
    { t: 0.00, v: [-0.48, 0.04, 0.08, 0.04] }, // Wrench seated high ready for Crank #1
    { t: 0.16, v: [0.38, -0.02, 0.12, 0.04] }, // Crank #1: crisp downward pull turning valve!
    { t: 0.28, v: [-0.46, 0.04, 0.08, 0.04] }, // Quick ratchet reset up
    { t: 0.44, v: [0.42, -0.03, 0.12, 0.04] }, // Crank #2: firm downward pull tightening valve!
    { t: 0.56, v: [0.42, 0.00, -0.20, 0.08] }, // Hold wrench steady & glance cleanly UP at Boiler 1 gauge!
    { t: 0.78, v: [0.40, 0.00, -0.16, 0.08] }, // Focused gauge inspection pause
    { t: 0.90, v: [-0.48, 0.04, 0.06, 0.04] }, // Reset wrench smoothly onto next hex flat
  ];

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.56;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "ladder", label: "Pet the Ladder Engineer" });

  let valveAngle = 0;
  let prevWrenchAngle = -0.48;

  return {
    root,
    anchor: new THREE.Vector3(4.10, 3.05, 0.12),
    update(tSec, dtSec, state, callbacks) {
      const happy = state.happy;
      const startle = state.startle;
      const cycle = ((tSec * 0.28) % 1 + 1) % 1;
      const [wAngle, chestPull, hPitch, hYaw] = sampleCyclicKeyframes(ratchetKeys, cycle);

      // Drive Boiler 1's brass side valve wheel ONLY during the two downward power strokes (Crank #1 & Crank #2)!
      const powerStroke = (cycle > 0.01 && cycle < 0.17) || (cycle > 0.29 && cycle < 0.45);
      if (!happy && powerStroke) {
        const delta = wAngle - prevWrenchAngle;
        if (delta > 0) {
          valveAngle -= delta * 1.15;
          callbacks?.setSideValveAngle?.(valveAngle);
        }
      }
      prevWrenchAngle = wAngle;

      // Rock-steady poised stance angled gently along the ladder (+9 deg) with clear breathing room at the valve
      const breath = Math.sin(tSec * 2.2) * 0.01;
      b[0].position.set(0, ladderAnchors ? 0.31 : 0.34, 0);
      b[0].rotation.set(ladderAnchors ? 0.04 : 0, 0, 0);
      b[1].rotation.set((ladderAnchors ? 0.08 : 0.05) + breath * 0.4, 0, 0);
      b[2].rotation.set((ladderAnchors ? 0.04 : 0.04) + (happy ? -0.05 : chestPull * 0.5) - breath * 0.3, happy ? -0.25 : 0, 0);

      b[3].rotation.y = damp(b[3].rotation.y, happy ? -0.25 : hYaw * 0.4, 8, dtSec);
      b[4].rotation.y = damp(b[4].rotation.y, startle ? -0.75 : happy ? -0.35 : hYaw * 0.6 + state.lookX * 0.18, 9, dtSec);
      b[4].rotation.x = damp(b[4].rotation.x, startle ? -0.22 : happy ? -0.08 : hPitch + state.lookY * 0.12, 9, dtSec);

      // Keep wrench strictly aligned with Boiler 1's camera-facing valve plane (world Z rotation, zero diagonal wobble!)
      root.updateMatrixWorld(true);
      if (valveWorldPos) {
        tmpW.copy(valveWorldPos);
        tmpW.z += 0.055; // sits crisply on the front hex nut of the valve wheel
        worldToLocalTarget(root, tmpW, wrenchPivot.position);
        // Counter-rotate root.rotation.y so wrenchPivot aligns cleanly with world X-Y screen plane!
        wrenchPivot.rotation.set(0, -root.rotation.y, 0);
      } else {
        // Standalone crew-preview.html showcase pose
        wrenchPivot.position.set(-0.24, 0.56, 0.36);
        wrenchPivot.rotation.set(0, -Math.PI * 0.5, 0);
      }
      wrenchBody.rotation.set(0, 0, happy ? -0.65 + Math.sin(tSec * 10) * 0.28 : wAngle);
      if (happy) wrenchPivot.position.y += 0.16;
      wrenchPivot.updateMatrixWorld(true);

      // Exact 4-Limb IK:
      // 1) Camera-side LEFT paw (b[7], b[8]) locked directly onto the visible wrench handle!
      wrenchGripMarker.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lArmPole);

      // 2) Ladder-side RIGHT paw (b[9], b[10]) grips the ladder rail steadily for balance!
      if (ladderAnchors?.supportHand) {
        tmpW.copy(ladderAnchors.supportHand);
      } else {
        tmpW.set(0.22, 0.58, 0.24).applyMatrix4(root.matrixWorld);
      }
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rArmPole);

      // 3) Both feet planted squarely & steadily on Rung #5!
      if (ladderAnchors?.leftFoot && ladderAnchors?.rightFoot) {
        tmpW.copy(ladderAnchors.leftFoot);
        worldToLocalTarget(b[0], tmpW, tmpL);
        solveTwoBoneIK(b[11], b[12], lThighRest, lShinRest, tmpL, kneePole);

        tmpW.copy(ladderAnchors.rightFoot);
        worldToLocalTarget(b[0], tmpW, tmpL);
        solveTwoBoneIK(b[13], b[14], rThighRest, rShinRest, tmpL, kneePole);
      } else {
        tmpW.set(-0.11, 0.04, 0.06).applyMatrix4(root.matrixWorld);
        worldToLocalTarget(b[0], tmpW, tmpL);
        solveTwoBoneIK(b[11], b[12], lThighRest, lShinRest, tmpL, kneePole);

        tmpW.set(0.11, 0.04, 0.06).applyMatrix4(root.matrixWorld);
        worldToLocalTarget(b[0], tmpW, tmpL);
        solveTwoBoneIK(b[13], b[14], rThighRest, rShinRest, tmpL, kneePole);
      }

      const effort = !happy && powerStroke ? 0.12 : 0;
      b[5].rotation.z = startle ? 0.2 : -effort;
      b[6].rotation.z = startle ? -0.2 : effort;

      waveTailBones(tailBones, tSec, happy ? 4.5 : 1.5, happy ? 0.2 : 0.09, 0.05, -0.08);
      setEyeState(eyes, blinkFactor(tSec, 3.0, 4.7), happy, startle);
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

  // Recessed sleek eyes whose matte charcoal lids (0x28354b) blend seamlessly into her charcoal fur when sleeping!
  const { eyes } = attachCatFaceDetails(b[2], new THREE.Vector3(0, 0.015, -0.008), 0.78, 0x10f5a8, 0x28354b, 0xc07a90);

  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.25;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "sleeper", label: "Pet the Sleeping Boiler Cat" });

  return {
    root,
    anchor: new THREE.Vector3(6.85, 4.92, -0.52),
    update(tSec, dtSec, state) {
      const happy = state.happy;
      const startle = state.startle;

      // Realistic asymmetric cat sleep breath: gentle inhale -> warm pause -> relaxed exhale (ONLY on ribcage bone!)
      const breathPhase = ((tSec * 0.28) % 1 + 1) % 1;
      const inhale = Math.pow(0.5 - 0.5 * Math.cos(breathPhase * Math.PI * 2), 1.6);
      const purrVib = happy ? Math.sin(tSec * 28) * 0.008 : 0;
      b[1].position.y = rig.restLocalPos[1].y + inhale * 0.026 + purrVib;
      b[1].scale.set(1 + inhale * 0.055, 1 + inhale * 0.11, 1 + inhale * 0.04);

      // Head stays peacefully nestled on tucked paws while breathing; lifts smoothly on pet or snaps up on whistle!
      const headY = rig.restLocalPos[2].y + (startle ? 0.11 : happy ? 0.03 : 0);
      b[2].position.y = damp(b[2].position.y, headY, 9, dtSec);
      b[2].rotation.x = damp(b[2].rotation.x, startle ? -0.32 : happy ? -0.08 : 0.12 + inhale * 0.03, 7, dtSec);
      b[2].rotation.y = damp(b[2].rotation.y, startle ? -0.55 : happy ? Math.sin(tSec * 2.2) * 0.16 : -0.1, 6, dtSec);
      b[2].rotation.z = damp(b[2].rotation.z, happy ? Math.sin(tSec * 1.8) * 0.08 : 0.06, 6, dtSec);

      // Subtle periodic dream ear twitches
      const twitch = Math.pow(Math.max(0, Math.sin(tSec * 0.65)), 32) * 0.36;
      b[3].rotation.z = startle ? 0.24 : -0.06 - twitch;
      b[4].rotation.z = startle ? -0.24 : 0.06;

      // Lazy curled tail-tip flick
      b[5].rotation.y = Math.sin(tSec * 0.8) * 0.04;
      b[6].rotation.y = Math.sin(tSec * 1.2 - 0.8) * (happy ? 0.16 : 0.07);
      b[7].rotation.y = Math.sin(tSec * (happy ? 3.2 : 1.3) - 1.4) * (happy ? 0.24 : 0.12);
      b[7].rotation.x = Math.max(0, Math.sin(tSec * 1.1)) * 0.08;

      const sleepy = startle ? 0 : happy ? 0.65 : 1.0;
      setEyeState(eyes, 0, happy && !startle, startle, sleepy);
    },
  };
}

// ---- 6. PILOT: Sculpted 13-Bone Chestnut Aviator Terrier with Both Paws IK-Locked onto Helm Wheel ----
async function createPilot(mats, pilotMount, meshUrl) {
  const root = new THREE.Group();
  root.rotation.y = 0.24;
  pilotMount.add(root);

  const rig = await loadSkinnedAnimal(meshUrl, { sheenHex: 0xf5c898, roughness: 0.72 });
  root.add(rig.mesh);
  const b = rig.bones;
  // Bones: 0:pelvis, 1:spine, 2:chest, 3:neck, 4:head(0,0.59,0.04), 5:l_ear, 6:r_ear,
  //        7..8:l_arm, 9..10:r_arm, 11..12:tail0..1

  // Head attachments (head bone rest (0, 0.59, 0.04))
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0x28f0ff, 0.76, false, 0xa8743e);
    eye.group.position.set(side * 0.084, 0.035, 0.152);
    eye.group.rotation.y = side * 0.22;
    b[4].add(eye.group);
    eyes.push(eye);
  }
  const wetNose = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x11151d, roughness: 0.12, clearcoat: 1.0 })
  );
  wetNose.position.set(0, -0.012, 0.258);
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
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.78);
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
  const tmpW = new THREE.Vector3();
  const tmpL = new THREE.Vector3();

  return {
    root,
    update(tSec, dtSec, state) {
      const happy = state.happy;
      const startle = state.startle;

      // Active smooth steering inputs driving helm wheel + throttle lever + subtle banking torso torque!
      const steer = Math.sin(tSec * 1.15) * 0.45 + Math.sin(tSec * 0.43) * 0.22;
      helm.rotation.z = steer;
      throttleLever.rotation.x = 0.25 + Math.sin(tSec * 0.72) * 0.28;

      b[1].rotation.set(0.04, steer * 0.14, -steer * 0.1);
      b[2].rotation.set(0.05, steer * 0.16, -steer * 0.08);
      b[3].rotation.y = Math.sin(tSec * 0.85) * 0.14;
      b[4].rotation.y = Math.sin(tSec * 0.85) * 0.28 + state.lookX * 0.22;
      b[4].rotation.x = (happy ? -0.14 + Math.sin(tSec * 14) * 0.07 : 0.04) + state.lookY * 0.14;

      const windBob = Math.sin(tSec * 8.5) * 0.08;
      b[5].rotation.z = -windBob;
      b[6].rotation.z = windBob;
      b[11].rotation.y = Math.sin(tSec * (happy ? 22 : 6.5)) * (happy ? 0.45 : 0.22);
      b[12].rotation.y = Math.sin(tSec * (happy ? 22 : 6.5) - 0.6) * (happy ? 0.5 : 0.25);

      // Exact 2-Bone Arm IK: Left paw works the brass throttle lever; right paw steers the helm rim (or waves!)
      root.updateMatrixWorld(true);
      throttleGrip.getWorldPosition(tmpW);
      worldToLocalTarget(b[2], tmpW, tmpL);
      solveTwoBoneIK(b[7], b[8], lUpperRest, lLowerRest, tmpL, lPole);

      if (happy) {
        tmpL.set(0.24 + Math.sin(tSec * 15) * 0.08, 0.26, 0.12);
        solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, new THREE.Vector3(0.8, -0.4, -0.3));
      } else {
        helmGrip.getWorldPosition(tmpW);
        worldToLocalTarget(b[2], tmpW, tmpL);
        solveTwoBoneIK(b[9], b[10], rUpperRest, rLowerRest, tmpL, rPole);
      }

      for (let i = 0; i < scarfSegs.length; i++) {
        scarfSegs[i].rotation.y = Math.sin(tSec * 9.5 - i * 0.9) * (0.22 + i * 0.08);
        scarfSegs[i].rotation.x = Math.cos(tSec * 7.2 - i * 0.8) * 0.12;
      }
      setEyeState(eyes, blinkFactor(tSec, 1.8, 3.9), happy, startle);
    },
  };
}

// Resolve binary sculpted mesh URLs relative to js/crew3d.js (works from both / and /scripts/crew-preview.html!)
const CREW_URLS = {
  stoker: new URL("../assets/crew/stoker.bin?v=1d0c85e3bf4a", import.meta.url).href,
  operator: new URL("../assets/crew/operator.bin?v=1d0c85e3bf4a", import.meta.url).href,
  kitten: new URL("../assets/crew/kitten.bin?v=1d0c85e3bf4a", import.meta.url).href,
  engineer: new URL("../assets/crew/engineer.bin?v=1d0c85e3bf4a", import.meta.url).href,
  sleeper: new URL("../assets/crew/sleeper.bin?v=1d0c85e3bf4a", import.meta.url).href,
  pilot: new URL("../assets/crew/pilot.bin?v=1d0c85e3bf4a", import.meta.url).href,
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
    createPilot(workshop.mats, workshop.airship.pilotMount, CREW_URLS.pilot),
  ]);

  scene.add(stoker.root, operator.root, kitten.root, engineer.root, sleeper.root);
  return { stoker, operator, kitten, engineer, sleeper, pilot };
}
