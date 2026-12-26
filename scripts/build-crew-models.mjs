// Offline SDF anatomical sculptor + Dual Surface Nets mesher + bone skinner.
// Generates 6 smooth, continuous, rigged binary meshes in assets/crew/*.bin.
// Run with: bun scripts/build-crew-models.mjs (or node scripts/build-crew-models.mjs)
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT_DIR = path.join(ROOT, "assets", "crew");

// ---- 1. Exact 3D SDF Primitives & C2 Smooth Blending ----
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function smin(a, b, k) {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

// Smooth subtract: carves shape b cleanly out of shape a
function ssub(a, b, k) {
  return smax(a, -b, k);
}

function sdSphere(px, py, pz, cx, cy, cz, r) {
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1)) / k1;
}

function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const ba2 = bax * bax + bay * bay + baz * baz;
  const h = ba2 > 1e-8 ? clamp((pax * bax + pay * bay + paz * baz) / ba2, 0, 1) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// Tapered smooth round-cone segment (ideal for limbs, necks, snouts, ears, tails)
function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  if (l2 < 1e-8) return Math.hypot(px - ax, py - ay, pz - az) - Math.max(r1, r2);
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const x2 = (pax * l2 - bax * y) ** 2 + (pay * l2 - bay * y) ** 2 + (paz * l2 - baz * y) ** 2;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// Distance from point p to 3D bone segment a->b
function distToSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const ba2 = bax * bax + bay * bay + baz * baz;
  const h = ba2 > 1e-8 ? clamp(((px - ax) * bax + (py - ay) * bay + (pz - az) * baz) / ba2, 0, 1) : 0;
  return Math.hypot(px - (ax + bax * h), py - (ay + bay * h), pz - (az + baz * h));
}

// Deterministic 3D value noise for subtle fur grain & organic coat patches
function hash3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz), n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz), n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1), n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1), n111 = hash3(ix + 1, iy + 1, iz + 1);
  return mix(
    mix(mix(n000, n100, ux), mix(n010, n110, ux), uy),
    mix(mix(n001, n101, ux), mix(n011, n111, ux), uy),
    uz
  );
}

function fbm3(x, y, z) {
  return (
    noise3(x, y, z) * 0.55 +
    noise3(x * 2.07 + 3.1, y * 2.07 + 1.7, z * 2.07) * 0.3 +
    noise3(x * 4.19 + 7.3, y * 4.19, z * 4.19 + 2.9) * 0.15
  );
}

// Sculpted feline ear (curved outer pinna + concave hollow bowl tilted cleanly outward on the skull sides)
function sdCatEar(px, py, pz, side, baseX, baseY, baseZ, scale) {
  const lx = (px - baseX) * side;
  const ly = py - baseY;
  const lz = pz - baseZ;
  // Positive tilt in (lx, ly) maps SDF axis (tx=0, ty=+H) to (+H*sin(tilt), +H*cos(tilt)) = OUTWARD!
  const tilt = 0.38;
  const tx = lx * Math.cos(tilt) - ly * Math.sin(tilt);
  const ty = lx * Math.sin(tilt) + ly * Math.cos(tilt);
  const tz = lz;
  // Broad triangular feline pinna rooted on outer cranium corners, tapering gracefully outward
  const outer = sdRoundCone(
    tx, ty, tz * 1.48,
    0, 0, 0,
    0.01 * scale, 0.195 * scale, -0.022 * scale,
    0.094 * scale, 0.016 * scale
  );
  // Carve authentic concave inner ear cavity facing forward-outward
  const hollow = sdRoundCone(
    tx, ty, tz,
    0.006 * scale, 0.028 * scale, 0.056 * scale,
    0.008 * scale, 0.142 * scale, 0.032 * scale,
    0.055 * scale, 0.011 * scale
  );
  return ssub(outer, hollow, 0.022 * scale);
}

// Sculpted compact 3-toe organic paw attached at foot center (dainty rounded feline/canine pads, never long!)
function sdPaw(px, py, pz, cx, cy, cz, r, forwardSign = 1) {
  let d = sdEllipsoid(px, py, pz, cx, cy, cz, r * 0.96, r * 0.64, r * 0.92);
  for (let i = -1; i <= 1; i++) {
    const tx = cx + i * r * 0.52;
    const tz = cz + forwardSign * r * (i === 0 ? 0.62 : 0.48);
    const toe = sdEllipsoid(px, py, pz, tx, cy - r * 0.06, tz, r * 0.34, r * 0.34, r * 0.36);
    d = smin(d, toe, r * 0.22);
  }
  return d;
}

// Sculpted expressive cat head (triangular feline cranium, cheek ruffs, nasal bridge, muzzle pads, eye sockets & ears)
function evalCatHead(px, py, pz, cx, cy, cz, sc, outParts) {
  const x = (px - cx) / sc;
  const y = (py - cy) / sc;
  const z = (pz - cz) / sc;
  const ax = Math.abs(x);

  // Broadened feline cranium tapering softly to chin
  let d = sdEllipsoid(x, y, z, 0, 0.02, -0.01, 0.235, 0.205, 0.22);
  // Subtle forehead dome + high cheek zygomatic arches
  d = smin(d, sdEllipsoid(ax, y, z, 0.145, -0.02, 0.05, 0.125, 0.105, 0.13), 0.06);
  // Fluffy outer cheek ruff contours
  d = smin(d, sdRoundCone(ax, y, z, 0.17, -0.04, 0.02, 0.265, -0.065, 0.0, 0.068, 0.024), 0.055);
  // Tapered feline nasal bridge & muzzle pads
  d = smin(d, sdRoundCone(x, y, z, 0, 0.02, 0.11, 0, -0.035, 0.235, 0.072, 0.046), 0.045);
  d = smin(d, sdEllipsoid(ax, y, z, 0.062, -0.068, 0.21, 0.072, 0.054, 0.068), 0.035);
  // Delicate chin
  d = smin(d, sdEllipsoid(x, y, z, 0, -0.112, 0.195, 0.058, 0.042, 0.062), 0.03);
  // Carve smooth orbital eye sockets so eyes nest naturally inside the face
  const socket = sdSphere(ax, y, z, 0.098, 0.036, 0.185, 0.074);
  d = ssub(d, socket, 0.028);

  // Subtle brow arch above sockets
  d = smin(d, sdCapsule(ax, y, z, 0.055, 0.105, 0.18, 0.135, 0.092, 0.15, 0.026), 0.032);

  const headD = d * sc;
  const lEarD = sdCatEar(px, py, pz, -1, cx - 0.146 * sc, cy + 0.132 * sc, cz - 0.01 * sc, sc);
  const rEarD = sdCatEar(px, py, pz, 1, cx + 0.146 * sc, cy + 0.132 * sc, cz - 0.01 * sc, sc);
  if (outParts) {
    outParts.head = headD;
    outParts.lEar = lEarD;
    outParts.rEar = rEarD;
  }
  return smin(headD, Math.min(lEarD, rEarD), 0.032 * sc);
}

