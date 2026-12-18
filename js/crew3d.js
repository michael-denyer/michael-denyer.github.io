import * as THREE from "../vendor/three-bundle.min.js?v=03af6521d724";
import { createFurTexture } from "./textures.js?v=03af6521d724";
import { blinkFactor, damp, morsePress } from "./crew-animation.js?v=03af6521d724";

function tagInteractive(root, info) {
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.interactive = info;
  });
}

function makeFurMaterial(style, roughness = 0.72) {
  const fur = createFurTexture(style);
  return new THREE.MeshPhysicalMaterial({
    map: fur.map,
    bumpMap: fur.bumpMap,
    bumpScale: 0.022,
    roughness,
    metalness: 0.02,
    sheen: 0.72,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(fur.sheenHex),
  });
}

// Add 3 sculpted rounded toe digits + subtle toe crease shadows to any paw mesh
function addPawToes(parent, pawMat, radius, px, py, pz) {
  const toeGeo = new THREE.SphereGeometry(radius * 0.44, 8, 6);
  for (let i = -1; i <= 1; i++) {
    const toe = new THREE.Mesh(toeGeo, pawMat);
    toe.scale.set(0.85, 0.74, 1.28);
    toe.position.set(
      px + i * radius * 0.56,
      py - radius * 0.14,
      pz + radius * (i === 0 ? 1.05 : 0.88)
    );
    parent.add(toe);
  }
}

// Expressive stylized eye: dark lash/eyeliner rim, deep iris limbal ring, crisp vertical/round pupil,
// glossy convex cornea lens, dual specular catchlights, and correctly oriented upper/lower eyelids.
function makeEye(irisHex, scale = 1, verticalPupil = true) {
  const group = new THREE.Group();
  const r = 0.074 * scale;

  const sclera = new THREE.Mesh(
    new THREE.SphereGeometry(r, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.12, metalness: 0.04 })
  );
  group.add(sclera);

  // Soft outer iris limbal ring giving subtle depth around the glowing colored iris (no heavy side rings)
  const limbal = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.8, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.14 })
  );
  limbal.scale.set(0.96, 0.99, 0.36);
  limbal.position.z = r * 0.71;
  group.add(limbal);

  // Iris sits proudly on the front corneal dome (z front = 1.05 * r > sclera 1.0 * r!)
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.76, 16, 12),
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
  pupil.scale.set(verticalPupil ? 0.54 : 0.84, 0.92, 0.25);
  pupil.position.z = r * 0.97;
  group.add(pupil);

  // Glossy wet corneal dome over the eye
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

  // Dual Pixar-style specular catchlights for unmistakable life & charm
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const glintBig = new THREE.Mesh(new THREE.SphereGeometry(r * 0.19, 8, 8), glintMat);
  glintBig.position.set(r * 0.25, r * 0.27, r * 1.08);
  group.add(glintBig);
  const glintSmall = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 6, 6), glintMat);
  glintSmall.position.set(-r * 0.2, -r * 0.18, r * 1.06);
  group.add(glintSmall);

  // Upper & lower matte fur eyelids outside the corneal dome (r * 1.14) with curved sleeping-lash crease
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.88, metalness: 0.0 });
  const upperLid = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lidMat
  );
  // Subtle dark curved eyelash seam along the front lower lid edge so closed sleeping eyes read clearly
  const lashRim = new THREE.Mesh(
    new THREE.TorusGeometry(r * 1.13, r * 0.048, 6, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.65 })
  );
  lashRim.rotation.x = Math.PI / 2;
  lashRim.position.y = -r * 0.21;
  upperLid.add(lashRim);
  upperLid.rotation.x = -Math.PI * 0.56; // tucked completely behind eye when open
  group.add(upperLid);

  const lowerLid = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.13, 14, 10, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54),
    lidMat
  );
  lowerLid.rotation.x = Math.PI * 0.56; // tucked completely behind/below eye when open
  group.add(lowerLid);

  return { group, upperLid, lowerLid, lidMat, glints: [glintBig, glintSmall, cornea] };
}

function setEyeState(eyes, blink, happy, startle, sleepy = 0) {
  for (const eye of eyes) {
    const closeAmt = Math.min(1, Math.max(blink, sleepy));
    const showShine = startle || (!happy && closeAmt < 0.72);
    if (eye.glints) {
      for (const g of eye.glints) g.visible = showShine;
    }
    if (happy) {
      // Adorable joyful squint (lower cheek pushes up, upper lid curves softly)
      eye.upperLid.rotation.x = -0.32;
      eye.lowerLid.rotation.x = 0.22;
    } else if (startle) {
      // Wide-eyed alert
      eye.upperLid.rotation.x = -Math.PI * 0.62;
      eye.lowerLid.rotation.x = Math.PI * 0.62;
    } else {
      // Wide open at closeAmt=0; seals completely shut with zero iris or glint peek at closeAmt=1
      eye.upperLid.rotation.x = -Math.PI * 0.56 + closeAmt * (Math.PI * 0.56 + 0.18);
      eye.lowerLid.rotation.x = Math.PI * 0.56 - closeAmt * (Math.PI * 0.56 + 0.14);
    }
  }
}

function buildTail(furMat, tipMat, segments = 5, baseRadius = 0.052, segLen = 0.13) {
  const joints = [];
  let parent = new THREE.Group();
  const root = parent;

  for (let i = 0; i < segments; i++) {
    const pivot = new THREE.Group();
    if (i > 0) pivot.position.y = segLen;
    const r0 = baseRadius * (1 - (i / segments) * 0.36);
    const r1 = baseRadius * (1 - ((i + 1) / segments) * 0.42);
    const seg = new THREE.Mesh(
      new THREE.CapsuleGeometry((r0 + r1) * 0.5, segLen * 0.76, 6, 10),
      i === segments - 1 && tipMat ? tipMat : furMat
    );
    seg.position.y = segLen * 0.5;
    seg.castShadow = true;
    pivot.add(seg);
    parent.add(pivot);
    joints.push(pivot);
    parent = pivot;
  }

  return { root, joints };
}

function animateTail(joints, tSec, freq, ampZ, ampX, baseCurve = 0.22) {
  for (let i = 0; i < joints.length; i++) {
    const lag = i * 0.65;
    const weight = 0.6 + i * 0.24;
    joints[i].rotation.z = baseCurve * (i === 0 ? 1 : 0.4) + Math.sin(tSec * freq - lag) * ampZ * weight;
    joints[i].rotation.x = Math.cos(tSec * freq * 0.72 - lag) * ampX * weight;
  }
}

function buildLimb(furMat, pawMat, upperLen, lowerLen, radius) {
  const hip = new THREE.Group();
  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(radius, upperLen, 6, 10), furMat);
  upper.position.y = -upperLen * 0.5;
  upper.castShadow = true;
  hip.add(upper);

  const knee = new THREE.Group();
  knee.position.y = -upperLen;
  const lower = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.84, lowerLen, 6, 10), furMat);
  lower.position.y = -lowerLen * 0.5;
  lower.castShadow = true;
  knee.add(lower);

  const paw = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.08, 12, 10), pawMat ?? furMat);
  paw.scale.set(1.04, 0.72, 1.22);
  paw.position.set(0, -lowerLen - radius * 0.2, radius * 0.34);
  paw.castShadow = true;
  knee.add(paw);
  addPawToes(knee, pawMat ?? furMat, radius * 0.96, 0, -lowerLen - radius * 0.2, radius * 0.34);

  hip.add(knee);
  return { hip, knee, paw };
}

// Biomechanical 3-segment feline hindleg: Thigh -> Stifle (knee) -> Shin -> Hock (ankle) -> Paw
function buildFelineHindLeg(furMat, pawMat, scale = 1) {
  const hip = new THREE.Group();
  const r = 0.056 * scale;
  const thighLen = 0.145 * scale;
  const shinLen = 0.145 * scale;
  const metaLen = 0.105 * scale;

  // Muscular rounded feline haunch/thigh
  const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(r * 1.18, thighLen * 0.8, 8, 12), furMat);
  thigh.scale.set(0.86, 1.0, 1.18);
  thigh.position.y = -thighLen * 0.5;
  thigh.castShadow = true;
  hip.add(thigh);

  const stifle = new THREE.Group();
  stifle.position.y = -thighLen;
  const shin = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.78, shinLen * 0.82, 6, 10), furMat);
  shin.position.y = -shinLen * 0.5;
  shin.castShadow = true;
  stifle.add(shin);

  const hock = new THREE.Group();
  hock.position.y = -shinLen;
  const meta = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.62, metaLen * 0.78, 6, 10), pawMat);
  meta.position.y = -metaLen * 0.5;
  meta.castShadow = true;
  hock.add(meta);

  const paw = new THREE.Mesh(new THREE.SphereGeometry(r * 0.85, 10, 8), pawMat);
  paw.scale.set(0.95, 0.64, 1.25);
  paw.position.set(0, -metaLen, r * 0.4);
  paw.castShadow = true;
  hock.add(paw);
  addPawToes(hock, pawMat, r * 0.78, 0, -metaLen, r * 0.4);

  stifle.add(hock);
  hip.add(stifle);
  return { hip, stifle, hock, paw };
}

