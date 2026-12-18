import * as THREE from "../vendor/three-bundle.min.js?v=03af6521d724";
import { createAstrolabeDialTexture } from "./textures.js?v=03af6521d724";
import { createCathedralWindowGlassMaterial, createWatchGlassMaterial } from "./shaders.js?v=03af6521d724";

const UP = new THREE.Vector3(0, 1, 0);

// GPU-instanced fastener & micro-hardware collector (renders hundreds of 3D rivets/bolts in 3 draw calls)
export function createHardwareCollector(mats) {
  const buckets = {
    rivet: [],
    bolt: [],
    stud: [],
  };
  const dummy = new THREE.Object3D();
  const quat = new THREE.Quaternion();
  const dir = new THREE.Vector3();

  function push(kind, pos, rotQuat, sx = 1, sy = sx, sz = sx) {
    dummy.position.copy(pos);
    if (rotQuat) dummy.quaternion.copy(rotQuat);
    else dummy.quaternion.identity();
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    buckets[kind].push(dummy.matrix.clone());
  }

  function addRivet(x, y, z, scale = 1, kind = "rivet") {
    push(kind, new THREE.Vector3(x, y, z), null, scale);
  }

  function addRivetLine(p0, p1, count, scale = 1, kind = "rivet") {
    const tmp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0.5 : i / (count - 1);
      tmp.lerpVectors(p0, p1, f);
      push(kind, tmp, null, scale);
    }
  }

  function addRivetRing(center, radius, count, axis = "y", scale = 1, kind = "rivet", parentMatrix = null) {
    const tmp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      if (axis === "y") {
        tmp.set(center.x + Math.cos(ang) * radius, center.y, center.z + Math.sin(ang) * radius);
      } else if (axis === "z") {
        tmp.set(center.x + Math.cos(ang) * radius, center.y + Math.sin(ang) * radius, center.z);
      } else {
        tmp.set(center.x, center.y + Math.cos(ang) * radius, center.z + Math.sin(ang) * radius);
      }
      if (parentMatrix) tmp.applyMatrix4(parentMatrix);
      push(kind, tmp, null, scale);
    }
  }

  function addOrientedBolt(pos, normal, scale = 1, kind = "bolt") {
    dir.copy(normal).normalize();
    quat.setFromUnitVectors(UP, dir);
    push(kind, pos, quat, scale);
  }

  function flush(scene) {
    const specs = [
      ["rivet", new THREE.SphereGeometry(0.022, 6, 5), mats.gold],
      ["bolt", new THREE.CylinderGeometry(0.026, 0.026, 0.022, 6), mats.slateTrim],
      ["stud", new THREE.OctahedronGeometry(0.024, 0), mats.cyanGlow],
    ];
    for (const [kind, geo, mat] of specs) {
      const list = buckets[kind];
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
      inst.instanceMatrix.needsUpdate = true;
      scene.add(inst);
    }
  }

  return { addRivet, addRivetLine, addRivetRing, addOrientedBolt, flush };
}

// Add watchmaker-grade machined bosses, hex axle nut, hub bolt circle, and double-sided rim detail to a gear
export function addGearDetail(group, radius, thickness, spokes, bodyMat, rimMat) {
  const hubR = radius * 0.22;
  const accentMat = rimMat ?? bodyMat;

  // Rear rim bezel so gears read cleanly from angled perspectives
  const backRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.74, thickness * 0.18, 8, 28),
    accentMat
  );
  backRim.position.z = -thickness * 0.35;
  group.add(backRim);

  // Inner recessed collar around spoke root
  if (spokes > 0 && radius >= 0.45) {
    const innerRim = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.31, thickness * 0.14, 8, 24),
      accentMat
    );
    innerRim.position.z = thickness * 0.32;
    group.add(innerRim);
  }

  // Hexagonal axle locking nut & protruding steel shaft cap
  const hexNut = new THREE.Mesh(
    new THREE.CylinderGeometry(hubR * 0.64, hubR * 0.64, thickness * 1.85, 6),
    bodyMat
  );
  hexNut.rotation.x = Math.PI / 2;
  group.add(hexNut);

  const axlePin = new THREE.Mesh(
    new THREE.CylinderGeometry(hubR * 0.28, hubR * 0.28, thickness * 2.15, 10),
    accentMat
  );
  axlePin.rotation.x = Math.PI / 2;
  group.add(axlePin);

  // Machined bolt studs encircling the hub collar on larger gears
  if (radius >= 0.5) {
    const boltCount = Math.min(8, Math.max(4, spokes || 6));
    const boltGeo = new THREE.CylinderGeometry(radius * 0.022, radius * 0.022, thickness * 0.35, 6);
    boltGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < boltCount; i++) {
      const a = (i / boltCount) * Math.PI * 2;
      const b = new THREE.Mesh(boltGeo, bodyMat);
      b.position.set(Math.cos(a) * hubR * 0.84, Math.sin(a) * hubR * 0.84, thickness * 0.72);
      group.add(b);
    }
  }
}