// ---- 2. Dual Surface Nets Isosurface Extractor + Taubin Smoother + SDF Projection ----
function extractSurfaceNets(sdf, bounds, step) {
  const [minX, minY, minZ, maxX, maxY, maxZ] = bounds;
  const nx = Math.ceil((maxX - minX) / step) + 2;
  const ny = Math.ceil((maxY - minY) / step) + 2;
  const nz = Math.ceil((maxZ - minZ) / step) + 2;
  const ox = minX - step;
  const oy = minY - step;
  const oz = minZ - step;

  const grid = new Float32Array(nx * ny * nz);
  const idx3 = (x, y, z) => x + nx * (y + ny * z);

  for (let z = 0; z < nz; z++) {
    const pz = oz + z * step;
    for (let y = 0; y < ny; y++) {
      const py = oy + y * step;
      const row = nx * (y + ny * z);
      for (let x = 0; x < nx; x++) {
        grid[row + x] = sdf(ox + x * step, py, pz);
      }
    }
  }

  // Cube corners & 12 edges
  const C = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const E = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const posArr = [];

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        let mask = 0;
        const vals = new Float32Array(8);
        for (let c = 0; c < 8; c++) {
          const v = grid[idx3(x + C[c][0], y + C[c][1], z + C[c][2])];
          vals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let e = 0; e < 12; e++) {
          const a = E[e][0], b = E[e][1];
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const va = vals[a], vb = vals[b];
          const t = clamp(va / (va - vb), 0, 1);
          sx += mix(C[a][0], C[b][0], t);
          sy += mix(C[a][1], C[b][1], t);
          sz += mix(C[a][2], C[b][2], t);
          cnt++;
        }
        const vId = posArr.length / 3;
        cellVert[idx3(x, y, z)] = vId;
        posArr.push(ox + (x + sx / cnt) * step, oy + (y + sy / cnt) * step, oz + (z + sz / cnt) * step);
      }
    }
  }

  // Emit oriented quads across every sign-changing grid edge
  const indices = [];
  const pushQuad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) {
      indices.push(a, c, b, a, d, c);
    } else {
      indices.push(a, b, c, a, c, d);
    }
  };

  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const v0 = grid[idx3(x, y, z)] < 0;
        // X-edge (x, y, z) -> (x+1, y, z): quad connects 4 cells around X-axis
        if (x < nx - 2) {
          const v1 = grid[idx3(x + 1, y, z)] < 0;
          if (v0 !== v1) {
            pushQuad(
              cellVert[idx3(x, y - 1, z - 1)],
              cellVert[idx3(x, y, z - 1)],
              cellVert[idx3(x, y, z)],
              cellVert[idx3(x, y - 1, z)],
              !v0
            );
          }
        }
        // Y-edge (x, y, z) -> (x, y+1, z)
        if (y < ny - 2) {
          const v1 = grid[idx3(x, y + 1, z)] < 0;
          if (v0 !== v1) {
            pushQuad(
              cellVert[idx3(x - 1, y, z - 1)],
              cellVert[idx3(x - 1, y, z)],
              cellVert[idx3(x, y, z)],
              cellVert[idx3(x, y, z - 1)],
              !v0
            );
          }
        }
        // Z-edge (x, y, z) -> (x, y, z+1)
        if (z < nz - 2) {
          const v1 = grid[idx3(x, y, z + 1)] < 0;
          if (v0 !== v1) {
            pushQuad(
              cellVert[idx3(x - 1, y - 1, z)],
              cellVert[idx3(x, y - 1, z)],
              cellVert[idx3(x, y, z)],
              cellVert[idx3(x - 1, y, z)],
              !v0
            );
          }
        }
      }
    }
  }

  const vCount = posArr.length / 3;
  const positions = new Float32Array(posArr);

  // Build vertex adjacency for volume-preserving Taubin smoothing
  const adj = Array.from({ length: vCount }, () => new Set());
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    adj[a].add(b); adj[a].add(c);
    adj[b].add(a); adj[b].add(c);
    adj[c].add(a); adj[c].add(b);
  }
  const adjArr = adj.map((s) => Array.from(s));
  const scratch = new Float32Array(positions.length);

  const smoothPass = (factor) => {
    for (let i = 0; i < vCount; i++) {
      const nb = adjArr[i];
      if (!nb.length) {
        scratch[i * 3] = positions[i * 3];
        scratch[i * 3 + 1] = positions[i * 3 + 1];
        scratch[i * 3 + 2] = positions[i * 3 + 2];
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k] * 3;
        ax += positions[j]; ay += positions[j + 1]; az += positions[j + 2];
      }
      const inv = 1 / nb.length;
      const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
      scratch[i * 3] = px + (ax * inv - px) * factor;
      scratch[i * 3 + 1] = py + (ay * inv - py) * factor;
      scratch[i * 3 + 2] = pz + (az * inv - pz) * factor;
    }
    positions.set(scratch);
  };

  // 4-iteration Taubin smooth (eliminates grid noise without shrinking ears or paws!)
  for (let iter = 0; iter < 4; iter++) {
    smoothPass(0.5);
    smoothPass(-0.53);
  }

  // Snap smoothed vertices gently back onto exact mathematical SDF zero-set
  const eps = step * 0.25;
  const grad = (x, y, z) => {
    const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const len = Math.hypot(gx, gy, gz) || 1;
    return [gx / len, gy / len, gz / len];
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < vCount; i++) {
      const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
      const d = sdf(px, py, pz);
      const [gx, gy, gz] = grad(px, py, pz);
      const move = clamp(d, -step * 0.5, step * 0.5) * 0.68;
      positions[i * 3] = px - gx * move;
      positions[i * 3 + 1] = py - gy * move;
      positions[i * 3 + 2] = pz - gz * move;
    }
  }

  // Verify outward winding via triangle normal dot SDF gradient & flip if inverted
  let dotSum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx0 = uy * vz - uz * vy, ny0 = uz * vx - ux * vz, nz0 = ux * vy - uy * vx;
    const mx = (positions[a] + positions[b] + positions[c]) / 3;
    const my = (positions[a + 1] + positions[b + 1] + positions[c + 1]) / 3;
    const mz = (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    const [gx, gy, gz] = grad(mx, my, mz);
    dotSum += nx0 * gx + ny0 * gy + nz0 * gz;
  }
  if (dotSum < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }

  // Compute silky blended normals (70% exact SDF gradient + 30% area-weighted mesh normal)
  const meshNorm = new Float32Array(vCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    const a = ia * 3, b = ib * 3, c = ic * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const fnx = uy * vz - uz * vy, fny = uz * vx - ux * vz, fnz = ux * vy - uy * vx;
    meshNorm[a] += fnx; meshNorm[a + 1] += fny; meshNorm[a + 2] += fnz;
    meshNorm[b] += fnx; meshNorm[b + 1] += fny; meshNorm[b + 2] += fnz;
    meshNorm[c] += fnx; meshNorm[c + 1] += fny; meshNorm[c + 2] += fnz;
  }

  const normals = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
    const [gx, gy, gz] = grad(px, py, pz);
    const mlen = Math.hypot(meshNorm[i * 3], meshNorm[i * 3 + 1], meshNorm[i * 3 + 2]) || 1;
    const bx = gx * 0.7 + (meshNorm[i * 3] / mlen) * 0.3;
    const by = gy * 0.7 + (meshNorm[i * 3 + 1] / mlen) * 0.3;
    const bz = gz * 0.7 + (meshNorm[i * 3 + 2] / mlen) * 0.3;
    const blen = Math.hypot(bx, by, bz) || 1;
    normals[i * 3] = bx / blen;
    normals[i * 3 + 1] = by / blen;
    normals[i * 3 + 2] = bz / blen;
  }

  return { positions, normals, indices: new Uint16Array(indices), vCount };
}

// 10-direction SDF Ambient Occlusion for rich sculptural cavity depth (eye sockets, ear hollows, jowl folds)
const AO_DIRS = [
  [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
  [0.577, 0.577, 0.577], [-0.577, 0.577, 0.577], [0.577, 0.577, -0.577], [-0.577, 0.577, -0.577],
];
function computeAO(sdf, px, py, pz, nx, ny, nz) {
  let occ = 0;
  // Normal-biased hemisphere sample + multi-radius probe
  for (const r of [0.035, 0.085, 0.16]) {
    const d = sdf(px + nx * r, py + ny * r, pz + nz * r);
    occ += clamp((r - d) / r, 0, 1) * (r < 0.05 ? 0.55 : r < 0.1 ? 0.3 : 0.15);
  }
  let hemi = 0;
  for (const [dx, dy, dz] of AO_DIRS) {
    const dot = dx * nx + dy * ny + dz * nz;
    if (dot < 0.15) continue;
    const d = sdf(px + dx * 0.065, py + dy * 0.065, pz + dz * 0.065);
    hemi += clamp((0.065 - d) / 0.065, 0, 1) * dot;
  }
  return clamp(1 - occ * 0.42 - hemi * 0.075, 0.48, 1.0);
}

// Compute smooth 4-bone LBS skin weights from bone segment list + optional region mask function
function computeSkinWeights(positions, bones, regionBonesFn) {
  const vCount = positions.length / 3;
  const skinIndices = new Uint8Array(vCount * 4);
  const skinWeights = new Uint8Array(vCount * 4);

  // Precompute bone segment endpoints (head -> tip), honoring optional `inset` so limb shafts stay rigid
  // while hinges bend cleanly ONLY right at the anatomical joint crease!
  const segs = bones.map((b) => {
    const p0 = b.pos;
    const p1 = b.tip ?? b.pos;
    const ins = b.inset ?? 0;
    const a = ins > 0 ? [mix(p0[0], p1[0], ins), mix(p0[1], p1[1], ins), mix(p0[2], p1[2], ins)] : p0;
    const e = ins > 0 ? [mix(p0[0], p1[0], 1 - ins), mix(p0[1], p1[1], 1 - ins), mix(p0[2], p1[2], 1 - ins)] : p1;
    return { a, b: e, falloff: b.falloff ?? 0.085 };
  });

  for (let i = 0; i < vCount; i++) {
    const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
    const allowed = regionBonesFn ? regionBonesFn(px, py, pz) : null;
    const candidates = [];
    for (let b = 0; b < bones.length; b++) {
      if (allowed && !allowed.includes(b)) continue;
      const s = segs[b];
      const dist = distToSegment(px, py, pz, s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2]);
      let w = Math.exp(-((dist / s.falloff) ** 2.35));
      if (bones[b].socketMinY !== undefined && py < bones[b].socketMaxY) {
        w *= smoothstep(bones[b].socketMinY, bones[b].socketMaxY, py);
      }
      candidates.push([b, w, dist]);
    }
    candidates.sort((u, v) => v[1] - u[1]);
    const top = candidates.slice(0, 4);
    let sum = 0;
    for (const t of top) sum += t[1];
    if (sum < 1e-8) {
      top.sort((u, v) => u[2] - v[2]);
      skinIndices[i * 4] = top[0][0];
      skinWeights[i * 4] = 255;
      continue;
    }
    let rem = 255;
    for (let k = 0; k < top.length; k++) {
      skinIndices[i * 4 + k] = top[k][0];
      const q = k === top.length - 1 ? rem : Math.min(rem, Math.round((top[k][1] / sum) * 255));
      skinWeights[i * 4 + k] = q;
      rem -= q;
    }
  }
  return { skinIndices, skinWeights };
}

// ---- 3. Six Distinct Anatomical Character Sculpt Recipes ----

function hexToRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
function mixRgb(a, b, t) {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

// 1. STOKER: Stocky, Muscular English Bulldog (Height ~1.18, wide stance, jowls, nose-rope, folded ears)
function buildStokerSpec() {
  const bones = [
    { name: "pelvis", parent: -1, pos: [0, 0.36, 0], tip: [0, 0.48, 0], falloff: 0.14 },
    { name: "spine", parent: 0, pos: [0, 0.48, 0], tip: [0, 0.68, 0.02], falloff: 0.16 },
    { name: "chest", parent: 1, pos: [0, 0.68, 0.02], tip: [0, 0.86, 0.05], falloff: 0.17 },
    { name: "neck", parent: 2, pos: [0, 0.86, 0.05], tip: [0, 0.98, 0.08], falloff: 0.13 },
    { name: "head", parent: 3, pos: [0, 1.04, 0.09], tip: [0, 1.12, 0.25], falloff: 0.17 },
    { name: "jaw", parent: 4, pos: [0, 0.93, 0.19], tip: [0, 0.90, 0.34], falloff: 0.08 },
    { name: "l_ear", parent: 4, pos: [-0.21, 1.17, 0.06], tip: [-0.27, 1.07, 0.09], falloff: 0.075 },
    { name: "r_ear", parent: 4, pos: [0.21, 1.17, 0.06], tip: [0.27, 1.07, 0.09], falloff: 0.075 },
    { name: "l_sh", parent: 2, pos: [-0.27, 0.77, 0.06], tip: [-0.39, 0.61, 0.14], falloff: 0.085 },
    { name: "l_el", parent: 8, pos: [-0.39, 0.61, 0.14], tip: [-0.46, 0.45, 0.25], falloff: 0.08 },
    { name: "r_sh", parent: 2, pos: [0.27, 0.77, 0.06], tip: [0.39, 0.61, 0.14], falloff: 0.085 },
    { name: "r_el", parent: 10, pos: [0.39, 0.61, 0.14], tip: [0.46, 0.45, 0.25], falloff: 0.08 },
    { name: "l_hip", parent: 0, pos: [-0.16, 0.36, 0.01], tip: [-0.17, 0.19, 0.02], falloff: 0.085 },
    { name: "l_knee", parent: 12, pos: [-0.17, 0.19, 0.02], tip: [-0.17, 0.04, 0.08], falloff: 0.08 },
    { name: "r_hip", parent: 0, pos: [0.16, 0.36, 0.01], tip: [0.17, 0.19, 0.02], falloff: 0.085 },
    { name: "r_knee", parent: 14, pos: [0.17, 0.19, 0.02], tip: [0.17, 0.04, 0.08], falloff: 0.08 },
    { name: "tail", parent: 0, pos: [0, 0.42, -0.24], tip: [0, 0.48, -0.35], falloff: 0.075 },
  ];

  function evalParts(x, y, z) {
    const ax = Math.abs(x);
    // Broad barrel chest tapering slightly at heavy bulldog waist
    let torso = sdEllipsoid(x, y, z, 0, 0.66, 0.02, 0.285, 0.275, 0.245);
    torso = smin(torso, sdEllipsoid(x, y, z, 0, 0.42, -0.01, 0.235, 0.175, 0.22), 0.085);
    // Thick muscular bulldog neck & shoulder hump
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.78, 0.02, 0, 0.99, 0.07, 0.225, 0.19), 0.075);

    // Expressive English Bulldog Head
    let head = sdEllipsoid(x, y, z, 0, 1.07, 0.09, 0.255, 0.22, 0.23);
    // Prominent overhanging brow ridges + nose-rope fold
    head = smin(head, sdCapsule(ax, y, z, 0.04, 1.17, 0.285, 0.16, 1.155, 0.26, 0.046), 0.036);
    head = smin(head, sdCapsule(x, y, z, -0.09, 1.085, 0.315, 0.09, 1.085, 0.315, 0.046), 0.03);
    // Broad upturned muzzle & pendulous scalloped bulldog jowls!
    head = smin(head, sdEllipsoid(x, y, z, 0, 1.015, 0.285, 0.145, 0.088, 0.115), 0.04);
    head = smin(head, sdEllipsoid(ax, y, z, 0.125, 0.96, 0.265, 0.105, 0.105, 0.098), 0.038);
    // Carve smooth eye sockets & wrinkle crease above nose-rope
    head = ssub(head, sdSphere(ax, y, z, 0.115, 1.105, 0.275, 0.068), 0.025);
    head = ssub(head, sdCapsule(x, y, z, -0.07, 1.132, 0.31, 0.07, 1.132, 0.31, 0.015), 0.014);

    // Lower protruding underbite jaw
    const jaw = sdEllipsoid(x, y, z, 0, 0.91, 0.275, 0.115, 0.056, 0.095);

    // Folded velvet rose-ears
    const lEar = smin(
      sdRoundCone(x, y, z, -0.21, 1.18, 0.06, -0.285, 1.11, 0.08, 0.058, 0.044),
      sdRoundCone(x, y, z, -0.28, 1.11, 0.08, -0.265, 1.03, 0.11, 0.044, 0.026),
      0.025
    );
    const rEar = smin(
      sdRoundCone(x, y, z, 0.21, 1.18, 0.06, 0.285, 1.11, 0.08, 0.058, 0.044),
      sdRoundCone(x, y, z, 0.28, 1.11, 0.08, 0.265, 1.03, 0.11, 0.044, 0.026),
      0.025
    );

    // Muscular bulldog arms in open A-pose (clear of chest so IK bends cleanly!)
    let lArm = sdRoundCone(x, y, z, -0.26, 0.77, 0.05, -0.39, 0.61, 0.14, 0.092, 0.076);
    lArm = smin(lArm, sdRoundCone(x, y, z, -0.39, 0.61, 0.14, -0.46, 0.45, 0.25, 0.074, 0.062), 0.032);
    lArm = smin(lArm, sdPaw(x, y, z, -0.465, 0.44, 0.265, 0.072, 1), 0.022);

    let rArm = sdRoundCone(x, y, z, 0.26, 0.77, 0.05, 0.39, 0.61, 0.14, 0.092, 0.076);
    rArm = smin(rArm, sdRoundCone(x, y, z, 0.39, 0.61, 0.14, 0.46, 0.45, 0.25, 0.074, 0.062), 0.032);
    rArm = smin(rArm, sdPaw(x, y, z, 0.465, 0.44, 0.265, 0.072, 1), 0.022);

    // Sturdy wide-stance bulldog legs planted at y=0
    let lLeg = sdRoundCone(x, y, z, -0.16, 0.36, 0.0, -0.17, 0.18, 0.02, 0.102, 0.078);
    lLeg = smin(lLeg, sdRoundCone(x, y, z, -0.17, 0.18, 0.02, -0.17, 0.055, 0.04, 0.076, 0.064), 0.028);
    lLeg = smin(lLeg, sdPaw(x, y, z, -0.17, 0.042, 0.072, 0.082, 1), 0.024);

    let rLeg = sdRoundCone(x, y, z, 0.16, 0.36, 0.0, 0.17, 0.18, 0.02, 0.102, 0.078);
    rLeg = smin(rLeg, sdRoundCone(x, y, z, 0.17, 0.18, 0.02, 0.17, 0.055, 0.04, 0.076, 0.064), 0.028);
    rLeg = smin(rLeg, sdPaw(x, y, z, 0.17, 0.042, 0.072, 0.082, 1), 0.024);

    const tail = sdRoundCone(x, y, z, 0, 0.42, -0.22, 0, 0.48, -0.35, 0.056, 0.032);

    return { torso, head, jaw, lEar, rEar, lArm, rArm, lLeg, rLeg, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.torso, p.head, 0.055);
    d = smin(d, p.jaw, 0.028);
    d = smin(d, p.lEar, 0.026);
    d = smin(d, p.rEar, 0.026);
    d = smin(d, p.lArm, 0.05);
    d = smin(d, p.rArm, 0.05);
    d = smin(d, p.lLeg, 0.045);
    d = smin(d, p.rLeg, 0.045);
    d = smin(d, p.tail, 0.035);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    const minArm = Math.min(p.lArm, p.rArm);
    if (p.lArm < p.torso - 0.015 && p.lArm <= p.rArm) return [2, 8, 9];
    if (p.rArm < p.torso - 0.015) return [2, 10, 11];
    if (p.lEar < p.head - 0.008) return [4, 6];
    if (p.rEar < p.head - 0.008) return [4, 7];
    // Bounded below, or the chest fur follows the jaw and swings out through the apron
    if (p.jaw < p.head - 0.006 && y > 0.84 && y < 0.96 && z > 0.17) return [4, 5];
    if (p.tail < p.torso - 0.01) return [0, 16];
    if (p.lLeg < p.torso - 0.015 && x < 0) return [0, 12, 13];
    if (p.rLeg < p.torso - 0.015 && x >= 0) return [0, 14, 15];
    if (minArm < 0.08 && y > 0.55) return x < 0 ? [1, 2, 8] : [1, 2, 10];
    return [0, 1, 2, 3, 4];
  }

  const fawn = hexToRgb(0xcf8b52);
  const brindle = hexToRgb(0x8c5124);
  const cream = hexToRgb(0xf4f1ea);
  const maskCol = hexToRgb(0x52341d);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const n = fbm3(x * 16, y * 16, z * 16);
    const fine = noise3(x * 48, y * 48, z * 48);
    let col = mixRgb(fawn, brindle, smoothstep(0.48, 0.78, n) * 0.45);
    // Crisp white chest blaze & belly
    const chestMask = smoothstep(0.12, 0.22, z) * smoothstep(0.2, 0.08, Math.abs(x)) * smoothstep(0.32, 0.52, y) * smoothstep(0.95, 0.78, y);
    col = mixRgb(col, cream, chestMask * 0.94);
    // White jowls, lower muzzle, chin & paws
    const muzzleMask = smoothstep(0.18, 0.26, z) * smoothstep(1.07, 1.0, y) * smoothstep(0.84, 0.92, y);
    col = mixRgb(col, cream, muzzleMask * 0.92);
    const pawMask = smoothstep(0.12, 0.05, y) + smoothstep(0.21, 0.26, z) * smoothstep(0.49, 0.44, y) * smoothstep(0.38, 0.44, Math.abs(x));
    col = mixRgb(col, cream, clamp(pawMask, 0, 1) * 0.92);
    // Subtle dark bulldog mask along nose-rope fold & ears
    const noseFold = smoothstep(0.05, 0.0, Math.abs(y - 1.11)) * smoothstep(0.24, 0.32, z) * smoothstep(0.16, 0.05, Math.abs(x));
    const earShade = smoothstep(0.21, 0.27, Math.abs(x)) * smoothstep(1.0, 1.16, y);
    col = mixRgb(col, maskCol, clamp(noseFold * 0.55 + earShade * 0.32, 0, 0.7));
    const grain = (0.93 + fine * 0.14) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "stoker", bounds: [-0.62, -0.04, -0.44, 0.62, 1.38, 0.48], step: 0.025, bones, sdf, regionBones, colorFn };
}