// Biomechanical 3-joint feline foreleg: Shoulder -> Upper Arm -> Elbow -> Forearm -> Wrist -> Paw
function buildFelineForeLeg(furMat, pawMat, scale = 1) {
  const shoulder = new THREE.Group();
  const r = 0.048 * scale;
  const upperLen = 0.145 * scale;
  const lowerLen = 0.155 * scale;

  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(r * 1.05, upperLen * 0.82, 6, 10), furMat);
  upper.position.y = -upperLen * 0.5;
  upper.castShadow = true;
  shoulder.add(upper);

  const elbow = new THREE.Group();
  elbow.position.y = -upperLen;
  const lower = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.8, lowerLen * 0.84, 6, 10), pawMat);
  lower.position.y = -lowerLen * 0.5;
  lower.castShadow = true;
  elbow.add(lower);

  const wrist = new THREE.Group();
  wrist.position.y = -lowerLen;
  const paw = new THREE.Mesh(new THREE.SphereGeometry(r * 0.92, 10, 8), pawMat);
  paw.scale.set(0.96, 0.65, 1.24);
  paw.position.set(0, -r * 0.25, r * 0.42);
  paw.castShadow = true;
  wrist.add(paw);
  addPawToes(wrist, pawMat, r * 0.84, 0, -r * 0.25, r * 0.42);

  elbow.add(wrist);
  shoulder.add(elbow);
  return { shoulder, elbow, wrist, paw };
}

function buildCatHead(furMat, muzzleMat, innerEarMat, irisHex, lidHex, scale = 1) {
  const head = new THREE.Group();

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.255 * scale, 22, 18), furMat);
  skull.scale.set(1.08, 0.94, 1.0);
  skull.castShadow = true;
  head.add(skull);

  // Fluffy sculpted cheek ruff fur tufts fanning naturally from both sides of the face
  for (const side of [-1, 1]) {
    for (let t = 0; t < 2; t++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.052 * scale, 0.13 * scale, 7), t === 0 ? furMat : muzzleMat);
      tuft.position.set(side * (0.245 - t * 0.015) * scale, (-0.045 - t * 0.048) * scale, (0.04 + t * 0.02) * scale);
      tuft.rotation.z = -side * (1.28 + t * 0.24);
      tuft.rotation.y = -side * 0.25;
      head.add(tuft);
    }
  }

  // Sculpted nasal bridge tapering between eyes down into muzzle pads
  const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.048 * scale, 0.08 * scale, 6, 10), furMat);
  bridge.position.set(0, 0.015 * scale, 0.205 * scale);
  bridge.rotation.x = 0.28;
  head.add(bridge);

  const freckleMat = new THREE.MeshStandardMaterial({ color: 0x8a787e, roughness: 0.65 });
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.108 * scale, 14, 12), muzzleMat);
    cheek.position.set(side * 0.08 * scale, -0.065 * scale, 0.192 * scale);
    cheek.scale.set(1.12, 0.86, 0.92);
    head.add(cheek);

    // Subtle flush whisker-pad dimple freckles seated tightly on cheek curvature
    for (const [fx, fy, fz] of [[0.088, -0.058, 0.278], [0.112, -0.072, 0.268], [0.082, -0.08, 0.276]]) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0052 * scale, 5, 5), freckleMat);
      dot.position.set(side * fx * scale, fy * scale, fz * scale);
      head.add(dot);
    }
  }
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.072 * scale, 12, 10), muzzleMat);
  chin.position.set(0, -0.115 * scale, 0.184 * scale);
  head.add(chin);

  // Glossy wet heart-shaped cat nose + philtrum & curved smile accent
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: 0xe88ca5,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036 * scale, 12, 10), noseMat);
  nose.scale.set(1.24, 0.78, 0.86);
  nose.position.set(0, -0.028 * scale, 0.264 * scale);
  head.add(nose);
  const philtrum = new THREE.Mesh(new THREE.CylinderGeometry(0.005 * scale, 0.005 * scale, 0.04 * scale, 5), freckleMat);
  philtrum.position.set(0, -0.064 * scale, 0.272 * scale);
  head.add(philtrum);

  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(irisHex, scale * 1.02, true);
    eye.lidMat.color.setHex(lidHex);
    eye.group.position.set(side * 0.104 * scale, 0.042 * scale, 0.184 * scale);
    eye.group.rotation.y = side * 0.22;
    head.add(eye.group);
    eyes.push(eye);
  }

  const ears = [];
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.15 * scale, 0.185 * scale, 0.01 * scale);
    earPivot.rotation.z = -side * 0.24;

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.095 * scale, 0.225 * scale, 10), furMat);
    outer.scale.set(1.0, 1.0, 0.56);
    outer.position.y = 0.092 * scale;
    outer.castShadow = true;
    earPivot.add(outer);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.056 * scale, 0.15 * scale, 8), innerEarMat);
    inner.scale.set(1.0, 1.0, 0.4);
    inner.position.set(0, 0.082 * scale, 0.026 * scale);
    earPivot.add(inner);

    // Fuzzy cream inner-ear hair tuft + dainty lynx ear-tip tuft
    const earTuft = new THREE.Mesh(new THREE.ConeGeometry(0.028 * scale, 0.075 * scale, 6), muzzleMat);
    earTuft.position.set(-side * 0.02 * scale, 0.055 * scale, 0.036 * scale);
    earTuft.rotation.z = -side * 0.55;
    earPivot.add(earTuft);

    const tipTuft = new THREE.Mesh(new THREE.ConeGeometry(0.015 * scale, 0.05 * scale, 5), furMat);
    tipTuft.position.set(0, 0.215 * scale, 0);
    earPivot.add(tipTuft);

    head.add(earPivot);
    ears.push(earPivot);
  }

  // Gently arched curved 3D whiskers + delicate eyebrow vibrissae
  const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.72 });
  for (const side of [-1, 1]) {
    for (let w = -1; w <= 1; w++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.095 * scale, (-0.055 + w * 0.018) * scale, 0.255 * scale),
        new THREE.Vector3(side * 0.205 * scale, (-0.052 + w * 0.032) * scale, 0.228 * scale),
        new THREE.Vector3(side * 0.305 * scale, (-0.072 + w * 0.044) * scale, 0.175 * scale),
      ]);
      const whisker = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.0032 * scale, 4, false), whiskerMat);
      head.add(whisker);
    }
    const browWhisker = new THREE.Mesh(new THREE.CylinderGeometry(0.0022 * scale, 0.001 * scale, 0.11 * scale, 4), whiskerMat);
    browWhisker.position.set(side * 0.115 * scale, 0.145 * scale, 0.215 * scale);
    browWhisker.rotation.set(-0.35, 0, -side * 0.42);
    head.add(browWhisker);
  }

  return { head, eyes, ears };
}

function buildGoggles(goldMat, lensMat, scale = 1) {
  const g = new THREE.Group();
  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(0.242 * scale, 0.022 * scale, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.65 })
  );
  strap.rotation.x = Math.PI / 2;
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
    // Deep cylindrical brass goggle cup + bezel rim + convex optical lens cover + side leather strap buckle
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.074 * scale, 0.078 * scale, 0.045 * scale, 16, 1, true), goldMat);
    cup.rotation.x = Math.PI / 2;
    cup.rotation.z = -side * 0.18;
    cup.position.set(side * 0.094 * scale, 0, 0.214 * scale);
    g.add(cup);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.072 * scale, 0.017 * scale, 10, 20), goldMat);
    rim.position.set(side * 0.094 * scale, 0, 0.232 * scale);
    rim.rotation.y = side * 0.18;
    g.add(rim);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.06 * scale, 16), lensMat);
    lens.position.set(side * 0.094 * scale, 0, 0.234 * scale);
    lens.rotation.y = side * 0.18;
    g.add(lens);

    const glassDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.062 * scale, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      glassDomeMat
    );
    glassDome.scale.set(1, 1, 0.55);
    glassDome.rotation.x = Math.PI / 2;
    glassDome.rotation.z = -side * 0.18;
    glassDome.position.set(side * 0.094 * scale, 0, 0.232 * scale);
    g.add(glassDome);

    const sideBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.02 * scale, 0.042 * scale, 0.042 * scale), goldMat);
    sideBuckle.position.set(side * 0.242 * scale, 0, 0.06 * scale);
    g.add(sideBuckle);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.064 * scale, 0.022 * scale, 0.022 * scale), goldMat);
  bridge.position.set(0, 0, 0.242 * scale);
  g.add(bridge);
  const bridgePin = new THREE.Mesh(new THREE.SphereGeometry(0.014 * scale, 6, 6), goldMat);
  bridgePin.position.set(0, 0, 0.255 * scale);
  g.add(bridgePin);
  return g;
}

