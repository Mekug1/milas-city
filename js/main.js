// Milas City: game loop, controls, the dinosaur's rules, the army's rules and the screen overlays.
import * as THREE from 'three';
import { clamp, lerp, damp, angDiff, smooth, R, pick, noiseTexture, SUN } from './util.js';
import * as City from './city.js';
import { Dino } from './dino.js';
import { initSkins } from './skinui.js';
import { Dragon } from './dragon.js';
import { Humans, carGeometry, carMaterial, Particles, Decals, Tracers, fogUniforms } from './crowd.js';
import { Post } from './post.js';
import { Sfx } from './audio.js';
import { W, bossBeaten, picker, weather } from './worlds.js';
import { Net } from './net.js';

const $ = id => document.getElementById(id), touchDevice = matchMedia('(pointer:coarse)').matches, V = (x, y, z) => new THREE.Vector3(x, y, z);
const { H, P: PITCH, N: NB, EDGE } = City;

// ---------- Saved progress: DNA and upgrades survive death and reloads ----------
const UPS = [
  { id: 'size', name: 'STØRRE', text: 'Du starter større og når at blive endnu større.', max: 8 },
  { id: 'hp', name: 'MERE LIV', text: 'Tåler flere skud og granater.', max: 8 },
  { id: 'str', name: 'STÆRKERE', text: 'Hårdere bid mod biler, kampvogne og helikoptere.', max: 8 }];
const save = { dna: 0, up: [0, 0, 0], best: 0, mute: false };
try { Object.assign(save, JSON.parse(localStorage.getItem('milas-city-v1') || '{}')); } catch (e) { }
const store = () => { try { localStorage.setItem('milas-city-v1', JSON.stringify(save)); } catch (e) { } };
const cost = i => Math.round(30 * Math.pow(save.up[i] + 1, 1.6) / 5) * 5;

// ---------- Renderer and world ----------
const canvas = $('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: !touchDevice, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = W.exp; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .3, 1500);
scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...W.fog), W.fogD); fogUniforms.fogC.value = scene.fog.color; fogUniforms.fogD.value = scene.fog.density;
scene.add(new THREE.HemisphereLight(new THREE.Color().setRGB(...W.hemiSky), new THREE.Color().setRGB(...W.hemiGround), W.hemiI));
const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...W.sunCol), W.sunI); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.radius = 2.5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; sun.shadow.camera.near = 10; sun.shadow.camera.far = 420;
const Q = { pr: Math.min(devicePixelRatio || 1, touchDevice ? 1.5 : 2), cap: Math.min(devicePixelRatio || 1, touchDevice ? 1.6 : 2), shadows: true, acc: 0, n: 0 };
function setShadows(on, size) { Q.shadows = on; sun.castShadow = on; if (on && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } }
setShadows(true, touchDevice ? 1024 : 2048);
let city = null; const pxU = { value: 600 }, post = new Post(renderer, touchDevice ? 0 : 4);
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Q.pr); renderer.setSize(w, h, false); post.setSize(); camera.aspect = w / h; camera.fov = w / h < 1 ? 78 : w / h < 1.5 ? 66 : 60; camera.updateProjectionMatrix();
  pxU.value = h * Q.pr / (2 * Math.tan(camera.fov * Math.PI / 360)); if (city) city.glowPx.value = pxU.value;
}
addEventListener('resize', resize);

const sfx = new Sfx(), dino = new Dino(); scene.add(dino.root); initSkins(dino, save, store, () => { sfx.init(); sfx.ui(); });
const CIV = touchDevice ? 210 : 320, ARMED = 28, humans = new Humans(CIV + ARMED), blood = new Particles(1400, false, pxU), fire = new Particles(500, true, pxU), decals = new Decals(220), tracers = new Tracers(48);
humans.n = CIV + ARMED; humans.state.fill(9); const female = new Uint8Array(humans.max); // who screams with which voice
blood.onLand = (x, y, z, s) => { if (s > .2 && R() < .3) decals.add(x, y, z, .5 + R() * 1.4); };

// ---------- Game state ----------
const G = {
  mode: 'load', t: 0, menuK: 1, menuTo: 1, heat: 0, calm: 0, level: 0, eaten: 0, gp: 0, runDna: 0, streak: 0, streakT: 0, boss: null, nextBoss: 12, spawnT: 0, flowT: 0, shake: 0, hurt: 0,
  p: { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, s: 1, hp: 100, max: 100, stam: 1, biteT: -1, biteHit: false, biteCd: 0, roarT: -1, roarHit: false, roarCd: 0, dead: 0, turn: 0, ground: true, speed: 0, leap: null, drip: 0, ramCd: 0 }
};
const net = new Net(), near = (x, z) => net.near(x, z), live = () => net.live(), lead = () => net.lead(), str = () => net.actor ? net.actor.str : save.up[2];   // two players: who the army is after (alone: always G.p)
const cam = { yaw: Math.PI, pitch: -.1, k: 1, idle: 9, pos: V(0, 5, 0), look: V(0, 2, 0) };
const baseSize = () => 1 + .13 * save.up[0], sizeNow = () => baseSize() * (1 + (4.6 + .25 * save.up[0]) * (1 - Math.exp(-G.gp / 105)));
const maxHp = s => 100 * Math.pow(s, 1.25) * (1 + .25 * save.up[1]), biteDmg = s => 34 * s * (1 + .25 * str());

// ---------- Effects ----------
function gore(x, y, z, n, pw = 1) {
  for (let i = 0; i < n; i++) { const a = R() * 6.28, v = (1 + R() * 5) * pw, big = R() < .3; blood.add(x, y, z, Math.cos(a) * v, 1 + R() * 6 * pw, Math.sin(a) * v, .42 + R() * .25, .01, .015, 1, big ? .3 + R() * .35 : .1 + R() * .14, 1.6, 1); }
  for (let i = 0; i < n / 5; i++) blood.add(x + (R() - .5), y + R() * .5, z + (R() - .5), (R() - .5) * 2, R() * 2, (R() - .5) * 2, .5, .02, .02, .5, .9 + R() * .8, .45, .05, 2.5);
  decals.add(x + (R() - .5), City.floorY(x, z, y + 1), z + (R() - .5), 1.2 + R() * 1.8 * pw);
}
function dust(x, y, z, n, sz) { for (let i = 0; i < n; i++) { const a = R() * 6.28; blood.add(x, y + .1, z, Math.cos(a) * 2 * sz, .6 + R(), Math.sin(a) * 2 * sz, .33, .25, .22, .35, .5 * sz, .9, -.02, 1.6 * sz); } }
function explode(x, y, z, sz = 1) {
  for (let i = 0; i < 26; i++) { const a = R() * 6.28, e = R() * 3.14, v = (3 + R() * 9) * sz; fire.add(x, y, z, Math.cos(a) * Math.sin(e) * v, Math.cos(e) * v + 3, Math.sin(a) * Math.sin(e) * v, 1, .45 + R() * .3, .1, 1, (1.2 + R() * 2) * sz, .35 + R() * .5, -.1, 2); }
  for (let i = 0; i < 12; i++) { const a = R() * 6.28, v = 6 + R() * 14; fire.add(x, y, z, Math.cos(a) * v, 4 + R() * 12, Math.sin(a) * v, 1, .7, .3, 1, .22, .9, 1); }
  for (let i = 0; i < 12; i++) { const a = R() * 6.28; blood.add(x + (R() - .5) * 2, y + R(), z + (R() - .5) * 2, Math.cos(a) * 2, 2 + R() * 3, Math.sin(a) * 2, .09, .08, .08, .7, 2 * sz, 2.4 + R(), -.12, 2.2 * sz); }
  const d = Math.hypot(x - G.p.x, z - G.p.z); sfx.boom(clamp(1.3 - d / 90, .15, 1)); G.shake = Math.max(G.shake, clamp(1.4 - d / 30, 0, 1) * sz);
  for (let i = 0; i < humans.n; i++) if (humans.state[i] < 3 && Math.hypot(humans.x[i] - x, humans.z[i] - z) < 5 * sz) fling(i, x, z, 9);
}
let bannerT = 0; function banner(t, sub = '', dur = 2.2) { const b = $('banner'); b.textContent = t; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); } b.classList.add('on'); bannerT = dur; }
let popN = 0, popT = 0; function dna(n) { n = Math.round(n * W.dna); G.runDna += n; save.dna += n; popN = popT > 0 ? popN + n : n; popT = 1.3; const e = $('dnaPop'); e.textContent = '+' + popN + ' DNA'; e.classList.add('on'); }
function aggro(h) { G.heat = Math.min(5.99, G.heat + h / (1 + G.heat * .55)); G.calm = 0; }

