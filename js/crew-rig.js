import * as THREE from "../vendor/three-bundle.min.js?v=c59c587707a9";

// Shared tileable micro-fur height bump map for plush velvet coat shading across all sculpted SkinnedMeshes
let sharedFurBump = null;
export function getMicroFurBumpMap() {
  if (sharedFurBump) return sharedFurBump;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  let s = 1337;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  ctx.lineCap = "round";
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 9;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 0.42;
    const lum = rand() > 0.48 ? 175 + Math.floor(rand() * 70) : 45 + Math.floor(rand() * 65);
    ctx.strokeStyle = `rgb(${lum},${lum},${lum})`;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 0.9 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  sharedFurBump = tex;
  return tex;
}

// Parse an 'AETH' binary sculpted SkinnedMesh asset into a ready-to-animate THREE.SkinnedMesh + Bone array
export async function loadSkinnedAnimal(url, { sheenHex = 0xfff0dc, roughness = 0.72, bumpScale = 0.015 } = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load crew mesh ${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  let off = 0;

  const magic = dv.getUint32(off, true); off += 4;
  if (magic !== 0x48544541) throw new Error(`Invalid crew mesh header in ${url}`);
  off += 4; // version
  const vCount = dv.getUint32(off, true); off += 4;
  const iCount = dv.getUint32(off, true); off += 4;
  const bCount = dv.getUint32(off, true); off += 4;

  const boneMeta = [];
  for (let i = 0; i < bCount; i++) {
    const parent = dv.getInt32(off, true); off += 4;
    const x = dv.getFloat32(off, true); off += 4;
    const y = dv.getFloat32(off, true); off += 4;
    const z = dv.getFloat32(off, true); off += 4;
    const len = dv.getFloat32(off, true); off += 4;
    boneMeta.push({ parent, pos: new THREE.Vector3(x, y, z), len });
  }

  const positions = new Float32Array(buf, off, vCount * 3); off += vCount * 12;
  const normals = new Float32Array(buf, off, vCount * 3); off += vCount * 12;
  const uvs = new Float32Array(buf, off, vCount * 2); off += vCount * 8;
  const colors = new Uint8Array(buf, off, vCount * 4); off += vCount * 4;
  const skinIndices = new Uint8Array(buf, off, vCount * 4); off += vCount * 4;
  const skinWeights = new Uint8Array(buf, off, vCount * 4); off += vCount * 4;
  const indices = new Uint16Array(buf, off, iCount);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Uint8BufferAttribute(colors, 4, true));
  geo.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(skinIndices, 4, false));
  geo.setAttribute("skinWeight", new THREE.Uint8BufferAttribute(skinWeights, 4, true));
  geo.setIndex(new THREE.Uint16BufferAttribute(indices, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    bumpMap: getMicroFurBumpMap(),
    bumpScale,
    roughness,
    metalness: 0.02,
    sheen: 0.72,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(sheenHex),
  });

  const bones = boneMeta.map(() => new THREE.Bone());
  const rootBones = [];
  for (let i = 0; i < bCount; i++) {
    const m = boneMeta[i];
    if (m.parent < 0) {
      bones[i].position.copy(m.pos);
      rootBones.push(bones[i]);
    } else {
      bones[i].position.copy(m.pos).sub(boneMeta[m.parent].pos);
      bones[m.parent].add(bones[i]);
    }
  }

  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  for (const rb of rootBones) mesh.add(rb);
  mesh.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);

  const restPos = boneMeta.map((m) => m.pos.clone());
  const restLocalPos = bones.map((b) => b.position.clone());
  return { mesh, bones, skeleton, restPos, restLocalPos, boneMeta };
}

// Pre-allocated scratch vectors for zero-GC 60fps 2-bone analytical IK
const _toT = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _uDes = new THREE.Vector3();
const _lDes = new THREE.Vector3();
const _lLocal = new THREE.Vector3();
const _uRestDir = new THREE.Vector3();
const _lRestDir = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q1Inv = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _elbow = new THREE.Vector3();