function buildSeatedTorso(furMat, chestMat, height = 0.56, radius = 0.23) {
  const pts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(radius * 1.12, height * 0.12),
    new THREE.Vector2(radius * 1.05, height * 0.36),
    new THREE.Vector2(radius * 0.86, height * 0.7),
    new THREE.Vector2(radius * 0.6, height * 0.94),
    new THREE.Vector2(0.01, height),
  ];
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), furMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  if (chestMat) {
    const bib = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.72, 14, 12), chestMat);
    bib.scale.set(0.85, 1.15, 0.55);
    bib.position.set(0, height * 0.62, radius * 0.52);
    group.add(bib);
  }
  return group;
}

// ---- 1. STOKER: English Bulldog with Flat Cap, Artisan Apron & Coal Shovel ----
function createStoker(mats) {
  const root = new THREE.Group();
  // Positioned cleanly between Firebox No. 1 (left) and the Riveted Coal Bin (right)
  root.position.set(-6.02, 0, 0.52);
  root.rotation.y = -0.18; // faces forward-left so his face & swing from bin -> furnace stay crystal clear!

  const furMat = makeFurMaterial("bulldog", 0.72);
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.74 });
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x162234, roughness: 0.55, metalness: 0.2 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1d2a3d, roughness: 0.65 });
  const darkNoseMat = new THREE.MeshStandardMaterial({ color: 0x12161e, roughness: 0.32 });

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.38;
  root.add(pelvis);

  const leftLeg = buildLimb(furMat, creamMat, 0.18, 0.16, 0.088);
  leftLeg.hip.position.set(-0.16, 0.02, 0.02);
  const rightLeg = buildLimb(furMat, creamMat, 0.18, 0.16, 0.088);
  rightLeg.hip.position.set(0.16, 0.02, 0.02);
  pelvis.add(leftLeg.hip, rightLeg.hip);

  const spine = new THREE.Group();
  pelvis.add(spine);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.36, 10, 18), furMat);
  torso.position.y = 0.34;
  torso.scale.set(1.12, 1.0, 0.96);
  torso.castShadow = true;
  spine.add(torso);

  const chestBlaze = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), creamMat);
  chestBlaze.scale.set(0.95, 1.18, 0.55);
  chestBlaze.position.set(0, 0.38, 0.19);
  spine.add(chestBlaze);

  const apron = new THREE.Mesh(
    new THREE.CylinderGeometry(0.295, 0.32, 0.52, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    apronMat
  );
  apron.position.set(0, 0.24, 0.03);
  spine.add(apron);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.025, 8, 22), mats.goldDark);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.25;
  spine.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.05), mats.gold);
  buckle.position.set(0, 0.25, 0.31);
  spine.add(buckle);

  // Apron chest pocket + folded crimson shop rag + shoulder strap brass rings
  const apronPocket = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.03), mats.obsidianDark);
  apronPocket.position.set(0.12, 0.37, 0.285);
  apronPocket.rotation.y = 0.38;
  spine.add(apronPocket);
  const shopRag = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.08, 0.024),
    new THREE.MeshStandardMaterial({ color: 0xc93b4b, roughness: 0.72 })
  );
  shopRag.position.set(0.14, 0.43, 0.292);
  shopRag.rotation.set(0.15, 0.38, -0.25);
  spine.add(shopRag);
  for (const sx of [-0.12, 0.12]) {
    const strapRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 6, 10), mats.gold);
    strapRing.position.set(sx, 0.49, 0.255);
    spine.add(strapRing);
    // Leather apron shoulder straps climbing cleanly over the bulldog's broad chest
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.02), mats.obsidianDark);
    strap.position.set(sx * 1.15, 0.58, 0.21);
    strap.rotation.set(-0.32, 0, sx > 0 ? -0.18 : 0.18);
    spine.add(strap);
  }
  // Brass-studded leather bulldog collar & round gold workshop ID tag
  const dogCollar = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.026, 8, 22), mats.obsidianDark);
  dogCollar.rotation.x = Math.PI / 2;
  dogCollar.position.set(0, 0.61, 0.06);
  spine.add(dogCollar);
  const dogTag = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 12), mats.gold);
  dogTag.rotation.x = Math.PI / 2;
  dogTag.position.set(0, 0.56, 0.305);
  spine.add(dogTag);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.28);
  const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.1, 6, 8), furMat);
  tailMesh.rotation.x = -0.8;
  tailMesh.position.set(0, 0.04, -0.05);
  tailPivot.add(tailMesh);
  spine.add(tailPivot);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0.09);
  spine.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), furMat);
  skull.scale.set(1.16, 0.96, 1.04);
  skull.castShadow = true;
  headPivot.add(skull);

  for (const side of [-1, 1]) {
    const jowl = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), creamMat);
    jowl.position.set(side * 0.115, -0.085, 0.21);
    jowl.scale.set(1.05, 1.15, 0.95);
    headPivot.add(jowl);
  }
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), creamMat);
  snout.position.set(0, -0.02, 0.235);
  snout.scale.set(1.25, 0.78, 0.85);
  headPivot.add(snout);

  // Iconic English Bulldog wrinkled nose-rope roll & wet glossy nose with nostrils
  const noseRope = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.14, 6, 10), furMat);
  noseRope.rotation.z = Math.PI / 2;
  noseRope.position.set(0, 0.052, 0.275);
  headPivot.add(noseRope);
  const browCrease = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.09, 5, 8), furMat);
  browCrease.rotation.z = Math.PI / 2;
  browCrease.position.set(0, 0.115, 0.255);
  headPivot.add(browCrease);

  const wetNoseMat = new THREE.MeshPhysicalMaterial({
    color: 0x11151e,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), wetNoseMat);
  nose.scale.set(1.32, 0.82, 0.9);
  nose.position.set(0, 0.008, 0.315);
  headPivot.add(nose);
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), darkNoseMat);
    nostril.position.set(side * 0.028, 0.012, 0.355);
    headPivot.add(nostril);
    // Subtle bulldog muzzle whisker spots
    for (const [fx, fy] of [[0.11, -0.045], [0.14, -0.068]]) {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.01, 5, 5), darkNoseMat);
      spot.position.set(side * fx, fy, 0.295);
      headPivot.add(spot);
    }
  }

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.11, 0.14);
  const lowerJaw = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), creamMat);
  lowerJaw.scale.set(1.15, 0.55, 1.0);
  lowerJaw.position.set(0, -0.02, 0.09);
  jawPivot.add(lowerJaw);

  // Cute tiny bulldog underbite tusks!
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  for (const sx of [-0.058, 0.058]) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 6), toothMat);
    fang.position.set(sx, 0.025, 0.16);
    jawPivot.add(fang);
  }
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xe66a85, roughness: 0.4 })
  );
  tongue.scale.set(0.95, 0.35, 1.2);
  tongue.position.set(0, 0.005, 0.11);
  jawPivot.add(tongue);
  headPivot.add(jawPivot);

  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0xffb442, 0.96, false);
    eye.lidMat.color.setHex(0x8a5832);
    eye.group.position.set(side * 0.122, 0.075, 0.212);
    eye.group.rotation.y = side * 0.22;
    headPivot.add(eye.group);
    eyes.push(eye);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.085, 6, 8), furMat);
    brow.rotation.z = Math.PI / 2 - side * 0.16;
    brow.position.set(side * 0.122, 0.155, 0.225);
    headPivot.add(brow);
  }

  const ears = [];
  for (const side of [-1, 1]) {
    const earP = new THREE.Group();
    earP.position.set(side * 0.24, 0.16, 0.02);
    const earMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.11, 6, 10), furMat);
    earMesh.rotation.z = side * 0.45;
    earMesh.position.set(side * 0.03, -0.05, 0.02);
    earP.add(earMesh);
    headPivot.add(earP);
    ears.push(earP);
  }

  const cap = new THREE.Group();
  cap.position.set(0, 0.22, 0.02);
  cap.rotation.x = -0.1;
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
  crown.scale.set(1.12, 0.52, 1.18);
  cap.add(crown);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.03, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9), mats.obsidianDark);
  brim.position.set(0, -0.01, 0.12);
  cap.add(brim);
  const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), mats.gold);
  capButton.position.y = 0.14;
  cap.add(capButton);
  headPivot.add(cap);

  const leftArm = buildLimb(furMat, creamMat, 0.22, 0.2, 0.075);
  leftArm.hip.position.set(-0.28, 0.56, 0.08);
  const rightArm = buildLimb(furMat, creamMat, 0.22, 0.2, 0.075);
  rightArm.hip.position.set(0.28, 0.56, 0.08);
  spine.add(leftArm.hip, rightArm.hip);

  const shovelGroup = new THREE.Group();
  shovelGroup.position.set(0, 0.34, 0.38);
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.96, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.7 })
  );
  handle.rotation.x = Math.PI / 2;
  shovelGroup.add(handle);

  const dGrip = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 8, 14), mats.gold);
  dGrip.position.set(0, 0, -0.5);
  shovelGroup.add(dGrip);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.34), mats.slateTrim);
  blade.position.set(0, -0.01, 0.54);
  shovelGroup.add(blade);
  // Brass socket ferrule, center reinforcement spine & raised scoop side rims
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.14, 10), mats.goldDark);
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.set(0, 0, 0.36);
  shovelGroup.add(ferrule);
  for (const sx of [-0.145, 0.145]) {
    const sideRim = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.068, 0.34), mats.slateTrim);
    sideRim.position.set(sx, 0.012, 0.54);
    shovelGroup.add(sideRim);
  }
  const bladeRim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), mats.gold);
  bladeRim.position.set(0, -0.01, 0.7);
  shovelGroup.add(bladeRim);

  const coalScoop = new THREE.Group();
  coalScoop.position.set(0, 0.055, 0.54);
  const hotCoalMat = new THREE.MeshStandardMaterial({
    color: 0x201510,
    emissive: 0xff6a14,
    emissiveIntensity: 1.9,
    roughness: 0.5,
  });
  for (const [cx, cz, r] of [[-0.07, 0.03, 0.06], [0.06, -0.02, 0.065], [0, 0.07, 0.055]]) {
    const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), hotCoalMat);
    lump.position.set(cx, 0, cz);
    coalScoop.add(lump);
  }
  shovelGroup.add(coalScoop);
  spine.add(shovelGroup);

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.45, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.75;
  root.add(hit);
  tagInteractive(root, { act: "woof", id: "stoker", label: "Pet the Bulldog Stoker" });

  let tippedThisCycle = false;

  return {
    root,
    anchor: new THREE.Vector3(-6.02, 1.58, 0.52),
    update(tSec, dtSec, state, callbacks) {
      const woofing = state.woof;
      const startle = state.startle;
      const blink = blinkFactor(tSec, 0.6, 4.1);

      if (woofing) {
        const bark = Math.max(0, Math.sin(tSec * 16));
        pelvis.position.y = damp(pelvis.position.y, 0.41 + bark * 0.04, 12, dtSec);
        spine.rotation.x = damp(spine.rotation.x, -0.12 - bark * 0.08, 12, dtSec);
        spine.rotation.y = damp(spine.rotation.y, 0.25, 10, dtSec);
        headPivot.rotation.x = damp(headPivot.rotation.x, -0.22 - bark * 0.16, 16, dtSec);
        headPivot.rotation.y = damp(headPivot.rotation.y, 0.22, 10, dtSec);
        jawPivot.rotation.x = bark * 0.52;
        tailPivot.rotation.y = Math.sin(tSec * 30) * 0.65;
        shovelGroup.position.set(0, 0.28, 0.36);
        shovelGroup.rotation.set(0.32, 0, 0);
        leftArm.hip.rotation.set(-0.78, 0.38, 0.22);
        leftArm.knee.rotation.x = -0.5;
        rightArm.hip.rotation.set(-0.78, -0.38, -0.22);
        rightArm.knee.rotation.x = -0.5;
        coalScoop.visible = false;
        setEyeState(eyes, blink, true, false);
        return;
      }

      const cycle = ((tSec * 0.36) % 1 + 1) % 1;
      if (cycle < 0.2) tippedThisCycle = false;

      let crouch;
      let leanX;
      let twistY;
      let shovelY;
      let shovelZ;
      let shovelPitch;
      let shovelRoll = 0;
      let showCoal = false;

      if (cycle < 0.22) {
        // Phase 1: Turn right over the bunker rim & dip blade into the top of the coal mound (Y ~ 0.40 > rim 0.24)
        const u = cycle / 0.22;
        const s = u * u * (3 - 2 * u);
        crouch = s * 0.03;
        leanX = 0.04 + s * 0.12;
        twistY = 0.35 + s * 0.9;
        shovelY = 0.48 - s * 0.12; // arcs cleanly over the rim before dipping into coal heap
        shovelZ = 0.34 + s * 0.06;
        shovelPitch = 0.02 + s * 0.24;
      } else if (cycle < 0.38) {
        // Phase 2: Curl blade upward through the top coal heap & lift loaded scoop clear of bunker
        const u = (cycle - 0.22) / 0.16;
        crouch = 0.03 * (1 - u);
        leanX = 0.16 - u * 0.08;
        twistY = 1.25 - u * 0.15;
        shovelY = 0.36 + u * 0.16;
        shovelZ = 0.4 - u * 0.02;
        shovelPitch = 0.26 - u * 0.34;
        showCoal = u > 0.32;
      } else if (cycle < 0.58) {
        // Phase 3: Weighted swing left across front toward Firebox No. 1
        const u = (cycle - 0.38) / 0.2;
        const ease = u * u * (3 - 2 * u);
        crouch = 0;
        leanX = 0.08;
        twistY = 1.1 - ease * 2.16;
        shovelY = 0.52 + ease * 0.06;
        shovelZ = 0.38;
        shovelPitch = -0.08;
        showCoal = true;
      } else if (cycle < 0.76) {
        // Phase 4: Extend & tip glowing coal straight into Firebox No. 1's roaring grate
        const u = (cycle - 0.58) / 0.18;
        const tip = Math.sin(u * Math.PI);
        crouch = 0.02 * tip;
        leanX = 0.08 + tip * 0.16;
        twistY = -1.06 - tip * 0.16;
        shovelY = 0.58 + tip * 0.06;
        shovelZ = 0.38 + tip * 0.14;
        shovelPitch = -0.08 + tip * 0.4;
        shovelRoll = tip * 0.48;
        showCoal = u < 0.5;
        if (u > 0.46 && !tippedThisCycle) {
          tippedThisCycle = true;
          callbacks.onCoalTip?.();
        }
      } else {
        // Phases 5–6: Lift empty shovel smoothly back over the right bunker rim
        const u = (cycle - 0.76) / 0.24;
        const ease = u * u * (3 - 2 * u);
        crouch = 0;
        leanX = 0.08 * (1 - ease) + 0.04 * ease;
        twistY = -1.06 + ease * 1.41;
        shovelY = 0.58 - ease * 0.1;
        shovelZ = 0.38 - ease * 0.04;
        shovelPitch = -0.08 + ease * 0.1;
      }

      pelvis.position.y = 0.38 - crouch;
      leftLeg.hip.rotation.x = -crouch * 4.0;
      leftLeg.knee.rotation.x = crouch * 6.2;
      rightLeg.hip.rotation.x = -crouch * 4.0;
      rightLeg.knee.rotation.x = crouch * 6.2;

      spine.rotation.x = leanX;
      spine.rotation.y = twistY;

      shovelGroup.position.set(0, shovelY, shovelZ);
      shovelGroup.rotation.set(shovelPitch, 0, shovelRoll);
      coalScoop.visible = showCoal;

      // Arms aligned tightly inward onto shovel shaft
      const armPitch = -0.82 - (shovelY - 0.28) * 1.9;
      leftArm.hip.rotation.set(armPitch, 0.38, 0.26);
      leftArm.knee.rotation.x = -0.58;
      rightArm.hip.rotation.set(armPitch - 0.08, -0.38, -0.26);
      rightArm.knee.rotation.x = -0.52;

      jawPivot.rotation.x = damp(jawPivot.rotation.x, 0.04 + Math.sin(tSec * 2.4) * 0.03, 10, dtSec);
      headPivot.rotation.x = -leanX * 0.55 + (startle ? -0.22 : 0) + state.lookY * 0.18;
      headPivot.rotation.y = damp(headPivot.rotation.y, startle ? 0.5 : state.lookX * 0.35 + 0.18, 6, dtSec);
      tailPivot.rotation.y = Math.sin(tSec * 5.2) * 0.22;

      for (let i = 0; i < ears.length; i++) {
        const s = i === 0 ? -1 : 1;
        ears[i].rotation.z = s * (startle ? -0.35 : 0.05 * Math.sin(tSec * 6 + i));
      }
      setEyeState(eyes, blink, false, startle);
    },
  };
}