// ---------- People ----------
const CIVCOL = [[.75, .12, .1], [.85, .6, .1], [.1, .35, .5], [.8, .78, .7], [.15, .15, .17], [.55, .2, .45], [.2, .45, .25], [.85, .4, .15], [.45, .6, .75]];
function spawnCiv(i, anywhere) {
  const p = net.pickP(); for (let tries = 0; tries < 8; tries++) {
    const a = R() * 6.28, d = anywhere ? 10 + R() * 80 : 36 + R() * 52, bx = clamp(Math.floor((p.x + Math.cos(a) * d + H) / PITCH), 0, NB - 1), bz = clamp(Math.floor((p.z + Math.sin(a) * d + H) / PITCH), 0, NB - 1);
    const cx = (bx + .5) * PITCH - H, cz = (bz + .5) * PITCH - H, open = City.blockType[bx + bz * NB] !== 'city', e = 18.6 + R() * 3.6, t = (R() - .5) * 44, side = R() * 4 | 0;
    const x = open && R() < .7 ? cx + (R() - .5) * 40 : cx + [e, -e, t, t][side], z = open && R() < .7 ? cz + (R() - .5) * 40 : cz + [t, t, e, -e][side];
    if (City.solid(x, 1, z, .4) || (!anywhere && (Math.hypot(x - p.x, z - p.z) < 30 + p.s * 3 || tooNear(x, z, 30)))) continue;
    const h = humans; h.x[i] = x; h.z[i] = z; h.y[i] = City.floorY(x, z, 1); h.yaw[i] = (side < 2 ? (R() < .5 ? 0 : Math.PI) : (R() < .5 ? 1 : -1) * Math.PI / 2); h.ph[i] = R() * 6; h.pose[i] = 0; h.sc[i] = .92 + R() * .16; h.kind[i] = 0; h.state[i] = 0; h.tm[i] = 2 + R() * 6; h.spd[i] = 1.1 + R() * .7; h.cd[i] = 0; female[i] = R() < .5 ? 1 : 0;
    const c = pick(CIVCOL); h.color(i, c[0] * (.7 + R() * .5), c[1] * (.7 + R() * .5), c[2] * (.7 + R() * .5)); return true;
  } return false;
}
function spawnArmed(kind, x, z) {
  const h = humans; for (let i = CIV; i < h.n; i++) if (h.state[i] === 9) {
    h.x[i] = x + (R() - .5) * 3; h.z[i] = z + (R() - .5) * 3; h.y[i] = 0; h.yaw[i] = 0; h.ph[i] = R() * 6; h.pose[i] = 0; h.sc[i] = 1; h.kind[i] = kind; h.state[i] = 2; h.tm[i] = 0; h.cd[i] = 1 + R() * 1.5; h.spd[i] = kind === 1 ? 4.6 : 5.4; h.hp[i] = R(); female[i] = R() < .25 ? 1 : 0;
    if (kind === 1) h.color(i, .07, .1, .28); else h.color(i, .26, .3, .15); return i;
  } return -1;
}
function fling(i, fx, fz, pw) { const h = humans; if (h.state[i] >= 3) return; const dx = h.x[i] - fx, dz = h.z[i] - fz, d = Math.hypot(dx, dz) || 1; h.state[i] = 3; h.pose[i] = 3; h.vx[i] = dx / d * pw * (.6 + R() * .6); h.vz[i] = dz / d * pw * (.6 + R() * .6); h.vy[i] = pw * (.5 + R() * .5); sfx.scream(.8, female[i]); }
function killHuman(i, eaten) {
  const h = humans, k = h.kind[i], x = h.x[i], z = h.z[i];
  h.state[i] = 9; h.tm[i] = 2 + R() * 4; dna(k === 0 ? 1 : k === 1 ? 2 : 3); aggro(k === 0 ? .16 : .3);
  G.streak++; G.streakT = 4; if (G.streak === 5) banner('BLODBAD', '5 på stribe', 1.4); else if (G.streak === 12) banner('MASSAKRE', '12 på stribe', 1.6); else if (G.streak === 25) banner('ROVDYR', '25 på stribe', 1.8);
  if (eaten) { sfx.scream(1, female[i], true); G.eaten++; G.gp += k === 0 ? 1 : 1.5; const p = G.p; p.hp = Math.min(p.max, p.hp + p.max * .05); p.drip = 1.6; dino.blood.value = Math.min(1.4, dino.blood.value + .12); }
  for (let j = 0; j < CIV; j++) if (h.state[j] === 0 && Math.abs(h.x[j] - x) < 30 && Math.abs(h.z[j] - z) < 30) { h.state[j] = 1; h.tm[j] = 6 + R() * 5; if (R() < .25) sfx.scream(.5, female[j]); }
}
const fd = { x: 0, z: 0 }, tmp = { x: 0, y: 0, z: 0 };
function updateHumans(dt) {
  const h = humans, playing = live();
  for (let i = 0; i < h.n; i++) {
    const st = h.state[i], p = near(h.x[i], h.z[i]), fear = 13 + 4 * p.s;
    if (st === 9) { if (i < CIV) { h.tm[i] -= dt; if (h.tm[i] <= 0) spawnCiv(i, false); } continue; }
    const dx = p.x - h.x[i], dz = p.z - h.z[i], d = Math.hypot(dx, dz);
    if (st === 3) { // flying through the air
      h.vy[i] -= 26 * dt; h.x[i] += h.vx[i] * dt; h.y[i] += h.vy[i] * dt; h.z[i] += h.vz[i] * dt; h.ph[i] += dt * 9;
      tmp.x = h.x[i]; tmp.y = h.y[i]; tmp.z = h.z[i]; if (City.pushOut(tmp, .3)) { h.vx[i] *= -.3; h.vz[i] *= -.3; h.x[i] = tmp.x; h.z[i] = tmp.z; }
      const f = City.floorY(h.x[i], h.z[i], h.y[i] + .5); if (h.y[i] <= f && h.vy[i] < 0) { gore(h.x[i], f + .3, h.z[i], 22, .8); sfx.squish(); h.y[i] = f; h.pose[i] = 4; h.state[i] = 4; h.tm[i] = 7; net.as(net.who(i), () => killHuman2(i)); }
      continue;
    }
    if (st === 4) { h.tm[i] -= dt; if (h.tm[i] <= 0 || d > 90) { h.state[i] = 9; h.tm[i] = 1; } continue; }
    if (d > 105 && i < CIV) { h.state[i] = 9; h.tm[i] = R(); continue; }
    let mvx = 0, mvz = 0, sp = 0;
    if (st === 2) { // police and soldiers
      if (!playing) { h.state[i] = 9; continue; }
      if (h.tm[i] > 0) { h.tm[i] -= dt; h.pose[i] = 1; h.ph[i] += dt * 10; continue; }
      const range = h.kind[i] === 1 ? 26 : 38; h.hp[i] -= dt; if (h.hp[i] <= 0) { h.hp[i] = .4 + R() * .3; h.vx[i] = d < range + 8 && City.sees(h.x[i], 1.5, h.z[i], p.x, p.y + p.s * 1.5, p.z) ? 1 : 0; }
      if (h.vx[i] > .5 && d < range) {
        h.pose[i] = 2; h.yaw[i] += angDiff(h.yaw[i], Math.atan2(dx, dz)) * Math.min(1, dt * 8); h.cd[i] -= dt;
        if (h.cd[i] <= 0) { h.cd[i] = h.kind[i] === 1 ? .9 + R() * .9 : (R() < .7 ? .16 : 1 + R()); shootAt(h.x[i] + Math.sin(h.yaw[i]) * .6, 1.35, h.z[i] + Math.cos(h.yaw[i]) * .6, h.kind[i] === 1 ? 2.2 : 3.2, .62, d); }
        if (d < 6 + p.s * 2) { mvx = -dx / d; mvz = -dz / d; sp = 2.2; }
      } else { h.pose[i] = 0; if (City.flowDir(h.x[i], h.z[i], fd)) { mvx = fd.x; mvz = fd.z; sp = h.spd[i]; } if (d > 140) h.state[i] = 9; }
    } else {
      if (st === 0 && playing && d < fear && (p.speed > 1 || d < fear * .5 || p.roarT >= 0)) { h.state[i] = 1; h.tm[i] = 5 + R() * 4; if (R() < .35) sfx.scream(clamp(1 - d / 40, .2, .8), female[i]); }
      if (h.state[i] === 1) {
        h.pose[i] = 1; h.tm[i] -= dt; if (h.tm[i] <= 0 && d > fear * 1.6) { h.state[i] = 0; h.pose[i] = 0; h.tm[i] = 3; }
        const w = Math.sin(h.ph[i] * .13 + i) * .7, c = Math.cos(w), s = Math.sin(w), ax = -dx / (d || 1), az = -dz / (d || 1); mvx = ax * c - az * s; mvz = ax * s + az * c; sp = 6.6 + h.spd[i];
      } else {
        h.tm[i] -= dt; if (h.tm[i] <= 0) { h.tm[i] = 3 + R() * 8; if (R() < .35) h.yaw[i] += (R() < .5 ? 1 : -1) * Math.PI / 2; }
        mvx = Math.sin(h.yaw[i]); mvz = Math.cos(h.yaw[i]); sp = h.spd[i];
        if (!City.onSlab(h.x[i] + mvx * 1.2, h.z[i] + mvz * 1.2) && h.cd[i] <= 0) { if (R() < .8) { h.yaw[i] += (R() < .5 ? 1 : -1) * Math.PI / 2; continue; } h.cd[i] = 9; }
        h.cd[i] -= dt;
      }
    }
    if (sp > 0) {
      tmp.x = h.x[i] + mvx * sp * dt; tmp.z = h.z[i] + mvz * sp * dt; tmp.y = h.y[i];
      if (City.pushOut(tmp, .35) && h.state[i] === 0) h.yaw[i] += Math.PI / 2 * (R() < .5 ? 1 : -1);
      h.x[i] = tmp.x; h.z[i] = tmp.z; h.y[i] = City.onSlab(tmp.x, tmp.z) ? .16 : 0; h.ph[i] += dt * sp * 2.6;
      if (h.state[i] !== 0) h.yaw[i] += angDiff(h.yaw[i], Math.atan2(mvx, mvz)) * Math.min(1, dt * 10);
    }
    // crushed under the feet of a big dinosaur
    if (playing && !p.dead && p.s > 2 && d < .55 * p.s && p.speed > 1 && p.y < h.y[i] + 1) net.as(p, () => { gore(h.x[i], h.y[i] + .3, h.z[i], 30, 1); sfx.squish(); h.pose[i] = 4; h.state[i] = 4; h.tm[i] = 7; killHuman2(i); });
  }
}
function killHuman2(i) { const s = humans.state[i], t = humans.tm[i]; killHuman(i, false); humans.state[i] = s; humans.tm[i] = t; }
function shootAt(x, y, z, dmg, chance, d, heavy) {
  const p = near(x, z), hit = R() < chance * (p.speed > 9 ? .6 : 1) * clamp(1.25 - d / 70, .4, 1), tx = p.x + (hit ? (R() - .5) * p.s : (R() - .5) * 5 * p.s + 2), ty = p.y + p.s * (.8 + R() * 1.4), tz = p.z + (hit ? (R() - .5) * p.s : (R() - .5) * 5 * p.s);
  tracers.add(x, y, z, tx, ty, tz); sfx.shot(clamp(1.1 - d / 60, .12, .8), heavy); fire.add(x, y, z, 0, 0, 0, 1, .8, .4, 1, .7, .05, 0);
  if (hit) hurt(dmg * (1 + G.level * .12), tx, ty, tz);
}
function hurt(dmg, x, y, z, soft) {
  const p = G.p; if (p.dead || G.mode !== 'play') return; dmg *= W.dmg; p.hp -= dmg; G.hurt = Math.min(1, G.hurt + (soft ? .04 : .25) + dmg / p.max * 2);
  for (let i = 0; i < (soft ? 1 : 4); i++) blood.add(x, y, z, (R() - .5) * 4, R() * 3, (R() - .5) * 4, .5, .01, .02, 1, .14 + R() * .15, 1.2, 1);
  if (p.hp <= 0) die();
}

