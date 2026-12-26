import * as THREE from "../vendor/three-bundle.min.js?v=c59c587707a9";
import { createParticleSprite } from "./textures.js?v=c59c587707a9";

function makeHeartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.06);
  s.bezierCurveTo(0, 0.14, -0.14, 0.14, -0.14, 0.03);
  s.bezierCurveTo(-0.14, -0.06, -0.04, -0.11, 0, -0.16);
  s.bezierCurveTo(0.04, -0.11, 0.14, -0.06, 0.14, 0.03);
  s.bezierCurveTo(0.14, 0.14, 0, 0.14, 0, 0.06);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function createEffects3D(scene, hudLayer) {
  const glowTex = createParticleSprite("glow");
  const steamTex = createParticleSprite("steam");
  const sparkTex = createParticleSprite("spark");

  // ---- 1. Ambient Cathedral Bioluminescent Aether Motes (GPU Points) ----
  const moteCount = 180;
  const motePos = new Float32Array(moteCount * 3);
  const moteCol = new Float32Array(moteCount * 3);
  const moteMeta = [];
  const palette = [
    new THREE.Color(0x00f2ff),
    new THREE.Color(0x10f5a8),
    new THREE.Color(0xffc85c),
  ];
  for (let i = 0; i < moteCount; i++) {
    const x = (Math.random() - 0.5) * 20;
    const y = 0.4 + Math.random() * 8.6;
    const z = -4.2 + Math.random() * 7.2;
    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;
    const c = palette[i % 10 === 0 ? 2 : i % 2];
    moteCol[i * 3] = c.r;
    moteCol[i * 3 + 1] = c.g;
    moteCol[i * 3 + 2] = c.b;
    moteMeta.push({ x, y, z, vy: 0.09 + Math.random() * 0.22, ph: Math.random() * 6.28 });
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute("color", new THREE.BufferAttribute(moteCol, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.15,
    map: glowTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(moteGeo, moteMat));

  // ---- 2. Ambient Rising Firebox Embers ----
  const emberCount = 42;
  const emberPos = new Float32Array(emberCount * 3);
  const emberMeta = [];
  for (let i = 0; i < emberCount; i++) {
    const x = -7.75 + Math.random() * 1.1;
    const y = 0.65 + Math.random() * 3.6;
    const z = 0.2 + Math.random() * 0.7;
    emberPos[i * 3] = x;
    emberPos[i * 3 + 1] = y;
    emberPos[i * 3 + 2] = z;
    emberMeta.push({ x, y, z, vy: 0.45 + Math.random() * 0.75, ph: Math.random() * 6.28 });
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    size: 0.14,
    map: sparkTex,
    color: 0xffa62b,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(emberGeo, emberMat));

  // ---- 3. Pooled Dynamic 3D Effects ----
  const sparks = [];
  const steams = [];
  const hearts = [];
  const scraps = [];
  const parcels = [];
  const rings = [];
  const echoes = [];

  const heartGeo = makeHeartGeometry();
  const heartMatBase = new THREE.MeshStandardMaterial({
    color: 0xff5fa8,
    emissive: 0xff3c94,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const scrapGeo = new THREE.PlaneGeometry(0.18, 0.11);
  const scrapMatBase = new THREE.MeshBasicMaterial({
    color: 0xdffbff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });
  const ringGeo = new THREE.RingGeometry(0.86, 1.0, 48);

  // Expanding 3D bioluminescent acoustic ripple rings when sounds play
  function spawnSonicRing(origin, colorHex = 0x00f2ff, count = 2, maxRadius = 1.45) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.copy(origin);
      mesh.scale.setScalar(0.14);
      scene.add(mesh);
      rings.push({
        mesh,
        mat,
        delay: i * 0.16,
        life: 0,
        maxLife: 0.85 + i * 0.15,
        maxRadius,
      });
    }
  }

  function spawnSparks(origin, count, colorHex, speed = 2.6) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sparkTex,
        color: colorHex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(origin);
      const s = 0.12 + Math.random() * 0.14;
      sprite.scale.set(s, s, 1);
      scene.add(sprite);
      sparks.push({
        sprite,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          0.55 + Math.random() * speed * 0.85,
          (Math.random() - 0.5) * speed * 0.65
        ),
        life: 0,
        maxLife: 0.5 + Math.random() * 0.5,
      });
    }
  }

  function spawnSteam(origin, count = 8, boost = 1) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: steamTex,
        color: 0xbcf6ff,
        transparent: true,
        opacity: 0.4 * boost,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.18, Math.random() * 0.12, (Math.random() - 0.5) * 0.18)
      );
      const s = 0.34 + Math.random() * 0.24;
      sprite.scale.set(s, s, 1);
      scene.add(sprite);
      steams.push({
        sprite,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.72 * boost,
          (1.25 + Math.random() * 1.1) * boost,
          (Math.random() - 0.5) * 0.4
        ),
        life: 0,
        maxLife: 1.0 + Math.random() * 0.7,
        baseScale: s,
      });
    }
  }

  function spawnHearts(origin, count = 5) {
    for (let i = 0; i < count; i++) {
      const mat = heartMatBase.clone();
      mat.transparent = true;
      const mesh = new THREE.Mesh(heartGeo, mat);
      mesh.position.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.12 + Math.random() * 0.28, (Math.random() - 0.5) * 0.3)
      );
      mesh.scale.setScalar(0.55 + Math.random() * 0.42);
      scene.add(mesh);
      hearts.push({
        mesh,
        mat,
        vy: 0.62 + Math.random() * 0.5,
        ph: Math.random() * 6.28,
        life: 0,
        maxLife: 1.3 + Math.random() * 0.45,
      });
    }
  }

  function spawnScraps(origin, count = 10) {
    for (let i = 0; i < count; i++) {
      const mat = scrapMatBase.clone();
      const mesh = new THREE.Mesh(scrapGeo, mat);
      mesh.position.copy(origin);
      scene.add(mesh);
      scraps.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.35) * 2.4,
          1.4 + Math.random() * 1.8,
          (Math.random() - 0.5) * 1.4
        ),
        rotVel: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 0,
        maxLife: 1.2 + Math.random() * 0.6,
      });
    }
  }

  function spawnParcel(origin, onLand) {
    if (parcels.length >= 3) return;
    const group = new THREE.Group();
    group.position.copy(origin);

    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({
        color: 0x00f2ff,
        emissive: 0x00b8d4,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    canopy.position.y = 0.65;
    group.add(canopy);

    const cordMat = new THREE.MeshBasicMaterial({ color: 0xf2c66d });
    for (const [cx, cz] of [[-0.36, 0], [0.36, 0], [0, -0.36], [0, 0.36]]) {
      const len = Math.hypot(cx, 0.52, cz);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 4), cordMat);
      cord.position.set(cx * 0.5, 0.4, cz * 0.5);
      cord.lookAt(origin.x + cx, origin.y + 0.66, origin.z + cz);
      cord.rotateX(Math.PI / 2);
      group.add(cord);
    }

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.3, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x121d2e, metalness: 0.65, roughness: 0.35 })
    );
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.06, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xffc854, emissive: 0xffa624, emissiveIntensity: 1.1 })
    );
    group.add(crate, ribbon);
    scene.add(group);

    parcels.push({
      group,
      canopy,
      vy: 0.35,
      ph: Math.random() * 6.28,
      landed: false,
      landAge: 0,
      onLand,
    });
  }

  // Airy, borderless editorial luminous sound captions (replaces chunky black cartoon pills!)
  function speak(worldPos, text, accent = "gold") {
    const el = document.createElement("div");
    el.className = `sound-echo echo-${accent}`;
    el.textContent = text;
    hudLayer.appendChild(el);
    echoes.push({
      el,
      worldPos: worldPos.clone(),
      age: 0,
      maxAge: 2.1,
    });
  }

  const projVec = new THREE.Vector3();

  function update(tSec, dtSec, camera, viewW, viewH, state) {
    // Ambient aether motes
    const mArr = moteGeo.attributes.position.array;
    for (let i = 0; i < moteCount; i++) {
      const m = moteMeta[i];
      m.y += m.vy * dtSec * (1 + state.surgeAmt * 1.4);
      if (m.y > 9.2) m.y = 0.35;
      mArr[i * 3] = m.x + Math.sin(tSec * 0.75 + m.ph) * 0.25;
      mArr[i * 3 + 1] = m.y;
      mArr[i * 3 + 2] = m.z;
    }
    moteGeo.attributes.position.needsUpdate = true;

    // Firebox embers
    const eArr = emberGeo.attributes.position.array;
    for (let i = 0; i < emberCount; i++) {
      const e = emberMeta[i];
      e.y += e.vy * dtSec * (1 + state.fireBoost * 1.5);
      if (e.y > 4.4) e.y = 0.65;
      eArr[i * 3] = e.x + Math.sin(tSec * 2.4 + e.ph) * 0.22;
      eArr[i * 3 + 1] = e.y;
      eArr[i * 3 + 2] = e.z;
    }
    emberGeo.attributes.position.needsUpdate = true;

    // Delicate stardust wake behind the rolling bioluminescent gyro-orb
    if (dtSec > 0 && state.orbPos && Math.random() < 0.28) {
      spawnSparks(state.orbPos, 1, 0x00f2ff, 0.55);
    }

    // Continuous whistle & periodic boiler relief steam
    if (state.whistleActive && Math.random() < 0.72) {
      spawnSteam(state.whistlePos, 2, 1.45);
      for (const vp of state.boilerVents) {
        if (Math.random() < 0.48) spawnSteam(vp, 1, 1.3);
      }
    } else if (dtSec > 0) {
      state.boilerVents.forEach((vp, idx) => {
        if (Math.sin(tSec * 1.1 + idx * 2.2) > 0.78 && Math.random() < 0.2) {
          spawnSteam(vp, 1, 0.72);
        }
      });
    }

    // 3D Expanding Acoustic Ripple Rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dtSec;
      if (r.life < r.delay) continue;
      const active = r.life - r.delay;
      if (active >= r.maxLife) {
        scene.remove(r.mesh);
        r.mat.dispose();
        rings.splice(i, 1);
        continue;
      }
      const u = active / r.maxLife;
      const eased = 1 - Math.pow(1 - u, 3);
      r.mesh.scale.setScalar(0.14 + eased * r.maxRadius);
      r.mesh.lookAt(camera.position);
      r.mat.opacity = Math.sin(u * Math.PI) * (1 - u) * 0.75;
    }

    // Sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        scene.remove(p.sprite);
        p.mat.dispose();
        sparks.splice(i, 1);
        continue;
      }
      p.vel.y -= 4.2 * dtSec;
      p.sprite.position.addScaledVector(p.vel, dtSec);
      p.mat.opacity = 1 - p.life / p.maxLife;
    }

    // Steam puffs
    for (let i = steams.length - 1; i >= 0; i--) {
      const p = steams[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        scene.remove(p.sprite);
        p.mat.dispose();
        steams.splice(i, 1);
        continue;
      }
      p.vel.y *= Math.pow(0.42, dtSec);
      p.sprite.position.addScaledVector(p.vel, dtSec);
      const frac = p.life / p.maxLife;
      const sc = p.baseScale * (1 + frac * 2.4);
      p.sprite.scale.set(sc, sc, 1);
      p.mat.opacity = (1 - frac) * 0.4;
    }

    // Floating hearts
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.life += dtSec;
      if (h.life >= h.maxLife) {
        scene.remove(h.mesh);
        h.mat.dispose();
        hearts.splice(i, 1);
        continue;
      }
      h.mesh.position.y += h.vy * dtSec;
      h.mesh.position.x += Math.sin(tSec * 4 + h.ph) * 0.35 * dtSec;
      h.mesh.rotation.y += 2.6 * dtSec;
      h.mat.opacity = 1 - Math.pow(h.life / h.maxLife, 1.5);
    }

    // Tumbling luminous commit slips
    for (let i = scraps.length - 1; i >= 0; i--) {
      const s = scraps[i];
      s.life += dtSec;
      if (s.life >= s.maxLife) {
        scene.remove(s.mesh);
        s.mat.dispose();
        scraps.splice(i, 1);
        continue;
      }
      s.vel.y -= 4.2 * dtSec;
      s.mesh.position.addScaledVector(s.vel, dtSec);
      s.mesh.rotation.x += s.rotVel.x * dtSec;
      s.mesh.rotation.y += s.rotVel.y * dtSec;
      s.mesh.rotation.z += s.rotVel.z * dtSec;
      s.mat.opacity = 1 - s.life / s.maxLife;
    }

    // Parachuted PR parcels
    for (let i = parcels.length - 1; i >= 0; i--) {
      const p = parcels[i];
      if (!p.landed) {
        p.vy = Math.min(1.65, p.vy + 1.4 * dtSec);
        p.group.position.y -= p.vy * dtSec;
        p.group.position.x += Math.sin(tSec * 2.4 + p.ph) * 0.48 * dtSec;
        p.group.rotation.z = Math.cos(tSec * 2.4 + p.ph) * 0.16;
        if (p.group.position.y <= 0.2) {
          p.group.position.y = 0.2;
          p.group.rotation.z = 0;
          p.canopy.visible = false;
          p.landed = true;
          const landPos = p.group.position.clone().add(new THREE.Vector3(0, 0.2, 0));
          spawnScraps(landPos, 10);
          spawnSparks(landPos, 10, 0x00f2ff, 2.4);
          spawnSonicRing(landPos, 0x00f2ff, 1, 1.1);
          p.onLand?.();
        }
      } else {
        p.landAge += dtSec;
        const fade = Math.max(0, 1 - p.landAge / 1.3);
        p.group.scale.setScalar(Math.max(0.01, fade));
        if (p.landAge >= 1.3) {
          scene.remove(p.group);
          parcels.splice(i, 1);
        }
      }
    }

    // Airy projected editorial sound echoes
    for (let i = echoes.length - 1; i >= 0; i--) {
      const b = echoes[i];
      b.age += dtSec;
      if (b.age >= b.maxAge) {
        b.el.remove();
        echoes.splice(i, 1);
        continue;
      }
      projVec.copy(b.worldPos);
      projVec.y += b.age * 0.34;
      projVec.project(camera);
      const sx = (projVec.x * 0.5 + 0.5) * viewW;
      const sy = (-projVec.y * 0.5 + 0.5) * viewH;
      const clampedX = Math.max(64, Math.min(viewW - 64, sx));
      const clampedY = Math.max(122, Math.min(viewH - 72, sy));
      const easeIn = Math.min(1, b.age / 0.18);
      const fade = b.age > 1.5 ? Math.max(0, 1 - (b.age - 1.5) / 0.6) : easeIn;
      const sc = 0.86 + easeIn * 0.14;
      b.el.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0) translate(-50%, -100%) scale(${sc})`;
      b.el.style.opacity = String(fade);
    }
  }

  return {
    spawnSonicRing,
    spawnSparks,
    spawnSteam,
    spawnHearts,
    spawnScraps,
    spawnParcel,
    speak,
    update,
  };
}