// ---- 2. OPERATOR: Grey Tabby Cat with Brass Goggles tapping Commit Telegraph ----
function createOperator(mats) {
  const root = new THREE.Group();
  root.position.set(-0.62, 1.18, 0.53);
  root.rotation.y = Math.PI * 0.44;

  const furMat = makeFurMaterial("greyTabby", 0.68);
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xdce4f0, roughness: 0.7 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: 0xd8a8b4, roughness: 0.65 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x10282e, roughness: 0.5, metalness: 0.25 });

  const torso = buildSeatedTorso(furMat, creamMat, 0.58, 0.23);
  root.add(torso);

  const vest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.255, 0.38, 18, 1, true, -Math.PI * 0.78, Math.PI * 1.56),
    vestMat
  );
  vest.position.y = 0.31;
  torso.add(vest);
  const watchChain = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.01, 6, 16, Math.PI), mats.gold);
  watchChain.position.set(0.06, 0.26, 0.235);
  watchChain.rotation.z = Math.PI;
  torso.add(watchChain);
  // Pocket-watch fob disc + triple brass waistcoat buttons
  const fob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 10), mats.gold);
  fob.rotation.x = Math.PI / 2;
  fob.position.set(0.14, 0.24, 0.22);
  torso.add(fob);
  for (const by of [0.22, 0.31, 0.4]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), mats.gold);
    btn.position.set(0, by, 0.235 - (by - 0.22) * 0.16);
    torso.add(btn);
  }

  const headRig = buildCatHead(furMat, creamMat, innerEarMat, 0x10f5c8, 0x5c6678, 0.94);
  headRig.head.position.set(0, 0.72, 0.04);
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.94);
  goggles.position.set(0, 0.145, 0.01);
  goggles.rotation.x = -0.34;
  headRig.head.add(goggles);
  torso.add(headRig.head);

  const leftArm = buildLimb(furMat, creamMat, 0.21, 0.2, 0.056);
  leftArm.hip.position.set(-0.2, 0.46, 0.1);
  leftArm.hip.rotation.set(-0.95, -0.12, 0.18);
  leftArm.knee.rotation.x = -0.4;
  torso.add(leftArm.hip);

  const rightArm = buildLimb(furMat, creamMat, 0.23, 0.24, 0.056);
  rightArm.hip.position.set(0.17, 0.46, 0.12);
  torso.add(rightArm.hip);

  const tail = buildTail(furMat, creamMat, 5, 0.052, 0.14);
  tail.root.position.set(0, 0.14, -0.22);
  tail.root.rotation.x = -1.65;
  torso.add(tail.root);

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
      const speed = state.telegraphBoost ? 2.4 : 1.0;
      const press = morsePress(tSec, speed);

      const breath = Math.sin(tSec * 2.6) * 0.018;
      torso.scale.set(1 + breath, 1 + breath * 0.8, 1 + breath);
      torso.position.y = happy ? Math.sin(tSec * 28) * 0.008 : 0;

      rightArm.hip.rotation.set(-1.32 + press * 0.18, 0.14, -0.1);
      rightArm.knee.rotation.x = -0.25 + press * 0.22;

      callbacks.setKeyDepression?.(press);
      if (press > 0.72 && !wasDown) {
        wasDown = true;
        callbacks.onKeyTap?.();
      } else if (press < 0.35) {
        wasDown = false;
      }

      const targetYaw = startle ? 0.55 : happy ? Math.sin(tSec * 5) * 0.16 : state.lookX * 0.38 + Math.sin(tSec * 0.7) * 0.14;
      const targetPitch = startle ? -0.24 : happy ? 0.08 : 0.12 + state.lookY * 0.18;
      headRig.head.rotation.y = damp(headRig.head.rotation.y, targetYaw, 7, dtSec);
      headRig.head.rotation.x = damp(headRig.head.rotation.x, targetPitch, 7, dtSec);
      headRig.head.rotation.z = damp(headRig.head.rotation.z, happy ? Math.sin(tSec * 4) * 0.15 : 0, 8, dtSec);

      for (let i = 0; i < headRig.ears.length; i++) {
        const s = i === 0 ? -1 : 1;
        const flick = Math.pow(Math.max(0, Math.sin(tSec * 1.1 + i * 3.1)), 18) * 0.25;
        headRig.ears[i].rotation.z = -s * (startle ? 0.06 : 0.24 + flick);
      }

      animateTail(tail.joints, tSec, happy ? 4.2 : 1.9, happy ? 0.24 : 0.14, 0.1, 0.18);
      setEyeState(headRig.eyes, blinkFactor(tSec, 1.3, 4.4), happy, startle);
    },
  };
}