// ---------- Cars ----------
const NCAR = touchDevice ? 34 : 52, carMesh = new THREE.InstancedMesh(carGeometry(), carMaterial(), NCAR), cars = [];
carMesh.castShadow = true; carMesh.frustumCulled = false; carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const CARCOL = ['#b3201d', '#d9d2c5', '#1c1a1d', '#e8a21f', '#27556b', '#6a6f73', '#7a2d1a', '#2f4a36', '#c9c1b6'], lightbar = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, .16, .3), new THREE.MeshBasicMaterial(), 8); lightbar.frustumCulled = false;
const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), UP = V(0, 1, 0), S1 = V(1, 1, 1), CC = new THREE.Color();
function placeCar(c, anywhere) {
  const p = net.pickP(); for (let t = 0; t < 10; t++) {
    const li = Math.floor(R() * (NB + 1)), line = City.roadX(li), along = clamp((c.axis = R() < .5 ? 'x' : 'z') === 'x' ? p.x + (R() - .5) * 280 : p.z + (R() - .5) * 280, -H + 8, H - 8); c.dir = R() < .5 ? 1 : -1; c.parked = R() < .45;
    const off = c.parked ? 5.7 : 3.1; if (c.parked && Math.abs(((along + H) % PITCH + PITCH) % PITCH - PITCH / 2) > PITCH / 2 - 13) continue;
    if (c.axis === 'z') { c.x = line - off * c.dir; c.z = along; } else { c.z = line + off * c.dir; c.x = along; }
    const d = Math.hypot(c.x - p.x, c.z - p.z); if ((!anywhere && d < 70) || d > 170 || d < 9 || tooNear(c.x, c.z, anywhere ? 9 : 70)) continue;
    c.yaw = c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : c.dir * Math.PI / 2; c.spd = c.parked ? 0 : 7 + R() * 5; c.v = c.spd; c.state = 0; c.hp = 2; c.pol = false; c.tm = 0; c.cell = -99;
    CC.set(pick(CARCOL)); carMesh.setColorAt(c.i, CC); carMesh.instanceColor.needsUpdate = true; return;
  } c.state = 3; c.tm = 1;
}
function wreck(c, crushed) {
  if (c.state !== 0) return; explode(c.x, 1, c.z, 1); c.state = 2; c.tm = 14; c.v = 0; c.flat = crushed ? .45 : 1; CC.setRGB(.035, .03, .03); carMesh.setColorAt(c.i, CC); carMesh.instanceColor.needsUpdate = true;
  dna(c.pol ? 12 : 6); aggro(.45); G.eaten++; G.gp += 1; G.p.hp = Math.min(G.p.max, G.p.hp + G.p.max * .04); sfx.scream(.9, R() < .5); sfx.carSmash(clamp(1.3 - Math.hypot(c.x - G.p.x, c.z - G.p.z) / 60, .25, 1)); gore(c.x, .8, c.z, 14, .8); c.pol = false;
}
function updateCars(dt) {
  const playing = live(); let nb = 0, siren = 0;
  for (const c of cars) {
    const p = near(c.x, c.z), dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (c.state === 3) { c.tm -= dt; if (c.tm <= 0) placeCar(c, false); }
    else if (c.state === 2) { c.tm -= dt; if (R() < dt * 5) blood.add(c.x, 1.2, c.z, R() - .5, 2 + R() * 2, R() - .5, .07, .06, .06, .5, 1.2, 2.5, -.1, 1.5); if (c.tm <= 0 || d > 150) { c.state = 3; c.tm = 1; } }
    else if (c.pol) {
      siren = Math.max(siren, clamp(1 - d / 110, 0, 1));
      if (!c.arrived) {
        if (d < 24 && City.sees(c.x, 1.2, c.z, p.x, p.y + 1.5, p.z) || c.tm > 25) { c.arrived = true; c.v = 0; spawnArmed(1, c.x + Math.cos(c.yaw) * 2, c.z - Math.sin(c.yaw) * 2); spawnArmed(1, c.x - Math.cos(c.yaw) * 2, c.z + Math.sin(c.yaw) * 2); }
        else if (City.flowDir(c.x, c.z, fd)) { c.tm += dt; c.yaw += angDiff(c.yaw, Math.atan2(fd.x, fd.z)) * Math.min(1, dt * 3.5); c.v = damp(c.v, 15, 2, dt); tmp.x = c.x + Math.sin(c.yaw) * c.v * dt; tmp.z = c.z + Math.cos(c.yaw) * c.v * dt; tmp.y = 0; City.pushOut(tmp, 1.6); c.x = tmp.x; c.z = tmp.z; }
      } else if (d > 130 || G.heat < 1) { c.state = 3; c.tm = 2; c.pol = false; }
    } else if (!c.parked) {
      const ahead = (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)), stop = playing && d < 8 + p.s * 3 && ahead > 0; c.v = damp(c.v, stop ? 0 : c.spd, 3, dt);
      const m = c.v * dt * c.dir; if (c.axis === 'z') c.z += m; else c.x += m;
      const a = c.axis === 'z' ? c.z : c.x, cell = Math.round((a + H) / PITCH);
      if (cell !== c.cell && Math.abs(a - City.roadX(cell)) < 1.5) {
        c.cell = cell; const edge = (cell <= 0 && c.dir < 0) || (cell >= NB && c.dir > 0);
        if (edge || R() < .4) { const line = City.roadX(cell), other = c.axis === 'z' ? c.x : c.z, oc = Math.round((other + H) / PITCH); c.axis = c.axis === 'z' ? 'x' : 'z'; c.dir = oc <= 0 ? 1 : oc >= NB ? -1 : R() < .5 ? 1 : -1; if (c.axis === 'z') { c.x = line - 3.1 * c.dir; c.z = City.roadX(oc); } else { c.z = line + 3.1 * c.dir; c.x = City.roadX(oc); } c.cell = oc; }
      }
      c.yaw += angDiff(c.yaw, c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : c.dir * Math.PI / 2) * Math.min(1, dt * 6);
      if (d > 175) { c.state = 3; c.tm = .5; }
    } else if (d > 175) { c.state = 3; c.tm = .5; }
    if (c.state === 0 && playing && !p.dead && d < 1.7 + .55 * p.s && p.y < 2) { // the dinosaur walks into it
      if (p.s >= 1.9) net.as(p, () => wreck(c, true)); else { const k = (1.7 + .55 * p.s - d) / (d || 1); p.x += dx * k; p.z += dz * k; }
    }
    const hide = c.state === 3; Qt.setFromAxisAngle(UP, c.yaw); M4.compose(tmpV.set(c.x, hide ? -50 : 0, c.z), Qt, c.state === 2 ? tmpS.set(1.05, c.flat, 1) : S1); carMesh.setMatrixAt(c.i, M4);
    if (c.pol && c.state === 0 && nb < 8) { M4.compose(tmpV.set(c.x, 1.5, c.z), Qt, S1); lightbar.setMatrixAt(nb, M4); CC.setRGB(...(Math.sin(G.t * 14 + c.i) > 0 ? [4, .1, .1] : [.1, .3, 5])); lightbar.setColorAt(nb, CC); nb++; }
  }
  carMesh.instanceMatrix.needsUpdate = true; lightbar.count = nb; lightbar.instanceMatrix.needsUpdate = true; if (lightbar.instanceColor) lightbar.instanceColor.needsUpdate = true; return siren;
}
const tmpV = V(), tmpS = V();

// ---------- Buildings can be bitten and rammed down; the people inside are part of the meal ----------
function debris(x, y, z, n, sz) { for (let i = 0; i < n; i++) { const a = R() * 6.28, v = 2 + R() * 7; blood.add(x + (R() - .5) * sz, y + R() * sz, z + (R() - .5) * sz, Math.cos(a) * v, 2 + R() * 7, Math.sin(a) * v, .3 + R() * .15, .25, .22, 1, .25 + R() * .4, 2, 1); } dust(x, y, z, Math.ceil(n / 2), 1.5 + sz * .3); }
function hitBuilding(r, dmg) {
  const p = G.p, cx = clamp(p.x, r.x - r.w / 2, r.x + r.w / 2), cz = clamp(p.z, r.z - r.d / 2, r.z + r.d / 2), cy = p.y + Math.min(2 * p.s, r.h * .8);
  debris(cx, cy, cz, 14, p.s); sfx.buildingHit(1); G.shake = Math.max(G.shake, .45);
  if (!City.damageBuilding(r, dmg)) return;
  const n = clamp(Math.round(r.vol / 2000), 1, 45); G.eaten += n; G.gp += n * .8; dna(5 + n * 2); aggro(.5 + n * .04); p.hp = Math.min(p.max, p.hp + p.max * .02 * n); p.drip = 2; dino.blood.value = Math.min(1.4, dino.blood.value + .3);
  banner(`+${n} SPIST`, r.h > 40 ? 'Et helt højhus' : r.h > 18 ? 'En hel bygning' : 'Et helt hus', 1.6); sfx.collapse(1.2 + r.h * .025, 1); sfx.scream(1, true); setTimeout(() => sfx.scream(.9, false), 140); setTimeout(() => sfx.scream(.8, R() < .5), 330); if (n > 6) setTimeout(() => { sfx.scream(.8, true); sfx.scream(.8, false); }, 560); G.shake = 1; G.streak += n; G.streakT = 4;
  for (let k = 0; k < Math.min(6, n); k++) gore(r.x + (R() - .5) * r.w, 1 + R() * 3, r.z + (R() - .5) * r.d, 22, 1.4);
  let out = Math.min(8, n); for (let i = 0; i < CIV && out > 0; i++) if (humans.state[i] === 9) { const side = R() < .5, sx = R() < .5 ? -1 : 1; humans.x[i] = r.x + (side ? sx * (r.w / 2 + 1) : (R() - .5) * r.w); humans.z[i] = r.z + (side ? (R() - .5) * r.d : sx * (r.d / 2 + 1)); humans.y[i] = .16; humans.sc[i] = 1; humans.kind[i] = 0; humans.state[i] = 1; humans.pose[i] = 1; humans.tm[i] = 9; humans.spd[i] = 1.5; humans.ph[i] = R() * 6; female[i] = R() < .5 ? 1 : 0; humans.color(i, .5 + R() * .4, .4 * R() + .2, .3 * R() + .15); if (R() < .5) fling(i, r.x, r.z, 9); out--; }
  mapRect(r, '#5b4a45'); ruins.push({ r, t: 50 });
  store();
}
const ruins = []; // knocked-down buildings waiting to be rebuilt
function mapRect(r, col) { if (!mapImg) return; const k = mapImg.width / (2 * EDGE), g = mapImg.getContext('2d'); g.fillStyle = col; g.fillRect((r.x - r.w / 2 + EDGE) * k, (r.z - r.d / 2 + EDGE) * k, r.w * k, r.d * k); }
function rebuild(all) { // a building comes back after a while, but never on top of the dinosaur
  const p = G.p; for (let i = ruins.length - 1; i >= 0; i--) { const u = ruins[i], r = u.r, d = Math.hypot(Math.max(Math.abs(p.x - r.x) - r.w / 2, 0), Math.max(Math.abs(p.z - r.z) - r.d / 2, 0)); if ((all || u.t <= 0) && d > 6 + p.s * 2 && (all || d > 28) && City.restoreBuilding(r)) { mapRect(r, '#1d1416'); ruins.splice(i, 1); } }
}
function updateRubble(dt) {
  for (const u of ruins) u.t -= dt; if (ruins.length && (G.t * 2 | 0) !== ((G.t - dt) * 2 | 0)) rebuild(false); for (const r of City.updateCollapse(dt)) { for (let k = 0; k < 3; k++) { const side = R() < .5, sx = R() < .5 ? -1 : 1, x = r.x + (side ? sx * r.w / 2 : (R() - .5) * r.w), z = r.z + (side ? (R() - .5) * r.d : sx * r.d / 2); blood.add(x, R() * r.h * (1 - r.t) * .5, z, (x - r.x) * .25, 1 + R() * 2, (z - r.z) * .25, .36, .29, .26, .5, 3 + R() * 3, 2.5 + R(), -.03, 4); } const d = Math.hypot(r.x - G.p.x, r.z - G.p.z); G.shake = Math.max(G.shake, clamp(1 - d / 80, 0, .6)); } }