// 2. OPERATOR: Graceful Seated Grey Tabby Cat (perched on swivel stool, y=0 at seat)
function buildOperatorSpec() {
  const bones = [
    { name: "pelvis", parent: -1, pos: [0, 0.12, 0], tip: [0, 0.26, 0], falloff: 0.14 },
    { name: "spine", parent: 0, pos: [0, 0.26, 0], tip: [0, 0.44, 0.02], falloff: 0.14 },
    { name: "chest", parent: 1, pos: [0, 0.44, 0.02], tip: [0, 0.60, 0.04], falloff: 0.14 },
    { name: "neck", parent: 2, pos: [0, 0.60, 0.04], tip: [0, 0.70, 0.05], falloff: 0.1 },
    { name: "head", parent: 3, pos: [0, 0.75, 0.06], tip: [0, 0.78, 0.24], falloff: 0.16 },
    { name: "l_ear", parent: 4, pos: [-0.14, 0.89, 0.05], tip: [-0.22, 1.05, 0.03], falloff: 0.085 },
    { name: "r_ear", parent: 4, pos: [0.14, 0.89, 0.05], tip: [0.22, 1.05, 0.03], falloff: 0.085 },
    { name: "l_sh", parent: 2, pos: [-0.19, 0.50, 0.06], tip: [-0.28, 0.37, 0.15], falloff: 0.07 },
    { name: "l_el", parent: 7, pos: [-0.28, 0.37, 0.15], tip: [-0.30, 0.26, 0.29], falloff: 0.07 },
    { name: "r_sh", parent: 2, pos: [0.19, 0.50, 0.06], tip: [0.28, 0.37, 0.15], falloff: 0.07 },
    { name: "r_el", parent: 9, pos: [0.28, 0.37, 0.15], tip: [0.30, 0.26, 0.29], falloff: 0.07 },
    { name: "tail0", parent: 0, pos: [0, 0.14, -0.22], tip: [0, 0.16, -0.35], falloff: 0.07 },
    { name: "tail1", parent: 11, pos: [0, 0.16, -0.35], tip: [0, 0.21, -0.48], falloff: 0.065 },
    { name: "tail2", parent: 12, pos: [0, 0.21, -0.48], tip: [0, 0.30, -0.58], falloff: 0.06 },
    { name: "tail3", parent: 13, pos: [0, 0.30, -0.58], tip: [0, 0.42, -0.65], falloff: 0.058 },
    { name: "tail4", parent: 14, pos: [0, 0.42, -0.65], tip: [0, 0.54, -0.69], falloff: 0.055 },
  ];

  function evalParts(x, y, z) {
    const ax = Math.abs(x);
    // Seated feline haunches + slender waist + graceful chest & arched neck
    let torso = sdEllipsoid(x, y, z, 0, 0.15, -0.02, 0.24, 0.155, 0.235);
    // Tucked seated hind-haunch thighs & folded front-tucked seated cat paws resting cleanly on the stool!
    torso = smin(torso, sdEllipsoid(ax, y, z, 0.165, 0.13, 0.04, 0.105, 0.12, 0.16), 0.06);
    torso = smin(torso, sdPaw(x, y, z, -0.105, 0.045, 0.195, 0.064, 1), 0.024);
    torso = smin(torso, sdPaw(x, y, z, 0.105, 0.045, 0.195, 0.064, 1), 0.024);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.22, 0.0, 0, 0.56, 0.04, 0.188, 0.148), 0.075);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.54, 0.04, 0, 0.72, 0.06, 0.118, 0.098), 0.055);

    const hp = {};
    evalCatHead(x, y, z, 0, 0.76, 0.06, 0.94, hp);

    // Open neutral arms (clear of seated torso for crisp Morse-key & ledger 2-bone IK!)
    let lArm = sdRoundCone(x, y, z, -0.18, 0.50, 0.05, -0.28, 0.37, 0.15, 0.064, 0.052);
    lArm = smin(lArm, sdRoundCone(x, y, z, -0.28, 0.37, 0.15, -0.30, 0.26, 0.29, 0.05, 0.042), 0.026);
    lArm = smin(lArm, sdPaw(x, y, z, -0.30, 0.255, 0.31, 0.052, 1), 0.02);

    let rArm = sdRoundCone(x, y, z, 0.18, 0.50, 0.05, 0.28, 0.37, 0.15, 0.064, 0.052);
    rArm = smin(rArm, sdRoundCone(x, y, z, 0.28, 0.37, 0.15, 0.30, 0.26, 0.29, 0.05, 0.042), 0.026);
    rArm = smin(rArm, sdPaw(x, y, z, 0.30, 0.255, 0.31, 0.052, 1), 0.02);

    // Sinuous 5-segment tail streaming smoothly backward
    let tail = sdRoundCone(x, y, z, 0, 0.14, -0.21, 0, 0.16, -0.35, 0.052, 0.046);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.16, -0.35, 0, 0.21, -0.48, 0.046, 0.042), 0.024);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.21, -0.48, 0, 0.30, -0.58, 0.042, 0.038), 0.024);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.30, -0.58, 0, 0.42, -0.65, 0.038, 0.034), 0.024);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.42, -0.65, 0, 0.54, -0.69, 0.034, 0.026), 0.022);

    return { torso, head: hp.head, lEar: hp.lEar, rEar: hp.rEar, lArm, rArm, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.torso, p.head, 0.048);
    d = smin(d, p.lEar, 0.024);
    d = smin(d, p.rEar, 0.024);
    d = smin(d, p.lArm, 0.038);
    d = smin(d, p.rArm, 0.038);
    d = smin(d, p.tail, 0.032);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    if (p.lArm < p.torso - 0.012 && x < 0) return [2, 7, 8];
    if (p.rArm < p.torso - 0.012 && x >= 0) return [2, 9, 10];
    if (p.lEar < p.head - 0.008) return [4, 5];
    if (p.rEar < p.head - 0.008) return [4, 6];
    if (p.tail < p.torso - 0.01 && z < -0.22) return [0, 11, 12, 13, 14, 15];
    return [0, 1, 2, 3, 4];
  }

  const base = hexToRgb(0x8e9bb0);
  const stripe = hexToRgb(0x3a4358);
  const cream = hexToRgb(0xe2eaf6);
  const earPink = hexToRgb(0xdca9b6);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const ax = Math.abs(x);
    const fine = noise3(x * 52, y * 52, z * 52);
    // Mackerel tabby body stripes & ringed tail
    const stripeWave = Math.sin((y * 28 + Math.sin(x * 14) * 0.9) + (z < -0.25 ? z * 34 : 0));
    const dorsal = smoothstep(-0.08, -0.24, z) * 0.35;
    let col = mixRgb(base, stripe, clamp(smoothstep(0.45, 0.85, stripeWave) * 0.55 + dorsal, 0, 0.78));
    // Forehead tabby "M" markings
    if (y > 0.79 && y < 0.92 && z > 0.14) {
      const mStripes = smoothstep(0.65, 0.9, Math.cos(x * 68));
      col = mixRgb(col, stripe, mStripes * 0.55);
    }
    // White chest bib, muzzle, chin & mittens
    const bib = smoothstep(0.08, 0.17, z) * smoothstep(0.16, 0.06, ax) * smoothstep(0.24, 0.42, y) * smoothstep(0.66, 0.54, y);
    const muzzle = smoothstep(0.18, 0.25, z) * smoothstep(0.76, 0.69, y) * smoothstep(0.58, 0.65, y);
    const paw = smoothstep(0.25, 0.31, z) * smoothstep(0.22, 0.28, ax);
    const tailTip = smoothstep(-0.62, -0.69, z);
    col = mixRgb(col, cream, clamp(bib + muzzle + paw + tailTip, 0, 1) * 0.92);
    // Soft pink concave inner ears
    const innerEar = smoothstep(0.88, 0.98, y) * smoothstep(0.09, 0.16, ax) * smoothstep(0.04, 0.08, z) * smoothstep(0.3, 0.7, nz);
    col = mixRgb(col, earPink, innerEar * 0.85);
    const grain = (0.93 + fine * 0.14) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "operator", bounds: [-0.46, -0.02, -0.78, 0.46, 1.18, 0.44], step: 0.022, bones, sdf, regionBones, colorFn };
}

