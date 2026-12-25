// Milas City: streets, buildings, props, sky and everything that answers "is there a wall here?"
import * as THREE from 'three';
import { rng, clamp, lerp, pick, SKY_GLSL, SUN_GLSL, SUN } from './util.js';
import { W, G3, F1 } from './worlds.js';

export const P = 60, N = 9, H = P * N / 2, ROAD = 7, EDGE = H + 14;   // block pitch, blocks per side, half size, half road width
export const roadX = i => i * P - H;
const r = rng(2024);
export const colliders = Array.from({ length: N * N }, () => []);      // [x0,x1,z0,z1,top] for each block
export const blockType = [];
const blockAt = (x, z) => { const i = Math.floor((x + H) / P), j = Math.floor((z + H) / P); return i < 0 || j < 0 || i >= N || j >= N ? -1 : i + j * N; };

export function solid(x, y, z, pad = 0) {
  const b = blockAt(x, z); if (b < 0) return false;
  for (const c of colliders[b]) if (y < c[4] && x > c[0] - pad && x < c[1] + pad && z > c[2] - pad && z < c[3] + pad) return true;
  return false;
}
export function onSlab(x, z) { const u = ((x + H) % P + P) % P, v = ((z + H) % P + P) % P; return Math.abs(x) < H && Math.abs(z) < H ? (u > ROAD && u < P - ROAD && v > ROAD && v < P - ROAD) : (Math.abs(x) > H + ROAD || Math.abs(z) > H + ROAD); }
export function floorY(x, z, y) {
  let g = onSlab(x, z) ? .16 : 0; const b = blockAt(x, z);
  if (b >= 0) for (const c of colliders[b]) if (c[4] <= y + .6 && c[4] > g && x > c[0] && x < c[1] && z > c[2] && z < c[3]) g = c[4];
  return g;
}
// Pushes a circle out of walls. Returns the wall height it touched, or 0.
export function pushOut(p, rad) {
  let hit = 0; const b = blockAt(p.x, p.z);
  if (b >= 0) for (const c of colliders[b]) {
    if (p.y > c[4] - .35) continue;
    const x0 = c[0] - rad, x1 = c[1] + rad, z0 = c[2] - rad, z1 = c[3] + rad;
    if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
      const a = p.x - x0, d = x1 - p.x, e = p.z - z0, f = z1 - p.z, m = Math.min(a, d, e, f);
      if (m === a) p.x = x0; else if (m === d) p.x = x1; else if (m === e) p.z = z0; else p.z = z1;
      hit = c[4];
    }
  }
  p.x = clamp(p.x, -EDGE, EDGE); p.z = clamp(p.z, -EDGE, EDGE);
  return hit;
}
export function sees(ax, ay, az, bx, by, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 1.8);
  for (let i = 1; i < n; i++) { const t = i / n; if (solid(lerp(ax, bx, t), lerp(ay, by, t), lerp(az, bz, t))) return false; }
  return true;
}

// ---- Path finding: walking distance to the player, filled outwards over a window around them ----
const FC = 3, FN = 72, dist = new Int16Array(FN * FN), queue = new Int32Array(FN * FN); let fx0 = 0, fz0 = 0;
export function updateFlow(px, pz) {
  fx0 = Math.floor(px / FC) - FN / 2; fz0 = Math.floor(pz / FC) - FN / 2; dist.fill(-1);
  let h = 0, t = 0; const s = FN / 2 + FN / 2 * FN; dist[s] = 0; queue[t++] = s;
  while (h < t) {
    const c = queue[h++], x = c % FN, y = (c / FN) | 0;
    for (let q = 0; q < 4; q++) {
      const nx = x + (q === 0) - (q === 1), ny = y + (q === 2) - (q === 3); if (nx < 0 || ny < 0 || nx >= FN || ny >= FN) continue;
      const m = nx + ny * FN; if (dist[m] >= 0) continue;
      const wx = (fx0 + nx + .5) * FC, wz = (fz0 + ny + .5) * FC;
      if (Math.abs(wx) > EDGE || Math.abs(wz) > EDGE || solid(wx, 1, wz, .7)) { dist[m] = 9999; continue; }
      dist[m] = dist[c] + 1; queue[t++] = m;
    }
  }
}
export function flowDir(x, z, out) {
  const cx = Math.floor(x / FC) - fx0, cz = Math.floor(z / FC) - fz0; let best = 1e9; out.x = out.z = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= FN || b >= FN) continue;
    const d = dist[a + b * FN]; if (d < 0 || d >= 9999) continue;
    if (i && j && (dist[a + cz * FN] >= 9999 || dist[cx + b * FN] >= 9999)) continue;
    if (d + (i && j ? .4 : 0) < best) { best = d + (i && j ? .4 : 0); out.x = (fx0 + a + .5) * FC - x; out.z = (fz0 + b + .5) * FC - z; }
  }
  const l = Math.hypot(out.x, out.z) || 1; out.x /= l; out.z /= l; return best < 1e9;
}