// ---- 3. KITTEN: Biomechanically Authentic Feline Rotary-Gallop Quadruped ----
// Continuous flexing 3-part spine (ribcage -> supple waist -> haunches), true
// 3-joint hindlegs (thigh/stifle/hock) & forelegs (shoulder/elbow/wrist),
// gyro-stabilized head tracking the runaway gear, and soft floor contact shadow!
function createKitten(mats) {
  const root = new THREE.Group();
  root.position.set(-1.5, 0, 2.02);

  const furMat = makeFurMaterial("kitten", 0.68);
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fd, roughness: 0.7 });
  const gingerMat = new THREE.MeshStandardMaterial({ color: 0xed8c3b, roughness: 0.68 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: 0xf4b6c4, roughness: 0.65 });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xe83b5c,
    emissive: 0x3a0612,
    emissiveIntensity: 0.4,
    roughness: 0.5,
  });

  // Soft grounded floor contact shadow directly under the kitten
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0.48, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.25, 0.65, 1);
  shadow.position.y = 0.015;
  root.add(shadow);

  // Direction-facing root (turns smoothly along the floor chase axis)
  const turnRig = new THREE.Group();
  root.add(turnRig);

  // Center-of-mass mid-spine pivot (all torso halves chain out of this — NEVER disconnects!)
  const pelvisCenter = new THREE.Group();
  pelvisCenter.position.set(0, 0.36, 0);
  turnRig.add(pelvisCenter);

  // Supple mid-belly core connecting ribcage & haunches seamlessly with zero UV seam
  const midBelly = new THREE.Mesh(new THREE.CapsuleGeometry(0.128, 0.24, 10, 18), creamMat);
  midBelly.rotation.x = Math.PI / 2;
  midBelly.scale.set(0.95, 1.0, 0.98);
  midBelly.castShadow = true;
  pelvisCenter.add(midBelly);
  const backPatch = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 12), gingerMat);
  backPatch.scale.set(0.88, 0.48, 1.35);
  backPatch.position.set(0, 0.095, -0.01);
  pelvisCenter.add(backPatch);

  // Front Ribcage Chain (pivots upward/downward from mid-spine during gallop extension & gather)
  const chestPivot = new THREE.Group();
  chestPivot.position.set(0, 0.01, 0.08);
  pelvisCenter.add(chestPivot);

  const ribcage = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), furMat);
  ribcage.scale.set(0.94, 0.98, 1.32);
  ribcage.position.set(0, 0.01, 0.12);
  ribcage.castShadow = true;
  chestPivot.add(ribcage);

  // Graceful arched feline neck bridging ribcage to head
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.075, 0.24);
  chestPivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.11, 8, 12), creamMat);
  neckMesh.rotation.x = 0.48;
  neckMesh.position.set(0, 0.045, 0.03);
  neckPivot.add(neckMesh);

  // Snug crimson-and-gold neckerchief draped naturally backward along shoulders!
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.028, 8, 18), scarfMat);
  scarfCollar.rotation.x = Math.PI * 0.38;
  scarfCollar.position.set(0, 0.015, 0.02);
  neckPivot.add(scarfCollar);

  const bandana = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.13, 4), scarfMat);
  bandana.rotation.x = Math.PI;
  bandana.rotation.y = Math.PI / 4;
  bandana.scale.set(1.1, 1.0, 0.35);
  bandana.position.set(0, -0.075, 0.09);
  neckPivot.add(bandana);

  // Gleaming golden collar bell charm nestled beneath the crimson neckerchief
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mats.gold);
  bell.position.set(0, -0.025, 0.125);
  neckPivot.add(bell);
  const bellBand = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 5, 10), mats.goldDark);
  bellBand.rotation.x = Math.PI / 2;
  bellBand.position.set(0, -0.025, 0.125);
  neckPivot.add(bellBand);

  // Two trailing silk scarf tails fluttering cleanly ABOVE the shoulders (-Z)
  const scarfTailPivot = new THREE.Group();
  scarfTailPivot.position.set(0, 0.11, -0.075);
  const scarfRibbonA = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.22), scarfMat);
  scarfRibbonA.position.set(-0.025, 0.018, -0.11);
  scarfRibbonA.rotation.set(0.14, 0.16, 0);
  const scarfRibbonB = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.17), mats.gold);
  scarfRibbonB.position.set(0.03, 0.01, -0.085);
  scarfRibbonB.rotation.set(0.1, -0.2, 0);
  scarfTailPivot.add(scarfRibbonA, scarfRibbonB);
  neckPivot.add(scarfTailPivot);

  // Proportionate expressive kitten head (gyro-stabilized during sprint!)
  const headRig = buildCatHead(furMat, creamMat, innerEarMat, 0xffbe32, 0xd8a87c, 0.72);
  headRig.head.position.set(0, 0.135, 0.09);
  neckPivot.add(headRig.head);

  // Forelegs (Left & Right) attached to ribcage shoulders
  const fl = buildFelineForeLeg(furMat, creamMat, 0.94);
  fl.shoulder.position.set(-0.105, -0.03, 0.18);
  const fr = buildFelineForeLeg(furMat, creamMat, 0.94);
  fr.shoulder.position.set(0.105, -0.03, 0.18);
  chestPivot.add(fl.shoulder, fr.shoulder);

  // Rear Lumbar & Muscular Haunches Chain (pivots opposite to chest for true spine flex!)
  const rumpPivot = new THREE.Group();
  rumpPivot.position.set(0, 0.01, -0.08);
  pelvisCenter.add(rumpPivot);

  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.142, 18, 14), furMat);
  haunch.scale.set(0.95, 0.98, 1.32);
  haunch.position.set(0, 0.01, -0.12);
  haunch.castShadow = true;
  rumpPivot.add(haunch);

  // Hindlegs (Left & Right) with authentic feline thigh-stifle-hock Z-joints!
  const hl = buildFelineHindLeg(furMat, creamMat, 0.86);
  hl.hip.position.set(-0.105, -0.02, -0.17);
  const hr = buildFelineHindLeg(furMat, creamMat, 0.86);
  hr.hip.position.set(0.105, -0.02, -0.17);
  rumpPivot.add(hl.hip, hr.hip);

  // Sleek S-curve flowing tail emerging horizontally-upward from rear rump
  const tail = buildTail(gingerMat, creamMat, 6, 0.038, 0.1);
  tail.root.position.set(0, 0.075, -0.27);
  tail.root.rotation.x = -1.18; // streams back gracefully instead of sticking straight up
  rumpPivot.add(tail.root);

  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.38;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "kitten", label: "Pet the Kitten (Zoomies!)" });

  let currentYaw = Math.PI / 2;

  // Evaluate smooth asymmetric feline foreleg gallop angles for phase u in [0, 1)
  function poseForeLeg(leg, u, runBlend) {
    // 0.00..0.38 = grounded stance push (forward -> backward)
    // 0.38..0.72 = high tucked recovery swing (elbow folds tightly back under chest!)
    // 0.72..1.00 = forward reach & unfurl for touchdown
    let sh, el, wr;
    if (u < 0.38) {
      const f = u / 0.38;
      sh = -0.68 + f * 1.32; // -0.68 (forward reach) -> +0.64 (push-off behind)
      el = -0.12 - Math.sin(f * Math.PI) * 0.24; // slight load flexion mid-stance
      wr = -0.18 + f * 0.55;
    } else if (u < 0.72) {
      const f = (u - 0.38) / 0.34;
      const tuck = Math.sin(f * Math.PI);
      sh = 0.64 - f * 1.12;
      el = 0.1 + tuck * 1.05; // authentic feline forearm tuck back under belly!
      wr = 0.35 + tuck * 0.65;
    } else {
      const f = (u - 0.72) / 0.28;
      sh = -0.48 - f * 0.2;
      el = 0.1 * (1 - f) - 0.12 * f; // unfurls cleanly forward
      wr = 0.35 * (1 - f) - 0.18 * f;
    }
    // Blend cleanly with alert poised feline stand when slowing into a turn
    leg.shoulder.rotation.x = 0.18 * (1 - runBlend) + sh * runBlend;
    leg.elbow.rotation.x = -0.22 * (1 - runBlend) + el * runBlend;
    leg.wrist.rotation.x = 0.06 * (1 - runBlend) + wr * runBlend;
  }

  // Evaluate smooth asymmetric feline hindleg gallop angles for phase u in [0, 1)
  function poseHindLeg(leg, u, runBlend) {
    // 0.00..0.40 = explosive hind drive (tucked under belly -> stretched far behind!)
    // 0.40..0.76 = recovery lift & gather back under belly
    // 0.76..1.00 = forward reach ready for hind landing
    let hip, sti, hoc;
    if (u < 0.4) {
      const f = u / 0.4;
      hip = -0.92 + f * 1.68; // -0.92 (tucked forward) -> +0.76 (full rearward thrust)
      sti = 0.88 - f * 0.56; // straightens powerfully on push-off!
      hoc = -0.48 + f * 0.32;
    } else if (u < 0.76) {
      const f = (u - 0.4) / 0.36;
      const lift = Math.sin(f * Math.PI);
      hip = 0.76 - f * 1.56;
      sti = 0.32 + lift * 0.92 + f * 0.56; // high knee fold clears ground cleanly
      hoc = -0.16 - lift * 0.65 - f * 0.32;
    } else {
      const f = (u - 0.76) / 0.24;
      hip = -0.8 - f * 0.12;
      sti = 0.88;
      hoc = -0.48;
    }
    // Neutral feline standing Z-leg posture at speed = 0
    leg.hip.rotation.x = -0.34 * (1 - runBlend) + hip * runBlend;
    leg.stifle.rotation.x = 0.76 * (1 - runBlend) + sti * runBlend;
    leg.hock.rotation.x = -0.44 * (1 - runBlend) + hoc * runBlend;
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

      // True feline rotary gallop leg timing (front pair staggered, hind pair staggered)
      poseForeLeg(fl, p, runBlend);
      poseForeLeg(fr, (p + 0.14) % 1, runBlend);
      poseHindLeg(hr, (p + 0.5) % 1, runBlend);
      poseHindLeg(hl, (p + 0.64) % 1, runBlend);

      // Spine flexion & airborne suspension wave synchronized to gallop phase!
      const spineWave = Math.sin(p * Math.PI * 2 - 0.35);
      const flexAmt = spineWave * 0.22 * runBlend;
      const pitchWave = Math.cos(p * Math.PI * 2 - 0.35) * 0.11 * runBlend;
      const liftWave = (0.5 - 0.5 * spineWave) * 0.095 * runBlend;
      const startleHop = startle ? Math.abs(Math.sin(tSec * 14)) * 0.24 : 0;
      const zoomBounce = zoomie ? Math.abs(Math.sin(p * Math.PI * 2)) * 0.045 : 0;

      const bodyY = 0.36 + liftWave + startleHop + zoomBounce;
      pelvisCenter.position.y = bodyY;
      pelvisCenter.rotation.x = pitchWave;
      chestPivot.rotation.x = flexAmt;
      rumpPivot.rotation.x = -flexAmt;

      // Ground contact shadow shrinks subtly when kitten bounds airborne
      const airScale = Math.max(0.72, 1 - (bodyY - 0.36) * 1.15);
      shadow.scale.set(1.25 * airScale, 0.65 * airScale, 1);

      // Gyro-stabilized head tracks the fluttering Aether Moth in 3D — tilts UP as moth swoops overhead!
      let targetLookUp = -0.12;
      if (mothPos) {
        const dx = Math.abs(mothPos.x - xWorld);
        const dy = mothPos.y - (bodyY + 0.24);
        targetLookUp = -Math.max(-0.1, Math.min(0.68, Math.atan2(dy, Math.max(0.45, dx))));
      }
      neckPivot.rotation.x = -(pitchWave + flexAmt) * 0.88 - (startle ? 0.25 : 0) + targetLookUp * 0.45;
      headRig.head.rotation.x = damp(headRig.head.rotation.x, startle ? -0.2 : targetLookUp * 0.65, 10, dtSec);
      headRig.head.rotation.y = Math.sin(p * Math.PI * 2) * 0.05;

      // Trailing scarf flows smoothly horizontally backward in slipstream
      scarfTailPivot.rotation.x = 0.08 * runBlend + Math.sin(tSec * 14) * 0.1 * runBlend;
      scarfTailPivot.rotation.y = Math.cos(tSec * 11) * 0.22 * (0.3 + runBlend * 0.7);

      for (let i = 0; i < headRig.ears.length; i++) {
        const s = i === 0 ? -1 : 1;
        headRig.ears[i].rotation.z = -s * (startle || zoomie ? 0.08 : 0.22);
      }

      // Graceful flowing counterbalance tail
      for (let i = 0; i < tail.joints.length; i++) {
        const lag = i * 0.55;
        const curve = i < 2 ? 0.08 : 0.18;
        tail.joints[i].rotation.x = curve + Math.sin(p * Math.PI * 2 - lag) * 0.14 * runBlend;
        tail.joints[i].rotation.z = Math.cos(tSec * (zoomie ? 7 : 3.8) - lag) * 0.12;
      }

      setEyeState(headRig.eyes, blinkFactor(tSec, 2.1, 3.6), happy, startle);
    },
  };
}