// 3. KITTEN: Sleek Agile Calico Quadruped (23 bones, straight-down vertical bind pose matching exact feline gallop FK!)
function buildKittenSpec() {
  const bones = [
    // Centered mid-spine root (b[0]) branching symmetrically to front chest (b[1]) and rear rump (b[2])!
    { name: "mid_spine", parent: -1, pos: [0, 0.36, 0.0], tip: [0, 0.36, 0.08], falloff: 0.13 },
    { name: "chest", parent: 0, pos: [0, 0.37, 0.08], tip: [0, 0.39, 0.24], falloff: 0.14, socketMinY: 0.27, socketMaxY: 0.35 },
    { name: "rump", parent: 0, pos: [0, 0.37, -0.08], tip: [0, 0.38, -0.24], falloff: 0.14, socketMinY: 0.28, socketMaxY: 0.36 },
    { name: "neck", parent: 1, pos: [0, 0.445, 0.31], tip: [0, 0.54, 0.37], falloff: 0.09 },
    { name: "head", parent: 3, pos: [0, 0.57, 0.40], tip: [0, 0.58, 0.53], falloff: 0.135 },
    { name: "l_ear", parent: 4, pos: [-0.10, 0.66, 0.39], tip: [-0.17, 0.78, 0.37], falloff: 0.065 },
    { name: "r_ear", parent: 4, pos: [0.10, 0.66, 0.39], tip: [0.17, 0.78, 0.37], falloff: 0.065 },
    // Forelegs hanging strictly straight down (-Y) with rigid inset limb shafts & tight joint hinges (zero noodle collapse!)
    // Left foreleg (7, 8, 9), Right foreleg (10, 11, 12)
    { name: "fl_sh", parent: 1, pos: [-0.102, 0.34, 0.26], tip: [-0.102, 0.204, 0.26], falloff: 0.032, inset: 0.14 },
    { name: "fl_el", parent: 7, pos: [-0.102, 0.204, 0.26], tip: [-0.102, 0.058, 0.26], falloff: 0.030, inset: 0.14 },
    { name: "fl_wr", parent: 8, pos: [-0.102, 0.058, 0.26], tip: [-0.102, 0.028, 0.295], falloff: 0.028, inset: 0.08 },
    { name: "fr_sh", parent: 1, pos: [0.102, 0.34, 0.26], tip: [0.102, 0.204, 0.26], falloff: 0.032, inset: 0.14 },
    { name: "fr_el", parent: 10, pos: [0.102, 0.204, 0.26], tip: [0.102, 0.058, 0.26], falloff: 0.030, inset: 0.14 },
    { name: "fr_wr", parent: 11, pos: [0.102, 0.058, 0.26], tip: [0.102, 0.028, 0.295], falloff: 0.028, inset: 0.08 },
    // Hindlegs hanging strictly straight down (-Y) with crisp rigid bone shafts & smooth 50/50 stifle/hock hinges!
    { name: "hl_hip", parent: 2, pos: [-0.106, 0.35, -0.25], tip: [-0.106, 0.225, -0.25], falloff: 0.032, inset: 0.14 },
    { name: "hl_sti", parent: 13, pos: [-0.106, 0.225, -0.25], tip: [-0.106, 0.100, -0.25], falloff: 0.030, inset: 0.14 },
    { name: "hl_hoc", parent: 14, pos: [-0.106, 0.100, -0.25], tip: [-0.106, 0.012, -0.235], falloff: 0.028, inset: 0.14 },
    { name: "hr_hip", parent: 2, pos: [0.106, 0.35, -0.25], tip: [0.106, 0.225, -0.25], falloff: 0.032, inset: 0.14 },
    { name: "hr_sti", parent: 16, pos: [0.106, 0.225, -0.25], tip: [0.106, 0.100, -0.25], falloff: 0.030, inset: 0.14 },
    { name: "hr_hoc", parent: 17, pos: [0.106, 0.100, -0.25], tip: [0.106, 0.012, -0.235], falloff: 0.028, inset: 0.14 },
    // 4-bone expressive counterbalance tail rooted to rump (19..22)
    { name: "tail0", parent: 2, pos: [0, 0.44, -0.35], tip: [0, 0.49, -0.47], falloff: 0.055 },
    { name: "tail1", parent: 19, pos: [0, 0.49, -0.47], tip: [0, 0.56, -0.58], falloff: 0.052 },
    { name: "tail2", parent: 20, pos: [0, 0.56, -0.58], tip: [0, 0.66, -0.66], falloff: 0.05 },
    { name: "tail3", parent: 21, pos: [0, 0.66, -0.66], tip: [0, 0.77, -0.71], falloff: 0.048 },
  ];

  function evalParts(x, y, z) {
    // Authentic feline torso matching proven main proportions: ribcage -> supple belly -> haunches -> arched neck
    let torso = sdEllipsoid(x, y, z, 0, 0.38, 0.20, 0.132, 0.138, 0.18);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.365, 0.15, 0, 0.365, -0.15, 0.122, 0.118), 0.075);
    torso = smin(torso, sdEllipsoid(x, y, z, 0, 0.38, -0.20, 0.132, 0.138, 0.18), 0.075);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.43, 0.29, 0, 0.55, 0.39, 0.088, 0.074), 0.055);

    const hp = {};
    evalCatHead(x, y, z, 0, 0.57, 0.405, 0.71, hp);

    const buildFore = (s) => {
      const sx = s * 0.102;
      let d = sdRoundCone(x, y, z, sx, 0.34, 0.26, sx, 0.204, 0.26, 0.046, 0.035);
      d = smin(d, sdRoundCone(x, y, z, sx, 0.204, 0.26, sx, 0.058, 0.26, 0.033, 0.026), 0.016);
      d = smin(d, sdPaw(x, y, z, sx, 0.036, 0.278, 0.033, 1), 0.013);
      return d;
    };
    const buildHind = (s) => {
      const sx = s * 0.106;
      // Athletic oval muscular feline thigh/haunch tapering cleanly into a slim shin & dainty vertical ankle!
      let d = sdEllipsoid(x, y, z, sx, 0.295, -0.25, 0.048, 0.078, 0.068);
      d = smin(d, sdRoundCone(x, y, z, sx, 0.34, -0.25, sx, 0.225, -0.25, 0.056, 0.039), 0.022);
      d = smin(d, sdRoundCone(x, y, z, sx, 0.225, -0.25, sx, 0.100, -0.25, 0.037, 0.028), 0.016);
      d = smin(d, sdRoundCone(x, y, z, sx, 0.100, -0.25, sx, 0.022, -0.25, 0.026, 0.023), 0.014);
      d = smin(d, sdPaw(x, y, z, sx, 0.016, -0.232, 0.031, 1), 0.012);
      return d;
    };

    const fl = buildFore(-1);
    const fr = buildFore(1);
    const hl = buildHind(-1);
    const hr = buildHind(1);

    let tail = sdRoundCone(x, y, z, 0, 0.44, -0.35, 0, 0.49, -0.47, 0.038, 0.034);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.49, -0.47, 0, 0.56, -0.58, 0.034, 0.03), 0.02);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.56, -0.58, 0, 0.66, -0.66, 0.03, 0.026), 0.02);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.66, -0.66, 0, 0.77, -0.71, 0.026, 0.02), 0.018);

    return { torso, head: hp.head, lEar: hp.lEar, rEar: hp.rEar, fl, fr, hl, hr, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.torso, p.head, 0.038);
    d = smin(d, p.lEar, 0.02);
    d = smin(d, p.rEar, 0.02);
    d = smin(d, p.fl, 0.032);
    d = smin(d, p.fr, 0.032);
    d = smin(d, p.hl, 0.036);
    d = smin(d, p.hr, 0.036);
    d = smin(d, p.tail, 0.028);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    // Smooth socketMinY..socketMaxY ramp on chest/rump fades torso weight smoothly to 0 across the hip/shoulder socket
    // with ZERO hard cutoff seam and ZERO bleed down into the rigid lower limbs!
    if (p.fl < p.torso - 0.008 && x < 0 && z > 0.05) return [1, 7, 8, 9];
    if (p.fr < p.torso - 0.008 && x >= 0 && z > 0.05) return [1, 10, 11, 12];
    if (p.hl < p.torso - 0.008 && x < 0 && z < -0.05) return [2, 13, 14, 15];
    if (p.hr < p.torso - 0.008 && x >= 0 && z < -0.05) return [2, 16, 17, 18];
    if (p.lEar < p.head - 0.007) return [4, 5];
    if (p.rEar < p.head - 0.007) return [4, 6];
    if (p.tail < p.torso - 0.008 && z < -0.33) return [2, 19, 20, 21, 22];
    return [0, 1, 2, 3, 4];
  }

  const ivory = hexToRgb(0xf7f8fc);
  const ginger = hexToRgb(0xee8a36);
  const auburn = hexToRgb(0xb8521a);
  const earPink = hexToRgb(0xf4b6c4);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const fine = noise3(x * 58, y * 58, z * 58);
    const patchNoise = fbm3(x * 9, y * 9, z * 9) * 0.06;
    let col = ivory;
    // Organic calico ginger patches: back saddle, right flank, left crown/ear, and full ginger tail!
    const saddle = smoothstep(0.19, 0.10, Math.hypot(x - 0.02, (y - 0.49) * 1.15, (z - 0.01) * 0.68) + patchNoise);
    const crownL = smoothstep(0.19, 0.11, Math.hypot(x + 0.09, y - 0.66, z - 0.41) + patchNoise);
    const haunchR = smoothstep(0.17, 0.09, Math.hypot(x - 0.11, y - 0.42, z + 0.22) + patchNoise);
    const tailPatch = smoothstep(-0.33, -0.41, z) * smoothstep(-0.71, -0.63, z);
    const calico = clamp(Math.max(saddle, crownL, haunchR, tailPatch), 0, 1);
    const stripe = smoothstep(0.45, 0.85, Math.sin(z * 48 + x * 20));
    const gingerTone = mixRgb(ginger, auburn, stripe * 0.45);
    col = mixRgb(col, gingerTone, calico);
    // Soft pink concave inner ears
    const innerEar = smoothstep(0.66, 0.76, y) * smoothstep(0.06, 0.13, Math.abs(x)) * smoothstep(0.39, 0.44, z) * smoothstep(0.3, 0.7, nz);
    col = mixRgb(col, earPink, innerEar * 0.88);
    const grain = (0.94 + fine * 0.12) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "kitten", bounds: [-0.28, -0.02, -0.80, 0.28, 0.90, 0.68], step: 0.018, bones, sdf, regionBones, colorFn };
}