// ---- 1. ARCHITECTURE: Gothic Windows, Columns, Truss Girder, Travelling Hoist, Catwalk & Floor Grates ----
export function buildArchitectureDetails(scene, mats, hw) {
  const archGroup = new THREE.Group();

  // A. Floor Brass Inspection Trench Grates, Bolted Junction Plates & Back Wall Baseboard Curb
  const floorGrateMat = new THREE.MeshStandardMaterial({
    color: 0x131d2d,
    metalness: 0.78,
    roughness: 0.34,
  });
  const grateBarGeo = new THREE.BoxGeometry(0.04, 0.016, 0.22);
  for (const [xStart, xEnd] of [[-6.8, -4.1], [-3.2, -0.45], [0.45, 4.8], [5.6, 8.1]]) {
    const len = xEnd - xStart;
    const cx = (xStart + xEnd) / 2;
    // Twin brass trench curb rails flanking the glowing floor channel at z = 1.15
    for (const dz of [-0.12, 0.12]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.018, 0.028), mats.goldDark);
      rail.position.set(cx, 0.009, 1.15 + dz);
      archGroup.add(rail);
    }
    // Cross-slat grate bars
    const count = Math.floor(len / 0.24);
    for (let i = 0; i <= count; i++) {
      const gx = xStart + 0.12 + (i / Math.max(1, count)) * (len - 0.24);
      const slat = new THREE.Mesh(grateBarGeo, floorGrateMat);
      slat.position.set(gx, 0.012, 1.15);
      archGroup.add(slat);
    }
  }

  // Bolted octagonal floor conduit junction plates at every machine tap along z = 1.15
  const plateGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.024, 8);
  const plateRingGeo = new THREE.TorusGeometry(0.18, 0.014, 6, 16);
  plateRingGeo.rotateX(Math.PI / 2);
  for (const jx of [-7.2, -3.7, 0.0, 5.25, 6.85, 8.45]) {
    const plate = new THREE.Mesh(plateGeo, mats.slateTrim);
    plate.position.set(jx, 0.012, 1.15);
    archGroup.add(plate);
    const ring = new THREE.Mesh(plateRingGeo, mats.goldDark);
    ring.position.set(jx, 0.025, 1.15);
    archGroup.add(ring);
    hw.addRivetRing(new THREE.Vector3(jx, 0.028, 1.15), 0.19, 4, "y", 0.72, "bolt");
  }

  // Chamfered architectural stone baseboard plinth along cathedral back wall
  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(28, 0.42, 0.44), mats.obsidianDark);
  baseboard.position.set(0, 0.21, -4.78);
  archGroup.add(baseboard);
  const baseboardCap = new THREE.Mesh(new THREE.BoxGeometry(28, 0.06, 0.5), mats.goldDark);
  baseboardCap.position.set(0, 0.44, -4.78);
  archGroup.add(baseboardCap);

  // B. Gothic Window Surround Moldings, Voussoir Keystones, Sub-Lancet Arches & Dressed Sills
  const windowSpecs = [
    [-7.4, 1.6, 2.25, 6.35],
    [-1.85, 1.5, 1.68, 6.65],
    [1.85, 1.5, 1.68, 6.65],
    [7.4, 1.6, 2.25, 6.35],
  ];
  const bookMatA = new THREE.MeshStandardMaterial({ color: 0x3b222a, roughness: 0.62 });
  const bookMatB = new THREE.MeshStandardMaterial({ color: 0x1d3544, roughness: 0.62 });
  const windowGlassMat = createCathedralWindowGlassMaterial();

  for (const [cx, bottomY, halfW, archStartY] of windowSpecs) {
    const wGroup = new THREE.Group();
    wGroup.position.set(cx, 0, -5.06);

    // Arched leaded-glass cathedral glazing pane tucked directly behind the iron mullions
    const paneShape = new THREE.Shape();
    paneShape.moveTo(-halfW, bottomY);
    paneShape.lineTo(-halfW, archStartY);
    paneShape.absarc(0, archStartY, halfW, Math.PI, 0, true);
    paneShape.lineTo(halfW, bottomY);
    paneShape.closePath();
    const pane = new THREE.Mesh(new THREE.ShapeGeometry(paneShape, 24), windowGlassMat);
    pane.position.z = -0.28;
    wGroup.add(pane);

    // Projecting stone sill + twin molded support corbels
    const sill = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.34, 0.16, 0.56), mats.slateTrim);
    sill.position.set(0, bottomY - 0.05, 0.12);
    wGroup.add(sill);
    const sillLip = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.4, 0.045, 0.62), mats.goldDark);
    sillLip.position.set(0, bottomY + 0.04, 0.12);
    wGroup.add(sillLip);

    for (const sx of [-halfW * 0.72, halfW * 0.72]) {
      const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.34), mats.obsidian);
      corbel.position.set(sx, bottomY - 0.24, 0.04);
      wGroup.add(corbel);
    }

    // Carved keystone block at the apex of each gothic arch + flanking voussoir teeth
    const apexY = archStartY + halfW + 0.08;
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.24), mats.slateTrim);
    keystone.position.set(0, apexY, 0.06);
    wGroup.add(keystone);
    const keyTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.28), mats.gold);
    keyTrim.position.set(0, apexY, 0.07);
    wGroup.add(keyTrim);

    // Radial stone voussoir blocks stepping down both sides of the arch
    const voussoirCount = 9;
    for (let v = 1; v < voussoirCount; v++) {
      const ang = (v / voussoirCount) * Math.PI;
      if (Math.abs(ang - Math.PI / 2) < 0.18) continue;
      const vx = Math.cos(ang) * (halfW + 0.12);
      const vy = archStartY + Math.sin(ang) * (halfW + 0.12);
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.16), mats.obsidianDark);
      block.position.set(vx, vy, 0.02);
      block.rotation.z = ang - Math.PI / 2;
      wGroup.add(block);
    }

    // Twin gothic sub-arches inside the upper tracery beneath the rose medallion
    const subR = halfW * 0.46;
    for (const side of [-1, 1]) {
      const subCurve = new THREE.EllipseCurve(
        side * halfW * 0.5,
        archStartY - 0.15,
        subR,
        subR * 0.85,
        0,
        Math.PI,
        false,
        0
      );
      const pts = subCurve.getPoints(16).map((p) => new THREE.Vector3(p.x, p.y, -0.18));
      const subArch = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.03, 6, false),
        mats.obsidian
      );
      wGroup.add(subArch);
    }

    // Quatrefoil brass cusps orbiting the rose wheel
    const roseY = archStartY + halfW * 0.45;
    const roseR = halfW * 0.34;
    for (let q = 0; q < 6; q++) {
      const qa = (q / 6) * Math.PI * 2;
      const cusp = new THREE.Mesh(new THREE.TorusGeometry(roseR * 0.22, 0.016, 6, 12), mats.goldDark);
      cusp.position.set(Math.cos(qa) * roseR * 0.72, roseY + Math.sin(qa) * roseR * 0.72, -0.16);
      wGroup.add(cusp);
    }

    // Subtle scientific props resting along the deep window sills
    const flaskBase = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 10), mats.glass);
    flaskBase.position.set(-halfW * 0.55, bottomY + 0.14, 0.14);
    const flaskGlow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.emeraldGlow);
    flaskGlow.position.set(-halfW * 0.55, bottomY + 0.11, 0.14);
    wGroup.add(flaskBase, flaskGlow);

    const book1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.22), bookMatA);
    book1.position.set(halfW * 0.52, bottomY + 0.09, 0.14);
    book1.rotation.y = 0.18;
    const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.2), bookMatB);
    book2.position.set(halfW * 0.5, bottomY + 0.145, 0.13);
    book2.rotation.y = -0.12;
    wGroup.add(book1, book2);

    archGroup.add(wGroup);
  }

  // C. Fluted Columns, Cast-Iron Spandrel Knee-Braces, Wall Conduits & Central Cathedral Clock
  for (const px of [-10.2, -4.35, 0.0, 4.35, 10.2]) {
    const isCenter = px === 0.0;
    const colW = isCenter ? 0.46 : 0.68;

    // Stepped lower pedestal skirt + anchor bolts
    const subPlinth = new THREE.Mesh(new THREE.BoxGeometry(colW * 1.72, 0.22, 1.12), mats.obsidianDark);
    subPlinth.position.set(px, 0.11, -5.0);
    archGroup.add(subPlinth);
    for (const bx of [-colW * 0.68, colW * 0.68]) {
      hw.addOrientedBolt(new THREE.Vector3(px + bx, 0.24, -4.52), UP, 1.3);
    }

    // Vertical recessed fluting pilasters on column faces
    for (const fx of [-colW * 0.34, colW * 0.34]) {
      const flute = new THREE.Mesh(new THREE.BoxGeometry(0.075, 8.6, 0.08), mats.slateTrim);
      flute.position.set(px + fx, 4.95, -4.64);
      archGroup.add(flute);
    }

    // Cast-iron arched spandrel knee-braces curving from column capital into overhead girder
    const sides = px <= -9 ? [1] : px >= 9 ? [-1] : [-1, 1];
    for (const side of sides) {
      const brace = new THREE.Group();
      brace.position.set(px + side * (colW * 0.5), 9.25, -4.85);

      const braceCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -1.35, 0),
        new THREE.Vector3(side * 0.42, -0.58, 0),
        new THREE.Vector3(side * 1.25, 0, 0),
      ]);
      const chord = new THREE.Mesh(new THREE.TubeGeometry(braceCurve, 14, 0.065, 8, false), mats.slateTrim);
      brace.add(chord);

      const goldChord = new THREE.Mesh(new THREE.TubeGeometry(braceCurve, 14, 0.032, 6, false), mats.goldDark);
      goldChord.position.z = 0.065;
      brace.add(goldChord);

      // Decorative pierced iron spandrel ring tucked inside the knee brace
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 16), mats.goldDark);
      ring.position.set(side * 0.38, -0.36, 0);
      brace.add(ring);

      archGroup.add(brace);
    }

    // Rivets along column capitals
    hw.addRivetLine(
      new THREE.Vector3(px - colW * 0.45, 7.6, -4.54),
      new THREE.Vector3(px + colW * 0.45, 7.6, -4.54),
      4,
      0.95
    );
  }

  // Twin Brass Wall Conduit Risers & Junction Boxes on Columns ±4.35
  for (const cx of [-4.35, 4.35]) {
    const side = cx < 0 ? 1 : -1;
    const pipeX = cx + side * 0.44;
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 8.8, 8), mats.goldDark);
    riser.position.set(pipeX, 4.6, -4.72);
    archGroup.add(riser);

    for (const cy of [1.6, 3.8, 6.2, 8.2]) {
      const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 6, 12), mats.obsidian);
      clamp.rotation.x = Math.PI / 2;
      clamp.position.set(pipeX, cy, -4.72);
      archGroup.add(clamp);
    }

    // Wall junction box with tiny status jewel
    const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.2), mats.obsidianDark);
    jBox.position.set(pipeX, 2.75, -4.68);
    archGroup.add(jBox);
    const jTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.04), mats.goldDark);
    jTrim.position.set(pipeX, 2.75, -4.58);
    archGroup.add(jTrim);
    hw.addRivet(pipeX, 2.84, -4.55, 1.0, "stud");
  }

  // Grand Cathedral Sidereal Astrolabe / Observatory Clock mounted on center column (x=0, y=7.65)
  const astrolabeGroup = new THREE.Group();
  astrolabeGroup.position.set(0, 7.62, -4.48);
  const astroCase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.2, 28), mats.obsidian);
  astroCase.rotation.x = Math.PI / 2;
  astrolabeGroup.add(astroCase);
  const astroBezel = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.055, 12, 32), mats.gold);
  astroBezel.position.z = 0.09;
  astrolabeGroup.add(astroBezel);
  const astroDial = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 32),
    new THREE.MeshBasicMaterial({ map: createAstrolabeDialTexture(), toneMapped: false })
  );
  astroDial.position.z = 0.105;
  astrolabeGroup.add(astroDial);

  // Rotating brass celestial rete ring + sweeping hour & minute hands
  const astroRete = new THREE.Group();
  astroRete.position.z = 0.118;
  const reteRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.015, 6, 24), mats.gold);
  reteRing.position.y = 0.05;
  astroRete.add(reteRing);
  const reteCross = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.68, 0.012), mats.goldDark);
  astroRete.add(reteCross);
  astrolabeGroup.add(astroRete);

  const hourHand = new THREE.Group();
  hourHand.position.z = 0.125;
  const hourBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.28, 0.012), mats.gold);
  hourBar.position.y = 0.12;
  hourHand.add(hourBar);
  astrolabeGroup.add(hourHand);

  const minuteHand = new THREE.Group();
  minuteHand.position.z = 0.132;
  const minBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.4, 0.012), mats.cyanGlow);
  minBar.position.y = 0.17;
  minuteHand.add(minBar);
  astrolabeGroup.add(minuteHand);

  const astroCap = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mats.gold);
  astroCap.position.z = 0.14;
  astrolabeGroup.add(astroCap);

  // Convex optical watch-glass crystal dome over the astrolabe face
  const astroGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.51, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
    createWatchGlassMaterial()
  );
  astroGlass.scale.set(1, 1, 0.38);
  astroGlass.rotation.x = Math.PI / 2;
  astroGlass.position.z = 0.05;
  astrolabeGroup.add(astroGlass);

  // Crown finial & pendant drop adorning the cathedral clock casing
  const astroFinial = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 10), mats.gold);
  astroFinial.position.set(0, 0.7, 0);
  astrolabeGroup.add(astroFinial);
  const astroDrop = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 8), mats.goldDark);
  astroDrop.rotation.x = Math.PI;
  astroDrop.position.set(0, -0.68, 0);
  astrolabeGroup.add(astroDrop);
  archGroup.add(astrolabeGroup);

  // Far-corner workshop storytelling props (stamped supply crate left-rear, brass cable spool right-rear)
  const crate = new THREE.Group();
  crate.position.set(-9.45, 0.32, -1.75);
  crate.rotation.y = 0.32;
  const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.64, 0.64), mats.obsidianDark);
  crate.add(crateBox);
  const crateTrim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.68), mats.goldDark);
  crateTrim.position.y = 0.28;
  crate.add(crateTrim);
  const crateTrimBot = crateTrim.clone();
  crateTrimBot.position.y = -0.28;
  crate.add(crateTrimBot);
  const crateSeal = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), mats.cyanGlow);
  crateSeal.position.set(0, 0.02, 0.33);
  crate.add(crateSeal);
  archGroup.add(crate);

  const cableSpool = new THREE.Group();
  cableSpool.position.set(9.75, 0.36, -1.55);
  cableSpool.rotation.y = -0.45;
  for (const fx of [-0.22, 0.22]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 16), mats.slateTrim);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = fx;
    cableSpool.add(flange);
  }
  const copperDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0xc27736, metalness: 0.85, roughness: 0.3 })
  );
  copperDrum.rotation.z = Math.PI / 2;
  cableSpool.add(copperDrum);
  archGroup.add(cableSpool);

  // D. Overhead Warren-Truss Bridge Girder + Riveted Flanges + Travelling Pulley Hoist Trolley
  const trussTop = new THREE.Mesh(new THREE.BoxGeometry(24, 0.14, 0.96), mats.slateTrim);
  trussTop.position.set(0, 10.32, -4.85);
  archGroup.add(trussTop);
  const trussTopGold = new THREE.Mesh(new THREE.BoxGeometry(24, 0.045, 1.0), mats.goldDark);
  trussTopGold.position.set(0, 10.4, -4.85);
  archGroup.add(trussTopGold);

  // Diagonal Warren-truss steel lattice struts + brass gusset plates between y=9.6 and y=10.32
  const strutGeo = new THREE.BoxGeometry(0.08, 1.18, 0.12);
  const gussetGeo = new THREE.BoxGeometry(0.28, 0.22, 0.16);
  for (let i = -10; i < 10; i++) {
    const xA = i * 1.1;
    const xB = (i + 1) * 1.1;
    const diag = new THREE.Mesh(strutGeo, mats.slateTrim);
    diag.position.set((xA + xB) / 2, 9.96, -4.44);
    diag.rotation.z = i % 2 === 0 ? 0.84 : -0.84;
    archGroup.add(diag);

    const gusset = new THREE.Mesh(gussetGeo, mats.goldDark);
    gusset.position.set(xA, i % 2 === 0 ? 9.54 : 10.26, -4.44);
    archGroup.add(gusset);
  }
  // Long rivet row running across the front face of the lower overhead beam
  hw.addRivetLine(new THREE.Vector3(-11.2, 9.6, -4.38), new THREE.Vector3(11.2, 9.6, -4.38), 36, 1.05);

  // Wheeled Travelling Overhead Crane Hoist Trolley suspended from beam (x = -3.1, clear of banner & airship)
  const trolley = new THREE.Group();
  trolley.position.set(-3.1, 9.15, -4.45);
  const trolleyCarriage = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.56), mats.obsidian);
  trolley.add(trolleyCarriage);
  const carriageTrim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.6), mats.gold);
  carriageTrim.position.y = -0.15;
  trolley.add(carriageTrim);

  for (const wx of [-0.32, 0.32]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14), mats.goldDark);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.22, 0.22);
    trolley.add(wheel);
  }
  const hoistDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.38, 14), mats.goldDark);
  hoistDrum.rotation.z = Math.PI / 2;
  hoistDrum.position.set(0, -0.26, 0.04);
  trolley.add(hoistDrum);

  const hoistChain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 6), mats.goldDark);
  hoistChain.position.set(0, -0.86, 0.04);
  trolley.add(hoistChain);
  const pulleyBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.12), mats.obsidian);
  pulleyBlock.position.set(0, -1.48, 0.04);
  trolley.add(pulleyBlock);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 8, 14, Math.PI * 1.4), mats.gold);
  hook.position.set(0, -1.68, 0.04);
  hook.rotation.z = Math.PI * 0.85;
  trolley.add(hook);
  archGroup.add(trolley);

  // E. Left Mezzanine Catwalk Under-Braces, Mid-Rail, Toe-Board & Pressure Bottles
  const catDetail = new THREE.Group();
  catDetail.position.set(-8.6, 4.45, -4.1);

  const midRail = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.032, 0.032), mats.slateTrim);
  midRail.position.set(0, 0.34, 0.52);
  catDetail.add(midRail);
  const toeKick = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.09, 0.03), mats.goldDark);
  toeKick.position.set(0, 0.1, 0.54);
  catDetail.add(toeKick);

  // Brass stanchion ball finials
  for (let i = -3; i <= 3; i++) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mats.gold);
    finial.position.set(i * 0.62, 0.69, 0.52);
    catDetail.add(finial);
  }
  // Diagonal cast-iron under-brackets anchoring catwalk to back wall
  for (const bx of [-1.65, 0, 1.65]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.09), mats.slateTrim);
    bracket.position.set(bx, -0.45, 0.05);
    bracket.rotation.x = 0.72;
    catDetail.add(bracket);
  }
  // Paired brass pressure cylinders stored on far-left mezzanine deck
  for (const [tx, tz, h] of [[-1.55, 0.05, 0.74], [-1.28, -0.04, 0.62]]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, h, 12), mats.goldDark);
    tank.position.set(tx, h / 2 + 0.07, tz);
    catDetail.add(tank);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.12, 8), mats.gold);
    neck.position.set(tx, h + 0.12, tz);
    catDetail.add(neck);
  }
  archGroup.add(catDetail);

  // F. Ornate Brass Lantern Cages & Scrolled Sconce Backplates (positioned cleanly behind airship flight lane)
  for (const [lx, ly, lz] of [[-5.75, 9.4, -3.15], [5.75, 9.4, -3.15]]) {
    // Ceiling mounting rosette
    const rosette = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.14, 12), mats.gold);
    rosette.position.set(lx, ly + 0.04, lz);
    archGroup.add(rosette);
  }

  for (const sx of [-4.35, 4.35]) {
    const sGroup = new THREE.Group();
    sGroup.position.set(sx, 5.2, -4.5);
    const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.06, 8), mats.obsidian);
    backplate.rotation.x = Math.PI / 2;
    backplate.position.set(0, 0, -0.18);
    sGroup.add(backplate);
    const backTrim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 6, 16), mats.gold);
    backTrim.position.set(0, 0, -0.15);
    sGroup.add(backTrim);

    // Lantern cage & flared miniature hood around the glowing amber sconce crystal
    const sconceHood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 8), mats.obsidian);
    sconceHood.position.set(0, 0.34, 0.24);
    sGroup.add(sconceHood);
    const sconceRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 6, 14), mats.gold);
    sconceRing.rotation.x = Math.PI / 2;
    sconceRing.position.set(0, 0.12, 0.24);
    sGroup.add(sconceRing);
    for (let r = 0; r < 4; r++) {
      const ra = (r * Math.PI) / 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.38, 6), mats.goldDark);
      rib.position.set(Math.cos(ra) * 0.19, 0.12, 0.24 + Math.sin(ra) * 0.19);
      sGroup.add(rib);
    }
    archGroup.add(sGroup);
  }

  scene.add(archGroup);
  return { windowGlassMat, astroRete, hourHand, minuteHand };
}

