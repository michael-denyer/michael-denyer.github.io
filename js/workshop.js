import * as THREE from "../vendor/three-bundle.min.js?v=1d0c85e3bf4a";
import {
  createAnalogGauge,
  createBannerTexture,
  createBasaltFloorTextures,
  createBrushedMetalTextures,
  createCathedralWallTextures,
  createPlaqueTexture,
} from "./textures.js?v=1d0c85e3bf4a";
import {
  createBannerMaterial,
  createBorosilicateGlassMaterial,
  createCathedralSkyMaterial,
  createConduitMaterial,
  createFireboxShaderMaterial,
  createGlowPoolMaterial,
  createGodRayMaterial,
  createPlasmaCoreMaterial,
  createWatchGlassMaterial,
} from "./shaders.js?v=1d0c85e3bf4a";
import {
  addGearDetail,
  buildAirshipAndMothDetails,
  buildArchitectureDetails,
  buildBoilerBankDetails,
  buildConduitAndWhistleDetails,
  buildFireboxDetails,
  buildMainspringDetails,
  buildTelegraphDetails,
  createHardwareCollector,
  createReactorBubbles,
  enhancePendantLanterns,
} from "./workshop-details.js?v=1d0c85e3bf4a";

// Procedural HDR-style studio environment for crisp specular glints on obsidian & gold
export function createWorkshopEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x050912);

  const panel = (w, h, color, pos, look = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    envScene.add(mesh);
  };

  // Tall smooth vertical light strips (creates sleek cylindrical studio highlights, no square glare spots)
  panel(24, 5, new THREE.Color(0.28, 1.05, 1.45), [0, 14, -4]);
  panel(18, 4, new THREE.Color(0.22, 0.72, 1.15), [0, 13, 9]);
  // Left molten-gold tall rim strip
  panel(5, 18, new THREE.Color(1.45, 0.85, 0.22), [-16, 4, 3]);
  // Right aurora-emerald tall rim strip
  panel(5, 18, new THREE.Color(0.14, 1.25, 0.92), [16, 5, 3]);
  // High overhead soft fill bar (angled up away from horizontal boiler reflection axis)
  panel(18, 2.5, new THREE.Color(1.0, 1.2, 1.45), [0, 15, 6]);
  // Subtle cool under-bounce from obsidian basalt floor
  panel(24, 24, new THREE.Color(0.05, 0.12, 0.2), [0, -12, 0]);

  const rt = pmrem.fromScene(envScene, 0.065);
  pmrem.dispose();
  return rt.texture;
}

// True extruded 3D toothed gear with machined spoke cutouts
export function createGearMesh(radius, teeth, thickness, spokes, bodyMat, rimMat) {
  const shape = new THREE.Shape();
  const outerR = radius;
  const rootR = radius * 0.855;
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.16;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.64;
    const a4 = a0 + step * 0.82;
    const pts = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * outerR, Math.sin(a1) * outerR],
      [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
      [Math.cos(a3) * rootR, Math.sin(a3) * rootR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    else shape.lineTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();

  // Center axle bore
  const hubR = radius * 0.22;
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, hubR * 0.48, 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  // Spoke sector cutouts
  if (spokes > 0) {
    const innerCut = radius * 0.31;
    const outerCut = radius * 0.68;
    const spokeGap = (Math.PI * 2) / spokes;
    const margin = 0.16;
    for (let s = 0; s < spokes; s++) {
      const sa0 = s * spokeGap + margin;
      const sa1 = (s + 1) * spokeGap - margin;
      if (sa1 <= sa0) continue;
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerCut, sa0, sa1, false);
      hole.absarc(0, 0, outerCut, sa1, sa0, true);
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.025, thickness * 0.25),
    bevelSize: Math.min(0.02, radius * 0.025),
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();

  const group = new THREE.Group();
  const gearBody = new THREE.Mesh(geo, bodyMat);
  gearBody.castShadow = true;
  gearBody.receiveShadow = true;
  group.add(gearBody);

  // Machined boss ring & bolts
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(hubR, hubR * 1.08, thickness * 1.45, 20),
    rimMat ?? bodyMat
  );
  hub.rotation.x = Math.PI / 2;
  group.add(hub);

  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.74, thickness * 0.22, 10, 32),
    rimMat ?? bodyMat
  );
  rimRing.position.z = thickness * 0.35;
  group.add(rimRing);

  addGearDetail(group, radius, thickness, spokes, bodyMat, rimMat);

  return group;
}

function makePlaqueMesh(width, height, initialText, accent, goldMat, obsidianMat) {
  const plaque = createPlaqueTexture(initialText, accent);
  const group = new THREE.Group();

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.06),
    obsidianMat
  );
  group.add(backing);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.11, height + 0.11, 0.03),
    goldMat
  );
  trim.position.z = -0.005;
  group.add(trim);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: plaque.texture, toneMapped: false })
  );
  face.position.z = 0.034;
  group.add(face);

  return { group, setText: plaque.setText };
}

function makeGaugeUnit(radius, label, accent, goldMat, obsidianMat) {
  const gauge = createAnalogGauge(label, accent);
  const group = new THREE.Group();

  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.12, radius * 1.18, 0.16, 28),
    obsidianMat
  );
  housing.rotation.x = Math.PI / 2;
  group.add(housing);

  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.04, radius * 0.11, 14, 32),
    goldMat
  );
  bezel.position.z = 0.07;
  group.add(bezel);

  const face = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.96, 32),
    new THREE.MeshBasicMaterial({ map: gauge.texture, toneMapped: false })
  );
  face.position.z = 0.085;
  group.add(face);

  // Convex optical watch-glass crystal dome over the analog dial face
  const watchGlass = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.98, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.36),
    createWatchGlassMaterial()
  );
  watchGlass.scale.set(1, 1, 0.36);
  watchGlass.rotation.x = Math.PI / 2;
  watchGlass.position.z = 0.032;
  group.add(watchGlass);

  return { group, update: gauge.update };
}

function tagInteractive(root, info) {
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.interactive = info;
  });
}

