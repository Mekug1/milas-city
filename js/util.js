// Shared maths, random numbers and the mesh generator used for every body in the game.
import * as THREE from 'three';
import { W, G3 } from './worlds.js';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const R = Math.random;
export const pick = (a, r = R) => a[Math.floor(r() * a.length)];

// The sky colour in a direction. Windows, car paint and puddles reflect this instead of a real environment map.
export const SKY_GLSL = `
vec3 skyCol(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(${G3(W.sky.hor)},${G3(W.sky.mid)},smoothstep(0.,.22,h));
  c=mix(c,${G3(W.sky.top)},smoothstep(.16,.75,h));
  float s=max(dot(d,SUN),0.);
  return c+${G3(W.sky.glow)}*(pow(s,8.)*.55+pow(s,90.)*.9);
}`;
export const SUN = new THREE.Vector3(...W.sun).normalize();
export const SUN_GLSL = `const vec3 SUN=vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)});\n`;

// ---- Body generator: rounded cones melted together, then skinned to bones by distance ----
// prim: {a,b,ra,rb,bone,reg}
function primDist(p, x, y, z) {
  const ax = p.a[0], ay = p.a[1], az = p.a[2], bx = p.b[0] - ax, by = p.b[1] - ay, bz = p.b[2] - az;
  const px = x - ax, py = y - ay, pz = z - az, l = bx * bx + by * by + bz * bz;
  const t = l > 1e-9 ? clamp((px * bx + py * by + pz * bz) / l, 0, 1) : 0;
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t);
}
export function buildBody(prims, cell, k, sharp) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], p.a[i] - p.ra, p.b[i] - p.rb); hi[i] = Math.max(hi[i], p.a[i] + p.ra, p.b[i] + p.rb);
  }
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 4), o = lo.map(v => v - cell * 1.5);
  const sdf = (x, y, z) => {
    let d = 1e9;
    for (const p of prims) { const e = primDist(p, x, y, z); const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * .25; }
    return d;
  };
  const [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), at = (i, j, l) => i + nx * (j + ny * l);
  for (let l = 0; l < nz; l++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, l)] = sdf(o[0] + i * cell, o[1] + j * cell, o[2] + l * cell);
  const V = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0;
    for (let q = 0; q < 8; q++) { const v = F[at(i + (q & 1), j + (q >> 1 & 1), l + (q >> 2))]; c.push(v); if (v < 0) m++; }
    if (m === 0 || m === 8) continue;
    let x = 0, y = 0, z = 0, cnt = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b]); cnt++;
      x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t);
    }
    V[at(i, j, l)] = pos.length / 3;
    pos.push(o[0] + (i + x / cnt) * cell, o[1] + (j + y / cnt) * cell, o[2] + (l + z / cnt) * cell);
  }
  const quad = (a, b, c, d, f) => f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c);
  for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = F[at(i, j, l)] < 0;
    if (s !== F[at(i + 1, j, l)] < 0) quad(V[at(i, j - 1, l - 1)], V[at(i, j, l - 1)], V[at(i, j, l)], V[at(i, j - 1, l)], s);
    if (s !== F[at(i, j + 1, l)] < 0) quad(V[at(i - 1, j, l - 1)], V[at(i - 1, j, l)], V[at(i, j, l)], V[at(i, j, l - 1)], s);
    if (s !== F[at(i, j, l + 1)] < 0) quad(V[at(i - 1, j - 1, l)], V[at(i, j - 1, l)], V[at(i, j, l)], V[at(i - 1, j, l)], s);
  }
  const N = pos.length / 3, nor = [], bones = [], wts = [], reg = [], e = cell * .4;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e), L = Math.hypot(gx, gy, gz) || 1;
    nor.push(gx / L, gy / L, gz / L);
    const W = {}; let bd = 1e9, br = 0;
    for (const p of prims) { const d = primDist(p, x, y, z); W[p.bone] = Math.max(W[p.bone] || 0, Math.exp(-Math.max(d, -.02) / sharp)); if (d < bd) { bd = d; br = p.reg; } }
    const s = Object.entries(W).sort((a, b) => b[1] - a[1]).slice(0, 4); while (s.length < 4) s.push([0, 0]);
    const t = s.reduce((a, q) => a + q[1], 0) || 1;
    bones.push(...s.map(q => +q[0])); wts.push(...s.map(q => q[1] / t)); reg.push(br);
  }
  return { pos, nor, idx, bones, wts, reg };
}
// Adds a hard part (claw, tooth, helmet, gun) bound to one bone.
export function addPart(B, geo, matrix, bone, reg) {
  const g = geo.clone().applyMatrix4(matrix), base = B.pos.length / 3, p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    B.pos.push(p.getX(i), p.getY(i), p.getZ(i)); B.nor.push(n.getX(i), n.getY(i), n.getZ(i));
    B.bones.push(bone, 0, 0, 0); B.wts.push(1, 0, 0, 0); B.reg.push(reg);
  }
  if (g.index) for (const i of g.index.array) B.idx.push(base + i); else for (let i = 0; i < p.count; i++) B.idx.push(base + i);
}
export function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
}
export function noiseTexture() {
  const S = 128, r = rng(7), d = new Uint8Array(S * S * 4), oct = [];
  for (let q = 0; q < 4; q++) { const c = 8 << q, a = []; for (let i = 0; i < c * c; i++) a.push(r()); oct.push([c, a]); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, w = .53;
    for (const [c, a] of oct) {
      const fx = x / S * c, fy = y / S * c, ix = fx | 0, iy = fy | 0, u = smooth(0, 1, fx - ix), t = smooth(0, 1, fy - iy), g = (i, j) => a[(i % c) + (j % c) * c];
      v += w * lerp(lerp(g(ix, iy), g(ix + 1, iy), u), lerp(g(ix, iy + 1), g(ix + 1, iy + 1), u), t); w *= .5;
    }
    const i = (x + y * S) * 4; d[i] = v * 255; d[i + 1] = r() * 255; d[i + 2] = v * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