// Enhance swaying pendant lanterns directly on their pivots so cage struts sway with the lantern
export function enhancePendantLanterns(lanterns, mats) {
  for (const l of lanterns) {
    // 4 protective brass cage ribs + equatorial guard hoop around glass globe
    const midHoop = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.018, 6, 16), mats.gold);
    midHoop.rotation.x = Math.PI / 2;
    midHoop.position.y = -2.24;
    l.pivot.add(midHoop);

    const botHoop = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 6, 16), mats.gold);
    botHoop.rotation.x = Math.PI / 2;
    botHoop.position.y = -2.51;
    l.pivot.add(botHoop);

    for (let r = 0; r < 4; r++) {
      const a = (r * Math.PI) / 2 + Math.PI / 4;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), mats.goldDark);
      bar.position.set(Math.cos(a) * 0.28, -2.23, Math.sin(a) * 0.28);
      l.pivot.add(bar);
    }

    // Fluted brass crown collar & chain links along suspension stem
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.18, 10), mats.goldDark);
    gallery.position.y = -1.56;
    l.pivot.add(gallery);
    for (let k = 0; k < 7; k++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 5, 10), mats.gold);
      link.position.y = -0.18 - k * 0.21;
      link.rotation.y = (k % 2) * (Math.PI / 2);
      l.pivot.add(link);
    }
  }
}