/**
 * Exact 3D 2-bone analytical IK solver working in `upperBone.parent`'s local space.
 * Guarantees the lower bone's tip lands mathematically on `targetPos` while keeping
 * the elbow bent cleanly toward `poleDir` with minimal twist and zero gimbal flip.
 */
export function solveTwoBoneIK(upperBone, lowerBone, uRestVec, lRestVec, targetPos, poleDir) {
  const L1 = uRestVec.length();
  const L2 = lRestVec.length();
  if (L1 < 1e-5 || L2 < 1e-5) return;

  const S = upperBone.position;
  _toT.subVectors(targetPos, S);
  const rawD = _toT.length();
  const minD = Math.abs(L1 - L2) + 0.012;
  const maxD = L1 + L2 - 0.008;
  const D = Math.max(minD, Math.min(maxD, rawD));

  if (rawD > 1e-6) _dir.copy(_toT).divideScalar(rawD);
  else _dir.set(0, -1, 0);

  // Project pole direction perpendicular to S->target axis to form the exact bend plane
  _bend.copy(poleDir).addScaledVector(_dir, -poleDir.dot(_dir));
  if (_bend.lengthSq() < 1e-6) {
    _bend.set(0, 0, -1).addScaledVector(_dir, -_dir.z);
    if (_bend.lengthSq() < 1e-6) _bend.set(1, 0, 0);
  }
  _bend.normalize();

  // Law of cosines for exact elbow position E in parent local space
  const a = (L1 * L1 + D * D - L2 * L2) / (2 * D);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _elbow.copy(S).addScaledVector(_dir, a).addScaledVector(_bend, h);

  _uDes.subVectors(_elbow, S).normalize();
  _lDes.copy(S).addScaledVector(_dir, D).sub(_elbow).normalize();

  _uRestDir.copy(uRestVec).divideScalar(L1);
  _lRestDir.copy(lRestVec).divideScalar(L2);

  _q1.setFromUnitVectors(_uRestDir, _uDes);
  upperBone.quaternion.copy(_q1);

  _q1Inv.copy(_q1).invert();
  _lLocal.copy(_lDes).applyQuaternion(_q1Inv).normalize();
  _q2.setFromUnitVectors(_lRestDir, _lLocal);
  lowerBone.quaternion.copy(_q2);
}

/**
 * Convert a world-space target point directly into `parentObj`'s local coordinate frame.
 */
export function worldToLocalTarget(parentObj, worldPoint, out = new THREE.Vector3()) {
  parentObj.updateWorldMatrix(true, false);
  return out.copy(worldPoint).applyMatrix4(parentObj.matrixWorld.clone().invert());
}

/**
 * Smooth C1-continuous Catmull-Rom interpolation across a cyclic list of keyframes
 * `[{ t: 0..1, v: [a, b, ...] }, ...]` (wraps seamlessly from t=1 back to t=0!).
 */
export function sampleCyclicKeyframes(keys, cycle) {
  const n = keys.length;
  const u = ((cycle % 1) + 1) % 1;
  let i1 = 0;
  for (let i = 0; i < n; i++) {
    if (keys[i].t <= u) i1 = i;
  }
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;

  const t1 = keys[i1].t;
  const t2 = i2 === 0 ? keys[0].t + 1 : keys[i2].t;
  const span = Math.max(1e-4, t2 - t1);
  const f = Math.max(0, Math.min(1, (u - t1) / span));
  const f2 = f * f;
  const f3 = f2 * f;

  const dims = keys[0].v.length;
  const out = new Array(dims);
  for (let d = 0; d < dims; d++) {
    const p0 = keys[i0].v[d];
    const p1 = keys[i1].v[d];
    const p2 = keys[i2].v[d];
    const p3 = keys[i3].v[d];
    // Catmull-Rom tension = 0.5 for smooth ease-in/out & organic anticipation
    out[d] =
      0.5 *
      (2 * p1 +
        (-p0 + p2) * f +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
  }
  return out;
}