// ---------- The dragon ----------
let dragon = null, dragonModel = null; const flames = [], dm = { x: 0, y: 0, z: 0 }, dragons = [], dragonModels = [];
// kind 0 the dragon, 1 his wife, 2 their young: size, life, speed, how fast they attack again, damage, time on the ground, DNA, tint
const DKIND = [{ sc: [1.25, 2.4, 7], hp: 1, vm: 1, cm: 1, dm: 1, fm: 1, dna: 250, col: [1, 1, 1], stripe: [.02, .012, .014], glow: 0 }, { sc: [1.45, 2.8, 8], hp: 1.3, vm: 1.15, cm: .8, dm: 1.15, fm: 1, dna: 320, col: [.6, 1, 5.5], stripe: [.75, .2, 1], glow: 1.1 }, { sc: [.6, 1.3, 3.4], hp: .4, vm: 1.7, cm: .55, dm: .55, fm: .5, dna: 110, col: [2.4, 3.4, 1.2], stripe: [1, .55, .08], glow: .9 }];
function dragonModelAt(i, kind = 0) { const m = dragonModels[i] ||= (i === 0 && dragonModel) || new Dragon(); if (i === 0) dragonModel = m; const K = DKIND[kind], U = m.mesh.material.userData.U; m.mesh.material.color.setRGB(...K.col); U.uStripeCol.value.set(...K.stripe); U.uGlow.value = K.glow; return m; }
const dref = (p = G.p) => 100 * Math.pow(p.s, 1.25) * (1 + G.level * .08);
function dragonMouth(d, o) { const f = 3.5 * d.sc; o.x = d.x + Math.sin(d.yaw) * f; o.z = d.z + Math.cos(d.yaw) * f; o.y = d.y + (d.state === 'breath' ? 2.3 : 3.2) * d.sc; return o; }
function dragonLand(d, first) {
  d.y = 0; d.state = 'ground'; d.cd = first ? 2 : 1.2; d.flyT = (13 + R() * 5) * d.fm; explode(d.x, 1, d.z, 3 * d.sc * .5); dust(d.x, 0, d.z, 40, 3 + d.sc); debris(d.x, .5, d.z, 30, 4); G.shake = 1.3; sfx.boom(1); sfx.roar(d.kind === 2 ? 2 : 4.5, 1);
  for (const c of cars) if (c.state === 0 && Math.hypot(c.x - d.x, c.z - d.z) < 5 * d.sc) { c.state = 0; const e = G.eaten, gp = G.gp, dn = G.runDna, sd = save.dna; wreck(c, true); G.eaten = e; G.gp = gp; G.runDna = dn; save.dna = sd; }
  const p = near(d.x, d.z), dist = Math.hypot(p.x - d.x, p.z - d.z), r = 4.2 * d.sc; if (!first && dist < r && p.y < 3) { hurt(dref(p) * .2 * d.dm, p.x, p.y + p.s, p.z); const k = 14 / (dist || 1); p.vx += (p.x - d.x) * k; p.vz += (p.z - d.z) * k; p.vy = 9; p.ground = false; }
}
function spawnDragon(kind = 0, off = 0, wait = 0) {
  const p = lead(), K = DKIND[kind], sc = clamp(p.s * K.sc[0], K.sc[1], K.sc[2]); let tx = p.x, tz = p.z, ok = false, slot = 0; while (dragons.some(d => d.slot === slot)) slot++; const dragonModel = dragonModelAt(slot, kind);
  for (const dd of [9 + 3.5 * p.s, 13 + 4 * p.s, 7 + 2 * p.s]) { for (const da of [0, .5, -.5, 1, -1]) { const x = p.x + Math.sin(p.yaw + off + da) * dd, z = p.z + Math.cos(p.yaw + off + da) * dd; if (!City.solid(x, 1, z, 1.3 * sc) && Math.abs(x) < H + 6 && Math.abs(z) < H + 6 && !dragons.some(o => Math.hypot(o.tx - x, o.tz - z) < 2.2 * (o.sc + sc))) { tx = x; tz = z; ok = true; break; } } if (ok) break; }
  if (!ok) [tx, tz] = roadSpot(10, 20);
  const a = Math.atan2(p.x - tx, p.z - tz); dragon = { m: dragonModel, sc, tx, tz, x: tx - Math.sin(a) * 90, y: 110, z: tz - Math.cos(a) * 90, sx: 0, sz: 0, yaw: a, hp: (2400 + G.level * 500 + p.s * 250) * K.hp, state: 'dive', t: 0, cd: 2, flyT: 14 * K.fm, kind, slot, wait, vm: K.vm, cm: K.cm, dm: K.dm, fm: K.fm, alive: true, isBoss: true, bite: -1, jaw: 0, stag: 0, tm: 0, v: 0, dead: 0 };
  dragon.sx = dragon.x; dragon.sz = dragon.z; dragon.max = dragon.hp; dragons.push(dragon); scene.add(dragonModel.root); dragonModel.root.scale.setScalar(sc); dragonModel.root.position.set(dragon.x, dragon.y, dragon.z); dragonModel.root.visible = !(wait > 0); if (!wait) sfx.roar(kind === 2 ? 2.2 : 5, .8); return dragon;
}
function hurtDragon(dmg, d = dragon) {
  if (!d || !d.alive) return; d.hp -= dmg; mouth(mth); gore(mth.x, mth.y, mth.z, 30, 1.6); sfx.crunch(); G.shake = Math.max(G.shake, .6); if (R() < .35) sfx.roar(4, .6, true);
  if (d.hp <= 0) { d.alive = false; d.state = 'dead'; d.bite = -1; d.tm = 14; sfx.roar(d.kind === 2 ? 2.4 : 5.5, 1); for (let k = 0; k < 8; k++) gore(d.x + (R() - .5) * 4 * d.sc, 1 + R() * 3 * d.sc, d.z + (R() - .5) * 4 * d.sc, 40, 2); dna(DKIND[d.kind].dna); G.gp += d.kind === 2 ? 10 : 25;
    const left = dragons.filter(o => o.alive); // the family takes a death badly: whoever is left attacks faster and hits harder
    if (d.kind && left.length) { for (const o of left) { o.cm *= .75; o.vm *= 1.15; o.dm *= 1.08; o.cd = Math.min(o.cd, .4); o.stag = 0; } sfx.roar(5.5, 1); banner(d.kind === 2 ? (left.some(o => o.kind === 1) ? 'MOREN RASER' : 'DEN SIDSTE UNGE RASER') : 'UNGERNE RASER', 'De angriber hurtigere nu', 1.8); } }
}
function updateDragon(dt) {
  for (let i = flames.length - 1; i >= 0; i--) { const f = flames[i]; f.t -= dt; if (R() < dt * 14) fire.add(f.x + (R() - .5) * 2, .2, f.z + (R() - .5) * 2, R() - .5, 3 + R() * 3, R() - .5, 1, .45 + R() * .3, .08, 1, 1.6 + R(), .5 + R() * .4, -.1, 1.5); const v = near(f.x, f.z); if (Math.hypot(f.x - v.x, f.z - v.z) < 2 + .4 * v.s && v.y < 1.5) hurt(dref(v) * .07 * dt, v.x, v.y + 1, v.z, true); if (f.t <= 0) flames.splice(i, 1); }
  let loud = 0; for (const d of dragons.slice()) loud = Math.max(loud, stepDragon(d, dt)); dragon = dragons.find(d => d.alive) || dragons[0] || null; return loud;
}
function stepDragon(d, dt) {
  if (d.wait > 0) { d.wait -= dt; if (d.wait <= 0) { d.m.root.visible = true; sfx.roar(d.kind === 2 ? 2.2 : 5, .8); } return 0; }
  const p = near(d.x, d.z), m = d.m, dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz), toP = Math.atan2(dx, dz), play = live() && !p.dead; let speedN = 0, fly = 0, pitch = 0; d.cd -= dt / d.cm; d.t += dt; d.jaw = damp(d.jaw, 0, 6, dt);
  const turn = rate => { d.yaw += clamp(angDiff(d.yaw, toP), -rate * dt, rate * dt); };
  if (d.state === 'dead') { d.dead = Math.min(1, d.dead + dt * 1.2); d.y = damp(d.y, 0, 4, dt); d.tm -= dt; if (d.tm <= 0) { scene.remove(m.root); dragons.splice(dragons.indexOf(d), 1); return 0; } }
  else if (d.state === 'dive') { const k = Math.min(1, d.t / 2.4), e = k * k; d.x = lerp(d.sx, d.tx, k); d.z = lerp(d.sz, d.tz, k); d.y = 110 * (1 - e); fly = 1; if (k >= 1) { d.x = d.tx; d.z = d.tz; dragonLand(d, d.first !== false); d.first = false; } }
  else if (d.state === 'ground') {
    if (d.stag > 0) { d.stag -= dt; d.jaw = .6; } else {
      turn(1.9); d.flyT -= dt; const reach = 3.9 * d.sc + .5 * p.s, front = Math.abs(angDiff(d.yaw, toP)) < .6;
      if (dist > reach * .8) { let mx = dx / (dist || 1), mz = dz / (dist || 1); if (dist > 12 && City.flowDir(d.x, d.z, fd)) { mx = fd.x; mz = fd.z; } d.v = damp(d.v, (4.5 + d.sc * 1.5) * d.vm, 2, dt); tmp.x = d.x + mx * d.v * dt; tmp.z = d.z + mz * d.v * dt; tmp.y = 0; City.pushOut(tmp, 1.1 * d.sc); d.x = tmp.x; d.z = tmp.z; speedN = d.v / d.sc; } else d.v = 0;
      for (const o of dragons) if (o !== d && o.alive && o.y < 3) { const ox = d.x - o.x, oz = d.z - o.z, od = Math.hypot(ox, oz) || 1, need = 1.5 * (d.sc + o.sc); if (od < need) { const k = (need - od) / od * (o.sc > d.sc ? .5 : .12); d.x += ox * k; d.z += oz * k; } }
      if (play && d.cd <= 0 && front) { if (dist < reach) { d.state = 'bite'; d.t = 0; d.hit = false; sfx.roar(d.kind === 2 ? 2 : 4, .5, true); } else if (dist < 34 && City.sees(d.x, 3 * d.sc, d.z, p.x, p.y + p.s, p.z)) { d.state = 'breath'; d.t = 0; sfx.roar(d.kind === 2 ? 2.3 : 5, .9); } }
      if (d.flyT <= 0 && play) { d.state = 'takeoff'; d.t = 0; sfx.roar(d.kind === 2 ? 2.1 : 4.5, .8); }
    }
  } else if (d.state === 'bite') { turn(.8); d.bite = d.t / .7; if (d.bite > .45 && !d.hit) { d.hit = true; if (dist < 4.4 * d.sc + .5 * p.s && Math.abs(angDiff(d.yaw, toP)) < .8) { hurt(dref(p) * .15 * d.dm, p.x, p.y + p.s, p.z); gore(p.x, p.y + p.s * 1.5, p.z, 24, 1.4); G.shake = 1; } } if (d.t >= .7) { d.bite = -1; d.state = 'ground'; d.cd = 1.4; } }
  else if (d.state === 'breath') { // a sweeping cone of fire; a roar up close breaks it off
    turn(.75); d.jaw = 1; pitch = .5; dragonMouth(d, dm); const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw);
    for (let k = 0; k < 3; k++) { const sp = 20 + R() * 9, a = (R() - .5) * .34; fire.add(dm.x, dm.y, dm.z, (fx * Math.cos(a) - fz * Math.sin(a)) * sp, -dm.y * .55 + R() * 3, (fz * Math.cos(a) + fx * Math.sin(a)) * sp, 1, .5 + R() * .35, .08, 1, 1 + R(), .8 + R() * .5, -.06, 3.5); }
    if (d.t > .25 && play && dist < 30 && Math.abs(angDiff(d.yaw, toP)) < .3 && p.y < 4 * d.sc) hurt(dref(p) * .13 * d.dm * dt, p.x, p.y + p.s, p.z, true);
    if (R() < dt * 5) { const r = 6 + R() * 20, x = d.x + fx * r, z = d.z + fz * r; if (!City.solid(x, 1, z)) flames.push({ x, z, t: 3 }); }
    if (d.t > 2.3) { d.state = 'ground'; d.cd = 2.6; }
  } else if (d.state === 'takeoff') { fly = 1; d.y = damp(d.y, 20 + d.sc * 3, 1.6, dt); if (d.t > 1.5) { d.state = 'strafe'; d.t = 0; const L = Math.max(dist, 1); d.vx = dx / L; d.vz = dz / L; d.yaw = toP; d.len = dist + 45; } }
  else if (d.state === 'strafe') { fly = 1; pitch = .7; d.jaw = 1; const sp = 26; d.x += d.vx * sp * dt; d.z += d.vz * sp * dt; d.len -= sp * dt; dragonMouth(d, dm); for (let k = 0; k < 2; k++) fire.add(dm.x, dm.y - 2, dm.z, d.vx * 12 + (R() - .5) * 5, -16 - R() * 8, d.vz * 12 + (R() - .5) * 5, 1, .5 + R() * .3, .08, 1, 1.4, .9, 0, 3); d.tm -= dt; if (d.tm <= 0) { d.tm = .12; const x = dm.x + d.vx * 6, z = dm.z + d.vz * 6; if (!City.solid(x, 1, z) && flames.length < 60) flames.push({ x, z, t: 4.5 }); } if (d.len <= 0) { d.state = 'hover'; d.t = 0; } }
  else if (d.state === 'hover') { fly = 1; turn(2.5); if (d.t > 1.3) { d.state = 'dive'; d.t = 1.2; d.sx = d.x; d.sz = d.z; d.tx = p.x; d.tz = p.z; if (City.solid(d.tx, 1, d.tz, d.sc)) { d.tx = d.x; d.tz = d.z; } d.sx = lerp(d.x, d.tx, -1); d.sz = lerp(d.z, d.tz, -1); d.y0 = d.y; sfx.roar(d.kind === 2 ? 2.2 : 5, .9); } }
  if (d.state === 'dive' && d.y0) { const k = Math.min(1, d.t / 2.4), q = (k - .5) * 2; d.y = d.y0 * (1 - q * q); }
  if (d.alive && play && d.y < 3 && dist < 1.7 * d.sc + .5 * p.s) { const k = (1.7 * d.sc + .5 * p.s - dist) / (dist || 1) * .6; p.x += dx * k; p.z += dz * k; }
  m.root.position.set(d.x, d.y, d.z); m.root.rotation.y = d.yaw; m.update(dt, { speedN, fly, jaw: d.jaw, look: d.alive ? angDiff(d.yaw, toP) : 0, pitch, bite: d.state === 'bite' ? d.bite : -1, dead: smooth(0, 1, d.dead) });
  return d.alive ? clamp(1 - dist / 90, 0, 1) : 0;
}