// ---- 4. ENGINEER: Orange Tabby Cat on Rolling Gantry Ladder Ratcheting Boiler 1 Valve ----
function createEngineer(mats) {
  const root = new THREE.Group();
  // Anchored cleanly onto rung #6 of the leaning gantry ladder right beside Boiler 1's side valve
  root.position.set(4.15, 2.04, 0.04);
  root.rotation.y = 0.88; // 3/4 view toward Boiler 1 valve while keeping face & goggles clear!

  const furMat = makeFurMaterial("orangeTabby", 0.68);
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf9e8d2, roughness: 0.72 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: 0xf4b6a8, roughness: 0.65 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x182334, roughness: 0.55 });

  // Grounded legs planted firmly on two ladder rungs (never float or bob off the ladder!)
  const ll = buildLimb(furMat, creamMat, 0.18, 0.16, 0.056);
  ll.hip.position.set(-0.11, 0.14, 0.02);
  ll.hip.rotation.x = -0.32;
  ll.knee.rotation.x = 0.48;
  const rl = buildLimb(furMat, creamMat, 0.18, 0.16, 0.056);
  rl.hip.position.set(0.11, 0.22, 0.06);
  rl.hip.rotation.x = -0.42;
  rl.knee.rotation.x = 0.55;
  root.add(ll.hip, rl.hip);

  // Upper body pivots naturally from the hips while feet stay locked to the rungs
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.12, 0.02);
  root.add(spinePivot);

  const torso = buildSeatedTorso(furMat, creamMat, 0.56, 0.22);
  spinePivot.add(torso);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 8, 20), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.22;
  torso.add(belt);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.07), mats.goldDark);
  pouch.position.set(-0.18, 0.2, 0.12);
  torso.add(pouch);
  // Brass belt buckle + miniature holstered screwdriver & spare spanner tucked in pouch
  const engBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.038), mats.gold);
  engBuckle.position.set(0, 0.22, 0.235);
  torso.add(engBuckle);
  const driverHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.09, 8), mats.amberGlow);
  driverHandle.position.set(-0.2, 0.28, 0.125);
  driverHandle.rotation.z = 0.22;
  torso.add(driverHandle);
  const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 10), mats.gold);
  spareRing.position.set(-0.15, 0.28, 0.13);
  torso.add(spareRing);

  const headRig = buildCatHead(furMat, creamMat, innerEarMat, 0xffc638, 0xd47d34, 0.94);
  headRig.head.position.set(0, 0.7, 0.03);
  const goggles = buildGoggles(mats.gold, mats.emeraldGlow, 0.94);
  goggles.position.set(0, 0.15, 0.01);
  goggles.rotation.x = -0.38;
  headRig.head.add(goggles);
  torso.add(headRig.head);

  // Left arm braced steadily forward/up gripping the upper ladder rung
  const leftArm = buildLimb(furMat, creamMat, 0.21, 0.19, 0.052);
  leftArm.hip.position.set(-0.2, 0.46, 0.06);
  leftArm.hip.rotation.set(-1.35, -0.18, 0.22);
  leftArm.knee.rotation.x = -0.45;
  torso.add(leftArm.hip);

  // Right articulated working arm reaching directly forward onto Boiler 1's brass side valve
  const rightArm = buildLimb(furMat, creamMat, 0.22, 0.21, 0.054);
  rightArm.hip.position.set(0.18, 0.47, 0.08);
  torso.add(rightArm.hip);

  // Brass wrench extending cleanly forward along the forearm gripping the valve nut
  const wrenchPivot = new THREE.Group();
  wrenchPivot.position.set(0, -0.22, 0.04);
  const wShaft = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.026, 0.34), mats.gold);
  wShaft.position.z = 0.15;
  wrenchPivot.add(wShaft);
  const wGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 8), mats.obsidianDark);
  wGrip.rotation.x = Math.PI / 2;
  wGrip.position.z = 0.04;
  wrenchPivot.add(wGrip);
  const wBoxEnd = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.012, 6, 12), mats.goldDark);
  wBoxEnd.rotation.x = Math.PI / 2;
  wBoxEnd.position.z = -0.04;
  wrenchPivot.add(wBoxEnd);
  const wJaw = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.02, 8, 16, Math.PI * 1.45), mats.gold);
  wJaw.rotation.y = Math.PI / 2;
  wJaw.position.z = 0.34;
  wrenchPivot.add(wJaw);
  rightArm.knee.add(wrenchPivot);

  const tail = buildTail(furMat, creamMat, 5, 0.05, 0.13);
  tail.root.position.set(0, 0.12, -0.2);
  tail.root.rotation.x = -1.2;
  torso.add(tail.root);

  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.56;
  root.add(hit);
  tagInteractive(root, { act: "pet", id: "ladder", label: "Pet the Ladder Engineer" });

  let valveAngle = 0;

  return {
    root,
    anchor: new THREE.Vector3(4.15, 3.16, 0.04),
    update(tSec, dtSec, state, callbacks) {
      const happy = state.happy;
      const startle = state.startle;

      if (happy) {
        // Cheerful salute wave with wrench while feet remain planted safely on ladder
        spinePivot.rotation.x = damp(spinePivot.rotation.x, -0.1, 8, dtSec);
        spinePivot.rotation.y = damp(spinePivot.rotation.y, -0.35, 8, dtSec);
        rightArm.hip.rotation.set(-2.35, 0.05, -0.35 + Math.sin(tSec * 10) * 0.22);
        rightArm.knee.rotation.x = -0.25;
        wrenchPivot.rotation.z = Math.sin(tSec * 10) * 0.25;
        headRig.head.rotation.y = damp(headRig.head.rotation.y, -0.35, 8, dtSec);
        headRig.head.rotation.x = damp(headRig.head.rotation.x, -0.1, 8, dtSec);
      } else {
        // 4-phase authentic weighted wrench ratcheting cycle (turns Boiler 1's side valve in lockstep!)
        const cycle = ((tSec * 0.46) % 1 + 1) % 1;
        let armPitch;
        let elbowBend;
        let bodyLean;
        let headGlance = 0;

        if (cycle < 0.42) {
          // Phase 1: Weighted downward torque pull (physically turns the boiler valve!)
          const u = cycle / 0.42;
          const ease = u * u * (3 - 2 * u);
          armPitch = -1.82 + ease * 0.62;
          elbowBend = -0.38 + ease * 0.22;
          bodyLean = 0.14 - ease * 0.16;
          valveAngle += dtSec * 1.45 * Math.sin(u * Math.PI);
          callbacks?.setSideValveAngle?.(valveAngle);
        } else if (cycle < 0.58) {
          // Phase 2: Hold torque & glance up at Boiler 1's pressure gauge
          armPitch = -1.2;
          elbowBend = -0.16;
          bodyLean = -0.02;
          headGlance = -0.26;
        } else if (cycle < 0.86) {
          // Phase 3: Smooth upward ratchet reset (valve stays locked while wrench resets)
          const u = (cycle - 0.58) / 0.28;
          const ease = u * u * (3 - 2 * u);
          armPitch = -1.2 - ease * 0.62;
          elbowBend = -0.16 - ease * 0.22;
          bodyLean = -0.02 + ease * 0.16;
        } else {
          // Phase 4: Seat wrench back onto valve bolt
          armPitch = -1.82;
          elbowBend = -0.38;
          bodyLean = 0.14;
        }

        spinePivot.rotation.x = damp(spinePivot.rotation.x, bodyLean, 10, dtSec);
        spinePivot.rotation.y = damp(spinePivot.rotation.y, 0.08, 8, dtSec);
        rightArm.hip.rotation.set(armPitch, 0.12, -0.12);
        rightArm.knee.rotation.x = elbowBend;
        wrenchPivot.rotation.z = 0;

        headRig.head.rotation.y = damp(headRig.head.rotation.y, startle ? -0.7 : state.lookX * 0.25 + 0.12, 7, dtSec);
        headRig.head.rotation.x = damp(headRig.head.rotation.x, startle ? -0.24 : headGlance + state.lookY * 0.14, 7, dtSec);
      }

      // Left arm stays braced on the ladder rail counter-rotating gently against spine lean
      leftArm.hip.rotation.x = -1.35 - spinePivot.rotation.x * 0.85;

      for (let i = 0; i < headRig.ears.length; i++) {
        const s = i === 0 ? -1 : 1;
        headRig.ears[i].rotation.z = -s * (startle ? 0.05 : 0.24);
      }
      animateTail(tail.joints, tSec, happy ? 4.8 : 2.1, 0.2, 0.12, 0.22);
      setEyeState(headRig.eyes, blinkFactor(tSec, 3.0, 4.7), happy, startle);
    },
  };
}