// 4. ENGINEER: Athletic Standing Orange Tabby Cat on the Gantry Ladder (20 bones, feet at y=0)
function buildEngineerSpec() {
  const bones = [
    { name: "pelvis", parent: -1, pos: [0, 0.34, 0], tip: [0, 0.45, 0], falloff: 0.12 },
    { name: "spine", parent: 0, pos: [0, 0.45, 0], tip: [0, 0.62, 0.02], falloff: 0.13 },
    { name: "chest", parent: 1, pos: [0, 0.62, 0.02], tip: [0, 0.77, 0.03], falloff: 0.13 },
    { name: "neck", parent: 2, pos: [0, 0.77, 0.03], tip: [0, 0.86, 0.04], falloff: 0.095 },
    { name: "head", parent: 3, pos: [0, 0.91, 0.05], tip: [0, 0.94, 0.22], falloff: 0.15 },
    { name: "l_ear", parent: 4, pos: [-0.14, 1.04, 0.04], tip: [-0.22, 1.20, 0.02], falloff: 0.08 },
    { name: "r_ear", parent: 4, pos: [0.14, 1.04, 0.04], tip: [0.22, 1.20, 0.02], falloff: 0.08 },
    { name: "l_sh", parent: 2, pos: [-0.18, 0.70, 0.05], tip: [-0.28, 0.56, 0.13], falloff: 0.068 },
    { name: "l_el", parent: 7, pos: [-0.28, 0.56, 0.13], tip: [-0.30, 0.45, 0.26], falloff: 0.065 },
    { name: "r_sh", parent: 2, pos: [0.18, 0.70, 0.05], tip: [0.28, 0.56, 0.13], falloff: 0.068 },
    { name: "r_el", parent: 9, pos: [0.28, 0.56, 0.13], tip: [0.30, 0.45, 0.26], falloff: 0.065 },
    { name: "l_hip", parent: 0, pos: [-0.105, 0.34, 0.0], tip: [-0.11, 0.18, 0.03], falloff: 0.072 },
    { name: "l_knee", parent: 11, pos: [-0.11, 0.18, 0.03], tip: [-0.11, 0.04, 0.06], falloff: 0.065 },
    { name: "r_hip", parent: 0, pos: [0.105, 0.34, 0.0], tip: [0.11, 0.18, 0.03], falloff: 0.072 },
    { name: "r_knee", parent: 13, pos: [0.11, 0.18, 0.03], tip: [0.11, 0.04, 0.06], falloff: 0.065 },
    { name: "tail0", parent: 0, pos: [0, 0.34, -0.17], tip: [0, 0.35, -0.30], falloff: 0.065 },
    { name: "tail1", parent: 15, pos: [0, 0.35, -0.30], tip: [0, 0.40, -0.42], falloff: 0.06 },
    { name: "tail2", parent: 16, pos: [0, 0.40, -0.42], tip: [0, 0.48, -0.52], falloff: 0.056 },
    { name: "tail3", parent: 17, pos: [0, 0.48, -0.52], tip: [0, 0.59, -0.59], falloff: 0.052 },
    { name: "tail4", parent: 18, pos: [0, 0.59, -0.59], tip: [0, 0.70, -0.62], falloff: 0.05 },
  ];

  function evalParts(x, y, z) {
    let torso = sdEllipsoid(x, y, z, 0, 0.40, -0.01, 0.195, 0.14, 0.175);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.44, 0.0, 0, 0.72, 0.03, 0.175, 0.148), 0.07);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.71, 0.03, 0, 0.87, 0.05, 0.118, 0.095), 0.05);

    const hp = {};
    evalCatHead(x, y, z, 0, 0.915, 0.05, 0.92, hp);

    let lArm = sdRoundCone(x, y, z, -0.17, 0.70, 0.05, -0.28, 0.56, 0.13, 0.06, 0.048);
    lArm = smin(lArm, sdRoundCone(x, y, z, -0.28, 0.56, 0.13, -0.30, 0.45, 0.26, 0.046, 0.039), 0.025);
    lArm = smin(lArm, sdPaw(x, y, z, -0.30, 0.445, 0.28, 0.048, 1), 0.018);

    let rArm = sdRoundCone(x, y, z, 0.17, 0.70, 0.05, 0.28, 0.56, 0.13, 0.06, 0.048);
    rArm = smin(rArm, sdRoundCone(x, y, z, 0.28, 0.56, 0.13, 0.30, 0.45, 0.26, 0.046, 0.039), 0.025);
    rArm = smin(rArm, sdPaw(x, y, z, 0.30, 0.445, 0.28, 0.048, 1), 0.018);

    let lLeg = sdRoundCone(x, y, z, -0.105, 0.35, -0.01, -0.11, 0.18, 0.03, 0.072, 0.052);
    lLeg = smin(lLeg, sdRoundCone(x, y, z, -0.11, 0.18, 0.03, -0.11, 0.045, 0.03, 0.05, 0.042), 0.022);
    lLeg = smin(lLeg, sdPaw(x, y, z, -0.11, 0.034, 0.065, 0.055, 1), 0.018);

    let rLeg = sdRoundCone(x, y, z, 0.105, 0.35, -0.01, 0.11, 0.18, 0.03, 0.072, 0.052);
    rLeg = smin(rLeg, sdRoundCone(x, y, z, 0.11, 0.18, 0.03, 0.11, 0.045, 0.03, 0.05, 0.042), 0.022);
    rLeg = smin(rLeg, sdPaw(x, y, z, 0.11, 0.034, 0.065, 0.055, 1), 0.018);

    let tail = sdRoundCone(x, y, z, 0, 0.34, -0.16, 0, 0.35, -0.30, 0.048, 0.043);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.35, -0.30, 0, 0.40, -0.42, 0.043, 0.039), 0.022);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.40, -0.42, 0, 0.48, -0.52, 0.039, 0.035), 0.022);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.48, -0.52, 0, 0.59, -0.59, 0.035, 0.031), 0.02);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.59, -0.59, 0, 0.70, -0.62, 0.031, 0.024), 0.02);

    return { torso, head: hp.head, lEar: hp.lEar, rEar: hp.rEar, lArm, rArm, lLeg, rLeg, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.torso, p.head, 0.045);
    d = smin(d, p.lEar, 0.024);
    d = smin(d, p.rEar, 0.024);
    d = smin(d, p.lArm, 0.038);
    d = smin(d, p.rArm, 0.038);
    d = smin(d, p.lLeg, 0.04);
    d = smin(d, p.rLeg, 0.04);
    d = smin(d, p.tail, 0.03);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    if (p.lArm < p.torso - 0.012 && x < 0) return [2, 7, 8];
    if (p.rArm < p.torso - 0.012 && x >= 0) return [2, 9, 10];
    if (p.lEar < p.head - 0.008) return [4, 5];
    if (p.rEar < p.head - 0.008) return [4, 6];
    if (p.tail < p.torso - 0.01 && z < -0.18) return [0, 15, 16, 17, 18, 19];
    if (p.lLeg < p.torso - 0.012 && x < 0) return [0, 11, 12];
    if (p.rLeg < p.torso - 0.012 && x >= 0) return [0, 13, 14];
    return [0, 1, 2, 3, 4];
  }

  const orange = hexToRgb(0xeb9240);
  const russet = hexToRgb(0xa44512);
  const cream = hexToRgb(0xfaecd8);
  const earPeach = hexToRgb(0xf4b6a8);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const ax = Math.abs(x);
    const fine = noise3(x * 52, y * 52, z * 52);
    const stripeWave = Math.sin((y * 28 + Math.sin(x * 15) * 0.9) + (z < -0.2 ? z * 36 : 0));
    let col = mixRgb(orange, russet, smoothstep(0.42, 0.85, stripeWave) * 0.56);
    if (y > 0.94 && y < 1.07 && z > 0.13) {
      col = mixRgb(col, russet, smoothstep(0.65, 0.9, Math.cos(x * 68)) * 0.55);
    }
    const bib = smoothstep(0.08, 0.15, z) * smoothstep(0.14, 0.05, ax) * smoothstep(0.45, 0.58, y) * smoothstep(0.84, 0.72, y);
    const muzzle = smoothstep(0.16, 0.23, z) * smoothstep(0.92, 0.85, y) * smoothstep(0.75, 0.82, y);
    const paws = smoothstep(0.10, 0.04, y) + smoothstep(0.22, 0.28, z) * smoothstep(0.22, 0.28, ax);
    const tailTip = smoothstep(-0.56, -0.62, z);
    col = mixRgb(col, cream, clamp(bib + muzzle + paws + tailTip, 0, 1) * 0.92);
    const innerEar = smoothstep(1.03, 1.13, y) * smoothstep(0.09, 0.16, ax) * smoothstep(0.03, 0.07, z) * smoothstep(0.3, 0.7, nz);
    col = mixRgb(col, earPeach, innerEar * 0.85);
    const grain = (0.93 + fine * 0.14) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "engineer", bounds: [-0.46, -0.02, -0.72, 0.46, 1.32, 0.42], step: 0.022, bones, sdf, regionBones, colorFn };
}