// ---------- Tanks, helicopters and shells ----------
const olive = new THREE.MeshLambertMaterial({ color: '#4d5631' }), dark = new THREE.MeshLambertMaterial({ color: '#17170f' }), burnt = new THREE.MeshLambertMaterial({ color: '#0b0a09' }), bossMat = new THREE.MeshLambertMaterial({ color: '#5b2a22' });
const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const tanks = [], helis = [], shells = [];
function spawnTank(x, z, boss) {
  const g = new THREE.Group(), m = boss ? bossMat : olive, tur = new THREE.Group(), sc = boss ? 1.6 : 1;
  g.add(box(3.1, .9, 6, m, 0, 1.15, 0), box(.85, 1.1, 6.5, dark, 1.5, .55, 0), box(.85, 1.1, 6.5, dark, -1.5, .55, 0), box(2.6, .5, 1.2, m, 0, 1.3, 3)); tur.position.y = 1.6;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.17, .2, 4.4, 8), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .42, 3.2); barrel.castShadow = true;
  tur.add(box(2.3, .8, 2.8, m, 0, .4, 0), barrel, box(.7, .35, .8, dark, .5, .95, -.3)); g.add(tur); g.scale.setScalar(sc); scene.add(g);
  const t = { g, tur, x, z, yaw: 0, ty: 0, hp: boss ? 900 + G.level * 250 : 260 + G.level * 50, cd: 2 + R() * 2, boss, sc, alive: true, tm: 0, v: 0, isBoss: false }; t.max = t.hp; tanks.push(t); return t;
}
function spawnHeli(x, z, boss) {
  const g = new THREE.Group(), m = boss ? bossMat : olive, body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m), glass = new THREE.Mesh(new THREE.SphereGeometry(.8, 10, 6), dark), rotor = new THREE.Group();
  body.scale.set(1.15, 1.2, 2.5); glass.scale.set(1, .95, 1.2); glass.position.set(0, .15, 1.5); body.castShadow = true;
  rotor.add(box(10.5, .06, .42, dark, 0, 0, 0), box(.42, .06, 10.5, dark, 0, 0, 0)); rotor.position.y = 1.55;
  g.add(body, glass, rotor, box(.34, .4, 4.6, m, 0, .3, -4), box(.1, 1.3, .8, m, 0, 1, -6), box(.16, .16, 1.4, dark, 0, -1, 1.6), box(.12, .12, 3.4, dark, .95, -1.5, 0), box(.12, .12, 3.4, dark, -.95, -1.5, 0), box(1.7, .1, .1, dark, 0, 1.3, -6.1));
  const sc = boss ? 1.45 : 1; g.scale.setScalar(sc); scene.add(g);
  const h = { g, rotor, x, y: 45, z, yaw: 0, ang: R() * 6.28, hp: boss ? 520 + G.level * 150 : 200 + G.level * 40, cd: 2, burst: 0, boss, sc, alive: true, tm: 0, vy: 0, isBoss: false }; h.max = h.hp; helis.push(h); return h;
}
function damageVehicle(v, dmg) {
  if (!v.alive) return; v.hp -= dmg; for (let i = 0; i < 8; i++) fire.add(v.x, (v.y || 1.5), v.z, (R() - .5) * 12, R() * 8, (R() - .5) * 12, 1, .7, .3, 1, .2, .6, 1); sfx.crunch(); G.shake = Math.max(G.shake, .5);
  if (v.hp <= 0) { v.alive = false; v.tm = v.y ? 12 : 10; explode(v.x, v.y || 1.5, v.z, 1.8 * v.sc); v.g.traverse(o => { if (o.isMesh) o.material = burnt; }); dna(v.y ? 35 : 25); aggro(.8); gore(v.x, (v.y || 1), v.z, 20, 1.2); if (!v.y) v.tur.rotation.set(.3, v.tur.rotation.y, .2); }
}
function updateTanks(dt) {
  let loud = 0;
  for (let i = tanks.length - 1; i >= 0; i--) {
    const t = tanks[i], p = near(t.x, t.z), dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz);
    if (!t.alive) { t.tm -= dt; if (R() < dt * 8) blood.add(t.x, 2, t.z, R() - .5, 3, R() - .5, .06, .05, .05, .6, 1.6, 3, -.12, 2); if (t.tm <= 0) { scene.remove(t.g); tanks.splice(i, 1); } continue; }
    loud = Math.max(loud, clamp(1 - d / 80, 0, 1));
    const see = d < 75 && City.sees(t.x, 2.4, t.z, p.x, p.y + p.s * 1.4, p.z), want = !see || d > 34;
    if (want && City.flowDir(t.x, t.z, fd)) { t.yaw += clamp(angDiff(t.yaw, Math.atan2(fd.x, fd.z)), -1.3 * dt, 1.3 * dt); t.v = damp(t.v, 6.5, 1.5, dt); } else t.v = damp(t.v, 0, 3, dt);
    tmp.x = t.x + Math.sin(t.yaw) * t.v * dt; tmp.z = t.z + Math.cos(t.yaw) * t.v * dt; tmp.y = 0; City.pushOut(tmp, 2.6 * t.sc); t.x = tmp.x; t.z = tmp.z;
    t.ty += clamp(angDiff(t.ty, Math.atan2(dx, dz)), -1.6 * dt, 1.6 * dt); t.cd -= dt;
    if (see && t.cd <= 0 && Math.abs(angDiff(t.ty, Math.atan2(dx, dz))) < .15 && live() && !p.dead) {
      t.cd = t.boss ? 2.2 : 3.4 + R(); const mx = t.x + Math.sin(t.ty) * 5.4 * t.sc, mz = t.z + Math.cos(t.ty) * 5.4 * t.sc, my = 2.05 * t.sc, sp = 52, lead = d / sp * .55, tx = p.x + p.vx * lead, tz = p.z + p.vz * lead, ty = p.y + p.s * .9, L = Math.hypot(tx - mx, ty - my, tz - mz);
      shells.push({ x: mx, y: my, z: mz, vx: (tx - mx) / L * sp, vy: (ty - my) / L * sp, vz: (tz - mz) / L * sp, life: 2.5, dmg: t.boss ? 34 : 24 }); sfx.shot(clamp(1.4 - d / 70, .3, 1), true); sfx.boom(clamp(.8 - d / 90, .1, .6));
      for (let k = 0; k < 8; k++) fire.add(mx, my, mz, Math.sin(t.ty) * 8 + (R() - .5) * 4, R() * 3, Math.cos(t.ty) * 8 + (R() - .5) * 4, 1, .6, .2, 1, 1.4, .25, 0, 3);
    }
    if (d < 2.8 * t.sc + .55 * p.s && p.y < 3) { const k = (2.8 * t.sc + .55 * p.s - d) / (d || 1); p.x += dx * k; p.z += dz * k; }
    t.g.position.set(t.x, 0, t.z); t.g.rotation.y = t.yaw; t.tur.rotation.y = t.ty - t.yaw;
  }
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i], p = near(s.x, s.z); s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.life -= dt; fire.add(s.x, s.y, s.z, 0, 0, 0, 1, .7, .3, 1, .9, .12, 0);
    const d = Math.hypot(s.x - p.x, s.z - p.z), hit = d < .8 * p.s + .6 && s.y > p.y && s.y < p.y + 2.8 * p.s;
    if (hit || s.y < .1 || s.life <= 0 || City.solid(s.x, s.y, s.z)) { explode(s.x, Math.max(s.y, .5), s.z, 1.1); const r = 5.5 + p.s * .6; if (d < r) hurt(s.dmg * (hit ? 1 : 1 - d / r) * (1 + G.level * .12), p.x, p.y + p.s, p.z); shells.splice(i, 1); }
  }
  return loud;
}
function updateHelis(dt) {
  let loud = 0;
  for (let i = helis.length - 1; i >= 0; i--) {
    const h = helis[i], p = near(h.x, h.z); h.rotor.rotation.y += dt * 30;
    if (!h.alive) { h.vy -= 14 * dt; h.y += h.vy * dt; h.g.rotation.z += dt * 2.5; h.g.rotation.y += dt * 4; h.x += Math.sin(h.ang) * 6 * dt; h.z += Math.cos(h.ang) * 6 * dt; if (R() < dt * 30) fire.add(h.x, h.y, h.z, R() - .5, 2, R() - .5, 1, .5, .1, 1, 2, .5, -.1, 2); if (h.y < 1 && !h.down) { h.down = true; h.y = 1; h.vy = 0; explode(h.x, 1, h.z, 2.2); } if (h.down) { h.y = 1; h.tm -= dt; h.g.rotation.z = 1.2; if (h.tm <= 0) { scene.remove(h.g); helis.splice(i, 1); continue; } } h.g.position.set(h.x, h.y, h.z); continue; }
    const alt = Math.min(7 + 2.9 * p.s, 30), rad = 17 + p.s * 2.5; h.ang += dt * .45; const gx = p.x + Math.cos(h.ang) * rad, gz = p.z + Math.sin(h.ang) * rad;
    h.x = damp(h.x, gx, .9, dt); h.z = damp(h.z, gz, .9, dt); h.y = damp(h.y, alt + Math.sin(G.t * .8 + i) * 1.2, .8, dt);
    const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz); h.yaw += angDiff(h.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 3); loud = Math.max(loud, clamp(1.1 - d / 120, 0, 1));
    h.cd -= dt; if (h.cd <= 0 && d < 60 && live() && !p.dead) { if (h.burst <= 0) h.burst = 9; h.burst--; h.cd = h.burst <= 0 ? 2.2 + R() : .09; if (City.sees(h.x, h.y, h.z, p.x, p.y + p.s * 2, p.z)) shootAt(h.x + Math.sin(h.yaw) * 2, h.y - 1.2, h.z + Math.cos(h.yaw) * 2, h.boss ? 3.2 : 2.4, .5, d * .6, true); }
    h.g.position.set(h.x, h.y, h.z); h.g.rotation.set(.12, h.yaw, Math.sin(G.t * 1.3 + i) * .08);
  }
  return loud;
}