// ---- 5. SLEEPER: Sleek Charcoal-Obsidian Cat Curled atop Middle Repo Boiler ----
function createSleeper(mats) {
  const root = new THREE.Group();
  root.position.set(6.85, 4.28, -0.52);
  root.rotation.y = -0.22;

  const furMat = makeFurMaterial("sleeper", 0.56);
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x384660, roughness: 0.6 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: 0x7b6c88, roughness: 0.65 });

  // Cozy obsidian-and-gold quilted cushion pad nestled atop Boiler 2's dome
  const cushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.46, 0.065, 18),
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

  const body = new THREE.Group();
  root.add(body);

  const curlArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.155, 14, 24, Math.PI * 1.48),
    furMat
  );
  curlArc.rotation.x = Math.PI / 2;
  curlArc.rotation.z = -0.5;
  curlArc.scale.set(1.12, 1.0, 0.85);
  curlArc.position.y = 0.14;
  curlArc.castShadow = true;
  body.add(curlArc);

  const centerFill = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), furMat);
  centerFill.scale.set(1.15, 0.72, 1.0);
  centerFill.position.set(-0.02, 0.16, -0.02);
  body.add(centerFill);

  for (const px of [-0.08, 0.08]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), slateMat);
    paw.scale.set(1.0, 0.55, 1.25);
    paw.position.set(px, 0.05, 0.24);
    body.add(paw);
    addPawToes(body, slateMat, 0.056, px, 0.05, 0.24);
  }

  const headRig = buildCatHead(furMat, slateMat, innerEarMat, 0x10f5a8, 0x2c3952, 0.86);
  headRig.head.position.set(0.04, 0.24, 0.22);
  body.add(headRig.head);

  const tail = buildTail(furMat, slateMat, 5, 0.045, 0.12);
  tail.root.position.set(-0.24, 0.08, 0.06);
  tail.root.rotation.set(Math.PI / 2, 0, -0.8);
  body.add(tail.root);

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

      const breath = Math.sin(tSec * 1.45) * 0.048;
      body.scale.set(1 + breath * 0.5, 1 + breath * 1.15, 1 + breath * 0.5);
      body.position.y = happy ? Math.sin(tSec * 24) * 0.008 : 0;

      const targetHeadY = startle ? 0.36 : happy ? 0.28 : 0.23;
      headRig.head.position.y = damp(headRig.head.position.y, targetHeadY, 9, dtSec);
      headRig.head.rotation.x = damp(headRig.head.rotation.x, startle ? -0.25 : happy ? -0.08 : 0.22, 8, dtSec);
      headRig.head.rotation.y = damp(headRig.head.rotation.y, startle ? -0.55 : happy ? Math.sin(tSec * 2.5) * 0.14 : -0.15, 6, dtSec);

      const twitch = Math.pow(Math.max(0, Math.sin(tSec * 0.7)), 28) * 0.38;
      headRig.ears[0].rotation.z = startle ? 0.04 : 0.32 + twitch;
      headRig.ears[1].rotation.z = startle ? -0.04 : -0.32;

      animateTail(tail.joints, tSec, happy ? 3.2 : 1.1, happy ? 0.14 : 0.06, 0.04, 0.35);

      const sleepy = startle ? 0 : happy ? 0.55 : 1.0;
      setEyeState(headRig.eyes, 0, happy && !startle, startle, sleepy);
    },
  };
}