// 5. SLEEPER: Organic Curled Charcoal Boiler Cat (8 bones — isolated ribcage breathing, zero head stretch!)
function buildSleeperSpec() {
  const bones = [
    { name: "root", parent: -1, pos: [0, 0.06, 0], tip: [0, 0.12, 0], falloff: 0.18 },
    { name: "ribcage", parent: 0, pos: [0.06, 0.20, -0.06], tip: [-0.08, 0.22, -0.14], falloff: 0.21 },
    { name: "head", parent: 0, pos: [0.03, 0.20, 0.21], tip: [0.03, 0.22, 0.36], falloff: 0.15 },
    { name: "l_ear", parent: 2, pos: [-0.10, 0.33, 0.20], tip: [-0.18, 0.46, 0.18], falloff: 0.075 },
    { name: "r_ear", parent: 2, pos: [0.16, 0.33, 0.20], tip: [0.24, 0.46, 0.18], falloff: 0.075 },
    { name: "tail0", parent: 0, pos: [-0.26, 0.09, -0.04], tip: [-0.30, 0.08, 0.12], falloff: 0.07 },
    { name: "tail1", parent: 5, pos: [-0.30, 0.08, 0.12], tip: [-0.20, 0.08, 0.28], falloff: 0.065 },
    { name: "tail2", parent: 6, pos: [-0.20, 0.08, 0.28], tip: [-0.08, 0.08, 0.34], falloff: 0.06 },
  ];

  function evalParts(x, y, z) {
    // Organic curled crescent sleeping cat spine & soft rounded flank
    let body = sdEllipsoid(x, y, z, 0.02, 0.17, -0.04, 0.285, 0.155, 0.235);
    body = smin(body, sdRoundCone(x, y, z, 0.16, 0.15, 0.04, 0.08, 0.18, -0.18, 0.14, 0.15), 0.08);
    body = smin(body, sdRoundCone(x, y, z, 0.08, 0.18, -0.18, -0.18, 0.15, -0.12, 0.15, 0.135), 0.08);
    body = smin(body, sdRoundCone(x, y, z, -0.18, 0.15, -0.12, -0.22, 0.12, 0.06, 0.135, 0.115), 0.075);
    // Tucked sleeping forepaws nestled under the chin!
    const lPaw = sdPaw(x, y, z, -0.065, 0.068, 0.25, 0.056, 1);
    const rPaw = sdPaw(x, y, z, 0.125, 0.068, 0.24, 0.056, 1);
    body = smin(body, Math.min(lPaw, rPaw), 0.025);

    // Flatten bottom gently onto the quilted cushion pad (y >= 0.03)
    body = smax(body, -(y - 0.03), 0.028);

    const hp = {};
    evalCatHead(x, y, z, 0.03, 0.215, 0.21, 0.84, hp);

    // Plush curled tail sweeping around the left side toward the chin
    let tail = sdRoundCone(x, y, z, -0.25, 0.095, -0.04, -0.31, 0.082, 0.12, 0.052, 0.046);
    tail = smin(tail, sdRoundCone(x, y, z, -0.31, 0.082, 0.12, -0.21, 0.078, 0.27, 0.046, 0.041), 0.024);
    tail = smin(tail, sdRoundCone(x, y, z, -0.21, 0.078, 0.27, -0.08, 0.076, 0.33, 0.041, 0.032), 0.024);

    return { body, head: hp.head, lEar: hp.lEar, rEar: hp.rEar, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.body, p.head, 0.042);
    d = smin(d, p.lEar, 0.022);
    d = smin(d, p.rEar, 0.022);
    d = smin(d, p.tail, 0.028);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    if (p.lEar < p.head - 0.008) return [2, 3];
    if (p.rEar < p.head - 0.008) return [2, 4];
    if (p.head < p.body - 0.01 && z > 0.10) return [0, 2];
    if (p.tail < p.body - 0.01 && x < -0.18 && y < 0.15) return [0, 5, 6, 7];
    // Upper arched back & ribs bind to ribcage breathing bone; base stays rooted to cushion
    if (y > 0.14 && z < 0.10) return [0, 1];
    return [0];
  }

  const charcoal = hexToRgb(0x28354b);
  const darkStripe = hexToRgb(0x161f2e);
  const slate = hexToRgb(0x4f6386);
  const earLav = hexToRgb(0x887696);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const fine = noise3(x * 52, y * 52, z * 52);
    const ghost = smoothstep(0.48, 0.85, Math.sin(x * 26 + z * 24));
    let col = mixRgb(charcoal, darkStripe, ghost * 0.42);
    // Velvety silver-blue sheen along top dorsal curve
    col = mixRgb(col, slate, smoothstep(0.35, 0.9, ny) * 0.34);
    // Soft silver-slate muzzle, tucked paws & tail tip
    const muzzle = smoothstep(0.32, 0.39, z) * smoothstep(0.24, 0.16, y);
    const paws = smoothstep(0.11, 0.05, y) * smoothstep(0.21, 0.28, z);
    col = mixRgb(col, slate, clamp(muzzle + paws, 0, 1) * 0.72);
    const innerEar = smoothstep(0.32, 0.42, y) * smoothstep(0.20, 0.25, z) * smoothstep(0.3, 0.7, nz);
    col = mixRgb(col, earLav, innerEar * 0.78);
    const grain = (0.93 + fine * 0.14) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "sleeper", bounds: [-0.42, 0.0, -0.36, 0.40, 0.56, 0.48], step: 0.019, bones, sdf, regionBones, colorFn };
}