// ---------- Threat level, reinforcements and boss levels ----------
function roadSpot(min, max) {
  const p = lead(); let bx = p.x, bz = p.z;
  for (let t = 0; t < 14; t++) {
    const a = R() * 6.28, d = min + R() * (max - min); let x = clamp(p.x + Math.cos(a) * d, -H, H), z = clamp(p.z + Math.sin(a) * d, -H, H);
    if (R() < .5) x = City.roadX(Math.round((x + H) / PITCH)); else z = City.roadX(Math.round((z + H) / PITCH));
    if (Math.hypot(x - p.x, z - p.z) < min * .8 || City.solid(x, 1, z, 3)) continue; bx = x; bz = z; if (!City.sees(x, 2, z, p.x, p.y + 2, p.z)) break;
  } return [bx, bz];
}
const BOSSES = [
  ['KAMPVOGNSDELING', 'Hæren ruller ind i gaden', l => { bossTank(false); bossTank(false); }],
  ['LUFTANGREB', 'Hop og bid dem ned', l => { bossHeli(false); bossHeli(false); bossTank(false); }],
  ['DRAGEN', 'Bid den, når den står på jorden. Et brøl stopper dens ild', l => { G.boss.units.push(spawnDragon()); }],
  ['DRAGENS FAMILIE', 'Hans kone og to unger vil have hævn. Dræb ungerne først', l => { G.boss.units.push(spawnDragon(1, 0, 0), spawnDragon(2, 1.5, 1.1), spawnDragon(2, -1.5, 2)); }],
  ['GENERALENS KOLONNE', 'Den store kampvogn er hans', l => { bossTank(true); bossTank(false); bossTank(false); bossHeli(false); }],
  ['OPERATION UDRYDDELSE', 'Alt hvad hæren har', l => { bossTank(true); bossHeli(true); for (let i = 0; i < Math.min(l - 2, 3); i++) { bossTank(false); bossHeli(false); } }]];
function bossTank(big) { const [x, z] = roadSpot(60, 85), t = spawnTank(x, z, big); t.isBoss = true; G.boss.units.push(t); }
function bossHeli(big) { const a = R() * 6.28, h = spawnHeli(lead().x + Math.cos(a) * 110, lead().z + Math.sin(a) * 110, big); h.isBoss = true; G.boss.units.push(h); }
function startBoss() {
  const b = BOSSES[Math.min(G.level, BOSSES.length - 1)]; G.boss = { name: b[0], units: [], max: 0 }; b[2](G.level + 1); G.boss.max = G.boss.units.reduce((a, u) => a + u.max, 0);
  banner('BOSS: ' + b[0], b[1], 3.2); $('bossName').textContent = b[0]; $('boss').classList.remove('hide'); sfx.boom(.6); G.heat = Math.max(G.heat, 3);
}
function updateDirector(dt) {
  const p = lead(), h = humans; G.calm += dt; if (G.calm > 14 && !G.boss) G.heat = Math.max(0, G.heat - dt * .07);
  if (G.streakT > 0) { G.streakT -= dt; if (G.streakT <= 0) G.streak = 0; }
  G.flowT -= dt; if (G.flowT <= 0) { G.flowT = .45; City.updateFlow(p.x, p.z); }
  if (G.boss) {
    const hp = G.boss.units.reduce((a, u) => a + Math.max(0, u.hp), 0); $('boss').querySelector('i').style.transform = `scaleX(${hp / G.boss.max})`;
    if (hp <= 0) { G.level++; const prize = 60 * G.level; dna(prize); G.gp += 14; p.hp = p.max; G.boss = null; G.nextBoss = G.eaten + 18 + G.level * 8; G.heat = 1.2; $('boss').classList.add('hide'); banner('BOSS NEDLAGT', `+${Math.round(prize * W.dna)} DNA · niveau ${G.level + 1}`, 3.5); sfx.roar(p.s, 1); p.roarT = 0; p.roarHit = true; store(); const nw = bossBeaten(G.level); if (nw) { drawPlace(); setTimeout(() => { if (G.mode === 'play') banner('NYT STED ÅBNET', nw.name + ' · rejs dertil fra menuen', 4.5); }, 3700); } }
  } else if (G.eaten >= G.nextBoss && !p.dead) startBoss();
  G.spawnT -= dt; if (G.spawnT > 0 || p.dead) return; G.spawnT = 1.6;
  const L = Math.floor(G.heat); let pol = 0, sol = 0; for (let i = CIV; i < h.n; i++) if (h.state[i] === 2) h.kind[i] === 1 ? pol++ : sol++;
  const polCars = cars.filter(c => c.pol && c.state === 0 && !c.arrived).length;
  if (pol + polCars * 2 < [0, 2, 6, 4, 2, 2][L]) { const c = cars.find(c => c.state === 3) || cars.find(c => c.state === 0 && !c.pol && Math.hypot(c.x - p.x, c.z - p.z) > 60); if (c) { const [x, z] = roadSpot(55, 80); c.state = 0; c.pol = true; c.arrived = false; c.parked = true; c.x = x; c.z = z; c.v = 0; c.tm = 0; c.hp = 3; CC.set('#e9e6df'); carMesh.setColorAt(c.i, CC); carMesh.instanceColor.needsUpdate = true; } }
  if (sol < [0, 0, 0, 5, 9, 12][L] + (G.boss ? 3 : 0)) { const [x, z] = roadSpot(50, 75); for (let k = 0; k < 3; k++) spawnArmed(2, x, z); }
  if (!G.boss) { if (tanks.filter(t => t.alive).length < [0, 0, 0, 0, 1, 2][L]) { const [x, z] = roadSpot(60, 85); spawnTank(x, z, false); } if (helis.filter(t => t.alive).length < [0, 0, 0, 0, 0, 1][L]) { const a = R() * 6.28; spawnHeli(p.x + Math.cos(a) * 110, p.z + Math.sin(a) * 110, false); } }
}