// ---- 6. PILOT: High-Contrast Chestnut Aviator Terrier Steering the Bioluminescent Airship ----
function createPilot(mats, pilotMount) {
  const root = new THREE.Group();
  root.rotation.y = 0.24; // clean 3/4 forward pose so face, goggles & crimson scarf read sharply!
  pilotMount.add(root);

  const furMat = makeFurMaterial("pilot", 0.72);
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xe8d9c5, roughness: 0.78 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0e1624, roughness: 0.58 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x132033, roughness: 0.56, metalness: 0.2 });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xd9304f,
    emissive: 0x3b0712,
    emissiveIntensity: 0.35,
    roughness: 0.55,
  });

  const torso = buildSeatedTorso(jacketMat, creamMat, 0.42, 0.185);
  root.add(torso);

  // Brass helm mounted lower & off to the bow (right) side so the dog's face & chest stay completely clear
  const helm = new THREE.Group();
  helm.position.set(0.25, 0.2, 0.14);
  helm.rotation.y = -0.68;
  const helmRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.014, 8, 16), mats.gold);
  helm.add(helmRing);
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 6), mats.gold);
    spoke.rotation.z = (s * Math.PI) / 4;
    helm.add(spoke);
  }
  root.add(helm);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0.02);
  torso.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.195, 18, 14), furMat);
  skull.scale.set(1.04, 0.96, 1.08);
  headPivot.add(skull);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), creamMat);
  snout.scale.set(0.92, 0.72, 1.25);
  snout.position.set(0, -0.04, 0.17);
  headPivot.add(snout);

  // Shaggy terrier eyebrow tufts & scruffy cheek beard giving distinct terrier character!
  for (const side of [-1, 1]) {
    const browTuft = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.065, 5, 8), creamMat);
    browTuft.rotation.z = Math.PI / 2 - side * 0.22;
    browTuft.position.set(side * 0.082, 0.102, 0.175);
    headPivot.add(browTuft);

    const beardTuft = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.095, 7), creamMat);
    beardTuft.position.set(side * 0.098, -0.065, 0.165);
    beardTuft.rotation.z = -side * 1.15;
    headPivot.add(beardTuft);
  }
  const chinBeard = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.085, 7), creamMat);
  chinBeard.rotation.x = Math.PI;
  chinBeard.position.set(0, -0.105, 0.195);
  headPivot.add(chinBeard);

  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x11151d, roughness: 0.14, clearcoat: 1.0 })
  );
  nose.position.set(0, -0.015, 0.268);
  headPivot.add(nose);

  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = makeEye(0x28f0ff, 0.8, false);
    eye.lidMat.color.setHex(0xa8743e);
    eye.group.position.set(side * 0.085, 0.045, 0.155);
    eye.group.rotation.y = side * 0.22;
    headPivot.add(eye.group);
    eyes.push(eye);
  }

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat);
  cap.position.y = 0.03;
  headPivot.add(cap);
  // Leather aviator flight-cap ear flaps with brass snap studs
  for (const side of [-1, 1]) {
    const capFlap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.1), capMat);
    capFlap.position.set(side * 0.185, -0.02, -0.01);
    capFlap.rotation.z = side * 0.14;
    headPivot.add(capFlap);
    const snap = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), mats.gold);
    snap.position.set(side * 0.21, -0.05, 0.01);
    headPivot.add(snap);
  }
  const goggles = buildGoggles(mats.gold, mats.cyanGlow, 0.78);
  goggles.position.set(0, 0.11, 0.01);
  goggles.rotation.x = -0.3;
  headPivot.add(goggles);

  const ears = [];
  for (const side of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(side * 0.16, 0.06, 0);
    const flap = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.11, 6, 8), furMat);
    flap.rotation.z = side * 0.35;
    flap.position.set(side * 0.03, -0.04, 0);
    ep.add(flap);
    headPivot.add(ep);
    ears.push(ep);
  }

  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.032, 8, 16), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.y = 0.37;
  torso.add(scarfCollar);

  // Aviator bomber shearling collar trim + twin brass jacket buttons
  const shearling = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.026, 8, 16), creamMat);
  shearling.rotation.x = Math.PI / 2;
  shearling.position.y = 0.335;
  torso.add(shearling);
  for (const bx of [-0.042, 0.042]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), mats.gold);
    btn.position.set(bx, 0.22, 0.18);
    torso.add(btn);
  }

  const scarfSegs = [];
  let sParent = new THREE.Group();
  sParent.position.set(0, 0.36, -0.14);
  torso.add(sParent);
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    if (i > 0) p.position.z = -0.14;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.018, 0.15), i === 2 ? mats.gold : scarfMat);
    strip.position.z = -0.075;
    p.add(strip);
    sParent.add(p);
    scarfSegs.push(p);
    sParent = p;
  }

  const leftArm = buildLimb(furMat, creamMat, 0.15, 0.14, 0.042);
  leftArm.hip.position.set(-0.15, 0.33, 0.06);
  leftArm.hip.rotation.set(-1.15, 0.18, 0.15);
  const rightArm = buildLimb(furMat, creamMat, 0.15, 0.14, 0.042);
  rightArm.hip.position.set(0.15, 0.33, 0.06);
  torso.add(leftArm.hip, rightArm.hip);

  return {
    root,
    update(tSec, dtSec, state) {
      const happy = state.happy;
      const startle = state.startle;
      helm.rotation.z = Math.sin(tSec * 1.4) * 0.35;

      headPivot.rotation.y = Math.sin(tSec * 0.9) * 0.42 + state.lookX * 0.25;
      headPivot.rotation.x = (happy ? -0.15 + Math.sin(tSec * 14) * 0.08 : 0.06) + state.lookY * 0.15;

      if (happy) {
        rightArm.hip.rotation.set(-2.35, -0.1, -0.45 + Math.sin(tSec * 16) * 0.35);
      } else {
        rightArm.hip.rotation.set(-1.15, -0.18, -0.15);
      }

      for (let i = 0; i < scarfSegs.length; i++) {
        scarfSegs[i].rotation.y = Math.sin(tSec * 9.5 - i * 0.9) * (0.22 + i * 0.08);
        scarfSegs[i].rotation.x = Math.cos(tSec * 7.2 - i * 0.8) * 0.12;
      }
      setEyeState(eyes, blinkFactor(tSec, 1.8, 3.9), happy, startle);
    },
  };
}

export function buildCrew3D(scene, workshop) {
  const stoker = createStoker(workshop.mats);
  const operator = createOperator(workshop.mats);
  const kitten = createKitten(workshop.mats);
  const engineer = createEngineer(workshop.mats);
  const sleeper = createSleeper(workshop.mats);
  const pilot = createPilot(workshop.mats, workshop.airship.pilotMount);

  scene.add(stoker.root, operator.root, kitten.root, engineer.root, sleeper.root);

  return { stoker, operator, kitten, engineer, sleeper, pilot };
}