// ---- 2. FIREBOX No. 1 & COAL BUNKER DETAILS ----
export function buildFireboxDetails(fireboxGroup, coalPile, mats, hw) {
  fireboxGroup.updateMatrixWorld(true);
  const fbMat = fireboxGroup.matrixWorld;

  // A. Riveted iron plating lap seam + circumferential rivet bands around boiler drum
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.05), mats.slateTrim);
  seam.position.set(-0.62, 1.72, 0.66);
  seam.rotation.y = -0.75;
  fireboxGroup.add(seam);

  hw.addRivetRing(new THREE.Vector3(0, 0.42, 0), 0.99, 14, "y", 0.95, "rivet", fbMat);
  hw.addRivetRing(new THREE.Vector3(0, 1.85, 0), 0.98, 14, "y", 0.95, "rivet", fbMat);
  hw.addRivetRing(new THREE.Vector3(0, 3.05, 0), 0.91, 14, "y", 0.92, "rivet", fbMat);

  // B. Twin Swung-Open Articulated Cast-Iron Firebox Doors (leaving flames 100% visible!)
  for (const side of [-1, 1]) {
    const hingeGroup = new THREE.Group();
    hingeGroup.position.set(side * 0.56, 1.0, 1.0);
    // Open outward ~112 degrees so doors frame the roaring furnace portal dramatically
    hingeGroup.rotation.y = side * 1.92;

    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.86, 0.065), mats.slateTrim);
    leaf.position.set(-side * 0.23, 0, 0);
    hingeGroup.add(leaf);

    const border = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.88, 0.03), mats.goldDark);
    border.position.set(-side * 0.23, 0, 0.025);
    hingeGroup.add(border);

    // Recessed ventilation damper rosette on each door face
    const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12), mats.gold);
    damper.rotation.x = Math.PI / 2;
    damper.position.set(-side * 0.23, 0.08, 0.045);
    hingeGroup.add(damper);

    // Brass pintle hinges & door latch handle
    for (const hy of [-0.26, 0.26]) {
      const pintle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 8), mats.gold);
      pintle.position.set(0, hy, 0.02);
      hingeGroup.add(pintle);
    }
    const latch = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 6, 12), mats.gold);
    latch.position.set(-side * 0.42, -0.05, 0.055);
    hingeGroup.add(latch);

    fireboxGroup.add(hingeGroup);
  }

  // C. Recessed Ash-Pit Drawer beneath the furnace hearth
  const ashDrawer = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.22), mats.obsidianDark);
  ashDrawer.position.set(0, 0.3, 1.0);
  fireboxGroup.add(ashDrawer);
  const ashSlit = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.045, 0.04),
    mats.amberGlow
  );
  ashSlit.position.set(0, 0.36, 1.1);
  fireboxGroup.add(ashSlit);
  const ashPull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.05), mats.gold);
  ashPull.position.set(0, 0.25, 1.12);
  fireboxGroup.add(ashPull);

  // D. Chimney Flue Assembly: Bolted Base Flange, Copper Heat-Exchanger Coil & Flue Damper Lever
  const stackFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.1, 14), mats.slateTrim);
  stackFlange.position.y = 3.68;
  fireboxGroup.add(stackFlange);

  const coilPts = [];
  for (let i = 0; i <= 32; i++) {
    const f = i / 32;
    const ang = f * Math.PI * 2 * 3.0;
    coilPts.push(new THREE.Vector3(Math.cos(ang) * 0.41, 3.82 + f * 0.68, Math.sin(ang) * 0.41));
  }
  const copperCoil = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 40, 0.026, 6, false),
    mats.goldDark
  );
  fireboxGroup.add(copperCoil);

  // Flue damper lever & counterweight
  const damperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6), mats.gold);
  damperRod.rotation.z = Math.PI / 2 - 0.35;
  damperRod.position.set(0.45, 4.32, 0.12);
  fireboxGroup.add(damperRod);
  const damperWeight = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), mats.gold);
  damperWeight.position.set(0.7, 4.22, 0.12);
  fireboxGroup.add(damperWeight);

  // E. Side Glass Water-Level Sight Tube (right shoulder of firebox)
  const sightGroup = new THREE.Group();
  sightGroup.position.set(0.84, 2.32, 0.48);
  sightGroup.rotation.y = 0.55;
  for (const sy of [-0.36, 0.36]) {
    const cock = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 8), mats.gold);
    cock.rotation.z = Math.PI / 2;
    cock.position.set(-0.08, sy, 0);
    sightGroup.add(cock);
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.06, 6), mats.goldDark);
    nut.position.set(0.02, sy, 0);
    sightGroup.add(nut);
  }
  const sightTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.68, 10), mats.glass);
  sightTube.position.set(0.02, 0, 0);
  sightGroup.add(sightTube);
  const sightWater = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 8), mats.cyanGlow);
  sightWater.position.set(0.02, -0.1, 0);
  sightGroup.add(sightWater);
  fireboxGroup.add(sightGroup);

  // Weighted brass safety pressure pop-valve on left dome shoulder
  const safetyStem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.28, 10), mats.goldDark);
  safetyStem.position.set(-0.56, 3.48, 0.35);
  fireboxGroup.add(safetyStem);
  const safetyCap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 10), mats.gold);
  safetyCap.position.set(-0.56, 3.68, 0.35);
  fireboxGroup.add(safetyCap);

  // F. Hopper Bucket Reinforcing Hoops & Arched Iron Bail Handle (left side)
  const hopperBand = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.022, 6, 14), mats.goldDark);
  hopperBand.rotation.x = Math.PI / 2;
  hopperBand.position.set(-1.12, 1.05, 0.15);
  fireboxGroup.add(hopperBand);
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 6, 18, Math.PI), mats.goldDark);
  bail.position.set(-1.12, 1.52, 0.15);
  bail.rotation.x = -0.35;
  fireboxGroup.add(bail);

  // Forged Iron Firebox Tool Rack (coal poker + rake leaning beside far-left flank)
  const poker = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 1.45, 6), mats.slateTrim);
  poker.position.set(-1.02, 0.72, 0.72);
  poker.rotation.z = -0.12;
  fireboxGroup.add(poker);
  const pokerRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), mats.gold);
  pokerRing.position.set(-0.93, 1.44, 0.72);
  fireboxGroup.add(pokerRing);

  // G. Coal Bunker Gussets, Side Carry Handles, Rim Rivets & Stray Coal Nuggets
  // (Keep bunker rim strictly at Y=0.24 so Bulldog shovel arc clears cleanly!)
  coalPile.updateMatrixWorld(true);
  hw.addRivetRing(new THREE.Vector3(0, 0.22, 0), 0.42, 8, "y", 0.82, "rivet", coalPile.matrixWorld);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 6, 10, Math.PI), mats.gold);
    handle.position.set(side * 0.4, 0.14, 0);
    handle.rotation.z = -side * Math.PI / 2;
    handle.rotation.x = Math.PI / 2;
    coalPile.add(handle);
  }
  const strayCoalMat = new THREE.MeshStandardMaterial({ color: 0x151b26, metalness: 0.38, roughness: 0.56 });
  for (const [sx, sz, r] of [[-0.48, 0.24, 0.055], [0.46, 0.28, 0.048], [0.22, 0.48, 0.042], [-0.28, 0.46, 0.05]]) {
    const chunk = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), strayCoalMat);
    chunk.position.set(sx, r * 0.65, sz);
    chunk.rotation.set(sx * 4, sz * 6, 0.5);
    coalPile.add(chunk);
  }
}