// ---------- The dinosaur ----------
const input = { mx: 0, my: 0, bite: false, roar: false, sprint: false, keys: {} };
function mouth(o, f = 2.45, hgt = 2.3) { const p = G.p; o.x = p.x + Math.sin(p.yaw) * f * p.s; o.y = p.y + hgt * p.s; o.z = p.z + Math.cos(p.yaw) * f * p.s; return o; }
const mth = { x: 0, y: 0, z: 0 };
function resolveBite() {
  const p = G.p, h = humans, reach = 1.5 + 1.25 * p.s, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let cap = 1 + Math.floor(p.s / 1.4), got = 0; mouth(mth);
  for (let i = 0; i < h.n && got < cap; i++) {
    if (h.state[i] > 4) continue; const dx = h.x[i] - p.x, dz = h.z[i] - p.z, d = Math.hypot(dx, dz); if (d > reach + .5 || (d > .8 * p.s && (dx * fx + dz * fz) / d < .25) || Math.abs(h.y[i] - p.y) > 2.5 * p.s) continue;
    gore(h.x[i], h.y[i] + 1.1, h.z[i], 26, 1); gore(mth.x, mth.y, mth.z, 22, 1.2); if (h.state[i] === 4) { h.state[i] = 9; h.tm[i] = 2; G.eaten++; G.gp += .5; } else killHuman(i, true); got++;
  }
  if (got) { sfx.crunch(); G.shake = Math.max(G.shake, .25); $('eaten').textContent = G.eaten; return; }
  const dmg = biteDmg(p.s);
  let dg = null, dgd = 1e9; for (const d of dragons) { const dd = Math.hypot(d.x - p.x, d.z - p.z) - 2.3 * d.sc; if (d.alive && !(d.wait > 0) && dd < reach && dd < dgd && d.y < p.y + 3 * p.s) { dg = d; dgd = dd; } } if (dg) { hurtDragon(dmg, dg); return; }
  for (const hl of helis) if (hl.alive && Math.hypot(hl.x - mth.x, hl.z - mth.z) < 4 * hl.sc + p.s * .8 && Math.abs(hl.y - mth.y) < 3.5 * hl.sc + p.s * .8) { damageVehicle(hl, dmg); return; }
  for (const t of tanks) if (t.alive && Math.hypot(t.x - p.x, t.z - p.z) < reach + 3.2 * t.sc) { damageVehicle(t, dmg); return; }
  for (const c of cars) if (c.state === 0 && Math.hypot(c.x - p.x, c.z - p.z) < reach + 1.6 && (c.x - p.x) * fx + (c.z - p.z) * fz > 0) { c.hp -= p.s * (1 + .25 * str()); sfx.metal(1); if (c.hp <= 0) wreck(c, false); else for (let i = 0; i < 8; i++) fire.add(c.x, 1, c.z, (R() - .5) * 8, R() * 6, (R() - .5) * 8, 1, .7, .3, 1, .18, .5, 1); return; }
  const bl = City.hitBuilding(p.x + fx * p.s, p.z + fz * p.s, reach * .7 + .3); if (bl) hitBuilding(bl, dmg);
}
function roarBlast() {
  const p = G.p, h = humans, r = 16 + 5 * p.s; G.shake = Math.max(G.shake, 1);
  for (let i = 0; i < h.n; i++) { if (h.state[i] > 2) continue; const d = Math.hypot(h.x[i] - p.x, h.z[i] - p.z); if (d > r) continue; if (d < 2.5 + 1.6 * p.s) fling(i, p.x, p.z, 8 + p.s * 2); else if (h.state[i] === 2) h.tm[i] = 2.6 + R(); else { h.state[i] = 1; h.tm[i] = 9; } }
  for (const c of cars) if (c.state === 0 && !c.parked && !c.pol && Math.hypot(c.x - p.x, c.z - p.z) < r) c.v = 0;
  dust(p.x, p.y, p.z, 14, p.s);
  for (const dragon of dragons) if (dragon.state === 'breath' && Math.hypot(dragon.x - p.x, dragon.z - p.z) < r + 6) { dragon.state = 'ground'; dragon.stag = 1.8; dragon.cd = 2.5; banner('ILDEN STOPPET', 'Bid nu', 1.2); }
}
function updatePlayer(dt) {
  const p = G.p, k = input.keys; let mx = input.mx + (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), my = input.my + (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  if (p.dead) { p.dead = Math.min(1, p.dead + dt * 1.6); mx = my = 0; }
  const play = G.mode === 'play' && !p.dead; if (!play) mx = my = 0;
  const mag = Math.min(1, Math.hypot(mx, my)), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), wx = (fx * -my - fz * mx), wz = (fz * -my + fx * mx), busy = p.roarT >= 0;
  const sprint = play && (input.sprint || k.ShiftLeft || k.ShiftRight) && p.stam > .02 && mag > .2 && !busy; p.stam = clamp(p.stam + (sprint ? -.26 : .16) * dt, 0, 1);
  const vmax = 7.2 * Math.pow(p.s, .5) * (sprint ? 1.7 : 1) * (busy ? .2 : 1); p.sprinting = sprint;
  if (mag > .08) { const d = angDiff(p.yaw, Math.atan2(wx, wz)), rate = 7.5 / Math.pow(p.s, .25) * dt; p.yaw += clamp(d, -rate, rate); p.turn = damp(p.turn, clamp(d, -1, 1), 6, dt); cam.idle += dt; } else p.turn = damp(p.turn, 0, 6, dt);
  const tv = mag > .08 ? vmax * mag / (Math.hypot(wx, wz) || 1) : 0, acc = p.ground ? 9 : 2; p.vx = damp(p.vx, wx * tv, acc, dt); p.vz = damp(p.vz, wz * tv, acc, dt);
  p.vy -= 32 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.ramCd -= dt;
  if (City.pushOut(p, .5 * p.s) && play && p.s >= 2.6 && p.sprinting && p.ramCd <= 0) { const bl = City.hitBuilding(p.x, p.z, .5 * p.s + 1); if (bl) { p.ramCd = .45; hitBuilding(bl, biteDmg(p.s) * .8); } }
  const fl = City.floorY(p.x, p.z, p.y); if (p.y <= fl) { if (!p.ground && p.vy < -8) { sfx.step(p.s * 1.5); G.shake = Math.max(G.shake, .5); dust(p.x, fl, p.z, 10, p.s); } p.y = fl; p.vy = 0; p.ground = true; } else p.ground = p.y - fl < .05;
  p.speed = Math.hypot(p.vx, p.vz);
  p.biteCd -= dt; p.roarCd -= dt;
  if (play && (input.bite || k.Space) && p.biteT < 0 && p.biteCd <= 0 && !busy) {
    p.biteT = 0; p.biteHit = false; p.biteCd = .5; sfx.bite(p.s); if (R() < .3) sfx.roar(p.s, .5, true);
    let best = null, bd = 1e9; for (const hl of helis) { if (!hl.alive) continue; const d = Math.hypot(hl.x - p.x, hl.z - p.z); if (d < 16 + 5 * p.s && d < bd) { bd = d; best = hl; } }
    if (best && p.ground) { const up = best.y - p.y - 2.3 * p.s; p.yaw = Math.atan2(best.x - p.x, best.z - p.z); if (up > 0) { p.vy = Math.sqrt(2 * 32 * (up + 1)); const T = p.vy / 32; p.vx = (best.x - p.x) / T * .9; p.vz = (best.z - p.z) / T * .9; p.ground = false; p.biteT = -1; p.leap = best; p.biteCd = .1; } }
    else if (p.ground) { let n = -1, nd = 3 + 2.2 * p.s; for (let i = 0; i < humans.n; i++) { if (humans.state[i] > 4) continue; const d = Math.hypot(humans.x[i] - p.x, humans.z[i] - p.z); if (d < nd) { nd = d; n = i; } } if (n >= 0) { const a = Math.atan2(humans.x[n] - p.x, humans.z[n] - p.z); if (Math.abs(angDiff(p.yaw, a)) < 1.5) { p.yaw = a; p.vx += Math.sin(a) * nd * 4; p.vz += Math.cos(a) * nd * 4; } } }
  }
  if (p.leap) { mouth(mth); const hl = p.leap; if (!hl.alive || p.ground) p.leap = null; else if (Math.hypot(hl.x - mth.x, hl.z - mth.z) < 5 * hl.sc + p.s && Math.abs(hl.y - mth.y) < 4 * hl.sc + p.s) { p.biteT = .3; p.biteHit = true; sfx.bite(p.s); damageVehicle(hl, biteDmg(p.s) * 1.5); p.leap = null; } }
  if (p.biteT >= 0) { p.biteT += dt / .36; if (p.biteT >= .42 && !p.biteHit) { p.biteHit = true; resolveBite(); } if (p.biteT >= 1) p.biteT = -1; }
  if (play && (input.roar || k.KeyE) && p.roarT < 0 && p.roarCd <= 0) { p.roarT = 0; p.roarHit = false; p.roarCd = 7; sfx.roar(p.s, 1); }
  if (p.roarT >= 0) { p.roarT += dt / (1.9 + p.s * .1); if (p.roarT > .14 && !p.roarHit) { p.roarHit = true; roarBlast(); } if (p.roarT > .15 && p.roarT < .8) G.shake = Math.max(G.shake, .35); if (p.roarT >= 1) p.roarT = -1; }
  if (p.drip > 0) { p.drip -= dt; if (R() < dt * 40) { mouth(mth, 2.3, 2.15); blood.add(mth.x + (R() - .5) * .3 * p.s, mth.y, mth.z + (R() - .5) * .3 * p.s, p.vx * .5, 0, p.vz * .5, .45, .01, .015, 1, .12 + R() * .16, 1.5, 1); } }
  dino.blood.value = Math.max(0, dino.blood.value - dt * .012);
  // growth eases in, so a big meal swells the body over a second
  const target = sizeNow(); if (Math.abs(target - p.s) > .001) { const old = p.max; p.s = damp(p.s, target, 1.5, dt); p.max = maxHp(p.s); p.hp += p.max - old; }
  dino.root.position.set(p.x, p.y, p.z); dino.root.rotation.y = p.yaw; dino.root.scale.setScalar(p.s);
  dino.update(dt, { speedN: p.speed / p.s, bite: p.biteT, roar: p.roarT, dead: p.dead ? smooth(0, 1, p.dead) : 0, turn: p.turn, air: !p.ground && p.y - fl > .4 * p.s }, side => {
    if (G.mode !== 'play' && G.mode !== 'dead') return; sfx.step(p.s, p.sprinting ? 1 : .7); if (p.s > 1.8) { G.shake = Math.max(G.shake, .08 * p.s); dust(p.x - Math.cos(p.yaw) * side * .44 * p.s, p.y, p.z + Math.sin(p.yaw) * side * .44 * p.s, 4, p.s * .6); }
  });
}
function die() {
  const p = G.p; if (p.dead) return; p.dead = .001; p.hp = 0; G.mode = 'dead'; sfx.roar(p.s * 1.4, .9); gore(p.x, p.y + p.s, p.z, 60, 1.5); save.best = Math.max(save.best, G.eaten); store();
  $('deadTxt').textContent = `Du åd ${G.eaten} mennesker, blev ${fmt(2.7 * p.s)} m høj og nåede niveau ${G.level + 1}. Du tjente ${G.runDna} DNA.`;
  setTimeout(() => { if (G.mode === 'dead') { $('dead').classList.remove('hide'); $('hud').classList.add('hide'); } }, 1500);
}
const fmt = v => v.toFixed(1).replace('.', ',');
function clearArmy() { for (let i = CIV; i < humans.n; i++) humans.state[i] = 9; for (const t of tanks) scene.remove(t.g); for (const h of helis) scene.remove(h.g); tanks.length = helis.length = shells.length = 0; for (const c of cars) if (c.pol) { c.pol = false; c.state = 3; c.tm = .1; } for (const d of dragons) scene.remove(d.m.root); dragons.length = 0; dragon = null; flames.length = 0; G.boss = null; $('boss').classList.add('hide'); }
function resetRun() { // death makes the dinosaur small again; upgrades stay
  const p = G.p, keep = net.keep(); // with a friend still in the city only your own dinosaur starts over
  if (keep) { G.nextBoss -= G.eaten; Object.assign(G, { eaten: 0, gp: 0, runDna: 0, streak: 0, hurt: 0 }); } else { clearArmy(); Object.assign(G, { heat: 0, calm: 0, level: 0, eaten: 0, gp: 0, runDna: 0, streak: 0, nextBoss: 12, hurt: 0 }); }
  Object.assign(p, { x: 0, z: 30, y: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI / 2, dead: 0, biteT: -1, roarT: -1, roarCd: 0, stam: 1, leap: null, drip: 0 }); p.s = sizeNow(); p.max = maxHp(p.s); p.hp = p.max; if (keep) net.place(p); else rebuild(true); dino.blood.value = 0; cam.yaw = Math.PI / 2; cam.pitch = -.1; $('eaten').textContent = 0;
}

// ---------- Camera: one pose for the menu, one for play, and a glide between them ----------
const cp = V(), cl = V(), mp = V(), ml = V();
function updateCamera(dt) {
  const p = G.p, s = p.s; if (cam.idle > 1.2 && p.speed > 2 && G.mode === 'play' && touchDevice) cam.yaw += angDiff(cam.yaw, p.yaw) * Math.min(1, dt * .9);
  const dist = 3.6 + 3.9 * s, dx = Math.sin(cam.yaw) * Math.cos(cam.pitch), dy = Math.sin(cam.pitch), dz = Math.cos(cam.yaw) * Math.cos(cam.pitch), tx = p.x - Math.cos(cam.yaw) * .75 * s, ty = p.y + 2.25 * s + .3, tz = p.z + Math.sin(cam.yaw) * .75 * s;
  let kk = 1; for (let i = 1; i <= 12; i++) { const t = i / 12; if (City.solid(tx - dx * dist * t, ty - dy * dist * t, tz - dz * dist * t, .6)) { kk = (i - 1) / 12; break; } }
  cam.k = kk < cam.k ? kk : damp(cam.k, kk, 2.5, dt); const K = Math.max(cam.k, .12);
  cp.set(tx - dx * dist * K, Math.max(ty - dy * dist * K, p.y + .5), tz - dz * dist * K); cl.set(tx + dx * 12, ty + dy * 12, tz + dz * 12);
  G.menuK = damp(G.menuK, G.menuTo, 2.6, dt); const m = smooth(0, 1, G.menuK);
  if (m > .001) { // menu: slow orbit in front of the dinosaur, which stands left of centre
    const a = p.yaw + .75 + Math.sin(G.t * .16) * .35, r = 6.2 * s, wide = camera.aspect > 1 ? 1.9 : 0;
    mp.set(p.x + Math.sin(a) * r, p.y + 1.25 * s, p.z + Math.cos(a) * r); ml.set(p.x + Math.cos(a) * wide * s, p.y + 1.75 * s, p.z - Math.sin(a) * wide * s);
    cp.lerp(mp, m); cl.lerp(ml, m);
  }
  if (G.shake > .001) { const q = G.shake * G.shake * .5; cp.x += (R() - .5) * q; cp.y += (R() - .5) * q; cp.z += (R() - .5) * q; G.shake = damp(G.shake, 0, 5, dt); }
  camera.position.copy(cp); camera.lookAt(cl);
  const sh = 34 + s * 9, c = sun.shadow.camera; if (c.right !== sh) { c.left = c.bottom = -sh; c.right = c.top = sh; c.updateProjectionMatrix(); }
  sun.target.position.set(p.x, 0, p.z); sun.position.set(p.x + SUN.x * 200, SUN.y * 200, p.z + SUN.z * 200);
}