// 6. PILOT: Scruffy Chestnut Aviator Terrier (13 bones, sculpted terrier beard/brows & open IK arms for helm wheel!)
function buildPilotSpec() {
  const bones = [
    { name: "pelvis", parent: -1, pos: [0, 0.10, 0], tip: [0, 0.22, 0], falloff: 0.12 },
    { name: "spine", parent: 0, pos: [0, 0.22, 0], tip: [0, 0.36, 0.01], falloff: 0.12 },
    { name: "chest", parent: 1, pos: [0, 0.36, 0.01], tip: [0, 0.48, 0.02], falloff: 0.12 },
    { name: "neck", parent: 2, pos: [0, 0.48, 0.02], tip: [0, 0.55, 0.03], falloff: 0.09 },
    { name: "head", parent: 3, pos: [0, 0.59, 0.04], tip: [0, 0.60, 0.22], falloff: 0.14 },
    { name: "l_ear", parent: 4, pos: [-0.15, 0.67, 0.03], tip: [-0.21, 0.56, 0.05], falloff: 0.068 },
    { name: "r_ear", parent: 4, pos: [0.15, 0.67, 0.03], tip: [0.21, 0.56, 0.05], falloff: 0.068 },
    { name: "l_sh", parent: 2, pos: [-0.15, 0.39, 0.05], tip: [-0.23, 0.30, 0.13], falloff: 0.06 },
    { name: "l_el", parent: 7, pos: [-0.23, 0.30, 0.13], tip: [-0.24, 0.22, 0.24], falloff: 0.058 },
    { name: "r_sh", parent: 2, pos: [0.15, 0.39, 0.05], tip: [0.23, 0.30, 0.13], falloff: 0.06 },
    { name: "r_el", parent: 9, pos: [0.23, 0.30, 0.13], tip: [0.24, 0.22, 0.24], falloff: 0.058 },
    { name: "tail0", parent: 0, pos: [0, 0.15, -0.17], tip: [0, 0.24, -0.25], falloff: 0.055 },
    { name: "tail1", parent: 11, pos: [0, 0.24, -0.25], tip: [0, 0.34, -0.28], falloff: 0.05 },
  ];

  function evalParts(x, y, z) {
    const ax = Math.abs(x);
    let torso = sdEllipsoid(x, y, z, 0, 0.14, 0, 0.175, 0.135, 0.17);
    // Seated terrier haunches & neat forward-tucked paws so lower body reads organically from every angle!
    torso = smin(torso, sdEllipsoid(ax, y, z, 0.12, 0.10, 0.05, 0.075, 0.085, 0.12), 0.045);
    torso = smin(torso, sdPaw(x, y, z, -0.095, 0.038, 0.165, 0.052, 1), 0.02);
    torso = smin(torso, sdPaw(x, y, z, 0.095, 0.038, 0.165, 0.052, 1), 0.02);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.18, 0, 0, 0.44, 0.02, 0.158, 0.132), 0.06);
    torso = smin(torso, sdRoundCone(x, y, z, 0, 0.43, 0.02, 0, 0.55, 0.03, 0.102, 0.086), 0.045);

    // Expressive Scruffy Terrier Head: domed skull, boxy terrier snout, bushy sculpted brows & bearded cheeks!
    let head = sdEllipsoid(x, y, z, 0, 0.60, 0.04, 0.185, 0.17, 0.19);
    // Boxy terrier muzzle & nose bridge
    head = smin(head, sdRoundCone(x, y, z, 0, 0.59, 0.12, 0, 0.565, 0.265, 0.09, 0.072), 0.038);
    // Scruffy bearded terrier cheeks & chin whiskers sculpted into the silhouette!
    head = smin(head, sdRoundCone(ax, y, z, 0.065, 0.54, 0.18, 0.135, 0.515, 0.19, 0.052, 0.026), 0.035);
    head = smin(head, sdRoundCone(x, y, z, 0, 0.53, 0.21, 0, 0.475, 0.23, 0.06, 0.025), 0.03);
    // Bushy expressive terrier eyebrow ridges
    head = smin(head, sdCapsule(ax, y, z, 0.035, 0.685, 0.20, 0.125, 0.675, 0.18, 0.028), 0.025);
    // Carve eye sockets
    head = ssub(head, sdSphere(ax, y, z, 0.084, 0.625, 0.195, 0.056), 0.02);

    // Floppy V-folded terrier ears
    const lEar = smin(
      sdRoundCone(x, y, z, -0.15, 0.68, 0.03, -0.215, 0.61, 0.05, 0.048, 0.036),
      sdRoundCone(x, y, z, -0.215, 0.61, 0.05, -0.205, 0.52, 0.08, 0.036, 0.022),
      0.02
    );
    const rEar = smin(
      sdRoundCone(x, y, z, 0.15, 0.68, 0.03, 0.215, 0.61, 0.05, 0.048, 0.036),
      sdRoundCone(x, y, z, 0.215, 0.61, 0.05, 0.205, 0.52, 0.08, 0.036, 0.022),
      0.02
    );

    let lArm = sdRoundCone(x, y, z, -0.145, 0.39, 0.05, -0.23, 0.30, 0.13, 0.052, 0.042);
    lArm = smin(lArm, sdRoundCone(x, y, z, -0.23, 0.30, 0.13, -0.24, 0.22, 0.24, 0.04, 0.034), 0.022);
    lArm = smin(lArm, sdPaw(x, y, z, -0.24, 0.215, 0.26, 0.044, 1), 0.016);

    let rArm = sdRoundCone(x, y, z, 0.145, 0.39, 0.05, 0.23, 0.30, 0.13, 0.052, 0.042);
    rArm = smin(rArm, sdRoundCone(x, y, z, 0.23, 0.30, 0.13, 0.24, 0.22, 0.24, 0.04, 0.034), 0.022);
    rArm = smin(rArm, sdPaw(x, y, z, 0.24, 0.215, 0.26, 0.044, 1), 0.016);

    let tail = sdRoundCone(x, y, z, 0, 0.15, -0.16, 0, 0.24, -0.25, 0.04, 0.034);
    tail = smin(tail, sdRoundCone(x, y, z, 0, 0.24, -0.25, 0, 0.34, -0.28, 0.034, 0.024), 0.018);

    return { torso, head, lEar, rEar, lArm, rArm, tail };
  }

  function sdf(x, y, z) {
    const p = evalParts(x, y, z);
    let d = smin(p.torso, p.head, 0.038);
    d = smin(d, p.lEar, 0.022);
    d = smin(d, p.rEar, 0.022);
    d = smin(d, p.lArm, 0.032);
    d = smin(d, p.rArm, 0.032);
    d = smin(d, p.tail, 0.025);
    return d;
  }

  function regionBones(x, y, z) {
    const p = evalParts(x, y, z);
    if (p.lArm < p.torso - 0.01 && x < 0) return [2, 7, 8];
    if (p.rArm < p.torso - 0.01 && x >= 0) return [2, 9, 10];
    if (p.lEar < p.head - 0.007) return [4, 5];
    if (p.rEar < p.head - 0.007) return [4, 6];
    if (p.tail < p.torso - 0.008 && z < -0.17) return [0, 11, 12];
    return [0, 1, 2, 3, 4];
  }

  const chestnut = hexToRgb(0xa45824);
  const darkSaddle = hexToRgb(0x4b220c);
  const jacketCol = hexToRgb(0x162438);
  const honey = hexToRgb(0xf0dfca);

  function colorFn(x, y, z, nx, ny, nz, ao) {
    const ax = Math.abs(x);
    const fine = noise3(x * 58, y * 58, z * 58);
    // Bomber jacket dark navy torso below collar (y < 0.42) with warm chestnut arms/head
    const isJacket = smoothstep(0.45, 0.39, y) * smoothstep(0.21, 0.14, ax) * smoothstep(-0.18, -0.12, z);
    let col = mixRgb(chestnut, darkSaddle, smoothstep(0.55, 0.72, y) * smoothstep(0.12, -0.05, z) * 0.55);
    col = mixRgb(col, jacketCol, isJacket * 0.95);
    // Honey-cream scruffy terrier muzzle, beard, brows, chest strip & paws
    const beard = smoothstep(0.15, 0.22, z) * smoothstep(0.61, 0.54, y);
    const brows = smoothstep(0.15, 0.21, z) * smoothstep(0.65, 0.69, y) * smoothstep(0.73, 0.69, y);
    const chestV = smoothstep(0.11, 0.16, z) * smoothstep(0.08, 0.03, ax) * smoothstep(0.22, 0.34, y) * smoothstep(0.43, 0.37, y);
    const paws = smoothstep(0.20, 0.26, z) * smoothstep(0.18, 0.24, ax);
    col = mixRgb(col, honey, clamp(beard + brows + chestV + paws, 0, 1) * 0.92);
    const grain = (0.92 + fine * 0.16) * ao;
    return [col[0] * grain, col[1] * grain, col[2] * grain];
  }

  return { name: "pilot", bounds: [-0.36, -0.02, -0.36, 0.36, 0.86, 0.38], step: 0.018, bones, sdf, regionBones, colorFn };
}

// ---- 4. Binary Serializer (magic 'AETH', 4-byte aligned typed arrays) ----
function serializeMesh(spec, mesh, colors, uvs, skinIndices, skinWeights) {
  const vCount = mesh.vCount;
  const iCount = mesh.indices.length;
  const bCount = spec.bones.length;

  const headerBytes = 20;
  const boneBytes = bCount * 20;
  const posBytes = vCount * 3 * 4;
  const normBytes = vCount * 3 * 4;
  const uvBytes = vCount * 2 * 4;
  const colBytes = vCount * 4;
  const siBytes = vCount * 4;
  const swBytes = vCount * 4;
  const idxBytes = iCount * 2;
  const totalBytes = Math.ceil((headerBytes + boneBytes + posBytes + normBytes + uvBytes + colBytes + siBytes + swBytes + idxBytes) / 4) * 4;

  const buf = new ArrayBuffer(totalBytes);
  const dv = new DataView(buf);
  let off = 0;

  dv.setUint32(off, 0x48544541, true); off += 4; // 'AETH'
  dv.setUint32(off, 1, true); off += 4;
  dv.setUint32(off, vCount, true); off += 4;
  dv.setUint32(off, iCount, true); off += 4;
  dv.setUint32(off, bCount, true); off += 4;

  for (const b of spec.bones) {
    dv.setInt32(off, b.parent, true); off += 4;
    dv.setFloat32(off, b.pos[0], true); off += 4;
    dv.setFloat32(off, b.pos[1], true); off += 4;
    dv.setFloat32(off, b.pos[2], true); off += 4;
    const len = b.tip ? Math.hypot(b.tip[0] - b.pos[0], b.tip[1] - b.pos[1], b.tip[2] - b.pos[2]) : 0.1;
    dv.setFloat32(off, len, true); off += 4;
  }

  new Float32Array(buf, off, vCount * 3).set(mesh.positions); off += posBytes;
  new Float32Array(buf, off, vCount * 3).set(mesh.normals); off += normBytes;
  new Float32Array(buf, off, vCount * 2).set(uvs); off += uvBytes;
  new Uint8Array(buf, off, vCount * 4).set(colors); off += colBytes;
  new Uint8Array(buf, off, vCount * 4).set(skinIndices); off += siBytes;
  new Uint8Array(buf, off, vCount * 4).set(skinWeights); off += swBytes;
  new Uint16Array(buf, off, iCount).set(mesh.indices);

  return new Uint8Array(buf);
}

// ---- 5. Build All 6 Sculpted Skinned Crew Meshes ----
await mkdir(OUT_DIR, { recursive: true });
const specs = [
  buildStokerSpec(),
  buildOperatorSpec(),
  buildKittenSpec(),
  buildEngineerSpec(),
  buildSleeperSpec(),
  buildPilotSpec(),
];

let totalBytes = 0;
for (const spec of specs) {
  const t0 = performance.now();
  const mesh = extractSurfaceNets(spec.sdf, spec.bounds, spec.step);
  const vCount = mesh.vCount;

  const colors = new Uint8Array(vCount * 4);
  const uvs = new Float32Array(vCount * 2);
  for (let i = 0; i < vCount; i++) {
    const px = mesh.positions[i * 3], py = mesh.positions[i * 3 + 1], pz = mesh.positions[i * 3 + 2];
    const nx = mesh.normals[i * 3], ny = mesh.normals[i * 3 + 1], nz = mesh.normals[i * 3 + 2];
    const ao = computeAO(spec.sdf, px, py, pz, nx, ny, nz);
    const [r, g, b] = spec.colorFn(px, py, pz, nx, ny, nz, ao);
    // Convert sRGB coat palette -> Linear RGB for Three.js color-managed vertexColors attribute!
    const s2l = (c) => Math.round(Math.pow(clamp(c / 255, 0, 1), 2.2) * 255);
    colors[i * 4] = s2l(r);
    colors[i * 4 + 1] = s2l(g);
    colors[i * 4 + 2] = s2l(b);
    colors[i * 4 + 3] = 255;

    // Smooth cylindrical/triplanar fur micro-bump UV
    const theta = Math.atan2(px, pz) / (Math.PI * 2) + 0.5;
    uvs[i * 2] = theta * 3.0;
    uvs[i * 2 + 1] = py * 3.5 + pz * 0.6;
  }

  const { skinIndices, skinWeights } = computeSkinWeights(mesh.positions, spec.bones, spec.regionBones);
  const bin = serializeMesh(spec, mesh, colors, uvs, skinIndices, skinWeights);
  const outPath = path.join(OUT_DIR, `${spec.name}.bin`);
  await writeFile(outPath, bin);
  totalBytes += bin.byteLength;
  const ms = (performance.now() - t0).toFixed(0);
  console.log(
    `Built ${spec.name}.bin: ${vCount} verts, ${mesh.indices.length / 3} tris, ${spec.bones.length} bones, ${(bin.byteLength / 1024).toFixed(1)} KB (${ms}ms)`
  );
}
console.log(`Total crew sculpted assets: ${(totalBytes / 1024).toFixed(1)} KB`);