// ---- 3. MAINSPRING REACTOR DETAILS (Flyball Governor, Turnbuckles, Measurement Rings, Condenser) ----
export function buildMainspringDetails(mainspringGroup, mats, hw) {
  mainspringGroup.updateMatrixWorld(true);
  const msMat = mainspringGroup.matrixWorld;

  // A. 4 Heavy Bolted Cast-Iron Mounting Feet + Floor Anchor Bolts
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.42), mats.slateTrim);
    foot.position.set(Math.cos(ang) * 1.24, 0.11, Math.sin(ang) * 1.24);
    foot.rotation.y = -ang + Math.PI / 2;
    mainspringGroup.add(foot);
    const boltPos = new THREE.Vector3(Math.cos(ang) * 1.34, 0.23, Math.sin(ang) * 1.34).applyMatrix4(msMat);
    hw.addOrientedBolt(boltPos, UP, 1.25);
  }

  // Rivet collars around lower & upper brass rings
  hw.addRivetRing(new THREE.Vector3(0, 0.52, 0), 1.15, 16, "y", 0.9, "rivet", msMat);
  hw.addRivetRing(new THREE.Vector3(0, 2.94, 0), 1.09, 16, "y", 0.9, "rivet", msMat);

  // B. Knurled Brass Turnbuckles & Hex End-Nuts on the 4 Vertical Chamber Struts
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const sx = Math.cos(ang) * 0.99;
    const sz = Math.sin(ang) * 0.99;

    const turnbuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.34, 6), mats.gold);
    turnbuckle.position.set(sx, 1.72, sz);
    mainspringGroup.add(turnbuckle);

    for (const ny of [0.64, 2.8]) {
      const hexCap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.12, 6), mats.goldDark);
      hexCap.position.set(sx, ny, sz);
      mainspringGroup.add(hexCap);
    }
  }

  // Horizontal graduated brass measurement rings framing the bioluminescent DNA helix
  for (const my of [1.14, 1.72, 2.3]) {
    const mRing = new THREE.Mesh(new THREE.TorusGeometry(0.955, 0.018, 6, 32), mats.goldDark);
    mRing.rotation.x = Math.PI / 2;
    mRing.position.y = my;
    mainspringGroup.add(mRing);
  }

  // C. Spinning Centrifugal Flyball Governor atop the Champagne-Gold Dome (clear of dome apex y=4.38 & conduit y=5.05)
  const governorHub = new THREE.Group();
  governorHub.position.set(0, 4.76, 0);

  // Ceramic/glass plasma corona insulator discs ringing the apex spire
  for (const iy of [-0.22, -0.1, 0.02]) {
    const disc = new THREE.Mesh(new THREE.TorusGeometry(0.18 - Math.abs(iy) * 0.18, 0.024, 8, 18), mats.cyanGlow);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = iy;
    governorHub.add(disc);
  }

  const governorArms = [];
  for (const side of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.055, 0.12, 0);

    const upperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6), mats.gold);
    upperRod.position.set(side * 0.14, -0.11, 0);
    upperRod.rotation.z = side * 0.85;
    armPivot.add(upperRod);

    const lowerLink = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.28, 6), mats.goldDark);
    lowerLink.position.set(side * 0.14, -0.29, 0);
    lowerLink.rotation.z = -side * 0.92;
    armPivot.add(lowerLink);

    const flyweight = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), mats.gold);
    flyweight.position.set(side * 0.29, -0.21, 0);
    armPivot.add(flyweight);

    const eqRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.014, 6, 14), mats.obsidian);
    eqRing.rotation.x = Math.PI / 2;
    eqRing.position.set(side * 0.29, -0.21, 0);
    armPivot.add(eqRing);

    governorHub.add(armPivot);
    governorArms.push({ armPivot, side });
  }
  mainspringGroup.add(governorHub);

  // D. Side Condenser / Piston Column Craftsmanship: Lubricator Oil-Cup, Inner Copper Coil & Feed Tube
  const oilCupStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 8), mats.goldDark);
  oilCupStem.position.set(1.52, 2.54, 0.92);
  mainspringGroup.add(oilCupStem);
  const oilCupGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.18, 12), mats.glass);
  oilCupGlass.position.set(1.52, 2.68, 0.92);
  mainspringGroup.add(oilCupGlass);
  const oilCap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 12), mats.gold);
  oilCap.position.set(1.52, 2.79, 0.92);
  mainspringGroup.add(oilCap);

  // Vertical guard rods framing the piston glass cylinder
  for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.54, 6), mats.goldDark);
    rod.position.set(1.52 + Math.cos(ang) * 0.27, 1.65, 0.92 + Math.sin(ang) * 0.27);
    mainspringGroup.add(rod);
  }

  // Feed manifold elbow connecting piston bottom into mainspring base with hex union nut
  const feedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.52, 0.86, 0.92),
    new THREE.Vector3(1.52, 0.42, 0.92),
    new THREE.Vector3(1.05, 0.36, 0.52),
  ]);
  const feedPipe = new THREE.Mesh(new THREE.TubeGeometry(feedCurve, 16, 0.045, 8, false), mats.goldDark);
  mainspringGroup.add(feedPipe);
  const unionNut = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 6), mats.gold);
  unionNut.position.set(1.52, 0.64, 0.92);
  mainspringGroup.add(unionNut);

  // Brass crank journal boss on piston cylinder base
  const pistonPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.82, 12), mats.obsidian);
  pistonPlinth.position.set(1.52, 0.41, 0.92);
  mainspringGroup.add(pistonPlinth);

  return { governorHub, governorArms };
}