// ---------- Screen overlays ----------
let mapImg = null, hudT = 0; const mctx = $('map').getContext('2d'), pips = [...$('heat').querySelectorAll('i')];
function updateHud(dt) {
  const p = G.p; $('hp').firstChild.style.transform = `scaleX(${clamp(p.hp / p.max, 0, 1)})`; $('stam').firstChild.style.transform = `scaleX(${p.stam})`;
  $('bRoar').firstChild.style.transform = `scaleY(${clamp(p.roarCd / 7, 0, 1)})`; G.hurt = damp(G.hurt, 0, 2.2, dt); $('vig').style.opacity = clamp(G.hurt + (p.hp < p.max * .3 && !p.dead ? .25 + .15 * Math.sin(G.t * 6) : 0), 0, 1);
  if (popT > 0) { popT -= dt; if (popT <= 0) $('dnaPop').classList.remove('on'); }
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('on'); }
  hudT -= dt; if (hudT > 0) return; hudT = .1;
  $('size').textContent = fmt(2.7 * p.s) + ' m'; $('eaten').textContent = G.eaten; $('dnaRun').textContent = G.runDna; const L = Math.floor(G.heat); pips.forEach((e, i) => e.classList.toggle('on', i < L));
  if (!mapImg) return; const c = 72, zoom = 1.25, k = mapImg.width / (2 * EDGE), g = mctx; g.save(); g.clearRect(0, 0, 144, 144); g.beginPath(); g.arc(c, c, c, 0, 7); g.clip(); g.translate(c, c); g.rotate(cam.yaw + Math.PI); g.scale(zoom, zoom); g.translate(-(p.x + EDGE) * k, -(p.z + EDGE) * k); g.drawImage(mapImg, 0, 0);
  const dot = (x, z, col, r) => { g.fillStyle = col; g.beginPath(); g.arc((x + EDGE) * k, (z + EDGE) * k, r, 0, 7); g.fill(); };
  for (let i = CIV; i < humans.n; i++) if (humans.state[i] === 2) dot(humans.x[i], humans.z[i], '#ff3b30', 2.2); for (const t of tanks) if (t.alive) dot(t.x, t.z, t.isBoss ? '#ffc21a' : '#ff3b30', 4.5); for (const h of helis) if (h.alive) dot(h.x, h.z, h.isBoss ? '#ffc21a' : '#ff3b30', 4.5); for (const cr of cars) if (cr.pol && cr.state === 0) dot(cr.x, cr.z, '#4aa3ff', 3); for (const d of dragons) if (d.alive && !(d.wait > 0)) dot(d.x, d.z, '#ffc21a', d.kind === 2 ? 4 : 6); net.dot(dot);
  g.restore(); g.fillStyle = '#f6e9d2'; g.beginPath(); g.moveTo(c, c - 8); g.lineTo(c + 6, c + 6); g.lineTo(c, c + 2); g.lineTo(c - 6, c + 6); g.fill();
}
function drawShop() {
  $('dnaN').textContent = save.dna; $('best').textContent = save.best ? `Rekord: ${save.best} spist` : '';
  $('ups').innerHTML = UPS.map((u, i) => { const lv = save.up[i], full = lv >= u.max, c = cost(i); return `<div class="up" style="margin-bottom:calc(var(--u)*.9)"><h2>${u.name}</h2><p>${u.text}</p><div class="pips">${Array.from({ length: u.max }, (_, k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join('')}</div><button data-i="${i}" id="up${i}" ${full || save.dna < c ? 'disabled' : ''}>${full ? 'FULD' : `KØB<small>${c} DNA</small>`}</button></div>`; }).join('');
}
$('ups').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const i = +b.dataset.i, c = cost(i); if (save.dna < c) return; save.dna -= c; save.up[i]++; store(); sfx.init(); sfx.ui(); if (i === 0) sfx.roar(sizeNow(), .5, true); G.p.max = maxHp(G.p.s); G.p.hp = G.p.max; drawShop(); });
const drawPlace = picker($, () => { sfx.init(); sfx.ui(); }); let wx = null; // the place picker in the menu, and the weather of this place
function show(id, on) { $(id).classList.toggle('hide', !on); }
function toMenu() { resetRun(); G.mode = 'menu'; G.menuTo = 1; show('menu', true); show('hud', false); show('dead', false); show('paused', false); drawShop(); drawPlace(); store(); sfx.loops(0, 0, 0); }
function startGame() { if (G.mode !== 'menu') return; sfx.init(); sfx.mute(save.mute); G.mode = 'play'; G.menuTo = 0; show('menu', false); show('hud', true); const p = G.p; p.roarT = 0; p.roarHit = false; p.roarCd = 3; sfx.roar(p.s, 1); banner('ÆD DEM ALLE', 'Jo mere du æder, jo større bliver du', 2.6); }
$('start').addEventListener('click', startGame);
$('revive').addEventListener('click', () => { resetRun(); show('dead', false); show('hud', true); G.mode = 'play'; G.p.roarT = 0; G.p.roarHit = false; sfx.roar(G.p.s, 1); });
$('toMenu').addEventListener('click', toMenu); $('quit').addEventListener('click', toMenu);
const pause = on => { if (on && G.mode === 'play') { G.mode = 'pause'; show('paused', true); sfx.loops(0, 0, 0); } else if (!on && G.mode === 'pause') { G.mode = 'play'; show('paused', false); } };
$('pause').addEventListener('click', () => pause(true)); $('resume').addEventListener('click', () => pause(false));
$('sound').addEventListener('click', () => { save.mute = !save.mute; sfx.mute(save.mute); $('sound').textContent = 'LYD: ' + (save.mute ? 'FRA' : 'TIL'); store(); });
$('sound').textContent = 'LYD: ' + (save.mute ? 'FRA' : 'TIL');
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

// ---------- Controls: left thumb walks, right thumb looks, three buttons act ----------
const T = $('touch'), stick = $('stick'), knob = stick.firstChild; let stickId = null, lookId = null, sx = 0, sy = 0, lx = 0, ly = 0, moved = 0;
T.addEventListener('pointerdown', e => {
  if (G.mode !== 'play') return; T.setPointerCapture(e.pointerId);
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .42 && stickId === null) { stickId = e.pointerId; sx = e.clientX; sy = e.clientY; stick.classList.add('free'); stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; }
  else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; moved = 0; }
});
T.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) { const r = stick.offsetWidth * .42; let dx = e.clientX - sx, dy = e.clientY - sy; const d = Math.hypot(dx, dy); if (d > r) { dx *= r / d; dy *= r / d; } input.mx = dx / r; input.my = dy / r; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  else if (e.pointerId === lookId) { const dx = e.clientX - lx, dy = e.clientY - ly, k = (e.pointerType === 'mouse' ? .0042 : .0058) * (innerHeight < 500 ? 1.25 : 1); lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy); cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch - dy * k, -1.1, .45); cam.idle = 0; }
});
const up = e => {
  if (e.pointerId === stickId) { stickId = null; input.mx = input.my = 0; knob.style.transform = ''; stick.classList.remove('free'); stick.style.left = stick.style.top = ''; }
  if (e.pointerId === lookId) { lookId = null; if (e.pointerType === 'mouse' && moved < 6) { input.bite = true; setTimeout(() => input.bite = false, 80); } }
};
T.addEventListener('pointerup', up); T.addEventListener('pointercancel', up);
for (const [id, key] of [['bBite', 'bite'], ['bRoar', 'roar'], ['bRun', 'sprint']]) {
  const b = $(id), set = v => e => { e.preventDefault(); input[key] = v; b.classList.toggle('down', v); if (v) try { b.setPointerCapture(e.pointerId); } catch (x) { } };
  b.addEventListener('pointerdown', set(true)); b.addEventListener('pointerup', set(false)); b.addEventListener('pointercancel', set(false)); b.addEventListener('contextmenu', e => e.preventDefault());
}
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; input.keys[e.code] = true; if (e.code === 'KeyP' || e.code === 'Escape') pause(G.mode === 'play'); if (e.code === 'Enter' && G.mode === 'menu') startGame(); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => { input.keys[e.code] = false; });
addEventListener('blur', () => { input.keys = {}; });
document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());

// ---------- Main loop ----------
let last = 0;
function step(dt) {
  G.t += dt; if (G.mode === 'load' || (G.mode === 'pause' && !net.q)) return;   // with a friend in the city a pause only rests your own dinosaur
  updatePlayer(dt); let siren = 0, tank = 0, heli = 0;
  if (net.role === 2) [siren, tank, heli] = net.guestStep(dt);   // a friend's city: the host's device runs the people and the army
  else { updateHumans(dt); siren = updateCars(dt); if (live() || G.mode === 'dead') { if (live()) updateDirector(dt); tank = updateTanks(dt); heli = updateHelis(dt); updateDragon(dt); } }
  if (G.mode === 'play' || G.mode === 'dead') sfx.loops(heli * .5, siren * .05, tank * .12); net.tick(dt);
  updateRubble(dt); blood.update(dt, (x, z) => City.floorY(x, z, 1)); fire.update(dt, () => -1); tracers.update(dt); humans.commit(); updateCamera(dt); updateHud(dt); city.T.value = G.t; if (wx) wx.tick(dt);
}
function frame(now) {
  requestAnimationFrame(frame); if (api.manual) return; const ms = Math.min(now - last, 100); last = now; step(Math.min(ms / 1000, .05)); post.render(scene, camera);
  if (G.mode !== 'pause' && ms < 100) { Q.acc += ms; if (++Q.n >= 50) { const avg = Q.acc / Q.n; Q.acc = Q.n = 0; // keep the frame rate up by lowering sharpness first, then shadows
      if (avg > 24) { if (Q.pr > .75) { Q.pr = Math.max(.75, Q.pr - .2); resize(); } else if (post.on) post.on = false; else if (Q.shadows) setShadows(false); } else if (avg < 14 && Q.pr < Q.cap) { Q.pr = Math.min(Q.cap, Q.pr + .1); resize(); } } }
}
const api = window.milas = { net, sfx, Sfx, get dragon() { return dragon; }, dragons, City, spawnDragon, G, save, cam, step, render: () => post.render(scene, camera), post, manual: false, startGame, humans, cars, tanks, helis, Q, startBoss, input, renderer };

async function boot() {
  try { await Promise.race([Promise.all([document.fonts.load('40px "Bowlby One"'), document.fonts.load('600 27px "Barlow Condensed"')]), new Promise(r => setTimeout(r, 1800))]); } catch (e) { }
  city = City.buildCity(scene, noiseTexture()); mapImg = City.drawMap(512);
  scene.add(humans.mesh, carMesh, lightbar, decals.mesh, blood.mesh, fire.mesh, tracers.mesh); wx = weather(pxU, touchDevice); if (wx) scene.add(wx);
  for (let i = 0; i < NCAR; i++) { const c = { i, state: 3, tm: 0, x: 0, z: 0, yaw: 0 }; cars.push(c); carMesh.setColorAt(i, CC.set('#fff')); }
  dragonModelAt(0); resetRun(); for (const c of cars) placeCar(c, true); for (let i = 0; i < CIV; i++) if (!spawnCiv(i, true)) { humans.state[i] = 9; humans.tm[i] = R() * 2; }
  sfx.init(); // decodes the recordings before the first tap; the tap on Start then switches the sound on
  City.updateFlow(G.p.x, G.p.z); resize(); G.mode = 'menu'; drawShop(); $('start').textContent = 'START'; requestAnimationFrame(t => { last = t; frame(t); });
}
// ---------- Two players (js/net.js). The game's own rules stay as they are; these wrappers pass effects, meals and damage to the right dinosaur ----------
const tooNear = (x, z, d) => { const p = near(x, z); return Math.hypot(x - p.x, z - p.z) < d + (d > 20 ? p.s * 3 : 0); };
gore = net.fx(1, gore); explode = net.fx(2, explode); dust = net.fx(3, dust); debris = net.fx(4, debris);
banner = net.wrapBanner(banner); dna = net.wrapDna(dna); hurt = net.wrapHurt(hurt); fling = net.wrapFling(fling); shootAt = net.wrapShoot(shootAt);
resolveBite = net.ask('bite', resolveBite); roarBlast = net.ask('roar', roarBlast); hitBuilding = net.ask('hb', hitBuilding); damageVehicle = net.ask('hv', damageVehicle);
net.bind({ G, save, City, Dino, humans, cars, carMesh, lightbar, tanks, helis, shells, flames, ruins, blood, fire, tracers, sfx, dino, scene, CIV, NCAR, BOSSES, burnt, $, fmt,
  dragons, dragonModelAt,
  fx: { 1: (...a) => gore(...a), 2: (...a) => explode(...a), 3: (...a) => dust(...a), 4: (...a) => debris(...a) },
  fn: { banner: (...a) => banner(...a), dna: n => dna(n), hurt: (...a) => hurt(...a), resolveBite: () => resolveBite(), roarBlast: () => roarBlast(), hitBuilding: (r, d) => hitBuilding(r, d), damageVehicle: (v, d) => damageVehicle(v, d),
    spawnTank, spawnHeli, clearArmy, resetRun, toMenu, mapRect, store, drawPlace: () => drawPlace() } });
boot();