// ---- Geometry ----
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.s = []; this.i = []; }
  quad(a, b, c, d, n, col, uv, st, sd, col2) {
    const k = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { this.n.push(...n); this.s.push(st, sd); }
    const e = col2 || col; this.c.push(...col, ...col, ...e, ...e); this.u.push(...uv); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  box(x, y, z, w, h, d, col, st = 3, sd = 0, top = null, bottom = false) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h, dk = y < 1 && st !== 3 ? col.map(v => v * .55) : col;
    const face = (p, q, n, len) => this.quad([p[0], y, p[1]], [q[0], y, q[1]], [q[0], t, q[1]], [p[0], t, p[1]], n, dk, [0, y, len, y, len, t, 0, t], st, sd + (n[0] * 3 + n[2]) * .13, col);
    face([a, e], [b, e], [0, 0, 1], w); face([b, c], [a, c], [0, 0, -1], w); face([b, e], [b, c], [1, 0, 0], d); face([a, c], [a, e], [-1, 0, 0], d);
    const tc = top || col; this.quad([a, t, e], [b, t, e], [b, t, c], [a, t, c], [0, 1, 0], tc, [0, 0, 0, 0, 0, 0, 0, 0], 3, 0);
    if (bottom) this.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], [0, -1, 0], tc, [0, 0, 0, 0, 0, 0, 0, 0], 3, 0);
  }
  add(geo, m, colFn) {
    const g = geo.clone().applyMatrix4(m), k = this.p.length / 3, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { this.p.push(p.getX(i), p.getY(i), p.getZ(i)); this.n.push(n.getX(i), n.getY(i), n.getZ(i)); this.c.push(...colFn(p.getX(i), p.getY(i), p.getZ(i), n.getY(i))); this.u.push(0, 0); this.s.push(3, 0); }
    if (g.index) for (const i of g.index.array) this.i.push(k + i); else for (let i = 0; i < p.count; i++) this.i.push(k + i);
  }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('fuv', f(this.u, 2)); g.setAttribute('fst', f(this.s, 2)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const WALLS = (W.walls || ['#a5523e', '#8a4a3c', '#c98f6b', '#b9a48c', '#7b5a58', '#d0b79a', '#94685a', '#6d5660']).map(hex), GLASS = ['#3d4a55', '#54424c', '#2f4a50', '#4a4a58'].map(hex), CONC = ['#a39a90', '#8b8480', '#b5a596'].map(hex);

export const SIGNS = ['MILAS BURGER', 'BODEGA 99', 'HOTEL MILA', 'KEBAB', 'CASINO', 'APOTEK', 'KIOSK 24/7', 'TATOVERING', 'PIZZA', 'BANK', 'VÅBEN', 'SLAGTER', 'BILER KØBES', 'KARAOKE', 'GULD & PANT', 'FITNESS'];
const ADS = [['SULTEN?', 'Milas Burger. Åbent hele natten.', '#e8b21f', '#2a0d0a'], ['BLIV SOLDAT', 'Milas City har brug for dig', '#59633a', '#f4ead2'], ['STEM PÅ BØRGE', 'Han er i live endnu', '#b3201d', '#fff3e4'], ['KYSTLUFT', 'Ny parfume med en snert af havn', '#1d6f74', '#ffe9d6']];
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const F = '"Bowlby One",Impact,"Arial Black",sans-serif';
  const fit = (t, w, s) => { do { g.font = s + 'px ' + F; s -= 2; } while (g.measureText(t).width > w && s > 10); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const BG = ['#b3201d', '#1d6f74', '#e8b21f', '#22181c', '#d85a1a', '#f0e2cc'], FG = ['#fff3e4', '#ffe9d6', '#2a0d0a', '#ff6a3c', '#fff3e4', '#8d1513'];
  SIGNS.forEach((s, i) => { const x = (i % 2) * 512, y = (i >> 1) * 64, k = i % 6; g.fillStyle = BG[k]; g.fillRect(x, y, 512, 64); g.fillStyle = FG[k]; fit(s, 470, 46); g.fillText(s, x + 256, y + 35); });
  ADS.forEach((a, i) => { const x = (i % 2) * 512, y = 512 + (i >> 1) * 256; g.fillStyle = a[2]; g.fillRect(x, y, 512, 256); g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.arc(x + 420, y + 230, 150, 0, 7); g.fill(); g.fillStyle = a[3]; fit(a[0], 460, 92); g.fillText(a[0], x + 256, y + 105); g.font = '600 27px "Barlow Condensed",Arial,sans-serif'; g.fillText(a[1], x + 256, y + 190); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const worldVary = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wp_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp_=instanceMatrix*wp_;\n#endif\nvW=(modelMatrix*wp_).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + SUN_GLSL + SKY_GLSL);
};
export { worldVary };

export const buildings = [], byBlock = []; let signMesh = null; const falling = [];
// Nearest standing building whose wall is within reach of a point.
export function hitBuilding(x, z, reach) {
  const b = blockAt(x, z); if (b < 0 || !byBlock[b]) return null; let best = null, bd = reach;
  for (const r of byBlock[b]) { if (r.dead) continue; const dx = Math.max(Math.abs(x - r.x) - r.w / 2, 0), dz = Math.max(Math.abs(z - r.z) - r.d / 2, 0), d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = r; } }
  return best;
}
export function damageBuilding(r, dmg) {
  if (r.dead) return false; r.hp -= dmg; if (r.hp > 0) return false;
  r.dead = true; r.t = 0; const list = colliders[r.B]; for (const c of r.cols) { const i = list.indexOf(c); if (i >= 0) list.splice(i, 1); }
  const P = r.build.mesh.geometry.attributes.position.array, S = signMesh.geometry.attributes.position.array;
  if (!r.y0) { // kept, so the building can be put back up later
    const g = r.build.mesh.geometry; r.y0 = new Float32Array(r.v1 - r.v0); for (let i = r.v0; i < r.v1; i++) r.y0[i - r.v0] = P[i * 3 + 1];
    r.sy = new Float32Array(r.s1 - r.s0); for (let i = r.s0; i < r.s1; i++) r.sy[i - r.s0] = S[i * 3 + 1];
    r.c0 = g.attributes.color.array.slice(r.v0 * 3, r.v1 * 3); r.f0 = g.attributes.fst.array.slice(r.v0 * 2, r.v1 * 2);
  }
  falling.push(r); return true;
}
// Puts a knocked-down building back: it rises out of its rubble and is solid again from the start.
export function restoreBuilding(r) {
  if (!r.dead || r.rise || r.t < 1) return false; r.rise = true; colliders[r.B].push(...r.cols);
  const g = r.build.mesh.geometry, C = g.attributes.color, F = g.attributes.fst; C.array.set(r.c0, r.v0 * 3); F.array.set(r.f0, r.v0 * 2);
  C.addUpdateRange(r.v0 * 3, (r.v1 - r.v0) * 3); C.needsUpdate = true; F.addUpdateRange(r.v0 * 2, (r.v1 - r.v0) * 2); F.needsUpdate = true; falling.push(r); return true;
}
export function updateCollapse(dt) { // the building sinks into its own footprint and leaves a low heap of rubble
  for (let k = falling.length - 1; k >= 0; k--) {
    const r = falling[k]; r.t = r.rise ? Math.max(0, r.t - dt / 2.5) : Math.min(1, r.t + dt / (1.2 + r.h * .025)); const e = r.t * r.t * (3 - 2 * r.t), g = r.build.mesh.geometry, A = g.attributes.position, P = A.array, lean = r.rise ? 0 : Math.sin(r.t * 40) * .25 * (1 - r.t);
    for (let i = r.v0; i < r.v1; i++) { const y = r.y0[i - r.v0]; P[i * 3 + 1] = lerp(y, Math.min(y * .05, 1.2) + (y > 1 ? (i * 7 % 5) * .08 : 0), e) + (y > 1 ? lean : 0); }
    A.addUpdateRange(r.v0 * 3, (r.v1 - r.v0) * 3); A.needsUpdate = true;
    if (r.s1 > r.s0) { const SA = signMesh.geometry.attributes.position, S = SA.array; for (let i = r.s0; i < r.s1; i++) S[i * 3 + 1] = lerp(r.sy[i - r.s0], -3, e); SA.addUpdateRange(r.s0 * 3, (r.s1 - r.s0) * 3); SA.needsUpdate = true; }
    if (r.rise) { if (r.t <= 0) { r.rise = false; r.dead = false; r.hp = r.max; falling.splice(k, 1); } }
    else if (r.t >= 1) { const C = g.attributes.color, F = g.attributes.fst; for (let i = r.v0; i < r.v1; i++) { C.array[i * 3] = .2 + (i % 3) * .03; C.array[i * 3 + 1] = .17; C.array[i * 3 + 2] = .16; F.array[i * 2] = 3; } C.addUpdateRange(r.v0 * 3, (r.v1 - r.v0) * 3); C.needsUpdate = true; F.addUpdateRange(r.v0 * 2, (r.v1 - r.v0) * 2); F.needsUpdate = true; falling.splice(k, 1); }
  }
  return falling;
}

const CONT = [[.42, .13, .09], [.10, .24, .36], [.13, .28, .17], [.58, .43, .09], [.55, .53, .49], [.55, .24, .07]];
// The far ring that hides the edge of the world in the other places: hills, mesas, peaks or a grey skyline.
function farRing(scene, r) {
  const b = new Build(), f = W.far, cone = new THREE.ConeGeometry(1, 1, 6);
  for (let k = 0; k < 90; k++) {
    const a = k / 90 * 6.283 + r() * .05, d = 640 + r() * 70, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (f.type === 'city') b.box(x, -3, z, 22 + r() * 30, 14 + Math.pow(r(), 3) * 70, 24, f.col);
    else if (f.type === 'mesa') { const w = 50 + r() * 90, h = 25 + r() * 55; b.box(x, -3, z, w, h, w * .8, f.col, 3, 0, f.col2); if (r() < .5) b.box(x + (r() - .5) * w * .3, h - 3, z, w * .5, 10 + r() * 14, w * .4, f.col2); }
    else { const w = 70 + r() * 80, h = f.type === 'peaks' ? 70 + r() * 130 : 30 + r() * 50; b.add(cone, mat4(x, h / 2 - 3, z, 0, r() * 6, 0, w, h, w), (X, Y) => Y > h * (.4 + ((X * .013 % 1 + 1) % 1) * .2) ? f.col2 : f.col); }
  }
  scene.add(new THREE.Mesh(b.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
}

export function buildCity(scene, noise) {
  const chunks = {}, slabs = { p: [], n: [], c: [], i: [] }, signs = { p: [], u: [], i: [] }, lamps = [];
  const chunk = (i, j) => chunks[(i / 3 | 0) + '_' + (j / 3 | 0)] ??= new Build();
  const signQuad = (x, y, z, w, h, nx, nz, uv) => {   // a sign facing (nx,nz)
    const k = signs.p.length / 3, tx = nz * w / 2, tz = -nx * w / 2, [u0, v0, u1, v1] = uv;
    signs.p.push(x - tx, y, z - tz, x + tx, y, z + tz, x + tx, y + h, z + tz, x - tx, y + h, z - tz); signs.u.push(u0, v0, u1, v0, u1, v1, u0, v1); signs.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const signUV = i => { const x = (i % 2) * .5, y = 1 - ((i >> 1) + 1) * .0625; return [x, y, x + .5, y + .0625]; };
  const adUV = i => { const x = (i % 2) * .5, y = i > 1 ? 0 : .25; return [x, y, x + .5, y + .25]; };
  const slab = (x0, x1, z0, z1, y, col) => {
    const k = slabs.p.length / 3, f = (a, b, c, d, n, q) => { const m = slabs.p.length / 3; slabs.p.push(...a, ...b, ...c, ...d); for (let t = 0; t < 4; t++) { slabs.n.push(...n); slabs.c.push(...q); } slabs.i.push(m, m + 1, m + 2, m, m + 2, m + 3); };
    f([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col); const e = W.curb;
    f([x0, 0, z1], [x1, 0, z1], [x1, y, z1], [x0, y, z1], [0, 0, 1], e); f([x1, 0, z0], [x0, 0, z0], [x0, y, z0], [x1, y, z0], [0, 0, -1], e);
    f([x1, 0, z1], [x1, 0, z0], [x1, y, z0], [x1, y, z1], [1, 0, 0], e); f([x0, 0, z0], [x0, 0, z1], [x0, y, z1], [x0, y, z0], [-1, 0, 0], e);
  };
  const crown = new THREE.IcosahedronGeometry(1, 1), trunk = new THREE.CylinderGeometry(.09, .16, 1, 5, 1, true), palm = new THREE.ConeGeometry(.32, 2.6, 3, 2);
  const cone7 = new THREE.ConeGeometry(1, 1, 7), rock = new THREE.IcosahedronGeometry(1, 0), cyl = new THREE.CylinderGeometry(1, 1, 1, 7);
  const wild = (b, x, z, s, y) => { // the trees of the other places: pines in the snow, cactus and rocks in the desert, giants in the jungle
    if (W.tree === 'pine') {
      const h = (5 + r() * 4) * s; b.add(trunk, mat4(x, y + h * .15, z, 0, 0, 0, 1.6, h * .3, 1.6), () => [.16, .10, .08]);
      for (let q = 0; q < 3; q++) { const w = (2.3 - q * .6) * (h / 9 + .3), hh = h * .42; b.add(cone7, mat4(x, y + h * (.22 + q * .22) + hh / 2, z, 0, r() * 6, 0, w, hh, w), (X, Y, Z) => ((X * 1.7 + Z * 2.3) % 1 + 1) % 1 < .5 ? [.78, .83, .92] : [.06, .16, .11]); }
      return;
    }
    if (W.tree === 'cactus') {
      if (r() < .4) { const w = (.6 + r() * 1.3) * s; b.add(rock, mat4(x, y + w * .3, z, r(), r() * 6, 0, w * 1.3, w * .7, w), (X, Y, Z, n) => [.5, .36, .24].map(v => v * (.7 + .3 * (n * .5 + .5)))); return; }
      const h = (2.6 + r() * 2.6) * s, g = () => [.2, .34, .14], a = r() * 6.28, ax = Math.cos(a), az = Math.sin(a);
      b.add(cyl, mat4(x, y + h / 2, z, 0, 0, 0, .34, h, .34), g);
      for (const sd of [1, -1]) { if (r() < .25) continue; const ah = h * (.35 + r() * .2), al = .9 + r() * .3, ht = h * (.25 + r() * .2); b.add(cyl, mat4(x + ax * sd * al / 2, y + ah, z + az * sd * al / 2, 0, -a, Math.PI / 2, .22, al, .22), g); b.add(cyl, mat4(x + ax * sd * al, y + ah + ht / 2, z + az * sd * al, 0, 0, 0, .22, ht, .22), g); }
      return;
    }
    if (r() < .4) { // tall jungle palm
      const h = 8 + r() * 5; b.add(trunk, mat4(x, y + h / 2, z, 0, 0, 0, 1.5, h, 1.5), () => [.26, .19, .11]);
      for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28 + r(), m = new THREE.Matrix4().makeTranslation(x, y + h, z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationX(1.75 + r() * .35)).multiply(new THREE.Matrix4().makeScale(1.3, 1.4, 1.3)).multiply(new THREE.Matrix4().makeTranslation(0, 1.3, 0)); b.add(palm, m, (X, Y, Z, n) => n > 0 ? [.16, .36, .08] : [.06, .16, .04]); }
      return;
    }
    const h = (4.5 + r() * 5) * s, tone = r() < .5 ? [.10, .28, .07] : [.16, .33, .06]; b.add(trunk, mat4(x, y + h / 2, z, 0, 0, 0, 2.2 * s, h, 2.2 * s), () => [.17, .12, .08]);
    for (let q = 0; q < 2; q++) { const w = (2.5 + r() * 1.5) * s; b.add(crown, mat4(x + (r() - .5) * 2 * s, y + h + q * 1.3 * s, z + (r() - .5) * 2 * s, r(), r() * 6, 0, w, w * .6, w), (X, Y, Z, n) => tone.map(v => v * (.45 + .55 * (n * .5 + .5)))); }
  };
  const tree = (b, x, z, s, y = .16) => {
    if (W.tree !== 'mix') return wild(b, x, z, s, y);
    if (r() < W.palm) { // palm
      const h = 6 + r() * 2.5; b.add(trunk, mat4(x, y + h / 2, z, 0, 0, 0, 1.2, h, 1.2), () => [.30, .2, .14]);
      for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28 + r(), m = new THREE.Matrix4().makeTranslation(x, y + h, z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationX(1.75 + r() * .35)).multiply(new THREE.Matrix4().makeTranslation(0, 1.3, 0)); b.add(palm, m, (X, Y, Z, n) => n > 0 ? [.24, .30, .10] : [.10, .15, .06]); }
      return;
    }
    b.add(trunk, mat4(x, y + 1.2 * s, z, 0, 0, 0, 1.3 * s, 2.4 * s, 1.3 * s), () => [.20, .13, .10]);
    const tone = r() < .4 ? [.50, .20, .06] : [.20, .25, .08];
    for (let q = 0; q < 3; q++) { const w = (1.1 + r() * .6) * s; b.add(crown, mat4(x + (r() - .5) * 1.4 * s, y + (2.7 + q * .6) * s, z + (r() - .5) * 1.4 * s, r(), r() * 6, 0, w, w * .85, w), (X, Y, Z, n) => tone.map(v => v * (.55 + .45 * (n * .5 + .5)))); }
  };
  const lamp = (b, x, z, dx, dz) => {
    const c = [.13, .11, .12]; b.box(x, .1, z, .16, 6, .16, c); b.box(x + dx * .9, 6, z + dz * .9, Math.abs(dx) * 2 + .16, .12, Math.abs(dz) * 2 + .16, c, 3, 0, null, true);
    b.box(x + dx * 1.7, 5.86, z + dz * 1.7, .5, .14, .5, [1, .7, .4], 4, 0, null, true); lamps.push(x + dx * 1.7, 5.8, z + dz * 1.7);
  };
  function building(b, B, x, z, w, d, h, zone) {
    const style = zone > .62 && (W.glassShare >= 1 || r() < W.glassShare) ? (r() < .6 ? 1 : 2) : r() < .7 ? 0 : 2, col = pick(style === 1 ? GLASS : style === 2 ? CONC : WALLS, r), seed = Math.floor(r() * 90) + 1, roof = W.roof;
    let y = .1, cw = w, cd = d, left = h; const tiers = h > 45 ? 3 : h > 24 && r() < .6 ? 2 : 1;
    for (let t = 0; t < tiers; t++) {
      const th = t === tiers - 1 ? left : left * (.4 + r() * .2); b.box(x, y, z, cw, th, cd, col, style, seed, roof);
      const tr = style === 1 ? [.12, .11, .13] : col.map(v => v * 1.18), e = .35; // cornice as four rims, so the roof reads as walkable
      b.box(x, y + th - .3, z + cd / 2, cw + e * 2, .9, .5, tr, 3, 0, null, true); b.box(x, y + th - .3, z - cd / 2, cw + e * 2, .9, .5, tr, 3, 0, null, true);
      b.box(x + cw / 2, y + th - .3, z, .5, .9, cd, tr, 3, 0, null, true); b.box(x - cw / 2, y + th - .3, z, .5, .9, cd, tr, 3, 0, null, true);
      colliders[B].push([x - cw / 2, x + cw / 2, z - cd / 2, z + cd / 2, y + th]); y += th; left -= th;
      if (t < tiers - 1) { cw *= .74 + r() * .1; cd *= .74 + r() * .1; }
    }
    for (let q = 0; q < 3; q++) { const s = 1 + r() * 1.8; b.box(x + (r() - .5) * cw * .6, y, z + (r() - .5) * cd * .6, s, 1 + r() * 1.4, s * 1.2, [.36, .33, .32]); }
    if (h > 45) { b.box(x, y, z, .3, 9 + r() * 8, .3, [.3, .08, .07]); }
    else if (h < 22 && r() < .5) { // water tank
      const X = x + cw * .22, Z = z - cd * .2; b.box(X, y, Z, 1.6, 2, 1.6, [.12, .09, .09]); b.add(new THREE.CylinderGeometry(1.4, 1.4, 2.4, 9), mat4(X, y + 3.1, Z), () => [.33, .19, .13]); b.add(new THREE.ConeGeometry(1.6, .9, 9), mat4(X, y + 4.7, Z), () => [.18, .11, .1]);
    }
    return { style, y };
  }
  // A stack of shipping containers that can be knocked down like a building.
  const stack = (b, B, x, z, w, d, lv) => {
    const v0 = b.p.length / 3, s0 = signs.p.length / 3, h = lv * 2.6;
    for (let l = 0; l < lv; l++) for (let c = 0; c < 2; c++) b.box(x, .16 + l * 2.6, z + (c - .5) * d / 2, w - r() * .5, 2.5, d / 2 - .12, pick(CONT, r).map(v => v * (.8 + r() * .3)));
    const col = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, .16 + h]; colliders[B].push(col);
    const vol = w * d * h * 2.2, rec = { build: b, v0, v1: b.p.length / 3, s0, s1: s0, cols: [col], B, x, z, w, d, h, vol, hp: 100 + vol * .04, t: -1, dead: false }; rec.max = rec.hp; buildings.push(rec); (byBlock[B] ??= []).push(rec);
  };
  const dock = (b, B, cx, cz) => {
    const crane = r() < .6 ? (r() * 3 | 0) : -1;
    for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) { if ((k === crane && sx > 0) || r() < .12) continue; stack(b, B, cx + sx * 8.6, cz + (k - 1) * 12.2, 12.2, 5.2, 1 + (r() * 4 | 0)); }
    if (crane < 0) return; const x = cx + 8.6, z = cz + (crane - 1) * 12.2, c = [.8, .45, .08], hgt = 21;
    for (const [ax, az] of [[-4.5, -2.6], [4.5, -2.6], [-4.5, 2.6], [4.5, 2.6]]) { b.box(x + ax, .16, z + az, .9, hgt, .9, c); colliders[B].push([x + ax - .45, x + ax + .45, z + az - .45, z + az + .45, hgt]); }
    b.box(x - 6, hgt, z, 30, 1.6, 1.4, c, 3, 0, null, true); b.box(x, hgt - 1, z, 10, 1, 6.2, c, 3, 0, null, true); b.box(x + 2, hgt + 1.6, z, 3, 2.4, 2.6, [.2, .22, .24]);
    b.box(x - 14, hgt - 9, z, .15, 9, .15, [.1, .1, .1]); b.box(x - 14, hgt - 11.6, z, 6, 2.5, 2.4, [.12, .3, .45], 3, 0, null, true);
  };
  // What stands on the central square of each place.
  const landmark = (b, B, cx, cz) => {
    const L = W.landmark, tier = (w, y, h, col, top) => { b.box(cx, y, cz, w, h, w, col, 3, 0, top); colliders[B].push([cx - w / 2, cx + w / 2, cz - w / 2, cz + w / 2, y + h]); }, corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    if (L === 'pyramid') {
      for (let k = 0; k < 7; k++) tier(31 - k * 4.4, .16 + k * 2.6, 2.6, [.80, .62, .38].map(v => v * (.88 + (k % 2) * .12)), [.86, .7, .46]);
      b.box(cx, 18.36, cz, 1.2, 1.4, 1.2, [1, .8, .3], 4); for (const [sx, sz] of corners) tree(b, cx + sx * 17.3, cz + sz * 17.3, 1.3);
    } else if (L === 'temple') {
      for (let k = 0; k < 4; k++) tier(24 - k * 5, .16 + k * 2.4, 2.4, [.34, .36, .27].map(v => v * (.85 + (k % 2) * .2)), [.2, .3, .12]); tier(5, 9.76, 3.4, [.3, .3, .24], [.25, .2, .1]);
      for (const [sx, sz] of corners) { b.box(cx + sx * 13.6, .16, cz + sz * 13.6, .6, 3.4, .6, [.3, .3, .26]); b.box(cx + sx * 13.6, 3.56, cz + sz * 13.6, .8, .6, .8, [1, .6, .2], 4); lamps.push(cx + sx * 13.6, 4, cz + sz * 13.6); }
      for (let q = 0; q < 10; q++) { const a = q / 10 * 6.28 + .3; tree(b, cx + Math.cos(a) * 17, cz + Math.sin(a) * 17, 1.1); }
    } else if (L === 'lighthouse') {
      tier(9, .16, 1.6, [.4, .4, .4]); const cy = new THREE.CylinderGeometry(1, 1.1, 1, 12);
      for (let k = 0; k < 6; k++) { const rr = 3 - k * .28, c = k % 2 ? [.7, .1, .08] : [.82, .8, .76]; b.add(cy, mat4(cx, 3.76 + k * 4, cz, 0, 0, 0, rr, 4, rr), () => c); }
      colliders[B].push([cx - 2.4, cx + 2.4, cz - 2.4, cz + 2.4, 25.8]); b.box(cx, 25.76, cz, 4.4, .4, 4.4, [.15, .15, .16], 3, 0, null, true); b.box(cx, 26.16, cz, 2, 2, 2, [1, .9, .6], 4);
      b.add(new THREE.ConeGeometry(1.9, 2, 8), mat4(cx, 29.2, cz), () => [.5, .08, .06]); lamps.push(cx, 27.2, cz);
      for (let q = 0; q < 8; q++) { const a = q / 8 * 6.28; b.box(cx + Math.cos(a) * 14, .16, cz + Math.sin(a) * 14, .5, .9, .5, [.12, .12, .13]); }
    } else { // a giant Christmas tree with presents
      b.add(trunk, mat4(cx, 2.2, cz, 0, 0, 0, 9, 4.4, 9), () => [.18, .11, .08]); colliders[B].push([cx - 1.3, cx + 1.3, cz - 1.3, cz + 1.3, 26]);
      const cone = new THREE.ConeGeometry(1, 1, 10);
      for (let k = 0; k < 5; k++) {
        const w = 9 - k * 1.6, y = 3.4 + k * 4.2; b.add(cone, mat4(cx, y + 3.5, cz, 0, k, 0, w, 7, w), (X, Y, Z) => ((X * 1.7 + Z * 2.3) % 1 + 1) % 1 < .4 ? [.8, .85, .93] : [.05, .2, .09]);
        for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28 + k, t = .2 + r() * .5, rr = w * (1 - t) + .2; b.box(cx + Math.cos(a) * rr, y + t * 7, cz + Math.sin(a) * rr, .55, .55, .55, [1, .5, .2], 4, 0, null, true); }
      }
      b.box(cx, 27.1, cz, 1.4, 1.4, 1.4, [1, .9, .5], 4, 0, null, true); lamps.push(cx, 27.8, cz);
      for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28; b.box(cx + Math.cos(a) * 12, .16, cz + Math.sin(a) * 12, 1.6, 1.1 + r(), 1.6, pick([[.6, .1, .1], [.1, .35, .15], [.7, .55, .1], [.15, .25, .5]], r)); }
    }
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const B = i + j * N, b = chunk(i, j), cx = (i + .5) * P - H, cz = (j + .5) * P - H, e = P / 2 - ROAD, dc = Math.hypot(i - 4, j - 4) / 5.2, zone = 1 - dc;
    const rt = (i === 4 && j === 5) ? -1 : r(), type = rt < 0 ? 'plaza' : rt < W.park ? 'park' : rt < W.park + W.dock ? 'dock' : 'city'; blockType[B] = type;
    slab(cx - e, cx + e, cz - e, cz + e, .16, type === 'park' ? W.grass : type === 'plaza' ? W.plaza : W.pave);
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) lamp(b, cx + sx * (e - .7), cz + sz * 9, sx, 0), lamp(b, cx + sz * 9, cz + sx * (e - .7), 0, sx);
    if (type === 'park') { for (let q = 0; q < W.parkTrees; q++) tree(b, cx + (r() - .5) * 40, cz + (r() - .5) * 40, 1 + r() * .7); for (let q = 0; q < 6; q++) b.box(cx + (r() - .5) * 30, .16, cz + (r() - .5) * 30, 1.8, .45, .5, [.35, .2, .12]); continue; }
    for (let q = 0; q < W.streetTrees; q++) { const a = r() * 4 | 0, t = (r() - .5) * 36; tree(b, cx + [e - 1.4, -e + 1.4, t, t][a], cz + [t, t, e - 1.4, -e + 1.4][a], .75 + r() * .3); }
    for (let q = 0; q < 3; q++) { const t = (r() - .5) * 38; b.box(cx + t, .16, cz + e - 1, .6, .95, .6, [.1, .19, .19]); b.box(cx - e + 1, .16, cz + t, .32, .7, .32, [.55, .07, .05]); }
    const m = 18.2; // half of the buildable square
    if (type === 'dock') { dock(b, B, cx, cz); continue; }
    if (type === 'plaza' && W.landmark !== 'statue') { landmark(b, B, cx, cz); continue; }
    if (type === 'plaza') {
      b.box(cx, .16, cz, 12, .7, 12, [.42, .32, .28]); b.box(cx, .86, cz, 5, 4, 5, [.38, .29, .26]); colliders[B].push([cx - 6, cx + 6, cz - 6, cz + 6, .86], [cx - 2.5, cx + 2.5, cz - 2.5, cz + 2.5, 4.86]);
      b.add(new THREE.CylinderGeometry(.5, 1, 9, 6), mat4(cx, 9.3, cz), () => [.42, .24, .10]); b.add(new THREE.SphereGeometry(1.6, 12, 8), mat4(cx, 14.6, cz), () => [.60, .34, .12]);
      for (let q = 0; q < 10; q++) { const a = q / 10 * 6.28; tree(b, cx + Math.cos(a) * 16, cz + Math.sin(a) * 16, 1); } continue;
    }
    const tall = (a, c) => lerp(a, c, Math.pow(clamp(zone, 0, 1), 1.6)) * (.7 + r() * .6);
    const lots = zone > .55 && r() < .5 ? [[0, 0, 2, 2]] : r() < .35 ? [[-.5, 0, 1, 2], [.5, 0, 1, 2]] : r() < .5 ? [[0, -.5, 2, 1], [-.5, .5, 1, 1], [.5, .5, 1, 1]] : [[-.5, -.5, 1, 1], [.5, -.5, 1, 1], [-.5, .5, 1, 1], [.5, .5, 1, 1]];
    for (const [lx, lz, lw, ld] of lots) {
      const v0 = b.p.length / 3, s0 = signs.p.length / 3, c0 = colliders[B].length;
      const gap = r() < .5 ? .25 : 2, w = lw * m - gap, d = ld * m - gap, x = cx + lx * m, z = cz + lz * m, h = Math.max(6.5 * W.hMin / 9, tall(W.hMin, W.hMax)), t = building(b, B, x, z, w, d, h, zone + (r() - .5) * .3);
      const faces = []; if (lx > 0 || lw === 2) faces.push([1, 0]); if (lx < 0 || lw === 2) faces.push([-1, 0]); if (lz > 0 || ld === 2) faces.push([0, 1]); if (lz < 0 || ld === 2) faces.push([0, -1]);
      for (const [nx, nz] of faces) {
        const span = nx ? d : w, fx = x + nx * (w / 2), fz = z + nz * (d / 2);
        for (let o = -span / 2 + 4.5; o < span / 2 - 3; o += 8.5) {
          if (r() < .28) continue; const X = fx + (nz ? o : 0), Z = fz + (nx ? o : 0), s = r() * 16 | 0;
          signQuad(X + nx * .32, 3.95, Z + nz * .32, 6.2, .78, nx, nz, signUV(s));
          if (r() < .55) { const c = pick([[.55, .08, .06], [.07, .30, .31], [.65, .42, .07], [.5, .43, .35]], r); b.box(X + nx * .85, 3.3, Z + nz * .85, nx ? 1.7 : 6, .22, nz ? 1.7 : 6, c, 3, 0, null, true); }
        }
        if (h > 11 && r() < .22) { const ww = Math.min(span - 2, 12); signQuad(fx + nx * .4, 6.5, fz + nz * .4, ww, ww / 2 * .8, nx, nz, adUV(r() * 4 | 0)); }
      }
      if (h < 26 && r() < .22) { const a = r() * 4 | 0; b.box(x - 3, t.y, z, .25, 3, .25, [.12, .1, .1]); b.box(x + 3, t.y, z, .25, 3, .25, [.12, .1, .1]); signQuad(x, t.y + 2, z + .3, 10, 5, 0, 1, adUV(a)); signQuad(x, t.y + 2, z - .3, 10, 5, 0, -1, adUV(a)); }
      { const vol = w * d * h, rec = { build: b, v0, v1: b.p.length / 3, s0, s1: signs.p.length / 3, cols: colliders[B].slice(c0), B, x, z, w, d, h, vol, hp: 100 + vol * .04, t: -1, dead: false }; rec.max = rec.hp; buildings.push(rec); (byBlock[B] ??= []).push(rec); }
    }
  }
  // Waterfront: a quay ring, then sea, then a far skyline that hides the edge of the world.
  const q0 = H + ROAD, q1 = EDGE + 1, qc = W.pave;
  slab(-q1, q1, q0, q1, .16, qc); slab(-q1, q1, -q1, -q0, .16, qc); slab(q0, q1, -q0, q0, .16, qc); slab(-q1, -q0, -q0, q0, .16, qc);
  { const b = chunk(4, 4); for (const s of [1, -1]) { b.box(0, .1, s * (q1 - .3), q1 * 2, 1, .4, [.34, .28, .27]); b.box(s * (q1 - .3), .1, 0, .4, 1, q1 * 2, [.34, .28, .27]); } }
  if (W.far.col) farRing(scene, r); else { const b = new Build(); for (let k = 0; k < 110; k++) { const a = k / 110 * 6.283 + r() * .04, d = 640 + r() * 60; b.box(Math.cos(a) * d, -3, Math.sin(a) * d, 22 + r() * 30, 20 + Math.pow(r(), 3) * 130, 24, [.32, .15, .14]); } const sk = new THREE.Mesh(b.geo(), new THREE.MeshBasicMaterial({ color: '#8f4a40', fog: false })); sk.material.color.multiplyScalar(.6); scene.add(sk); }

  if (W.dock) { // freighters lying off the quay
    const b = chunks.far = new Build();
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + .5, d = EDGE + 55 + r() * 60, x = Math.cos(a) * d, z = Math.sin(a) * d, L = 60 + r() * 30, al = r() < .5, o = (u, v) => al ? [u, v] : [v, u];
      b.box(x, -2, z, ...[o(L, 13)[0]], 6, o(L, 13)[1], [.1, .1, .12], 3, 0, [.3, .12, .1]); b.box(x + o(-L * .36, 0)[0], 4, z + o(-L * .36, 0)[1], o(8, 11)[0], 9, o(8, 11)[1], [.8, .78, .72], 0, 7);
      for (let q = 0; q < 5; q++) { const t = -L * .18 + q * L * .13; b.box(x + o(t, 0)[0], 4, z + o(t, 0)[1], o(L * .12, 10)[0], 2.5 + (r() * 3 | 0) * 2.5, o(L * .12, 10)[1], pick(CONT, r)); }
    }
  }
  // Facades: windows, shop fronts and lit rooms are drawn by the shader, so no textures are needed.
  const T = { value: 0 }, facade = new THREE.MeshLambertMaterial({ vertexColors: true });
  facade.onBeforeCompile = s => {
    worldVary(s); s.uniforms.uN = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fuv,fst;varying vec2 vF;varying vec2 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=fuv;vS=fst;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vF;varying vec2 vS;uniform sampler2D uN;
      float h21(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`)
      .replace('#include <emissivemap_fragment>', `
      if(vS.x<2.5){
        vec3 rd=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float sd=floor(vS.y*10.+.5)/10.; float grime=texture2D(uN,vF*.045+sd*.17).r; diffuseColor.rgb*=.72+.5*grime;
        vec2 cs=vS.x<.5?vec2(2.6,3.4):vec2(1.7,3.4);
        vec2 q=vec2(vF.x,vF.y-4.9)/cs; vec2 id=floor(q),f=fract(q); vec2 aa=max(fwidth(q),vec2(.001));
        vec2 lo=vS.x<.5?vec2(.24,.2):vS.x<1.5?vec2(.04,.05):vec2(.035,.3),hi=vS.x<.5?vec2(.76,.82):vS.x<1.5?vec2(.96,.93):vec2(.965,.86);
        vec2 a=smoothstep(lo-aa,lo+aa,f)-smoothstep(hi-aa,hi+aa,f); if(vS.x>1.5)id.x=floor(id.x*.5);
        float w=a.x*a.y; float far=clamp(max(aa.x,aa.y)*1.4-.25,0.,1.); vec2 sz=hi-lo; w=mix(w,sz.x*sz.y,far);
        float shop=0.;
        if(vF.y<4.6){ vec2 g=vec2(fract(vF.x/4.25),vF.y); shop=step(.55,g.y)*step(g.y,3.5)*step(.06,g.x)*step(g.x,.94); w=shop; id=vec2(floor(vF.x/4.25),-7.); }
        float rnd=h21(id+sd*vec2(37.,13.)+7.); float lit=step(shop>0.?.45:.80,rnd)*w; lit=mix(lit,.2*w,far);
        float sill=vS.x<.5?smoothstep(lo.y-.09,lo.y-.08,f.y)*step(f.y,lo.y)*a.x*(1.-far)*step(4.6,vF.y):0.;
        diffuseColor.rgb=mix(diffuseColor.rgb*(1.+sill*.5),vec3(.035,.03,.04),w);
        float fr=.28+.72*pow(1.-abs(dot(normalize(vViewPosition),normal)),3.);
        rd.y=abs(rd.y+(rnd-.5)*.10); totalEmissiveRadiance+=min(skyCol(normalize(rd)),vec3(1.1))*fr*w*(1.-lit*.8)*(vS.x>.5&&vS.x<1.5?.6:.4);
        vec3 room=mix(vec3(1.,.55,.22),vec3(1.,.78,.5),fract(rnd*17.)); totalEmissiveRadiance+=${F1(W.night)}*room*lit*(shop>0.?.5+.25*sin(vF.y*1.4):.85*(.5+.5*f.y)*(.6+.4*fract(rnd*41.)));
      } else if(vS.x>3.5) totalEmissiveRadiance+=vec3(2.2,1.4,.7)*${F1(Math.max(W.lamp, .25))};`);
  };
  for (const k in chunks) { const m = new THREE.Mesh(chunks[k].geo(), facade); chunks[k].mesh = m; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }

  // Ground: road markings, crossings, paving, grass and wet patches, all from world position.
  const gm = new THREE.MeshLambertMaterial({ vertexColors: true });
  gm.onBeforeCompile = s => {
    worldVary(s); s.uniforms.uN = { value: noise };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uN;').replace('#include <emissivemap_fragment>', `
      vec2 w=vW.xz; float n1=texture2D(uN,w*.021).r,n2=texture2D(uN,w*.17).r,gr=texture2D(uN,w*1.3).g; float px=max(fwidth(w.x),fwidth(w.y));
      if(vW.y<.08&&normal.y>-2.){
        vec2 c=abs(mod(w+${H}.+${P / 2}.,${P}.)-${P / 2}.); bool ax=c.x<${ROAD}.; bool az=c.y<${ROAD}.;
        vec3 col=${G3(W.road)}*(.65+.55*n1+.35*n2)*(.88+.24*gr);
        float along=ax?w.y:w.x, off=ax?c.x:c.y, end=ax?c.y:c.x; float m=0.; vec3 mc=vec3(.62,.56,.48);
        float aa=px*.7+.01;
        if(!(ax&&az)){
          float dash=smoothstep(.5-aa*.1,.5+aa*.1,abs(fract(along/6.)-.5)*2.); 
          float ce=1.-smoothstep(.09,.09+aa,abs(off-.16)); m=ce*.9; mc=mix(mc,vec3(.75,.42,.08),step(off,.5));
          float ed=1.-smoothstep(.06,.06+aa,abs(off-6.3)); m=max(m,ed*.55);
          if(end<${ROAD}.+4.4){ m=0.; if(end>${ROAD}.+1.){ m=smoothstep(.5-aa,.5+aa,abs(fract(off/1.3)-.5)*2.); mc=vec3(.66,.60,.53);} }
          else if(end<${ROAD}.+5.4&&end>${ROAD}.+4.9) {m=.8;mc=vec3(.66,.60,.53);}
          col*=1.-.22*smoothstep(1.,0.,abs(abs(off-3.2)-.8));
        }
        col=mix(col,mc,m*(.45+.6*n2)*${F1(W.marks)});
        float wet=smoothstep(${F1(.56 - Math.max(W.wet - 1, 0) * .13)},${F1(.68 - Math.max(W.wet - 1, 0) * .13)},n1+n2*.12)*(1.-m*.5)*${F1(Math.min(W.wet, 1))}; 
        vec3 v=normalize(cameraPosition-vW); float fr=.05+.95*pow(1.-max(v.y,0.),4.); vec3 rd=reflect(-v,normalize(vec3((n2-.5)*.10,1.,(gr-.5)*.03)));
        diffuseColor.rgb=mix(col,col*${F1(W.wetD)},wet); totalEmissiveRadiance+=skyCol(rd)*fr*(wet*.62+.05);
      } else if(vColor.g>vColor.r*${F1(W.gk)}){ diffuseColor.rgb*=mix(1.,.5+.9*n2+.35*gr,${F1(W.gVar)}); }
      else { vec2 t=abs(fract(w/1.5)-.5); float ln=smoothstep(.475,.495,max(t.x,t.y))*(1.-smoothstep(.02,.12,px)); diffuseColor.rgb*=(.62+.6*n1)*(.9+.2*gr)*(1.-ln*.4*${F1(W.tiles)}); }`);
  };
  { const g = new THREE.BufferGeometry(), S = slabs, k = S.p.length / 3, e = EDGE + 2, m = q0; S.p.push(-m, 0, m, m, 0, m, m, 0, -m, -m, 0, -m); for (let t = 0; t < 4; t++) { S.n.push(0, 1, 0); S.c.push(1, 1, 1); } S.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(S.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(S.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(S.c, 3)); g.setIndex(S.i);
    const M = new THREE.Mesh(g, gm); M.receiveShadow = true; scene.add(M); }
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(signs.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(signs.u, 2)); g.setIndex(signs.i); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: atlas(), color: '#d8c8c0' })); scene.add(m); signMesh = m; }

  const fogU = { value: scene.fog.color };
  const water = new THREE.Mesh(new THREE.RingGeometry(EDGE, 760, 48, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { t: T, uN: { value: noise }, fc: fogU }, vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 w;uniform float t;uniform sampler2D uN;uniform vec3 fc;${SUN_GLSL}${SKY_GLSL}
    void main(){vec2 a=vec2(texture2D(uN,w.xz*.03+t*.012).r,texture2D(uN,w.zx*.034-t*.010).r)-.5;vec3 v=normalize(cameraPosition-w);vec3 n=normalize(vec3(a.x*.6,1.,a.y*.6));float f=.08+.92*pow(1.-max(dot(v,n),0.),4.);vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 c=mix(${G3(W.water)}*(${F1(1 - W.waterN)}+${F1(2 * W.waterN)}*texture2D(uN,w.xz*.012).r),skyCol(r),f*${F1(W.waterRef)});float n1=texture2D(uN,w.xz*.07+t*.02).r,n2=texture2D(uN,w.zx*.07-t*.017).r,ca=pow(clamp(1.-abs(n1-n2)*5.,0.,1.),6.);c+=min(skyCol(r),vec3(1.5))*ca*.2*(1.-smoothstep(50.,260.,distance(cameraPosition,w)));c+=min(skyCol(SUN),vec3(2.))*pow(max(dot(r,SUN),0.),48.)*step(.48,n1)*1.6;c=mix(c,fc,smoothstep(200.,620.,distance(cameraPosition,w))*.6);gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); water.position.y = -1.6; scene.add(water);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 24, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: T, uN: { value: noise } }, vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 d;uniform float t;uniform sampler2D uN;${SUN_GLSL}${SKY_GLSL}
    void main(){vec3 n=normalize(d);vec3 c=skyCol(n);float s=dot(n,SUN);
      if(n.y>.01){vec2 u=n.xz/(n.y+.18);float a=texture2D(uN,u*.10+t*.0006).r,b=texture2D(uN,u*vec2(.32,.21)-t*.001).r;float k=smoothstep(${F1(W.cloudLo)},${F1(W.cloudLo + .3)},a*.68+b*.42)*smoothstep(.01,.16,n.y);
        vec3 cc=mix(${G3(W.cloudA)},${G3(W.cloudB)},smoothstep(-.3,.95,s)*(.45+.55*b));vec2 sp=floor(n.xz/(n.y+.25)*110.);c+=${F1(W.stars)}*step(.993,fract(sin(dot(sp,vec2(12.9898,78.233)))*43758.5453))*smoothstep(.04,.3,n.y);c=mix(c,cc,k*${F1(W.cloudK)});}
      c+=${G3(W.disc)}*smoothstep(.9972,.9984,s);
      gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` })); sky.frustumCulled = false; sky.renderOrder = 5; scene.add(sky);

  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const U = { px: { value: 600 } };
  const glow = new THREE.Points(lg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: 'uniform float px;varying float a;void main(){vec4 m=modelViewMatrix*vec4(position,1.);a=1.-smoothstep(120.,230.,-m.z);gl_PointSize=min(px*2.6/-m.z,160.);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;float g=pow(max(1.-d,0.),2.5);gl_FragColor=vec4(vec3(1.,.55,.22)*g*a*' + F1(.8 * W.lamp) + ',1.);}' })); glow.frustumCulled = false; scene.add(glow);
  return { T, glowPx: U.px, sky };
}
function mat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); }

export function drawMap(size) { // the city map that the radar shows
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), k = size / (2 * EDGE), X = v => (v + EDGE) * k;
  g.fillStyle = '#6d5a55'; g.fillRect(0, 0, size, size);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const B = i + j * N; g.fillStyle = blockType[B] === 'park' ? '#4b5a2c' : '#382a2b'; g.fillRect(X(roadX(i) + ROAD), X(roadX(j) + ROAD), (P - 2 * ROAD) * k, (P - 2 * ROAD) * k); g.fillStyle = '#1d1416'; for (const o of colliders[B]) g.fillRect(X(o[0]), X(o[2]), (o[1] - o[0]) * k, (o[3] - o[2]) * k); }
  return c;
}