// ---- 4. COMMIT TELEGRAPH CONSOLE DETAILS (Cabinetry, Switchboard, Banker's Lamp, Solenoids, Genomics Rack) ----
export function buildTelegraphDetails(telegraphGroup, mats, hw) {
  telegraphGroup.updateMatrixWorld(true);
  const tgMat = telegraphGroup.matrixWorld;

  // A. Sculpted Desk Cabinetry: Lower Brass Foot-Stretcher, Leg Collars, Corner Guards & Drawer Frames
  const stretcherBack = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.55, 8), mats.goldDark);
  stretcherBack.rotation.z = Math.PI / 2;
  stretcherBack.position.set(0, 0.28, -0.48);
  telegraphGroup.add(stretcherBack);

  for (const lx of [-1.3, 1.3]) {
    const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 8), mats.goldDark);
    sideBar.rotation.x = Math.PI / 2;
    sideBar.position.set(lx, 0.28, 0);
    telegraphGroup.add(sideBar);
    for (const lz of [-0.48, 0.48]) {
      const midCollar = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.018, 6, 12), mats.gold);
      midCollar.rotation.x = Math.PI / 2;
      midCollar.position.set(lx, 0.96, lz);
      telegraphGroup.add(midCollar);
    }
  }

  // Brass corner bumper plates on desktop + beveled drawer frame plates on right pedestal
  for (const [cx, cz] of [[-1.47, 0.62], [1.47, 0.62], [-1.47, -0.62], [1.47, -0.62]]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), mats.gold);
    corner.position.set(cx, 1.35, cz);
    telegraphGroup.add(corner);
  }
  for (const dy of [0.5, 0.8, 1.1]) {
    const drawerFace = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.03), mats.slateTrim);
    drawerFace.position.set(0.86, dy, 0.515);
    telegraphGroup.add(drawerFace);
  }

  // B. Instrument Switchboard Backboard Riser (centered cleanly between Operator cat and tape reel)
  const riser = new THREE.Group();
  riser.position.set(0.06, 1.42, -0.46);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.52, 0.1), mats.obsidianDark);
  board.position.y = 0.26;
  riser.add(board);
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 0.06), mats.goldDark);
  boardFrame.position.set(0, 0.26, -0.02);
  riser.add(boardFrame);

  // 5 live pulsing bioluminescent telemetry bulbs across the switchboard
  const statusBulbs = [];
  const bulbColors = [0x00e5ff, 0x10e898, 0x00e5ff, 0xffa828, 0x10e898];
  for (let i = 0; i < 5; i++) {
    const bx = -0.48 + i * 0.175;
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.044, 0.04, 10), mats.gold);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(bx, 0.39, 0.055);
    riser.add(bezel);
    const bMat = new THREE.MeshStandardMaterial({
      color: bulbColors[i],
      emissive: bulbColors[i],
      emissiveIntensity: 0.75,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), bMat);
    bulb.position.set(bx, 0.39, 0.072);
    riser.add(bulb);
    statusBulbs.push({ mat: bMat, phase: i * 1.35 });
  }

  // Brass toggle switches & draped copper patch cords along lower switchboard row
  for (let i = 0; i < 4; i++) {
    const sx = -0.46 + i * 0.2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.035, 8), mats.gold);
    base.rotation.x = Math.PI / 2;
    base.position.set(sx, 0.21, 0.055);
    riser.add(base);
    const toggle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.08, 6), mats.gold);
    toggle.position.set(sx, 0.22, 0.09);
    toggle.rotation.x = i % 2 === 0 ? 0.55 : -0.45;
    riser.add(toggle);
  }
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.11, 0.065),
    new THREE.Vector3(-0.12, 0.02, 0.14),
    new THREE.Vector3(0.14, 0.11, 0.065),
  ]);
  const patchCord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 14, 0.012, 6, false), mats.gold);
  riser.add(patchCord);

  // Miniature brass galvanometer dial on right side of switchboard (clearly visible between cat & reel)
  const galvHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.08, 16), mats.gold);
  galvHousing.rotation.x = Math.PI / 2;
  galvHousing.position.set(0.46, 0.28, 0.06);
  riser.add(galvHousing);
  const galvFace = new THREE.Mesh(new THREE.CircleGeometry(0.105, 16), mats.obsidian);
  galvFace.position.set(0.46, 0.28, 0.105);
  riser.add(galvFace);
  const galvNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.085, 0.01), mats.cyanGlow);
  galvNeedle.position.set(0.46, 0.3, 0.112);
  galvNeedle.rotation.z = -0.35;
  riser.add(galvNeedle);

  telegraphGroup.add(riser);

  // C. Twin Copper Electromagnetic Solenoid Coils + Spark Contact on Telegraph Key
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97b38, metalness: 0.88, roughness: 0.26 });
  for (const cz of [-0.055, 0.055]) {
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.12, 12), copperMat);
    coil.position.set(0.16, 1.5, 0.14 + cz);
    telegraphGroup.add(coil);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12), mats.gold);
    cap.position.set(0.16, 1.565, 0.14 + cz);
    telegraphGroup.add(cap);
  }
  const sparkMat = new THREE.MeshStandardMaterial({
    color: 0x62f8ff,
    emissive: 0x00eeff,
    emissiveIntensity: 0.2,
    roughness: 0.15,
  });
  const sparkBead = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), sparkMat);
  sparkBead.position.set(-0.08, 1.49, 0.14);
  telegraphGroup.add(sparkBead);

  // D. Banker's Emerald-Glass Desk Lamp (front-left desk corner, well clear of Operator cat)
  const lamp = new THREE.Group();
  lamp.position.set(-1.18, 1.42, -0.34);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.07, 14), mats.gold);
  lampBase.position.y = 0.035;
  lamp.add(lampBase);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.44, 8), mats.goldDark);
  lampStem.position.y = 0.26;
  lamp.add(lampStem);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.1, 0.28, 12, 1, false, 0, Math.PI),
    mats.emeraldGlow
  );
  shade.rotation.z = Math.PI / 2;
  shade.rotation.x = 0.35;
  shade.position.set(0.05, 0.48, 0.04);
  lamp.add(shade);
  for (const sx of [-0.14, 0.14]) {
    const endCap = new THREE.Mesh(new THREE.CircleGeometry(0.095, 12), mats.gold);
    endCap.rotation.y = Math.PI / 2;
    endCap.position.set(0.05 + sx, 0.48, 0.04);
    lamp.add(endCap);
  }
  telegraphGroup.add(lamp);

  // E. Miniature Genomics Specimen Vial Rack & Rolled Blueprint Scroll on Desk
  const rack = new THREE.Group();
  rack.position.set(-1.12, 1.42, 0.34);
  rack.rotation.y = 0.38;
  const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.1), mats.goldDark);
  rackBase.position.y = 0.012;
  rack.add(rackBase);
  const rackTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.1), mats.gold);
  rackTop.position.y = 0.14;
  rack.add(rackTop);
  for (const rx of [-0.14, 0.14]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), mats.gold);
    post.position.set(rx, 0.07, 0);
    rack.add(post);
  }
  const vialGlows = [mats.cyanGlow, mats.emeraldGlow, mats.amberGlow];
  for (let i = 0; i < 3; i++) {
    const vx = -0.08 + i * 0.08;
    const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), mats.glass);
    vial.position.set(vx, 0.125, 0);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), vialGlows[i]);
    liquid.position.set(vx, 0.08, 0);
    rack.add(vial, liquid);
  }
  telegraphGroup.add(rack);

  // F. Woven Brass Ticker-Tape Catch Basket under the Cascading Tape Ribbon (right floor beside desk)
  const basket = new THREE.Group();
  basket.position.set(1.58, 0, 0.32);
  const bBot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.04, 14), mats.obsidian);
  bBot.position.y = 0.02;
  basket.add(bBot);
  const bTopRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.018, 6, 18), mats.gold);
  bTopRing.rotation.x = Math.PI / 2;
  bTopRing.position.y = 0.42;
  basket.add(bTopRing);
  const bMidRing = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.014, 6, 18), mats.goldDark);
  bMidRing.rotation.x = Math.PI / 2;
  bMidRing.position.y = 0.22;
  basket.add(bMidRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), mats.goldDark);
    wire.position.set(Math.cos(a) * 0.225, 0.21, Math.sin(a) * 0.225);
    wire.rotation.z = -Math.cos(a) * 0.13;
    wire.rotation.x = Math.sin(a) * 0.13;
    basket.add(wire);
  }
  // Glowing curled paper tape heap nestled inside basket
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0xd0f7ff,
    emissive: 0x00d8ec,
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  for (let i = 0; i < 4; i++) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 6, 14), tapeMat);
    loop.position.set((i - 1.5) * 0.04, 0.14 + i * 0.045, (i % 2 === 0 ? 1 : -1) * 0.04);
    loop.rotation.set(0.7 + i * 0.4, i * 0.9, 0.4);
    basket.add(loop);
  }
  telegraphGroup.add(basket);

  // Open Leatherbound Genomics Lab Ledger lying on the desk front-left beside the Morse key
  const ledger = new THREE.Group();
  ledger.position.set(-0.56, 1.428, 0.38);
  ledger.rotation.y = 0.24;
  const cover = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.018, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x361f28, roughness: 0.65 })
  );
  ledger.add(cover);
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xeae2ce, roughness: 0.8 });
  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.014, 0.24), pageMat);
    page.position.set(side * 0.098, 0.014, 0);
    page.rotation.z = -side * 0.06;
    ledger.add(page);
  }
  const sketchGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.14), mats.cyanGlow);
  sketchGlow.rotation.x = -Math.PI / 2;
  sketchGlow.position.set(0.098, 0.024, 0);
  ledger.add(sketchGlow);
  telegraphGroup.add(ledger);

  // Brass rivets across the desk front gold rim
  hw.addRivetLine(
    new THREE.Vector3(-1.35, 1.4, 0.66).applyMatrix4(tgMat),
    new THREE.Vector3(1.35, 1.4, 0.66).applyMatrix4(tgMat),
    10,
    0.72
  );

  return { statusBulbs, sparkMat, galvNeedle };
}