export function buildWorkshop(scene) {
  const floorTex = createBasaltFloorTextures();
  const metalTex = createBrushedMetalTextures();
  const wallTex = createCathedralWallTextures();

  // Shared museum-grade PBR material palette (Luminous Slate-Obsidian, Champagne Gold, Bioluminescent Glass)
  const mats = {
    obsidian: new THREE.MeshStandardMaterial({
      color: 0x202d42,
      metalness: 0.72,
      roughness: 0.34,
      roughnessMap: metalTex.roughnessMap,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.025,
    }),
    obsidianDark: new THREE.MeshStandardMaterial({
      color: 0x182436,
      metalness: 0.56,
      roughness: 0.44,
      bumpMap: metalTex.bumpMap,
      bumpScale: 0.02,
    }),
    wallStone: new THREE.MeshStandardMaterial({
      map: wallTex.map,
      bumpMap: wallTex.bumpMap,
      bumpScale: 0.045,
      color: 0xb6d2ee,
      metalness: 0.24,
      roughness: 0.58,
    }),
    slateTrim: new THREE.MeshStandardMaterial({
      color: 0x2b3f5c,
      metalness: 0.78,
      roughness: 0.28,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xe6be68,
      metalness: 0.94,
      roughness: 0.2,
      roughnessMap: metalTex.roughnessMap,
    }),
    goldDark: new THREE.MeshStandardMaterial({
      color: 0xa67e36,
      metalness: 0.9,
      roughness: 0.3,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xbaf6ff,
      metalness: 0.04,
      roughness: 0.04,
      transmission: 0.62,
      thickness: 0.38,
      ior: 1.52,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    }),
    cyanGlow: new THREE.MeshStandardMaterial({
      color: 0x00b4d4,
      emissive: 0x009ec2,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.14,
    }),
    emeraldGlow: new THREE.MeshStandardMaterial({
      color: 0x0cc284,
      emissive: 0x09a672,
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.14,
    }),
    amberGlow: new THREE.MeshStandardMaterial({
      color: 0xf0a22e,
      emissive: 0xe68818,
      emissiveIntensity: 0.92,
      roughness: 0.24,
      metalness: 0.12,
    }),
  };

  const hw = createHardwareCollector(mats);
  const vesselGlassMat = createBorosilicateGlassMaterial("#9ceeff", true);
  const smoothGlassMat = createBorosilicateGlassMaterial("#aef4ff", false);

  // ---- 1. Reflective Obsidian Basalt Floor ----
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    roughnessMap: floorTex.roughnessMap,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.035,
    metalness: 0.3,
    roughness: 0.42,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 18), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 1.5);
  floor.receiveShadow = true;
  scene.add(floor);

  // Subtle inlaid glowing cyan circuit channels along floor leading to machines
  const addFloorInlay = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const bar = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 0.035),
      new THREE.MeshBasicMaterial({ color: 0x00d9e8, transparent: true, opacity: 0.35 })
    );
    bar.rotation.x = -Math.PI / 2;
    bar.rotation.z = -Math.atan2(z2 - z1, x2 - x1);
    bar.position.set((x1 + x2) / 2, 0.008, (z1 + z2) / 2);
    scene.add(bar);
  };
  addFloorInlay(-7.2, 1.15, 8.8, 1.15);
  addFloorInlay(-7.2, 1.15, -7.2, 0.2);
  addFloorInlay(-3.7, 1.15, -3.7, 0.2);
  addFloorInlay(0.0, 1.15, 0.0, 0.7);
  addFloorInlay(5.25, 1.15, 5.25, 0.2);
  addFloorInlay(6.85, 1.15, 6.85, 0.2);
  addFloorInlay(8.45, 1.15, 8.45, 0.2);

  // Dynamic soft floor light reflection pools
  const glowPools = {
    fire: createGlowPoolMaterial("#ff8624", 0.42),
    mainspring: createGlowPoolMaterial("#00f0ff", 0.34),
    telegraph: createGlowPoolMaterial("#14f0c0", 0.24),
    boilers: createGlowPoolMaterial("#10f5a8", 0.36),
  };
  const placePool = (mat, x, z, sx, sz) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.014, z);
    scene.add(mesh);
    return mesh;
  };
  placePool(glowPools.fire, -7.1, 0.25, 5.4, 4.2);
  placePool(glowPools.mainspring, -3.7, 0.1, 5.2, 4.2);
  placePool(glowPools.telegraph, 0.0, 0.75, 4.8, 3.6);
  placePool(glowPools.boilers, 6.85, 0.15, 7.6, 4.8);

  // ---- 2. Cathedral Aurora Sky Backdrop ----
  const skyMat = createCathedralSkyMaterial();
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(36, 19), skyMat);
  skyPlane.position.set(0, 6.0, -8.8);
  scene.add(skyPlane);

  // ---- 3. Monumental Obsidian Cathedral Back Wall & Arched Windows ----
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-16, 0);
  wallShape.lineTo(16, 0);
  wallShape.lineTo(16, 13);
  wallShape.lineTo(-16, 13);
  wallShape.closePath();

  const addArchedWindowHole = (cx, bottomY, halfW, archStartY) => {
    const hole = new THREE.Path();
    hole.moveTo(cx - halfW, bottomY);
    hole.lineTo(cx - halfW, archStartY);
    hole.absarc(cx, archStartY, halfW, Math.PI, 0, true);
    hole.lineTo(cx + halfW, bottomY);
    hole.closePath();
    wallShape.holes.push(hole);
  };
  // Four grand gothic windows framing the aurora skyline
  addArchedWindowHole(-7.4, 1.6, 2.25, 6.35);
  addArchedWindowHole(-1.85, 1.5, 1.68, 6.65);
  addArchedWindowHole(1.85, 1.5, 1.68, 6.65);
  addArchedWindowHole(7.4, 1.6, 2.25, 6.35);

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: 0.65,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const backWall = new THREE.Mesh(wallGeo, mats.wallStone);
  backWall.position.set(0, 0, -5.6);
  backWall.receiveShadow = true;
  scene.add(backWall);

  // Window mullions, gothic arch trim & rose tracery medallions
  const addWindowTracery = (cx, bottomY, halfW, archStartY) => {
    const group = new THREE.Group();
    group.position.set(cx, 0, -5.25);

    // Outer champagne-gold arch accent
    const archCurve = new THREE.EllipseCurve(0, archStartY, halfW + 0.04, halfW + 0.04, 0, Math.PI, false, 0);
    const archPts = archCurve.getPoints(28).map((p) => new THREE.Vector3(p.x, p.y, 0));
    const archMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 28, 0.055, 8, false),
      mats.goldDark
    );
    group.add(archMesh);

    // Vertical iron mullions
    for (const frac of [-0.5, 0, 0.5]) {
      const mx = halfW * frac;
      const topH = archStartY + Math.sqrt(Math.max(0, halfW * halfW - mx * mx));
      const h = topH - bottomY;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.08), mats.obsidian);
      mullion.position.set(mx, bottomY + h / 2, 0);
      group.add(mullion);
    }

    // Horizontal transoms
    for (const ty of [3.2, 4.9, archStartY]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.065, 0.08), mats.obsidian);
      bar.position.set(0, ty, 0);
      group.add(bar);
    }

    // Rose wheel medallion in upper arch
    const roseY = archStartY + halfW * 0.45;
    const roseR = halfW * 0.34;
    const rose = new THREE.Mesh(new THREE.TorusGeometry(roseR, 0.045, 10, 28), mats.goldDark);
    rose.position.set(0, roseY, 0.02);
    group.add(rose);

    const roseInner = new THREE.Mesh(new THREE.TorusGeometry(roseR * 0.42, 0.022, 8, 20), mats.cyanGlow);
    roseInner.position.set(0, roseY, 0.02);
    group.add(roseInner);

    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.028, roseR * 2, 0.04), mats.obsidian);
      spoke.position.set(0, roseY, 0.02);
      spoke.rotation.z = (s * Math.PI) / 6;
      group.add(spoke);
    }

    scene.add(group);
  };
  addWindowTracery(-7.4, 1.6, 2.25, 6.35);
  addWindowTracery(-1.85, 1.5, 1.68, 6.65);
  addWindowTracery(1.85, 1.5, 1.68, 6.65);
  addWindowTracery(7.4, 1.6, 2.25, 6.35);

  // Fluted Obsidian Columns with Champagne Gold Capitals
  for (const px of [-10.2, -4.35, 0.0, 4.35, 10.2]) {
    const isCenter = px === 0.0;
    const colW = isCenter ? 0.46 : 0.68;
    const col = new THREE.Group();
    col.position.set(px, 0, -5.0);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(colW, 11.2, 0.72), mats.obsidian);
    shaft.position.y = 5.6;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    col.add(shaft);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(colW * 1.45, 0.65, 0.96), mats.slateTrim);
    plinth.position.y = 0.325;
    col.add(plinth);

    for (const ry of [0.68, 4.4, 7.6, 9.6]) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(colW * 1.24, 0.14, 0.86), mats.gold);
      collar.position.y = ry;
      col.add(collar);
    }

    // Subtle vertical cyan filigree channel down each column face
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 7.8, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.48 })
    );
    strip.position.set(0, 4.7, 0.37);
    col.add(strip);

    scene.add(col);
  }

  // Upper structural steel girder beam across cathedral ceiling
  const overheadBeam = new THREE.Mesh(new THREE.BoxGeometry(24, 0.48, 0.9), mats.obsidian);
  overheadBeam.position.set(0, 9.6, -4.85);
  scene.add(overheadBeam);
  const beamTrim = new THREE.Mesh(new THREE.BoxGeometry(24, 0.07, 0.96), mats.goldDark);
  beamTrim.position.set(0, 9.35, -4.85);
  scene.add(beamTrim);

  // Far-left industrial mezzanine gantry & giant recessed silhouette background gears
  const bgGears = [];
  const bgGearSpecs = [
    [-8.6, 6.2, -4.6, 2.0, 20, 0.14],
    [8.9, 6.6, -4.6, 2.15, 22, -0.11],
    [-1.0, 9.1, -4.5, 1.5, 16, 0.17],
  ];
  for (const [gx, gy, gz, gr, gt, spd] of bgGearSpecs) {
    const g = createGearMesh(gr, gt, 0.14, 6, mats.slateTrim, mats.goldDark);
    g.position.set(gx, gy, gz);
    scene.add(g);
    bgGears.push({ mesh: g, speed: spd });
  }

  // Left mezzanine catwalk railing
  const catwalk = new THREE.Group();
  catwalk.position.set(-8.6, 4.45, -4.1);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 1.15), mats.obsidian);
  catwalk.add(deck);
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.05), mats.goldDark);
  railTop.position.set(0, 0.65, 0.52);
  catwalk.add(railTop);
  for (let i = -3; i <= 3; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.65, 0.045), mats.obsidian);
    post.position.set(i * 0.62, 0.32, 0.52);
    catwalk.add(post);
  }
  scene.add(catwalk);

  // ---- 4. Volumetric Cathedral God Rays ----
  const godRayMat = createGodRayMaterial();
  const rayPositions = [
    [-6.6, 4.5, -3.5, 3.6, 9.6, -0.22],
    [-1.7, 4.8, -3.5, 3.0, 9.8, -0.18],
    [2.1, 4.8, -3.5, 3.0, 9.8, -0.18],
    [6.7, 4.5, -3.5, 3.6, 9.6, -0.22],
  ];
  for (const [rx, ry, rz, rw, rh, rotZ] of rayPositions) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), godRayMat);
    beam.position.set(rx, ry, rz);
    beam.rotation.z = rotZ;
    beam.rotation.y = 0.08;
    scene.add(beam);
  }

  // ---- 5. Swaying Ornate Bioluminescent-and-Gold Pendant Lanterns ----
  const lanterns = [];
  for (const [lx, ly, lz] of [[-5.75, 9.4, -3.15], [5.75, 9.4, -3.15]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, ly, lz);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.75, 8), mats.goldDark);
    chain.position.y = -0.88;
    pivot.add(chain);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 8), mats.obsidian);
    cap.position.y = -1.78;
    pivot.add(cap);
    const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 8, 16), mats.gold);
    capRing.rotation.x = Math.PI / 2;
    capRing.position.y = -1.94;
    pivot.add(capRing);

    const glassGlobe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.56, 8), mats.glass);
    glassGlobe.position.y = -2.24;
    pivot.add(glassGlobe);

    const filament = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 1), mats.amberGlow);
    filament.position.y = -2.24;
    pivot.add(filament);

    const bottomFinial = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.28, 8), mats.gold);
    bottomFinial.rotation.x = Math.PI;
    bottomFinial.position.y = -2.65;
    pivot.add(bottomFinial);

    const light = new THREE.PointLight(0xffbe5c, 4.2, 11, 1.6);
    light.position.y = -2.3;
    pivot.add(light);

    scene.add(pivot);
    lanterns.push({ pivot, light, phase: lx });
  }

  // Wall sconces flanking the grand central arches
  const sconces = [];
  for (const sx of [-4.35, 4.35]) {
    const sconce = new THREE.Group();
    sconce.position.set(sx, 5.2, -4.5);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.38), mats.goldDark);
    sconce.add(bracket);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), mats.amberGlow);
    crystal.position.set(0, 0.12, 0.24);
    sconce.add(crystal);
    const sLight = new THREE.PointLight(0xffb54c, 2.5, 7, 1.8);
    sLight.position.set(0, 0.12, 0.38);
    sconce.add(sLight);
    scene.add(sconce);
    sconces.push(sLight);
  }

  const archExtra = buildArchitectureDetails(scene, mats, hw);
  enhancePendantLanterns(lanterns, mats);

  // ---- 6. FIREBOX No. 1 (Left, X = -7.25) ----
  const fireboxGroup = new THREE.Group();
  fireboxGroup.position.set(-7.25, 0, -0.35);
  fireboxGroup.rotation.y = 0.2;

  const fbBase = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.16, 0.36, 12), mats.obsidian);
  fbBase.position.y = 0.18;
  fbBase.castShadow = true;
  fbBase.receiveShadow = true;
  fireboxGroup.add(fbBase);

  const fbBody = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 2.75, 16), mats.obsidian);
  fbBody.position.y = 1.72;
  fbBody.castShadow = true;
  fbBody.receiveShadow = true;
  fireboxGroup.add(fbBody);

  for (const ry of [0.42, 1.85, 3.05]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(ry > 2.5 ? 0.87 : 0.94, 0.048, 10, 28), mats.gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    fireboxGroup.add(band);
  }

  const fbDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.slateTrim
  );
  fbDome.position.y = 3.08;
  fireboxGroup.add(fbDome);

  const fbStack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.25, 16), mats.obsidian);
  fbStack.position.y = 4.15;
  fireboxGroup.add(fbStack);
  const stackCollar = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.045, 10, 20), mats.gold);
  stackCollar.rotation.x = Math.PI / 2;
  stackCollar.position.y = 4.65;
  fireboxGroup.add(stackCollar);

  // Recessed arched molten furnace portal + GLSL Flame Shader
  const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.22, 0.42), mats.obsidianDark);
  portalFrame.position.set(0, 1.02, 0.78);
  fireboxGroup.add(portalFrame);

  const portalArch = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.06, 10, 24, Math.PI), mats.gold);
  portalArch.position.set(0, 1.22, 1.0);
  fireboxGroup.add(portalArch);

  const fireShaderMat = createFireboxShaderMaterial();
  const firePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.98), fireShaderMat);
  firePlane.position.set(0, 1.02, 0.95);
  fireboxGroup.add(firePlane);

  const emberBed = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.16, 0.24),
    new THREE.MeshStandardMaterial({
      color: 0xff6210,
      emissive: 0xff5a0c,
      emissiveIntensity: 3.0,
      roughness: 0.4,
    })
  );
  emberBed.position.set(0, 0.56, 0.92);
  fireboxGroup.add(emberBed);

  // Forged vertical iron grate bars in front of flames
  for (let b = -3; b <= 3; b++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 8), mats.obsidianDark);
    bar.position.set(b * 0.13, 0.98, 1.02);
    fireboxGroup.add(bar);
  }
  const grateCross = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.05), mats.goldDark);
  grateCross.position.set(0, 0.62, 1.03);
  fireboxGroup.add(grateCross);

  const fireboxLight = new THREE.PointLight(0xff8424, 4.2, 8.5, 1.7);
  fireboxLight.position.set(0, 1.15, 1.3);
  fireboxGroup.add(fireboxLight);

  // Side coal hopper
  const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.24, 0.85, 6), mats.obsidian);
  hopper.position.set(-1.12, 1.1, 0.15);
  fireboxGroup.add(hopper);
  const hopperRim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 8, 6), mats.gold);
  hopperRim.rotation.x = Math.PI / 2;
  hopperRim.position.set(-1.12, 1.52, 0.15);
  fireboxGroup.add(hopperRim);

  // Live Firebox Gauge
  const fireboxGauge = makeGaugeUnit(0.32, "TEMP", "#ff9b2e", mats.gold, mats.obsidian);
  fireboxGauge.group.position.set(0, 2.52, 0.88);
  fireboxGroup.add(fireboxGauge.group);

  scene.add(fireboxGroup);

  // Low riveted obsidian-and-gold Coal Bunker (rim at Y=0.24, heaped coal to Y=0.48) right beside the Bulldog Stoker
  const coalPile = new THREE.Group();
  coalPile.position.set(-5.2, 0, 0.56);
  const binBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.24, 8), mats.obsidian);
  binBody.position.y = 0.12;
  binBody.castShadow = true;
  binBody.receiveShadow = true;
  coalPile.add(binBody);
  const binRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 16), mats.gold);
  binRim.rotation.x = Math.PI / 2;
  binRim.position.y = 0.24;
  coalPile.add(binRim);
  const binBaseRing = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.02, 8, 16), mats.goldDark);
  binBaseRing.rotation.x = Math.PI / 2;
  binBaseRing.position.y = 0.04;
  coalPile.add(binBaseRing);

  const coalMat = new THREE.MeshStandardMaterial({ color: 0x161c28, metalness: 0.35, roughness: 0.62 });
  const glowingCoalMat = new THREE.MeshStandardMaterial({
    color: 0x261610,
    emissive: 0xff6214,
    emissiveIntensity: 1.25,
    roughness: 0.52,
  });
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const tier = i < 5 ? 0 : i < 11 ? 1 : 2;
    const rad = tier === 0 ? 0.09 : tier === 1 ? 0.2 : 0.31;
    const h = tier === 0 ? 0.42 : tier === 1 ? 0.34 : 0.27;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.095 + (i % 3) * 0.02, 0),
      i % 4 === 0 ? glowingCoalMat : coalMat
    );
    rock.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
    rock.rotation.set(i * 0.8, i * 1.1, 0);
    coalPile.add(rock);
  }
  scene.add(coalPile);
  buildFireboxDetails(fireboxGroup, coalPile, mats, hw);

  const fireboxPlaque = makePlaqueMesh(1.85, 0.42, "FIREBOX No.1", "#ff9b2e", mats.gold, mats.obsidianDark);
  fireboxPlaque.group.position.set(-7.15, 0.24, 1.02);
  fireboxPlaque.group.rotation.x = -0.25;
  scene.add(fireboxPlaque.group);

  // ---- 7. MAINSPRING REACTOR (Center-Left, X = -3.7) ----
  const mainspringGroup = new THREE.Group();
  mainspringGroup.position.set(-3.7, 0, -0.6);

  const msBase = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.24, 0.48, 24), mats.obsidian);
  msBase.position.y = 0.24;
  msBase.castShadow = true;
  msBase.receiveShadow = true;
  mainspringGroup.add(msBase);

  const msLowerRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.065, 12, 32), mats.gold);
  msLowerRing.rotation.x = Math.PI / 2;
  msLowerRing.position.y = 0.52;
  mainspringGroup.add(msLowerRing);

  // Bioluminescent Glass Chamber
  const msPlasmaMat = createPlasmaCoreMaterial("#00f2ff", "#10f5a8");
  const msPlasma = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 2.38, 28, 1, true), msPlasmaMat);
  msPlasma.position.y = 1.72;
  mainspringGroup.add(msPlasma);

  const msGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.94, 2.46, 32, 1, true), vesselGlassMat);
  msGlass.position.y = 1.72;
  mainspringGroup.add(msGlass);
  // Thick polished glass seat rims top & bottom of the borosilicate chamber
  for (const gy of [0.56, 2.88]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.935, 0.026, 8, 32), mats.glass);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = gy;
    mainspringGroup.add(lip);
  }

  // Rotating Glowing Double-Helix Aether Core (a classy genomics homage!)
  const helixGroup = new THREE.Group();
  helixGroup.position.y = 1.72;
  const turns = 2.4;
  const strandPtsA = [];
  const strandPtsB = [];
  const helixH = 2.1;
  const helixR = 0.42;
  for (let i = 0; i <= 36; i++) {
    const f = i / 36;
    const ang = f * Math.PI * 2 * turns;
    const y = (f - 0.5) * helixH;
    strandPtsA.push(new THREE.Vector3(Math.cos(ang) * helixR, y, Math.sin(ang) * helixR));
    strandPtsB.push(new THREE.Vector3(Math.cos(ang + Math.PI) * helixR, y, Math.sin(ang + Math.PI) * helixR));
  }
  const strandA = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsA), 48, 0.042, 8, false),
    mats.cyanGlow
  );
  const strandB = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strandPtsB), 48, 0.042, 8, false),
    mats.amberGlow
  );
  helixGroup.add(strandA, strandB);

  for (let r = 1; r < 11; r++) {
    const f = r / 11;
    const ang = f * Math.PI * 2 * turns;
    const y = (f - 0.5) * helixH;
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, helixR * 2, 6), mats.emeraldGlow);
    rung.position.y = y;
    rung.rotation.z = Math.PI / 2;
    rung.rotation.y = -ang;
    helixGroup.add(rung);
  }
  mainspringGroup.add(helixGroup);

  // Four vertical obsidian containment ribs around glass chamber
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.55, 10), mats.obsidian);
    strut.position.set(Math.cos(ang) * 0.99, 1.72, Math.sin(ang) * 0.99);
    mainspringGroup.add(strut);
  }

  // Crown collar & domed champagne-gold cap
  const msUpperCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.52, 24), mats.obsidian);
  msUpperCollar.position.y = 3.16;
  mainspringGroup.add(msUpperCollar);
  const msUpperRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.06, 12, 32), mats.gold);
  msUpperRing.rotation.x = Math.PI / 2;
  msUpperRing.position.y = 2.94;
  mainspringGroup.add(msUpperRing);

  const msDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.gold
  );
  msDome.position.y = 3.4;
  mainspringGroup.add(msDome);

  const msSpire = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.58, 12), mats.gold);
  msSpire.position.y = 4.6;
  mainspringGroup.add(msSpire);

  // Interlocking front machined 3D gears + oscillating crank/piston
  const mainGear = createGearMesh(0.98, 16, 0.14, 6, mats.gold, mats.obsidian);
  mainGear.position.set(-0.22, 1.38, 1.05);
  mainspringGroup.add(mainGear);

  const pinionGear = createGearMesh(0.52, 10, 0.14, 5, mats.slateTrim, mats.gold);
  pinionGear.position.set(1.06, 0.96, 1.05);
  mainspringGroup.add(pinionGear);

  // Crank pin + oscillating connecting rod + vertical glass piston
  const pistonHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.5, 20, 1, true), smoothGlassMat);
  pistonHousing.position.set(1.52, 1.65, 0.92);
  mainspringGroup.add(pistonHousing);
  const pistonTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 16), mats.gold);
  pistonTop.position.set(1.52, 2.42, 0.92);
  mainspringGroup.add(pistonTop);
  const pistonBot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 16), mats.obsidian);
  pistonBot.position.set(1.52, 0.88, 0.92);
  mainspringGroup.add(pistonBot);

  const pistonHead = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.28, 16), mats.cyanGlow);
  pistonHead.position.set(1.52, 1.55, 0.92);
  mainspringGroup.add(pistonHead);

  const crankRod = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.085, 0.085), mats.gold);
  crankRod.position.set(0.6, 1.38, 1.18);
  mainspringGroup.add(crankRod);

  const mainspringGauge = makeGaugeUnit(0.42, "STREAK", "#00f2ff", mats.gold, mats.obsidian);
  mainspringGauge.group.position.set(0, 3.16, 1.04);
  mainspringGroup.add(mainspringGauge.group);

  const mainspringLight = new THREE.PointLight(0x00d8ec, 3.4, 9.5, 1.7);
  mainspringLight.position.set(0, 1.9, 1.3);
  mainspringGroup.add(mainspringLight);

  scene.add(mainspringGroup);
  const mainspringExtra = buildMainspringDetails(mainspringGroup, mats, hw);

  const mainspringPlaque = makePlaqueMesh(2.45, 0.42, "AWAITING ACTIVITY", "#00f2ff", mats.gold, mats.obsidianDark);
  mainspringPlaque.group.position.set(-3.7, 0.24, 1.05);
  mainspringPlaque.group.rotation.x = -0.25;
  scene.add(mainspringPlaque.group);

  // ---- 8. COMMIT TELEGRAPH CONSOLE (Center, X = 0.0, Z = +0.45) ----
  const telegraphGroup = new THREE.Group();
  telegraphGroup.position.set(0, 0, 0.45);

  // Sculpted obsidian desk top with gold rim & luminous cyan inlay
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.14, 1.24), mats.obsidian);
  deskTop.position.set(0, 1.34, 0);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  telegraphGroup.add(deskTop);

  const deskGoldRim = new THREE.Mesh(new THREE.BoxGeometry(3.01, 0.045, 1.3), mats.gold);
  deskGoldRim.position.set(0, 1.4, 0);
  telegraphGroup.add(deskGoldRim);

  const deskInlay = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.015, 0.03), mats.cyanGlow);
  deskInlay.position.set(0, 1.42, 0.46);
  telegraphGroup.add(deskInlay);

  // Sculpted iron legs + right drawer cabinet
  for (const [lx, lz] of [[-1.3, -0.48], [-1.3, 0.48], [1.3, -0.48], [1.3, 0.48]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 1.32, 12), mats.obsidian);
    leg.position.set(lx, 0.66, lz);
    leg.castShadow = true;
    telegraphGroup.add(leg);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12), mats.gold);
    foot.position.set(lx, 0.06, lz);
    telegraphGroup.add(foot);
  }
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.02, 1.02), mats.obsidianDark);
  cabinet.position.set(0.86, 0.78, 0);
  telegraphGroup.add(cabinet);
  for (const dy of [0.5, 0.8, 1.1]) {
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.05), mats.gold);
    pull.position.set(0.86, dy, 0.53);
    telegraphGroup.add(pull);
  }

  // Brass swivel stool for Operator cat
  const stool = new THREE.Group();
  stool.position.set(-0.62, 0, 0.08);
  const stoolStem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.12, 12), mats.goldDark);
  stoolStem.position.y = 0.56;
  stool.add(stoolStem);
  const stoolBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.09, 16), mats.obsidian);
  stoolBase.position.y = 0.045;
  stool.add(stoolBase);
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.1, 20), mats.slateTrim);
  stoolSeat.position.y = 1.14;
  stool.add(stoolSeat);
  telegraphGroup.add(stool);

  // Articulated Brass Telegraph Key (physically depresses in exact 1:1 contact with Operator cat's IK paw!)
  const telegraphKeyGroup = new THREE.Group();
  telegraphKeyGroup.position.set(-0.08, 1.42, 0.14);
  const keyBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.28), mats.obsidian);
  keyBase.position.y = 0.03;
  telegraphKeyGroup.add(keyBase);
  const keyLever = new THREE.Group();
  keyLever.position.set(0.12, 0.1, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.06), mats.gold);
  arm.position.set(-0.14, 0, 0);
  keyLever.add(arm);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.055, 16), mats.cyanGlow);
  knob.position.set(-0.27, 0.035, 0);
  keyLever.add(knob);
  telegraphKeyGroup.add(keyLever);
  telegraphGroup.add(telegraphKeyGroup);

  // Crystal & Gold Tape-Reel Telegraph Receiver
  const reelUnit = new THREE.Group();
  reelUnit.position.set(0.84, 1.42, -0.02);
  const reelBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.54), mats.obsidian);
  reelBase.position.y = 0.14;
  reelUnit.add(reelBase);
  const reelFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.65, 0.12), mats.goldDark);
  reelFrame.position.set(0, 0.56, -0.14);
  reelUnit.add(reelFrame);
  const tapeReel = createGearMesh(0.36, 12, 0.07, 5, mats.gold, mats.obsidian);
  tapeReel.position.set(0, 0.78, 0.02);
  reelUnit.add(tapeReel);
  const telegraphGear = createGearMesh(0.22, 8, 0.06, 4, mats.cyanGlow, mats.gold);
  telegraphGear.position.set(-0.34, 0.34, 0.29);
  reelUnit.add(telegraphGear);

  // Flowing glowing translucent paper ticker tape curving off the reel
  const tapeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, 0.78, 0.08),
    new THREE.Vector3(0.38, 0.58, 0.18),
    new THREE.Vector3(0.54, 0.24, 0.25),
    new THREE.Vector3(0.72, 0.04, 0.34),
  ]);
  const tapeRibbon = new THREE.Mesh(
    new THREE.TubeGeometry(tapeCurve, 24, 0.032, 6, false),
    new THREE.MeshStandardMaterial({
      color: 0xdafbff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.75,
      roughness: 0.35,
    })
  );
  reelUnit.add(tapeRibbon);
  telegraphGroup.add(reelUnit);

  // Interactive invisible hitbox over telegraph machine
  const teleHit = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.0, 0.9),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  teleHit.position.set(0.55, 1.85, 0.08);
  telegraphGroup.add(teleHit);
  tagInteractive(teleHit, { act: "telegraph", id: "telegraph", label: "Commit Telegraph" });
  tagInteractive(reelUnit, { act: "telegraph", id: "telegraph", label: "Commit Telegraph" });
  tagInteractive(telegraphKeyGroup, { act: "telegraph", id: "telegraph", label: "Commit Telegraph" });

  scene.add(telegraphGroup);
  const telegraphExtra = buildTelegraphDetails(telegraphGroup, mats, hw);

  const telegraphPlaque = makePlaqueMesh(2.2, 0.38, "COMMIT TELEGRAPH", "#14f0c0", mats.gold, mats.obsidianDark);
  telegraphPlaque.group.position.set(0, 1.06, 1.09);
  telegraphPlaque.group.rotation.x = -0.06;
  scene.add(telegraphPlaque.group);

  // ---- 9. REPO BOILER BANK (Right, X = +5.25, +6.85, +8.45) ----
  const daisGroup = new THREE.Group();
  const dais = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.28, 2.35), mats.obsidian);
  dais.position.set(6.85, 0.14, -0.55);
  dais.receiveShadow = true;
  daisGroup.add(dais);
  const daisGlow = new THREE.Mesh(
    new THREE.BoxGeometry(5.14, 0.024, 2.38),
    new THREE.MeshBasicMaterial({ color: 0x10d898, transparent: true, opacity: 0.55 })
  );
  daisGlow.position.set(6.85, 0.28, -0.55);
  daisGroup.add(daisGlow);
  scene.add(daisGroup);

  const boilerXs = [5.25, 6.85, 8.45];
  const boilerAccents = [
    ["#00f2ff", "#10f5a8"],
    ["#10f5a8", "#00e0ff"],
    ["#18e8ff", "#52ffa8"],
  ];
  const boilers = [];
  const boilerGroups = [];
  let boiler1SideValve = null;

  boilerXs.forEach((bx, i) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, 0.28, -0.6);
    boilerGroups.push(bGroup);

    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.62, 20), mats.obsidian);
    bBase.position.y = 0.31;
    bBase.castShadow = true;
    bBase.receiveShadow = true;
    bGroup.add(bBase);

    const plasmaMat = createPlasmaCoreMaterial(boilerAccents[i][0], boilerAccents[i][1]);
    const plasmaCore = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 2.25, 24, 1, true), plasmaMat);
    plasmaCore.position.y = 1.74;
    bGroup.add(plasmaCore);

    const glassCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.63, 2.32, 28, 1, true), vesselGlassMat);
    glassCyl.position.y = 1.74;
    bGroup.add(glassCyl);

    // Vertical obsidian structural ribs
    for (let r = 0; r < 4; r++) {
      const ang = (r * Math.PI) / 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.4, 8), mats.obsidian);
      rib.position.set(Math.cos(ang) * 0.66, 1.74, Math.sin(ang) * 0.66);
      bGroup.add(rib);
    }

    for (const ry of [0.64, 2.86]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.048, 10, 28), mats.gold);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = ry;
      bGroup.add(collar);
    }

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.46, 20), mats.obsidian);
    crown.position.y = 3.12;
    bGroup.add(crown);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.66, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mats.gold
    );
    dome.position.y = 3.34;
    bGroup.add(dome);

    // Top steam relief valve chimney (offset on middle boiler so Sleeper cat curls comfortably!)
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.36, 10), mats.goldDark);
    vent.position.set(i === 1 ? -0.42 : 0, i === 1 ? 3.86 : 4.08, i === 1 ? -0.25 : 0);
    bGroup.add(vent);

    // Live Analog Gauge
    const gauge = makeGaugeUnit(0.28, "ACT", boilerAccents[i][0], mats.gold, mats.obsidian);
    gauge.group.position.set(0, 3.12, 0.66);
    bGroup.add(gauge.group);

    // Rotating front brass pressure handwheel
    const wheel = createGearMesh(0.27, 8, 0.045, 4, mats.gold, mats.obsidian);
    wheel.position.set(0, 0.68, 0.72);
    bGroup.add(wheel);

    // Side brass pressure valve on a curved elbow pipe protruding cleanly from Boiler 1's front-left rib,
    // facing the viewer (+Z) so the Ladder Engineer's wrench cranking action reads unmistakably!
    if (i === 0) {
      const valvePipeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.56, 2.26, 0.34),
        new THREE.Vector3(-0.78, 2.26, 0.50),
        new THREE.Vector3(-0.78, 2.26, 0.68),
      ]);
      const valvePipe = new THREE.Mesh(new THREE.TubeGeometry(valvePipeCurve, 14, 0.055, 10, false), mats.goldDark);
      bGroup.add(valvePipe);
      const flange = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 14), mats.gold);
      flange.position.set(-0.78, 2.26, 0.66);
      bGroup.add(flange);

      const sideValve = createGearMesh(0.21, 6, 0.055, 0, mats.gold, mats.cyanGlow);
      sideValve.position.set(-0.78, 2.26, 0.72);
      bGroup.add(sideValve);
      boiler1SideValve = sideValve;
    }

    // Clickable boiler vent hitbox
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 3.8, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = 1.9;
    bGroup.add(hit);
    tagInteractive(hit, { act: "vent", id: `boiler-${i}`, boilerIndex: i, label: "Vent Boiler Steam" });

    // Overhead connecting gold bridge pipe to next boiler
    if (i < boilerXs.length - 1) {
      const bridgeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.45, 3.45, 0),
        new THREE.Vector3(0.8, 3.88, 0),
        new THREE.Vector3(1.15, 3.45, 0),
      ]);
      const bridge = new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 16, 0.075, 10, false), mats.goldDark);
      bGroup.add(bridge);
    }

    scene.add(bGroup);

    const plaque = makePlaqueMesh(1.48, 0.38, "—", boilerAccents[i][0], mats.gold, mats.obsidianDark);
    plaque.group.position.set(bx, 0.26, 0.85);
    plaque.group.rotation.x = -0.25;
    scene.add(plaque.group);

    boilers.push({
      x: bx,
      y: 0.28,
      z: -0.6,
      ventPos: new THREE.Vector3(bx + (i === 1 ? -0.42 : 0), i === 1 ? 4.35 : 4.55, -0.6 + (i === 1 ? -0.25 : 0)),
      plasmaMat,
      gauge,
      wheel,
      plaque,
    });
  });

  const boilerBankLight = new THREE.PointLight(0x10d896, 3.8, 11, 1.6);
  boilerBankLight.position.set(6.85, 2.3, 1.25);
  scene.add(boilerBankLight);

  // Rolling Gantry Ladder leaning against Boiler 1
  const ladderGroup = new THREE.Group();
  const ladderBot = new THREE.Vector3(3.72, 0, 0.35);
  const ladderTop = new THREE.Vector3(4.52, 3.65, -0.18);
  const ladderDir = new THREE.Vector3().subVectors(ladderTop, ladderBot);
  const ladderLen = ladderDir.length();
  const ladderQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ladderDir.clone().normalize());
  const ladderMid = ladderBot.clone().add(ladderTop).multiplyScalar(0.5);
  ladderGroup.position.copy(ladderMid);
  ladderGroup.quaternion.copy(ladderQuat);

  for (const sx of [-0.24, 0.24]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, ladderLen, 8), mats.obsidian);
    rail.position.x = sx;
    ladderGroup.add(rail);
  }
  for (let r = 1; r <= 9; r++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.48, 8), mats.gold);
    rung.rotation.z = Math.PI / 2;
    rung.position.y = (r / 10 - 0.5) * ladderLen;
    ladderGroup.add(rung);
  }
  scene.add(ladderGroup);
  ladderGroup.updateMatrixWorld(true);
  // Exact world-space anchors on Rung #5 (feet) and rear rail at Rung #7 (support paw) for rock-steady Ladder Engineer IK
  const rung5Y = (5 / 10 - 0.5) * ladderLen;
  const rail7Y = (7.1 / 10 - 0.5) * ladderLen;
  const ladderAnchors = {
    rungCenter: new THREE.Vector3(0, rung5Y + 0.02, 0.02).applyMatrix4(ladderGroup.matrixWorld),
    leftFoot: new THREE.Vector3(-0.02, rung5Y + 0.04, 0.08).applyMatrix4(ladderGroup.matrixWorld),
    rightFoot: new THREE.Vector3(0.02, rung5Y + 0.04, -0.06).applyMatrix4(ladderGroup.matrixWorld),
    supportHand: new THREE.Vector3(-0.24, rail7Y, -0.02).applyMatrix4(ladderGroup.matrixWorld),
  };
  buildBoilerBankDetails(scene, boilerGroups, boilerXs, ladderGroup, ladderLen, mats, hw);

  // ---- 10. 3D AETHER CONDUIT PIPELINE NETWORK & CLICKABLE JUNCTIONS ----
  const conduitMat = createConduitMaterial();
  const conduitLines = [
    [
      new THREE.Vector3(-7.25, 3.7, -0.5),
      new THREE.Vector3(-7.25, 5.05, -1.35),
      new THREE.Vector3(-4.5, 5.05, -1.55),
      new THREE.Vector3(-1.35, 5.05, -1.65),
      new THREE.Vector3(-1.35, 5.95, -1.95),
      new THREE.Vector3(2.9, 5.95, -1.95),
      new THREE.Vector3(4.85, 4.75, -1.2),
      new THREE.Vector3(5.25, 3.9, -0.65),
    ],
    [
      new THREE.Vector3(-2.75, 2.25, -0.55),
      new THREE.Vector3(-1.45, 2.25, -0.35),
      new THREE.Vector3(-1.12, 1.48, 0.15),
    ],
  ];

  const conduitCurves = [];
  for (const pts of conduitLines) {
    const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.18);
    conduitCurves.push(curve);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.095, 12, false), conduitMat);
    scene.add(tube);

    const glassSleeve = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.132, 14, false), smoothGlassMat);
    scene.add(glassSleeve);
  }

  const junctionCoords = [
    new THREE.Vector3(-4.5, 5.05, -1.55),
    new THREE.Vector3(-1.35, 5.95, -1.95),
    new THREE.Vector3(2.9, 5.95, -1.95),
    new THREE.Vector3(-1.45, 2.25, -0.35),
  ];
  const junctions = junctionCoords.map((pos, idx) => {
    const jGroup = new THREE.Group();
    jGroup.position.copy(pos);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 16), mats.cyanGlow);
    jGroup.add(core);

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 10, 24), mats.gold);
    jGroup.add(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.022, 8, 24), mats.emeraldGlow);
    ringB.rotation.x = Math.PI / 2;
    jGroup.add(ringB);

    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
    jGroup.add(hit);
    tagInteractive(jGroup, { act: "surge", id: `junction-${idx}`, pos: pos.clone(), label: "Aether Junction" });

    scene.add(jGroup);
    return { group: jGroup, ringA, ringB, pos };
  });

  // ---- 11. WALL-MOUNTED TRIPLE-CHIME STEAM WHISTLE ----
  const whistleGroup = new THREE.Group();
  whistleGroup.position.set(3.25, 4.75, -1.65);

  const whistleManifold = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), mats.obsidian);
  whistleGroup.add(whistleManifold);
  for (const [ox, h] of [[-0.14, 0.72], [0, 0.94], [0.14, 0.6]]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, h, 12), mats.gold);
    pipe.position.set(ox, h / 2 + 0.1, 0);
    whistleGroup.add(pipe);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), mats.gold);
    tip.position.set(ox, h + 0.12, 0);
    whistleGroup.add(tip);
  }
  const whistleLever = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.055), mats.gold);
  whistleLever.position.set(0.2, -0.02, 0.1);
  whistleGroup.add(whistleLever);

  const whistleCord = new THREE.Group();
  whistleCord.position.set(0.38, -0.04, 0.12);
  const cordLine = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.45, 8), mats.goldDark);
  cordLine.position.y = -0.72;
  whistleCord.add(cordLine);
  const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 10, 20), mats.amberGlow);
  pullRing.position.y = -1.52;
  whistleCord.add(pullRing);
  whistleGroup.add(whistleCord);

  const whistleHit = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.3, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
  whistleHit.position.set(0.22, -0.65, 0.12);
  whistleGroup.add(whistleHit);
  tagInteractive(whistleGroup, {
    act: "whistle",
    id: "whistle",
    pos: new THREE.Vector3(3.35, 4.95, -1.55),
    label: "Pull Steam Whistle",
  });
  scene.add(whistleGroup);
  const conduitExtra = buildConduitAndWhistleDetails(
    scene,
    conduitCurves,
    junctions,
    whistleGroup,
    whistleCord,
    mats,
    hw
  );

  // ---- 12. BIOLUMINESCENT AETHER AIRSHIP ----
  const airshipGroup = new THREE.Group();
  airshipGroup.position.set(0, 6.95, -2.2);

  // Sleek profiled dirigible hull via LatheGeometry rotated along X axis
  const hullProfile = [];
  for (let i = 0; i <= 24; i++) {
    const f = i / 24;
    const x = (f - 0.5) * 3.4;
    const r = Math.sin(f * Math.PI) * (0.64 + 0.12 * Math.sin(f * Math.PI * 0.85));
    hullProfile.push(new THREE.Vector2(Math.max(0.01, r), x));
  }
  const hullGeo = new THREE.LatheGeometry(hullProfile, 24);
  hullGeo.rotateZ(-Math.PI / 2);
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x162438,
    metalness: 0.74,
    roughness: 0.26,
    emissive: 0x051828,
    emissiveIntensity: 0.7,
  });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  airshipGroup.add(hull);

  // Gleaming gold longitudinal ribs & glowing cyan buoyancy bands
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3;
    const ribPts = hullProfile.map((p) => new THREE.Vector3(p.y, Math.cos(ang) * (p.x + 0.015), Math.sin(ang) * (p.x + 0.015)));
    const rib = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 24, 0.018, 6, false),
      i % 2 === 0 ? mats.gold : mats.cyanGlow
    );
    airshipGroup.add(rib);
  }
  for (const bx of [-0.95, 0, 0.95]) {
    const r = Math.sqrt(Math.max(0.05, 1 - (bx / 1.75) ** 2)) * 0.69;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 8, 24), mats.gold);
    hoop.rotation.y = Math.PI / 2;
    hoop.position.x = bx;
    airshipGroup.add(hoop);
  }

  // Tail fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-0.55, 0.42);
  finShape.lineTo(-0.7, 0.08);
  finShape.lineTo(-0.2, -0.05);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.03, bevelEnabled: false });
  finGeo.center();
  for (const rotX of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const fin = new THREE.Mesh(finGeo, mats.goldDark);
    fin.position.set(-1.35, 0, 0);
    fin.rotation.x = rotX;
    fin.position.y += Math.cos(rotX) * 0.35;
    fin.position.z += Math.sin(rotX) * 0.35;
    airshipGroup.add(fin);
  }

  // Nose beacon + gondola + twin spinning propellers
  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.35, 12), mats.gold);
  noseCone.rotation.z = -Math.PI / 2;
  noseCone.position.x = 1.82;
  airshipGroup.add(noseCone);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), mats.cyanGlow);
  beacon.position.x = 1.98;
  airshipGroup.add(beacon);

  const gondola = new THREE.Group();
  gondola.position.set(0.05, -1.70, 0);
  const gHull = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.34, 0.58), mats.obsidian);
  gondola.add(gHull);
  const gTrim = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.055, 0.64), mats.gold);
  gTrim.position.y = 0.17;
  gondola.add(gTrim);
  const gGlow = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.045, 0.6), mats.cyanGlow);
  gGlow.position.y = -0.04;
  gondola.add(gGlow);

  // Suspension cables giving generous open-air headroom below the ventral keel for the Aviator Pilot Dog
  for (const [cx, cz] of [[-0.48, 0.24], [-0.48, -0.24], [0.48, 0.24], [0.48, -0.24]]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.22, 6), mats.goldDark);
    cable.position.set(cx, 0.76, cz);
    gondola.add(cable);
  }

  // Twin side brass propellers
  const propellers = [];
  for (const pz of [-0.38, 0.38]) {
    const prop = new THREE.Group();
    prop.position.set(-0.66, 0.04, pz);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.46, 0.08), mats.gold);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.46), mats.gold);
    prop.add(blade1, blade2);
    gondola.add(prop);
    propellers.push(prop);
  }

  // Dark obsidian pilot headrest & brass wind-arch behind gondola so pilot dog reads crisply against window sky!
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.08), mats.obsidianDark);
  backrest.position.set(0.05, 0.44, -0.26);
  gondola.add(backrest);
  const backRim = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.1), mats.gold);
  backRim.position.set(0.05, 0.74, -0.26);
  gondola.add(backRim);

  // Mount point for the Aviator Pilot Dog inside the open gondola (clean natural headroom clear of keel)
  const pilotMount = new THREE.Group();
  pilotMount.position.set(-0.04, 0.08, 0.04);
  pilotMount.scale.setScalar(0.95);
  gondola.add(pilotMount);
  airshipGroup.add(gondola);

  // Trailing Waving PR Banner Pennant
  const banner = createBannerTexture("GITHUB PRS");
  const bannerMat = createBannerMaterial(banner.texture);
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 0.68, 22, 4), bannerMat);
  bannerMesh.position.set(-3.15, -0.08, 0);
  airshipGroup.add(bannerMesh);

  // Tow cables from airship tail to banner
  for (const ty of [-0.22, 0.22]) {
    const tow = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.65, 6), mats.gold);
    tow.rotation.z = Math.PI / 2;
    tow.position.set(-1.62, -0.08 + ty * 0.6, 0);
    airshipGroup.add(tow);
  }

  const airshipHit = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
  airshipHit.position.set(-0.2, -0.35, 0);
  airshipGroup.add(airshipHit);
  tagInteractive(airshipGroup, { act: "airdrop", id: "airship", label: "Drop PR Parcel" });
  scene.add(airshipGroup);

  // ---- 13. CLOCKWORK BIOLUMINESCENT AETHER MOTH (flutters in 3D, swoops over kitten!) ----
  const aetherMoth = new THREE.Group();
  aetherMoth.position.set(0, 0.65, 2.02);

  // Slender sculpted champagne-gold thorax & glowing bioluminescent abdomen
  const mothBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.09, 6, 10), mats.gold);
  mothBody.rotation.x = Math.PI / 2;
  aetherMoth.add(mothBody);

  const mothLantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 14, 12),
    new THREE.MeshStandardMaterial({
      color: 0x14d4b4,
      emissive: 0x00bdd6,
      emissiveIntensity: 1.05,
      roughness: 0.16,
    })
  );
  mothLantern.scale.set(0.85, 0.85, 1.35);
  mothLantern.position.z = -0.075;
  aetherMoth.add(mothLantern);

  // Delicate curved golden antennae
  for (const side of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.005, 0.095, 5), mats.gold);
    ant.position.set(side * 0.025, 0.025, 0.095);
    ant.rotation.set(0.75, 0, -side * 0.35);
    aetherMoth.add(ant);
  }

  // Sculpted iridescent forewing + hindwing shapes
  const foreShape = new THREE.Shape();
  foreShape.moveTo(0, 0);
  foreShape.bezierCurveTo(0.07, 0.09, 0.22, 0.14, 0.25, 0.03);
  foreShape.bezierCurveTo(0.26, -0.05, 0.14, -0.08, 0, -0.03);
  foreShape.closePath();

  const hindShape = new THREE.Shape();
  hindShape.moveTo(0, -0.02);
  hindShape.bezierCurveTo(0.08, -0.02, 0.17, -0.09, 0.14, -0.17);
  hindShape.bezierCurveTo(0.08, -0.19, 0.02, -0.12, 0, -0.06);
  hindShape.closePath();

  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x3ad8e8,
    emissive: 0x0cb896,
    emissiveIntensity: 0.72,
    transparent: true,
    opacity: 0.76,
    roughness: 0.18,
    side: THREE.DoubleSide,
  });
  const foreGeo = new THREE.ShapeGeometry(foreShape, 12);
  const hindGeo = new THREE.ShapeGeometry(hindShape, 10);

  const mothWings = [];
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * 0.02, 0.015, 0.01);
    const fw = new THREE.Mesh(foreGeo, wingMat);
    fw.rotation.x = -Math.PI / 2;
    const hw = new THREE.Mesh(hindGeo, wingMat);
    hw.rotation.x = -Math.PI / 2;
    if (side < 0) {
      fw.scale.x = -1;
      hw.scale.x = -1;
    }
    // Thin gold leading-edge wing spar
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.003, 0.23, 5), mats.gold);
    spar.rotation.z = Math.PI / 2;
    spar.rotation.y = side * -0.22;
    spar.position.set(side * 0.115, 0.004, 0.03);
    hinge.add(fw, hw, spar);
    aetherMoth.add(hinge);
    mothWings.push({ hinge, side });
  }

  const mothHit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  aetherMoth.add(mothHit);
  tagInteractive(aetherMoth, { act: "pet", id: "kitten", label: "Clockwork Aether Moth" });

  const mothLight = new THREE.PointLight(0x00f2ff, 2.0, 3.6, 1.8);
  aetherMoth.add(mothLight);
  aetherMoth.userData.wings = mothWings;
  scene.add(aetherMoth);
  const airshipExtra = buildAirshipAndMothDetails(airshipGroup, gondola, aetherMoth, mats);
  const reactorBubbles = createReactorBubbles(scene, mats, [
    { x: -3.7, yMin: 0.65, z: -0.6, radius: 0.72, height: 2.1 },
    { x: 5.25, yMin: 0.96, z: -0.6, radius: 0.44, height: 2.0 },
    { x: 6.85, yMin: 0.96, z: -0.6, radius: 0.44, height: 2.0 },
    { x: 8.45, yMin: 0.96, z: -0.6, radius: 0.44, height: 2.0 },
  ]);
  hw.flush(scene);

  // ---- 14. FOREGROUND DEPTH CORNER GEARS ----
  const fgLeft = createGearMesh(1.35, 14, 0.16, 6, mats.obsidianDark, mats.goldDark);
  fgLeft.position.set(-10.4, -0.35, 3.8);
  scene.add(fgLeft);
  const fgRight = createGearMesh(1.55, 16, 0.16, 6, mats.obsidianDark, mats.goldDark);
  fgRight.position.set(10.6, -0.45, 3.8);
  scene.add(fgRight);

  // ---- 15. CINEMATIC STUDIO & ARCHITECTURAL GALLERY LIGHTING RIG ----
  const hemiLight = new THREE.HemisphereLight(0x78d6ff, 0x1d2e48, 1.48);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xd8f0ff, 2.05);
  keyLight.position.set(5, 11, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -2;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLeft = new THREE.DirectionalLight(0xffc266, 1.05);
  rimLeft.position.set(-10, 6, 5);
  scene.add(rimLeft);

  const rimRight = new THREE.DirectionalLight(0x28f5b8, 1.15);
  rimRight.position.set(10, 6, 1);
  scene.add(rimRight);

  // Architectural gallery wall washes so the vaulted stonework, arches & gears glow with rich depth
  const archWashLeft = new THREE.PointLight(0x52b8ff, 6.5, 15, 1.4);
  archWashLeft.position.set(-7.4, 7.2, -3.2);
  scene.add(archWashLeft);

  const archWashCenter = new THREE.PointLight(0x6ad4ff, 4.2, 16, 1.5);
  archWashCenter.position.set(0, 7.6, -2.2);
  scene.add(archWashCenter);

  const archWashRight = new THREE.PointLight(0x38e8c8, 6.5, 15, 1.4);
  archWashRight.position.set(7.4, 7.2, -3.2);
  scene.add(archWashRight);

  // Dedicated soft top halo light so the charcoal Sleeper cat silhouette gleams crisply
  const sleeperRim = new THREE.PointLight(0x7af2ff, 2.6, 5.5, 1.8);
  sleeperRim.position.set(6.85, 5.2, 0.65);
  scene.add(sleeperRim);

  // Dedicated front warm-cool fill on the kitten/telegraph stage
  const stageFill = new THREE.PointLight(0xc2f2ff, 2.8, 13, 1.5);
  stageFill.position.set(0, 3.6, 4.8);
  scene.add(stageFill);

  return {
    mats,
    skyMat,
    godRayMat,
    conduitMat,
    fireShaderMat,
    bannerMat,
    banner,
    glowPools,
    lanterns,
    sconces,
    bgGears,
    fgLeft,
    fgRight,
    fireboxLight,
    fireboxGauge,
    mainspring: {
      group: mainspringGroup,
      plasmaMat: msPlasmaMat,
      helixGroup,
      mainGear,
      pinionGear,
      crankRod,
      pistonHead,
      gauge: mainspringGauge,
      plaque: mainspringPlaque,
      light: mainspringLight,
      governorHub: mainspringExtra.governorHub,
      governorArms: mainspringExtra.governorArms,
    },
    telegraph: {
      group: telegraphGroup,
      keyLever,
      tapeReel,
      gear: telegraphGear,
      statusBulbs: telegraphExtra.statusBulbs,
      sparkMat: telegraphExtra.sparkMat,
      galvNeedle: telegraphExtra.galvNeedle,
      knobWorldPos: new THREE.Vector3(-0.23, 1.56, 0.59),
    },
    boilers,
    boiler1SideValve,
    boiler1SideValveWorldPos: new THREE.Vector3(4.47, 2.54, 0.12),
    ladderAnchors,
    boilerBankLight,
    junctions,
    conduitTurbines: conduitExtra.flowTurbines,
    whistle: {
      group: whistleGroup,
      lever: whistleLever,
      cord: whistleCord,
      ventPos: new THREE.Vector3(3.25, 5.72, -1.65),
    },
    airship: {
      group: airshipGroup,
      propellers,
      pilotMount,
      bowAnemometer: airshipExtra.bowAnemometer,
    },
    aetherMoth,
    arch: archExtra,
    reactorBubbles,
    lights: { hemiLight, keyLight, rimLeft, rimRight, stageFill },
  };
}