// ---- 5. REPO BOILER BANK & GANTRY LADDER DETAILS ----
export function buildBoilerBankDetails(scene, boilerGroups, boilerXs, ladderGroup, ladderLen, mats, hw) {
  const bankDetail = new THREE.Group();

  // A. Heavy Cast-Iron Base Manifold Pipe connecting all 3 Boilers + Floor Anchor Bolts on Dais
  const manifoldY = 0.56;
  const manifoldZ = -1.26;
  const headerPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.9, 12), mats.slateTrim);
  headerPipe.rotation.z = Math.PI / 2;
  headerPipe.position.set(6.85, manifoldY, manifoldZ);
  bankDetail.add(headerPipe);

  // Dais front brass chamfer strip & bolted corner anchor brackets
  const daisTrim = new THREE.Mesh(new THREE.BoxGeometry(5.16, 0.06, 0.08), mats.goldDark);
  daisTrim.position.set(6.85, 0.06, 0.62);
  bankDetail.add(daisTrim);
  for (const dx of [4.38, 6.05, 7.65, 9.32]) {
    hw.addOrientedBolt(new THREE.Vector3(dx, 0.3, 0.52), UP, 1.15);
  }

  // B. Internal Plasma Containment Cathode Cores, Mid-Height Clamp Bands, Sight Glasses & Relief Valves
  boilerGroups.forEach((bGroup, i) => {
    bGroup.updateMatrixWorld(true);
    const bMat = bGroup.matrixWorld;

    // Internal central plasma electrode + 3 brass magnetic containment baffle rings visible inside the glass!
    const coreRod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 2.24, 10), mats.gold);
    coreRod.position.y = 1.74;
    bGroup.add(coreRod);
    for (const ry of [1.14, 1.74, 2.34]) {
      const baffle = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 8, 20), mats.gold);
      baffle.rotation.x = Math.PI / 2;
      baffle.position.y = ry;
      bGroup.add(baffle);
      const innerPulse = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.015, 6, 18), mats.cyanGlow);
      innerPulse.rotation.x = Math.PI / 2;
      innerPulse.position.y = ry;
      bGroup.add(innerPulse);
    }

    // Mid-height external brass clamp collar with bolted lugs encircling glass chamber
    const midCollar = new THREE.Mesh(new THREE.TorusGeometry(0.665, 0.024, 8, 28), mats.goldDark);
    midCollar.rotation.x = Math.PI / 2;
    midCollar.position.y = 1.74;
    bGroup.add(midCollar);

    // Rivet rings on lower & upper boiler brass collars
    hw.addRivetRing(new THREE.Vector3(0, 0.64, 0), 0.7, 10, "y", 0.85, "rivet", bMat);
    hw.addRivetRing(new THREE.Vector3(0, 2.86, 0), 0.7, 10, "y", 0.85, "rivet", bMat);

    // Flanged bridge pipe collars + ribbed copper expansion bellows on boiler crossover arcs
    if (i < boilerXs.length - 1) {
      for (const fx of [0.46, 1.14]) {
        const flange = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 6, 12), mats.gold);
        flange.rotation.x = Math.PI / 2;
        flange.position.set(fx, 3.46, 0);
        bGroup.add(flange);
      }
      const copperMat = new THREE.MeshStandardMaterial({ color: 0xc97b38, metalness: 0.88, roughness: 0.24 });
      for (let k = -2; k <= 2; k++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.016, 6, 14), copperMat);
        rib.rotation.y = Math.PI / 2;
        rib.position.set(0.8 + k * 0.052, 3.87 - Math.abs(k) * 0.014, 0);
        bGroup.add(rib);
      }
    }

    // Thick polished glass lip bevels where the borosilicate cylinder seats into top & bottom collars
    for (const gy of [0.68, 2.81]) {
      const glassLip = new THREE.Mesh(new THREE.TorusGeometry(0.625, 0.022, 8, 28), mats.glass);
      glassLip.rotation.x = Math.PI / 2;
      glassLip.position.y = gy;
      bGroup.add(glassLip);
    }

    // Industrial red-enamel & brass outer valve handwheel ring accent on each boiler front wheel
    const wheelRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.27, 0.026, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xa62639, metalness: 0.52, roughness: 0.34 })
    );
    wheelRim.position.set(0, 0.68, 0.745);
    bGroup.add(wheelRim);

    // Spring-loaded brass safety relief valve & flared vent crown on Boilers 1 & 3 (keep Boiler 2 clear for Sleeper!)
    if (i !== 1) {
      const ventCrown = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 6, 12), mats.gold);
      ventCrown.rotation.x = Math.PI / 2;
      ventCrown.position.set(0, 4.25, 0);
      bGroup.add(ventCrown);

      // Coiled brass spring relief valve on rear shoulder
      const springPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.28, 8), mats.goldDark);
      springPost.position.set(i === 0 ? 0.34 : -0.34, 3.82, -0.26);
      bGroup.add(springPost);
      for (let s = 0; s < 4; s++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 5, 12), mats.gold);
        coil.rotation.x = Math.PI / 2;
        coil.position.set(i === 0 ? 0.34 : -0.34, 3.74 + s * 0.045, -0.26);
        bGroup.add(coil);
      }
    }

    // Drain cock & brass flange tap connecting boiler base to rear collector manifold
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.55, 8), mats.goldDark);
    tap.rotation.x = Math.PI / 2;
    tap.position.set(0, 0.28, -0.45);
    bGroup.add(tap);

    // Extra detail on Boiler 1's side valve assembly (where the Ladder Engineer ratchets!)
    if (i === 0) {
      const valveFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 8), mats.gold);
      valveFlange.rotation.z = Math.PI / 2;
      valveFlange.position.set(-0.56, 2.26, 0.42);
      bGroup.add(valveFlange);

      const packingNut = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.08, 6), mats.goldDark);
      packingNut.rotation.z = Math.PI / 2;
      packingNut.position.set(-0.72, 2.26, 0.42);
      bGroup.add(packingNut);

      // Miniature brass sub-gauge mounted right above the side valve bonnet
      const subStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 6), mats.goldDark);
      subStem.position.set(-0.68, 2.38, 0.42);
      bGroup.add(subStem);
      const subDial = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 14), mats.gold);
      subDial.rotation.x = Math.PI / 2;
      subDial.position.set(-0.68, 2.52, 0.42);
      bGroup.add(subDial);
      const subFace = new THREE.Mesh(new THREE.CircleGeometry(0.066, 14), mats.obsidian);
      subFace.position.set(-0.68, 2.52, 0.448);
      bGroup.add(subFace);
      const subDot = new THREE.Mesh(new THREE.CircleGeometry(0.018, 8), mats.emeraldGlow);
      subDot.position.set(-0.68, 2.52, 0.452);
      bGroup.add(subDot);
    }
  });

  // C. Rolling Gantry Ladder Craftsmanship: Brass Caster Wheels, Top Collar Hooks & Rung Tread Collars
  for (const sx of [-0.24, 0.24]) {
    // Bottom caster wheel housings & wheels
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.08), mats.goldDark);
    fork.position.set(sx, -ladderLen / 2 + 0.02, 0);
    ladderGroup.add(fork);
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), mats.gold);
    caster.rotation.z = Math.PI / 2;
    caster.position.set(sx, -ladderLen / 2 - 0.03, 0);
    ladderGroup.add(caster);

    // Curved brass hook caps clamping cleanly over Boiler 1's upper collar
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 6, 12, Math.PI), mats.gold);
    hook.rotation.y = Math.PI / 2;
    hook.position.set(sx, ladderLen / 2 + 0.02, -0.07);
    ladderGroup.add(hook);
  }
  // Dark anti-slip tread sleeves centered on every rung + brass side end-caps
  for (let r = 1; r <= 9; r++) {
    const ry = (r / 10 - 0.5) * ladderLen;
    const tread = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.28, 8), mats.obsidianDark);
    tread.rotation.z = Math.PI / 2;
    tread.position.y = ry;
    ladderGroup.add(tread);
  }

  // Vintage Brass Conical Oil-Can resting neatly on the Boiler Dais front-left beside the gantry ladder
  const oilCan = new THREE.Group();
  oilCan.position.set(4.56, 0.28, 0.28);
  const canBody = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 14), mats.gold);
  canBody.position.y = 0.08;
  oilCan.add(canBody);
  const canSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, 0.24, 8), mats.goldDark);
  canSpout.position.set(0.03, 0.24, 0);
  canSpout.rotation.z = -0.22;
  oilCan.add(canSpout);
  const canHandle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 12, Math.PI), mats.goldDark);
  canHandle.position.set(-0.085, 0.08, 0);
  canHandle.rotation.z = Math.PI / 2;
  oilCan.add(canHandle);
  bankDetail.add(oilCan);

  scene.add(bankDetail);
}

// ---- 8. ANIMATED 3D RISING BIOLUMINESCENT REACTOR MICRO-BUBBLES (1 InstancedMesh draw call) ----
export function createReactorBubbles(scene, mats, vessels) {
  const perVessel = 14;
  const total = vessels.length * perVessel;
  const bubbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xaef8ff,
    emissive: 0x00c8dc,
    emissiveIntensity: 0.65,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), bubbleMat, total);
  const dummy = new THREE.Object3D();
  const seeds = [];
  for (let v = 0; v < vessels.length; v++) {
    for (let i = 0; i < perVessel; i++) {
      const idx = v * perVessel + i;
      const frac = ((idx * 0.6180339887) % 1);
      seeds.push({
        v,
        angle: idx * 2.39996,
        radiusFrac: 0.28 + ((idx * 0.37) % 0.56),
        speed: 0.16 + (i % 5) * 0.048,
        phase: frac,
        size: 0.022 + (i % 4) * 0.011,
      });
    }
  }
  scene.add(inst);

  function update(tSec, surgeAmt, levels) {
    for (let i = 0; i < total; i++) {
      const s = seeds[i];
      const vessel = vessels[s.v];
      const level = levels[s.v] ?? 0.65;
      const maxH = Math.max(0.35, vessel.height * Math.min(0.88, level));
      const u = (s.phase + tSec * s.speed * (1 + surgeAmt * 1.45)) % 1;
      const y = vessel.yMin + u * maxH;
      const r = vessel.radius * s.radiusFrac;
      const wobble = Math.sin(tSec * 2.8 + s.angle) * 0.04;
      dummy.position.set(
        vessel.x + Math.cos(s.angle + tSec * 0.45) * r + wobble,
        y,
        vessel.z + Math.sin(s.angle + tSec * 0.45) * r
      );
      const popScale = Math.sin(u * Math.PI);
      const rad = s.size * (0.45 + 0.75 * popScale);
      dummy.scale.set(rad, rad * 1.12, rad);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  return { update };
}

// ---- 6. AETHER CONDUIT FLANGES, CEILING HANGERS, JUNCTION TURBINES & WHISTLE CHAIN ----
export function buildConduitAndWhistleDetails(scene, conduitCurves, junctions, whistleGroup, whistleCord, mats, hw) {
  const pipeDetail = new THREE.Group();
  const flangeGeo = new THREE.TorusGeometry(0.165, 0.034, 8, 16);
  const clampGeo = new THREE.TorusGeometry(0.155, 0.022, 6, 14);
  const tangent = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  // Bolted brass flange collars & ceiling hangers placed strictly on open spans clear of all spinning Aether Junctions
  conduitCurves.forEach((curve, cIdx) => {
    const stops = cIdx === 0 ? [0.14, 0.34, 0.66, 0.91] : [0.06];
    for (const u of stops) {
      const pt = curve.getPointAt(u);
      // Guarantee generous clearance from every spinning junction ring & radial field pin (radius ~0.40)
      if (junctions.some((j) => pt.distanceTo(j.pos) < 0.95)) continue;
      curve.getTangentAt(u, tangent).normalize();
      q.setFromUnitVectors(zAxis, tangent);

      const flange = new THREE.Mesh(flangeGeo, mats.gold);
      flange.position.copy(pt);
      flange.quaternion.copy(q);
      pipeDetail.add(flange);

      const collar = new THREE.Mesh(clampGeo, mats.obsidian);
      collar.position.copy(pt).addScaledVector(tangent, 0.055);
      collar.quaternion.copy(q);
      pipeDetail.add(collar);

      // Vertical ceiling suspension hanger rods extending cleanly to upper ceiling plane
      if (cIdx === 0 && pt.y > 4.9) {
        const rodH = 11.2 - pt.y;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, rodH, 6), mats.slateTrim);
        rod.position.set(pt.x, pt.y + rodH / 2 + 0.12, pt.z);
        pipeDetail.add(rod);

        const clevis = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.09), mats.goldDark);
        clevis.position.set(pt.x, pt.y + 0.19, pt.z);
        pipeDetail.add(clevis);
      }
    }
  });

  // Upgrade Clickable Aether Junctions with Radial Brass Insulator Spikes & Inner Spinning Flow Turbines
  const flowTurbines = [];
  for (const j of junctions) {
    const turbine = new THREE.Group();
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.055), mats.gold);
      blade.rotation.z = (b * Math.PI) / 4;
      blade.rotation.x = 0.35;
      turbine.add(blade);
    }
    j.group.add(turbine);
    flowTurbines.push(turbine);

    // 4 machined brass radial field-coil pins around each junction sphere
    for (let p = 0; p < 4; p++) {
      const a = (p * Math.PI) / 2 + Math.PI / 4;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.18, 6), mats.goldDark);
      pin.position.set(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0);
      pin.rotation.z = a - Math.PI / 2;
      j.group.add(pin);
    }
  }

  // Upgrade Triple-Chime Steam Whistle: Wall Mount Backplate, Supply Elbow, Acoustic Labium Collars & Beaded Pull Chain
  const mountPlate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.08), mats.slateTrim);
  mountPlate.position.set(0, 0.02, -0.18);
  whistleGroup.add(mountPlate);

  // Curved brass steam supply feed elbow beneath whistle manifold
  const supplyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.12, 0),
    new THREE.Vector3(0, -0.34, -0.12),
    new THREE.Vector3(-0.32, -0.36, -0.28),
  ]);
  const supplyPipe = new THREE.Mesh(new THREE.TubeGeometry(supplyCurve, 12, 0.048, 8, false), mats.goldDark);
  whistleGroup.add(supplyPipe);

  // Acoustic labium collar bands & flared rim rings on all 3 brass organ chimes
  for (const [ox, h] of [[-0.14, 0.72], [0, 0.94], [0.14, 0.6]]) {
    const labium = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.06, 10), mats.obsidian);
    labium.position.set(ox, 0.24, 0);
    whistleGroup.add(labium);
    const bellRing = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.015, 6, 14), mats.goldDark);
    bellRing.rotation.x = Math.PI / 2;
    bellRing.position.set(ox, h + 0.04, 0);
    whistleGroup.add(bellRing);
  }

  // Brass beads along the pull-cord turning it into a tactile linked brass pull-chain
  const beadGeo = new THREE.SphereGeometry(0.025, 6, 6);
  for (let b = 0; b < 14; b++) {
    const bead = new THREE.Mesh(beadGeo, b % 2 === 0 ? mats.gold : mats.goldDark);
    bead.position.y = -0.08 - b * 0.098;
    whistleCord.add(bead);
  }
  const ringCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.09, 8), mats.gold);
  ringCollar.position.y = -1.36;
  whistleCord.add(ringCollar);

  // Rivets on whistle wall mount plate
  whistleGroup.updateMatrixWorld(true);
  for (const [rx, ry] of [[-0.25, 0.15], [0.25, 0.15], [-0.25, -0.11], [0.25, -0.11]]) {
    const pos = new THREE.Vector3(rx, ry, -0.13).applyMatrix4(whistleGroup.matrixWorld);
    hw.addRivet(pos.x, pos.y, pos.z, 0.9);
  }

  scene.add(pipeDetail);
  return { flowTurbines };
}

// ---- 7. AIRSHIP, GONDOLA, BANNER BRIDLE & CLOCKWORK AETHER MOTH DETAILS ----
export function buildAirshipAndMothDetails(airshipGroup, gondola, aetherMoth, mats) {
  // A. Airship Envelope Ventral Keel Spine, Stabilizer Struts, Nose Anemometer & Banner Spreader Spar
  const keel = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 0.12), mats.obsidian);
  keel.position.set(0, -0.66, 0);
  airshipGroup.add(keel);
  const keelTrim = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.03, 0.14), mats.gold);
  keelTrim.position.set(0, -0.71, 0);
  airshipGroup.add(keelTrim);

  // Subtle illuminated porthole dots along the ventral keel spine
  for (let p = -3; p <= 3; p++) {
    const port = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), mats.cyanGlow);
    port.position.set(p * 0.28, -0.66, 0.07);
    airshipGroup.add(port);
  }

  // Tail fin brass diagonal bracing struts
  for (const sy of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.56, 6), mats.gold);
    brace.position.set(-1.38, sy * 0.24, 0.24);
    brace.rotation.x = sy * Math.PI / 4;
    airshipGroup.add(brace);
  }

  // Spinning Brass Bow Anemometer / Nose Propeller mounted cleanly ahead of the nose cone
  const bowAnemometer = new THREE.Group();
  bowAnemometer.position.set(1.9, 0, 0);
  const noseHub = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 6, 14), mats.gold);
  noseHub.rotation.y = Math.PI / 2;
  bowAnemometer.add(noseHub);
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI * 2;
    const vane = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.045), mats.gold);
    vane.position.set(0, Math.cos(a) * 0.09, Math.sin(a) * 0.09);
    vane.rotation.x = a;
    bowAnemometer.add(vane);
  }
  airshipGroup.add(bowAnemometer);

  // Leading-edge brass spreader bar & finial spheres on the trailing PR banner
  const bannerSpar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.78, 8), mats.gold);
  bannerSpar.position.set(-1.84, -0.08, 0);
  airshipGroup.add(bannerSpar);
  for (const fy of [-0.4, 0.4]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.gold);
    finial.position.set(-1.84, -0.08 + fy, 0);
    airshipGroup.add(finial);
  }

  // B. Gondola Craftsmanship (keeping the Aviator Pilot Dog's face & chest 100% unobstructed!)
  // Slatted brass hull ribs + port/starboard navigation lanterns + shrouded propeller cowlings + binnacle compass
  for (const rx of [-0.42, -0.14, 0.14, 0.42]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.62), mats.goldDark);
    rib.position.set(rx, 0, 0);
    gondola.add(rib);
  }

  // Shrouded brass propeller cowlings & engine nacelles flanking the rear gondola
  for (const pz of [-0.38, 0.38]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.34, 10), mats.slateTrim);
    nacelle.rotation.z = Math.PI / 2;
    nacelle.position.set(-0.46, 0.04, pz);
    gondola.add(nacelle);
    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.018, 8, 20), mats.goldDark);
    shroud.rotation.y = Math.PI / 2;
    shroud.position.set(-0.66, 0.04, pz);
    gondola.add(shroud);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.22), mats.gold);
    strut.position.set(-0.46, 0.04, pz * 0.72);
    gondola.add(strut);
  }

  // Port (amber-ruby) & Starboard (emerald) miniature navigation lamps on bow hull corners
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.amberGlow);
  portLight.position.set(0.62, 0.14, 0.32);
  const starLight = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mats.emeraldGlow);
  starLight.position.set(0.62, 0.14, -0.32);
  gondola.add(portLight, starLight);

  // Diagonal catenary rigging cables fanning outward from gondola bow/stern to envelope ribs (clear of center!)
  for (const [gx, ex] of [[-0.56, -0.95], [0.56, 0.95]]) {
    for (const gz of [-0.26, 0.26]) {
      const p0 = new THREE.Vector3(gx, 0.18, gz);
      const p1 = new THREE.Vector3(ex, 0.92, gz * 1.45);
      const len = p0.distanceTo(p1);
      const diag = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 5), mats.goldDark);
      diag.position.copy(p0).add(p1).multiplyScalar(0.5);
      diag.quaternion.setFromUnitVectors(UP, p1.clone().sub(p0).normalize());
      gondola.add(diag);
    }
  }

  // Miniature brass binnacle compass on front-right bow corner (below & clear of pilot's face)
  const binnacle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 10), mats.goldDark);
  binnacle.position.set(0.5, 0.24, 0.12);
  gondola.add(binnacle);
  const binnacleDome = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mats.gold);
  binnacleDome.position.set(0.5, 0.33, 0.12);
  gondola.add(binnacleDome);

  // C. Clockwork Bioluminescent Aether Moth Filigree Details
  // Segmented brass rings along abdomen + feathered gold antennae tips + filigree wing veins & eyespots
  for (let s = 0; s < 3; s++) {
    const seg = new THREE.Mesh(new THREE.TorusGeometry(0.032 - s * 0.004, 0.006, 5, 10), mats.gold);
    seg.position.z = -0.035 - s * 0.032;
    aetherMoth.add(seg);
  }
  for (const side of [-1, 1]) {
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), mats.cyanGlow);
    antTip.position.set(side * 0.046, 0.058, 0.132);
    aetherMoth.add(antTip);
  }
  if (aetherMoth.userData.wings) {
    for (const { hinge, side } of aetherMoth.userData.wings) {
      // Secondary gold filigree vein strut + luminous eyespot ring on each forewing
      const vein = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.002, 0.18, 5), mats.gold);
      vein.rotation.z = Math.PI / 2;
      vein.rotation.y = side * 0.16;
      vein.position.set(side * 0.1, 0.004, -0.012);
      hinge.add(vein);

      const eyeSpot = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.005, 6, 12), mats.gold);
      eyeSpot.rotation.x = Math.PI / 2;
      eyeSpot.position.set(side * 0.145, 0.005, 0.018);
      hinge.add(eyeSpot);

      const eyeCore = new THREE.Mesh(new THREE.CircleGeometry(0.02, 10), mats.amberGlow);
      eyeCore.rotation.x = -Math.PI / 2;
      eyeCore.position.set(side * 0.145, 0.006, 0.018);
      hinge.add(eyeCore);
    }
  }

  return { bowAnemometer };
}