export function updateWorkshop(w, state) {
  const { tSec, gearPhase, pulsePhase, dayMix, surgeAmt, fireBoost, whistlePull, telegraphBoost, data, airshipX, mothPos, mothDir, mothClimb } = state;

  // Shaders
  w.skyMat.uniforms.uTime.value = tSec;
  w.skyMat.uniforms.uDayMix.value = dayMix;
  w.skyMat.uniforms.uSurge.value = surgeAmt;

  w.arch.windowGlassMat.uniforms.uTime.value = tSec;
  w.arch.windowGlassMat.uniforms.uDayMix.value = dayMix;
  w.arch.astroRete.rotation.z = -tSec * 0.18;
  w.arch.minuteHand.rotation.z = -tSec * 0.22;
  w.arch.hourHand.rotation.z = -0.85 - tSec * 0.018;

  w.godRayMat.uniforms.uTime.value = tSec;
  w.godRayMat.uniforms.uDayMix.value = dayMix;
  w.godRayMat.uniforms.uSurge.value = surgeAmt;

  w.conduitMat.uniforms.uPhase.value = pulsePhase * 0.0022;
  w.conduitMat.uniforms.uSurge.value = surgeAmt;

  w.fireShaderMat.uniforms.uTime.value = tSec;
  w.fireShaderMat.uniforms.uIntensity.value = 1.0 + fireBoost * 0.65;

  w.bannerMat.uniforms.uTime.value = tSec;

  // Smooth Midnight Bioluminescence <-> Twilight Sapphire Atelier lighting transition
  w.lights.hemiLight.intensity = 1.45 + dayMix * 0.72;
  w.lights.keyLight.intensity = 1.98 + dayMix * 1.1;
  w.lights.keyLight.color.setHex(0xd8f0ff).lerp(new THREE.Color(0xf2f8ff), dayMix);
  w.lights.stageFill.intensity = 2.75 + dayMix * 1.15;

  // Swaying lanterns & sconces
  for (const l of w.lanterns) {
    l.pivot.rotation.z = Math.sin(tSec * 0.8 + l.phase) * 0.032;
    l.light.intensity = (4.0 - dayMix * 1.4) + Math.sin(tSec * 6.5 + l.phase) * 0.25;
  }
  for (const s of w.sconces) {
    s.intensity = 2.4 - dayMix * 0.9;
  }

  // Firebox flicker & gauge
  const fireFlicker = 0.92 + 0.12 * Math.sin(tSec * 12.3) + 0.06 * Math.sin(tSec * 23.1);
  w.fireboxLight.intensity = (4.1 + fireBoost * 2.8) * fireFlicker;
  w.glowPools.fire.uniforms.uOpacity.value = 0.28 + fireBoost * 0.18 + 0.03 * Math.sin(tSec * 10);
  w.fireboxGauge.update(0.7 + fireBoost * 0.16 + Math.sin(tSec * 2.2) * 0.025);

  // Mainspring Reactor — live commit streak
  const streakFrac = data.streakDays === null ? 0.32 : Math.min(1, Math.max(0.15, data.streakDays / 30));
  const msSpin = gearPhase * (0.45 + streakFrac);
  w.mainspring.helixGroup.rotation.y = tSec * (0.55 + surgeAmt * 1.8);
  w.mainspring.plasmaMat.uniforms.uTime.value = tSec;
  w.mainspring.plasmaMat.uniforms.uLevel.value = 0.28 + streakFrac * 0.56;
  w.mainspring.plasmaMat.uniforms.uSurge.value = surgeAmt;
  w.mainspring.mainGear.rotation.z = -msSpin;
  w.mainspring.pinionGear.rotation.z = msSpin * (16 / 10);
  w.mainspring.governorHub.rotation.y = tSec * (2.6 + streakFrac * 2.2 + surgeAmt * 4.5);
  const govFlare = 0.06 + streakFrac * 0.14 + surgeAmt * 0.22;
  for (const { armPivot, side } of w.mainspring.governorArms) {
    armPivot.rotation.z = side * govFlare;
  }
  w.mainspring.light.intensity = 3.2 + surgeAmt * 2.8;
  w.glowPools.mainspring.uniforms.uOpacity.value = 0.24 + surgeAmt * 0.18;

  // Articulated crank-rod & vertical piston driven by main gear rotation
  const crankR = 0.58;
  const cx = -0.22 + Math.cos(-msSpin) * crankR;
  const cy = 1.38 + Math.sin(-msSpin) * crankR;
  const px = 1.52;
  const py = 1.55 + Math.sin(-msSpin) * 0.42;
  w.mainspring.pistonHead.position.y = py;
  w.mainspring.crankRod.position.set((cx + px) / 2, (cy + py) / 2, 1.18);
  w.mainspring.crankRod.rotation.z = Math.atan2(py - cy, px - cx);
  w.mainspring.crankRod.scale.x = Math.hypot(px - cx, py - cy) / 1.7;

  w.mainspring.gauge.update(streakFrac + Math.sin(tSec * 1.6) * 0.012);
  w.mainspring.plaque.setText(
    data.streakDays === null ? "AWAITING ACTIVITY" : `${data.streakDays} DAYS UNDER STEAM`
  );

  // Telegraph reel, gear, telemetry bulbs & electric spark contact
  const teleRate = 1 + telegraphBoost * 3.0;
  w.telegraph.tapeReel.rotation.z = -tSec * 0.9 * teleRate;
  w.telegraph.gear.rotation.z = tSec * 2.4 * teleRate;
  for (const b of w.telegraph.statusBulbs) {
    b.mat.emissiveIntensity = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * (2.4 * teleRate) + b.phase));
  }
  const keyActive = Math.abs(w.telegraph.keyLever.rotation.z) > 0.05;
  w.telegraph.sparkMat.emissiveIntensity = keyActive ? 1.85 : 0.15;
  w.telegraph.galvNeedle.rotation.z = -0.35 + Math.sin(tSec * 5.2 * teleRate) * (0.28 + telegraphBoost * 0.45);

  // Repo Boiler Bank — live top 3 public repos
  const bubbleLevels = [0.28 + streakFrac * 0.56];
  w.boilers.forEach((b, i) => {
    const reading = data.boilers[i] ?? { name: "—", pressure: 0.15 };
    const level = 0.22 + reading.pressure * 0.66;
    bubbleLevels.push(level);
    b.plasmaMat.uniforms.uTime.value = tSec + i * 1.7;
    b.plasmaMat.uniforms.uLevel.value = level;
    b.plasmaMat.uniforms.uSurge.value = surgeAmt;
    b.gauge.update(reading.pressure + Math.sin(tSec * 1.8 + i) * 0.015);
    b.wheel.rotation.z = Math.sin(tSec * 0.6 + i * 2) * 0.25 + surgeAmt * tSec * 2.0;
    b.plaque.setText(reading.name.toUpperCase());
  });
  w.reactorBubbles.update(tSec, surgeAmt, bubbleLevels);
  w.boilerBankLight.intensity = 3.6 + surgeAmt * 2.5;

  // Junction spinning rings & internal brass flow turbines
  w.junctions.forEach((j, idx) => {
    const rate = 1.1 + surgeAmt * 4.5;
    j.ringA.rotation.y = tSec * rate + idx;
    j.ringA.rotation.x = Math.sin(tSec * 0.7 + idx) * 0.4;
    j.ringB.rotation.z = -tSec * rate * 1.3;
    w.conduitTurbines[idx].rotation.z = tSec * (2.4 + surgeAmt * 7.5) * (idx % 2 === 0 ? 1 : -1);
  });

  // Whistle pull animation
  w.whistle.lever.rotation.z = -whistlePull * 0.48;
  w.whistle.cord.position.y = -0.04 - whistlePull * 0.34;
  w.whistle.cord.rotation.z = Math.sin(tSec * 18) * whistlePull * 0.08;

  // Airship gliding smoothly across the upper cathedral arches above the conduits
  w.airship.group.position.x = airshipX;
  w.airship.group.position.y = 7.22 + Math.sin(tSec * 1.15) * 0.14;
  w.airship.group.rotation.z = Math.cos(tSec * 1.15) * 0.025;
  w.airship.group.rotation.y = Math.sin(tSec * 0.5) * 0.04;
  for (const prop of w.airship.propellers) {
    prop.rotation.x += 0.36;
  }
  w.airship.bowAnemometer.rotation.x -= 0.24;
  const prText =
    data.openPrs === null
      ? "GITHUB PRS"
      : `${data.openPrs} PR${data.openPrs === 1 ? "" : "S"} INBOUND`;
  w.banner.setText(prText);

  // Clockwork Bioluminescent Aether Moth fluttering in 3D & swooping cleanly above the kitten
  if (mothPos) {
    w.aetherMoth.position.copy(mothPos);
    w.aetherMoth.rotation.y = mothDir >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    w.aetherMoth.rotation.x = -(mothClimb ?? 0) * 0.35;
    w.aetherMoth.rotation.z = Math.sin(tSec * 4.5) * 0.14;
    const flap = Math.sin(tSec * 36);
    for (const wing of w.aetherMoth.userData.wings) {
      wing.hinge.rotation.z = wing.side * (0.28 + flap * 0.78);
    }
  }

  // Background & foreground gears
  for (const bg of w.bgGears) bg.mesh.rotation.z = tSec * bg.speed;
  w.fgLeft.rotation.z = -tSec * 0.25;
  w.fgRight.rotation.z = tSec * 0.2;
}
